import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, Download, LogOut, RefreshCw, User, X } from 'lucide-react';
import type {
  AppointmentRecord,
  BusinessSettings,
  PaymentRecord,
  SlotAvailability,
} from '../../shared/types.ts';
import {
  apiFetch,
  downloadBookingReceipt,
  formatDatePretty,
  formatInr,
  formatTime12h,
  getTodayIstYmd,
} from '../lib/api.ts';

interface CustomerDashboardModalProps {
  settings: BusinessSettings;
  onClose: () => void;
  onAppointmentsChanged: () => void;
}

interface CustomerDashboardPayload {
  customer: { id: number; name: string; mobile: string; email: string | null };
  upcoming: AppointmentRecord[];
  history: AppointmentRecord[];
  payments: PaymentRecord[];
  policy: {
    cancellationWindowHours: number;
    rescheduleWindowHours: number;
  };
}

export function CustomerDashboardModal({
  settings,
  onClose,
  onAppointmentsChanged,
}: CustomerDashboardModalProps) {
  const [token, setToken] = useState<string | null>(null);
  const [mobileInput, setMobileInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<'upcoming' | 'history' | 'payments' | 'profile'>('upcoming');
  const [data, setData] = useState<CustomerDashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text?: string; err?: string }>({});

  const [profName, setProfName] = useState('');
  const [profEmail, setProfEmail] = useState('');

  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentRecord | null>(null);
  const [newDate, setNewDate] = useState(getTodayIstYmd());
  const [newTime, setNewTime] = useState('');
  const [reschedSlots, setReschedSlots] = useState<SlotAvailability[]>([]);
  const [reschedLoading, setReschedLoading] = useState(false);

  async function loadDashboard(authToken: string) {
    setLoadingDash(true);
    try {
      const resp = await apiFetch<CustomerDashboardPayload>('/api/customer/dashboard', {
        token: authToken,
      });
      setData(resp);
      setProfName(resp.customer.name || '');
      setProfEmail(resp.customer.email || '');
    } catch (err) {
      setActionMsg({ err: err instanceof Error ? err.message : 'Unable to load bookings' });
    } finally {
      setLoadingDash(false);
    }
  }

  async function handleRequestOtp(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setDevOtpHint(null);
    setAuthBusy(true);
    try {
      const resp = await apiFetch<{
        sent: boolean;
        deliveryMode: string;
        devOtp?: string;
        message: string;
      }>('/api/customer/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile: mobileInput }),
      });
      setOtpRequested(true);
      setAuthNotice(resp.message);
      if (resp.devOtp) setDevOtpHint(resp.devOtp);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const resp = await apiFetch<{ token: string }>('/api/customer/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile: mobileInput, code: otpInput }),
      });
      setToken(resp.token);
      await loadDashboard(resp.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (token) {
      await apiFetch('/api/customer/logout', { method: 'POST', token }).catch(() => {});
    }
    setToken(null);
    setData(null);
    setOtpRequested(false);
    setOtpInput('');
    setDevOtpHint(null);
  }

  async function handleCancelBooking(bookingRef: string) {
    if (!token) return;
    setActionMsg({});
    try {
      await apiFetch(`/api/customer/appointments/${bookingRef}/cancel`, {
        method: 'POST',
        token,
      });
      setActionMsg({ text: `Appointment ${bookingRef} has been cancelled.` });
      await loadDashboard(token);
      onAppointmentsChanged();
    } catch (err) {
      setActionMsg({ err: err instanceof Error ? err.message : 'Cannot cancel appointment' });
    }
  }

  useEffect(() => {
    if (!rescheduleTarget) return;
    setReschedLoading(true);
    const serviceIds = rescheduleTarget.services.map((s) => s.service_id).join(',');
    apiFetch<{ dateOpen: boolean; slots: SlotAvailability[] }>(
      `/api/slots?date=${encodeURIComponent(newDate)}&serviceIds=${serviceIds}&barberId=${rescheduleTarget.barber_id}`
    )
      .then((res) => {
        setReschedSlots(res.dateOpen ? res.slots : []);
        setNewTime('');
      })
      .catch(() => setReschedSlots([]))
      .finally(() => setReschedLoading(false));
  }, [rescheduleTarget, newDate]);

  async function handleConfirmReschedule() {
    if (!token || !rescheduleTarget || !newTime) return;
    setActionMsg({});
    try {
      await apiFetch(`/api/customer/appointments/${rescheduleTarget.booking_ref}/reschedule`, {
        method: 'POST',
        token,
        body: JSON.stringify({ date: newDate, startTime: newTime }),
      });
      setActionMsg({
        text: `Appointment ${rescheduleTarget.booking_ref} rescheduled to ${formatDatePretty(newDate)} at ${formatTime12h(newTime)}.`,
      });
      setRescheduleTarget(null);
      await loadDashboard(token);
      onAppointmentsChanged();
    } catch (err) {
      setActionMsg({ err: err instanceof Error ? err.message : 'Unable to reschedule' });
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setActionMsg({});
    try {
      await apiFetch('/api/customer/profile', {
        method: 'PATCH',
        token,
        body: JSON.stringify({ name: profName, email: profEmail }),
      });
      setActionMsg({ text: 'Profile updated.' });
      await loadDashboard(token);
    } catch (err) {
      setActionMsg({ err: err instanceof Error ? err.message : 'Unable to update profile' });
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Customer Bookings Dashboard"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4"
    >
      <div className="my-6 w-full max-w-4xl border border-white/15 bg-[#111114] p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
              Customer Portal
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#F5F2EB] sm:text-3xl">
              My Appointments &amp; Receipts
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {token && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-[#D6D2C9] hover:border-[#D4AF37]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close customer portal"
              onClick={onClose}
              className="border border-white/15 p-2 text-[#A6A29A] hover:text-[#F5F2EB]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!token ? (
          <div className="mx-auto max-w-md py-8">
            <h3 className="font-display text-2xl text-[#F5F2EB]">Sign in with Mobile OTP</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A6A29A]">
              Enter the 10-digit mobile number used during booking to view upcoming slots, reschedule, or download receipts.
            </p>

            <form onSubmit={otpRequested ? handleVerifyOtp : handleRequestOtp} className="mt-6 space-y-4">
              <div>
                <label htmlFor="cust-mobile" className="block text-xs font-medium text-[#D6D2C9]">
                  Mobile Number (+91)
                </label>
                <input
                  id="cust-mobile"
                  type="tel"
                  required
                  disabled={otpRequested}
                  value={mobileInput}
                  onChange={(e) => setMobileInput(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5F2EB] disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              {otpRequested && (
                <div>
                  <label htmlFor="cust-otp" className="block text-xs font-medium text-[#D6D2C9]">
                    6-Digit OTP
                  </label>
                  <input
                    id="cust-otp"
                    type="text"
                    required
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 font-mono-tabular text-sm tracking-widest text-[#F5F2EB] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              )}

              {authNotice && <p className="text-xs text-[#D6D2C9]">{authNotice}</p>}
              {devOtpHint && (
                <div className="border border-amber-500/40 bg-amber-950/25 p-3 text-xs text-amber-200">
                  Development Preview OTP: <strong className="font-mono-tabular text-sm">{devOtpHint}</strong>
                </div>
              )}
              {authError && <p className="text-xs text-red-400">{authError}</p>}

              <div className="flex gap-2">
                {otpRequested && (
                  <button
                    type="button"
                    onClick={() => {
                      setOtpRequested(false);
                      setOtpInput('');
                      setDevOtpHint(null);
                    }}
                    className="min-h-[44px] border border-white/15 px-4 text-xs font-medium text-[#D6D2C9]"
                  >
                    Change Number
                  </button>
                )}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="min-h-[44px] flex-1 bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258] disabled:opacity-50"
                >
                  {authBusy ? 'Please wait...' : otpRequested ? 'Verify & Sign In' : 'Request OTP'}
                </button>
              </div>
            </form>
          </div>
        ) : loadingDash && !data ? (
          <div className="py-12 text-center text-sm text-[#A6A29A]">Loading your appointments...</div>
        ) : data ? (
          <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex flex-wrap gap-1 border border-white/10 bg-[#0A0A0B] p-1">
                {(['upcoming', 'history', 'payments', 'profile'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    className={`px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                      tab === t ? 'bg-[#D4AF37] text-[#0A0A0B]' : 'text-[#A6A29A] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {t === 'upcoming'
                      ? `Upcoming (${data.upcoming.length})`
                      : t === 'history'
                        ? `History (${data.history.length})`
                        : t === 'payments'
                          ? `Payments (${data.payments.length})`
                          : 'My Profile'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => loadDashboard(token)}
                className="inline-flex items-center gap-1.5 text-xs text-[#A6A29A] hover:text-[#F5F2EB]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {actionMsg.err && (
              <div className="mt-4 border border-red-500/40 bg-red-950/25 p-3 text-xs text-red-300">
                {actionMsg.err}
              </div>
            )}
            {actionMsg.text && (
              <div className="mt-4 border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-300">
                {actionMsg.text}
              </div>
            )}

            {(tab === 'upcoming' || tab === 'history') && (
              <div className="mt-6 space-y-4">
                {tab === 'upcoming' && (
                  <p className="text-xs text-[#A6A29A]">
                    Shop Policy: Cancel at least {data.policy.cancellationWindowHours} hours ahead · Reschedule at least{' '}
                    {data.policy.rescheduleWindowHours} hours ahead.
                  </p>
                )}

                {(tab === 'upcoming' ? data.upcoming : data.history).length === 0 ? (
                  <div className="border border-white/10 bg-[#0D0D10] p-8 text-center text-sm text-[#A6A29A]">
                    No {tab} appointments found for {data.customer.mobile}.
                  </div>
                ) : (
                  (tab === 'upcoming' ? data.upcoming : data.history).map((app) => (
                    <div
                      key={app.id}
                      className="border border-white/10 bg-[#0D0D10] p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-semibold text-[#D4AF37]">
                              {app.booking_ref}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#F5F2EB]">{app.booking_status}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#A6A29A]">Payment: {app.payment_status}</span>
                          </div>
                          <div className="mt-2 text-base font-semibold text-[#F5F2EB]">
                            {app.services.map((s) => s.service_name).join(' + ')}
                          </div>
                          <div className="mt-1 text-xs text-[#A6A29A]">
                            <span>{formatDatePretty(app.appointment_date)}</span>
                            <span className="mx-1.5">·</span>
                            <span className="font-mono-tabular">{formatTime12h(app.start_time)}</span>
                            <span className="mx-1.5">·</span>
                            <span>Barber: {app.barber_name}</span>
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-mono-tabular text-lg font-semibold text-[#D4AF37]">
                            {formatInr(app.total_inr)}
                          </div>
                          <div className="text-xs text-[#A6A29A]">
                            Paid {formatInr(app.advance_inr)} · Bal {formatInr(app.balance_inr)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                        <button
                          type="button"
                          onClick={() => downloadBookingReceipt(app, settings)}
                          className="inline-flex items-center gap-1.5 border border-white/20 px-3 py-1.5 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF37]"
                        >
                          <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
                          <span>Download Receipt</span>
                        </button>

                        {app.booking_status === 'Confirmed' && tab === 'upcoming' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRescheduleTarget(app);
                                setNewDate(app.appointment_date);
                              }}
                              className="inline-flex items-center gap-1.5 border border-white/20 px-3 py-1.5 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF37]"
                            >
                              <Calendar className="h-3.5 w-3.5 text-[#D4AF37]" />
                              <span>Reschedule</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelBooking(app.booking_ref)}
                              className="border border-red-500/35 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/40"
                            >
                              Cancel Appointment
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'payments' && (
              <div className="mt-6 overflow-x-auto border border-white/10">
                {data.payments.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#A6A29A]">No payment transactions yet.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-[#0A0A0B] text-[#A6A29A]">
                      <tr>
                        <th className="px-4 py-3">Booking ID</th>
                        <th className="px-4 py-3">Gateway / Method</th>
                        <th className="px-4 py-3">Transaction ID</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {data.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-mono-tabular text-[#D4AF37]">{p.booking_ref}</td>
                          <td className="px-4 py-3 text-[#F5F2EB]">{p.method || p.gateway}</td>
                          <td className="px-4 py-3 font-mono-tabular text-[#A6A29A]">
                            {p.razorpay_payment_id || p.receipt_no || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#F5F2EB]">
                            {formatInr(p.amount_inr)}
                          </td>
                          <td className="px-4 py-3 text-[#D6D2C9]">{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {tab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="mt-6 max-w-md space-y-4">
                <div className="flex items-center gap-3 text-sm text-[#D6D2C9]">
                  <User className="h-4 w-4 text-[#D4AF37]" />
                  <span className="font-mono-tabular">{data.customer.mobile}</span>
                </div>
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-medium text-[#D6D2C9]">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="prof-email" className="block text-xs font-medium text-[#D6D2C9]">
                    Email Address
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    value={profEmail}
                    onChange={(e) => setProfEmail(e.target.value)}
                    className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
                >
                  Save Profile
                </button>
              </form>
            )}
          </div>
        ) : null}

        {rescheduleTarget && (
          <div className="mt-6 border border-[#D4AF37]/40 bg-[#0A0A0B] p-5">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-xl text-[#F5F2EB]">
                Reschedule {rescheduleTarget.booking_ref}
              </h4>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="text-xs text-[#A6A29A] hover:text-[#F5F2EB]"
              >
                Cancel
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[#A6A29A]">New Date</label>
                <input
                  type="date"
                  min={getTodayIstYmd()}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="mt-1 w-full border border-white/15 bg-[#121215] px-3 py-2 font-mono-tabular text-sm text-[#F5F2EB]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A6A29A]">Select Available Slot</label>
                {reschedLoading ? (
                  <p className="mt-2 text-xs text-[#A6A29A]">Checking slots...</p>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {reschedSlots
                      .filter((s) => s.status === 'available')
                      .slice(0, 12)
                      .map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          onClick={() => setNewTime(s.time)}
                          className={`border px-2.5 py-1.5 font-mono-tabular text-xs ${
                            newTime === s.time
                              ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0B]'
                              : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    {reschedSlots.filter((s) => s.status === 'available').length === 0 && (
                      <p className="text-xs text-[#A6A29A]">No open slots on this date.</p>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={!newTime}
                onClick={handleConfirmReschedule}
                className="bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#0A0A0B] disabled:opacity-40"
              >
                Confirm Reschedule
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
