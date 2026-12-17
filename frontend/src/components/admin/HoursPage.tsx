import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import type { OpeningHours } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import type { AdminData } from "./AdminShell";

interface Props {
  t: PortalText;
  data: AdminData;
}

export const HoursPage: React.FC<Props> = ({ t, data }) => {
  const h = t.admin.hours;
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const toggle = async (day: OpeningHours) => {
    try {
      await clinicApi.updateOpeningHours(day.weekday, { is_day_closed: !day.is_day_closed });
      setNotice({ kind: "ok", text: h.marked(t.weekdays[day.weekday], !day.is_day_closed) });
      await data.reload();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : h.failed });
    }
  };

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.admin.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {h.title}
        </h1>
        <p className="pp-lead">{h.subtitle}</p>
      </header>

      <div role="status" aria-live="polite">
        {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
      </div>

      <section className="pp-card" aria-labelledby="ad-hours-h">
        <div className="pp-card-head">
          <h2 id="ad-hours-h" className="pp-h2">
            {h.title}
          </h2>
          <span className="pp-muted pp-small">{t.timesIn}</span>
        </div>
        <AsyncStateView
          status={data.status}
          loadingMessage={t.loading}
          emptyMessage=""
          errorMessage={data.error ?? t.errorDefault}
          retryLabel={t.retry}
          onRetry={() => void data.reload()}
        >
          <ul className="pp-timeline">
            {[...data.hours]
              .sort((a, b) => a.weekday - b.weekday)
              .map((day) => (
                <li key={day.id} className="pp-timeline-row">
                  <span className="pp-time-col">{t.weekdays[day.weekday]}</span>
                  <div className="pp-row-main">
                    <p className="pp-row-title">
                      {day.is_day_closed ? h.closed : `${day.open_time.slice(0, 5)} – ${day.close_time.slice(0, 5)}`}{" "}
                      <span className={`pp-badge ${day.is_day_closed ? "pp-badge-cancelled" : "pp-badge-completed"}`}>
                        {day.is_day_closed ? h.closed : h.open}
                      </span>
                    </p>
                  </div>
                  <span className="pp-row-actions">
                    <button type="button" className="pp-btn pp-btn-secondary" onClick={() => void toggle(day)}>
                      {day.is_day_closed ? h.reopen(t.weekdays[day.weekday]) : h.close(t.weekdays[day.weekday])}
                    </button>
                  </span>
                </li>
              ))}
          </ul>
        </AsyncStateView>
      </section>
    </>
  );
};
