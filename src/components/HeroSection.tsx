import { ArrowRight, CalendarCheck2, Clock, MapPin } from 'lucide-react';
import type { BusinessSettings } from '../../shared/types.ts';
import { formatTime12h } from '../lib/api.ts';

interface HeroSectionProps {
  settings: BusinessSettings;
  onBookClick: () => void;
  onExploreServices: () => void;
}

export function HeroSection({ settings, onBookClick, onExploreServices }: HeroSectionProps) {
  return (
    <section id="home" className="relative overflow-hidden border-b border-white/10 bg-[#0A0A0B]">
      <div className="absolute inset-0">
        <img
          src="/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.57_PM_d8520ade.jpeg"
          alt={`${settings.shop_name} interior grooming stations and illuminated mirrors`}
          className="h-full w-full object-cover object-center opacity-50"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0B] via-[#0A0A0B]/85 to-[#0A0A0B]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0B] via-transparent to-[#0A0A0B]/60" />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28 lg:py-32">
        <div className="max-w-2xl">
          <p className="mb-4 text-xs font-medium tracking-[0.18em] uppercase text-[#D4AF37]">
            {settings.tagline}
          </p>

          <h1 className="font-display text-[clamp(2.5rem,5vw,4.25rem)] font-semibold leading-[1.06] tracking-tight text-[#F5F2EB] text-balance">
            LOOK SHARP. FEEL CONFIDENT.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#D6D2C9] sm:text-lg">
            Experience professional grooming, premium haircuts, and personalized barber services.
            Book your appointment online in just a few clicks.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onBookClick}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-sm bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0A0A0B] transition-colors duration-150 hover:bg-[#E2C258] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F2EB]"
            >
              <span>Book Your Appointment</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExploreServices}
              className="inline-flex min-h-[46px] items-center justify-center rounded-sm border border-white/20 bg-[#141417]/80 px-6 py-3 text-sm font-medium text-[#F5F2EB] transition-colors duration-150 hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            >
              Explore Our Services
            </button>
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-[#A6A29A]">
            <span className="text-[#F5F2EB]">Professional Grooming</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#F5F2EB]">Experienced Barbers</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#F5F2EB]">Easy Online Booking</span>
          </div>
        </div>

        {/* Full-width Studio Logistics Strip below hero split */}
        <div className="mt-14 grid grid-cols-1 gap-px overflow-hidden border border-white/10 bg-white/10 sm:grid-cols-3">
          <div className="flex items-start gap-3 bg-[#121215]/95 p-5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
            <div>
              <div className="text-xs font-medium text-[#A6A29A]">Opening Hours</div>
              <div className="mt-1 font-mono-tabular text-sm text-[#F5F2EB]">
                {formatTime12h(settings.open_time)} – {formatTime12h(settings.close_time)}
              </div>
              <div className="mt-0.5 text-xs text-[#A6A29A]">
                {settings.weekly_closed_day && settings.weekly_closed_day !== 'None'
                  ? `Closed on ${settings.weekly_closed_day}s`
                  : 'Open all 7 days'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 bg-[#121215]/95 p-5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
            <div>
              <div className="text-xs font-medium text-[#A6A29A]">Salon Location</div>
              <div className="mt-1 text-sm text-[#F5F2EB] line-clamp-2">{settings.address}</div>
            </div>
          </div>

          <div className="flex items-start gap-3 bg-[#121215]/95 p-5">
            <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
            <div>
              <div className="text-xs font-medium text-[#A6A29A]">Instant Slot Hold</div>
              <div className="mt-1 text-sm text-[#F5F2EB]">Live barber calendar with Razorpay checkout</div>
              <div className="mt-0.5 text-xs text-[#A6A29A]">IST (Asia/Kolkata)</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
