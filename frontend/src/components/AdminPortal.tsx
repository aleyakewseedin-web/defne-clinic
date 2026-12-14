import React, { useEffect, useState } from "react";
import { clinicApi } from "../api/client";
import { ServiceCreateSchema } from "../schemas/clinicSchemas";
import { translations, type Language } from "../i18n/translations";
import type { BookingReport, OpeningHours, Service, StaffPublic } from "../types/api";
import { AsyncStateView, type AsyncStatus } from "./AsyncStateView";

interface AdminPortalProps {
  staffMembers: StaffPublic[];
  lang: Language;
  onServicesChanged: () => Promise<void>;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  staffMembers,
  lang,
  onServicesChanged,
}) => {
  const t = translations[lang];

  const [servicesStatus, setServicesStatus] = useState<AsyncStatus>("loading");
  const [services, setServices] = useState<Service[]>([]);
  const [servicesError, setServicesError] = useState<string | null>(null);

  const [reportStatus, setReportStatus] = useState<AsyncStatus>("loading");
  const [report, setReport] = useState<BookingReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const [hours, setHours] = useState<OpeningHours[]>([]);

  // New Service form
  const [name, setName] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("20");
  const [formErrors, setFormErrors] = useState<Record<string, string[] | undefined>>({});
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  const loadData = async () => {
    setServicesStatus("loading");
    setReportStatus("loading");
    try {
      const [svcList, rep, hoursList] = await Promise.all([
        clinicApi.listServices(false),
        clinicApi.getBookingReport(),
        clinicApi.listOpeningHours(),
      ]);
      setServices(svcList);
      setServicesStatus(svcList.length === 0 ? "empty" : "success");
      setReport(rep);
      setReportStatus("success");
      setHours(hoursList);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.errorDefault;
      setServicesError(msg);
      setReportError(msg);
      setServicesStatus("error");
      setReportStatus("error");
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminNotice(null);
    const parsed = ServiceCreateSchema.safeParse({ name, durationMinutes });
    if (!parsed.success) {
      setFormErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setFormErrors({});
    try {
      const created = await clinicApi.createService({
        name: parsed.data.name,
        duration_minutes: parsed.data.durationMinutes,
        active: true,
        staff_ids: staffMembers.map((s) => s.id),
      });
      setName("");
      setAdminNotice(`Service "${created.name}" (${created.duration_minutes} mins) added.`);
      await loadData();
      await onServicesChanged();
    } catch (err) {
      setAdminNotice(err instanceof Error ? err.message : "Unable to add service.");
    }
  };

  const handleToggleService = async (svc: Service) => {
    try {
      await clinicApi.toggleServiceActive(svc.id, !svc.active);
      await loadData();
      await onServicesChanged();
    } catch (err) {
      setAdminNotice(err instanceof Error ? err.message : "Failed to update service.");
    }
  };

  const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const handleToggleDayClosed = async (day: OpeningHours) => {
    try {
      await clinicApi.updateOpeningHours(day.weekday, { is_day_closed: !day.is_day_closed });
      setAdminNotice(`${weekdayNames[day.weekday]} marked as ${!day.is_day_closed ? "Closed" : "Open"}.`);
      await loadData();
    } catch (err) {
      setAdminNotice(err instanceof Error ? err.message : "Failed to update opening hours.");
    }
  };

  return (
    <div className="portal-grid">
      <section className="card" aria-labelledby="admin-services-heading">
        <h2 id="admin-services-heading">{t.servicesTitle}</h2>

        <form onSubmit={handleCreateService} noValidate className="form-stack">
          <div className="field-group">
            <label htmlFor="svc-name">{t.serviceNameLabel}</label>
            <input
              id="svc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!formErrors.name}
              aria-describedby={formErrors.name ? "svc-name-err" : undefined}
            />
            {formErrors.name && (
              <p id="svc-name-err" role="alert" className="field-error">{formErrors.name[0]}</p>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="svc-duration">{t.durationLabel}</label>
            <input
              id="svc-duration"
              type="number"
              min={5}
              max={480}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              aria-invalid={!!formErrors.durationMinutes}
              aria-describedby={formErrors.durationMinutes ? "svc-dur-err" : undefined}
            />
            {formErrors.durationMinutes && (
              <p id="svc-dur-err" role="alert" className="field-error">
                {formErrors.durationMinutes[0]}
              </p>
            )}
          </div>

          <button type="submit" className="btn btn-primary">{t.createServiceBtn}</button>
        </form>

        <div aria-live="polite" className="live-region">
          {adminNotice && <p className="muted">{adminNotice}</p>}
        </div>

        <AsyncStateView
          status={servicesStatus}
          loadingMessage={t.loadingDefault}
          emptyMessage="No services configured yet."
          errorMessage={servicesError}
          retryLabel={t.retryButton}
          onRetry={() => void loadData()}
        >
          <ul className="booking-list">
            {services.map((svc) => (
              <li key={svc.id} className="slot-item">
                <div>
                  <strong>{svc.name}</strong>
                  <span className="muted"> ({svc.duration_minutes} mins)</span>{" "}
                  <span className={`badge ${svc.active ? "badge-confirmed" : "badge-cancelled"}`}>
                    {svc.active ? "Active" : "Inactive"}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleToggleService(svc)}
                >
                  {svc.active ? `Deactivate ${svc.name}` : `Activate ${svc.name}`}
                </button>
              </li>
            ))}
          </ul>
        </AsyncStateView>
      </section>

      <section className="card" aria-labelledby="admin-reports-heading">
        <h2 id="admin-reports-heading">{t.reportsTitle}</h2>

        <AsyncStateView
          status={reportStatus}
          loadingMessage={t.loadingDefault}
          emptyMessage="No bookings recorded yet."
          errorMessage={reportError}
          retryLabel={t.retryButton}
          onRetry={() => void loadData()}
        >
          {report && (
            <div className="stats-grid">
              <div className="stat-card">
                <span className="stat-label">Total Bookings</span>
                <strong className="stat-value">{report.total_bookings}</strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">Confirmed</span>
                <strong className="stat-value">{report.confirmed}</strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">Completed</span>
                <strong className="stat-value">{report.completed}</strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">Cancelled / NoShow</span>
                <strong className="stat-value">{report.cancelled + report.no_show}</strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">Walk-Ins Registered</span>
                <strong className="stat-value">{report.walk_ins_total}</strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">Walk-Ins Done</span>
                <strong className="stat-value">{report.walk_ins_done}</strong>
              </div>
            </div>
          )}
        </AsyncStateView>
      </section>

      <section className="card" aria-labelledby="admin-hours-heading">
        <h2 id="admin-hours-heading">Weekly Clinic Opening Hours</h2>
        <ul className="booking-list">
          {hours.map((h) => (
            <li key={h.id} className="slot-item">
              <div>
                <strong>{weekdayNames[h.weekday]}</strong>
                <span className="muted">
                  {" "}
                  {h.is_day_closed
                    ? "Closed"
                    : `${h.open_time.slice(0, 5)} - ${h.close_time.slice(0, 5)}`}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleToggleDayClosed(h)}
              >
                {h.is_day_closed
                  ? `Open ${weekdayNames[h.weekday]}`
                  : `Close ${weekdayNames[h.weekday]}`}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
