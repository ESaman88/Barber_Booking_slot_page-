import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  RefreshCw,
  Scissors,
  ShieldAlert,
  Store,
  Tag,
  User,
} from 'lucide-react';
import type {
  AppointmentRecord,
  BarberProfile,
  BusinessSettings,
  IntegrationStatus,
  PaymentMode,
  ServiceItem,
  SlotAvailability,
} from '../../shared/types.ts';
import {
  addDaysYmd,
  apiFetch,
  formatDatePretty,
  formatInr,
  formatTime12h,
  getTodayIstYmd,
} from '../lib/api.ts';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

interface BookingWizardProps {
  settings: BusinessSettings;
  services: ServiceItem[];
  barbers: BarberProfile[];
  integrations: IntegrationStatus;
  selectedServiceIds: number[];
  onToggleService: (serviceId: number) => void;
  selectedBarberId: number | 'any';
  onSelectBarber: (barberId: number | 'any') => void;
  initialCouponCode?: string;
  preselectedDate?: string;
  preselectedTime?: string;
  activeStepSignal?: number;
  onBookingConfirmed: (appointment: AppointmentRecord, accessToken: string) => void;
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function getWeekdayNameFromYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(dt);
}

const STEP_LABELS = [
  '1. Services',
  '2. Barber',
  '3. Date',
  '4. Time Slot',
  '5. Details',
  '6. Pay & Confirm',
];

