import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import { WalkInRegisterSchema } from "../../schemas/clinicSchemas";
import type { QueueStatus, User } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import { timeOf, toDateKey } from "../patient/format";
import type { DayViewState } from "./useDayView";

interface Props {
  user: User;
  t: PortalText;
  day: DayViewState;
}

export const WalkInsPage: React.FC<Props> = ({ user, t, day }) => {
  const w = t.staff.walkins;
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const queue = day.view?.walk_in_queue ?? [];
  const count = (s: QueueStatus) => queue.filter((q) => q.status === s).length;

  const register = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = WalkInRegisterSchema.safeParse({ patientName: name });
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      document.getElementById("st-w-name")?.focus();
      return;
    }
    setErrors({});
    try {
      const entry = await clinicApi.registerWalkIn({
        patient_name: parsed.data.patientName,
        day: toDateKey(new Date()),
        staff_id: user.id,
      });
      setName("");
      setNotice({ kind: "ok", text: w.registered(entry.queue_number, entry.patient_name) });
      await day.reload();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : t.errorDefault });
    }
  };

  const move = async (id: number, next: QueueStatus) => {
    try {
      const updated = await clinicApi.transitionQueue(id, { next_status: next, staff_id: user.id });
      setNotice({ kind: "ok", text: w.moved(updated.queue_number, t.queueStatus[updated.status]) });
      await day.reload();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : t.errorDefault });
    }
  };

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.staff.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {w.title}
        </h1>
        <p className="pp-lead">{w.subtitle}</p>
      </header>

      <div role="status" aria-live="polite">
        {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
      </div>

      <div className="pp-two-col">
        <section className="pp-card" aria-labelledby="st-queue-h">
          <div className="pp-card-head">
            <h2 id="st-queue-h" className="pp-h2">
              {w.queueTitle}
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
            {queue.length === 0 ? (
              <p className="pp-muted">{w.empty}</p>
            ) : (
              <ul className="pp-timeline">
                {queue.map((q) => (
                  <li key={q.id} className="pp-timeline-row">
                    <span className="pp-ticket">#{q.queue_number}</span>
                    <div className="pp-row-main">
                      <p className="pp-row-title">
                        {q.patient_name}{" "}
                        <span className={`pp-badge pp-badge-${q.status.toLowerCase()}`}>{t.queueStatus[q.status]}</span>
                      </p>
                      <p className="pp-row-meta">
                        {w.registeredAt} {timeOf(q.registered_at)}
                      </p>
                    </div>
                    <span className="pp-row-actions">
                      {q.status === "Waiting" && (
                        <button type="button" className="pp-btn pp-btn-primary" onClick={() => void move(q.id, "InService")}>
                          {w.call(q.queue_number)}
                        </button>
                      )}
                      {q.status === "InService" && (
                        <button type="button" className="pp-btn pp-btn-primary" onClick={() => void move(q.id, "Done")}>
                          {w.finish(q.queue_number)}
                        </button>
                      )}
                      {(q.status === "Waiting" || q.status === "InService") && (
                        <button type="button" className="pp-btn pp-btn-secondary" onClick={() => void move(q.id, "Left")}>
                          {w.left(q.queue_number)}
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AsyncStateView>
        </section>

        <div className="pp-stack">
          <section className="pp-card" aria-labelledby="st-reg-h">
            <h2 id="st-reg-h" className="pp-h2">
              {w.registerTitle}
            </h2>
            <form onSubmit={(e) => void register(e)} noValidate className="pp-form">
              <div className="pp-field">
                <label htmlFor="st-w-name" className="pp-label">
                  {w.nameLabel}
                </label>
                <input
                  id="st-w-name"
                  type="text"
                  className="pp-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={errors.patientName ? true : undefined}
                  aria-describedby={errors.patientName ? "st-w-name-err" : undefined}
                />
                {errors.patientName && (
                  <p id="st-w-name-err" role="alert" className="pp-error">
                    {errors.patientName[0]}
                  </p>
                )}
              </div>
              <div className="pp-actions">
                <button type="submit" className="pp-btn pp-btn-primary">
                  {w.registerBtn}
                </button>
              </div>
            </form>
          </section>

          <section className="pp-card" aria-label={w.queueTitle}>
            <div className="pp-stat-grid pp-stat-grid-3">
              <div className="pp-stat">
                <span className="pp-stat-value">{count("Waiting")}</span>
                <span className="pp-stat-label">{w.statWaiting}</span>
              </div>
              <div className="pp-stat">
                <span className="pp-stat-value">{count("InService")}</span>
                <span className="pp-stat-label">{w.statInService}</span>
              </div>
              <div className="pp-stat">
                <span className="pp-stat-value">{count("Done")}</span>
                <span className="pp-stat-label">{w.statDone}</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
};
