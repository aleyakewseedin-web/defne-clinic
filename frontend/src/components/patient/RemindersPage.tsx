import React from "react";
import type { PatientText } from "../../i18n/patientText";
import type { Language } from "../../i18n/translations";
import { AsyncStateView } from "../AsyncStateView";
import { type BookingsData, longDate, parseLocal, splitBookings, timeOf } from "./format";

interface RemindersPageProps {
  lang: Language;
  t: PatientText;
  data: BookingsData;
}

/** Reminders are stored with each upcoming booking, so this page lists them straight from the visits. */
export const RemindersPage: React.FC<RemindersPageProps> = ({ lang, t, data }) => {
  const { upcoming } = splitBookings(data.bookings);

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.book.eyebrow}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {t.reminders.title}
        </h1>
        <p className="pp-lead">{t.reminders.subtitle}</p>
      </header>

      <AsyncStateView
        status={data.status}
        loadingMessage={t.loading}
        emptyMessage=""
        errorMessage={data.error ?? t.errorDefault}
        retryLabel={t.retry}
        onRetry={() => void data.reload()}
      >
        <section className="pp-card" aria-labelledby="pp-rem-list-h">
          <div className="pp-card-head">
            <h2 id="pp-rem-list-h" className="pp-h2">
              {t.reminders.heading}
            </h2>
            <span className="pp-muted pp-small">{t.timesIn}</span>
          </div>
          {upcoming.length === 0 ? (
            <p className="pp-muted">{t.reminders.empty}</p>
          ) : (
            <ul className="pp-reminder-list">
              {upcoming.map((b) => {
                const start = parseLocal(b.start_time);
                const fallback = t.overview.reminderSentence(
                  b.service_name ?? "",
                  t.overview.whenOn(longDate(start, lang)),
                  timeOf(b.start_time)
                );
                return (
                  <li key={b.id} className="pp-reminder-item">
                    <p className="pp-reminder-when">
                      {longDate(start, lang)} · {timeOf(b.start_time)}
                    </p>
                    <p className="pp-reminder-service">{b.service_name}</p>
                    <p className="pp-muted">{b.reminder_message ?? fallback}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </AsyncStateView>
    </>
  );
};
