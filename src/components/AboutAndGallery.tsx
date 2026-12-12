import { useState } from 'react';
import { ChevronLeft, ChevronRight, Scissors, ShieldCheck, Smile, X } from 'lucide-react';
import type { BusinessSettings } from '../../shared/types.ts';

interface AboutAndGalleryProps {
  settings: BusinessSettings;
}

const GALLERY_ITEMS = [
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.57_PM_d8520ade.jpeg',
    title: 'Signature Grooming Stations',
    caption: 'Illuminated arched mirrors and hydraulic styling chairs at Cut Zone Unisex Salon.',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.56_PM_d22149de.jpeg',
    title: 'Full Salon Floor & Skin Care Suite',
    caption: 'Dedicated cutting stations alongside modern hydra-facial and scalp therapy equipment.',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.58_PM_55edc0ae.jpeg',
    title: 'Skin Therapy & Facial Zone',
    caption: 'Private fluted-panel bay equipped with LED mask and deep-cleansing facial technology.',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-12_at_9.39.31_PM_5f0ed6c4.jpeg',
    title: 'Founder & Studio Desk',
    caption: `Founded by ${'Md. Shakeel'} at Expo Plaza Mall, Greater Noida.`,
  },
];

export function AboutAndGallery({ settings }: AboutAndGalleryProps) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  return (
    <>
      <section id="about" className="border-b border-white/10 bg-[#0D0D10] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 items-stretch gap-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="relative h-full min-h-[340px] overflow-hidden border border-white/10 bg-[#151519]">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-09-12_at_1.49.56_PM_d22149de.jpeg"
                  alt={`${settings.shop_name} main floor`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6">
                  <div className="text-xs font-medium uppercase tracking-widest text-[#D4AF37]">
                    Studio Leadership
                  </div>
                  <div className="mt-1 font-display text-2xl text-[#F5F2EB]">{settings.founder_name}</div>
                  <div className="text-xs text-[#D6D2C9]">Founder · {settings.shop_name}</div>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between lg:col-span-7">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                  About Our Barber Shop
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl text-balance">
                  Crafted grooming, calibrated hygiene, and punctual chair time.
                </h2>

                <div className="mt-6 grid grid-cols-1 gap-6 border-t border-white/10 pt-6 sm:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F5F2EB]">Our Story</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#A6A29A]">{settings.story}</p>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#F5F2EB]">Our Mission</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#A6A29A]">{settings.mission}</p>
                  </div>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-4 border-t border-white/10 pt-8 sm:grid-cols-3">
                <div className="border border-white/10 bg-[#141418] p-4">
                  <Scissors className="h-4 w-4 text-[#D4AF37]" />
                  <h4 className="mt-3 text-sm font-semibold text-[#F5F2EB]">Professional Grooming</h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#A6A29A]">
                    Consultation-first cuts, sharp beard line-ups, and skin-safe styling.
                  </p>
                </div>
                <div className="border border-white/10 bg-[#141418] p-4">
                  <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
                  <h4 className="mt-3 text-sm font-semibold text-[#F5F2EB]">Hygiene &amp; Cleanliness</h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#A6A29A]">
                    Sanitized blades, fresh neck strips, and disinfected chairs between every guest.
                  </p>
                </div>
                <div className="border border-white/10 bg-[#141418] p-4">
                  <Smile className="h-4 w-4 text-[#D4AF37]" />
                  <h4 className="mt-3 text-sm font-semibold text-[#F5F2EB]">Customer Satisfaction</h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#A6A29A]">
                    Transparent pricing, confirmed time slots, and zero wait-room guesswork.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="gallery" className="border-b border-white/10 bg-[#0A0A0B] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                Inside The Studio
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl">
                Salon Gallery
              </h2>
            </div>
            <p className="max-w-md text-sm text-[#A6A29A]">
              Explore our workstations, facial suite, and studio space at {settings.shop_name}. Click any photo to inspect.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {GALLERY_ITEMS.map((item, idx) => (
              <button
                key={item.src}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="group relative aspect-[4/3] overflow-hidden border border-white/10 bg-[#141418] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
              >
                <img
                  src={item.src}
                  alt={item.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent p-4 flex flex-col justify-end">
                  <div className="text-sm font-semibold text-[#F5F2EB]">{item.title}</div>
                  <div className="mt-0.5 text-xs text-[#D6D2C9] line-clamp-1">{item.caption}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {lightboxIdx !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Gallery Lightbox"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
            onClick={() => setLightboxIdx(null)}
          >
            <div
              className="relative max-w-4xl w-full border border-white/15 bg-[#121215] p-3 sm:p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3">
                <div>
                  <div className="text-sm font-semibold text-[#F5F2EB]">
                    {GALLERY_ITEMS[lightboxIdx].title}
                  </div>
                  <div className="text-xs text-[#A6A29A]">{GALLERY_ITEMS[lightboxIdx].caption}</div>
                </div>
                <button
                  type="button"
                  aria-label="Close lightbox"
                  onClick={() => setLightboxIdx(null)}
                  className="inline-flex h-10 w-10 items-center justify-center border border-white/15 text-[#F5F2EB] hover:border-[#D4AF37]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                <img
                  src={GALLERY_ITEMS[lightboxIdx].src}
                  alt={GALLERY_ITEMS[lightboxIdx].title}
                  className="h-full w-full object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx((prev) =>
                      prev === null ? 0 : (prev - 1 + GALLERY_ITEMS.length) % GALLERY_ITEMS.length
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-1 border border-white/15 px-3 py-1.5 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF37]"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </button>
                <span className="font-mono-tabular text-xs text-[#A6A29A]">
                  {lightboxIdx + 1} / {GALLERY_ITEMS.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx((prev) => (prev === null ? 0 : (prev + 1) % GALLERY_ITEMS.length))
                  }
                  className="inline-flex min-h-[40px] items-center gap-1 border border-white/15 px-3 py-1.5 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF37]"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
