import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PatientText } from "../../i18n/patientText";
import { ProfileUpdateSchema } from "../../schemas/clinicSchemas";
import type { User } from "../../types/api";

interface ProfilePageProps {
  user: User;
  t: PatientText;
  onProfileUpdated: (updated: User) => void;
}

type FieldErrors = Record<string, string[] | undefined>;

export const ProfilePage: React.FC<ProfilePageProps> = ({ user, t, onProfileUpdated }) => {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [email, setEmail] = useState(user.email);
  const [notes, setNotes] = useState(user.notes ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const discard = () => {
    setName(user.name);
    setPhone(user.phone ?? "");
    setEmail(user.email);
    setNotes(user.notes ?? "");
    setErrors({});
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = ProfileUpdateSchema.safeParse({ name, phone, email, notes });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors as FieldErrors;
      setErrors(fieldErrors);
      // Send keyboard and screen-reader focus to the first field with a problem
      const first = (["name", "phone", "email", "notes"] as const).find((f) => fieldErrors[f]);
      if (first) document.getElementById(`pp-prof-${first}`)?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      // Empty strings are sent on purpose so a phone number or note can be cleared
      const updated = await clinicApi.updateProfile(user.id, {
        name: parsed.data.name,
        phone: parsed.data.phone ?? "",
        email: parsed.data.email,
        notes: parsed.data.notes ?? "",
      });
      onProfileUpdated(updated);
      setNotice({ kind: "ok", text: t.profile.saved });
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : t.profile.saveFailed });
    } finally {
      setSaving(false);
    }
  };

  const field = (key: "name" | "phone" | "email" | "notes") => ({
    id: `pp-prof-${key}`,
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? `pp-prof-${key}-err` : key === "notes" ? "pp-prof-notes-help" : undefined,
  });
  const err = (key: string) =>
    errors[key] && (
      <p id={`pp-prof-${key}-err`} role="alert" className="pp-error">
        {errors[key]![0]}
      </p>
    );

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.book.eyebrow}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {t.profile.title}
        </h1>
        <p className="pp-lead">{t.profile.subtitle}</p>
      </header>

      <div className="pp-profile-grid">
        <section className="pp-card" aria-labelledby="pp-prof-h">
          <h2 id="pp-prof-h" className="pp-h2">
            {t.profile.cardTitle}
          </h2>
          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="pp-form">
            <div className="pp-field">
              <label htmlFor="pp-prof-name" className="pp-label">
                {t.profile.fullName}
              </label>
              <input
                {...field("name")}
                className="pp-input"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {err("name")}
            </div>

            <div className="pp-grid-2">
              <div className="pp-field">
                <label htmlFor="pp-prof-phone" className="pp-label">
                  {t.profile.phone}
                </label>
                <input
                  {...field("phone")}
                  className="pp-input"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                {err("phone")}
              </div>
              <div className="pp-field">
                <label htmlFor="pp-prof-email" className="pp-label">
                  {t.profile.email}
                </label>
                <input
                  {...field("email")}
                  className="pp-input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {err("email")}
              </div>
            </div>

            <hr className="pp-rule" />

            <div className="pp-field">
              <label htmlFor="pp-prof-notes" className="pp-label">
                {t.profile.notes}
              </label>
              <textarea
                {...field("notes")}
                className="pp-input"
                rows={4}
                maxLength={500}
                placeholder={t.profile.notesPlaceholder}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              {err("notes")}
              <p id="pp-prof-notes-help" className="pp-muted pp-small">
                {t.profile.notesHelp}
              </p>
            </div>

            <div className="pp-actions">
              <button type="submit" className="pp-btn pp-btn-primary" aria-disabled={saving}>
                {t.profile.save}
              </button>
              <button type="button" className="pp-btn pp-btn-secondary" onClick={discard}>
                {t.profile.discard}
              </button>
            </div>

            <div role="status" aria-live="polite">
              {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
            </div>
          </form>
        </section>

        <aside className="pp-card pp-card-dark" aria-labelledby="pp-side-h">
          <h2 id="pp-side-h" className="pp-side-title">
            {t.profile.sideTitle}
          </h2>
          <p className="pp-side-body">{t.profile.sideBody}</p>
          <hr className="pp-rule pp-rule-dark" />
          <p className="pp-card-eyebrow">{t.profile.onlyNeeded}</p>
          <p className="pp-side-strong">{t.profile.sideBody2}</p>
          <p className="pp-side-body">{t.profile.sideBody3}</p>
        </aside>
      </div>

      <p className="pp-footnote">{t.profile.footer}</p>
    </>
  );
};
