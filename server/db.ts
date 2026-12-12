import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'barbershop.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      founder_name TEXT NOT NULL,
      story TEXT NOT NULL,
      mission TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      secondary_phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL,
      email TEXT NOT NULL,
      open_time TEXT NOT NULL,
      close_time TEXT NOT NULL,
      weekly_closed_day TEXT NOT NULL DEFAULT 'Tuesday',
      holidays_json TEXT NOT NULL DEFAULT '[]',
      booking_interval_min INTEGER NOT NULL DEFAULT 30,
      hold_duration_min INTEGER NOT NULL DEFAULT 10,
      payment_mode TEXT NOT NULL DEFAULT 'advance',
      advance_type TEXT NOT NULL DEFAULT 'percent',
      advance_value REAL NOT NULL DEFAULT 35,
      allow_pay_at_shop INTEGER NOT NULL DEFAULT 1,
      tax_percent REAL NOT NULL DEFAULT 0,
      cancellation_window_hours INTEGER NOT NULL DEFAULT 4,
      reschedule_window_hours INTEGER NOT NULL DEFAULT 2,
      reminder_hours_before INTEGER NOT NULL DEFAULT 3,
      instagram_url TEXT NOT NULL DEFAULT '',
      maps_url TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'INR',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL UNIQUE,
      email TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_type TEXT NOT NULL CHECK (user_type IN ('admin', 'customer')),
      user_id INTEGER NOT NULL,
      identifier TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      price_inr REAL NOT NULL,
      duration_min INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS barbers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      designation TEXT NOT NULL,
      specialization TEXT NOT NULL,
      experience_text TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      rating REAL,
      review_count INTEGER NOT NULL DEFAULT 0,
      work_start TEXT NOT NULL DEFAULT '10:00',
      work_end TEXT NOT NULL DEFAULT '21:00',
      break_start TEXT NOT NULL DEFAULT '14:00',
      break_end TEXT NOT NULL DEFAULT '14:30',
      off_days_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      photo_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS barber_services (
      barber_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      PRIMARY KEY (barber_id, service_id),
      FOREIGN KEY (barber_id) REFERENCES barbers(id) ON DELETE CASCADE,
      FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_ref TEXT NOT NULL UNIQUE,
      access_token_hash TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT NOT NULL,
      customer_email TEXT,
      notes TEXT,
      barber_id INTEGER NOT NULL,
      barber_name TEXT NOT NULL,
      appointment_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      total_duration_min INTEGER NOT NULL,
      subtotal_inr REAL NOT NULL,
      discount_inr REAL NOT NULL DEFAULT 0,
      coupon_code TEXT,
      tax_inr REAL NOT NULL DEFAULT 0,
      total_inr REAL NOT NULL,
      advance_inr REAL NOT NULL DEFAULT 0,
      balance_inr REAL NOT NULL DEFAULT 0,
      payment_mode TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      booking_status TEXT NOT NULL DEFAULT 'Held',
      hold_expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
      FOREIGN KEY (barber_id) REFERENCES barbers(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_appointments_slot
      ON appointments (barber_id, appointment_date, booking_status);

    CREATE INDEX IF NOT EXISTS idx_appointments_mobile
      ON appointments (customer_mobile);

    CREATE TABLE IF NOT EXISTS appointment_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      service_name TEXT NOT NULL,
      price_inr REAL NOT NULL,
      duration_min INTEGER NOT NULL,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL,
      booking_ref TEXT NOT NULL,
      gateway TEXT NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      amount_inr REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL,
      method TEXT,
      receipt_no TEXT,
      raw_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
      discount_value REAL NOT NULL,
      min_booking_inr REAL NOT NULL DEFAULT 0,
      max_discount_inr REAL NOT NULL DEFAULT 0,
      expiry_date TEXT NOT NULL,
      usage_limit INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      appointment_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Approved', 'Pending', 'Rejected')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM business_settings').get() as { count: number };
  if (settingsCount.count === 0) {
    db.prepare(`
      INSERT INTO business_settings (
        id, shop_name, tagline, founder_name, story, mission,
        address, phone, secondary_phone, whatsapp, email,
        open_time, close_time, weekly_closed_day, holidays_json,
        booking_interval_min, hold_duration_min,
        payment_mode, advance_type, advance_value, allow_pay_at_shop,
        tax_percent, cancellation_window_hours, reschedule_window_hours, reminder_hours_before,
        instagram_url, maps_url, currency, timezone
      ) VALUES (
        1,
        'Cut Zone Unisex Salon',
        'Hair · Beard · Grooming · Skin Care',
        'Md. Shakeel',
        'Founded by Md. Shakeel in Greater Noida, Cut Zone Unisex Salon brings together precision barbering, modern styling stations, and clinical-grade skin care under one roof at Expo Plaza Mall.',
        'Deliver sharp, consistent grooming in a clean, sanitized studio with transparent pricing and punctual appointments.',
        'Shop No. D-105, First Floor, Behind-Looks Neo, Expo Plaza Mall, Greater Noida',
        '+91 9759286747',
        '+91 9999286747',
        '919759286747',
        'shakeelrais.sr@gmail.com',
        '10:00',
        '21:00',
        'Tuesday',
        '[]',
        30,
        10,
        'advance',
        'percent',
        35,
        1,
        0,
        4,
        2,
        3,
        'https://instagram.com',
        'https://www.google.com/maps/search/?api=1&query=Expo+Plaza+Mall+Greater+Noida',
        'INR',
        'Asia/Kolkata'
      )
    `).run();
  }

  const servicesCount = db.prepare('SELECT COUNT(*) AS count FROM services').get() as { count: number };
  if (servicesCount.count === 0) {
    const insertService = db.prepare(`
      INSERT INTO services (name, category, description, price_inr, duration_min, active, sort_order)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);
    const initialServices: Array<[string, string, string, number, number, number]> = [
      ['Regular Haircut', 'Haircut', 'Classic scissor and clipper cut finished with clean neck taper and quick blow-dry.', 149, 30, 1],
      ['Premium Haircut', 'Haircut', 'Consultation-led precision fade or textured crop with hot towel finish and styling.', 249, 45, 2],
      ['Beard Trim', 'Beard', 'Sharp razor line-up, precision guard sculpting, and soothing post-shave balm.', 99, 20, 3],
      ['Haircut + Beard', 'Combo', 'Complete grooming session combining a tailored haircut and crisp beard shaping.', 299, 50, 4],
      ['Hair Wash', 'Care', 'Refreshing scalp cleanse and conditioning massage at the wash station.', 99, 15, 5],
      ['Hair Styling', 'Styling', 'Heat-protected blow-dry, volume setting, and matte clay or pomade finish.', 149, 25, 6],
      ['Head Massage', 'Relaxation', 'Deep-pressure acupressure scalp and shoulder massage with nourishing oil.', 199, 30, 7],
      ['Facial', 'Skin Care', 'Deep-pore cleansing facial with steam exfoliation and rejuvenating mask.', 399, 45, 8],
      ['Hair Spa', 'Treatment', 'Restorative keratin moisture mask with steam therapy for frizz control and shine.', 499, 50, 9],
    ];
    const tx = db.transaction(() => {
      for (const s of initialServices) {
        insertService.run(...s);
      }
    });
    tx();
  }

  const barbersCount = db.prepare('SELECT COUNT(*) AS count FROM barbers').get() as { count: number };
  if (barbersCount.count === 0) {
    const insertBarber = db.prepare(`
      INSERT INTO barbers (
        name, designation, specialization, experience_text, bio,
        rating, review_count, work_start, work_end, break_start, break_end,
        off_days_json, active, photo_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const allServiceIds = (db.prepare('SELECT id, name FROM services').all() as Array<{ id: number; name: string }>);
    const b1 = insertBarber.run(
      'Md. Shakeel',
      'Founder & Master Barber',
      'Signature Haircuts, Beard Architecture & Grooming',
      'Master Stylist',
      'Founder of Cut Zone Unisex Salon specializing in bespoke scissor cuts, sharp fades, and complete grooming consultations.',
      null,
      0,
      '10:00',
      '21:00',
      '14:00',
      '14:30',
      '[]',
      '/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.57_PM_d8520ade.jpeg'
    ).lastInsertRowid as number;

    const b2 = insertBarber.run(
      'Aarif Khan',
      'Senior Hair Stylist',
      'Skin Fades, Textured Crops & Hair Styling',
      'Senior Stylist',
      'Known for razor-sharp fades, modern tapers, and camera-ready hair styling.',
      null,
      0,
      '10:00',
      '21:00',
      '15:00',
      '15:30',
      '[]',
      '/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.56_PM_d22149de.jpeg'
    ).lastInsertRowid as number;

    const b3 = insertBarber.run(
      'Rohan Verma',
      'Grooming & Skin Specialist',
      'Beard Grooming, Facials, Head Massage & Hair Spa',
      'Skin & Spa Specialist',
      'Specialist in hydra-facial care, restorative hair spa rituals, and relaxing scalp therapies.',
      null,
      0,
      '10:30',
      '20:30',
      '13:30',
      '14:00',
      '[]',
      '/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.58_PM_55edc0ae.jpeg'
    ).lastInsertRowid as number;

    const mapService = db.prepare('INSERT OR IGNORE INTO barber_services (barber_id, service_id) VALUES (?, ?)');
    const tx = db.transaction(() => {
      for (const svc of allServiceIds) {
        mapService.run(b1, svc.id);
        if (['Regular Haircut', 'Premium Haircut', 'Beard Trim', 'Haircut + Beard', 'Hair Wash', 'Hair Styling'].includes(svc.name)) {
          mapService.run(b2, svc.id);
        }
        if (['Beard Trim', 'Hair Wash', 'Head Massage', 'Facial', 'Hair Spa', 'Regular Haircut'].includes(svc.name)) {
          mapService.run(b3, svc.id);
        }
      }
    });
    tx();
  }

  const couponsCount = db.prepare('SELECT COUNT(*) AS count FROM coupons').get() as { count: number };
  if (couponsCount.count === 0) {
    const insertCoupon = db.prepare(`
      INSERT INTO coupons (code, title, description, discount_type, discount_value, min_booking_inr, max_discount_inr, expiry_date, usage_limit, used_count, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
    `);
    insertCoupon.run('FIRST20', 'First Visit Discount', '20% off on your first online appointment above ₹149.', 'percent', 20, 149, 150, '2027-12-31', 500);
    insertCoupon.run('WEEKEND15', 'Weekend Special', 'Flat 15% savings on grooming bookings ₹249 and above.', 'percent', 15, 249, 200, '2027-12-31', 500);
    insertCoupon.run('COMBO50', 'Haircut + Beard Combo', 'Instant ₹50 off on combined bookings of ₹299 or more.', 'fixed', 50, 299, 50, '2027-12-31', 500);
    insertCoupon.run('FESTIVE100', 'Festival Offer', 'Save ₹100 on Hair Spa, Facial, or premium sessions above ₹499.', 'fixed', 100, 499, 100, '2027-12-31', 300);
  }

  const reviewsCount = db.prepare('SELECT COUNT(*) AS count FROM reviews').get() as { count: number };
  if (reviewsCount.count === 0) {
    const insertReview = db.prepare(`
      INSERT INTO reviews (customer_name, rating, comment, appointment_ref, status, is_sample, created_at)
      VALUES (?, ?, ?, NULL, 'Approved', 1, ?)
    `);
    insertReview.run('Karan Malhotra', 5, 'Sample Review: Clean workstations, punctual slot timing, and sharp fade work right inside Expo Plaza Mall.', '2026-11-18');
    insertReview.run('Siddharth Nair', 5, 'Sample Review: Booked Haircut + Beard online in 30 seconds and walked straight into the chair with zero waiting.', '2026-11-29');
    insertReview.run('Vikram Joshi', 5, 'Sample Review: Hygienic tools, calm lighting, and great facial & head massage experience.', '2026-12-05');
  }
}
