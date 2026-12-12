import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import type { AppointmentRecord } from '../shared/types.ts';
import { apiFetch, type BootstrapPayload } from './lib/api.ts';
import { Navbar } from './components/Navbar.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { AboutAndGallery } from './components/AboutAndGallery.tsx';
import { ServicesAndOffers } from './components/ServicesAndOffers.tsx';
import { BarbersSection } from './components/BarbersSection.tsx';
import { BookingWizard } from './components/BookingWizard.tsx';
import { BookingConfirmationModal } from './components/BookingConfirmationModal.tsx';
import { ReviewsAndContact } from './components/ReviewsAndContact.tsx';
import { CustomerDashboardModal } from './components/CustomerDashboardModal.tsx';
import { AdminDashboardModal } from './components/AdminDashboardModal.tsx';

export default function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedServiceIds, setSelectedServiceIds] = useState<number[]>([]);
  const [selectedBarberId, setSelectedBarberId] = useState<number | 'any'>('any');
  const [couponFromOffer, setCouponFromOffer] = useState<string>('');
  const [preselectedDate, setPreselectedDate] = useState<string | undefined>(undefined);
  const [preselectedTime, setPreselectedTime] = useState<string | undefined>(undefined);
  const [stepSignal, setStepSignal] = useState<number>(0);

  const [confirmedBooking, setConfirmedBooking] = useState<AppointmentRecord | null>(null);
  const [customerPortalOpen, setCustomerPortalOpen] = useState(false);
  const [adminPortalOpen, setAdminPortalOpen] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const payload = await apiFetch<BootstrapPayload>('/api/bootstrap');
      setData(payload);
      setLoadError(null);
      setSelectedServiceIds((prev) => {
        if (prev.length > 0) return prev;
        return payload.services[0] ? [payload.services[0].id] : [];
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to salon server');
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  function scrollToId(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleToggleService(serviceId: number) {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId]
    );
  }

  function handleBookWithBarber(barberId: number | 'any', slotTime?: string, dateStr?: string) {
    setSelectedBarberId(barberId);
    if (dateStr) setPreselectedDate(dateStr);
    if (slotTime) setPreselectedTime(slotTime);
    setStepSignal((n) => n + 1);
    scrollToId('booking');
  }

  function handleSelectCoupon(code: string) {
    setCouponFromOffer(code);
    scrollToId('booking');
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0B] p-6 text-center">
        <div className="max-w-md border border-white/15 bg-[#121215] p-8">
          <h1 className="font-display text-2xl text-[#F5F2EB]">Unable to load salon booking system</h1>
          <p className="mt-2 text-sm text-[#A6A29A]">{loadError}</p>
          <button
            type="button"
            onClick={loadBootstrap}
            className="mt-6 bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#0A0A0B]"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0B]">
        <div className="text-center">
          <div className="font-display text-3xl text-[#F5F2EB]">Cut Zone Unisex Salon</div>
          <p className="mt-2 text-xs text-[#A6A29A]">Loading services &amp; live chair schedule...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-[#F5F2EB]">
      <Navbar
        shopName={data.settings.shop_name}
        onBookClick={() => scrollToId('booking')}
        onOpenCustomerPortal={() => setCustomerPortalOpen(true)}
        onOpenAdminPortal={() => setAdminPortalOpen(true)}
      />

      <main>
        <HeroSection
          settings={data.settings}
          onBookClick={() => scrollToId('booking')}
          onExploreServices={() => scrollToId('services')}
        />

        <AboutAndGallery settings={data.settings} />

        <ServicesAndOffers
          services={data.services}
          coupons={data.coupons}
          selectedServiceIds={selectedServiceIds}
          onToggleService={handleToggleService}
          onBookSelected={() => scrollToId('booking')}
          onSelectCoupon={handleSelectCoupon}
        />

        <BarbersSection
          barbers={data.barbers}
          services={data.services}
          onBookWithBarber={handleBookWithBarber}
        />

        <BookingWizard
          settings={data.settings}
          services={data.services}
          barbers={data.barbers}
          integrations={data.integrations}
          selectedServiceIds={selectedServiceIds}
          onToggleService={handleToggleService}
          selectedBarberId={selectedBarberId}
          onSelectBarber={setSelectedBarberId}
          initialCouponCode={couponFromOffer}
          preselectedDate={preselectedDate}
          preselectedTime={preselectedTime}
          activeStepSignal={stepSignal}
          onBookingConfirmed={(appointment) => {
            setConfirmedBooking(appointment);
            loadBootstrap();
          }}
        />

        <ReviewsAndContact settings={data.settings} reviews={data.reviews} />
      </main>

      <footer className="bg-[#08080A] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 text-xs text-[#A6A29A] sm:flex-row sm:items-center sm:px-6">
          <div>
            <div className="font-display text-lg font-semibold text-[#F5F2EB]">
              {data.settings.shop_name}
            </div>
            <p className="mt-1">{data.settings.address}</p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <a href="#services" className="hover:text-[#F5F2EB]">
              Services
            </a>
            <a href="#barbers" className="hover:text-[#F5F2EB]">
              Barbers
            </a>
            <a href="#booking" className="hover:text-[#F5F2EB]">
              Book Now
            </a>
            <button
              type="button"
              onClick={() => setCustomerPortalOpen(true)}
              className="hover:text-[#F5F2EB]"
            >
              My Bookings
            </button>
            <button
              type="button"
              onClick={() => setAdminPortalOpen(true)}
              className="inline-flex items-center gap-1.5 text-[#D4AF37] hover:underline"
            >
              <Lock className="h-3 w-3" />
              <span>Owner Admin</span>
            </button>
          </div>
        </div>
      </footer>

      {confirmedBooking && (
        <BookingConfirmationModal
          appointment={confirmedBooking}
          settings={data.settings}
          onClose={() => setConfirmedBooking(null)}
        />
      )}

      {customerPortalOpen && (
        <CustomerDashboardModal
          settings={data.settings}
          onClose={() => setCustomerPortalOpen(false)}
          onAppointmentsChanged={loadBootstrap}
        />
      )}

      {adminPortalOpen && (
        <AdminDashboardModal
          onClose={() => setAdminPortalOpen(false)}
          onDataUpdated={loadBootstrap}
        />
      )}
    </div>
  );
}
