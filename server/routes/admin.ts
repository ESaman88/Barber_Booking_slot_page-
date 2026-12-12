import { Router } from 'express';
import { db } from '../db.ts';
import {
  createSession,
  extractBearerToken,
  hashPassword,
  isValidDateYMD,
  isValidEmail,
  isValidTimeHM,
  rateLimit,
  requireAuth,
  revokeSession,
  safeCompare,
  sanitizeUrl,
  verifyPassword,
  type AuthedRequest,
} from '../security.ts';
import { cleanupExpiredHolds, getBusinessSettings, getNowInTimezone, minutesToTime, timeToMinutes } from '../slots.ts';
import { getIntegrationStatus, hydrateAppointments } from './helpers.ts';

export const adminRouter = Router();

adminRouter.get('/auth-status', (_req, res) => {
  const envPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const adminRow = db.prepare('SELECT id, email, name FROM admins ORDER BY id ASC LIMIT 1').get() as
    | { id: number; email: string; name: string }
    | undefined;
  res.json({
    claimed: Boolean(adminRow),
    envOverride: envPasscode,
    ownerEmailHint: adminRow?.email || null,
  });
});

adminRouter.post('/bootstrap', rateLimit('adminBootstrap', 5, 60_000), (req, res) => {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    res.status(403).json({ error: 'Admin passcode is managed via server environment configuration.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const name = String(req.body?.name || '').trim() || 'Shop Owner';
  const password = String(req.body?.password || '');

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please provide a valid admin email address' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long' });
    return;
  }

  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT COUNT(*) AS count FROM admins').get() as { count: number };
    if (existing.count > 0) {
      throw Object.assign(new Error('Admin account has already been claimed. Please sign in.'), { statusCode: 409 });
    }
    const hash = hashPassword(password);
    const ins = db
      .prepare('INSERT INTO admins (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(email, name, hash, 'owner');
    return { id: Number(ins.lastInsertRowid), email, name };
  });

  try {
    const admin = tx.immediate();
    const token = createSession('admin', admin.id, admin.email, 12);
    res.status(201).json({ token, admin });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 500).json({ error: e.message || 'Bootstrap failed' });
  }
});

adminRouter.post('/login', rateLimit('adminLogin', 10, 60_000), (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!password) {
    res.status(400).json({ error: 'Password or passcode is required' });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && safeCompare(password, envPasscode)) {
    const token = createSession('admin', 0, email || 'owner@salon', 12);
    res.json({ token, admin: { id: 0, email: email || 'owner@salon', name: 'Shop Owner' } });
    return;
  }

  const adminRow = (
    email
      ? db.prepare('SELECT * FROM admins WHERE email = ?').get(email)
      : db.prepare('SELECT * FROM admins ORDER BY id ASC LIMIT 1').get()
  ) as { id: number; email: string; name: string; password_hash: string } | undefined;

  if (!adminRow || !verifyPassword(password, adminRow.password_hash)) {
    res.status(401).json({ error: 'Invalid admin credentials' });
    return;
  }

  const token = createSession('admin', adminRow.id, adminRow.email, 12);
  res.json({ token, admin: { id: adminRow.id, email: adminRow.email, name: adminRow.name } });
});

adminRouter.post('/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) revokeSession(token);
  res.json({ ok: true });
});

adminRouter.use(requireAuth('admin'));