export function BookingWizard({
  settings,
  services,
  barbers,
  integrations,
  selectedServiceIds,
  onToggleService,
  selectedBarberId,
  onSelectBarber,
  initialCouponCode = '',
  preselectedDate,
  preselectedTime,
  activeStepSignal,
  onBookingConfirmed,
}: BookingWizardProps) {
  const todayIst = getTodayIstYmd();

  const holidays = useMemo(() => {
    try {
      const parsed = JSON.parse(settings.holidays_json || '[]');
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }, [settings.holidays_json]);

  const upcomingDates = useMemo(() => {
    const arr: Array<{ ymd: string; label: string; weekday: string; disabled: boolean; reason?: string }> = [];
    for (let i = 0; i < 14; i++) {
      const ymd = addDaysYmd(todayIst, i);
      const weekday = getWeekdayNameFromYmd(ymd);
      const isClosedDay =
        Boolean(settings.weekly_closed_day) &&
        settings.weekly_closed_day !== 'None' &&
        weekday === settings.weekly_closed_day;
      const isHoliday = holidays.includes(ymd);
      const dt = new Date(`${ymd}T12:00:00Z`);
      const label = new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }).format(dt);
      arr.push({
        ymd,
        label: i === 0 ? `Today, ${label}` : i === 1 ? `Tomorrow, ${label}` : label,
        weekday: weekday.slice(0, 3),
        disabled: isClosedDay || isHoliday,
        reason: isHoliday ? 'Holiday' : isClosedDay ? 'Closed' : undefined,
      });
    }
    return arr;
  }, [todayIst, settings.weekly_closed_day, holidays]);

  const firstOpenDate = useMemo(
    () => upcomingDates.find((d) => !d.disabled)?.ymd || todayIst,
    [upcomingDates, todayIst]
  );

  const [step, setStep] = useState<number>(1);
  const [selectedDate, setSelectedDate] = useState<string>(preselectedDate || firstOpenDate);
  const [selectedTime, setSelectedTime] = useState<string>(preselectedTime || '');

  const [slotsData, setSlotsData] = useState<{
    loading: boolean;
    dateOpen: boolean;
    closedReason?: string;
    slots: SlotAvailability[];
    error?: string;
  }>({ loading: false, dateOpen: true, slots: [] });

  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');

  const [couponInput, setCouponInput] = useState(initialCouponCode);
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    title: string;
    discountInr: number;
  } | null>(null);
  const [couponError, setCouponError] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);

  const defaultMode: PaymentMode =
    settings.payment_mode === 'shop' && settings.allow_pay_at_shop
      ? 'shop'
      : settings.payment_mode === 'full'
        ? 'full'
        : 'advance';

  const [paymentMode, setPaymentMode] = useState<PaymentMode>(defaultMode);

  const [holdState, setHoldState] = useState<{
    appointment: AppointmentRecord;
    accessToken: string;
    expiresAtMs: number;
  } | null>(null);
  const [countdownSec, setCountdownSec] = useState(0);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [paymentFailedMsg, setPaymentFailedMsg] = useState('');

  useEffect(() => {
    if (initialCouponCode) {
      setCouponInput(initialCouponCode);
    }
  }, [initialCouponCode]);

  useEffect(() => {
    if (preselectedDate) setSelectedDate(preselectedDate);
    if (preselectedTime) setSelectedTime(preselectedTime);
  }, [preselectedDate, preselectedTime]);

  useEffect(() => {
    if (activeStepSignal && activeStepSignal > 0 && selectedServiceIds.length > 0) {
      if (preselectedTime) {
        setStep(5);
      } else if (selectedBarberId !== 'any') {
        setStep(3);
      }
    }
  }, [activeStepSignal, selectedServiceIds.length, preselectedTime, selectedBarberId]);

  const chosenServices = useMemo(
    () => services.filter((s) => selectedServiceIds.includes(s.id)),
    [services, selectedServiceIds]
  );

  const eligibleBarbers = useMemo(() => {
    if (selectedServiceIds.length === 0) return barbers;
    return barbers.filter((b) => selectedServiceIds.every((sid) => b.service_ids.includes(sid)));
  }, [barbers, selectedServiceIds]);

  useEffect(() => {
    if (selectedBarberId !== 'any' && !eligibleBarbers.some((b) => b.id === selectedBarberId)) {
      onSelectBarber('any');
    }
  }, [eligibleBarbers, selectedBarberId, onSelectBarber]);

  const pricing = useMemo(() => {
    const subtotal = chosenServices.reduce((s, x) => s + x.price_inr, 0);
    const totalDuration = chosenServices.reduce((s, x) => s + x.duration_min, 0);
    const discount = Math.min(subtotal, appliedCoupon?.discountInr || 0);
    const discounted = Math.max(0, subtotal - discount);
    const tax = settings.tax_percent > 0 ? Math.round((discounted * settings.tax_percent) / 100) : 0;
    const total = discounted + tax;

    let advance = 0;
    if (paymentMode === 'full') {
      advance = total;
    } else if (paymentMode === 'advance') {
      advance =
        settings.advance_type === 'fixed'
          ? Math.min(total, Math.max(1, Math.round(settings.advance_value)))
          : Math.min(total, Math.max(1, Math.round((total * settings.advance_value) / 100)));
    }
    const balance = Math.max(0, total - advance);
    return { subtotal, totalDuration, discount, tax, total, advance, balance };
  }, [chosenServices, appliedCoupon, settings, paymentMode]);

  // Re-validate coupon automatically if services change
  useEffect(() => {
    if (!appliedCoupon || selectedServiceIds.length === 0) {
      if (selectedServiceIds.length === 0) setAppliedCoupon(null);
      return;
    }
    apiFetch<{ code: string; title: string; discountInr: number }>('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code: appliedCoupon.code, serviceIds: selectedServiceIds }),
    })
      .then((res) => {
        setAppliedCoupon({ code: res.code, title: res.title, discountInr: res.discountInr });
        setCouponError('');
      })
      .catch((err) => {
        setAppliedCoupon(null);
        setCouponError(err instanceof Error ? err.message : 'Coupon no longer applies');
      });
  }, [selectedServiceIds]);

  async function refreshSlots(dateToLoad = selectedDate) {
    if (selectedServiceIds.length === 0 || !dateToLoad) return;
    setSlotsData((prev) => ({ ...prev, loading: true, error: undefined }));
    try {
      const resp = await apiFetch<{
        dateOpen: boolean;
        closedReason?: string;
        slots: SlotAvailability[];
      }>(
        `/api/slots?date=${encodeURIComponent(dateToLoad)}&serviceIds=${selectedServiceIds.join(',')}&barberId=${selectedBarberId}`
      );
      setSlotsData({
        loading: false,
        dateOpen: resp.dateOpen,
        closedReason: resp.closedReason,
        slots: resp.slots,
      });
      if (selectedTime && !resp.slots.some((s) => s.time === selectedTime && s.status === 'available')) {
        setSelectedTime('');
      }
    } catch (err) {
      setSlotsData({
        loading: false,
        dateOpen: true,
        slots: [],
        error: err instanceof Error ? err.message : 'Failed to load availability',
      });
    }
  }

  useEffect(() => {
    if (step === 4 || (selectedServiceIds.length > 0 && selectedDate)) {
      refreshSlots(selectedDate);
    }
  }, [selectedDate, selectedBarberId, selectedServiceIds.join(','), step]);

  useEffect(() => {
    if (!holdState) {
      setCountdownSec(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((holdState.expiresAtMs - Date.now()) / 1000));
      setCountdownSec(diff);
      if (diff === 0) {
        setHoldState(null);
        setCheckoutError('Your temporary slot hold expired. Please select a time slot again.');
        refreshSlots(selectedDate);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [holdState]);

  async function handleApplyCoupon() {
    setCouponError('');
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setAppliedCoupon(null);
      return;
    }
    if (selectedServiceIds.length === 0) {
      setCouponError('Select at least one service first');
      return;
    }
    setCouponBusy(true);
    try {
      const res = await apiFetch<{ code: string; title: string; discountInr: number }>(
        '/api/coupons/validate',
        {
          method: 'POST',
          body: JSON.stringify({ code, serviceIds: selectedServiceIds }),
        }
      );
      setAppliedCoupon({ code: res.code, title: res.title, discountInr: res.discountInr });
      setCouponInput(res.code);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'Invalid coupon');
    } finally {
      setCouponBusy(false);
    }
  }

  function validateStep5(): string | null {
    if (customerName.trim().length < 2) return 'Please enter your full name';
    const digits = customerMobile.replace(/\D/g, '');
    const tenDigit = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (!/^[6-9]\d{9}$/.test(tenDigit)) {
      return 'Please enter a valid 10-digit Indian mobile number';
    }
    if (customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      return 'Please enter a valid email address';
    }
    return null;
  }

  async function ensureSlotHold(): Promise<{ appointment: AppointmentRecord; accessToken: string } | null> {
    if (holdState && holdState.expiresAtMs > Date.now() + 10_000) {
      return { appointment: holdState.appointment, accessToken: holdState.accessToken };
    }
    const res = await apiFetch<{
      appointment: AppointmentRecord;
      bookingAccessToken: string;
      holdMinutes: number;
    }>('/api/bookings/hold', {
      method: 'POST',
      body: JSON.stringify({
        serviceIds: selectedServiceIds,
        barberId: selectedBarberId,
        date: selectedDate,
        startTime: selectedTime,
        customerName: customerName.trim(),
        customerMobile: customerMobile.trim(),
        customerEmail: customerEmail.trim() || undefined,
        notes: notes.trim() || undefined,
        couponCode: appliedCoupon?.code,
        paymentMode,
      }),
    });

    const expMs = res.appointment.hold_expires_at
      ? new Date(res.appointment.hold_expires_at).getTime()
      : Date.now() + res.holdMinutes * 60_000;

    setHoldState({
      appointment: res.appointment,
      accessToken: res.bookingAccessToken,
      expiresAtMs: expMs,
    });

    return { appointment: res.appointment, accessToken: res.bookingAccessToken };
  }

  async function handleConfirmPayAtShop() {
    setCheckoutError('');
    setPaymentFailedMsg('');
    setCheckoutBusy(true);
    try {
      const hold = await ensureSlotHold();
      if (!hold) return;
      const confirmed = await apiFetch<{ appointment: AppointmentRecord }>('/api/bookings/confirm-shop', {
        method: 'POST',
        body: JSON.stringify({
          bookingRef: hold.appointment.booking_ref,
          bookingAccessToken: hold.accessToken,
        }),
      });
      setHoldState(null);
      onBookingConfirmed(confirmed.appointment, hold.accessToken);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to confirm booking');
      refreshSlots(selectedDate);
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function handleRazorpayCheckout() {
    setCheckoutError('');
    setPaymentFailedMsg('');
    setCheckoutBusy(true);

    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout script. Please check your internet connection.');
      }

      const hold = await ensureSlotHold();
      if (!hold) return;

      const orderRes = await apiFetch<{
        orderId: string;
        amountPaise: number;
        amountInr: number;
        currency: string;
        keyId: string;
        bookingRef: string;
        prefill: { name: string; contact: string; email: string };
      }>('/api/payments/razorpay-order', {
        method: 'POST',
        body: JSON.stringify({
          bookingRef: hold.appointment.booking_ref,
          bookingAccessToken: hold.accessToken,
          paymentMode,
        }),
      });

      const rzp = new window.Razorpay({
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency,
        name: settings.shop_name,
        description: `Appointment ${orderRes.bookingRef}`,
        order_id: orderRes.orderId,
        prefill: orderRes.prefill,
        theme: { color: '#D4AF37' },
        modal: {
          ondismiss: () => {
            setCheckoutBusy(false);
            setPaymentFailedMsg('Payment window closed before completion. Your slot is still held — you can retry below.');
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verified = await apiFetch<{ appointment: AppointmentRecord }>('/api/payments/verify', {
              method: 'POST',
              body: JSON.stringify({
                bookingRef: hold.appointment.booking_ref,
                bookingAccessToken: hold.accessToken,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            setHoldState(null);
            setCheckoutBusy(false);
            onBookingConfirmed(verified.appointment, hold.accessToken);
          } catch (verifyErr) {
            setCheckoutBusy(false);
            setPaymentFailedMsg(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment signature verification failed. Please retry or contact the salon.'
            );
          }
        },
      });

      rzp.on('payment.failed', async (resp) => {
        const desc = resp.error?.description || 'Payment declined by bank or UPI app';
        await apiFetch('/api/payments/fail', {
          method: 'POST',
          body: JSON.stringify({
            bookingRef: hold.appointment.booking_ref,
            bookingAccessToken: hold.accessToken,
            razorpay_order_id: orderRes.orderId,
            reason: desc,
            releaseHold: false,
          }),
        }).catch(() => {});
        setCheckoutBusy(false);
        setPaymentFailedMsg(`${desc}. Your slot remains temporarily held if you wish to retry.`);
      });

      rzp.open();
    } catch (err) {
      setCheckoutBusy(false);
      setCheckoutError(err instanceof Error ? err.message : 'Unable to start Razorpay checkout');
    }
  }

  async function handleReleaseHold() {
    if (!holdState) return;
    await apiFetch('/api/payments/fail', {
      method: 'POST',
      body: JSON.stringify({
        bookingRef: holdState.appointment.booking_ref,
        bookingAccessToken: holdState.accessToken,
        releaseHold: true,
      }),
    }).catch(() => {});
    setHoldState(null);
    setPaymentFailedMsg('');
    setCheckoutError('');
    refreshSlots(selectedDate);
  }

  return (
    <section id="booking" className="border-b border-white/10 bg-[#0D0D10] py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
              Online Reservation
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl">
              Book Your Appointment
            </h2>
            <p className="mt-2 text-sm text-[#A6A29A]">
              Live database slot availability in Asia/Kolkata (IST) with atomic double-booking protection.
            </p>
          </div>
          {holdState && countdownSec > 0 && (
            <div className="flex items-center gap-2 border border-[#D4AF37]/50 bg-[#1A170E] px-4 py-2 text-xs text-[#F5F2EB]">
              <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>
                Slot {holdState.appointment.booking_ref} held for{' '}
                <strong className="font-mono-tabular text-[#D4AF37]">
                  {Math.floor(countdownSec / 60)}:{String(countdownSec % 60).padStart(2, '0')}
                </strong>
              </span>
            </div>
          )}
        </div>

        {/* Interactive Step Bar */}
        <div className="mt-6 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
          {STEP_LABELS.map((label, idx) => {
            const stepNum = idx + 1;
            const unlocked =
              stepNum === 1 ||
              (stepNum === 2 && selectedServiceIds.length > 0) ||
              (stepNum === 3 && selectedServiceIds.length > 0) ||
              (stepNum === 4 && selectedServiceIds.length > 0 && Boolean(selectedDate)) ||
              (stepNum === 5 && selectedServiceIds.length > 0 && Boolean(selectedDate) && Boolean(selectedTime)) ||
              (stepNum === 6 &&
                selectedServiceIds.length > 0 &&
                Boolean(selectedDate) &&
                Boolean(selectedTime) &&
                !validateStep5());
            const active = step === stepNum;
            return (
              <button
                key={label}
                type="button"
                disabled={!unlocked}
                onClick={() => setStep(stepNum)}
                className={`min-h-[42px] border px-3 py-2 text-left text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                  active
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0B]'
                    : unlocked
                      ? 'border-white/15 bg-[#121215] text-[#F5F2EB] hover:border-[#D4AF37]/60'
                      : 'cursor-not-allowed border-white/5 bg-[#101013] text-[#5C5A54]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Main Step Panel */}
          <div className="border border-white/10 bg-[#121215] p-5 sm:p-8 lg:col-span-8">
            {step === 1 && (
              <div>
                <h3 className="font-display text-2xl text-[#F5F2EB]">Step 1: Select Services</h3>
                <p className="mt-1 text-xs text-[#A6A29A]">
                  Choose one or more grooming services. Total duration and price update live.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {services.map((svc) => {
                    const checked = selectedServiceIds.includes(svc.id);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => {
                          onToggleService(svc.id);
                          setHoldState(null);
                        }}
                        className={`flex items-start justify-between gap-3 border p-4 text-left transition-colors ${
                          checked
                            ? 'border-[#D4AF37] bg-[#1A170E]'
                            : 'border-white/10 bg-[#0D0D10] hover:border-white/25'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold text-[#F5F2EB]">{svc.name}</div>
                          <div className="mt-1 text-xs text-[#A6A29A]">
                            <span>{svc.category}</span>
                            <span className="mx-1.5">·</span>
                            <span className="font-mono-tabular">{svc.duration_min} min</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                            {formatInr(svc.price_inr)}
                          </span>
                          <span
                            className={`flex h-5 w-5 items-center justify-center border ${
                              checked
                                ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0B]'
                                : 'border-white/25 text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-8 flex justify-end">
                  <button
                    type="button"
                    disabled={selectedServiceIds.length === 0}
                    onClick={() => setStep(2)}
                    className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next: Choose Barber
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <h3 className="font-display text-2xl text-[#F5F2EB]">Step 2: Choose Barber</h3>
                <p className="mt-1 text-xs text-[#A6A29A]">
                  Showing specialists qualified to perform all of your selected services.
                </p>

                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBarber('any');
                      setHoldState(null);
                    }}
                    className={`flex w-full items-center justify-between gap-4 border p-4 text-left transition-colors ${
                      selectedBarberId === 'any'
                        ? 'border-[#D4AF37] bg-[#1A170E]'
                        : 'border-white/10 bg-[#0D0D10] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center border border-[#D4AF37]/40 bg-[#1A170E] text-[#D4AF37]">
                        <Scissors className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#F5F2EB]">
                          Any Available Barber
                        </div>
                        <div className="text-xs text-[#A6A29A]">
                          Automatically assigns the first available specialist for your chosen slot
                        </div>
                      </div>
                    </div>
                    {selectedBarberId === 'any' && <Check className="h-5 w-5 text-[#D4AF37]" />}
                  </button>

                  {eligibleBarbers.map((barber) => {
                    const active = selectedBarberId === barber.id;
                    return (
                      <button
                        key={barber.id}
                        type="button"
                        onClick={() => {
                          onSelectBarber(barber.id);
                          setHoldState(null);
                        }}
                        className={`flex w-full items-center justify-between gap-4 border p-4 text-left transition-colors ${
                          active
                            ? 'border-[#D4AF37] bg-[#1A170E]'
                            : 'border-white/10 bg-[#0D0D10] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {barber.photo_url ? (
                            <img
                              src={barber.photo_url}
                              alt={barber.name}
                              className="h-11 w-11 object-cover border border-white/15"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="flex h-11 w-11 items-center justify-center border border-white/15 bg-[#17171B] text-[#D4AF37]">
                              <User className="h-5 w-5" />
                            </div>
                          )}
                          <div>
                            <div className="text-sm font-semibold text-[#F5F2EB]">
                              {barber.name}{' '}
                              <span className="font-normal text-xs text-[#D4AF37]">
                                · {barber.designation}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#A6A29A]">
                              {barber.specialization} ·{' '}
                              <span className="font-mono-tabular">
                                {formatTime12h(barber.work_start)}–{formatTime12h(barber.work_end)}
                              </span>
                            </div>
                          </div>
                        </div>
                        {active && <Check className="h-5 w-5 text-[#D4AF37] shrink-0" />}
                      </button>
                    );
                  })}

                  {eligibleBarbers.length === 0 && (
                    <div className="border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
                      No single barber is assigned to all selected services together. Try booking Haircut and Skin/Spa services separately.
                    </div>
                  )}
                </div>

                <div className="mt-8 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="min-h-[42px] border border-white/20 px-5 py-2 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={eligibleBarbers.length === 0}
                    onClick={() => setStep(3)}
                    className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:opacity-40"
                  >
                    Next: Select Date
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h3 className="font-display text-2xl text-[#F5F2EB]">Step 3: Appointment Date</h3>
                <p className="mt-1 text-xs text-[#A6A29A]">
                  Past dates, shop holidays, and weekly closing day (
                  {settings.weekly_closed_day && settings.weekly_closed_day !== 'None'
                    ? settings.weekly_closed_day
                    : 'None'}
                  ) are disabled.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
                  {upcomingDates.map((d) => {
                    const active = selectedDate === d.ymd;
                    return (
                      <button
                        key={d.ymd}
                        type="button"
                        disabled={d.disabled}
                        onClick={() => {
                          setSelectedDate(d.ymd);
                          setSelectedTime('');
                          setHoldState(null);
                        }}
                        className={`flex flex-col items-start border p-3 text-left transition-colors ${
                          d.disabled
                            ? 'cursor-not-allowed border-white/5 bg-[#0A0A0B] text-[#5C5A54]'
                            : active
                              ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0B]'
                              : 'border-white/10 bg-[#0D0D10] text-[#F5F2EB] hover:border-[#D4AF37]/60'
                        }`}
                      >
                        <span className="text-[11px] font-medium uppercase opacity-80">
                          {d.weekday}
                        </span>
                        <span className="mt-1 text-xs font-semibold">{d.label}</span>
                        {d.reason && <span className="mt-1 text-[10px] text-red-400/80">{d.reason}</span>}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 border-t border-white/10 pt-5">
                  <label htmlFor="custom-booking-date" className="block text-xs font-medium text-[#A6A29A]">
                    Or pick another future date
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    <Calendar className="h-4 w-4 text-[#D4AF37]" />
                    <input
                      id="custom-booking-date"
                      type="date"
                      min={todayIst}
                      value={selectedDate}
                      onChange={(e) => {
                        setSelectedDate(e.target.value);
                        setSelectedTime('');
                        setHoldState(null);
                      }}
                      className="border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-sm text-[#F5F2EB] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-8 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="min-h-[42px] border border-white/20 px-5 py-2 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!selectedDate}
                    onClick={() => setStep(4)}
                    className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
                  >
                    Next: View Time Slots
                  </button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl text-[#F5F2EB]">
                      Step 4: Select Time Slot
                    </h3>
                    <p className="mt-1 text-xs text-[#A6A29A]">
                      {formatDatePretty(selectedDate)} · {pricing.totalDuration} min service window
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => refreshSlots(selectedDate)}
                    className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-1.5 text-xs text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${slotsData.loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Accessible Legend: color + icon/text label */}
                <div className="mt-4 flex flex-wrap items-center gap-4 border border-white/10 bg-[#0D0D10] px-4 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Green: Available</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-red-300">
                    <AlertCircle className="h-3.5 w-3.5" />
                    <span>Red: Booked</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#8E8A80]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Grey: Unavailable / Break</span>
                  </span>
                </div>

                <div className="mt-6">
                  {slotsData.loading ? (
                    <div className="py-12 text-center text-sm text-[#A6A29A]">
                      Checking live barber availability...
                    </div>
                  ) : slotsData.error ? (
                    <div className="border border-red-500/30 bg-red-950/20 p-4 text-sm text-red-300">
                      {slotsData.error}
                    </div>
                  ) : !slotsData.dateOpen ? (
                    <div className="border border-amber-500/30 bg-amber-950/20 p-6 text-center text-sm text-amber-200">
                      {slotsData.closedReason || 'The salon is closed on the selected date. Please pick another day.'}
                    </div>
                  ) : slotsData.slots.length === 0 ? (
                    <div className="border border-white/10 bg-[#0D0D10] p-6 text-center text-sm text-[#A6A29A]">
                      No slots fit this service duration on {formatDatePretty(selectedDate)}. Try another date.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                      {slotsData.slots.map((slot) => {
                        const isSelected = selectedTime === slot.time && slot.status === 'available';
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            disabled={slot.status !== 'available'}
                            onClick={() => {
                              setSelectedTime(slot.time);
                              setHoldState(null);
                            }}
                            className={`flex min-h-[48px] flex-col items-center justify-center border px-3 py-2 text-center transition-colors ${
                              isSelected
                                ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0B] ring-2 ring-[#D4AF37]/40'
                                : slot.status === 'available'
                                  ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200 hover:border-emerald-400 hover:bg-emerald-900/45'
                                  : slot.status === 'booked'
                                    ? 'cursor-not-allowed border-red-500/30 bg-red-950/30 text-red-300/70'
                                    : 'cursor-not-allowed border-white/10 bg-[#18181C] text-[#706D66]'
                            }`}
                          >
                            <span className="font-mono-tabular text-xs font-semibold">
                              {slot.label}
                            </span>
                            <span className="mt-0.5 text-[10px] uppercase tracking-wider opacity-85">
                              {isSelected
                                ? 'Selected'
                                : slot.status === 'available'
                                  ? 'Available'
                                  : slot.status === 'booked'
                                    ? 'Booked'
                                    : 'Unavailable'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-8 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="min-h-[42px] border border-white/20 px-5 py-2 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!selectedTime}
                    onClick={() => setStep(5)}
                    className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:opacity-40"
                  >
                    Next: Customer Details
                  </button>
                </div>
              </div>
            )}

            {step === 5 && (
              <div>
                <h3 className="font-display text-2xl text-[#F5F2EB]">Step 5: Customer Details</h3>
                <p className="mt-1 text-xs text-[#A6A29A]">
                  Enter your contact details for booking confirmation and WhatsApp updates.
                </p>

                <div className="mt-6 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="bk-name" className="block text-xs font-medium text-[#D6D2C9]">
                        Customer Full Name *
                      </label>
                      <input
                        id="bk-name"
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Rahul Sharma"
                        className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="bk-mobile" className="block text-xs font-medium text-[#D6D2C9]">
                        Mobile Number (+91) *
                      </label>
                      <input
                        id="bk-mobile"
                        type="tel"
                        required
                        value={customerMobile}
                        onChange={(e) => setCustomerMobile(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="bk-email" className="block text-xs font-medium text-[#D6D2C9]">
                      Email Address (Optional)
                    </label>
                    <input
                      id="bk-email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="bk-notes" className="block text-xs font-medium text-[#D6D2C9]">
                      Additional Notes (Optional)
                    </label>
                    <textarea
                      id="bk-notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Preferred fade length, skin sensitivity, or special request..."
                      className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  {/* Coupon Code Input */}
                  <div className="border-t border-white/10 pt-4">
                    <label htmlFor="bk-coupon" className="block text-xs font-medium text-[#D6D2C9]">
                      Promo / Coupon Code
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#A6A29A]" />
                        <input
                          id="bk-coupon"
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder="e.g. FIRST20"
                          className="w-full border border-white/15 bg-[#0A0A0B] py-2.5 pl-9 pr-3.5 font-mono-tabular text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={couponBusy}
                        onClick={handleApplyCoupon}
                        className="min-h-[42px] border border-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0A0B]"
                      >
                        {couponBusy ? 'Checking...' : 'Apply'}
                      </button>
                    </div>
                    {couponError && <p className="mt-1.5 text-xs text-red-400">{couponError}</p>}
                    {appliedCoupon && (
                      <p className="mt-1.5 text-xs text-emerald-400">
                        Applied {appliedCoupon.code} ({appliedCoupon.title}) — saving{' '}
                        {formatInr(appliedCoupon.discountInr)}!
                      </p>
                    )}
                  </div>
                </div>

                {validateStep5() && (customerName || customerMobile) && (
                  <p className="mt-4 text-xs text-amber-300">{validateStep5()}</p>
                )}

                <div className="mt-8 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="min-h-[42px] border border-white/20 px-5 py-2 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(validateStep5())}
                    onClick={() => setStep(6)}
                    className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:opacity-40"
                  >
                    Review Summary &amp; Pay
                  </button>
                </div>
              </div>
            )}

            {step === 6 && (
              <div>
                <h3 className="font-display text-2xl text-[#F5F2EB]">
                  Step 6: Booking Summary &amp; Checkout
                </h3>
                <p className="mt-1 text-xs text-[#A6A29A]">
                  Verify your appointment details and choose your payment method.
                </p>

                <div className="mt-6 border border-white/10 bg-[#0D0D10] p-5 text-sm">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <div className="text-xs text-[#A6A29A]">Guest</div>
                      <div className="mt-0.5 font-semibold text-[#F5F2EB]">{customerName}</div>
                      <div className="font-mono-tabular text-xs text-[#A6A29A]">{customerMobile}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#A6A29A]">Schedule &amp; Barber</div>
                      <div className="mt-0.5 font-semibold text-[#F5F2EB]">
                        {formatDatePretty(selectedDate)} at {formatTime12h(selectedTime)}
                      </div>
                      <div className="text-xs text-[#A6A29A]">
                        Barber:{' '}
                        {selectedBarberId === 'any'
                          ? 'First Available Specialist'
                          : barbers.find((b) => b.id === selectedBarberId)?.name}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Payment Mode Selection */}
                <div className="mt-6">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                    Select Payment Option
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMode('advance')}
                      className={`border p-4 text-left transition-colors ${
                        paymentMode === 'advance'
                          ? 'border-[#D4AF37] bg-[#1A170E]'
                          : 'border-white/10 bg-[#0D0D10] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F5F2EB]">Advance Online</span>
                        <CreditCard className="h-4 w-4 text-[#D4AF37]" />
                      </div>
                      <div className="mt-2 font-mono-tabular text-lg font-semibold text-[#D4AF37]">
                        {formatInr(
                          settings.advance_type === 'fixed'
                            ? Math.min(pricing.total, Math.round(settings.advance_value))
                            : Math.min(pricing.total, Math.max(1, Math.round((pricing.total * settings.advance_value) / 100)))
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#A6A29A]">
                        Rest payable at salon
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentMode('full')}
                      className={`border p-4 text-left transition-colors ${
                        paymentMode === 'full'
                          ? 'border-[#D4AF37] bg-[#1A170E]'
                          : 'border-white/10 bg-[#0D0D10] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F5F2EB]">Full Payment</span>
                        <CreditCard className="h-4 w-4 text-[#D4AF37]" />
                      </div>
                      <div className="mt-2 font-mono-tabular text-lg font-semibold text-[#D4AF37]">
                        {formatInr(pricing.total)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#A6A29A]">
                        UPI · Cards · NetBanking
                      </div>
                    </button>

                    {settings.allow_pay_at_shop === 1 && (
                      <button
                        type="button"
                        onClick={() => setPaymentMode('shop')}
                        className={`border p-4 text-left transition-colors ${
                          paymentMode === 'shop'
                            ? 'border-[#D4AF37] bg-[#1A170E]'
                            : 'border-white/10 bg-[#0D0D10] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#F5F2EB]">Pay at Shop</span>
                          <Store className="h-4 w-4 text-[#D4AF37]" />
                        </div>
                        <div className="mt-2 font-mono-tabular text-lg font-semibold text-[#F5F2EB]">
                          ₹0 Now
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#A6A29A]">
                          Pay {formatInr(pricing.total)} at counter
                        </div>
                      </button>
                    )}
                  </div>
                </div>

                {paymentMode !== 'shop' && !integrations.razorpayConfigured && (
                  <div className="mt-5 border border-amber-500/40 bg-amber-950/20 p-4 text-xs text-amber-200">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <div>
                        <div className="font-semibold text-amber-100">
                          Razorpay Credentials Required for Online Payment
                        </div>
                        <p className="mt-1 leading-relaxed">
                          Add <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                          <code className="font-mono">RAZORPAY_KEY_SECRET</code> in environment secrets to enable live or test Razorpay UPI/Card checkout.
                          {settings.allow_pay_at_shop === 1
                            ? ' You can still confirm your appointment right now using Pay at Shop.'
                            : ''}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {checkoutError && (
                  <div className="mt-4 border border-red-500/40 bg-red-950/25 p-3.5 text-xs text-red-300">
                    {checkoutError}
                  </div>
                )}

                {paymentFailedMsg && (
                  <div className="mt-4 border border-red-500/40 bg-red-950/25 p-4 text-xs text-red-200">
                    <div>{paymentFailedMsg}</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleRazorpayCheckout}
                        className="bg-[#D4AF37] px-3 py-1.5 font-semibold text-[#0A0A0B]"
                      >
                        Retry Payment
                      </button>
                      {holdState && (
                        <button
                          type="button"
                          onClick={handleReleaseHold}
                          className="border border-white/20 px-3 py-1.5 text-[#F5F2EB]"
                        >
                          Release Held Slot
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className="min-h-[42px] border border-white/20 px-5 py-2 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    Back
                  </button>

                  {paymentMode === 'shop' ? (
                    <button
                      type="button"
                      disabled={checkoutBusy}
                      onClick={handleConfirmPayAtShop}
                      className="min-h-[46px] bg-[#D4AF37] px-7 py-3 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:opacity-50"
                    >
                      {checkoutBusy ? 'Confirming Slot...' : 'Confirm Booking (Pay at Shop)'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={checkoutBusy || !integrations.razorpayConfigured}
                      onClick={handleRazorpayCheckout}
                      className="min-h-[46px] bg-[#D4AF37] px-7 py-3 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {checkoutBusy
                        ? 'Opening Razorpay...'
                        : `Pay ${formatInr(pricing.advance)} with Razorpay`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Live Summary Sidebar */}
          <aside className="lg:col-span-4">
            <div className="border border-white/10 bg-[#121215] p-6">
              <h4 className="font-display text-xl font-semibold text-[#F5F2EB]">
                Appointment Summary
              </h4>

              {chosenServices.length === 0 ? (
                <p className="mt-4 text-xs text-[#A6A29A]">
                  Select one or more services on the left to compute pricing and available barber slots.
                </p>
              ) : (
                <>
                  <ul className="mt-4 divide-y divide-white/10 border-t border-b border-white/10">
                    {chosenServices.map((s) => (
                      <li key={s.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-[#F5F2EB]">{s.name}</div>
                          <div className="font-mono-tabular text-[#A6A29A]">{s.duration_min} min</div>
                        </div>
                        <div className="font-mono-tabular font-semibold text-[#F5F2EB]">
                          {formatInr(s.price_inr)}
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 space-y-2 text-xs">
                    <div className="flex justify-between text-[#A6A29A]">
                      <span>Barber</span>
                      <span className="text-[#F5F2EB]">
                        {selectedBarberId === 'any'
                          ? 'Any Available'
                          : barbers.find((b) => b.id === selectedBarberId)?.name || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#A6A29A]">
                      <span>Date</span>
                      <span className="text-[#F5F2EB]">{formatDatePretty(selectedDate)}</span>
                    </div>
                    <div className="flex justify-between text-[#A6A29A]">
                      <span>Time</span>
                      <span className="font-mono-tabular text-[#F5F2EB]">
                        {selectedTime ? formatTime12h(selectedTime) : 'Not selected'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#A6A29A]">
                      <span>Total Duration</span>
                      <span className="font-mono-tabular text-[#F5F2EB]">
                        {pricing.totalDuration} min
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs">
                    <div className="flex justify-between text-[#A6A29A]">
                      <span>Subtotal</span>
                      <span className="font-mono-tabular text-[#F5F2EB]">
                        {formatInr(pricing.subtotal)}
                      </span>
                    </div>
                    {pricing.discount > 0 && (
                      <div className="flex justify-between text-emerald-400">
                        <span>Discount ({appliedCoupon?.code})</span>
                        <span className="font-mono-tabular">-{formatInr(pricing.discount)}</span>
                      </div>
                    )}
                    {pricing.tax > 0 && (
                      <div className="flex justify-between text-[#A6A29A]">
                        <span>Taxes ({settings.tax_percent}%)</span>
                        <span className="font-mono-tabular text-[#F5F2EB]">
                          {formatInr(pricing.tax)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-white/10 pt-2 text-sm font-semibold text-[#F5F2EB]">
                      <span>Final Amount</span>
                      <span className="font-mono-tabular text-[#D4AF37]">
                        {formatInr(pricing.total)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#D6D2C9]">
                      <span>Payable Now</span>
                      <span className="font-mono-tabular font-semibold">
                        {formatInr(pricing.advance)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#A6A29A]">
                      <span>Remaining at Salon</span>
                      <span className="font-mono-tabular">{formatInr(pricing.balance)}</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
