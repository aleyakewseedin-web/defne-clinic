import React, { useCallback, useEffect, useRef, useState } from "react";
import { clinicApi } from "../../api/client";
import { patientText } from "../../i18n/patientText";
import { translations, type Language } from "../../i18n/translations";
import type { Booking, Service, StaffPublic, User } from "../../types/api";
import { AsyncStateView, type AsyncStatus } from "../AsyncStateView";
import { AppointmentsPage } from "./AppointmentsPage";
import { BookPage } from "./BookPage";
import { OverviewPage } from "./OverviewPage";
import { ProfilePage } from "./ProfilePage";
import { RemindersPage } from "./RemindersPage";
import { type BookingsData, PAGE_IDS, type PageId, pad, splitBookings } from "./format";
import "../../styles/patient.css";

interface PatientShellProps {
  user: User;
  services: Service[];
  staffMembers: StaffPublic[];
  /** Loading state of the services and staff lists (needed only by the booking page). */
  dataStatus: AsyncStatus;
  dataError: string | null;
  onRetryData: () => void;
  lang: Language;
  onLangChange: (lang: Language) => void;
  onSignOut: () => void;
  onProfileUpdated: (updated: User) => void;
}

/** The page named in the address bar (#/book), or null when the hash is not one of ours. */
function pageFromHash(): PageId | null {
  const name = window.location.hash.replace(/^#\/?/, "");
  return (PAGE_IDS as readonly string[]).includes(name) ? (name as PageId) : null;
}

/**
 * The signed-in customer's area: a navigation sidebar, a top bar with breadcrumb,
 * and one page at a time. Overview is the default page. The page is kept in the
 * address bar (#/appointments) so the browser's Back button and refresh work.
 */
export const PatientShell: React.FC<PatientShellProps> = ({
  user,
  services,
  staffMembers,
  dataStatus,
  dataError,
  onRetryData,
  lang,
  onLangChange,
  onSignOut,
  onProfileUpdated,
}) => {
  const t = patientText[lang];
  const [page, setPage] = useState<PageId>(() => pageFromHash() ?? "overview");
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingsStatus, setBookingsStatus] = useState<"loading" | "success" | "error">("loading");
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      // Pass our own id: the server only ever returns this customer's visits
      const data = await clinicApi.listBookings(user.id);
      setBookings(data);
      setBookingsError(null);
      setBookingsStatus("success");
    } catch (err) {
      setBookingsError(err instanceof Error ? err.message : t.errorDefault);
      setBookingsStatus("error");
    }
  }, [user.id, t.errorDefault]);

  useEffect(() => {
    setBookingsStatus("loading");
    void reload();
  }, [reload]);

  useEffect(() => {
    const onHashChange = () => {
      const next = pageFromHash();
      if (next) setPage(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((next: PageId) => {
    if (pageFromHash() === next) setPage(next);
    else window.location.hash = `#/${next}`;
  }, []);

  // After moving to another page, put keyboard and screen-reader focus on its heading
  useEffect(() => {
    document.title = `${t.nav[page]} – ${t.clinicName}`;
  }, [page, t]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById("pp-page-title")?.focus();
  }, [page]);

  const data: BookingsData = { bookings, status: bookingsStatus, error: bookingsError, reload };
  const upcomingCount = splitBookings(bookings).upcoming.length;

  return (
    <div className="pp-shell">
      <a
        href="#main-content"
        className="pp-skip"
        onClick={(e) => {
          // The address bar is used for page names, so move focus by hand instead of using the anchor
          e.preventDefault();
          mainRef.current?.focus();
        }}
      >
        {translations[lang].skipToContent}
      </a>

      <aside className="pp-sidebar">
        <div className="pp-brand">
          <span className="pp-brand-name">defne</span>
          <span className="pp-brand-sub">FAMILY CLINIC</span>
        </div>

        <nav aria-label={t.navLabel} className="pp-nav">
          <ul>
            {PAGE_IDS.map((id) => (
              <li key={id}>
                <a
                  href={`#/${id}`}
                  className={`pp-nav-link${page === id ? " is-active" : ""}`}
                  aria-current={page === id ? "page" : undefined}
                  onClick={(e) => {
                    // Clicking the page you are already on should still move focus to it
                    if (page === id) {
                      e.preventDefault();
                      document.getElementById("pp-page-title")?.focus();
                    }
                  }}
                >
                  <span>{t.nav[id]}</span>
                  {id === "reminders" && upcomingCount > 0 && (
                    <>
                      <span className="pp-nav-count" aria-hidden="true">
                        {pad(upcomingCount)}
                      </span>
                      <span className="pp-sr-only">, {t.newCount(upcomingCount)}</span>
                    </>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="pp-account">
          <p className="pp-account-label">{t.accountLabel.toUpperCase()}</p>
          <p className="pp-account-name">{user.name}</p>
          <button type="button" className="pp-account-signout" onClick={onSignOut}>
            {t.signOut}
          </button>
        </div>
      </aside>

      <div className="pp-body">
        <header className="pp-topbar">
          <nav aria-label="Breadcrumb">
            <ol className="pp-crumbs">
              <li>{t.breadcrumbRoot}</li>
              <li aria-current="page">{t.nav[page]}</li>
            </ol>
          </nav>
          <div className="pp-topbar-right">
            <span>
              {t.clinicName} <span aria-hidden="true">•</span> {t.timezoneName}
            </span>
            <label className="pp-lang">
              <span className="pp-sr-only">{t.language}</span>
              <select value={lang} onChange={(e) => onLangChange(e.target.value as Language)}>
                <option value="en">English (EN)</option>
                <option value="tr">Türkçe (TR)</option>
              </select>
            </label>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} ref={mainRef} className="pp-main">
          {page === "overview" && (
            <OverviewPage user={user} lang={lang} t={t} data={data} onNavigate={navigate} />
          )}

          {page === "book" &&
            (dataStatus === "success" ? (
              <BookPage
                user={user}
                services={services}
                staffMembers={staffMembers}
                lang={lang}
                t={t}
                onBookingsChanged={reload}
                onNavigate={navigate}
              />
            ) : (
              <>
                <h1 id="pp-page-title" tabIndex={-1} className="pp-sr-only">
                  {t.book.title}
                </h1>
                <AsyncStateView
                  status={dataStatus === "idle" ? "loading" : dataStatus}
                  loadingMessage={t.loading}
                  emptyMessage=""
                  errorMessage={dataError ?? t.errorDefault}
                  retryLabel={t.retry}
                  onRetry={onRetryData}
                >
                  {null}
                </AsyncStateView>
              </>
            ))}

          {page === "appointments" && <AppointmentsPage lang={lang} t={t} data={data} onNavigate={navigate} />}
          {page === "reminders" && <RemindersPage lang={lang} t={t} data={data} />}
          {page === "profile" && <ProfilePage user={user} t={t} onProfileUpdated={onProfileUpdated} />}
        </main>
      </div>
    </div>
  );
};
