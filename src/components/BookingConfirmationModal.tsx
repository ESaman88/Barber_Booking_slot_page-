import { CalendarPlus, CheckCircle2, Download, MessageCircle, X } from 'lucide-react';
import type { AppointmentRecord, BusinessSettings } from '../../shared/types.ts';
import {
  buildBookingWhatsAppUrl,
  buildGoogleCalendarUrl,
  downloadBookingReceipt,
  formatDatePretty,
  formatInr,
  formatTime12h,
} from '../lib/api.ts';

interface BookingConfirmationModalProps {
  appointment: AppointmentRecord;
  settings: BusinessSettings;
  onClose: () => void;
}

export function BookingConfirmationModal({
  appointment,
  settings,
  onClose,
}: BookingConfirmationModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Booking Confirmation"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4"
    >
      <div className="my-8 w-full max-w-2xl border border-[#D4AF37]/40 bg-[#121215] p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-emerald-400" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                {settings.shop_name}
              </p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-[#F5F2EB] sm:text-3xl">
                YOUR APPOINTMENT IS CONFIRMED!
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close confirmation"
            onClick={onClose}
            className="border border-white/15 p-2 text-[#A6A29A] hover:text-[#F5F2EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border border-white/10 bg-[#0D0D10] p-5 text-sm sm:grid-cols-2">
          <div>
            <div className="text-xs text-[#A6A29A]">Booking ID</div>
            <div className="mt-0.5 font-mono-tabular text-base font-semibold text-[#D4AF37]">
              {appointment.booking_ref}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#A6A29A]">Customer Name</div>
            <div className="mt-0.5 font-semibold text-[#F5F2EB]">{appointment.customer_name}</div>
          </div>
          <div>
            <div className="text-xs text-[#A6A29A]">Selected Barber</div>
            <div className="mt-0.5 text-[#F5F2EB]">{appointment.barber_name}</div>
          </div>
          <div>
            <div className="text-xs text-[#A6A29A]">Date &amp; Time</div>
            <div className="mt-0.5 font-mono-tabular text-[#F5F2EB]">
              {formatDatePretty(appointment.appointment_date)} ·{' '}
              {formatTime12h(appointment.start_time)}
            </div>
          </div>
          <div className="sm:col-span-2">
            <div className="text-xs text-[#A6A29A]">Selected Services</div>
            <div className="mt-0.5 text-[#F5F2EB]">
              {appointment.services.map((s) => `${s.service_name} (${formatInr(s.price_inr)})`).join(' · ')}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border border-white/10 bg-[#0D0D10] p-4 text-xs sm:grid-cols-4">
          <div>
            <div className="text-[#A6A29A]">Total Amount</div>
            <div className="mt-1 font-mono-tabular text-sm font-semibold text-[#F5F2EB]">
              {formatInr(appointment.total_inr)}
            </div>
          </div>
          <div>
            <div className="text-[#A6A29A]">Paid Now</div>
            <div className="mt-1 font-mono-tabular text-sm font-semibold text-emerald-400">
              {formatInr(appointment.advance_inr)}
            </div>
          </div>
          <div>
            <div className="text-[#A6A29A]">Balance at Salon</div>
            <div className="mt-1 font-mono-tabular text-sm font-semibold text-[#F5F2EB]">
              {formatInr(appointment.balance_inr)}
            </div>
          </div>
          <div>
            <div className="text-[#A6A29A]">Payment Status</div>
            <div className="mt-1 font-semibold text-[#D4AF37]">{appointment.payment_status}</div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => downloadBookingReceipt(appointment, settings)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
          >
            <Download className="h-4 w-4" />
            <span>Download Booking Receipt</span>
          </button>

          <a
            href={buildGoogleCalendarUrl(appointment, settings)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-white/20 px-4 py-2.5 text-xs font-semibold text-[#F5F2EB] hover:border-[#D4AF37]"
          >
            <CalendarPlus className="h-4 w-4 text-[#D4AF37]" />
            <span>Add to Google Calendar</span>
          </a>

          <a
            href={buildBookingWhatsAppUrl(appointment, settings)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-emerald-500/40 bg-emerald-950/30 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:border-emerald-400"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Contact Us on WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center border border-white/15 px-4 py-2.5 text-xs font-semibold text-[#D6D2C9] hover:text-[#F5F2EB]"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
