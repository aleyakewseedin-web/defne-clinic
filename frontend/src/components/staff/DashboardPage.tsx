import React from "react";
import type { PortalText } from "../../i18n/portalText";
import type { Language } from "../../i18n/translations";
import type { User } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import { longDate, monthShort, parseLocal, timeOf, timeRange } from "../patient/format";
import { activeBookings, longBreak, upcomingToday } from "./dayHelpers";
import type { DayViewState } from "./useDayView";

interface Props {
  user: User;
  lang: Language;
  t: PortalText;
  day: DayViewState;
  onNavigate: (id: string) => void;
}

export const DashboardPage: React.FC<Props> = ({ user, lang, t, day, onNavigate }) => {
  const s = t.staff;
  const d = s.dashboard;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? s.greeting.morning : hour < 18 ? s.greeting.afternoon : s.greeting.evening;
  const view = day.view;
  const upcoming = view ? upcomingToday(view) : [];
  const next = upcoming[0];
  const rest = upcoming.slice(0, 5);
  const brk = view ? longBreak(view) : null;
  const waiting = view ? view.walk_in_queue.filter((q) => q.status === "Waiting").length : 0;
  const done = view ? activeBookings(view).filter((b) => b.status === "Completed").length : 0;

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">
          {greeting}, {(user.display_name || user.name).split(" ")[0]}
        </p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {d.title}
        </h1>
        <p className="pp-lead">{d.subtitle}</p>
      </header>

      <AsyncStateView
        status={day.status}
        loadingMessage={t.loading}
        emptyMessage=""
        errorMessage={day.error ?? t.errorDefault}
        retryLabel={t.retry}
        onRetry={() => void day.reload()}
      >
        {view && (
          <div className="pp-overview-grid">
            <section className="pp-card pp-card-dark pp-next" aria-labelledby="st-next-h">
              <div className="pp-card-head">
                <h2 id="st-next-h" className="pp-card-eyebrow">
                  {d.nextUp}
                </h2>
                {next && <span className="pp-badge pp-badge-dark">{t.bookingStatus[next.status]}</span>}
              </div>
              {view.is_clinic_closed ? (
                <p className="pp-next-title">{d.clinicClosed}</p>
              ) : !view.staff_works_today ? (
                <p className="pp-next-title">{d.notWorking}</p>
              ) : next ? (
                <>
                  <p className="pp-next-title">{next.customer_name}</p>
                  <p className="pp-next-date">{longDate(parseLocal(next.start_time), lang)}</p>
                  <p className="pp-next-meta">
                    {timeRange(next)} · {next.service_name}
                  </p>
                </>
              ) : (
                <p className="pp-next-title">{d.noNext}</p>
              )}
              <div className="pp-next-foot">
                <span className="pp-small">
                  {view.staff_start && view.staff_end
                    ? d.workingHours(view.staff_start.slice(0, 5), view.staff_end.slice(0, 5))
                    : t.timesIn}
                </span>
                <button type="button" className="pp-btn pp-btn-light" onClick={() => onNavigate("schedule")}>
                  {d.viewSchedule}
                  <span aria-hidden="true"> →</span>
                </button>
              </div>
            </section>

            <section className="pp-card" aria-labelledby="st-break-h">
              <p className="pp-card-eyebrow">{d.breakTitle}</p>
              <h2 id="st-break-h" className="pp-h2 pp-fit-title">
                {brk
                  ? `${brk.window.start} – ${brk.window.end}`
                  : d.breakNone}
              </h2>
              {brk && (
                <p className="pp-reminder-text">
                  {brk.kind === "planned"
                    ? d.breakPlanned(brk.window.start, brk.window.end)
                    : d.breakFree(brk.window.start, brk.window.end, brk.window.minutes)}
                </p>
              )}
              <p className="pp-muted pp-small">{d.breakHint}</p>
              <button type="button" className="pp-btn pp-btn-primary" onClick={() => onNavigate("schedule")}>
                {d.manageBreaks}
                <span aria-hidden="true"> →</span>
              </button>
            </section>

            <section className="pp-card" aria-labelledby="st-coming-h">
              <div className="pp-card-head">
                <h2 id="st-coming-h" className="pp-h2">
                  {d.upcoming}
                </h2>
                <button type="button" className="pp-link-btn" onClick={() => onNavigate("schedule")}>
                  {d.viewSchedule}
                  <span aria-hidden="true"> →</span>
                </button>
              </div>
              {rest.length === 0 ? (
                <p className="pp-muted">{d.upcomingEmpty}</p>
              ) : (
                <ul className="pp-coming-list">
                  {rest.map((b) => {
                    const start = parseLocal(b.start_time);
                    return (
                      <li key={b.booking_id} className="pp-coming-item">
                        <span className="pp-date-tile" aria-hidden="true">
                          <span className="pp-date-day">{timeOf(b.start_time)}</span>
                          <span className="pp-date-mon">{monthShort(start, lang)}</span>
                        </span>
                        <span>
                          <span className="pp-coming-title">{b.customer_name}</span>
                          <span className="pp-coming-meta">
                            {timeRange(b)} · {b.service_name}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="pp-card" aria-labelledby="st-stats-h">
              <h2 id="st-stats-h" className="pp-h2">
                {d.statsTitle}
              </h2>
              <div className="pp-stat-grid">
                <div className="pp-stat">
                  <span className="pp-stat-value">{activeBookings(view).length}</span>
                  <span className="pp-stat-label">{d.statAppointments}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{done}</span>
                  <span className="pp-stat-label">{d.statDone}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{waiting}</span>
                  <span className="pp-stat-label">{d.statWaiting}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{view.walk_in_queue.length}</span>
                  <span className="pp-stat-label">{d.statWalkIns}</span>
                </div>
              </div>
              {view.floor_suggestion && (
                <p className="pp-note-warn" role="status">
                  <strong>{d.floorTitle}:</strong> {view.floor_suggestion}
                </p>
              )}
            </section>
          </div>
        )}
      </AsyncStateView>
    </>
  );
};
