# Cut Zone Unisex Salon — Online Appointment Booking & Razorpay Platform

Full-stack barber shop appointment booking website built with **React + TypeScript + Tailwind CSS**, **Express.js**, **SQLite (`better-sqlite3` with atomic transactions)**, and **Razorpay Checkout**.

---

## 1. Features Included

- **Responsive Luxury Barber Shop Website**: Hero, About Us, Gallery with Lightbox, Services & Pricing (multi-select), Offers & Promo Codes, Meet Our Barbers, Customer Reviews, Contact & Google Maps.
- **Database-Driven 6-Step Booking Engine**:
  - Multi-service selection with automatic price & duration calculation.
  - Barber selection (`Any Available Barber` or specific specialist filtered by capability).
  - IST (`Asia/Kolkata`) calendar disabling past dates, weekly closed days, and holidays.
  - Real-time slot availability (Green: Available, Red: Booked, Grey: Break/Unavailable).
  - Atomic `BEGIN IMMEDIATE` database transactions to hold slots and prevent double bookings.
- **Razorpay Online Payments + Pay at Shop**:
  - Server-side order creation (`razorpay.orders.create`).
  - Server-side HMAC-SHA256 signature verification & live Razorpay payment fetch validation.
  - Configurable Full Payment, Partial Advance Payment, or Pay at Shop.
- **Customer Portal (Mobile OTP Login)**:
  - View upcoming bookings, booking history, payment history, download HTML receipts, reschedule, and cancel within configurable policy windows.
- **Protected Admin Dashboard**:
  - First-run owner claim setup (or `ADMIN_PASSCODE` override).
  - Overview KPIs, revenue & barber reports, appointment status management, service/barber/coupon/review CRUD, customer directory, and full business settings editor.

---

## 2. Environment Variables (`.env`)

Copy `.env.example` to `.env` (or configure in AI Studio **Settings -> Secrets**):

```env
# Razorpay Test or Live Keys (https://dashboard.razorpay.com/app/keys)
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxx

# Optional: Set an admin passcode override (otherwise use the in-app First-Run Owner Setup)
ADMIN_PASSCODE=

# Optional: Custom session signing secret
SESSION_SECRET=

# Optional: Automated WhatsApp Business Cloud API notifications
WHATSAPP_API_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
```

---

## 3. Razorpay Setup (Test Mode & Live Mode)

### Test Mode
1. Create a free Razorpay account at [dashboard.razorpay.com](https://dashboard.razorpay.com).
2. Switch the top toggle to **Test Mode**.
3. Go to **Account & Settings -> API Keys -> Generate Test Key**.
4. Copy `Key Id` (`rzp_test_...`) into `RAZORPAY_KEY_ID` and `Key Secret` into `RAZORPAY_KEY_SECRET`.
5. Restart the server and book an appointment using UPI (`success@razorpay`) or Razorpay's test card numbers.

### Live Mode
1. Complete Razorpay KYC activation in your Razorpay dashboard.
2. Switch the top toggle to **Live Mode** and generate Live API Keys (`rzp_live_...`).
3. Replace `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` with your Live keys and set `NODE_ENV=production`.
4. Ensure your live domain uses **HTTPS** (required by Razorpay Checkout).

---

## 4. Running Locally

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000` (Express backend + Vite frontend).

### Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

---

## 5. Testing the Complete Booking Journey

1. Open the website and scroll to **Services** — select one or more services (e.g., *Haircut + Beard*).
2. Click **Continue to Booking**, choose **Any Available Barber** or a specific barber.
3. Choose an open date (note weekly closed day is automatically blocked) and click a **Green Available** time slot.
4. Enter customer details and optionally apply a promo code such as `FIRST20` or `COMBO50`.
5. On Step 6, confirm via **Razorpay** (once `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` are configured) or **Pay at Shop**.
6. On the confirmation screen, test **Download Booking Receipt**, **Add to Google Calendar**, and **Contact Us on WhatsApp**.
7. Open **My Bookings** in the header to sign in with Mobile OTP and test rescheduling/cancelling.
8. Click **Owner Admin** in the footer to claim the owner account, adjust shop hours/prices, or mark appointments completed.
