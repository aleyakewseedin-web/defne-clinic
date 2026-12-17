import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import type { StaffPublic } from "../../types/api";
import type { AdminData } from "./AdminShell";

interface Props {
  t: PortalText;
  data: AdminData;
  staffMembers: StaffPublic[];
}

/** The administrator decides which services each staff member performs (FR-2). */
export const TeamPage: React.FC<Props> = ({ t, data, staffMembers }) => {
  const m = t.admin.team;
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Services are the source of truth: each one lists the staff who deliver it
  const performs = (serviceId: number, staffId: number) =>
    data.services.find((s) => s.id === serviceId)?.staff_members.some((x) => x.id === staffId) ?? false;

  const toggle = async (staff: StaffPublic, serviceId: number, serviceName: string, on: boolean) => {
    const svc = data.services.find((s) => s.id === serviceId);
    if (!svc) return;
    const current = svc.staff_members.map((x) => x.id);
    const next = on ? [...new Set([...current, staff.id])] : current.filter((id) => id !== staff.id);
    if (next.length === 0) {
      setNotice({ kind: "err", text: m.lastStaff });
      return;
    }
    setBusy(true);
    try {
      await clinicApi.setServiceStaff(serviceId, next);
      setNotice({ kind: "ok", text: m.saved(staff.display_name, serviceName, on) });
      await data.reload();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : m.failed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.admin.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {m.title}
        </h1>
        <p className="pp-lead">{m.subtitle}</p>
      </header>

      <div role="status" aria-live="polite">
        {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
      </div>

      {staffMembers.length === 0 ? (
        <section className="pp-card">
          <p className="pp-muted">{m.empty}</p>
        </section>
      ) : (
        <div className="pp-team-grid">
          {staffMembers.map((s) => (
            <section key={s.id} className="pp-card" aria-labelledby={`ad-team-${s.id}`}>
              <h2 id={`ad-team-${s.id}`} className="pp-h2">
                {s.display_name}
              </h2>
              <fieldset className="pp-fieldset" disabled={busy}>
                <legend className="pp-sr-only">
                  {m.services}: {s.display_name}
                </legend>
                <ul className="pp-check-list">
                  {data.services.map((svc) => (
                    <li key={svc.id}>
                      <label className="pp-check">
                        <input
                          type="checkbox"
                          checked={performs(svc.id, s.id)}
                          onChange={(e) => void toggle(s, svc.id, svc.name, e.target.checked)}
                        />
                        <span>
                          {svc.name} <span className="pp-muted pp-small">({svc.duration_minutes} min)</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            </section>
          ))}
        </div>
      )}
    </>
  );
};
