import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import { ProfileUpdateSchema } from "../../schemas/clinicSchemas";
import type { User } from "../../types/api";

interface Props {
  user: User;
  t: PortalText;
  roleLabel: string;
  onProfileUpdated: (updated: User) => void;
}

type FieldErrors = Record<string, string[] | undefined>;

/** Name, phone and email for a staff member or administrator (no patient notes). */
export const AccountProfilePage: React.FC<Props> = ({ user, t, roleLabel, onProfileUpdated }) => {
  const p = t.profile;
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [email, setEmail] = useState(user.email);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const discard = () => {
    setName(user.name);
    setPhone(user.phone ?? "");
    setEmail(user.email);
    setErrors({});
    setNotice(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = ProfileUpdateSchema.safeParse({ name, phone, email });
    if (!parsed.success) {
      const fe = parsed.error.flatten().fieldErrors as FieldErrors;
      setErrors(fe);
      const first = (["name", "phone", "email"] as const).find((f) => fe[f]);
      if (first) document.getElementById(`ac-${first}`)?.focus();
      return;
    }
    setErrors({});
    try {
      const updated = await clinicApi.updateProfile(user.id, {
        name: parsed.data.name,
        phone: parsed.data.phone ?? "",
        email: parsed.data.email,
      });
      onProfileUpdated(updated);
      setNotice({ kind: "ok", text: p.saved });
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : p.saveFailed });
    }
  };

  const err = (key: string) =>
    errors[key] && (
      <p id={`ac-${key}-err`} role="alert" className="pp-error">
        {errors[key]![0]}
      </p>
    );
  const attrs = (key: string) => ({
    id: `ac-${key}`,
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? `ac-${key}-err` : undefined,
  });

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{p.eyebrow}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {p.title}
        </h1>
        <p className="pp-lead">{p.subtitle}</p>
      </header>

      <div className="pp-profile-grid">
        <section className="pp-card" aria-labelledby="ac-h">
          <h2 id="ac-h" className="pp-h2">
            {p.cardTitle}
          </h2>
          <form onSubmit={(e) => void submit(e)} noValidate className="pp-form">
            <div className="pp-field">
              <label htmlFor="ac-name" className="pp-label">
                {p.fullName}
              </label>
              <input {...attrs("name")} className="pp-input" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              {err("name")}
            </div>
            <div className="pp-grid-2">
              <div className="pp-field">
                <label htmlFor="ac-phone" className="pp-label">
                  {p.phone}
                </label>
                <input {...attrs("phone")} className="pp-input" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                {err("phone")}
              </div>
              <div className="pp-field">
                <label htmlFor="ac-email" className="pp-label">
                  {p.email}
                </label>
                <input {...attrs("email")} className="pp-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                {err("email")}
              </div>
            </div>
            <div className="pp-actions">
              <button type="submit" className="pp-btn pp-btn-primary">
                {p.save}
              </button>
              <button type="button" className="pp-btn pp-btn-secondary" onClick={discard}>
                {p.discard}
              </button>
            </div>
            <div role="status" aria-live="polite">
              {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
            </div>
          </form>
        </section>

        <aside className="pp-card pp-card-dark" aria-labelledby="ac-side-h">
          <h2 id="ac-side-h" className="pp-side-title">
            {p.sideTitle}
          </h2>
          <p className="pp-side-body">{p.sideBody}</p>
          <hr className="pp-rule pp-rule-dark" />
          <p className="pp-card-eyebrow">{p.role}</p>
          <p className="pp-side-strong">{roleLabel}</p>
        </aside>
      </div>
    </>
  );
};
