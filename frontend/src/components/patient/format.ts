import type { Language } from "../../i18n/translations";
import type { Booking } from "../../types/api";

/**
 * The slot search can add a turnaround break between visits (the clinic's optional
 * 10-minute rule). Customers no longer choose it; change this one number to turn it on.
 */
export const SLOT_BUFFER_MINUTES = 0;

/** Matches the backend limit on how far ahead a visit can be searched or booked. */
export const MAX_ADVANCE_DAYS = 180;

export const pad = (n: number) => String(n).padStart(2, "0");

export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseDateKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const addDays = (d: Date, n: number) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
};

/** Monday of the week containing d. */
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/**
 * The server sends clinic-local times with no time zone ("2026-12-15T09:30:00").
 * Build the Date from its parts so it always shows 09:30, wherever the browser is.
 */
export function parseLocal(iso: string): Date {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date(iso);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
}

export const timeOf = (iso: string) => iso.slice(11, 16);
export const dateKeyOf = (iso: string) => iso.slice(0, 10);
export const timeRange = (b: { start_time: string; end_time: string }) =>
  `${timeOf(b.start_time)} – ${timeOf(b.end_time)}`;

const locale = (lang: Language) => (lang === "tr" ? "tr-TR" : "en-GB");

function parts(d: Date, lang: Language, options: Intl.DateTimeFormatOptions) {
  const list = new Intl.DateTimeFormat(locale(lang), options).formatToParts(d);
  return (type: string) => list.find((p) => p.type === type)?.value ?? "";
}

/** "Tuesday, 15 December 2026" */
export function longDate(d: Date, lang: Language) {
  const get = parts(d, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}`;
}

/** "15 December" */
export function dayMonth(d: Date, lang: Language) {
  const get = parts(d, lang, { day: "numeric", month: "long" });
  return `${get("day")} ${get("month")}`;
}

/** "December 2026" */
export const monthYear = (d: Date, lang: Language) =>
  new Intl.DateTimeFormat(locale(lang), { month: "long", year: "numeric" }).format(d);

/** "Tue" */
export const weekdayShort = (d: Date, lang: Language) =>
  new Intl.DateTimeFormat(locale(lang), { weekday: "short" }).format(d);

/** "Tuesday" */
export const weekdayLong = (d: Date, lang: Language) =>
  new Intl.DateTimeFormat(locale(lang), { weekday: "long" }).format(d);

/** "Dec" */
export const monthShort = (d: Date, lang: Language) =>
  new Intl.DateTimeFormat(locale(lang), { month: "short" }).format(d);

export const bookingRef = (b: Booking) => `DF-${b.created_at.slice(0, 4)}-${String(b.id).padStart(4, "0")}`;

export type DayRelation = "today" | "tomorrow" | "later";

export function relationToToday(d: Date, now = new Date()): DayRelation {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / 86_400_000);
  return diff === 0 ? "today" : diff === 1 ? "tomorrow" : "later";
}

/** Split a customer's bookings into the three groups shown on "My appointments". */
export function splitBookings(bookings: Booking[], now = new Date()) {
  const upcoming: Booking[] = [];
  const past: Booking[] = [];
  const cancelled: Booking[] = [];
  for (const b of bookings) {
    if (b.status === "Cancelled") cancelled.push(b);
    else if (b.status === "Confirmed" && parseLocal(b.start_time) >= now) upcoming.push(b);
    else past.push(b);
  }
  const byStart = (a: Booking, b: Booking) => a.start_time.localeCompare(b.start_time);
  upcoming.sort(byStart);
  past.sort((a, b) => byStart(b, a));
  cancelled.sort((a, b) => byStart(b, a));
  return { upcoming, past, cancelled };
}

export function paginate<T>(items: T[], page: number, size: number) {
  return items.slice(page * size, page * size + size);
}

export const PAGE_IDS = ["overview", "book", "appointments", "reminders", "profile"] as const;
export type PageId = (typeof PAGE_IDS)[number];

/** What each page of the patient portal receives about the signed-in customer's visits. */
export interface BookingsData {
  bookings: Booking[];
  status: "loading" | "success" | "error";
  error: string | null;
  reload: () => Promise<void>;
}
