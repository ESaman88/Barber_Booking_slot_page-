import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../db.ts';
import {
  extractBearerToken,
  hashToken,
  isValidDateYMD,
  isValidEmail,
  normalizeIndianMobile,
  rateLimit,
} from '../security.ts';
import {
  cleanupExpiredHolds,
  computeSlotsForDate,
  formatTime12h,
  generateBookingRef,
  getActiveBarbersWithServices,
  getBusinessSettings,
  minutesToTime,
  timeToMinutes,
} from '../slots.ts';
import {
  computePricingBreakdown,
  dispatchAutomatedWhatsAppIfConfigured,
  evaluateCoupon,
  getIntegrationStatus,
  getRazorpayClient,
  hashBookingAccessToken,
  hydrateAppointments,
} from './helpers.ts';
import type { PaymentMode, ServiceItem } from '../../shared/types.ts';

export const publicRouter = Router();

publicRouter.get('/bootstrap', (_req, res) => {
  cleanupExpiredHolds();
  const settings = getBusinessSettings();
  const services = db
    .prepare('SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as ServiceItem[];
  const barbers = getActiveBarbersWithServices();
  const coupons = db
    .prepare(`
      SELECT id, code, title, description, discount_type, discount_value, min_booking_inr, max_discount_inr, expiry_date
      FROM coupons
      WHERE active = 1
      ORDER BY id ASC
    `)
    .all();
  const reviews = db
    .prepare(`
      SELECT id, customer_name, rating, comment, appointment_ref, status, is_sample, created_at
      FROM reviews
      WHERE status = 'Approved'
      ORDER BY is_sample ASC, id DESC
      LIMIT 12
    `)
    .all();

  const integrations = getIntegrationStatus();

  res.json({
    settings,
    services,
    barbers,
    coupons,
    reviews,
    integrations,
  });
});

publicRouter.get('/slots', (req, res) => {
  const date = String(req.query.date || '');
  const serviceIdsRaw = String(req.query.serviceIds || '');
  const barberRaw = String(req.query.barberId || 'any');

  if (!isValidDateYMD(date)) {
    res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD.' });
    return;
  }

  const serviceIds = serviceIdsRaw
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

  const barberId: number | 'any' =
    barberRaw === 'any' || barberRaw === '' ? 'any' : Number(barberRaw);

  if (barberId !== 'any' && (!Number.isInteger(barberId) || barberId <= 0)) {
    res.status(400).json({ error: 'Invalid barber selection' });
    return;
  }

  const result = computeSlotsForDate({ date, serviceIds, barberId });
  res.json(result);
});

publicRouter.post('/coupons/validate', rateLimit('coupon', 30, 60_000), (req, res) => {
  const { code, serviceIds } = req.body as { code?: string; serviceIds?: number[] };
  if (!Array.isArray(serviceIds) || serviceIds.length === 0) {
    res.status(400).json({ error: 'Select at least one service first' });
    return;
  }

  const validIds = serviceIds.filter((id) => Number.isInteger(id) && id > 0);
  if (validIds.length === 0) {
    res.status(400).json({ error: 'Invalid services' });
    return;
  }

  const rows = db
    .prepare(`SELECT price_inr FROM services WHERE active = 1 AND id IN (${validIds.map(() => '?').join(',')})`)
    .all(...validIds) as Array<{ price_inr: number }>;

  const subtotal = rows.reduce((s, r) => s + r.price_inr, 0);
  const settings = getBusinessSettings();
  const evaluation = evaluateCoupon(code, subtotal, settings.timezone);

  if (!evaluation.valid) {
    res.status(400).json({ error: evaluation.message || 'Invalid coupon' });
    return;
  }

  res.json({
    valid: true,
    code: evaluation.coupon?.code || null,
    title: evaluation.coupon?.title || null,
    discountInr: evaluation.discountInr,
    subtotalInr: subtotal,
  });
});

publicRouter.post('/bookings/hold', rateLimit('hold', 20, 60_000), (req, res) => {
  const body = req.body as {
    serviceIds?: number[];
    barberId?: number | 'any';
    date?: string;
    startTime?: string;
    customerName?: string;
    customerMobile?: string;
    customerEmail?: string;
    notes?: string;
    couponCode?: string;
    paymentMode?: PaymentMode;
  };

  const serviceIds = Array.isArray(body.serviceIds)
    ? [...new Set(body.serviceIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  if (serviceIds.length === 0) {
    res.status(400).json({ error: 'Please select at least one service.' });
    return;
  }

  if (!body.date || !isValidDateYMD(body.date)) {
    res.status(400).json({ error: 'Please select a valid appointment date.' });
    return;
  }

  if (!body.startTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.startTime)) {
    res.status(400).json({ error: 'Please select a valid time slot.' });
    return;
  }

  const customerName = (body.customerName || '').trim();
  if (customerName.length < 2 || customerName.length > 80) {
    res.status(400).json({ error: 'Please enter your full name (2-80 characters).' });
    return;
  }

  const normalizedMobile = normalizeIndianMobile(body.customerMobile || '');
  if (!normalizedMobile) {
    res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
    return;
  }

  const customerEmail = (body.customerEmail || '').trim();
  if (customerEmail && !isValidEmail(customerEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const notes = (body.notes || '').trim().slice(0, 400);
  const requestedMode: PaymentMode =
    body.paymentMode === 'full' || body.paymentMode === 'advance' || body.paymentMode === 'shop'
      ? body.paymentMode
      : 'advance';

  const barberChoice: number | 'any' =
    body.barberId === 'any' || body.barberId === undefined ? 'any' : Number(body.barberId);

  const runAtomicHold = db.transaction(() => {
    cleanupExpiredHolds();
    const settings = getBusinessSettings();

    const selectedServices = db
      .prepare(`SELECT * FROM services WHERE active = 1 AND id IN (${serviceIds.map(() => '?').join(',')})`)
      .all(...serviceIds) as ServiceItem[];

    if (selectedServices.length !== serviceIds.length) {
      throw Object.assign(new Error('One or more selected services are no longer available.'), { statusCode: 400 });
    }

    const subtotalInr = selectedServices.reduce((sum, s) => sum + s.price_inr, 0);
    const totalDurationMin = selectedServices.reduce((sum, s) => sum + s.duration_min, 0);

    const couponEval = evaluateCoupon(body.couponCode, subtotalInr, settings.timezone);
    if (!couponEval.valid) {
      throw Object.assign(new Error(couponEval.message || 'Invalid coupon code.'), { statusCode: 400 });
    }

    const slotCheck = computeSlotsForDate({
      date: body.date!,
      serviceIds,
      barberId: barberChoice,
    });

    if (!slotCheck.dateOpen) {
      throw Object.assign(new Error(slotCheck.closedReason || 'Shop is closed on this date.'), { statusCode: 409 });
    }

    const matchingSlot = slotCheck.slots.find((s) => s.time === body.startTime);
    if (!matchingSlot || matchingSlot.status !== 'available' || matchingSlot.availableBarberIds.length === 0) {
      throw Object.assign(
        new Error('This time slot was just reserved by another guest. Please select another slot.'),
        { statusCode: 409 }
      );
    }

    const assignedBarberId =
      barberChoice === 'any'
        ? matchingSlot.availableBarberIds[0]
        : matchingSlot.availableBarberIds.includes(barberChoice)
          ? barberChoice
          : null;

    if (!assignedBarberId) {
      throw Object.assign(new Error('Selected barber is not available at this time.'), { statusCode: 409 });
    }

    const barber = db.prepare('SELECT id, name FROM barbers WHERE id = ?').get(assignedBarberId) as {
      id: number;
      name: string;
    };

    const endTime = minutesToTime(timeToMinutes(body.startTime!) + totalDurationMin);
    const pricing = computePricingBreakdown(settings, subtotalInr, couponEval.discountInr, requestedMode);

    let customer = db
      .prepare('SELECT id FROM customers WHERE mobile = ?')
      .get(normalizedMobile) as { id: number } | undefined;
    if (!customer) {
      const insertCust = db
        .prepare('INSERT INTO customers (name, mobile, email) VALUES (?, ?, ?)')
        .run(customerName, normalizedMobile, customerEmail || null);
      customer = { id: Number(insertCust.lastInsertRowid) };
    } else {
      db.prepare('UPDATE customers SET name = ?, email = COALESCE(NULLIF(?, ""), email) WHERE id = ?').run(
        customerName,
        customerEmail,
        customer.id
      );
    }

    const bookingRef = generateBookingRef(body.date!);
    const rawAccessToken = crypto.randomBytes(24).toString('hex');
    const accessTokenHash = hashBookingAccessToken(rawAccessToken);
    const holdMinutes = Math.max(3, settings.hold_duration_min || 10);
    const holdExpiresAt = new Date(Date.now() + holdMinutes * 60_000).toISOString();

    const insertApp = db
      .prepare(`
        INSERT INTO appointments (
          booking_ref, access_token_hash, customer_id, customer_name, customer_mobile, customer_email, notes,
          barber_id, barber_name, appointment_date, start_time, end_time, total_duration_min,
          subtotal_inr, discount_inr, coupon_code, tax_inr, total_inr, advance_inr, balance_inr,
          payment_mode, payment_status, booking_status, hold_expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Held', ?)
      `)
      .run(
        bookingRef,
        accessTokenHash,
        customer.id,
        customerName,
        normalizedMobile,
        customerEmail || null,
        notes || null,
        barber.id,
        barber.name,
        body.date!,
        body.startTime!,
        endTime,
        totalDurationMin,
        subtotalInr,
        couponEval.discountInr,
        couponEval.coupon?.code || null,
        pricing.taxInr,
        pricing.totalInr,
        pricing.advanceInr,
        pricing.balanceInr,
        pricing.effectiveMode,
        holdExpiresAt
      );

    const appointmentId = Number(insertApp.lastInsertRowid);
    const insertAppSvc = db.prepare(`
      INSERT INTO appointment_services (appointment_id, service_id, service_name, price_inr, duration_min)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const svc of selectedServices) {
      insertAppSvc.run(appointmentId, svc.id, svc.name, svc.price_inr, svc.duration_min);
    }

    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Record<string, unknown>;
    return {
      appointment: hydrateAppointments([row])[0],
      bookingAccessToken: rawAccessToken,
      holdMinutes,
    };
  });

  try {
    const result = runAtomicHold.immediate();
    res.status(201).json(result);
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 500).json({ error: e.message || 'Unable to hold slot' });
  }
});

function verifyBookingTokenOrSession(
  req: Parameters<typeof extractBearerToken>[0],
  bookingRow: Record<string, unknown>,
  accessToken?: string
): boolean {
  if (accessToken && typeof accessToken === 'string') {
    const hash = hashBookingAccessToken(accessToken);
    if (hash === bookingRow.access_token_hash) return true;
  }
  const bearer = extractBearerToken(req);
  if (!bearer) return false;
  const tokenHash = hashToken(bearer);
  const sess = db
    .prepare('SELECT user_type, identifier, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { user_type: string; identifier: string; expires_at: string } | undefined;
  if (!sess || new Date(sess.expires_at).getTime() <= Date.now()) return false;
  if (sess.user_type === 'admin') return true;
  if (sess.user_type === 'customer' && sess.identifier === bookingRow.customer_mobile) return true;
  return false;
}

publicRouter.post('/bookings/confirm-shop', rateLimit('confirmShop', 20, 60_000), async (req, res) => {
  const { bookingRef, bookingAccessToken } = req.body as {
    bookingRef?: string;
    bookingAccessToken?: string;
  };
  if (!bookingRef) {
    res.status(400).json({ error: 'Booking reference required' });
    return;
  }

  const tx = db.transaction(() => {
    cleanupExpiredHolds();
    const settings = getBusinessSettings();
    if (!settings.allow_pay_at_shop) {
      throw Object.assign(new Error('Pay at Shop is currently disabled by salon settings.'), { statusCode: 403 });
    }

    const row = db
      .prepare('SELECT * FROM appointments WHERE booking_ref = ?')
      .get(bookingRef) as Record<string, unknown> | undefined;

    if (!row) {
      throw Object.assign(new Error('Booking not found.'), { statusCode: 404 });
    }

    if (!verifyBookingTokenOrSession(req, row, bookingAccessToken)) {
      throw Object.assign(new Error('Unauthorized booking confirmation.'), { statusCode: 403 });
    }

    if (row.booking_status === 'Confirmed') {
      return hydrateAppointments([row])[0];
    }

    if (row.booking_status !== 'Held') {
      throw Object.assign(new Error('Slot hold has expired. Please select a slot again.'), { statusCode: 409 });
    }

    db.prepare(`
      UPDATE appointments
      SET booking_status = 'Confirmed',
          payment_mode = 'shop',
          payment_status = 'Pending',
          advance_inr = 0,
          balance_inr = total_inr,
          hold_expires_at = NULL,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(row.id);

    if (row.coupon_code) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = UPPER(?)').run(row.coupon_code);
    }

    const receiptNo = `RCP-${String(row.booking_ref).replace('CZ-', '')}`;
    db.prepare(`
      INSERT INTO payments (appointment_id, booking_ref, gateway, amount_inr, currency, status, method, receipt_no, raw_note)
      VALUES (?, ?, 'shop', 0, 'INR', 'Created', 'Pay at Shop', ?, 'Booking confirmed for pay at salon counter')
    `).run(row.id, row.booking_ref, receiptNo);

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(row.id) as Record<string, unknown>;
    return hydrateAppointments([updated])[0];
  });

  try {
    const appointment = tx.immediate();
    const settings = getBusinessSettings();
    const svcList = appointment.services.map((s) => s.service_name).join(', ');
    const waNotification = await dispatchAutomatedWhatsAppIfConfigured({
      toMobile: appointment.customer_mobile,
      message: `Hello! Your appointment at ${settings.shop_name} has been booked successfully.\n\nBooking ID: ${appointment.booking_ref}\nService: ${svcList}\nBarber: ${appointment.barber_name}\nDate: ${appointment.appointment_date}\nTime: ${formatTime12h(appointment.start_time)}\nPayable at Shop: ₹${appointment.total_inr}`,
    });
    res.json({ appointment, whatsappNotification: waNotification });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 500).json({ error: e.message || 'Unable to confirm booking' });
  }
});

publicRouter.post('/payments/razorpay-order', rateLimit('rzpOrder', 20, 60_000), async (req, res) => {
  const { bookingRef, bookingAccessToken, paymentMode } = req.body as {
    bookingRef?: string;
    bookingAccessToken?: string;
    paymentMode?: PaymentMode;
  };

  if (!bookingRef) {
    res.status(400).json({ error: 'Booking reference is required' });
    return;
  }

  const razorpay = getRazorpayClient();
  if (!razorpay) {
    res.status(503).json({
      error: 'RAZORPAY_NOT_CONFIGURED',
      message:
        'Razorpay credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server yet.',
    });
    return;
  }

  cleanupExpiredHolds();
  const row = db
    .prepare('SELECT * FROM appointments WHERE booking_ref = ?')
    .get(bookingRef) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  if (!verifyBookingTokenOrSession(req, row, bookingAccessToken)) {
    res.status(403).json({ error: 'Unauthorized booking access' });
    return;
  }

  if (row.booking_status === 'Cancelled') {
    res.status(409).json({ error: 'Slot hold expired or booking was cancelled. Please pick a new slot.' });
    return;
  }

  if (row.payment_status === 'Paid') {
    res.status(409).json({ error: 'This booking is already fully paid.' });
    return;
  }

  const settings = getBusinessSettings();
  let chargeInr = Number(row.advance_inr);
  let targetMode: PaymentMode = (row.payment_mode as PaymentMode) || 'advance';

  if (paymentMode === 'full' || paymentMode === 'advance') {
    const recalculated = computePricingBreakdown(
      settings,
      Number(row.subtotal_inr),
      Number(row.discount_inr),
      paymentMode
    );
    chargeInr = recalculated.advanceInr;
    targetMode = recalculated.effectiveMode;

    if (row.payment_status === 'Partially Paid') {
      chargeInr = Number(row.balance_inr);
      targetMode = 'full';
    }

    db.prepare(`
      UPDATE appointments
      SET payment_mode = ?, advance_inr = ?, balance_inr = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(targetMode, chargeInr, Math.max(0, Number(row.total_inr) - chargeInr), row.id);
  }

  if (chargeInr <= 0) {
    res.status(400).json({ error: 'Payment amount must be greater than ₹0' });
    return;
  }

  try {
    const order = await razorpay.orders.create({
      amount: Math.round(chargeInr * 100),
      currency: 'INR',
      receipt: String(row.booking_ref),
      notes: {
        bookingRef: String(row.booking_ref),
        customerMobile: String(row.customer_mobile),
        paymentMode: targetMode,
      },
    });

    db.prepare(`
      INSERT INTO payments (appointment_id, booking_ref, gateway, razorpay_order_id, amount_inr, currency, status, raw_note)
      VALUES (?, ?, 'razorpay', ?, ?, 'INR', 'Created', ?)
    `).run(row.id, row.booking_ref, order.id, chargeInr, `Order created for ${targetMode} payment`);

    res.json({
      orderId: order.id,
      amountPaise: order.amount,
      amountInr: chargeInr,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      bookingRef: row.booking_ref,
      prefill: {
        name: row.customer_name,
        contact: row.customer_mobile,
        email: row.customer_email || '',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create Razorpay order';
    res.status(502).json({ error: `Razorpay order creation failed: ${message}` });
  }
});

publicRouter.post('/payments/verify', rateLimit('rzpVerify', 30, 60_000), async (req, res) => {
  const {
    bookingRef,
    bookingAccessToken,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = req.body as {
    bookingRef?: string;
    bookingAccessToken?: string;
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  };

  if (!bookingRef || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    res.status(400).json({ error: 'Missing payment verification fields' });
    return;
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const razorpay = getRazorpayClient();
  if (!keySecret || !razorpay) {
    res.status(503).json({ error: 'Razorpay credentials are not configured on the server' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM appointments WHERE booking_ref = ?')
    .get(bookingRef) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  if (!verifyBookingTokenOrSession(req, row, bookingAccessToken)) {
    res.status(403).json({ error: 'Unauthorized payment verification' });
    return;
  }

  // Idempotency guard: prevent duplicate payment processing
  const existingPaid = db
    .prepare(`SELECT id FROM payments WHERE razorpay_payment_id = ? AND status IN ('Paid', 'Partially Paid')`)
    .get(razorpay_payment_id);
  if (existingPaid && row.booking_status === 'Confirmed') {
    res.json({ appointment: hydrateAppointments([row])[0], idempotent: true });
    return;
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  const sigBuf = Buffer.from(razorpay_signature, 'utf8');
  const expBuf = Buffer.from(expectedSignature, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    db.prepare(`
      UPDATE payments SET status = 'Failed', raw_note = 'Signature verification mismatch'
      WHERE razorpay_order_id = ?
    `).run(razorpay_order_id);
    res.status(400).json({ error: 'Payment signature verification failed' });
    return;
  }

  // Verify live payment status directly with Razorpay API
  let fetchedPayment: {
    status?: string;
    order_id?: string;
    amount?: number;
    method?: string;
  };
  try {
    fetchedPayment = (await razorpay.payments.fetch(razorpay_payment_id)) as typeof fetchedPayment;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to verify payment status with Razorpay';
    res.status(502).json({ error: msg });
    return;
  }

  if (fetchedPayment.order_id !== razorpay_order_id) {
    res.status(400).json({ error: 'Payment order mismatch' });
    return;
  }

  if (fetchedPayment.status !== 'captured' && fetchedPayment.status !== 'authorized') {
    res.status(400).json({ error: `Payment status is ${fetchedPayment.status}, not captured` });
    return;
  }

  const orderRow = db
    .prepare('SELECT id, amount_inr FROM payments WHERE razorpay_order_id = ? AND appointment_id = ?')
    .get(razorpay_order_id, row.id) as { id: number; amount_inr: number } | undefined;

  if (!orderRow) {
    res.status(404).json({ error: 'Matching payment order record not found' });
    return;
  }

  const paidInr = Math.round(Number(fetchedPayment.amount || 0) / 100);
  if (paidInr < Math.round(orderRow.amount_inr)) {
    res.status(400).json({ error: 'Paid amount does not match required order amount' });
    return;
  }

  const finalizePayment = db.transaction(() => {
    const currentApp = db
      .prepare('SELECT * FROM appointments WHERE id = ?')
      .get(row.id) as Record<string, unknown>;

    const totalInr = Number(currentApp.total_inr);
    const prevPaid =
      currentApp.payment_status === 'Partially Paid' ? Number(currentApp.advance_inr) : 0;
    const totalPaidNow = Math.min(totalInr, prevPaid + paidInr);
    const remainingBalance = Math.max(0, totalInr - totalPaidNow);
    const newPayStatus = remainingBalance === 0 ? 'Paid' : 'Partially Paid';
    const receiptNo = `RCP-${String(currentApp.booking_ref).replace('CZ-', '')}`;

    db.prepare(`
      UPDATE payments
      SET razorpay_payment_id = ?,
          razorpay_signature = ?,
          status = ?,
          method = ?,
          receipt_no = ?,
          raw_note = 'Verified via Razorpay HMAC signature & API fetch'
      WHERE id = ?
    `).run(
      razorpay_payment_id,
      razorpay_signature,
      newPayStatus,
      fetchedPayment.method || 'online',
      receiptNo,
      orderRow.id
    );

    const wasHeld = currentApp.booking_status === 'Held';
    db.prepare(`
      UPDATE appointments
      SET booking_status = 'Confirmed',
          payment_status = ?,
          advance_inr = ?,
          balance_inr = ?,
          hold_expires_at = NULL,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(newPayStatus, totalPaidNow, remainingBalance, currentApp.id);

    if (wasHeld && currentApp.coupon_code) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = UPPER(?)').run(
        currentApp.coupon_code
      );
    }

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(currentApp.id) as Record<string, unknown>;
    return hydrateAppointments([updated])[0];
  });

  const appointment = finalizePayment.immediate();
  const settings = getBusinessSettings();
  const svcList = appointment.services.map((s) => s.service_name).join(', ');
  const waNotification = await dispatchAutomatedWhatsAppIfConfigured({
    toMobile: appointment.customer_mobile,
    message: `Hello! Your appointment at ${settings.shop_name} has been booked successfully.\n\nBooking ID: ${appointment.booking_ref}\nService: ${svcList}\nBarber: ${appointment.barber_name}\nDate: ${appointment.appointment_date}\nTime: ${formatTime12h(appointment.start_time)}\nAmount Paid: ₹${appointment.advance_inr}`,
  });

  res.json({ appointment, whatsappNotification: waNotification });
});

publicRouter.post('/payments/fail', (req, res) => {
  const { bookingRef, bookingAccessToken, razorpay_order_id, reason, releaseHold } = req.body as {
    bookingRef?: string;
    bookingAccessToken?: string;
    razorpay_order_id?: string;
    reason?: string;
    releaseHold?: boolean;
  };

  if (!bookingRef) {
    res.status(400).json({ error: 'Booking reference required' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM appointments WHERE booking_ref = ?')
    .get(bookingRef) as Record<string, unknown> | undefined;

  if (!row || !verifyBookingTokenOrSession(req, row, bookingAccessToken)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }

  if (razorpay_order_id) {
    db.prepare(`
      UPDATE payments
      SET status = 'Failed', raw_note = ?
      WHERE razorpay_order_id = ? AND appointment_id = ? AND status = 'Created'
    `).run((reason || 'Payment failed or cancelled by customer').slice(0, 200), razorpay_order_id, row.id);
  }

  if (releaseHold && row.booking_status === 'Held') {
    db.prepare(`
      UPDATE appointments
      SET booking_status = 'Cancelled', payment_status = 'Failed', updated_at = datetime('now')
      WHERE id = ?
    `).run(row.id);
  }

  res.json({ ok: true });
});

publicRouter.get('/bookings/:bookingRef/receipt', (req, res) => {
  const bookingRef = String(req.params.bookingRef || '');
  const token = typeof req.query.token === 'string' ? req.query.token : undefined;
  const row = db
    .prepare('SELECT * FROM appointments WHERE booking_ref = ?')
    .get(bookingRef) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  if (!verifyBookingTokenOrSession(req, row, token)) {
    res.status(403).json({ error: 'Unauthorized to view this receipt' });
    return;
  }

  const appointment = hydrateAppointments([row])[0];
  const settings = getBusinessSettings();
  res.json({ appointment, shop: settings });
});

publicRouter.post('/reviews', rateLimit('review', 10, 60_000), (req, res) => {
  const { customerName, rating, comment, appointmentRef } = req.body as {
    customerName?: string;
    rating?: number;
    comment?: string;
    appointmentRef?: string;
  };

  const name = (customerName || '').trim();
  const text = (comment || '').trim();
  const stars = Number(rating);

  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Please provide your name (2-60 characters)' });
    return;
  }
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
    return;
  }
  if (text.length < 8 || text.length > 500) {
    res.status(400).json({ error: 'Review must be 8-500 characters' });
    return;
  }

  let verifiedRef: string | null = null;
  if (appointmentRef && appointmentRef.trim()) {
    const app = db
      .prepare("SELECT booking_ref FROM appointments WHERE booking_ref = ? AND booking_status IN ('Confirmed', 'Completed')")
      .get(appointmentRef.trim().toUpperCase()) as { booking_ref: string } | undefined;
    if (!app) {
      res.status(400).json({ error: 'Booking ID not found or not confirmed/completed yet.' });
      return;
    }
    verifiedRef = app.booking_ref;
  }

  db.prepare(`
    INSERT INTO reviews (customer_name, rating, comment, appointment_ref, status, is_sample, created_at)
    VALUES (?, ?, ?, ?, 'Pending', 0, date('now'))
  `).run(name, stars, text, verifiedRef);

  res.status(201).json({
    message: 'Thank you! Your review has been submitted and is awaiting salon approval.',
  });
});

publicRouter.post('/enquiries', rateLimit('enquiry', 10, 60_000), (req, res) => {
  const { name, mobile, email, message } = req.body as {
    name?: string;
    mobile?: string;
    email?: string;
    message?: string;
  };

  const cleanName = (name || '').trim();
  const cleanMsg = (message || '').trim();
  const cleanEmail = (email || '').trim();
  const normMobile = normalizeIndianMobile(mobile || '');

  if (cleanName.length < 2 || cleanName.length > 80) {
    res.status(400).json({ error: 'Please enter your name' });
    return;
  }
  if (!normMobile) {
    res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number' });
    return;
  }
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address' });
    return;
  }
  if (cleanMsg.length < 5 || cleanMsg.length > 800) {
    res.status(400).json({ error: 'Please enter your enquiry message (5-800 characters)' });
    return;
  }

  db.prepare('INSERT INTO enquiries (name, mobile, email, message) VALUES (?, ?, ?, ?)').run(
    cleanName,
    normMobile,
    cleanEmail || null,
    cleanMsg
  );

  res.status(201).json({ message: 'Enquiry received. Our team will contact you shortly.' });
});
