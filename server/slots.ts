import { db } from './db.ts';
import type { BarberProfile, BusinessSettings, SlotAvailability } from '../shared/types.ts';

export function getBusinessSettings(): BusinessSettings {
  return db.prepare('SELECT * FROM business_settings WHERE id = 1').get() as BusinessSettings;
}

export function getActiveBarbersWithServices(): BarberProfile[] {
  const barbers = db.prepare('SELECT * FROM barbers WHERE active = 1 ORDER BY id ASC').all() as Array<
    Omit<BarberProfile, 'service_ids'>
  >;
  const mappings = db.prepare('SELECT barber_id, service_id FROM barber_services').all() as Array<{
    barber_id: number;
    service_id: number;
  }>;
  return barbers.map((b) => ({
    ...b,
    service_ids: mappings.filter((m) => m.barber_id === b.id).map((m) => m.service_id),
  }));
}

export function cleanupExpiredHolds(): void {
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE appointments
    SET booking_status = 'Cancelled',
        payment_status = CASE WHEN payment_status = 'Pending' THEN 'Failed' ELSE payment_status END,
        updated_at = datetime('now')
    WHERE booking_status = 'Held'
      AND hold_expires_at IS NOT NULL
      AND hold_expires_at <= ?
  `).run(nowIso);
}

export function timeToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hm: string): string {
  const [h, m] = hm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function getNowInTimezone(tz = 'Asia/Kolkata'): { date: string; minutes: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number(map.hour) === 24 ? 0 : Number(map.hour);
  const minute = Number(map.minute);
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    minutes: hour * 60 + minute,
  };
}

export function getWeekdayName(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(d);
}

export function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function checkDateAvailability(
  settings: BusinessSettings,
  dateStr: string
): { open: boolean; reason?: string } {
  const nowIst = getNowInTimezone(settings.timezone || 'Asia/Kolkata');
  if (dateStr < nowIst.date) {
    return { open: false, reason: 'Past dates cannot be booked' };
  }
  const weekday = getWeekdayName(dateStr);
  if (settings.weekly_closed_day && settings.weekly_closed_day !== 'None' && weekday === settings.weekly_closed_day) {
    return { open: false, reason: `Closed on ${settings.weekly_closed_day}s` };
  }
  const holidays = parseJsonArray(settings.holidays_json);
  if (holidays.includes(dateStr)) {
    return { open: false, reason: 'Shop holiday' };
  }
  return { open: true };
}

export function computeSlotsForDate(params: {
  date: string;
  serviceIds: number[];
  barberId: number | 'any';
  excludeBookingRef?: string;
}): {
  dateOpen: boolean;
  closedReason?: string;
  totalDurationMin: number;
  eligibleBarbers: BarberProfile[];
  slots: SlotAvailability[];
} {
  cleanupExpiredHolds();

  const settings = getBusinessSettings();
  const dateStatus = checkDateAvailability(settings, params.date);

  const selectedServices = params.serviceIds.length
    ? (db
        .prepare(`SELECT id, duration_min FROM services WHERE active = 1 AND id IN (${params.serviceIds.map(() => '?').join(',')})`)
        .all(...params.serviceIds) as Array<{ id: number; duration_min: number }>)
    : [];

  const totalDurationMin = selectedServices.reduce((sum, s) => sum + s.duration_min, 0) || settings.booking_interval_min;
  const allBarbers = getActiveBarbersWithServices();

  const eligibleBarbers = allBarbers.filter((b) =>
    params.serviceIds.every((sid) => b.service_ids.includes(sid))
  );

  if (!dateStatus.open) {
    return {
      dateOpen: false,
      closedReason: dateStatus.reason,
      totalDurationMin,
      eligibleBarbers,
      slots: [],
    };
  }

  const targetBarbers =
    params.barberId === 'any'
      ? eligibleBarbers
      : eligibleBarbers.filter((b) => b.id === params.barberId);

  if (targetBarbers.length === 0) {
    return {
      dateOpen: true,
      closedReason: 'No barber available for all selected services',
      totalDurationMin,
      eligibleBarbers,
      slots: [],
    };
  }

  const weekday = getWeekdayName(params.date);
  const nowIst = getNowInTimezone(settings.timezone || 'Asia/Kolkata');
  const isToday = params.date === nowIst.date;
  const shopOpenMin = timeToMinutes(settings.open_time);
  const shopCloseMin = timeToMinutes(settings.close_time);
  const interval = Math.max(15, settings.booking_interval_min || 30);

  const existingBookings = db
    .prepare(`
      SELECT barber_id, start_time, end_time, booking_ref
      FROM appointments
      WHERE appointment_date = ?
        AND booking_status IN ('Held', 'Confirmed', 'Completed')
    `)
    .all(params.date) as Array<{ barber_id: number; start_time: string; end_time: string; booking_ref: string }>;

  const slots: SlotAvailability[] = [];

  for (let startMin = shopOpenMin; startMin + totalDurationMin <= shopCloseMin; startMin += interval) {
    const endMin = startMin + totalDurationMin;
    const startStr = minutesToTime(startMin);
    const endStr = minutesToTime(endMin);

    if (isToday && startMin <= nowIst.minutes + 15) {
      slots.push({
        time: startStr,
        label: formatTime12h(startStr),
        endTime: endStr,
        status: 'unavailable',
        availableBarberIds: [],
        reason: 'Time passed',
      });
      continue;
    }

    const availableBarberIds: number[] = [];
    let anyWorkingForSlot = false;
    let blockedByExisting = false;

    for (const barber of targetBarbers) {
      const offDays = parseJsonArray(barber.off_days_json);
      if (offDays.includes(weekday) || offDays.includes(params.date)) {
        continue;
      }

      const bStart = Math.max(shopOpenMin, timeToMinutes(barber.work_start));
      const bEnd = Math.min(shopCloseMin, timeToMinutes(barber.work_end));
      if (startMin < bStart || endMin > bEnd) {
        continue;
      }

      if (barber.break_start && barber.break_end) {
        const brStart = timeToMinutes(barber.break_start);
        const brEnd = timeToMinutes(barber.break_end);
        if (startMin < brEnd && endMin > brStart) {
          continue;
        }
      }

      anyWorkingForSlot = true;

      const conflict = existingBookings.some((ap) => {
        if (params.excludeBookingRef && ap.booking_ref === params.excludeBookingRef) return false;
        if (ap.barber_id !== barber.id) return false;
        const apStart = timeToMinutes(ap.start_time);
        const apEnd = timeToMinutes(ap.end_time);
        return startMin < apEnd && endMin > apStart;
      });

      if (conflict) {
        blockedByExisting = true;
      } else {
        availableBarberIds.push(barber.id);
      }
    }

    if (availableBarberIds.length > 0) {
      slots.push({
        time: startStr,
        label: formatTime12h(startStr),
        endTime: endStr,
        status: 'available',
        availableBarberIds,
      });
    } else if (anyWorkingForSlot && blockedByExisting) {
      slots.push({
        time: startStr,
        label: formatTime12h(startStr),
        endTime: endStr,
        status: 'booked',
        availableBarberIds: [],
        reason: 'Already booked',
      });
    } else {
      slots.push({
        time: startStr,
        label: formatTime12h(startStr),
        endTime: endStr,
        status: 'unavailable',
        availableBarberIds: [],
        reason: 'Barber break or off shift',
      });
    }
  }

  return {
    dateOpen: true,
    totalDurationMin,
    eligibleBarbers,
    slots,
  };
}

export function generateBookingRef(dateStr: string): string {
  const compact = dateStr.replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `CZ-${compact}-${rand}`;
}
