import React, { useCallback, useEffect, useState } from "react";
import { clinicApi, session } from "./api/client";
import { AdminPortal } from "./components/AdminPortal";
import { AsyncStateView, type AsyncStatus } from "./components/AsyncStateView";
import { LoginScreen } from "./components/LoginScreen";
import { PatientShell } from "./components/patient/PatientShell";
import { StaffPortal } from "./components/StaffPortal";
import { translations, type Language } from "./i18n/translations";
import type { Role, Service, StaffPublic, User } from "./types/api";

type SessionState = "checking" | "signedOut" | "signedIn";
type SessionNotice = "expired" | "signedOut" | null;

export const App: React.FC = () => {
  const [lang, setLang] = useState<Language>("en");
  const t = translations[lang];

  // Who is signed in. Identity comes from the server-issued token, never from the browser.
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState<SessionNotice>(null);

  // Clinic data every role needs once signed in
  const [dataStatus, setDataStatus] = useState<AsyncStatus>("idle");
  const [dataError, setDataError] = useState<string | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffPublic[]>([]);

  // Accessibility: update <html lang="..."> whenever the user switches interface language
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Restore an existing session on first load, and react to the server ending it later
  useEffect(() => {
    let cancelled = false;
    session.onUnauthorized(() => {
      setUser(null);
      setNotice("expired");
      setSessionState("signedOut");
    });
    void clinicApi.restoreSession().then((restored) => {
      if (cancelled) return;
      if (restored) {
        setUser(restored);
        setSessionState("signedIn");
      } else {
        setSessionState("signedOut");
      }
    });
    return () => {
      cancelled = true;
      session.onUnauthorized(null);
    };
  }, []);

  const loadClinicData = useCallback(async () => {
    setDataStatus("loading");
    setDataError(null);
    try {
      const [svcList, staffList] = await Promise.all([
        clinicApi.listServices(true),
        clinicApi.listStaff(),
      ]);
      setServices(svcList);
      setStaffMembers(staffList);
      setDataStatus("success");
    } catch (err) {
      setDataError(err instanceof Error ? err.message : translations[lang].errorDefault);
      setDataStatus("error");
    }
  }, [lang]);

  useEffect(() => {
    if (sessionState === "signedIn" && user) {
      void loadClinicData();
      // Move keyboard and screen-reader focus to the portal after signing in
      document.getElementById("main-content")?.focus();
    }
    // Reload only when the signed-in person changes, not on every profile edit or language switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionState, user?.id]);

  const handleSignedIn = (signedIn: User) => {
    setNotice(null);
    setUser(signedIn);
    setSessionState("signedIn");
  };

  const handleSignOut = () => {
    clinicApi.logout();
    setUser(null);
    setServices([]);
    setStaffMembers([]);
    setDataStatus("idle");
    setNotice("signedOut");
    setSessionState("signedOut");
  };

  const refreshServices = async () => {
    const svcList = await clinicApi.listServices(true);
    setServices(svcList);
  };

  const roleLabel = (role: Role) =>
    role === "Customer" ? t.roleCustomer : role === "Staff" ? t.roleStaff : t.roleAdmin;

  const noticeText =
    notice === "expired" ? t.sessionExpired : notice === "signedOut" ? t.signedOutNotice : null;

  // Customers get their own layout (sidebar + pages) instead of the staff-style header
  if (sessionState === "signedIn" && user?.role === "Customer") {
    return (
      <PatientShell
        user={user}
        services={services}
        staffMembers={staffMembers}
        dataStatus={dataStatus}
        dataError={dataError}
        onRetryData={() => void loadClinicData()}
        lang={lang}
        onLangChange={setLang}
        onSignOut={handleSignOut}
        onProfileUpdated={setUser}
      />
    );
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {t.skipToContent}
      </a>

      <header className="top-bar">
        <div className="top-bar-inner">
          <div>
            <h1>{t.clinicTitle}</h1>
            <p className="subtitle">{t.clinicSubtitle}</p>
          </div>

          <div className="toolbar">
            <div className="field-inline">
              <label htmlFor="lang-select">{t.languageLabel}</label>
              <select
                id="lang-select"
                value={lang}
                onChange={(e) => setLang(e.target.value as Language)}
              >
                <option value="en">English (EN)</option>
                <option value="tr">Türkçe (TR)</option>
              </select>
            </div>

            {sessionState === "signedIn" && user && (
              <div className="session-info">
                <span>
                  {t.signedInAs} <strong>{user.display_name || user.name}</strong> ({roleLabel(user.role)})
                </span>
                <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
                  {t.signOutBtn}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="main-container">
        {sessionState === "checking" && (
          <div className="state-box state-loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <p>{t.checkingSession}</p>
          </div>
        )}

        {sessionState === "signedOut" && (
          <LoginScreen lang={lang} notice={noticeText} onSignedIn={handleSignedIn} />
        )}

        {sessionState === "signedIn" && user && (
          <AsyncStateView
            status={dataStatus}
            loadingMessage={t.loadingDefault}
            emptyMessage=""
            errorMessage={dataError}
            retryLabel={t.retryButton}
            onRetry={() => void loadClinicData()}
          >
            {user.role === "Staff" && <StaffPortal staffUser={user} lang={lang} />}

            {user.role === "Administrator" && (
              <AdminPortal
                staffMembers={staffMembers}
                lang={lang}
                onServicesChanged={refreshServices}
              />
            )}
          </AsyncStateView>
        )}
      </main>
    </div>
  );
};

export default App;
