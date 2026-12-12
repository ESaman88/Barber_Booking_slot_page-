import { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface NavbarProps {
  shopName: string;
  onBookClick: () => void;
  onOpenCustomerPortal: () => void;
  onOpenAdminPortal: () => void;
}

const NAV_ITEMS = [
  { label: 'About', href: '#about' },
  { label: 'Services', href: '#services' },
  { label: 'Barbers', href: '#barbers' },
  { label: 'Gallery', href: '#gallery' },
  { label: 'Reviews', href: '#reviews' },
  { label: 'Contact', href: '#contact' },
];

export function Navbar({
  shopName,
  onBookClick,
  onOpenCustomerPortal,
  onOpenAdminPortal,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0A0B]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#home"
          className="font-display text-xl font-semibold tracking-tight text-[#F5F2EB] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
        >
          {shopName}
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#A6A29A]">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F5F2EB] hover:underline hover:decoration-[#D4AF37] hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            onClick={onOpenCustomerPortal}
            className="whitespace-nowrap shrink-0 py-1 text-left transition-colors duration-150 hover:text-[#F5F2EB] hover:underline hover:decoration-[#D4AF37] hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
          >
            My Bookings
          </button>
        </nav>

        {/* Zone 3: Primary CTA + Mobile Toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBookClick}
            className="hidden sm:inline-flex items-center justify-center rounded-sm bg-[#D4AF37] px-4 py-2 text-xs font-semibold tracking-wide text-[#0A0A0B] transition-colors duration-150 hover:bg-[#E2C258] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F2EB]"
          >
            Book Appointment
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-11 w-11 items-center justify-center rounded-sm border border-white/15 text-[#F5F2EB] lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#111114] px-4 py-4 lg:hidden">
          <div className="flex flex-col gap-1">
            <a
              href="#home"
              onClick={() => setMobileOpen(false)}
              className="rounded-sm px-3 py-2.5 text-sm font-medium text-[#F5F2EB] hover:bg-white/5"
            >
              Home
            </a>
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-sm px-3 py-2.5 text-sm font-medium text-[#D6D2C9] hover:bg-white/5 hover:text-[#F5F2EB]"
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenCustomerPortal();
              }}
              className="rounded-sm px-3 py-2.5 text-left text-sm font-medium text-[#D6D2C9] hover:bg-white/5 hover:text-[#F5F2EB]"
            >
              My Bookings
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAdminPortal();
              }}
              className="rounded-sm px-3 py-2.5 text-left text-sm font-medium text-[#A6A29A] hover:bg-white/5 hover:text-[#F5F2EB]"
            >
              Admin Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onBookClick();
              }}
              className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-sm bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#0A0A0B] hover:bg-[#E2C258]"
            >
              Book Appointment
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