adminRouter.get('/overview', (_req, res) => {
  cleanupExpiredHolds();
  const settings = getBusinessSettings();
  const todayIst = getNowInTimezone(settings.timezone).date;

  const stats = db
    .prepare(`
      SELECT
        COUNT(*) AS totalBookings,
        SUM(CASE WHEN appointment_date = ? AND booking_status != 'Cancelled' THEN 1 ELSE 0 END) AS todayBookings,
        SUM(CASE WHEN appointment_date >= ? AND booking_status = 'Confirmed' THEN 1 ELSE 0 END) AS upcomingBookings,
        SUM(CASE WHEN booking_status = 'Completed' THEN 1 ELSE 0 END) AS completedBookings,
        SUM(CASE WHEN booking_status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelledBookings,
        SUM(CASE WHEN booking_status != 'Cancelled' THEN advance_inr ELSE 0 END) AS collectedOnlineRevenue,
        SUM(CASE WHEN booking_status = 'Completed' AND payment_status = 'Paid' THEN total_inr ELSE advance_inr END) AS realizedRevenue,
        SUM(CASE WHEN booking_status IN ('Confirmed', 'Completed') AND payment_status IN ('Pending', 'Partially Paid') THEN balance_inr ELSE 0 END) AS pendingPayments
      FROM appointments
      WHERE booking_status != 'Held'
    `)
    .get(todayIst, todayIst) as Record<string, number | null>;

  const totalRevenue = Number(
    (
      db
        .prepare(`
          SELECT COALESCE(SUM(
            CASE
              WHEN payment_status = 'Paid' THEN total_inr
              WHEN payment_status = 'Partially Paid' THEN advance_inr
              ELSE 0
            END
          ), 0) AS rev
          FROM appointments
          WHERE booking_status != 'Cancelled' AND booking_status != 'Held'
        `)
        .get() as { rev: number }
    ).rev
  );

  const dailyRevenue = db
    .prepare(`
      SELECT appointment_date AS date,
             COUNT(*) AS bookings,
             COALESCE(SUM(CASE WHEN payment_status = 'Paid' THEN total_inr WHEN payment_status = 'Partially Paid' THEN advance_inr ELSE 0 END), 0) AS revenue
      FROM appointments
      WHERE booking_status IN ('Confirmed', 'Completed')
      GROUP BY appointment_date
      ORDER BY appointment_date DESC
      LIMIT 14
    `)
    .all();

  const popularServices = db
    .prepare(`
      SELECT aps.service_name AS name,
             COUNT(*) AS count,
             COALESCE(SUM(aps.price_inr), 0) AS revenue
      FROM appointment_services aps
      JOIN appointments a ON a.id = aps.appointment_id
      WHERE a.booking_status IN ('Confirmed', 'Completed')
      GROUP BY aps.service_name
      ORDER BY count DESC
      LIMIT 8
    `)
    .all();

  const barberReport = db
    .prepare(`
      SELECT barber_name AS name,
             COUNT(*) AS bookings,
             COALESCE(SUM(CASE WHEN booking_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
             COALESCE(SUM(total_inr), 0) AS totalValue
      FROM appointments
      WHERE booking_status IN ('Confirmed', 'Completed')
      GROUP BY barber_id, barber_name
      ORDER BY bookings DESC
    `)
    .all();

  const paymentReport = db
    .prepare(`
      SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_inr), 0) AS amount
      FROM payments
      GROUP BY status
    `)
    .all();

  res.json({
    kpis: {
      totalBookings: Number(stats.totalBookings || 0),
      todayBookings: Number(stats.todayBookings || 0),
      upcomingBookings: Number(stats.upcomingBookings || 0),
      completedBookings: Number(stats.completedBookings || 0),
      cancelledBookings: Number(stats.cancelledBookings || 0),
      totalRevenue,
      pendingPayments: Number(stats.pendingPayments || 0),
    },
    dailyRevenue,
    popularServices,
    barberReport,
    paymentReport,
    integrations: getIntegrationStatus(),
  });
});

