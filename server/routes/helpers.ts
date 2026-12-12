import crypto from 'crypto';
import Razorpay from 'razorpay';
import { db } from '../db.ts';
import type {
  AppointmentRecord,
  AppointmentServiceItem,
  BusinessSettings,
  CouponItem,
  IntegrationStatus,
  PaymentMode,
  PaymentRecord,
} from '../../shared/types.ts';
import { getNowInTimezone } from '../slots.ts';

export function getIntegrationStatus(): IntegrationStatus {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const configured = Boolean(keyId && keySecret);
  let mode: IntegrationStatus['razorpayMode'] = 'unconfigured';
  if (configured) {
    mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
  }
  return {
    razorpayConfigured: configured,
    razorpayKeyId: configured ? keyId : null,
    razorpayMode: mode,
    whatsappConfigured: Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    emailConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
  };
}

export function getRazorpayClient(): Razorpay | null {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

export function evaluateCoupon(
  codeRaw: string | undefined | null,
  subtotalInr: number,
  timezone = 'Asia/Kolkata'
): { valid: boolean; coupon?: CouponItem; discountInr: number; message?: string } {
  const code = (codeRaw || '').trim().toUpperCase();
  if (!code) {
    return { valid: true, discountInr: 0 };
  }

  const coupon = db
    .prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND active = 1')
    .get(code) as CouponItem | undefined;

  if (!coupon) {
    return { valid: false, discountInr: 0, message: 'Invalid or inactive coupon code' };
  }

  const todayIst = getNowInTimezone(timezone).date;
  if (coupon.expiry_date && coupon.expiry_date < todayIst) {
    return { valid: false, discountInr: 0, message: 'This coupon has expired' };
  }

  if (coupon.usage_limit > 0 && coupon.used_count >= coupon.usage_limit) {
    return { valid: false, discountInr: 0, message: 'Coupon usage limit reached' };
  }

  if (subtotalInr < coupon.min_booking_inr) {
    return {
      valid: false,
      discountInr: 0,
      message: `Minimum booking amount of ₹${coupon.min_booking_inr} required for ${coupon.code}`,
    };
  }

  let discount = 0;
  if (coupon.discount_type === 'percent') {
    discount = Math.round((subtotalInr * coupon.discount_value) / 100);
    if (coupon.max_discount_inr > 0) {
      discount = Math.min(discount, coupon.max_discount_inr);
    }
  } else {
    discount = Math.round(coupon.discount_value);
  }
  discount = Math.max(0, Math.min(discount, subtotalInr));

  return { valid: true, coupon, discountInr: discount };
}

export function computePricingBreakdown(
  settings: BusinessSettings,
  subtotalInr: number,
  discountInr: number,
  requestedPaymentMode: PaymentMode
): {
  taxInr: number;
  totalInr: number;
  advanceInr: number;
  balanceInr: number;
  effectiveMode: PaymentMode;
} {
  const discounted = Math.max(0, subtotalInr - discountInr);
  const taxInr = settings.tax_percent > 0 ? Math.round((discounted * settings.tax_percent) / 100) : 0;
  const totalInr = discounted + taxInr;

  let effectiveMode: PaymentMode = requestedPaymentMode;
  if (effectiveMode === 'shop' && !settings.allow_pay_at_shop) {
    effectiveMode = settings.payment_mode === 'full' ? 'full' : 'advance';
  }

  let advanceInr = 0;
  if (effectiveMode === 'full') {
    advanceInr = totalInr;
  } else if (effectiveMode === 'advance') {
    if (settings.advance_type === 'fixed') {
      advanceInr = Math.min(totalInr, Math.max(1, Math.round(settings.advance_value)));
    } else {
      advanceInr = Math.min(totalInr, Math.max(1, Math.round((totalInr * settings.advance_value) / 100)));
    }
  } else {
    advanceInr = 0;
  }

  const balanceInr = Math.max(0, totalInr - advanceInr);
  return { taxInr, totalInr, advanceInr, balanceInr, effectiveMode };
}

export function hydrateAppointments(rows: Array<Record<string, unknown>>): AppointmentRecord[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => Number(r.id));
  const placeholders = ids.map(() => '?').join(',');

  const svcRows = db
    .prepare(`SELECT id, appointment_id, service_id, service_name, price_inr, duration_min FROM appointment_services WHERE appointment_id IN (${placeholders})`)
    .all(...ids) as Array<AppointmentServiceItem & { appointment_id: number }>;

  const payRows = db
    .prepare(`SELECT * FROM payments WHERE appointment_id IN (${placeholders}) ORDER BY id DESC`)
    .all(...ids) as PaymentRecord[];

  return rows.map((row) => {
    const id = Number(row.id);
    const services = svcRows.filter((s) => s.appointment_id === id);
    const latestPayment = payRows.find((p) => p.appointment_id === id) || null;
    const { access_token_hash: _hidden, ...cleanRow } = row;
    return {
      ...(cleanRow as unknown as AppointmentRecord),
      services,
      latest_payment: latestPayment,
    };
  });
}

export function hashBookingAccessToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function dispatchAutomatedWhatsAppIfConfigured(params: {
  toMobile: string;
  message: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneId) {
    return { sent: false, reason: 'WhatsApp Business Cloud API credentials not configured' };
  }

  const digits = params.toMobile.replace(/\D/g, '');
  try {
    const resp = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: digits,
        type: 'text',
        text: { body: params.message },
      }),
    });
    if (!resp.ok) {
      return { sent: false, reason: `WhatsApp API HTTP ${resp.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: 'WhatsApp API network error' };
  }
}
