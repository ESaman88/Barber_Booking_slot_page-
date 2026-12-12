import { useMemo, useState } from 'react';
import { Check, Plus, Scissors, Sparkles, Tag } from 'lucide-react';
import type { CouponItem, ServiceItem } from '../../shared/types.ts';
import { formatInr } from '../lib/api.ts';

interface ServicesAndOffersProps {
  services: ServiceItem[];
  coupons: CouponItem[];
  selectedServiceIds: number[];
  onToggleService: (serviceId: number) => void;
  onBookSelected: () => void;
  onSelectCoupon: (code: string) => void;
}

export function ServicesAndOffers({
  services,
  coupons,
  selectedServiceIds,
  onToggleService,
  onBookSelected,
  onSelectCoupon,
}: ServicesAndOffersProps) {
  const [activeCategory, setActiveCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(services.map((s) => s.category)));
    return ['All', ...unique];
  }, [services]);

  const filteredServices = useMemo(() => {
    if (activeCategory === 'All') return services;
    return services.filter((s) => s.category === activeCategory);
  }, [services, activeCategory]);

  const selectedSummary = useMemo(() => {
    const chosen = services.filter((s) => selectedServiceIds.includes(s.id));
    return {
      count: chosen.length,
      price: chosen.reduce((sum, s) => sum + s.price_inr, 0),
      duration: chosen.reduce((sum, s) => sum + s.duration_min, 0),
    };
  }, [services, selectedServiceIds]);

  return (
    <section id="services" className="border-b border-white/10 bg-[#0A0A0B] py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
              Services &amp; Pricing
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl">
              Grooming Menu
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[#A6A29A]">
              Select one or multiple services to combine into a single appointment. Prices and durations update automatically.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter services by category"
            className="flex flex-wrap items-center gap-1 border border-white/10 bg-[#121215] p-1"
          >
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={activeCategory === cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeCategory === cat
                    ? 'bg-[#D4AF37] text-[#0A0A0B]'
                    : 'text-[#A6A29A] hover:text-[#F5F2EB]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredServices.map((svc) => {
            const isSelected = selectedServiceIds.includes(svc.id);
            return (
              <div
                key={svc.id}
                className={`flex flex-col justify-between border p-6 transition-colors duration-150 ${
                  isSelected
                    ? 'border-[#D4AF37] bg-[#161511]'
                    : 'border-white/10 bg-[#121215] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#A6A29A]">
                        <span>{svc.category}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{svc.duration_min} min</span>
                      </div>
                      <h3 className="mt-1.5 text-lg font-semibold text-[#F5F2EB]">{svc.name}</h3>
                    </div>
                    <div className="font-mono-tabular text-xl font-semibold text-[#D4AF37] shrink-0">
                      {formatInr(svc.price_inr)}
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#A6A29A]">{svc.description}</p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#A6A29A]">
                    <Scissors className="h-3.5 w-3.5 text-[#D4AF37]" />
                    <span>Chair Time: {svc.duration_min}m</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleService(svc.id)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[#D4AF37] text-[#0A0A0B] hover:bg-[#E2C258]'
                        : 'border border-white/20 text-[#F5F2EB] hover:border-[#D4AF37] hover:text-[#D4AF37]'
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Selected</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Book Now</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {selectedSummary.count > 0 && (
          <div className="mt-8 flex flex-col justify-between gap-4 border border-[#D4AF37]/40 bg-[#161511] p-5 sm:flex-row sm:items-center">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-[#D4AF37]">
                Selected Services Summary
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-[#F5F2EB]">
                <span className="font-semibold">
                  {selectedSummary.count} {selectedSummary.count === 1 ? 'service' : 'services'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{selectedSummary.duration} min total</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-base font-semibold text-[#D4AF37]">
                  {formatInr(selectedSummary.price)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onBookSelected}
              className="inline-flex min-h-[44px] items-center justify-center bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0A0A0B] transition-colors hover:bg-[#E2C258] whitespace-nowrap shrink-0"
            >
              Continue to Booking
            </button>
          </div>
        )}

        {coupons.length > 0 && (
          <div className="mt-16 border-t border-white/10 pt-14">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                  Offers &amp; Discounts
                </p>
                <h3 className="mt-2 font-display text-2xl font-semibold text-[#F5F2EB] sm:text-3xl">
                  Seasonal &amp; Combo Privileges
                </h3>
              </div>
              <p className="text-xs text-[#A6A29A]">
                Apply any promo code during Step 5 of booking checkout.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {coupons.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between border border-white/10 bg-[#121215] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-sm font-semibold tracking-wider text-[#D4AF37]">
                        {c.code}
                      </span>
                      <Tag className="h-3.5 w-3.5 text-[#A6A29A]" />
                    </div>
                    <h4 className="mt-2 text-sm font-semibold text-[#F5F2EB]">{c.title}</h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#A6A29A]">{c.description}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                    <span className="font-mono-tabular text-xs text-[#A6A29A]">
                      Min {formatInr(c.min_booking_inr)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectCoupon(c.code)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4AF37] hover:underline whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Apply Offer</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
