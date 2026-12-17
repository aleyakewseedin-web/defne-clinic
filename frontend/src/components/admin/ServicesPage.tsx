import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import { ServiceCreateSchema } from "../../schemas/clinicSchemas";
import type { Service, StaffPublic } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import type { AdminData } from "./AdminShell";

interface Props {
  t: PortalText;
  data: AdminData;
  staffMembers: StaffPublic[];
  onServicesChanged: () => Promise<void>;
}

export const ServicesPage: React.FC<Props> = ({ t, data, staffMembers, onServicesChanged }) => {
  const s = t.admin.services;
  const [name, setName] = useState("");
  const [duration, setDuration] = useState("20");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const refresh = async () => {
    await data.reload();
    await onServicesChanged();
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = ServiceCreateSchema.safeParse({ name, durationMinutes: duration });
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setErrors({});
    try {
      const created = await clinicApi.createService({
        name: parsed.data.name,
        duration_minutes: parsed.data.durationMinutes,
        active: true,
        staff_ids: staffMembers.map((m) => m.id),
      });
      setName("");
      setNotice({ kind: "ok", text: s.added(created.name, created.duration_minutes) });
      await refresh();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : s.failed });
    }
  };

  const toggle = async (svc: Service) => {
    try {
      await clinicApi.toggleServiceActive(svc.id, !svc.active);
      await refresh();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : s.failed });
    }
  };

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.admin.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {s.title}
        </h1>
        <p className="pp-lead">{s.subtitle}</p>
      </header>

      <div role="status" aria-live="polite">
        {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
      </div>

      <div className="pp-two-col">
        <section className="pp-card" aria-labelledby="ad-svc-list-h">
          <h2 id="ad-svc-list-h" className="pp-h2">
            {s.listTitle}
          </h2>
          <AsyncStateView
            status={data.status}
            loadingMessage={t.loading}
            emptyMessage=""
            errorMessage={data.error ?? t.errorDefault}
            retryLabel={t.retry}
            onRetry={() => void data.reload()}
          >
            {data.services.length === 0 ? (
              <p className="pp-muted">{s.empty}</p>
            ) : (
              <ul className="pp-timeline">
                {data.services.map((svc) => (
                  <li key={svc.id} className="pp-timeline-row">
                    <span className="pp-time-col">{s.minutes(svc.duration_minutes)}</span>
                    <div className="pp-row-main">
                      <p className="pp-row-title">
                        {svc.name}{" "}
                        <span className={`pp-badge ${svc.active ? "pp-badge-completed" : "pp-badge-cancelled"}`}>
                          {svc.active ? s.active : s.inactive}
                        </span>
                      </p>
                    </div>
                    <span className="pp-row-actions">
                      <button type="button" className="pp-btn pp-btn-secondary" onClick={() => void toggle(svc)}>
                        {svc.active ? s.deactivate(svc.name) : s.activate(svc.name)}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AsyncStateView>
        </section>

        <section className="pp-card" aria-labelledby="ad-svc-new-h">
          <h2 id="ad-svc-new-h" className="pp-h2">
            {s.newTitle}
          </h2>
          <form onSubmit={(e) => void create(e)} noValidate className="pp-form">
            <div className="pp-field">
              <label htmlFor="ad-svc-name" className="pp-label">
                {s.name}
              </label>
              <input
                id="ad-svc-name"
                type="text"
                className="pp-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "ad-svc-name-err" : undefined}
              />
              {errors.name && (
                <p id="ad-svc-name-err" role="alert" className="pp-error">
                  {errors.name[0]}
                </p>
              )}
            </div>
            <div className="pp-field">
              <label htmlFor="ad-svc-dur" className="pp-label">
                {s.duration}
              </label>
              <input
                id="ad-svc-dur"
                type="number"
                min={5}
                max={480}
                className="pp-input"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                aria-invalid={errors.durationMinutes ? true : undefined}
                aria-describedby={errors.durationMinutes ? "ad-svc-dur-err" : undefined}
              />
              {errors.durationMinutes && (
                <p id="ad-svc-dur-err" role="alert" className="pp-error">
                  {errors.durationMinutes[0]}
                </p>
              )}
            </div>
            <div className="pp-actions">
              <button type="submit" className="pp-btn pp-btn-primary">
                {s.add}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
};
