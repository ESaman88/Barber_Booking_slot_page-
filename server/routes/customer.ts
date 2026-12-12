import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../db.ts';
import {
  createSession,
  extractBearerToken,
  hashPassword,
  isValidDateYMD,
  isValidEmail,
  normalizeIndianMobile,
  rateLimit,
  requireAuth,
  revokeSession,
  verifyPassword,
  type AuthedRequest,
} from '../security.ts';
import {
  cleanupExpiredHolds,
  computeSlotsForDate,
  getBusinessSettings,
  getNowInTimezone,
  minutesToTime,
  timeToMinutes,
} from '../slots.ts';
import { dispatchAutomatedWhatsAppIfConfigured, hydrateAppointments } from './helpers.ts';

export const customerRouter = Router();

function minutesUntilAppointment(dateStr: string, startTime: string, timezone = 'Asia/Kolkata'): number {
  const now = getNowInTimezone(timezone);
  const [ny, nm, nd] = now.date.split('-').map(Number);
  const [ay, am, ad] = dateStr.split('-').map(Number);
  const nowDays = Math.floor(Date.UTC(ny, nm - 1, nd) / 86_400_000);
  const appDays = Math.floor(Date.UTC(ay, am - 1, ad) / 86_400_000);
  const dayDiffMin = (appDays - nowDays) * 1440;
  return dayDiffMin + (timeToMinutes(startTime) - now.minutes);
}

customerRouter.post('/otp/request', rateLimit('otpReq', 6, 120_000), async (req, res) => {
  const mobile = normalizeIndianMobile(String(req.body?.mobile || ''));
  if (!mobile) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
    return;
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashPassword(code);
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

  db.prepare('UPDATE otp_challenges SET used = 1 WHERE mobile = ? AND used = 0').run(mobile);
  db.prepare('INSERT INTO otp_challenges (mobile, code_hash, expires_at) VALUES (?, ?, ?)').run(
    mobile,
    codeHash,
    expiresAt
  );

  const settings = getBusinessSettings();
  const waResult = await dispatchAutomatedWhatsAppIfConfigured({
    toMobile: mobile,
    message: `Your ${settings.shop_name} login OTP is ${code}. It is valid for 10 minutes.`,
  });

  if (waResult.sent) {
    res.json({
      sent: true,
      mobile,
      deliveryMode: 'whatsapp',
      message: 'OTP sent to your WhatsApp number.',
    });
    return;
  }

  // If no automated SMS/WhatsApp provider is configured yet, allow transparent preview OTP in non-production
  const isProd = process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_OTP !== 'true';
  if (isProd) {
    res.status(503).json({
      error: 'OTP delivery provider is not configured. Configure WHATSAPP_API_TOKEN or contact the salon.',
    });
    return;
  }

  res.json({
    sent: true,
    mobile,
    deliveryMode: 'preview',
    devOtp: code,
    message: 'WhatsApp/SMS gateway not configured — showing development verification OTP.',
  });
});

customerRouter.post('/otp/verify', rateLimit('otpVerify', 12, 120_000), (req, res) => {
  const mobile = normalizeIndianMobile(String(req.body?.mobile || ''));
  const code = String(req.body?.code || '').trim();

  if (!mobile || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Valid mobile number and 6-digit OTP required' });
    return;
  }

  const challenge = db
    .prepare(`
      SELECT id, code_hash, expires_at, attempts
      FROM otp_challenges
      WHERE mobile = ? AND used = 0
      ORDER BY id DESC
      LIMIT 1
    `)
    .get(mobile) as { id: number; code_hash: string; expires_at: string; attempts: number } | undefined;

  if (!challenge) {
    res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
    return;
  }

  if (challenge.attempts >= 5) {
    db.prepare('UPDATE otp_challenges SET used = 1 WHERE id = ?').run(challenge.id);
    res.status(429).json({ error: 'Too many invalid attempts. Please request a fresh OTP.' });
    return;
  }

  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    db.prepare('UPDATE otp_challenges SET used = 1 WHERE id = ?').run(challenge.id);
    res.status(400).json({ error: 'OTP expired. Please request a new OTP.' });
    return;
  }

  if (!verifyPassword(code, challenge.code_hash)) {
    db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(challenge.id);
    res.status(401).json({ error: 'Incorrect OTP. Please try again.' });
    return;
  }

  db.prepare('UPDATE otp_challenges SET used = 1 WHERE id = ?').run(challenge.id);

  let customer = db.prepare('SELECT * FROM customers WHERE mobile = ?').get(mobile) as
    | { id: number; name: string; mobile: string; email: string | null }
    | undefined;
  if (!customer) {
    const ins = db.prepare('INSERT INTO customers (name, mobile) VALUES (?, ?)').run('Guest Customer', mobile);
    customer = { id: Number(ins.lastInsertRowid), name: 'Guest Customer', mobile, email: null };
  }

  const token = createSession('customer', customer.id, mobile, 24);
  res.json({ token, customer });
});

customerRouter.post('/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) revokeSession(token);
  res.json({ ok: true });
});

