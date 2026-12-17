import React, { useCallback, useEffect, useMemo, useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import type { Language } from "../../i18n/translations";
import type { Booking } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import { dayMonth, parseLocal, timeOf } from "../patient/format";

interface Props {
  lang: Language;
  t: PortalText;
}

interface PatientRow {
  id: number;
  name: string;
  visits: number;
  next?: Booking;
}

export const PatientsPage: React.FC<Props> = ({ lang, t }) => {
  const p = t.staff.patients;
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // The server only returns this staff member's own schedule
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

  const rows = useMemo<PatientRow[]>(() => {
    const now = new Date();
    const byPatient = new Map<number, PatientRow>();
    for (const b of bookings) {
      if (b.status === "Cancelled") continue;
      const row = byPatient.get(b.customer_id) ?? { id: b.customer_id, name: b.customer_name ?? `#${b.customer_id}`, visits: 0 };
      row.visits += 1;
      if (b.status === "Confirmed" && parseLocal(b.start_time) >= now && (!row.next || b.start_time < row.next.start_time)) {
        row.next = b;
      }
      byPatient.set(b.customer_id, row);
    }
    return [...byPatient.values()].sort((a, b) => {
      if (a.next && b.next) return a.next.start_time.localeCompare(b.next.start_time);
      if (a.next) return -1;
      if (b.next) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [bookings]);

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.staff.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {p.title}
        </h1>
        <p className="pp-lead">{p.subtitle}</p>
      </header>

      <AsyncStateView
        status={status}
        loadingMessage={t.loading}
        emptyMessage=""
        errorMessage={error ?? t.errorDefault}
        retryLabel={t.retry}
        onRetry={() => void load()}
      >
        <section className="pp-card" aria-labelledby="st-pat-h">
          <div className="pp-card-head">
            <h2 id="st-pat-h" className="pp-h2">
              {p.listTitle}
            </h2>
            <span className="pp-muted pp-small">{t.timesIn}</span>
          </div>
          {rows.length === 0 ? (
            <p className="pp-muted">{p.empty}</p>
          ) : (
            <table className="pp-table">
              <thead>
                <tr>
                  <th scope="col">{p.patient}</th>
                  <th scope="col">{p.next}</th>
                  <th scope="col">{p.service}</th>
                  <th scope="col">{p.visits}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.name}</strong>
                    </td>
                    <td>
                      {r.next ? `${dayMonth(parseLocal(r.next.start_time), lang)} · ${timeOf(r.next.start_time)}` : <span className="pp-muted">{p.none}</span>}
                    </td>
                    <td>{r.next?.service_name ?? "—"}</td>
                    <td>{r.visits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </AsyncStateView>
    </>
  );
};