adminRouter.get('/appointments', (req, res) => {
  cleanupExpiredHolds();
  const q = String(req.query.q || '').trim().toLowerCase();
  const date = String(req.query.date || '').trim();
  const barberId = String(req.query.barberId || '').trim();
  const status = String(req.query.status || '').trim();

  const conditions: string[] = ["booking_status != 'Held'"];
  const params: Array<string | number> = [];

  if (q) {
    conditions.push('(LOWER(customer_name) LIKE ? OR LOWER(booking_ref) LIKE ? OR customer_mobile LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (date && isValidDateYMD(date)) {
    conditions.push('appointment_date = ?');
    params.push(date);
  }
  if (barberId && Number(barberId) > 0) {
    conditions.push('barber_id = ?');
    params.push(Number(barberId));
  }
  if (status && ['Confirmed', 'Completed', 'Cancelled'].includes(status)) {
    conditions.push('booking_status = ?');
    params.push(status);
  }

  const rows = db
    .prepare(`SELECT * FROM appointments WHERE ${conditions.join(' AND ')} ORDER BY appointment_date DESC, start_time DESC LIMIT 200`)
    .all(...params) as Array<Record<string, unknown>>;

  res.json({ appointments: hydrateAppointments(rows) });
});

adminRouter.patch('/appointments/:id', (req, res) => {
  const id = Number(req.params.id);
  const { booking_status, payment_status, appointment_date, start_time } = req.body as {
    booking_status?: string;
    payment_status?: string;
    appointment_date?: string;
    start_time?: string;
  };

  const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Appointment not found' });
    return;
  }

  const nextBookingStatus =
    booking_status && ['Confirmed', 'Completed', 'Cancelled'].includes(booking_status)
      ? booking_status
      : String(row.booking_status);
  const nextPaymentStatus =
    payment_status && ['Pending', 'Paid', 'Partially Paid', 'Failed', 'Refunded'].includes(payment_status)
      ? payment_status
      : String(row.payment_status);

  let nextDate = String(row.appointment_date);
  let nextStart = String(row.start_time);
  let nextEnd = String(row.end_time);

  if (appointment_date && start_time) {
    if (!isValidDateYMD(appointment_date) || !isValidTimeHM(start_time)) {
      res.status(400).json({ error: 'Invalid date or time format' });
      return;
    }
    nextDate = appointment_date;
    nextStart = start_time;
    nextEnd = minutesToTime(timeToMinutes(start_time) + Number(row.total_duration_min));
  }

  const nextAdvance = nextPaymentStatus === 'Paid' ? Number(row.total_inr) : Number(row.advance_inr);
  const nextBalance = nextPaymentStatus === 'Paid' ? 0 : Math.max(0, Number(row.total_inr) - nextAdvance);

  db.prepare(`
    UPDATE appointments
    SET booking_status = ?,
        payment_status = ?,
        appointment_date = ?,
        start_time = ?,
        end_time = ?,
        advance_inr = ?,
        balance_inr = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(nextBookingStatus, nextPaymentStatus, nextDate, nextStart, nextEnd, nextAdvance, nextBalance, id);

  if (nextPaymentStatus === 'Paid' && row.payment_status !== 'Paid') {
    const remaining = Math.max(0, Number(row.total_inr) - Number(row.advance_inr));
    if (remaining > 0) {
      db.prepare(`
        INSERT INTO payments (appointment_id, booking_ref, gateway, amount_inr, currency, status, method, receipt_no, raw_note)
        VALUES (?, ?, 'shop', ?, 'INR', 'Paid', 'Salon Counter', ?, 'Balance settled at salon counter by admin')
      `).run(id, row.booking_ref, remaining, `RCP-${String(row.booking_ref).replace('CZ-', '')}`);
    }
  }

  const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ appointment: hydrateAppointments([updated])[0] });
});

adminRouter.get('/services', (_req, res) => {
  const services = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all();
  res.json({ services });
});

adminRouter.post('/services', (req, res) => {
  const { name, category, description, price_inr, duration_min, active } = req.body as {
    name?: string;
    category?: string;
    description?: string;
    price_inr?: number;
    duration_min?: number;
    active?: number;
  };
  if (!name?.trim() || Number(price_inr) < 1 || Number(duration_min) < 5) {
    res.status(400).json({ error: 'Service name, positive price, and duration (>= 5 mins) required' });
    return;
  }
  const ins = db
    .prepare(`
      INSERT INTO services (name, category, description, price_inr, duration_min, active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, 99)
    `)
    .run(
      name.trim(),
      (category || 'Grooming').trim(),
      (description || '').trim(),
      Number(price_inr),
      Number(duration_min),
      active === 0 ? 0 : 1
    );

  // Automatically enable for master barber(s) if none assigned yet or keep flexible
  const serviceId = Number(ins.lastInsertRowid);
  const barbers = db.prepare('SELECT id FROM barbers WHERE active = 1').all() as Array<{ id: number }>;
  const mapSvc = db.prepare('INSERT OR IGNORE INTO barber_services (barber_id, service_id) VALUES (?, ?)');
  for (const b of barbers) {
    mapSvc.run(b.id, serviceId);
  }

  res.status(201).json({ service: db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId) });
});

adminRouter.patch('/services/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Service not found' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  db.prepare(`
    UPDATE services
    SET name = ?, category = ?, description = ?, price_inr = ?, duration_min = ?, active = ?
    WHERE id = ?
  `).run(
    String(body.name ?? existing.name).trim(),
    String(body.category ?? existing.category).trim(),
    String(body.description ?? existing.description).trim(),
    Number(body.price_inr ?? existing.price_inr),
    Number(body.duration_min ?? existing.duration_min),
    body.active !== undefined ? (Number(body.active) ? 1 : 0) : Number(existing.active),
    id
  );
  res.json({ service: db.prepare('SELECT * FROM services WHERE id = ?').get(id) });
});

adminRouter.delete('/services/:id', (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  res.json({ ok: true });
});

adminRouter.get('/barbers', (_req, res) => {
  const barbers = db.prepare('SELECT * FROM barbers ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const mappings = db.prepare('SELECT barber_id, service_id FROM barber_services').all() as Array<{
    barber_id: number;
    service_id: number;
  }>;
  res.json({
    barbers: barbers.map((b) => ({
      ...b,
      service_ids: mappings.filter((m) => m.barber_id === b.id).map((m) => m.service_id),
    })),
  });
});

adminRouter.post('/barbers', (req, res) => {
  const body = req.body as {
    name?: string;
    designation?: string;
    specialization?: string;
    experience_text?: string;
    bio?: string;
    work_start?: string;
    work_end?: string;
    break_start?: string;
    break_end?: string;
    off_days?: string[];
    service_ids?: number[];
    photo_url?: string;
  };
  if (!body.name?.trim()) {
    res.status(400).json({ error: 'Barber name is required' });
    return;
  }

  const ins = db
    .prepare(`
      INSERT INTO barbers (
        name, designation, specialization, experience_text, bio,
        work_start, work_end, break_start, break_end, off_days_json, active, photo_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `)
    .run(
      body.name.trim(),
      (body.designation || 'Stylist').trim(),
      (body.specialization || 'Haircuts & Beard Styling').trim(),
      (body.experience_text || 'Professional Barber').trim(),
      (body.bio || '').trim(),
      isValidTimeHM(body.work_start || '') ? body.work_start! : '10:00',
      isValidTimeHM(body.work_end || '') ? body.work_end! : '21:00',
      isValidTimeHM(body.break_start || '') ? body.break_start! : '14:00',
      isValidTimeHM(body.break_end || '') ? body.break_end! : '14:30',
      JSON.stringify(Array.isArray(body.off_days) ? body.off_days : []),
      body.photo_url?.startsWith('/assets/') ? body.photo_url : sanitizeUrl(body.photo_url || '')
    );

  const barberId = Number(ins.lastInsertRowid);
  const serviceIds = Array.isArray(body.service_ids)
    ? body.service_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : (db.prepare('SELECT id FROM services WHERE active = 1').all() as Array<{ id: number }>).map((s) => s.id);

  const mapSvc = db.prepare('INSERT OR IGNORE INTO barber_services (barber_id, service_id) VALUES (?, ?)');
  for (const sid of serviceIds) {
    mapSvc.run(barberId, sid);
  }

  res.status(201).json({ id: barberId });
});

adminRouter.patch('/barbers/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM barbers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Barber not found' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const offDaysJson = Array.isArray(body.off_days)
    ? JSON.stringify(body.off_days)
    : typeof body.off_days_json === 'string'
      ? body.off_days_json
      : String(existing.off_days_json);

  const photoRaw = typeof body.photo_url === 'string' ? body.photo_url.trim() : String(existing.photo_url || '');
  const safePhoto = photoRaw.startsWith('/assets/') ? photoRaw : sanitizeUrl(photoRaw);

  db.prepare(`
    UPDATE barbers
    SET name = ?, designation = ?, specialization = ?, experience_text = ?, bio = ?,
        work_start = ?, work_end = ?, break_start = ?, break_end = ?, off_days_json = ?,
        active = ?, photo_url = ?
    WHERE id = ?
  `).run(
    String(body.name ?? existing.name).trim(),
    String(body.designation ?? existing.designation).trim(),
    String(body.specialization ?? existing.specialization).trim(),
    String(body.experience_text ?? existing.experience_text).trim(),
    String(body.bio ?? existing.bio).trim(),
    isValidTimeHM(String(body.work_start ?? '')) ? String(body.work_start) : String(existing.work_start),
    isValidTimeHM(String(body.work_end ?? '')) ? String(body.work_end) : String(existing.work_end),
    isValidTimeHM(String(body.break_start ?? '')) ? String(body.break_start) : String(existing.break_start),
    isValidTimeHM(String(body.break_end ?? '')) ? String(body.break_end) : String(existing.break_end),
    offDaysJson,
    body.active !== undefined ? (Number(body.active) ? 1 : 0) : Number(existing.active),
    safePhoto,
    id
  );

  if (Array.isArray(body.service_ids)) {
    db.prepare('DELETE FROM barber_services WHERE barber_id = ?').run(id);
    const ins = db.prepare('INSERT OR IGNORE INTO barber_services (barber_id, service_id) VALUES (?, ?)');
    for (const sid of body.service_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)) {
      ins.run(id, sid);
    }
  }

  res.json({ ok: true });
});

adminRouter.delete('/barbers/:id', (req, res) => {
  const id = Number(req.params.id);
  const hasAppointments = db
    .prepare("SELECT COUNT(*) AS count FROM appointments WHERE barber_id = ? AND booking_status = 'Confirmed'")
    .get(id) as { count: number };
  if (hasAppointments.count > 0) {
    res.status(409).json({ error: 'Cannot delete a barber with confirmed upcoming appointments. Deactivate instead.' });
    return;
  }
  db.prepare('DELETE FROM barbers WHERE id = ?').run(id);
  res.json({ ok: true });
});

adminRouter.get('/settings', (_req, res) => {
  res.json({ settings: getBusinessSettings(), integrations: getIntegrationStatus() });
});

adminRouter.put('/settings', (req, res) => {
  const cur = getBusinessSettings();
  const b = req.body as Partial<typeof cur>;

  db.prepare(`
    UPDATE business_settings SET
      shop_name = ?, tagline = ?, founder_name = ?, story = ?, mission = ?,
      address = ?, phone = ?, secondary_phone = ?, whatsapp = ?, email = ?,
      open_time = ?, close_time = ?, weekly_closed_day = ?, holidays_json = ?,
      booking_interval_min = ?, hold_duration_min = ?,
      payment_mode = ?, advance_type = ?, advance_value = ?, allow_pay_at_shop = ?,
      tax_percent = ?, cancellation_window_hours = ?, reschedule_window_hours = ?,
      reminder_hours_before = ?, instagram_url = ?, maps_url = ?
    WHERE id = 1
  `).run(
    (b.shop_name ?? cur.shop_name).trim(),
    (b.tagline ?? cur.tagline).trim(),
    (b.founder_name ?? cur.founder_name).trim(),
    (b.story ?? cur.story).trim(),
    (b.mission ?? cur.mission).trim(),
    (b.address ?? cur.address).trim(),
    (b.phone ?? cur.phone).trim(),
    (b.secondary_phone ?? cur.secondary_phone).trim(),
    (b.whatsapp ?? cur.whatsapp).replace(/\D/g, '') || cur.whatsapp,
    (b.email ?? cur.email).trim(),
    isValidTimeHM(b.open_time || '') ? b.open_time! : cur.open_time,
    isValidTimeHM(b.close_time || '') ? b.close_time! : cur.close_time,
    (b.weekly_closed_day ?? cur.weekly_closed_day).trim(),
    typeof b.holidays_json === 'string' ? b.holidays_json : cur.holidays_json,
    Math.max(15, Number(b.booking_interval_min ?? cur.booking_interval_min)),
    Math.max(3, Number(b.hold_duration_min ?? cur.hold_duration_min)),
    b.payment_mode === 'full' || b.payment_mode === 'advance' || b.payment_mode === 'shop'
      ? b.payment_mode
      : cur.payment_mode,
    b.advance_type === 'fixed' || b.advance_type === 'percent' ? b.advance_type : cur.advance_type,
    Math.max(1, Number(b.advance_value ?? cur.advance_value)),
    b.allow_pay_at_shop !== undefined ? (Number(b.allow_pay_at_shop) ? 1 : 0) : cur.allow_pay_at_shop,
    Math.max(0, Number(b.tax_percent ?? cur.tax_percent)),
    Math.max(0, Number(b.cancellation_window_hours ?? cur.cancellation_window_hours)),
    Math.max(0, Number(b.reschedule_window_hours ?? cur.reschedule_window_hours)),
    Math.max(1, Number(b.reminder_hours_before ?? cur.reminder_hours_before)),
    sanitizeUrl(b.instagram_url ?? cur.instagram_url),
    sanitizeUrl(b.maps_url ?? cur.maps_url)
  );

  res.json({ settings: getBusinessSettings() });
});

adminRouter.get('/coupons', (_req, res) => {
  res.json({ coupons: db.prepare('SELECT * FROM coupons ORDER BY id DESC').all() });
});

adminRouter.post('/coupons', (req, res) => {
  const b = req.body as {
    code?: string;
    title?: string;
    description?: string;
    discount_type?: 'percent' | 'fixed';
    discount_value?: number;
    min_booking_inr?: number;
    max_discount_inr?: number;
    expiry_date?: string;
    usage_limit?: number;
  };
  const code = (b.code || '').trim().toUpperCase();
  if (!code || Number(b.discount_value) <= 0) {
    res.status(400).json({ error: 'Valid coupon code and discount value required' });
    return;
  }
  db.prepare(`
    INSERT INTO coupons (code, title, description, discount_type, discount_value, min_booking_inr, max_discount_inr, expiry_date, usage_limit, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    code,
    (b.title || code).trim(),
    (b.description || '').trim(),
    b.discount_type === 'fixed' ? 'fixed' : 'percent',
    Number(b.discount_value),
    Number(b.min_booking_inr || 0),
    Number(b.max_discount_inr || 0),
    isValidDateYMD(b.expiry_date || '') ? b.expiry_date! : '2027-12-31',
    Math.max(1, Number(b.usage_limit || 100))
  );
  res.status(201).json({ ok: true });
});

adminRouter.patch('/coupons/:id', (req, res) => {
  const id = Number(req.params.id);
  const active = Number(req.body?.active) ? 1 : 0;
  db.prepare('UPDATE coupons SET active = ? WHERE id = ?').run(active, id);
  res.json({ ok: true });
});

adminRouter.delete('/coupons/:id', (req, res) => {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

adminRouter.get('/reviews', (_req, res) => {
  res.json({ reviews: db.prepare('SELECT * FROM reviews ORDER BY id DESC').all() });
});

adminRouter.patch('/reviews/:id', (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '');
  if (!['Approved', 'Pending', 'Rejected'].includes(status)) {
    res.status(400).json({ error: 'Invalid review status' });
    return;
  }
  db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, id);
  res.json({ ok: true });
});

adminRouter.delete('/reviews/:id', (req, res) => {
  db.prepare('DELETE FROM reviews WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

adminRouter.get('/customers', (_req, res) => {
  const customers = db
    .prepare(`
      SELECT c.id, c.name, c.mobile, c.email, c.created_at,
             COUNT(CASE WHEN a.booking_status != 'Held' THEN 1 END) AS total_bookings,
             COALESCE(SUM(CASE WHEN a.booking_status IN ('Confirmed', 'Completed') THEN a.total_inr ELSE 0 END), 0) AS total_spend
      FROM customers c
      LEFT JOIN appointments a ON a.customer_id = c.id
      GROUP BY c.id
      ORDER BY c.id DESC
      LIMIT 200
    `)
    .all();

  const enquiries = db.prepare('SELECT * FROM enquiries ORDER BY id DESC LIMIT 50').all();
  res.json({ customers, enquiries });
});
