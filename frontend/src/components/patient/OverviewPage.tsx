import React from "react";
import type { PatientText } from "../../i18n/patientText";
import type { Language } from "../../i18n/translations";
import type { User } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import {
  type BookingsData,
  type PageId,
  dayMonth,
  longDate,
  monthShort,
  parseLocal,
  relationToToday,
  splitBookings,
  timeOf,
  timeRange,
  weekdayShort,
} from "./format";

interface OverviewPageProps {
  user: User;
  lang: Language;
  t: PatientText;
  data: BookingsData;
  onNavigate: (page: PageId) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({ user, lang, t, data, onNavigate }) => {
  const { upcoming } = splitBookings(data.bookings);
  const next = upcoming[0];
  const comingUp = upcoming.slice(0, 3);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t.greeting.morning : hour < 18 ? t.greeting.afternoon : t.greeting.evening;
  const firstName = user.name.split(" ")[0];

  let reminderTag = "";
  let reminderText = "";
  if (next) {
    const start = parseLocal(next.start_time);
    const rel = relationToToday(start);
    reminderTag = rel === "today" ? t.overview.today : rel === "tomorrow" ? t.overview.tomorrow : dayMonth(start, lang);
    const when =
      rel === "today"
        ? t.overview.whenToday
        : rel === "tomorrow"
          ? t.overview.whenTomorrow
          : t.overview.whenOn(dayMonth(start, lang));
    reminderText = t.overview.reminderSentence(next.service_name ?? "", when, timeOf(next.start_time));
  }

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">
          {greeting}, {firstName}
        </p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {t.overview.title}
        </h1>
        <p className="pp-lead">{t.overview.subtitle}</p>
      </header>

      <AsyncStateView
        status={data.status}
        loadingMessage={t.loading}
        emptyMessage=""
        errorMessage={data.error ?? t.errorDefault}
        retryLabel={t.retry}
        onRetry={() => void data.reload()}
      >
        <div className="pp-overview-grid">
          <section className="pp-card pp-card-dark pp-next" aria-labelledby="pp-next-h">
            <div className="pp-card-head">
              <h2 id="pp-next-h" className="pp-card-eyebrow">
                {t.overview.nextVisit}
              </h2>
              {next && <span className="pp-badge pp-badge-dark">{t.status[next.status]}</span>}
            </div>
            {next ? (
              <>
                <p className="pp-next-title">{next.service_name}</p>
                <p className="pp-next-date">{longDate(parseLocal(next.start_time), lang)}</p>
                <p className="pp-next-meta">
                  {timeRange(next)} · {next.staff_name}
                </p>
              </>
            ) : (
              <p className="pp-next-title">{t.overview.noNext}</p>
            )}
            <div className="pp-next-foot">
              <span className="pp-small">{t.timesIn}</span>
              {next ? (
                <button type="button" className="pp-btn pp-btn-light" onClick={() => onNavigate("appointments")}>
                  {t.overview.viewAppointment}
                  <span aria-hidden="true"> →</span>
                </button>
              ) : (
                <button type="button" className="pp-btn pp-btn-light" onClick={() => onNavigate("book")}>
                  {t.overview.bookBtn}
                  <span aria-hidden="true"> →</span>
                </button>
              )}
            </div>
          </section>

          <section className="pp-card" aria-labelledby="pp-fit-h">
            <p className="pp-card-eyebrow">{t.overview.timeEyebrow}</p>
            <h2 id="pp-fit-h" className="pp-h2 pp-fit-title">
              {t.overview.timeTitle}
            </h2>
            <p className="pp-muted">{t.overview.timeBody}</p>
            <button type="button" className="pp-btn pp-btn-primary" onClick={() => onNavigate("book")}>
              {t.overview.bookBtn}
              <span aria-hidden="true"> →</span>
            </button>
          </section>

          <section className="pp-card" aria-labelledby="pp-coming-h">
            <div className="pp-card-head">
              <h2 id="pp-coming-h" className="pp-h2">
                {t.overview.comingUp}
              </h2>
              <button type="button" className="pp-link-btn" onClick={() => onNavigate("appointments")}>
                {t.overview.viewAll}
                <span aria-hidden="true"> →</span>
              </button>
            </div>
            {comingUp.length === 0 ? (
              <p className="pp-muted">{t.overview.comingUpEmpty}</p>
            ) : (
              <ul className="pp-coming-list">
                {comingUp.map((b) => {
                  const start = parseLocal(b.start_time);
                  return (
                    <li key={b.id} className="pp-coming-item">
                      <span className="pp-date-tile" aria-hidden="true">
                        <span className="pp-date-day">{start.getDate()}</span>
                        <span className="pp-date-mon">{monthShort(start, lang)}</span>
                      </span>
                      <span>
                        <span className="pp-coming-title">{b.service_name}</span>
                        <span className="pp-coming-meta">
                          {weekdayShort(start, lang)} · {timeRange(b)} · {b.staff_name}
                        </span>
                        <span className="pp-sr-only">{longDate(start, lang)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="pp-card" aria-labelledby="pp-rem-h">
            <h2 id="pp-rem-h" className="pp-h2">
              {t.overview.reminderTitle}
            </h2>
            {next ? (
              <>
                <span className="pp-tag">{reminderTag}</span>
                <p className="pp-reminder-text">{reminderText}</p>
              </>
            ) : (
              <p className="pp-muted">{t.overview.reminderNone}</p>
            )}
            <p className="pp-muted pp-small">{t.overview.remindersStay}</p>
            <button type="button" className="pp-link-btn" onClick={() => onNavigate("reminders")}>
              {t.overview.viewReminders}
              <span aria-hidden="true"> →</span>
            </button>
          </section>
        </div>
      </AsyncStateView>

      <p className="pp-footnote">{t.overview.privacy}</p>
    </>
  );
};
