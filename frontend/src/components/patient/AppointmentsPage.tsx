import React, { useEffect, useRef, useState } from "react";
import { clinicApi } from "../../api/client";
import type { PatientText } from "../../i18n/patientText";
import type { Language } from "../../i18n/translations";
import type { Booking } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import { SlotPicker, type SlotChoice } from "./SlotPicker";
import { type BookingsData, type PageId, bookingRef, longDate, parseLocal, splitBookings, timeRange } from "./format";

type TabId = "upcoming" | "past" | "cancelled";
const TABS: TabId[] = ["upcoming", "past", "cancelled"];

interface AppointmentsPageProps {
  lang: Language;
  t: PatientText;
  data: BookingsData;
  onNavigate: (page: PageId) => void;
}

export const AppointmentsPage: React.FC<AppointmentsPageProps> = ({ lang, t, data, onNavigate }) => {
  const [tab, setTab] = useState<TabId>("upcoming");
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [newSlot, setNewSlot] = useState<SlotChoice | null>(null);
  const [rescheduleToken, setRescheduleToken] = useState(0);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ upcoming: null, past: null, cancelled: null });

  const groups = splitBookings(data.bookings);
  const list = groups[tab];

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const selectTab = (next: TabId, focus = false) => {
    setTab(next);
    setRescheduleId(null);
    setCancelId(null);
    if (focus) tabRefs.current[next]?.focus();
  };

  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    let target = -1;
    if (e.key === "ArrowRight") target = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") target = (index + TABS.length - 1) % TABS.length;
    else if (e.key === "Home") target = 0;
    else if (e.key === "End") target = TABS.length - 1;
    if (target >= 0) {
      e.preventDefault();
      selectTab(TABS[target], true);
    }
  };

  const doCancel = async (b: Booking) => {
    setBusy(true);
    try {
      await clinicApi.cancelBooking(b.id);
      setCancelId(null);
      await data.reload();
      setNotice({ kind: "ok", text: t.appointments.cancelledMsg });
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : t.appointments.actionFailed });
    } finally {
      setBusy(false);
    }
  };

  const doReschedule = async (b: Booking) => {
    if (!newSlot || busy) return;
    setBusy(true);
    try {
      await clinicApi.rescheduleBooking(b.id, newSlot.start_time);
      setRescheduleId(null);
      setNewSlot(null);
      await data.reload();
      setNotice({ kind: "ok", text: t.appointments.rescheduled });
    } catch (err) {
      // Usually "slot already booked": show why and re-check the times
      setNotice({ kind: "err", text: err instanceof Error ? err.message : t.appointments.actionFailed });
      setNewSlot(null);
      setRescheduleToken((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const label = (b: Booking) => `${b.service_name}, ${longDate(parseLocal(b.start_time), lang)}`;

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.appointments.eyebrow}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {t.appointments.title}
        </h1>
        <p className="pp-lead">{t.appointments.subtitle}</p>
      </header>

      <div className="pp-toolbar">
        <div role="tablist" aria-label={t.appointments.tabsLabel} className="pp-tabs">
          {TABS.map((id, i) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              type="button"
              role="tab"
              id={`pp-tab-${id}`}
              aria-selected={tab === id}
              aria-controls="pp-tabpanel"
              tabIndex={tab === id ? 0 : -1}
              className={`pp-tab${tab === id ? " is-active" : ""}`}
              onClick={() => selectTab(id)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {t.appointments.tabs[id]} <span className="pp-tab-count">{groups[id].length}</span>
            </button>
          ))}
        </div>
        <button type="button" className="pp-btn pp-btn-primary" onClick={() => onNavigate("book")}>
          <span aria-hidden="true">+ </span>
          {t.appointments.plusBook}
        </button>
      </div>

      <div ref={noticeRef} tabIndex={-1} role={notice?.kind === "err" ? "alert" : "status"} className="pp-notice-slot">
        {notice && <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>{notice.text}</p>}
      </div>

      <AsyncStateView
        status={data.status}
        loadingMessage={t.loading}
        emptyMessage=""
        errorMessage={data.error ?? t.errorDefault}
        retryLabel={t.retry}
        onRetry={() => void data.reload()}
      >
        <section
          className="pp-card"
          role="tabpanel"
          id="pp-tabpanel"
          aria-labelledby={`pp-tab-${tab}`}
          tabIndex={-1}
        >
          <div className="pp-card-head">
            <h2 className="pp-h2">{t.appointments.listTitle[tab]}</h2>
            <span className="pp-muted pp-small">
              {t.appointments.visits(list.length)} · {t.istanbulTime}
            </span>
          </div>

          {list.length === 0 ? (
            <div className="pp-empty">
              <p className="pp-muted">{t.appointments.empty[tab]}</p>
              {tab === "upcoming" && (
                <button type="button" className="pp-btn pp-btn-secondary" onClick={() => onNavigate("book")}>
                  {t.appointments.plusBook}
                </button>
              )}
            </div>
          ) : (
            <ul className="pp-appt-list">
              {list.map((b) => (
                <li key={b.id} className="pp-appt">
                  <div className="pp-appt-row">
                    <div className="pp-appt-main">
                      <div className="pp-appt-title">
                        <h3 className="pp-h3">{b.service_name}</h3>
                        <span className={`pp-badge pp-badge-${b.status.toLowerCase()}`}>{t.status[b.status]}</span>
                      </div>
                      <p className="pp-appt-date">{longDate(parseLocal(b.start_time), lang)}</p>
                      <p className="pp-appt-meta">
                        {timeRange(b)} · {t.appointments.minutes(b.service_duration_minutes ?? 0)} · {b.staff_name}
                      </p>
                      <p className="pp-appt-ref">
                        {t.appointments.booking} {bookingRef(b)}
                      </p>
                      {tab === "upcoming" && b.doctor_break_needed && b.doctor_break_notice && (
                        <p className="pp-note-warn" role="note">
                          {b.doctor_break_notice}
                        </p>
                      )}
                    </div>

                    {tab === "upcoming" && (
                      <div className="pp-appt-actions">
                        <button
                          type="button"
                          className="pp-btn pp-btn-secondary"
                          aria-expanded={rescheduleId === b.id}
                          aria-controls={`pp-resched-${b.id}`}
                          aria-label={`${t.appointments.reschedule}: ${label(b)}`}
                          onClick={() => {
                            setCancelId(null);
                            setNewSlot(null);
                            setRescheduleId(rescheduleId === b.id ? null : b.id);
                          }}
                        >
                          {t.appointments.reschedule}
                        </button>
                        <button
                          type="button"
                          className="pp-link-btn pp-danger"
                          aria-label={`${t.appointments.cancelAppt}: ${label(b)}`}
                          onClick={() => {
                            setRescheduleId(null);
                            setCancelId(cancelId === b.id ? null : b.id);
                          }}
                        >
                          {t.appointments.cancelAppt}
                        </button>
                      </div>
                    )}
                  </div>

                  {cancelId === b.id && (
                    <div className="pp-confirm-row" role="group" aria-label={t.appointments.cancelQ}>
                      <p>{t.appointments.cancelQ}</p>
                      <button
                        type="button"
                        className="pp-btn pp-btn-danger"
                        aria-disabled={busy}
                        onClick={() => {
                          if (!busy) void doCancel(b);
                        }}
                      >
                        {t.appointments.cancelYes}
                      </button>
                      <button type="button" className="pp-btn pp-btn-secondary" onClick={() => setCancelId(null)}>
                        {t.appointments.cancelKeep}
                      </button>
                    </div>
                  )}

                  {rescheduleId === b.id && (
                    <div className="pp-resched" id={`pp-resched-${b.id}`} role="group" aria-label={t.appointments.rescheduleTitle}>
                      <h4 className="pp-h4">{t.appointments.rescheduleTitle}</h4>
                      <SlotPicker
                        serviceId={b.service_id}
                        staffId={b.staff_id}
                        durationMinutes={b.service_duration_minutes ?? null}
                        selected={newSlot}
                        onSelect={setNewSlot}
                        refreshToken={rescheduleToken}
                        lang={lang}
                        idPrefix={`pp-resched-${b.id}`}
                        t={t}
                      />
                      <div className="pp-actions">
                        <button
                          type="button"
                          className="pp-btn pp-btn-primary"
                          aria-disabled={!newSlot || busy}
                          onClick={() => void doReschedule(b)}
                        >
                          {t.appointments.rescheduleConfirm}
                        </button>
                        <button type="button" className="pp-btn pp-btn-secondary" onClick={() => setRescheduleId(null)}>
                          {t.appointments.rescheduleClose}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </AsyncStateView>
    </>
  );
};
