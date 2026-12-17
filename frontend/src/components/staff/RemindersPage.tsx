import React, { useCallback, useEffect, useMemo, useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import type { Language } from "../../i18n/translations";
import type { Booking } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import { dateKeyOf, longDate, parseLocal, relationToToday, timeOf, toDateKey } from "../patient/format";
import { longBreak, upcomingToday } from "./dayHelpers";
import type { DayViewState } from "./useDayView";

interface Props {
  lang: Language;
  t: PortalText;
  day: DayViewState;
}

/** Reminders for the staff member's own duties: today's tasks first, then the coming days. */
export const RemindersPage: React.FC<Props> = ({ lang, t, day }) => {
  const r = t.staff.reminders;
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBookings(await clinicApi.listBookings());
      setError(null);
      setStatus("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorDefault);
      setStatus("error");
    }
  }, [t.errorDefault]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayKey = toDateKey(new Date());

  // Confirmed appointments after today, grouped by day
  const coming = useMemo(() => {
    const groups = new Map<string, Booking[]>();
    for (const b of bookings) {
      const key = dateKeyOf(b.start_time);
      if (b.status !== "Confirmed" || key <= todayKey) continue;
      groups.set(key, [...(groups.get(key) ?? []), b]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, list]) => ({ key, list: list.sort((a, b) => a.start_time.localeCompare(b.start_time)) }));
  }, [bookings, todayKey]);

  const duties: string[] = [];
  if (day.view) {
    const up = upcomingToday(day.view);
    if (up.length > 0) {
      duties.push(r.dutyNext(up[0].customer_name, timeOf(up[0].start_time)));
      duties.push(r.dutyAppointments(up.length));
    }
    const waiting = day.view.walk_in_queue.filter((q) => q.status === "Waiting").length;
    if (waiting > 0) duties.push(r.dutyWalkIns(waiting));
    const brk = longBreak(day.view);
    if (brk?.kind === "planned") duties.push(r.dutyBreak(brk.window.start, brk.window.end));
  }

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.staff.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {r.title}
        </h1>
        <p className="pp-lead">{r.subtitle}</p>
      </header>

      <div className="pp-stack">
        <section className="pp-card" aria-labelledby="st-rem-today-h">
          <div className="pp-card-head">
            <h2 id="st-rem-today-h" className="pp-h2">
              {r.todayHeading}
            </h2>
            <span className="pp-muted pp-small">{t.timesIn}</span>
          </div>
          <AsyncStateView
            status={day.status}
            loadingMessage={t.loading}
            emptyMessage=""
            errorMessage={day.error ?? t.errorDefault}
            retryLabel={t.retry}
            onRetry={() => void day.reload()}
          >
            {duties.length === 0 ? (
              <p className="pp-muted">{r.todayEmpty}</p>
            ) : (
              <ul className="pp-reminder-list">
                {duties.map((d) => (
                  <li key={d} className="pp-reminder-item">
                    <p className="pp-reminder-service">{d}</p>
                  </li>
                ))}
              </ul>
            )}
          </AsyncStateView>
        </section>

        <section className="pp-card" aria-labelledby="st-rem-coming-h">
          <h2 id="st-rem-coming-h" className="pp-h2">
            {r.comingHeading}
          </h2>
          <AsyncStateView
            status={status}
            loadingMessage={t.loading}
            emptyMessage=""
            errorMessage={error ?? t.errorDefault}
            retryLabel={t.retry}
            onRetry={() => void load()}
          >
            {coming.length === 0 ? (
              <p className="pp-muted">{r.comingEmpty}</p>
            ) : (
              <ul className="pp-reminder-list">
                {coming.map(({ key, list }) => {
                  const date = parseLocal(`${key}T00:00:00`);
                  const rel = relationToToday(date);
                  return (
                    <li key={key} className="pp-reminder-item">
                      <p className="pp-reminder-when">
                        {rel === "tomorrow" ? `${r.tomorrow} · ` : ""}
                        {longDate(date, lang)}
                      </p>
                      <p className="pp-reminder-service">{r.dayCount(list.length, timeOf(list[0].start_time))}</p>
                      <p className="pp-muted">
                        {list.map((b) => `${timeOf(b.start_time)} ${b.customer_name}`).join(" · ")}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </AsyncStateView>
        </section>
      </div>
    </>
  );
};
