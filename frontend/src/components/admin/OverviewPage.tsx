import React from "react";
import type { PortalText } from "../../i18n/portalText";
import { AsyncStateView } from "../AsyncStateView";
import type { AdminData } from "./AdminShell";

interface Props {
  t: PortalText;
  data: AdminData;
  staffCount: number;
  onNavigate: (id: string) => void;
}

export const OverviewPage: React.FC<Props> = ({ t, data, staffCount, onNavigate }) => {
  const o = t.admin.overview;
  const r = data.report;
  // JS: Sunday is 0; the clinic's weekdays start at Monday = 0
  const weekday = (new Date().getDay() + 6) % 7;
  const today = data.hours.find((h) => h.weekday === weekday);

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.admin.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {o.title}
        </h1>
        <p className="pp-lead">{o.subtitle}</p>
      </header>

      <AsyncStateView
        status={data.status}
        loadingMessage={t.loading}
        emptyMessage=""
        errorMessage={data.error ?? t.errorDefault}
        retryLabel={t.retry}
        onRetry={() => void data.reload()}
      >
        {r && (
          <div className="pp-overview-grid">
            <section className="pp-card pp-card-dark pp-next" aria-labelledby="ad-today-h">
              <div className="pp-card-head">
                <h2 id="ad-today-h" className="pp-card-eyebrow">
                  {o.openToday}
                </h2>
              </div>
              <p className="pp-next-title">
                {today ? (today.is_day_closed ? o.closedToday : o.openHours(today.open_time.slice(0, 5), today.close_time.slice(0, 5))) : "—"}
              </p>
              <p className="pp-next-meta">
                {data.services.filter((s) => s.active).length} {o.activeServices.toLowerCase()} · {staffCount} {o.teamSize.toLowerCase()}
              </p>
              <div className="pp-next-foot">
                <span className="pp-small">{t.timesIn}</span>
                <button type="button" className="pp-btn pp-btn-light" onClick={() => onNavigate("hours")}>
                  {o.goHours}
                  <span aria-hidden="true"> →</span>
                </button>
              </div>
            </section>

            <section className="pp-card" aria-labelledby="ad-short-h">
              <h2 id="ad-short-h" className="pp-h2">
                {o.shortcuts}
              </h2>
              <div className="pp-actions">
                <button type="button" className="pp-btn pp-btn-primary" onClick={() => onNavigate("services")}>
                  {o.goServices}
                </button>
                <button type="button" className="pp-btn pp-btn-secondary" onClick={() => onNavigate("reports")}>
                  {o.goReports}
                </button>
              </div>
            </section>

            <section className="pp-card" aria-label={o.bookings}>
              <div className="pp-stat-grid">
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.total_bookings}</span>
                  <span className="pp-stat-label">{o.bookings}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.confirmed}</span>
                  <span className="pp-stat-label">{o.confirmed}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.completed}</span>
                  <span className="pp-stat-label">{o.completed}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.cancelled + r.no_show}</span>
                  <span className="pp-stat-label">{o.missed}</span>
                </div>
              </div>
            </section>

            <section className="pp-card" aria-label={o.walkIns}>
              <div className="pp-stat-grid">
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.walk_ins_total}</span>
                  <span className="pp-stat-label">{o.walkIns}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.walk_ins_done}</span>
                  <span className="pp-stat-label">{o.walkInsDone}</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </AsyncStateView>
    </>
  );
};
