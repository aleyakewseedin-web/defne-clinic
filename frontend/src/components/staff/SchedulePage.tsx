import React, { useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import type { Language } from "../../i18n/translations";
import { LeaveBlockCreateSchema } from "../../schemas/clinicSchemas";
import type { User } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import { longDate, parseDateKey, timeOf, timeRange, toDateKey } from "../patient/format";
import { activeBookings } from "./dayHelpers";
import { useDayView } from "./useDayView";

interface Props {
  user: User;
  lang: Language;
  t: PortalText;
  /** Called after something changed so the shell can refresh today's numbers. */
  onChanged: () => void;
}

type FieldErrors = Record<string, string[] | undefined>;

export const SchedulePage: React.FC<Props> = ({ user, lang, t, onChanged }) => {
  const s = t.staff.schedule;
  const [date, setDate] = useState(toDateKey(new Date()));
  const day = useDayView(user.id, date, t.errorDefault);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("13:00");
  const [reason, setReason] = useState(s.reasonDefault);
  const [errors, setErrors] = useState<FieldErrors>({});

  const refresh = async () => {
    await day.reload();
    onChanged();
  };

  const act = async (fn: () => Promise<string>) => {
    try {
      setNotice({ kind: "ok", text: await fn() });
      await refresh();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : s.failed });
    }
  };

  const complete = (id: number) =>
    act(async () => {
      const res = await clinicApi.completeBooking(id);
      return res.next_patient_notified && res.break_notice ? res.break_notice : s.completed(id);
    });

  const noShow = (id: number) =>
    act(async () => {
      await clinicApi.markNoShow(id);
      return s.noShowDone(id);
    });

  const blockTime = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = LeaveBlockCreateSchema.safeParse({ visitDate: date, startTime: start, endTime: end, reason });
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setErrors({});
    await act(async () => {
      await clinicApi.createLeaveBlock({
        staff_id: user.id,
        start_time: `${parsed.data.visitDate}T${parsed.data.startTime}:00`,
        end_time: `${parsed.data.visitDate}T${parsed.data.endTime}:00`,
        reason: parsed.data.reason || undefined,
      });
      return s.blocked(parsed.data.visitDate, parsed.data.startTime, parsed.data.endTime);
    });
  };

  const view = day.view;
  const bookings = view ? activeBookings(view).sort((a, b) => a.start_time.localeCompare(b.start_time)) : [];

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.staff.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {s.title}
        </h1>
        <p className="pp-lead">{s.subtitle}</p>
      </header>

      <div className="pp-day-nav">
        <label htmlFor="st-date" className="pp-label">
          {s.dateLabel}
        </label>
        <input id="st-date" type="date" className="pp-input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button type="button" className="pp-btn pp-btn-secondary" onClick={() => setDate(toDateKey(new Date()))}>
          {s.today}
        </button>
        <p className="pp-day-label">{longDate(parseDateKey(date), lang)}</p>
      </div>

      <div role="status" aria-live="polite">
        {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
      </div>

      <div className="pp-two-col">
        <section className="pp-card" aria-labelledby="st-day-h">
          <div className="pp-card-head">
            <h2 id="st-day-h" className="pp-h2">
              {s.title}
            </h2>
            {view && !view.is_clinic_closed && view.clinic_open && view.clinic_close && (
              <span className="pp-muted pp-small">{s.hours(view.clinic_open.slice(0, 5), view.clinic_close.slice(0, 5))}</span>
            )}
          </div>

          <AsyncStateView
            status={day.status}
            loadingMessage={t.loading}
            emptyMessage=""
            errorMessage={day.error ?? t.errorDefault}
            retryLabel={t.retry}
            onRetry={() => void day.reload()}
          >
            {view?.is_clinic_closed ? (
              <p className="pp-muted">{s.closed}</p>
            ) : bookings.length === 0 ? (
              <p className="pp-muted">{s.empty}</p>
            ) : (
              <ul className="pp-timeline">
                {bookings.map((b) => (
                  <li key={b.booking_id} className="pp-timeline-row">
                    <span className="pp-time-col">
                      {timeOf(b.start_time)}
                      <small>{timeRange(b)}</small>
                    </span>
                    <div className="pp-row-main">
                      <p className="pp-row-title">
                        {b.customer_name}{" "}
                        <span className={`pp-badge pp-badge-${b.status.toLowerCase()}`}>{t.bookingStatus[b.status]}</span>
                      </p>
                      <p className="pp-row-meta">
                        {b.service_name} · {b.duration_minutes} min
                        {b.customer_phone ? ` · ${b.customer_phone}` : ""}
                      </p>
                      {b.customer_notes && (
                        <p className="pp-row-meta">
                          {s.logisticalNote}: {b.customer_notes}
                        </p>
                      )}
                      {b.doctor_break_notice && <p className="pp-note-warn">{b.doctor_break_notice}</p>}
                    </div>
                    <span className="pp-row-actions">
                      {b.status === "Confirmed" && (
                        <>
                          <button type="button" className="pp-btn pp-btn-primary" onClick={() => void complete(b.booking_id)}>
                            {s.complete(b.customer_name)}
                          </button>
                          <button type="button" className="pp-btn pp-btn-secondary" onClick={() => void noShow(b.booking_id)}>
                            {s.noShow(b.customer_name)}
                          </button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AsyncStateView>
        </section>

        <div className="pp-stack">
          <section className="pp-card" aria-labelledby="st-breaks-h">
            <h2 id="st-breaks-h" className="pp-h2">
              {s.breaksTitle}
            </h2>
            {!view || view.leave_blocks.length === 0 ? (
              <p className="pp-muted">{s.breaksEmpty}</p>
            ) : (
              <ul className="pp-timeline">
                {view.leave_blocks.map((l) => (
                  <li key={l.id} className="pp-timeline-row pp-break-row">
                    <span className="pp-time-col">{timeOf(l.start_time)}</span>
                    <div className="pp-row-main">
                      <p className="pp-row-title">{s.breakLabel}</p>
                      <p className="pp-row-meta">
                        {timeRange(l)}
                        {l.reason ? ` · ${l.reason}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="pp-card" aria-labelledby="st-block-h">
            <h2 id="st-block-h" className="pp-h2">
              {s.breakHeading}
            </h2>
            <p className="pp-muted">{s.breakIntro}</p>
            <form onSubmit={(e) => void blockTime(e)} noValidate className="pp-form">
              <div className="pp-grid-2">
                <div className="pp-field">
                  <label htmlFor="st-l-start" className="pp-label">
                    {s.start}
                  </label>
                  <input id="st-l-start" type="time" className="pp-input" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={errors.startTime ? true : undefined} />
                  {errors.startTime && (
                    <p role="alert" className="pp-error">
                      {errors.startTime[0]}
                    </p>
                  )}
                </div>
                <div className="pp-field">
                  <label htmlFor="st-l-end" className="pp-label">
                    {s.end}
                  </label>
                  <input id="st-l-end" type="time" className="pp-input" value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={errors.endTime ? true : undefined} />
                  {errors.endTime && (
                    <p role="alert" className="pp-error">
                      {errors.endTime[0]}
                    </p>
                  )}
                </div>
              </div>
              <div className="pp-field">
                <label htmlFor="st-l-reason" className="pp-label">
                  {s.reason}
                </label>
                <input id="st-l-reason" type="text" className="pp-input" value={reason} onChange={(e) => setReason(e.target.value)} />
                {errors.reason && (
                  <p role="alert" className="pp-error">
                    {errors.reason[0]}
                  </p>
                )}
              </div>
              <div className="pp-actions">
                <button type="submit" className="pp-btn pp-btn-primary">
                  {s.blockBtn(date)}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </>
  );
};
