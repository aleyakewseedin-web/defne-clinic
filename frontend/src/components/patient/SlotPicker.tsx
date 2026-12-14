import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clinicApi } from "../../api/client";
import type { PatientText } from "../../i18n/patientText";
import type { Language } from "../../i18n/translations";
import type { Slot } from "../../types/api";
import { AsyncStateView, type AsyncStatus } from "../AsyncStateView";
import {
  MAX_ADVANCE_DAYS,
  SLOT_BUFFER_MINUTES,
  addDays,
  dateKeyOf,
  longDate,
  monthYear,
  pad,
  parseDateKey,
  parseLocal,
  startOfDay,
  startOfWeek,
  timeOf,
  toDateKey,
  weekdayShort,
} from "./format";

export interface SlotChoice {
  start_time: string;
  end_time: string;
  staff_id: number;
  staff_name: string;
}

const POLL_MS = 15_000;

const toChoice = (s: Slot): SlotChoice => ({
  start_time: s.start_time,
  end_time: s.end_time,
  staff_id: s.staff_id,
  staff_name: s.staff_name,
});

type Message = { kind: "info" | "ok" | "warn"; text: string } | null;

interface SlotPickerProps {
  serviceId: number | null;
  /** null means "any available staff member" */
  staffId: number | null;
  durationMinutes: number | null;
  selected: SlotChoice | null;
  onSelect: (choice: SlotChoice | null) => void;
  /** Change this number to force an immediate re-check (for example after a booking conflict). */
  refreshToken?: number;
  lang: Language;
  idPrefix: string;
  t: PatientText;
}

/**
 * Week view of free times for one service. Availability is checked live while the
 * customer is choosing, not only when they press Confirm:
 *  - it loads as soon as the service, staff member or week changes (no search button),
 *  - it re-checks every few seconds while the page is open,
 *  - picking a time re-checks that exact time straight away,
 *  - if the chosen time is taken in the meantime the customer is told immediately.
 * The server still has the final say when the booking is confirmed.
 */
