import React, { useRef, useState } from "react";
import { clinicApi } from "../api/client";
import { LoginFormSchema } from "../schemas/clinicSchemas";
import { translations, type Language } from "../i18n/translations";
import type { User } from "../types/api";

interface LoginScreenProps {
  lang: Language;
  /** Message explaining why the user is looking at the login form (expired session, signed out). */
  notice: string | null;
  onSignedIn: (user: User) => void;
}

// Seeded demo accounts. Only offered in development builds, never in a production bundle.
const DEMO_ACCOUNTS = [
  { label: "Customer", email: "alice@example.com", password: "customer123" },
  { label: "Staff", email: "anna@defneclinic.com", password: "staff123" },
  { label: "Administrator", email: "admin@defneclinic.com", password: "admin123" },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ lang, notice, onSignedIn }) => {
  const t = translations[lang];
  const emailRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const parsed = LoginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      setErrors(fieldErrors);
      // Move focus to the first invalid field so keyboard and screen-reader users land on it
      if (fieldErrors.email) emailRef.current?.focus();
      else document.getElementById("login-password")?.focus();
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const user = await clinicApi.login(parsed.data.email, parsed.data.password);
      onSignedIn(user);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t.errorDefault);
      setPassword("");
      document.getElementById("login-password")?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card login-card" aria-labelledby="login-heading">
      <h2 id="login-heading">{t.signInTitle}</h2>
      <p className="muted">{t.signInIntro}</p>

      <div aria-live="polite" className="live-region">
        {notice && (
          <div className="state-box state-empty" role="status">
            <p>{notice}</p>
          </div>
        )}
        {submitError && (
          <div className="state-box state-error" role="alert">
            <p>{submitError}</p>
          </div>
        )}
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="form-stack">
        <div className="field-group">
          <label htmlFor="login-email">{t.emailLabel}</label>
          <input
            id="login-email"
            ref={emailRef}
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "login-email-err" : undefined}
          />
          {errors.email && (
            <p id="login-email-err" role="alert" className="field-error">
              {errors.email[0]}
            </p>
          )}
        </div>

        <div className="field-group">
          <label htmlFor="login-password">{t.passwordLabel}</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "login-password-err" : undefined}
          />
          {errors.password && (
            <p id="login-password-err" role="alert" className="field-error">
              {errors.password[0]}
            </p>
          )}
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting} aria-busy={submitting}>
          {submitting ? t.signingIn : t.signInBtn}
        </button>
      </form>

      {import.meta.env.DEV && (
        <details className="demo-accounts">
          <summary>{t.demoAccountsTitle}</summary>
          <ul>
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email}>
                <span>
                  <strong>{a.label}</strong> — {a.email}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setEmail(a.email);
                    setPassword(a.password);
                    setErrors({});
                    setSubmitError(null);
                  }}
                >
                  {t.useAccountBtn} {a.label}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
