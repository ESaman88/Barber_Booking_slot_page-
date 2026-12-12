import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  CalendarDays,
  Check,
  LogOut,
  Plus,
  Scissors,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AppointmentRecord,
  BarberProfile,
  BusinessSettings,
  CouponItem,
  IntegrationStatus,
  ReviewItem,
  ServiceItem,
} from '../../shared/types.ts';
import { apiFetch, formatDatePretty, formatInr, formatTime12h } from '../lib/api.ts';

interface AdminDashboardModalProps {
  onClose: () => void;
  onDataUpdated: () => void;
}

type AdminSection =
  | 'overview'
  | 'appointments'
  | 'services'
  | 'barbers'
  | 'promotions'
  | 'customers'
  | 'settings';

export function AdminDashboardModal({ onClose, onDataUpdated }: AdminDashboardModalProps) {
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    claimed: boolean;
    envOverride: boolean;
    ownerEmailHint: string | null;
  }>({ loaded: false, claimed: true, envOverride: false, ownerEmailHint: null });

  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('Md. Shakeel');
  const [passwordInput, setPasswordInput] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [section, setSection] = useState<AdminSection>('overview');
  const [notice, setNotice] = useState<{ text?: string; err?: string }>({});

  const [overview, setOverview] = useState<{
    kpis: Record<string, number>;
    dailyRevenue: Array<{ date: string; bookings: number; revenue: number }>;
    popularServices: Array<{ name: string; count: number; revenue: number }>;
    barberReport: Array<{ name: string; bookings: number; completed: number; totalValue: number }>;
    paymentReport: Array<{ status: string; count: number; amount: number }>;
    integrations: IntegrationStatus;
  } | null>(null);

  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [filterQuery, setFilterQuery] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterBarber, setFilterBarber] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [newSvc, setNewSvc] = useState({
    name: '',
    category: 'Haircut',
    description: '',
    price_inr: 199,
    duration_min: 30,
  });

  const [barbers, setBarbers] = useState<BarberProfile[]>([]);
  const [newBarber, setNewBarber] = useState({
    name: '',
    designation: 'Hair Stylist',
    specialization: 'Haircuts & Beard Styling',
    experience_text: 'Stylist',
    work_start: '10:00',
    work_end: '21:00',
    break_start: '14:00',
    break_end: '14:30',
  });

  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    title: '',
    description: '',
    discount_type: 'percent' as 'percent' | 'fixed',
    discount_value: 15,
    min_booking_inr: 199,
    max_discount_inr: 150,
    expiry_date: '2027-12-31',
    usage_limit: 100,
  });
  const [reviews, setReviews] = useState<ReviewItem[]>([]);

  const [customersData, setCustomersData] = useState<{
    customers: Array<{
      id: number;
      name: string;
      mobile: string;
      email: string | null;
      total_bookings: number;
      total_spend: number;
      created_at: string;
    }>;
    enquiries: Array<{
      id: number;
      name: string;
      mobile: string;
      email: string | null;
      message: string;
      created_at: string;
    }>;
  }>({ customers: [], enquiries: [] });

  const [settingsForm, setSettingsForm] = useState<BusinessSettings | null>(null);

  useEffect(() => {
    apiFetch<{ claimed: boolean; envOverride: boolean; ownerEmailHint: string | null }>(
      '/api/admin/auth-status'
    )
      .then((res) => {
        setAuthStatus({ loaded: true, ...res });
        if (res.ownerEmailHint) setEmailInput(res.ownerEmailHint);
      })
      .catch(() => setAuthStatus({ loaded: true, claimed: true, envOverride: false, ownerEmailHint: null }));
  }, []);

  async function refreshAll(authToken: string) {
    try {
      const [ov, apps, svcs, brbs, cpns, revs, custs, sets] = await Promise.all([
        apiFetch<NonNullable<typeof overview>>('/api/admin/overview', { token: authToken }),
        apiFetch<{ appointments: AppointmentRecord[] }>('/api/admin/appointments', { token: authToken }),
        apiFetch<{ services: ServiceItem[] }>('/api/admin/services', { token: authToken }),
        apiFetch<{ barbers: BarberProfile[] }>('/api/admin/barbers', { token: authToken }),
        apiFetch<{ coupons: CouponItem[] }>('/api/admin/coupons', { token: authToken }),
        apiFetch<{ reviews: ReviewItem[] }>('/api/admin/reviews', { token: authToken }),
        apiFetch<typeof customersData>('/api/admin/customers', { token: authToken }),
        apiFetch<{ settings: BusinessSettings }>('/api/admin/settings', { token: authToken }),
      ]);
      setOverview(ov);
      setAppointments(apps.appointments);
      setServices(svcs.services);
      setBarbers(brbs.barbers);
      setCoupons(cpns.coupons);
      setReviews(revs.reviews);
      setCustomersData(custs);
      setSettingsForm(sets.settings);
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Failed to load admin data' });
    }
  }

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ email: emailInput, name: nameInput, password: passwordInput }),
      });
      setToken(res.token);
      await refreshAll(res.token);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: emailInput, password: passwordInput }),
      });
      setToken(res.token);
      await refreshAll(res.token);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (token) await apiFetch('/api/admin/logout', { method: 'POST', token }).catch(() => {});
    setToken(null);
    setPasswordInput('');
  }

  async function reloadFilteredAppointments() {
    if (!token) return;
    const qs = new URLSearchParams();
    if (filterQuery) qs.set('q', filterQuery);
    if (filterDate) qs.set('date', filterDate);
    if (filterBarber) qs.set('barberId', filterBarber);
    if (filterStatus) qs.set('status', filterStatus);
    const res = await apiFetch<{ appointments: AppointmentRecord[] }>(
      `/api/admin/appointments?${qs.toString()}`,
      { token }
    );
    setAppointments(res.appointments);
  }

  async function updateAppointmentStatus(
    id: number,
    patch: { booking_status?: string; payment_status?: string }
  ) {
    if (!token) return;
    setNotice({});
    try {
      await apiFetch(`/api/admin/appointments/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(patch),
      });
      await Promise.all([reloadFilteredAppointments(), refreshAll(token)]);
      onDataUpdated();
      setNotice({ text: 'Appointment updated.' });
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Update failed' });
    }
  }

  async function handleCreateService(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setNotice({});
    try {
      await apiFetch('/api/admin/services', {
        method: 'POST',
        token,
        body: JSON.stringify(newSvc),
      });
      setNewSvc({ name: '', category: 'Haircut', description: '', price_inr: 199, duration_min: 30 });
      await refreshAll(token);
      onDataUpdated();
      setNotice({ text: 'New service added.' });
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Failed to add service' });
    }
  }

  async function handleUpdateService(svc: ServiceItem, patch: Partial<ServiceItem>) {
    if (!token) return;
    try {
      await apiFetch(`/api/admin/services/${svc.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ ...svc, ...patch }),
      });
      await refreshAll(token);
      onDataUpdated();
      setNotice({ text: `Saved ${svc.name}.` });
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Failed to update service' });
    }
  }

  async function handleDeleteService(id: number) {
    if (!token) return;
    await apiFetch(`/api/admin/services/${id}`, { method: 'DELETE', token });
    await refreshAll(token);
    onDataUpdated();
  }

  async function handleCreateBarber(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    try {
      await apiFetch('/api/admin/barbers', {
        method: 'POST',
        token,
        body: JSON.stringify(newBarber),
      });
      setNewBarber({
        name: '',
        designation: 'Hair Stylist',
        specialization: 'Haircuts & Beard Styling',
        experience_text: 'Stylist',
        work_start: '10:00',
        work_end: '21:00',
        break_start: '14:00',
        break_end: '14:30',
      });
      await refreshAll(token);
      onDataUpdated();
      setNotice({ text: 'Barber profile added.' });
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Failed to add barber' });
    }
  }

  async function handleUpdateBarber(b: BarberProfile, patch: Partial<BarberProfile>) {
    if (!token) return;
    try {
      await apiFetch(`/api/admin/barbers/${b.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ ...b, ...patch }),
      });
      await refreshAll(token);
      onDataUpdated();
      setNotice({ text: `Updated ${b.name}.` });
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Failed to update barber' });
    }
  }

  async function handleDeleteBarber(id: number) {
    if (!token) return;
    try {
      await apiFetch(`/api/admin/barbers/${id}`, { method: 'DELETE', token });
      await refreshAll(token);
      onDataUpdated();
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Cannot delete barber' });
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!token || !settingsForm) return;
    setNotice({});
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        token,
        body: JSON.stringify(settingsForm),
      });
      await refreshAll(token);
      onDataUpdated();
      setNotice({ text: 'Business settings saved and published live.' });
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : 'Failed to save settings' });
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Management Dashboard"
      className="fixed inset-0 z-50 flex flex-col bg-[#09090B] text-[#F5F2EB]"
    >
      {/* Top Bar */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 bg-[#111114] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-5 w-5 text-[#D4AF37]" />
          <span className="font-display text-xl font-semibold tracking-tight">
            Salon Admin Console
          </span>
        </div>
        <div className="flex items-center gap-2">
          {token && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D6D2C9] hover:border-[#D4AF37]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-1.5 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF37]"
          >
            <X className="h-4 w-4" />
            <span>Exit to Website</span>
          </button>
        </div>
      </div>

      {!token ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="w-full max-w-md border border-white/15 bg-[#121215] p-6 sm:p-8">
            {!authStatus.loaded ? (
              <p className="text-center text-sm text-[#A6A29A]">Checking admin access...</p>
            ) : !authStatus.claimed && !authStatus.envOverride ? (
              <form onSubmit={handleBootstrap} className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                    First-Run Owner Setup
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold">
                    Claim Owner Admin Account
                  </h2>
                  <p className="mt-1.5 text-xs text-[#A6A29A]">
                    Set your owner email and password once to lock and protect the admin dashboard.
                  </p>
                </div>

                <div>
                  <label className="block text-xs text-[#D6D2C9]">Owner Name</label>
                  <input
                    type="text"
                    required
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-sm text-[#F5F2EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#D6D2C9]">Owner Email</label>
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="owner@cutzonesalon.in"
                    className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-sm text-[#F5F2EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#D6D2C9]">
                    Choose Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-sm text-[#F5F2EB]"
                  />
                </div>

                {authErr && <p className="text-xs text-red-400">{authErr}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="min-h-[44px] w-full bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
                >
                  {authBusy ? 'Creating Admin...' : 'Claim Admin & Enter Dashboard'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                    Protected Access
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold">Admin Sign In</h2>
                  <p className="mt-1 text-xs text-[#A6A29A]">
                    {authStatus.envOverride
                      ? 'Enter your configured server ADMIN_PASSCODE.'
                      : 'Sign in with your claimed owner email and password.'}
                  </p>
                </div>

                {!authStatus.envOverride && (
                  <div>
                    <label className="block text-xs text-[#D6D2C9]">Admin Email</label>
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-sm text-[#F5F2EB]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-[#D6D2C9]">
                    {authStatus.envOverride ? 'Admin Passcode' : 'Password'}
                  </label>
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-sm text-[#F5F2EB]"
                  />
                </div>

                {authErr && <p className="text-xs text-red-400">{authErr}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="min-h-[44px] w-full bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
                >
                  {authBusy ? 'Verifying...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar Navigation */}
          <aside className="hidden w-60 shrink-0 border-r border-white/10 bg-[#0E0E11] p-4 md:block">
            <nav className="space-y-1">
              {(
                [
                  { id: 'overview', label: 'Overview & Reports', icon: BarChart3 },
                  { id: 'appointments', label: 'Appointments', icon: CalendarDays },
                  { id: 'services', label: 'Services & Pricing', icon: Scissors },
                  { id: 'barbers', label: 'Barbers & Shifts', icon: Users },
                  { id: 'promotions', label: 'Coupons & Reviews', icon: Tag },
                  { id: 'customers', label: 'Customers & Enquiries', icon: Users },
                  { id: 'settings', label: 'Business Settings', icon: Settings },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#D4AF37] text-[#0A0A0B]'
                        : 'text-[#A6A29A] hover:bg-white/5 hover:text-[#F5F2EB]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main Admin Viewport */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-8">
            {/* Mobile section tabs */}
            <div className="mb-6 flex flex-wrap gap-1 border border-white/10 bg-[#121215] p-1 md:hidden">
              {(
                ['overview', 'appointments', 'services', 'barbers', 'promotions', 'customers', 'settings'] as AdminSection[]
              ).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold capitalize ${
                    section === id ? 'bg-[#D4AF37] text-[#0A0A0B]' : 'text-[#A6A29A]'
                  }`}
                >
                  {id}
                </button>
              ))}
            </div>

            {notice.err && (
              <div className="mb-4 border border-red-500/40 bg-red-950/25 p-3 text-xs text-red-300">
                {notice.err}
              </div>
            )}
            {notice.text && (
              <div className="mb-4 border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-300">
                {notice.text}
              </div>
            )}

            {section === 'overview' && overview && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                  {[
                    { label: 'Total Bookings', val: overview.kpis.totalBookings },
                    { label: "Today's Slots", val: overview.kpis.todayBookings },
                    { label: 'Upcoming', val: overview.kpis.upcomingBookings },
                    { label: 'Completed', val: overview.kpis.completedBookings },
                    { label: 'Cancelled', val: overview.kpis.cancelledBookings },
                    { label: 'Collected Revenue', val: formatInr(overview.kpis.totalRevenue) },
                    { label: 'Pending Balance', val: formatInr(overview.kpis.pendingPayments) },
                  ].map((kpi) => (
                    <div key={kpi.label} className="border border-white/10 bg-[#121215] p-4">
                      <div className="text-[11px] text-[#A6A29A]">{kpi.label}</div>
                      <div className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
                        {kpi.val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Integration Readiness Panel */}
                <div className="border border-white/10 bg-[#121215] p-5">
                  <h3 className="text-sm font-semibold text-[#F5F2EB]">
                    Payment &amp; Notification Gateway Status
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
                    <div className="border border-white/10 bg-[#0A0A0B] p-4">
                      <div className="font-semibold text-[#F5F2EB]">Razorpay Checkout</div>
                      <div className="mt-1 text-[#A6A29A]">
                        Status:{' '}
                        <span
                          className={
                            overview.integrations.razorpayConfigured ? 'text-emerald-400' : 'text-amber-300'
                          }
                        >
                          {overview.integrations.razorpayConfigured
                            ? `Connected (${overview.integrations.razorpayMode.toUpperCase()} mode)`
                            : 'Not configured'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#8E8A80]">
                        Configure <code className="font-mono">RAZORPAY_KEY_ID</code> &amp;{' '}
                        <code className="font-mono">RAZORPAY_KEY_SECRET</code> in Secrets.
                      </p>
                    </div>
                    <div className="border border-white/10 bg-[#0A0A0B] p-4">
                      <div className="font-semibold text-[#F5F2EB]">WhatsApp Business API</div>
                      <div className="mt-1 text-[#A6A29A]">
                        Status:{' '}
                        <span
                          className={
                            overview.integrations.whatsappConfigured ? 'text-emerald-400' : 'text-amber-300'
                          }
                        >
                          {overview.integrations.whatsappConfigured ? 'Connected' : 'Manual click-to-chat only'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#8E8A80]">
                        Add <code className="font-mono">WHATSAPP_API_TOKEN</code> &amp;{' '}
                        <code className="font-mono">WHATSAPP_PHONE_NUMBER_ID</code> for automated alerts.
                      </p>
                    </div>
                    <div className="border border-white/10 bg-[#0A0A0B] p-4">
                      <div className="font-semibold text-[#F5F2EB]">Email SMTP Alerts</div>
                      <div className="mt-1 text-[#A6A29A]">
                        Status:{' '}
                        <span
                          className={
                            overview.integrations.emailConfigured ? 'text-emerald-400' : 'text-amber-300'
                          }
                        >
                          {overview.integrations.emailConfigured ? 'Connected' : 'Not configured'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#8E8A80]">
                        Add <code className="font-mono">SMTP_HOST</code>,{' '}
                        <code className="font-mono">SMTP_USER</code>, and{' '}
                        <code className="font-mono">SMTP_PASS</code>.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Reports Grid */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="border border-white/10 bg-[#121215] p-5">
                    <h3 className="text-sm font-semibold text-[#F5F2EB]">Popular Services</h3>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-[#A6A29A]">
                          <tr>
                            <th className="py-2">Service</th>
                            <th className="py-2 text-right">Bookings</th>
                            <th className="py-2 text-right">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {overview.popularServices.map((s) => (
                            <tr key={s.name}>
                              <td className="py-2.5 text-[#F5F2EB]">{s.name}</td>
                              <td className="py-2.5 text-right font-mono-tabular">{s.count}</td>
                              <td className="py-2.5 text-right font-mono-tabular text-[#D4AF37]">
                                {formatInr(s.revenue)}
                              </td>
                            </tr>
                          ))}
                          {overview.popularServices.length === 0 && (
                            <tr>
                              <td colSpan={3} className="py-6 text-center text-[#A6A29A]">
                                No booking data yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="border border-white/10 bg-[#121215] p-5">
                    <h3 className="text-sm font-semibold text-[#F5F2EB]">Barber-wise Bookings</h3>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-[#A6A29A]">
                          <tr>
                            <th className="py-2">Barber</th>
                            <th className="py-2 text-right">Bookings</th>
                            <th className="py-2 text-right">Completed</th>
                            <th className="py-2 text-right">Total Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {overview.barberReport.map((b) => (
                            <tr key={b.name}>
                              <td className="py-2.5 text-[#F5F2EB]">{b.name}</td>
                              <td className="py-2.5 text-right font-mono-tabular">{b.bookings}</td>
                              <td className="py-2.5 text-right font-mono-tabular">{b.completed}</td>
                              <td className="py-2.5 text-right font-mono-tabular text-[#D4AF37]">
                                {formatInr(b.totalValue)}
                              </td>
                            </tr>
                          ))}
                          {overview.barberReport.length === 0 && (
                            <tr>
                              <td colSpan={4} className="py-6 text-center text-[#A6A29A]">
                                No barber bookings recorded yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {section === 'appointments' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end gap-3 border border-white/10 bg-[#121215] p-4">
                  <div className="flex-1 min-w-[180px]">
                    <label className="block text-[11px] text-[#A6A29A]">Search Customer / Booking ID</label>
                    <input
                      type="text"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="Name, mobile, or CZ-..."
                      className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#A6A29A]">Date</label>
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="mt-1 border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#A6A29A]">Barber</label>
                    <select
                      value={filterBarber}
                      onChange={(e) => setFilterBarber(e.target.value)}
                      className="mt-1 border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    >
                      <option value="">All Barbers</option>
                      {barbers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#A6A29A]">Status</label>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="mt-1 border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    >
                      <option value="">All Statuses</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={reloadFilteredAppointments}
                    className="min-h-[36px] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0A0B]"
                  >
                    Filter
                  </button>
                </div>

                <div className="overflow-x-auto border border-white/10 bg-[#121215]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-[#0A0A0B] text-[#A6A29A]">
                      <tr>
                        <th className="px-4 py-3">Booking ID</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Barber &amp; Slot</th>
                        <th className="px-4 py-3">Services</th>
                        <th className="px-4 py-3 text-right">Amount / Paid</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {appointments.map((app) => (
                        <tr key={app.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-mono-tabular font-semibold text-[#D4AF37]">
                            {app.booking_ref}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#F5F2EB]">{app.customer_name}</div>
                            <div className="font-mono-tabular text-[#A6A29A]">{app.customer_mobile}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-[#F5F2EB]">{app.barber_name}</div>
                            <div className="font-mono-tabular text-[#A6A29A]">
                              {formatDatePretty(app.appointment_date)} · {formatTime12h(app.start_time)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#D6D2C9]">
                            {app.services.map((s) => s.service_name).join(', ')}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular">
                            <div className="font-semibold text-[#F5F2EB]">{formatInr(app.total_inr)}</div>
                            <div className="text-[11px] text-[#A6A29A]">
                              Paid {formatInr(app.advance_inr)} · {app.payment_status}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#F5F2EB]">{app.booking_status}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {app.booking_status === 'Confirmed' && (
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(app.id, { booking_status: 'Completed' })}
                                  className="border border-emerald-500/40 px-2 py-1 text-[11px] text-emerald-300"
                                >
                                  Complete
                                </button>
                              )}
                              {app.payment_status !== 'Paid' && app.booking_status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(app.id, { payment_status: 'Paid' })}
                                  className="border border-[#D4AF37]/40 px-2 py-1 text-[11px] text-[#D4AF37]"
                                >
                                  Mark Paid
                                </button>
                              )}
                              {app.booking_status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(app.id, { booking_status: 'Cancelled' })}
                                  className="border border-red-500/40 px-2 py-1 text-[11px] text-red-300"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {appointments.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#A6A29A]">
                            No appointments match the current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {section === 'services' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateService}
                  className="grid grid-cols-1 gap-3 border border-white/10 bg-[#121215] p-5 sm:grid-cols-6"
                >
                  <input
                    type="text"
                    required
                    placeholder="Service Name"
                    value={newSvc.name}
                    onChange={(e) => setNewSvc({ ...newSvc, name: e.target.value })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB] sm:col-span-2"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Category"
                    value={newSvc.category}
                    onChange={(e) => setNewSvc({ ...newSvc, category: e.target.value })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="Price ₹"
                    value={newSvc.price_inr}
                    onChange={(e) => setNewSvc({ ...newSvc, price_inr: Number(e.target.value) })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                  />
                  <input
                    type="number"
                    required
                    min={5}
                    placeholder="Mins"
                    value={newSvc.duration_min}
                    onChange={(e) => setNewSvc({ ...newSvc, duration_min: Number(e.target.value) })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0A0B]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Service</span>
                  </button>
                  <input
                    type="text"
                    placeholder="Description"
                    value={newSvc.description}
                    onChange={(e) => setNewSvc({ ...newSvc, description: e.target.value })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB] sm:col-span-6"
                  />
                </form>

                <div className="space-y-2">
                  {services.map((svc) => (
                    <div
                      key={svc.id}
                      className="grid grid-cols-1 items-center gap-3 border border-white/10 bg-[#121215] p-4 sm:grid-cols-12"
                    >
                      <input
                        type="text"
                        defaultValue={svc.name}
                        onBlur={(e) => {
                          if (e.target.value !== svc.name) handleUpdateService(svc, { name: e.target.value });
                        }}
                        className="border border-white/10 bg-[#0A0A0B] px-2.5 py-1.5 text-xs font-semibold text-[#F5F2EB] sm:col-span-3"
                      />
                      <input
                        type="text"
                        defaultValue={svc.description}
                        onBlur={(e) => {
                          if (e.target.value !== svc.description)
                            handleUpdateService(svc, { description: e.target.value });
                        }}
                        className="border border-white/10 bg-[#0A0A0B] px-2.5 py-1.5 text-xs text-[#A6A29A] sm:col-span-4"
                      />
                      <input
                        type="number"
                        defaultValue={svc.price_inr}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v > 0 && v !== svc.price_inr) handleUpdateService(svc, { price_inr: v });
                        }}
                        className="border border-white/10 bg-[#0A0A0B] px-2.5 py-1.5 font-mono-tabular text-xs text-[#D4AF37] sm:col-span-2"
                      />
                      <input
                        type="number"
                        defaultValue={svc.duration_min}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v >= 5 && v !== svc.duration_min) handleUpdateService(svc, { duration_min: v });
                        }}
                        className="border border-white/10 bg-[#0A0A0B] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F5F2EB] sm:col-span-1"
                      />
                      <div className="flex items-center justify-end gap-2 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() => handleUpdateService(svc, { active: svc.active ? 0 : 1 })}
                          className={`border px-2.5 py-1.5 text-[11px] font-semibold ${
                            svc.active
                              ? 'border-emerald-500/40 text-emerald-300'
                              : 'border-white/20 text-[#A6A29A]'
                          }`}
                        >
                          {svc.active ? 'Active' : 'Disabled'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${svc.name}`}
                          onClick={() => handleDeleteService(svc.id)}
                          className="border border-red-500/30 p-1.5 text-red-300 hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section === 'barbers' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateBarber}
                  className="grid grid-cols-1 gap-3 border border-white/10 bg-[#121215] p-5 sm:grid-cols-4"
                >
                  <input
                    type="text"
                    required
                    placeholder="Barber Name"
                    value={newBarber.name}
                    onChange={(e) => setNewBarber({ ...newBarber, name: e.target.value })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                  />
                  <input
                    type="text"
                    placeholder="Designation"
                    value={newBarber.designation}
                    onChange={(e) => setNewBarber({ ...newBarber, designation: e.target.value })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                  />
                  <input
                    type="text"
                    placeholder="Specialization"
                    value={newBarber.specialization}
                    onChange={(e) => setNewBarber({ ...newBarber, specialization: e.target.value })}
                    className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0A0B]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Barber</span>
                  </button>
                </form>

                <div className="space-y-3">
                  {barbers.map((b) => (
                    <div key={b.id} className="border border-white/10 bg-[#121215] p-5 space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                        <input
                          type="text"
                          defaultValue={b.name}
                          onBlur={(e) => {
                            if (e.target.value !== b.name) handleUpdateBarber(b, { name: e.target.value });
                          }}
                          className="border border-white/10 bg-[#0A0A0B] px-3 py-2 text-xs font-semibold text-[#F5F2EB]"
                        />
                        <input
                          type="text"
                          defaultValue={b.designation}
                          onBlur={(e) => {
                            if (e.target.value !== b.designation)
                              handleUpdateBarber(b, { designation: e.target.value });
                          }}
                          className="border border-white/10 bg-[#0A0A0B] px-3 py-2 text-xs text-[#D4AF37]"
                        />
                        <input
                          type="text"
                          defaultValue={b.specialization}
                          onBlur={(e) => {
                            if (e.target.value !== b.specialization)
                              handleUpdateBarber(b, { specialization: e.target.value });
                          }}
                          className="border border-white/10 bg-[#0A0A0B] px-3 py-2 text-xs text-[#D6D2C9]"
                        />
                        <input
                          type="text"
                          defaultValue={b.experience_text}
                          onBlur={(e) => {
                            if (e.target.value !== b.experience_text)
                              handleUpdateBarber(b, { experience_text: e.target.value });
                          }}
                          className="border border-white/10 bg-[#0A0A0B] px-3 py-2 text-xs text-[#A6A29A]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[#A6A29A]">Shift:</span>
                          <input
                            type="time"
                            defaultValue={b.work_start}
                            onBlur={(e) => handleUpdateBarber(b, { work_start: e.target.value })}
                            className="border border-white/10 bg-[#0A0A0B] px-2 py-1 font-mono-tabular text-[#F5F2EB]"
                          />
                          <span>to</span>
                          <input
                            type="time"
                            defaultValue={b.work_end}
                            onBlur={(e) => handleUpdateBarber(b, { work_end: e.target.value })}
                            className="border border-white/10 bg-[#0A0A0B] px-2 py-1 font-mono-tabular text-[#F5F2EB]"
                          />
                          <span className="ml-2 text-[#A6A29A]">Break:</span>
                          <input
                            type="time"
                            defaultValue={b.break_start}
                            onBlur={(e) => handleUpdateBarber(b, { break_start: e.target.value })}
                            className="border border-white/10 bg-[#0A0A0B] px-2 py-1 font-mono-tabular text-[#F5F2EB]"
                          />
                          <span>to</span>
                          <input
                            type="time"
                            defaultValue={b.break_end}
                            onBlur={(e) => handleUpdateBarber(b, { break_end: e.target.value })}
                            className="border border-white/10 bg-[#0A0A0B] px-2 py-1 font-mono-tabular text-[#F5F2EB]"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleUpdateBarber(b, { active: b.active ? 0 : 1 })}
                            className={`border px-3 py-1.5 font-semibold ${
                              b.active
                                ? 'border-emerald-500/40 text-emerald-300'
                                : 'border-white/20 text-[#A6A29A]'
                            }`}
                          >
                            {b.active ? 'Available' : 'Inactive'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBarber(b.id)}
                            className="border border-red-500/30 p-1.5 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section === 'promotions' && token && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-sm font-semibold text-[#F5F2EB]">Manage Coupons</h3>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch('/api/admin/coupons', {
                        method: 'POST',
                        token,
                        body: JSON.stringify(newCoupon),
                      });
                      setNewCoupon({
                        code: '',
                        title: '',
                        description: '',
                        discount_type: 'percent',
                        discount_value: 15,
                        min_booking_inr: 199,
                        max_discount_inr: 150,
                        expiry_date: '2027-12-31',
                        usage_limit: 100,
                      });
                      await refreshAll(token);
                      onDataUpdated();
                    }}
                    className="mt-3 grid grid-cols-1 gap-3 border border-white/10 bg-[#121215] p-4 sm:grid-cols-5"
                  >
                    <input
                      type="text"
                      required
                      placeholder="CODE"
                      value={newCoupon.code}
                      onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                      className="border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Offer Title"
                      value={newCoupon.title}
                      onChange={(e) => setNewCoupon({ ...newCoupon, title: e.target.value })}
                      className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    />
                    <select
                      value={newCoupon.discount_type}
                      onChange={(e) =>
                        setNewCoupon({
                          ...newCoupon,
                          discount_type: e.target.value === 'fixed' ? 'fixed' : 'percent',
                        })
                      }
                      className="border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="fixed">Fixed (₹)</option>
                    </select>
                    <input
                      type="number"
                      required
                      min={1}
                      placeholder="Value"
                      value={newCoupon.discount_value}
                      onChange={(e) =>
                        setNewCoupon({ ...newCoupon, discount_value: Number(e.target.value) })
                      }
                      className="border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                    />
                    <button
                      type="submit"
                      className="bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0A0B]"
                    >
                      Create Coupon
                    </button>
                  </form>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {coupons.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between border border-white/10 bg-[#121215] p-4 text-xs"
                      >
                        <div>
                          <div className="font-mono-tabular font-semibold text-[#D4AF37]">
                            {c.code} · {c.discount_type === 'percent' ? `${c.discount_value}%` : formatInr(c.discount_value)}
                          </div>
                          <div className="text-[#F5F2EB]">{c.title}</div>
                          <div className="text-[#A6A29A]">
                            Used {c.used_count}/{c.usage_limit} · Exp {c.expiry_date}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/coupons/${c.id}`, {
                                method: 'PATCH',
                                token,
                                body: JSON.stringify({ active: c.active ? 0 : 1 }),
                              });
                              await refreshAll(token);
                              onDataUpdated();
                            }}
                            className="border border-white/20 px-2.5 py-1 text-[11px]"
                          >
                            {c.active ? 'Active' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/coupons/${c.id}`, { method: 'DELETE', token });
                              await refreshAll(token);
                              onDataUpdated();
                            }}
                            className="border border-red-500/30 p-1.5 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-[#F5F2EB]">Review Moderation</h3>
                  <div className="mt-3 space-y-2">
                    {reviews.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-4 border border-white/10 bg-[#121215] p-4 text-xs"
                      >
                        <div className="max-w-xl">
                          <div className="font-semibold text-[#F5F2EB]">
                            {r.customer_name} · {r.rating}/5 ★ ·{' '}
                            <span className="text-[#D4AF37]">{r.status}</span>
                          </div>
                          <p className="mt-1 text-[#A6A29A]">{r.comment}</p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/reviews/${r.id}`, {
                                method: 'PATCH',
                                token,
                                body: JSON.stringify({ status: 'Approved' }),
                              });
                              await refreshAll(token);
                              onDataUpdated();
                            }}
                            className="inline-flex items-center gap-1 border border-emerald-500/40 px-2.5 py-1 text-emerald-300"
                          >
                            <Check className="h-3 w-3" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/reviews/${r.id}`, {
                                method: 'PATCH',
                                token,
                                body: JSON.stringify({ status: 'Rejected' }),
                              });
                              await refreshAll(token);
                              onDataUpdated();
                            }}
                            className="border border-white/20 px-2.5 py-1 text-[#A6A29A]"
                          >
                            Hide
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {section === 'customers' && (
              <div className="space-y-8">
                <div className="border border-white/10 bg-[#121215]">
                  <div className="border-b border-white/10 px-4 py-3 text-sm font-semibold">
                    Customer Directory
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 bg-[#0A0A0B] text-[#A6A29A]">
                        <tr>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Mobile</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3 text-right">Bookings</th>
                          <th className="px-4 py-3 text-right">Total Spend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {customersData.customers.map((c) => (
                          <tr key={c.id}>
                            <td className="px-4 py-3 font-semibold text-[#F5F2EB]">{c.name}</td>
                            <td className="px-4 py-3 font-mono-tabular text-[#D6D2C9]">{c.mobile}</td>
                            <td className="px-4 py-3 text-[#A6A29A]">{c.email || '—'}</td>
                            <td className="px-4 py-3 text-right font-mono-tabular">{c.total_bookings}</td>
                            <td className="px-4 py-3 text-right font-mono-tabular text-[#D4AF37]">
                              {formatInr(c.total_spend)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="border border-white/10 bg-[#121215] p-5">
                  <h3 className="text-sm font-semibold text-[#F5F2EB]">Contact Enquiries</h3>
                  <div className="mt-3 space-y-2">
                    {customersData.enquiries.map((eq) => (
                      <div key={eq.id} className="border border-white/10 bg-[#0A0A0B] p-4 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[#F5F2EB]">
                            {eq.name} ({eq.mobile})
                          </span>
                          <span className="font-mono-tabular text-[#A6A29A]">{eq.created_at}</span>
                        </div>
                        <p className="mt-1.5 text-[#D6D2C9]">{eq.message}</p>
                      </div>
                    ))}
                    {customersData.enquiries.length === 0 && (
                      <p className="text-xs text-[#A6A29A]">No enquiries received yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {section === 'settings' && settingsForm && (
              <form onSubmit={handleSaveSettings} className="max-w-3xl space-y-6">
                <div className="border border-white/10 bg-[#121215] p-6 space-y-4">
                  <h3 className="font-display text-2xl text-[#F5F2EB]">Business Profile</h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Shop Name</label>
                      <input
                        type="text"
                        value={settingsForm.shop_name}
                        onChange={(e) => setSettingsForm({ ...settingsForm, shop_name: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Tagline</label>
                      <input
                        type="text"
                        value={settingsForm.tagline}
                        onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Founder / Owner Name</label>
                      <input
                        type="text"
                        value={settingsForm.founder_name}
                        onChange={(e) => setSettingsForm({ ...settingsForm, founder_name: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Contact Email</label>
                      <input
                        type="email"
                        value={settingsForm.email}
                        onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Phone Number</label>
                      <input
                        type="text"
                        value={settingsForm.phone}
                        onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">WhatsApp Number (digits with country code)</label>
                      <input
                        type="text"
                        value={settingsForm.whatsapp}
                        onChange={(e) => setSettingsForm({ ...settingsForm, whatsapp: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[#A6A29A]">Full Address</label>
                    <input
                      type="text"
                      value={settingsForm.address}
                      onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                      className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                    />
                  </div>
                </div>

                <div className="border border-white/10 bg-[#121215] p-6 space-y-4">
                  <h3 className="font-display text-2xl text-[#F5F2EB]">
                    Hours, Booking &amp; Payment Rules
                  </h3>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Opening Time</label>
                      <input
                        type="time"
                        value={settingsForm.open_time}
                        onChange={(e) => setSettingsForm({ ...settingsForm, open_time: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Closing Time</label>
                      <input
                        type="time"
                        value={settingsForm.close_time}
                        onChange={(e) => setSettingsForm({ ...settingsForm, close_time: e.target.value })}
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Weekly Closed Day</label>
                      <select
                        value={settingsForm.weekly_closed_day}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, weekly_closed_day: e.target.value })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      >
                        {['None', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                          (d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Slot Interval (mins)</label>
                      <input
                        type="number"
                        min={15}
                        step={5}
                        value={settingsForm.booking_interval_min}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, booking_interval_min: Number(e.target.value) })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Slot Hold Duration (mins)</label>
                      <input
                        type="number"
                        min={3}
                        value={settingsForm.hold_duration_min}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, hold_duration_min: Number(e.target.value) })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Default Payment Mode</label>
                      <select
                        value={settingsForm.payment_mode}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            payment_mode: e.target.value as BusinessSettings['payment_mode'],
                          })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      >
                        <option value="advance">Partial Advance</option>
                        <option value="full">Full Online Payment</option>
                        <option value="shop">Pay at Shop</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Advance Type</label>
                      <select
                        value={settingsForm.advance_type}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            advance_type: e.target.value as BusinessSettings['advance_type'],
                          })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 text-xs text-[#F5F2EB]"
                      >
                        <option value="percent">Percentage (%)</option>
                        <option value="fixed">Fixed Amount (₹)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Advance Value</label>
                      <input
                        type="number"
                        min={1}
                        value={settingsForm.advance_value}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, advance_value: Number(e.target.value) })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Tax (%)</label>
                      <input
                        type="number"
                        min={0}
                        value={settingsForm.tax_percent}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, tax_percent: Number(e.target.value) })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Cancel Notice (hrs)</label>
                      <input
                        type="number"
                        min={0}
                        value={settingsForm.cancellation_window_hours}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            cancellation_window_hours: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#A6A29A]">Reschedule Notice (hrs)</label>
                      <input
                        type="number"
                        min={0}
                        value={settingsForm.reschedule_window_hours}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            reschedule_window_hours: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full border border-white/15 bg-[#0A0A0B] px-3 py-2 font-mono-tabular text-xs text-[#F5F2EB]"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 text-xs text-[#F5F2EB]">
                        <input
                          type="checkbox"
                          checked={settingsForm.allow_pay_at_shop === 1}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              allow_pay_at_shop: e.target.checked ? 1 : 0,
                            })
                          }
                        />
                        <span>Allow Pay at Shop</span>
                      </label>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
                >
                  Save Business Settings
                </button>
              </form>
            )}
          </main>
        </div>
      )}
    </div>
  );
}