customerRouter.get('/dashboard', requireAuth('customer'), (req: AuthedRequest, res) => {
  cleanupExpiredHolds();
  const mobile = req.auth!.identifier;
  const settings = getBusinessSettings();
  const customer = db.prepare('SELECT id, name, mobile, email, created_at FROM customers WHERE mobile = ?').get(mobile);

  const rows = db
    .prepare(`
      SELECT * FROM appointments
      WHERE customer_mobile = ? AND booking_status != 'Held'
      ORDER BY appointment_date DESC, start_time DESC
    `)
    .all(mobile) as Array<Record<string, unknown>>;

  const appointments = hydrateAppointments(rows);
  const payments = db
    .prepare(`
      SELECT p.* FROM payments p
      JOIN appointments a ON a.id = p.appointment_id
      WHERE a.customer_mobile = ?
      ORDER BY p.id DESC
    `)
    .all(mobile);

  const nowIst = getNowInTimezone(settings.timezone);
  const upcoming = appointments.filter(
    (a) =>
      a.booking_status === 'Confirmed' &&
      (a.appointment_date > nowIst.date ||
        (a.appointment_date === nowIst.date && timeToMinutes(a.end_time) >= nowIst.minutes))
  );
  const history = appointments.filter((a) => !upcoming.some((u) => u.id === a.id));

  res.json({
    customer,
    upcoming,
    history,
    payments,
    policy: {
      cancellationWindowHours: settings.cancellation_window_hours,
      rescheduleWindowHours: settings.reschedule_window_hours,
    },
  });
});

customerRouter.patch('/profile', requireAuth('customer'), (req: AuthedRequest, res) => {
  const mobile = req.auth!.identifier;
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim();

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Name must be 2-80 characters' });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Invalid email address' });
    return;
  }

  db.prepare('UPDATE customers SET name = ?, email = ? WHERE mobile = ?').run(name, email || null, mobile);
  const updated = db.prepare('SELECT id, name, mobile, email FROM customers WHERE mobile = ?').get(mobile);
  res.json({ customer: updated });
});

customerRouter.post('/appointments/:bookingRef/cancel', requireAuth('customer'), (req: AuthedRequest, res) => {
  const mobile = req.auth!.identifier;
  const bookingRef = String(req.params.bookingRef || '');
  const settings = getBusinessSettings();

  const row = db
    .prepare('SELECT * FROM appointments WHERE booking_ref = ? AND customer_mobile = ?')
    .get(bookingRef, mobile) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Appointment not found' });
    return;
  }

  if (row.booking_status !== 'Confirmed') {
    res.status(400).json({ error: 'Only confirmed appointments can be cancelled' });
    return;
  }

  const minsRemaining = minutesUntilAppointment(
    String(row.appointment_date),
    String(row.start_time),
    settings.timezone
  );

  if (minsRemaining < settings.cancellation_window_hours * 60) {
    res.status(403).json({
      error: `Cancellation policy requires at least ${settings.cancellation_window_hours} hours notice before the appointment. Please call the salon directly.`,
    });
    return;
  }

  db.prepare(`
    UPDATE appointments
    SET booking_status = 'Cancelled',
        payment_status = CASE WHEN payment_status IN ('Paid', 'Partially Paid') THEN 'Refunded' ELSE payment_status END,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(row.id);

  const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(row.id) as Record<string, unknown>;
  res.json({ appointment: hydrateAppointments([updated])[0] });
});

customerRouter.post('/appointments/:bookingRef/reschedule', requireAuth('customer'), (req: AuthedRequest, res) => {
  const mobile = req.auth!.identifier;
  const bookingRef = String(req.params.bookingRef || '');
  const newDate = String(req.body?.date || '');
  const newStartTime = String(req.body?.startTime || '');

  if (!isValidDateYMD(newDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(newStartTime)) {
    res.status(400).json({ error: 'Valid new date and time are required' });
    return;
  }

  const tx = db.transaction(() => {
    cleanupExpiredHolds();
    const settings = getBusinessSettings();

    const row = db
      .prepare('SELECT * FROM appointments WHERE booking_ref = ? AND customer_mobile = ?')
      .get(bookingRef, mobile) as Record<string, unknown> | undefined;

    if (!row) {
      throw Object.assign(new Error('Appointment not found'), { statusCode: 404 });
    }
    if (row.booking_status !== 'Confirmed') {
      throw Object.assign(new Error('Only confirmed appointments can be rescheduled'), { statusCode: 400 });
    }

    const minsRemaining = minutesUntilAppointment(
      String(row.appointment_date),
      String(row.start_time),
      settings.timezone
    );
    if (minsRemaining < settings.reschedule_window_hours * 60) {
      throw Object.assign(
        new Error(
          `Rescheduling requires at least ${settings.reschedule_window_hours} hours notice before your slot.`
        ),
        { statusCode: 403 }
      );
    }

    const svcIds = (
      db
        .prepare('SELECT service_id FROM appointment_services WHERE appointment_id = ?')
        .all(row.id) as Array<{ service_id: number }>
    ).map((s) => s.service_id);

    const slotCheck = computeSlotsForDate({
      date: newDate,
      serviceIds: svcIds,
      barberId: Number(row.barber_id),
      excludeBookingRef: bookingRef,
    });

    if (!slotCheck.dateOpen) {
      throw Object.assign(new Error(slotCheck.closedReason || 'Shop is closed on selected date'), { statusCode: 409 });
    }

    const slot = slotCheck.slots.find((s) => s.time === newStartTime);
    if (!slot || slot.status !== 'available') {
      throw Object.assign(new Error('Selected new time slot is no longer available'), { statusCode: 409 });
    }

    const newEndTime = minutesToTime(timeToMinutes(newStartTime) + Number(row.total_duration_min));
    db.prepare(`
      UPDATE appointments
      SET appointment_date = ?, start_time = ?, end_time = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(newDate, newStartTime, newEndTime, row.id);

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(row.id) as Record<string, unknown>;
    return hydrateAppointments([updated])[0];
  });

  try {
    const appointment = tx.immediate();
    res.json({ appointment });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 500).json({ error: e.message || 'Unable to reschedule appointment' });
  }
});
