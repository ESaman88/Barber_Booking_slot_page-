import type {
  AppointmentRecord,
  BarberProfile,
  BusinessSettings,
  CouponItem,
  IntegrationStatus,
  ReviewItem,
  ServiceItem,
} from '../../shared/types.ts';

export interface BootstrapPayload {
  settings: BusinessSettings;
  services: ServiceItem[];
  barbers: BarberProfile[];
  coupons: CouponItem[];
  reviews: ReviewItem[];
  integrations: IntegrationStatus;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...rest, headers: mergedHeaders });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string; message?: string }).error || (data as { message?: string }).message || `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = (data as { error?: string }).error;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatTime12h(hm: string): string {
  if (!hm || !hm.includes(':')) return hm;
  const [h, m] = hm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatDatePretty(ymd: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function getTodayIstYmd(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

export function addDaysYmd(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function buildGoogleCalendarUrl(app: AppointmentRecord, settings: BusinessSettings): string {
  const compactDate = app.appointment_date.replace(/-/g, '');
  const startCompact = app.start_time.replace(':', '') + '00';
  const endCompact = app.end_time.replace(':', '') + '00';
  const servicesList = app.services.map((s) => s.service_name).join(', ');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${settings.shop_name} — ${servicesList}`,
    dates: `${compactDate}T${startCompact}/${compactDate}T${endCompact}`,
    ctz: settings.timezone || 'Asia/Kolkata',
    details: `Booking ID: ${app.booking_ref}\nBarber: ${app.barber_name}\nServices: ${servicesList}\nTotal: ₹${app.total_inr}\nPaid: ₹${app.advance_inr}\nBalance at Salon: ₹${app.balance_inr}`,
    location: settings.address,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildBookingWhatsAppUrl(app: AppointmentRecord, settings: BusinessSettings): string {
  const servicesList = app.services.map((s) => s.service_name).join(', ');
  const text = `Hello! Your appointment at ${settings.shop_name} has been booked successfully.\n\nBooking ID: ${app.booking_ref}\nService: ${servicesList}\nBarber: ${app.barber_name}\nDate: ${formatDatePretty(app.appointment_date)}\nTime: ${formatTime12h(app.start_time)}\nAmount Paid: ${formatInr(app.advance_inr)}\nRemaining Balance: ${formatInr(app.balance_inr)}`;
  const waDigits = settings.whatsapp.replace(/\D/g, '');
  return `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadBookingReceipt(app: AppointmentRecord, settings: BusinessSettings): void {
  const rowsHtml = app.services
    .map(
      (s) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #e5e5e5;">${escapeHtml(s.service_name)} (${s.duration_min} min)</td>
        <td style="padding:10px 0;border-bottom:1px solid #e5e5e5;text-align:right;font-family:monospace;">₹${s.price_inr}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Receipt ${escapeHtml(app.booking_ref)} - ${escapeHtml(settings.shop_name)}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f7f5f0;color:#111;padding:32px;margin:0;">
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2ddd2;padding:32px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:18px;margin-bottom:24px;">
      <div>
        <h1 style="margin:0;font-size:24px;letter-spacing:0.04em;">${escapeHtml(settings.shop_name)}</h1>
        <p style="margin:4px 0 0;color:#555;font-size:13px;">${escapeHtml(settings.address)}</p>
        <p style="margin:2px 0 0;color:#555;font-size:13px;">${escapeHtml(settings.phone)} · ${escapeHtml(settings.email)}</p>
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;text-transform:uppercase;color:#666;">Booking Receipt</div>
        <div style="font-family:monospace;font-size:16px;font-weight:700;margin-top:4px;">${escapeHtml(app.booking_ref)}</div>
        <div style="font-size:12px;color:#555;margin-top:2px;">${escapeHtml(app.latest_payment?.receipt_no || '')}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px;font-size:14px;">
      <div>
        <div style="color:#666;font-size:12px;">Customer</div>
        <div style="font-weight:600;margin-top:2px;">${escapeHtml(app.customer_name)}</div>
        <div style="color:#444;">${escapeHtml(app.customer_mobile)}</div>
      </div>
      <div>
        <div style="color:#666;font-size:12px;">Appointment</div>
        <div style="font-weight:600;margin-top:2px;">${escapeHtml(formatDatePretty(app.appointment_date))} at ${escapeHtml(formatTime12h(app.start_time))}</div>
        <div style="color:#444;">Barber: ${escapeHtml(app.barber_name)} (${app.total_duration_min} mins)</div>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
      <thead>
        <tr>
          <th style="text-align:left;padding-bottom:8px;border-bottom:1px solid #111;">Service</th>
          <th style="text-align:right;padding-bottom:8px;border-bottom:1px solid #111;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div style="margin-left:auto;max-width:280px;font-size:14px;">
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Subtotal</span><span>₹${app.subtotal_inr}</span></div>
      ${app.discount_inr > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#15803d;"><span>Discount (${escapeHtml(app.coupon_code || '')})</span><span>-₹${app.discount_inr}</span></div>` : ''}
      ${app.tax_inr > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Taxes</span><span>₹${app.tax_inr}</span></div>` : ''}
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid #ccc;font-weight:700;font-size:16px;"><span>Total Amount</span><span>₹${app.total_inr}</span></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Paid (${escapeHtml(app.payment_status)})</span><span>₹${app.advance_inr}</span></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;font-weight:600;"><span>Balance Due at Salon</span><span>₹${app.balance_inr}</span></div>
    </div>

    <div style="margin-top:28px;padding-top:16px;border-top:1px solid #e5e5e5;font-size:12px;color:#666;display:flex;justify-content:space-between;">
      <span>Status: ${escapeHtml(app.booking_status)}</span>
      <span>Razorpay Ref: ${escapeHtml(app.latest_payment?.razorpay_payment_id || 'Pay at Salon')}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `CutZone-Receipt-${app.booking_ref}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
