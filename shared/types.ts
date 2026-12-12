export type PaymentMode = 'full' | 'advance' | 'shop';
export type AdvanceType = 'percent' | 'fixed';
export type PaymentStatus = 'Pending' | 'Paid' | 'Partially Paid' | 'Failed' | 'Refunded';
export type BookingStatus = 'Held' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface BusinessSettings {
  id: number;
  shop_name: string;
  tagline: string;
  founder_name: string;
  story: string;
  mission: string;
  address: string;
  phone: string;
  secondary_phone: string;
  whatsapp: string;
  email: string;
  open_time: string;
  close_time: string;
  weekly_closed_day: string;
  holidays_json: string;
  booking_interval_min: number;
  hold_duration_min: number;
  payment_mode: PaymentMode;
  advance_type: AdvanceType;
  advance_value: number;
  allow_pay_at_shop: number;
  tax_percent: number;
  cancellation_window_hours: number;
  reschedule_window_hours: number;
  reminder_hours_before: number;
  instagram_url: string;
  maps_url: string;
  currency: string;
  timezone: string;
}

export interface ServiceItem {
  id: number;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  duration_min: number;
  active: number;
  sort_order: number;
}

export interface BarberProfile {
  id: number;
  name: string;
  designation: string;
  specialization: string;
  experience_text: string;
  bio: string;
  rating: number | null;
  review_count: number;
  work_start: string;
  work_end: string;
  break_start: string;
  break_end: string;
  off_days_json: string;
  active: number;
  photo_url: string;
  service_ids: number[];
}

export interface CouponItem {
  id: number;
  code: string;
  title: string;
  description: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_booking_inr: number;
  max_discount_inr: number;
  expiry_date: string;
  usage_limit: number;
  used_count: number;
  active: number;
}

export interface ReviewItem {
  id: number;
  customer_name: string;
  rating: number;
  comment: string;
  appointment_ref: string | null;
  status: 'Approved' | 'Pending' | 'Rejected';
  is_sample: number;
  created_at: string;
}

export interface SlotAvailability {
  time: string;
  label: string;
  endTime: string;
  status: 'available' | 'booked' | 'unavailable';
  availableBarberIds: number[];
  reason?: string;
}

export interface AppointmentServiceItem {
  id: number;
  service_id: number;
  service_name: string;
  price_inr: number;
  duration_min: number;
}

export interface AppointmentRecord {
  id: number;
  booking_ref: string;
  customer_id: number | null;
  customer_name: string;
  customer_mobile: string;
  customer_email: string | null;
  notes: string | null;
  barber_id: number;
  barber_name: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  total_duration_min: number;
  subtotal_inr: number;
  discount_inr: number;
  coupon_code: string | null;
  tax_inr: number;
  total_inr: number;
  advance_inr: number;
  balance_inr: number;
  payment_mode: PaymentMode;
  payment_status: PaymentStatus;
  booking_status: BookingStatus;
  hold_expires_at: string | null;
  created_at: string;
  updated_at: string;
  services: AppointmentServiceItem[];
  latest_payment?: PaymentRecord | null;
}

export interface PaymentRecord {
  id: number;
  appointment_id: number;
  booking_ref: string;
  gateway: 'razorpay' | 'shop';
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  amount_inr: number;
  currency: string;
  status: 'Created' | 'Paid' | 'Partially Paid' | 'Failed' | 'Refunded';
  method: string | null;
  receipt_no: string | null;
  raw_note: string | null;
  created_at: string;
}

export interface IntegrationStatus {
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  razorpayMode: 'test' | 'live' | 'unconfigured';
  whatsappConfigured: boolean;
  emailConfigured: boolean;
}
