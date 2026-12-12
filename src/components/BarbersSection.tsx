import { useState } from 'react';
import { Calendar, Clock, Scissors, Star, User } from 'lucide-react';
import type { BarberProfile, ServiceItem, SlotAvailability } from '../../shared/types.ts';
import { apiFetch, formatTime12h, getTodayIstYmd } from '../lib/api.ts';

interface BarbersSectionProps {
  barbers: BarberProfile[];
  services: ServiceItem[];
  onBookWithBarber: (barberId: number | 'any', preselectedSlot?: string, dateStr?: string) => void;
}

export function BarbersSection({ barbers, services, onBookWithBarber }: BarbersSectionProps) {
  const [slotModalBarber, setSlotModalBarber] = useState<BarberProfile | null>(null);
  const [slotPreview, setSlotPreview] = useState<{
    loading: boolean;
    date: string;
    slots: SlotAvailability[];
    closedReason?: string;
  }>({ loading: false, date: getTodayIstYmd(), slots: [] });

  async function openBarberSlots(barber: BarberProfile) {
    const today = getTodayIstYmd();
    setSlotModalBarber(barber);
    setSlotPreview({ loading: true, date: today, slots: [] });
    try {
      const firstSvc = barber.service_ids[0] || services[0]?.id || 1;
      const resp = await apiFetch<{
        dateOpen: boolean;
        closedReason?: string;
        slots: SlotAvailability[];
      }>(`/api/slots?date=${today}&serviceIds=${firstSvc}&barberId=${barber.id}`);
      setSlotPreview({
        loading: false,
        date: today,
        slots: resp.slots,
        closedReason: resp.dateOpen ? undefined : resp.closedReason,
      });
    } catch {
      setSlotPreview({ loading: false, date: today, slots: [], closedReason: 'Unable to load slots' });
    }
  }

  return (
    <section id="barbers" className="border-b border-white/10 bg-[#0D0D10] py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
              Meet Our Barbers
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl">
              Master Grooming Team
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[#A6A29A]">
              Choose your preferred barber or book with any available specialist for the fastest chair time.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onBookWithBarber('any')}
            className="inline-flex min-h-[42px] items-center justify-center border border-[#D4AF37]/60 px-4 py-2 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#0A0A0B] whitespace-nowrap shrink-0"
          >
            Book Any Available Barber
          </button>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {barbers.map((barber) => (
            <div
              key={barber.id}
              className="flex flex-col justify-between border border-white/10 bg-[#121215] overflow-hidden"
            >
              <div>
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#18181D]">
                  {barber.photo_url ? (
                    <img
                      src={barber.photo_url}
                      alt={`${barber.name} — ${barber.designation}`}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1C1C22] to-[#101014]">
                      <User className="h-12 w-12 text-[#D4AF37]/70" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121215] via-transparent to-transparent" />
                </div>

                <div className="p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                        {barber.name}
                      </h3>
                      <p className="text-xs font-medium text-[#D4AF37]">{barber.designation}</p>
                    </div>
                    {barber.review_count > 0 && barber.rating !== null && (
                      <div className="flex items-center gap-1 font-mono-tabular text-xs text-[#F5F2EB]">
                        <Star className="h-3.5 w-3.5 fill-[#D4AF37] text-[#D4AF37]" />
                        <span>{barber.rating.toFixed(1)}</span>
                        <span className="text-[#A6A29A]">({barber.review_count})</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A6A29A]">
                    <span>{barber.experience_text}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {formatTime12h(barber.work_start)} – {formatTime12h(barber.work_end)}
                    </span>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-[#D6D2C9]">
                    <span className="text-[#A6A29A]">Specialization: </span>
                    {barber.specialization}
                  </p>
                  {barber.bio && (
                    <p className="mt-2 text-xs leading-relaxed text-[#A6A29A]">{barber.bio}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-white/10 p-4">
                <button
                  type="button"
                  onClick={() => onBookWithBarber(barber.id)}
                  className="flex-1 min-h-[42px] bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#0A0A0B] transition-colors hover:bg-[#E2C258] whitespace-nowrap"
                >
                  Book with {barber.name.split(' ')[0]}
                </button>
                <button
                  type="button"
                  onClick={() => openBarberSlots(barber)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 border border-white/15 px-3 py-2 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF37] whitespace-nowrap shrink-0"
                >
                  <Clock className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Today&apos;s Slots</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {slotModalBarber && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Available slots for ${slotModalBarber.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSlotModalBarber(null)}
        >
          <div
            className="w-full max-w-lg border border-white/15 bg-[#121215] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#D4AF37]">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Today ({slotPreview.date})</span>
                </div>
                <h3 className="mt-1 font-display text-2xl text-[#F5F2EB]">
                  {slotModalBarber.name}&apos;s Schedule
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSlotModalBarber(null)}
                className="border border-white/15 px-3 py-1.5 text-xs text-[#F5F2EB] hover:border-[#D4AF37]"
              >
                Close
              </button>
            </div>

            <div className="mt-4">
              {slotPreview.loading ? (
                <p className="py-8 text-center text-sm text-[#A6A29A]">Checking live slots...</p>
              ) : slotPreview.closedReason ? (
                <p className="py-6 text-center text-sm text-[#D6D2C9]">{slotPreview.closedReason}</p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {slotPreview.slots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={slot.status !== 'available'}
                      onClick={() => {
                        const targetId = slotModalBarber.id;
                        setSlotModalBarber(null);
                        onBookWithBarber(targetId, slot.time, slotPreview.date);
                      }}
                      className={`min-h-[40px] border px-2 py-2 font-mono-tabular text-xs transition-colors ${
                        slot.status === 'available'
                          ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:border-emerald-400 hover:bg-emerald-900/50'
                          : slot.status === 'booked'
                            ? 'cursor-not-allowed border-red-500/30 bg-red-950/30 text-red-300/60 line-through'
                            : 'cursor-not-allowed border-white/10 bg-white/5 text-[#706D67]'
                      }`}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-[#A6A29A]">
              <span className="inline-flex items-center gap-1.5">
                <Scissors className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>Green = Available · Red = Booked</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  const id = slotModalBarber.id;
                  setSlotModalBarber(null);
                  onBookWithBarber(id);
                }}
                className="font-semibold text-[#D4AF37] hover:underline"
              >
                Open Full Calendar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
