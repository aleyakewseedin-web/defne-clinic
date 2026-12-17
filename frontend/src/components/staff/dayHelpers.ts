import type { StaffDayView } from "../../types/api";
import { parseLocal, timeOf } from "../patient/format";

export type DayBooking = StaffDayView["bookings"][number];

export interface TimeWindow {
  start: string; // HH:MM
  end: string; // HH:MM
  minutes: number;
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Appointments that still count on the day (cancelled ones are hidden). */
export const activeBookings = (view: StaffDayView) => view.bookings.filter((b) => b.status !== "Cancelled");

/** Confirmed appointments that have not started yet, earliest first. */
export function upcomingToday(view: StaffDayView, now = new Date()): DayBooking[] {
  return activeBookings(view)
    .filter((b) => b.status === "Confirmed" && parseLocal(b.end_time) > now)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
}

/**
 * The staff member's "long break" for the day.
 * 1. If they blocked break/leave time, the longest block is their break.
 * 2. Otherwise it is the longest free gap between appointments inside their working hours.
 * The clinic has no separate "lunch break" setting, so this is worked out from the data it does have.
 */
export function longBreak(view: StaffDayView): { kind: "planned" | "free"; window: TimeWindow } | null {
  const planned: TimeWindow[] = view.leave_blocks.map((l) => {
    const s = timeOf(l.start_time);
    const e = timeOf(l.end_time);
    return { start: s, end: e, minutes: toMinutes(e) - toMinutes(s) };
  });
  if (planned.length > 0) {
    planned.sort((a, b) => b.minutes - a.minutes);
    return { kind: "planned", window: planned[0] };
  }
  if (!view.staff_works_today || !view.staff_start || !view.staff_end) return null;

  const busy = activeBookings(view)
    .map((b) => ({ s: toMinutes(timeOf(b.start_time)), e: toMinutes(timeOf(b.end_time)) }))
    .sort((a, b) => a.s - b.s);
  let cursor = toMinutes(view.staff_start.slice(0, 5));
  const dayEnd = toMinutes(view.staff_end.slice(0, 5));
  let best: TimeWindow | null = null;
  const consider = (from: number, to: number) => {
    if (to - from >= 20 && (!best || to - from > best.minutes)) {
      best = { start: toHHMM(from), end: toHHMM(to), minutes: to - from };
    }
  };
  for (const b of busy) {
    consider(cursor, b.s);
    cursor = Math.max(cursor, b.e);
  }
  consider(cursor, dayEnd);
  return best ? { kind: "free", window: best } : null;
}