export const SlotPicker: React.FC<SlotPickerProps> = ({
  serviceId,
  staffId,
  durationMinutes,
  selected,
  onSelect,
  refreshToken = 0,
  lang,
  idPrefix,
  t,
}) => {
  const today = useMemo(() => startOfDay(new Date()), []);
  const firstWeek = useMemo(() => startOfWeek(today), [today]);
  const lastAllowed = useMemo(() => addDays(today, MAX_ADVANCE_DAYS), [today]);

  const [weekStart, setWeekStart] = useState<Date>(firstWeek);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [status, setStatus] = useState<AsyncStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);

  const weekEnd = addDays(weekStart, 6);
  const from = weekStart < today ? today : weekStart;
  const to = weekEnd > lastAllowed ? lastAllowed : weekEnd;
  const rangeValid = from <= to;
  const fromKey = toDateKey(from);
  const toKey = toDateKey(to);

  const canPrev = weekStart > firstWeek;
  const canNext = addDays(weekStart, 7) <= lastAllowed;

  const requestId = useRef(0);

  /** Fetch the week. "quiet" re-checks do not flash the loading state. */
  const load = useCallback(
    async (quiet: boolean): Promise<Slot[] | null | "stale"> => {
      if (serviceId == null || !rangeValid) return null;
      const id = ++requestId.current;
      if (!quiet) setStatus("loading");
      try {
        const data = await clinicApi.searchSlots({
          serviceId,
          date: fromKey,
          endDate: toKey,
          staffId: staffId ?? undefined,
          bufferMinutes: SLOT_BUFFER_MINUTES,
        });
        if (id !== requestId.current) return "stale";
        setSlots(data);
        setError(null);
        setStatus("success");
        return data;
      } catch (err) {
        if (id !== requestId.current) return "stale";
        if (!quiet) {
          setError(err instanceof Error ? err.message : t.book.checkFailed);
          setStatus("error");
        }
        return null;
      }
    },
    [serviceId, staffId, fromKey, toKey, rangeValid, t.book.checkFailed]
  );

  // Load whenever the service, staff member or week changes (or a re-check is requested)
  useEffect(() => {
    setSlots([]);
    if (serviceId == null || !rangeValid) {
      setStatus("idle");
      return;
    }
    void load(false);
  }, [load, refreshToken, serviceId, rangeValid]);

  // Keep re-checking while the customer is looking at the page
  useEffect(() => {
    if (serviceId == null) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load, serviceId]);

  // Only times that are still in the future (the server lists every free hour of today)
  const visibleSlots = useMemo(() => {
    const now = new Date();
    return slots.filter((s) => parseLocal(s.start_time) > now);
  }, [slots]);

  const slotsByDay = useMemo(() => {
    const map: Record<string, Slot[]> = {};
    for (const s of visibleSlots) (map[dateKeyOf(s.start_time)] ??= []).push(s);
    return map;
  }, [visibleSlots]);

  // If the first week we look at has nothing left, move on by ourselves (a few weeks at most)
  const navigated = useRef(false);
  const autoJumps = useRef(0);
  useEffect(() => {
    navigated.current = false;
    autoJumps.current = 0;
  }, [serviceId, staffId]);
  useEffect(() => {
    if (status !== "success" || navigated.current || visibleSlots.length > 0) return;
    if (autoJumps.current >= 4 || !canNext) return;
    autoJumps.current += 1;
    setWeekStart((w) => addDays(w, 7));
    setMessage({ kind: "info", text: t.book.jumpedAhead });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, visibleSlots]);

  // Choose a sensible day automatically: keep the current one, else the selected time's day, else the first free day
  useEffect(() => {
    if (status !== "success") return;
    setDayKey((prev) => {
      if (prev && slotsByDay[prev]?.length) return prev;
      if (selected && slotsByDay[dateKeyOf(selected.start_time)]?.length) return dateKeyOf(selected.start_time);
      const days = Array.from({ length: 7 }, (_, i) => toDateKey(addDays(weekStart, i)));
      return days.find((k) => slotsByDay[k]?.length) ?? null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, slotsByDay, weekStart]);

  // If a refresh shows the chosen time is gone, say so straight away
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  useEffect(() => {
    const sel = selectedRef.current;
    if (!sel || status !== "success") return;
    const key = dateKeyOf(sel.start_time);
    if (key < fromKey || key > toKey) return;
    if (visibleSlots.some((s) => s.start_time === sel.start_time && s.staff_id === sel.staff_id)) return;
    const alt = staffId == null ? visibleSlots.find((s) => s.start_time === sel.start_time) : undefined;
    if (alt) {
      onSelect(toChoice(alt));
      setMessage({ kind: "info", text: t.book.reassigned(alt.staff_name) });
    } else {
      onSelect(null);
      setMessage({ kind: "warn", text: t.book.justTaken });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleSlots, status]);

  const handleChoose = async (slot: Slot) => {
    onSelect(toChoice(slot));
    setMessage({ kind: "info", text: t.book.checking });
    const fresh = await load(true);
    if (fresh === "stale") return;
    if (!fresh) {
      setMessage({ kind: "warn", text: t.book.checkFailed });
      return;
    }
    const now = new Date();
    const usable = fresh.filter((s) => parseLocal(s.start_time) > now);
    const exact = usable.find((s) => s.start_time === slot.start_time && s.staff_id === slot.staff_id);
    const alt = !exact && staffId == null ? usable.find((s) => s.start_time === slot.start_time) : undefined;
    if (!exact && !alt) {
      onSelect(null);
      setMessage({ kind: "warn", text: t.book.justTaken });
    } else if (alt) {
      onSelect(toChoice(alt));
      setMessage({ kind: "info", text: t.book.reassigned(alt.staff_name) });
    } else {
      const d = new Date();
      setMessage({ kind: "ok", text: t.book.stillAvailable(`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`) });
    }
  };

  const shiftWeek = (weeks: number) => {
    navigated.current = true;
    setWeekStart((w) => addDays(w, weeks * 7));
    setDayKey(null);
    setMessage(null);
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const monthLabel =
    weekStart.getMonth() === weekEnd.getMonth()
      ? monthYear(weekStart, lang)
      : `${monthYear(weekStart, lang)} – ${monthYear(weekEnd, lang)}`;

  const daySlots = dayKey ? slotsByDay[dayKey] ?? [] : [];
  const times = new Map<string, Slot>();
  for (const s of daySlots) if (!times.has(s.start_time)) times.set(s.start_time, s);

  const displayStatus: AsyncStatus =
    status === "success" && visibleSlots.length === 0 ? "empty" : status === "idle" ? "loading" : status;

  return (
    <div className="pp-slots">
      <div className="pp-week-head">
        <h3 className="pp-h3">{monthLabel}</h3>
        <div className="pp-week-nav">
          <button type="button" className="pp-link-btn" disabled={!canPrev} onClick={() => shiftWeek(-1)}>
            <span aria-hidden="true">← </span>
            {t.book.prevWeek}
          </button>
          <button type="button" className="pp-link-btn" disabled={!canNext} onClick={() => shiftWeek(1)}>
            {t.book.nextWeek}
            <span aria-hidden="true"> →</span>
          </button>
        </div>
      </div>

      <fieldset className="pp-fieldset">
        <legend className="pp-sr-only">{t.book.chooseDate}</legend>
        <div className="pp-days">
          {days.map((d) => {
            const key = toDateKey(d);
            const has = !!slotsByDay[key]?.length;
            const inputId = `${idPrefix}-day-${key}`;
            return (
              <div className="pp-chip-wrap" key={key}>
                <input
                  type="radio"
                  className="pp-chip-input"
                  id={inputId}
                  name={`${idPrefix}-day`}
                  checked={key === dayKey}
                  disabled={!has}
                  onChange={() => {
                    setDayKey(key);
                    setMessage(null);
                  }}
                />
                <label htmlFor={inputId} className="pp-chip pp-day-chip">
                  <span className="pp-day-dow" aria-hidden="true">
                    {weekdayShort(d, lang)}
                  </span>
                  <span className="pp-day-num" aria-hidden="true">
                    {d.getDate()}
                  </span>
                  <span className="pp-sr-only">{longDate(d, lang)}</span>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      {serviceId == null ? (
        <p className="pp-muted pp-pad-top">{t.book.pickServiceFirst}</p>
      ) : (
        <AsyncStateView
          status={displayStatus}
          loadingMessage={t.book.checking}
          emptyMessage={t.book.noSlotsWeek}
          errorMessage={error}
          retryLabel={t.retry}
          onRetry={() => void load(false)}
        >
          <div className="pp-times-block">
            <p className="pp-times-head">
              {dayKey ? longDate(parseDateKey(dayKey), lang) : ""} · {t.book.availableTimes}
            </p>
            <fieldset className="pp-fieldset">
              <legend className="pp-sr-only">{t.book.chooseTime}</legend>
              <div className="pp-times">
                {[...times.values()].map((slot) => {
                  const inputId = `${idPrefix}-time-${slot.start_time}`;
                  return (
                    <div className="pp-chip-wrap" key={slot.start_time}>
                      <input
                        type="radio"
                        className="pp-chip-input"
                        id={inputId}
                        name={`${idPrefix}-time`}
                        checked={selected?.start_time === slot.start_time}
                        onChange={() => void handleChoose(slot)}
                      />
                      <label htmlFor={inputId} className="pp-chip pp-time-chip">
                        <span aria-hidden="true">{timeOf(slot.start_time)}</span>
                        <span className="pp-sr-only">
                          {timeOf(slot.start_time)} – {timeOf(slot.end_time)}, {slot.staff_name}
                        </span>
                      </label>
                    </div>
                  );
                })}
              </div>
            </fieldset>
            {durationMinutes != null && <p className="pp-muted pp-small">{t.book.onlyAvailable(durationMinutes)}</p>}
          </div>
        </AsyncStateView>
      )}

      <div role="status" aria-live="polite" className={`pp-live${message ? ` pp-live-${message.kind}` : ""}`}>
        {message?.text}
      </div>

      <div className="pp-slots-foot">
        <span className="pp-muted pp-small">{t.book.noTimeQ}</span>
        <button type="button" className="pp-link-btn" disabled={!canNext} onClick={() => shiftWeek(1)}>
          {t.book.tryAnotherDate}
          <span aria-hidden="true"> →</span>
        </button>
      </div>
    </div>
  );
};
