import React, { useEffect, useRef } from "react";
import { translations, type Language } from "../../i18n/translations";
import { pad } from "../patient/format";
import "../../styles/patient.css";
import "../../styles/portal.css";

export interface NavItem {
  id: string;
  label: string;
  /** A small count shown beside the label (for example waiting walk-ins). */
  badge?: number;
}

interface PortalShellProps {
  navLabel: string;
  items: NavItem[];
  page: string;
  onNavigate: (id: string) => void;
  accountLabel: string;
  userName: string;
  signOutLabel: string;
  onSignOut: () => void;
  breadcrumbRoot: string;
  pageLabel: string;
  clinicName: string;
  timezoneName: string;
  languageLabel: string;
  lang: Language;
  onLangChange: (lang: Language) => void;
  children: React.ReactNode;
}

/**
 * The sidebar layout shared by the staff and administrator areas. It looks the
 * same as the customer area (same classes), but it only knows about a list of
 * navigation items, so each role supplies its own pages.
 */
export const PortalShell: React.FC<PortalShellProps> = ({
  navLabel,
  items,
  page,
  onNavigate,
  accountLabel,
  userName,
  signOutLabel,
  onSignOut,
  breadcrumbRoot,
  pageLabel,
  clinicName,
  timezoneName,
  languageLabel,
  lang,
  onLangChange,
  children,
}) => {
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    document.title = `${pageLabel} – ${clinicName}`;
  }, [pageLabel, clinicName]);

  // After moving to another page, put keyboard and screen-reader focus on its heading
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById("pp-page-title")?.focus();
  }, [page]);

  return (
    <div className="pp-shell">
      <a
        href="#main-content"
        className="pp-skip"
        onClick={(e) => {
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

        <nav aria-label={navLabel} className="pp-nav">
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <a
                  href={`#/${item.id}`}
                  className={`pp-nav-link${page === item.id ? " is-active" : ""}`}
                  aria-current={page === item.id ? "page" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    if (page === item.id) document.getElementById("pp-page-title")?.focus();
                    else onNavigate(item.id);
                  }}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <>
                      <span className="pp-nav-count" aria-hidden="true">
                        {pad(item.badge)}
                      </span>
                      <span className="pp-sr-only">, {item.badge}</span>
                    </>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="pp-account">
          <p className="pp-account-label">{accountLabel.toUpperCase()}</p>
          <p className="pp-account-name">{userName}</p>
          <button type="button" className="pp-account-signout" onClick={onSignOut}>
            {signOutLabel}
          </button>
        </div>
      </aside>

      <div className="pp-body">
        <header className="pp-topbar">
          <nav aria-label="Breadcrumb">
            <ol className="pp-crumbs">
              <li>{breadcrumbRoot}</li>
              <li aria-current="page">{pageLabel}</li>
            </ol>
          </nav>
          <div className="pp-topbar-right">
            <span>
              {clinicName} <span aria-hidden="true">•</span> {timezoneName}
            </span>
            <label className="pp-lang">
              <span className="pp-sr-only">{languageLabel}</span>
              <select value={lang} onChange={(e) => onLangChange(e.target.value as Language)}>
                <option value="en">English (EN)</option>
                <option value="tr">Türkçe (TR)</option>
              </select>
            </label>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} ref={mainRef} className="pp-main">
          {children}
        </main>
      </div>
    </div>
  );
};
