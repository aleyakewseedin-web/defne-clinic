import React from "react";
import type { PortalText } from "../../i18n/portalText";
import { AsyncStateView } from "../AsyncStateView";
import type { AdminData } from "./AdminShell";

interface Props {
  t: PortalText;
  data: AdminData;
}

export const ReportsPage: React.FC<Props> = ({ t, data }) => {
  const p = t.admin.reports;
  const r = data.report;

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.admin.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {p.title}
        </h1>
        <p className="pp-lead">{p.subtitle}</p>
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
          <div className="pp-stack">
            <section className="pp-card" aria-labelledby="ad-rep-svc-h">
              <h2 id="ad-rep-svc-h" className="pp-h2">
                {p.byService}
              </h2>
              {r.by_service.length === 0 ? (
                <p className="pp-muted">{p.empty}</p>
              ) : (
                <table className="pp-table">
                  <thead>
                    <tr>
                      <th scope="col">{p.service}</th>
                      <th scope="col">{p.total}</th>
                      <th scope="col">{p.confirmed}</th>
                      <th scope="col">{p.completed}</th>
                      <th scope="col">{p.cancelled}</th>
                      <th scope="col">{p.noShow}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.by_service.map((s) => (
                      <tr key={s.service_id}>
                        <td>
                          <strong>{s.service_name}</strong>
                        </td>
                        <td>{s.total_bookings}</td>
                        <td>{s.confirmed}</td>
                        <td>{s.completed}</td>
                        <td>{s.cancelled}</td>
                        <td>{s.no_show}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="pp-card" aria-labelledby="ad-rep-walk-h">
              <h2 id="ad-rep-walk-h" className="pp-h2">
                {p.walkInsTitle}
              </h2>
              <div className="pp-stat-grid">
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.walk_ins_waiting}</span>
                  <span className="pp-stat-label">{p.waiting}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.walk_ins_in_service}</span>
                  <span className="pp-stat-label">{p.inService}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.walk_ins_done}</span>
                  <span className="pp-stat-label">{p.done}</span>
                </div>
                <div className="pp-stat">
                  <span className="pp-stat-value">{r.walk_ins_left}</span>
                  <span className="pp-stat-label">{p.left}</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </AsyncStateView>
    </>
  );
};
