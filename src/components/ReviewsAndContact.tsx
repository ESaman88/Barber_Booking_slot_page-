import { useState, type FormEvent } from 'react';
import { Clock, ExternalLink, Instagram, Mail, MapPin, MessageCircle, Phone, Send, Star } from 'lucide-react';
import type { BusinessSettings, ReviewItem } from '../../shared/types.ts';
import { apiFetch, formatTime12h } from '../lib/api.ts';

interface ReviewsAndContactProps {
  settings: BusinessSettings;
  reviews: ReviewItem[];
}

export function ReviewsAndContact({ settings, reviews }: ReviewsAndContactProps) {
  const [revName, setRevName] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revRef, setRevRef] = useState('');
  const [revComment, setRevComment] = useState('');
  const [revState, setRevState] = useState<{ loading: boolean; msg?: string; err?: string }>({
    loading: false,
  });

  const [enqName, setEnqName] = useState('');
  const [enqMobile, setEnqMobile] = useState('');
  const [enqEmail, setEnqEmail] = useState('');
  const [enqMsg, setEnqMsg] = useState('');
  const [enqState, setEnqState] = useState<{ loading: boolean; msg?: string; err?: string }>({
    loading: false,
  });

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    setRevState({ loading: true });
    try {
      const resp = await apiFetch<{ message: string }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          customerName: revName,
          rating: revRating,
          appointmentRef: revRef || undefined,
          comment: revComment,
        }),
      });
      setRevName('');
      setRevRef('');
      setRevComment('');
      setRevState({ loading: false, msg: resp.message });
    } catch (err) {
      setRevState({ loading: false, err: err instanceof Error ? err.message : 'Unable to submit review' });
    }
  }

  async function submitEnquiry(e: FormEvent) {
    e.preventDefault();
    setEnqState({ loading: true });
    try {
      const resp = await apiFetch<{ message: string }>('/api/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          name: enqName,
          mobile: enqMobile,
          email: enqEmail || undefined,
          message: enqMsg,
        }),
      });
      setEnqName('');
      setEnqMobile('');
      setEnqEmail('');
      setEnqMsg('');
      setEnqState({ loading: false, msg: resp.message });
    } catch (err) {
      setEnqState({ loading: false, err: err instanceof Error ? err.message : 'Unable to send enquiry' });
    }
  }

  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(
    settings.address
  )}&t=&z=15&ie=UTF8&iwloc=&output=embed`;

  const waClean = settings.whatsapp.replace(/\D/g, '');
  const telClean = settings.phone.replace(/\s+/g, '');

  return (
    <>
      <section id="reviews" className="border-b border-white/10 bg-[#0D0D10] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                Client Feedback
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl">
                Customer Reviews
              </h2>

              <div className="mt-8 space-y-4">
                {reviews.map((rev) => (
                  <article key={rev.id} className="border border-white/10 bg-[#121215] p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#F5F2EB]">{rev.customer_name}</div>
                        <div className="mt-0.5 text-xs text-[#A6A29A]">
                          <span>{rev.created_at}</span>
                          {rev.is_sample === 1 ? (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>Sample Placeholder</span>
                            </>
                          ) : rev.appointment_ref ? (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>Verified Booking {rev.appointment_ref}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5" aria-label={`${rev.rating} out of 5 stars`}>
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${
                              i < rev.rating ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-white/20'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-[#D6D2C9]">{rev.comment}</p>
                  </article>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <form onSubmit={submitReview} className="border border-white/10 bg-[#121215] p-6 sm:p-8">
                <h3 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                  Share Your Experience
                </h3>
                <p className="mt-1.5 text-xs text-[#A6A29A]">
                  Submitted reviews are moderated by the salon before appearing publicly.
                </p>

                <div className="mt-6 space-y-4">
                  <div>
                    <label htmlFor="rev-name" className="block text-xs font-medium text-[#D6D2C9]">
                      Your Name
                    </label>
                    <input
                      id="rev-name"
                      type="text"
                      required
                      value={revName}
                      onChange={(e) => setRevName(e.target.value)}
                      placeholder="Full name"
                      className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="rev-rating" className="block text-xs font-medium text-[#D6D2C9]">
                        Rating
                      </label>
                      <select
                        id="rev-rating"
                        value={revRating}
                        onChange={(e) => setRevRating(Number(e.target.value))}
                        className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value={5}>5 Stars — Excellent</option>
                        <option value={4}>4 Stars — Very Good</option>
                        <option value={3}>3 Stars — Good</option>
                        <option value={2}>2 Stars — Fair</option>
                        <option value={1}>1 Star — Needs Work</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="rev-ref" className="block text-xs font-medium text-[#D6D2C9]">
                        Booking ID (Optional)
                      </label>
                      <input
                        id="rev-ref"
                        type="text"
                        value={revRef}
                        onChange={(e) => setRevRef(e.target.value)}
                        placeholder="CZ-2026..."
                        className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="rev-comment" className="block text-xs font-medium text-[#D6D2C9]">
                      Your Review
                    </label>
                    <textarea
                      id="rev-comment"
                      required
                      rows={3}
                      value={revComment}
                      onChange={(e) => setRevComment(e.target.value)}
                      placeholder="Tell us about your haircut, barber, or salon visit..."
                      className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  {revState.err && <p className="text-xs text-red-400">{revState.err}</p>}
                  {revState.msg && <p className="text-xs text-emerald-400">{revState.msg}</p>}

                  <button
                    type="submit"
                    disabled={revState.loading}
                    className="inline-flex min-h-[44px] w-full items-center justify-center bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0A0A0B] transition-colors hover:bg-[#E2C258] disabled:opacity-60"
                  >
                    {revState.loading ? 'Submitting...' : 'Submit Review'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>

      <section id="contact" className="border-b border-white/10 bg-[#0A0A0B] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                Visit Us
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F2EB] sm:text-4xl">
                Contact &amp; Location
              </h2>

              <div className="mt-8 space-y-5 border-t border-white/10 pt-6 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                  <div>
                    <div className="font-semibold text-[#F5F2EB]">{settings.shop_name}</div>
                    <div className="mt-0.5 text-[#A6A29A]">{settings.address}</div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                  <div className="font-mono-tabular text-[#D6D2C9]">
                    <div>{settings.phone}</div>
                    {settings.secondary_phone && <div>{settings.secondary_phone}</div>}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                  <div className="text-[#D6D2C9]">{settings.email}</div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                  <div className="text-[#D6D2C9]">
                    <span className="font-mono-tabular">
                      {formatTime12h(settings.open_time)} – {formatTime12h(settings.close_time)}
                    </span>
                    <span className="mx-2 text-[#A6A29A]" aria-hidden="true">·</span>
                    <span className="text-[#A6A29A]">
                      {settings.weekly_closed_day && settings.weekly_closed_day !== 'None'
                        ? `Closed ${settings.weekly_closed_day}`
                        : 'Open Daily'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href={`tel:${telClean}`}
                  className="inline-flex min-h-[44px] items-center gap-2 bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#0A0A0B] hover:bg-[#E2C258] whitespace-nowrap"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>Call Now</span>
                </a>
                <a
                  href={`https://wa.me/${waClean}?text=${encodeURIComponent(
                    `Hello ${settings.shop_name}, I would like to enquire about an appointment.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 border border-emerald-500/40 bg-emerald-950/30 px-5 py-2.5 text-xs font-semibold text-emerald-300 hover:border-emerald-400 whitespace-nowrap"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>WhatsApp Us</span>
                </a>
                {settings.maps_url && (
                  <a
                    href={settings.maps_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 border border-white/20 px-5 py-2.5 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Get Directions</span>
                  </a>
                )}
                {settings.instagram_url && (
                  <a
                    href={settings.instagram_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram"
                    className="inline-flex min-h-[44px] items-center gap-2 border border-white/20 px-4 py-2.5 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
                  >
                    <Instagram className="h-4 w-4" />
                    <span>Instagram</span>
                  </a>
                )}
              </div>

              <div className="mt-8 aspect-[16/9] w-full overflow-hidden border border-white/10 bg-[#141418]">
                <iframe
                  title={`${settings.shop_name} Google Map`}
                  src={mapEmbedUrl}
                  loading="lazy"
                  className="h-full w-full border-0 grayscale contrast-125 invert-[0.9] hue-rotate-180"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </div>

            <div className="lg:col-span-6">
              <form onSubmit={submitEnquiry} className="border border-white/10 bg-[#121215] p-6 sm:p-8">
                <h3 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                  Send an Enquiry
                </h3>
                <p className="mt-1.5 text-xs text-[#A6A29A]">
                  Questions about bridal/groom packages, group bookings, or custom styling? Write to us.
                </p>

                <div className="mt-6 space-y-4">
                  <div>
                    <label htmlFor="enq-name" className="block text-xs font-medium text-[#D6D2C9]">
                      Full Name
                    </label>
                    <input
                      id="enq-name"
                      type="text"
                      required
                      value={enqName}
                      onChange={(e) => setEnqName(e.target.value)}
                      placeholder="Your name"
                      className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="enq-mobile" className="block text-xs font-medium text-[#D6D2C9]">
                        Mobile Number
                      </label>
                      <input
                        id="enq-mobile"
                        type="tel"
                        required
                        value={enqMobile}
                        onChange={(e) => setEnqMobile(e.target.value)}
                        placeholder="10-digit mobile"
                        className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="enq-email" className="block text-xs font-medium text-[#D6D2C9]">
                        Email (Optional)
                      </label>
                      <input
                        id="enq-email"
                        type="email"
                        value={enqEmail}
                        onChange={(e) => setEnqEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="enq-msg" className="block text-xs font-medium text-[#D6D2C9]">
                      Message
                    </label>
                    <textarea
                      id="enq-msg"
                      required
                      rows={5}
                      value={enqMsg}
                      onChange={(e) => setEnqMsg(e.target.value)}
                      placeholder="How can we help?"
                      className="mt-1.5 w-full border border-white/15 bg-[#0A0A0B] px-3.5 py-2.5 text-sm text-[#F5F2EB] placeholder:text-[#66635C] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  {enqState.err && <p className="text-xs text-red-400">{enqState.err}</p>}
                  {enqState.msg && <p className="text-xs text-emerald-400">{enqState.msg}</p>}

                  <button
                    type="submit"
                    disabled={enqState.loading}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#0A0A0B] transition-colors hover:bg-[#E2C258] disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    <span>{enqState.loading ? 'Sending...' : 'Send Enquiry'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
