import React, { useEffect, useState } from "react";
import { clinicApi } from "../api/client";
import { LeaveBlockCreateSchema, WalkInRegisterSchema } from "../schemas/clinicSchemas";
import { translations, type Language } from "../i18n/translations";
import type { QueueStatus, StaffDayView, User } from "../types/api";
import { AsyncStateView, type AsyncStatus } from "./AsyncStateView";

interface StaffPortalProps {
  staffUser: User;
  lang: Language;
}

export const StaffPortal: React.FC<StaffPortalProps> = ({ staffUser, lang }) => {
  const t = translations[lang];
  const [visitDate, setVisitDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [dayViewStatus, setDayViewStatus] = useState<AsyncStatus>("loading");
  const [dayView, setDayView] = useState<StaffDayView | null>(null);
  const [dayViewError, setDayViewError] = useState<string | null>(null);

  // Walk-in registration form state
  const [visitorName, setVisitorName] = useState("");
  const [walkInErrors, setWalkInErrors] = useState<Record<string, string[] | undefined>>({});
  const [floorNotice, setFloorNotice] = useState<string | null>(null);

  // Leave block form state
  const [leaveStart, setLeaveStart] = useState("12:00");
  const [leaveEnd, setLeaveEnd] = useState("13:00");
  const [leaveReason, setLeaveReason] = useState("Lunch / Seminar");
  const [leaveErrors, setLeaveErrors] = useState<Record<string, string[] | undefined>>({});

  const loadDayView = async () => {
    setDayViewStatus("loading");
    setDayViewError(null);
    try {
      const data = await clinicApi.getStaffDayView(staffUser.id, visitDate);
      setDayView(data);
      setDayViewStatus("success");
    } catch (err) {
      setDayViewError(err instanceof Error ? err.message : t.errorDefault);
      setDayViewStatus("error");
    }
  };

  useEffect(() => {
    void loadDayView();
  }, [staffUser.id, visitDate]);

  const handleRegisterWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = WalkInRegisterSchema.safeParse({ patientName: visitorName });
    if (!parsed.success) {
      setWalkInErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setWalkInErrors({});
    try {
      const entry = await clinicApi.registerWalkIn({
        patient_name: parsed.data.patientName,
        day: visitDate,
        staff_id: staffUser.id,
      });
      setVisitorName("");
      setFloorNotice(`Issued daily ticket #${entry.queue_number} for ${entry.patient_name}.`);
      await loadDayView();
    } catch (err) {
      setFloorNotice(err instanceof Error ? err.message : "Failed to register walk-in.");
    }
  };

  const handleCompleteBooking = async (bookingId: number) => {
    try {
      const res = await clinicApi.completeBooking(bookingId);
      setFloorNotice(
        res.next_patient_notified && res.break_notice
          ? res.break_notice
          : `Consultation #${bookingId} marked Completed.`
      );
      await loadDayView();
    } catch (err) {
      setFloorNotice(err instanceof Error ? err.message : "Unable to complete booking.");
    }
  };

  const handleNoShow = async (bookingId: number) => {
    try {
      await clinicApi.markNoShow(bookingId);
      setFloorNotice(`Booking #${bookingId} marked as NoShow.`);
      await loadDayView();
    } catch (err) {
      setFloorNotice(err instanceof Error ? err.message : "Unable to update booking status.");
    }
  };

  const handleQueueTransition = async (entryId: number, nextStatus: QueueStatus) => {
    try {
      const updated = await clinicApi.transitionQueue(entryId, {
        next_status: nextStatus,
        staff_id: staffUser.id,
      });
      setFloorNotice(`Ticket #${updated.queue_number} moved to ${updated.status}.`);
      await loadDayView();
    } catch (err) {
      setFloorNotice(err instanceof Error ? err.message : "Unable to transition walk-in.");
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = LeaveBlockCreateSchema.safeParse({
      visitDate,
      startTime: leaveStart,
      endTime: leaveEnd,
      reason: leaveReason,
    });
    if (!parsed.success) {
      setLeaveErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setLeaveErrors({});
    try {
      await clinicApi.createLeaveBlock({
        staff_id: staffUser.id,
        start_time: `${parsed.data.visitDate}T${parsed.data.startTime}:00`,
        end_time: `${parsed.data.visitDate}T${parsed.data.endTime}:00`,
        reason: parsed.data.reason || undefined,
      });
      setFloorNotice(`Leave block added on ${parsed.data.visitDate} (${parsed.data.startTime} - ${parsed.data.endTime}).`);
      await loadDayView();
    } catch (err) {
      setFloorNotice(err instanceof Error ? err.message : "Unable to add leave block.");
    }
  };

  return (
    <div className="portal-grid">
      <section className="card" aria-labelledby="dayview-heading">
        <div className="section-header">
          <h2 id="dayview-heading">{t.dayViewTitle}</h2>
          <div className="field-inline">
            <label htmlFor="staff-day-date">Day View Date</label>
            <input
              id="staff-day-date"
              type="date"
              value={visitDate}
              onChange={(e) => setVisitDate(e.target.value)}
            />
          </div>
        </div>

        <div aria-live="polite" className="live-region">
          {floorNotice && (
            <div className="state-box state-success" role="status">
              <p>{floorNotice}</p>
            </div>
          )}
        </div>

        <AsyncStateView
          status={dayViewStatus}
          loadingMessage={t.loadingDefault}
          emptyMessage="No schedule data available."
          errorMessage={dayViewError}
          retryLabel={t.retryButton}
          onRetry={() => void loadDayView()}
        >
          {dayView && (
            <div>
              <p className="muted">
                <strong>{dayView.staff_name}</strong> —{" "}
                {dayView.is_clinic_closed
                  ? "Clinic closed on this date"
                  : `Clinic hours: ${dayView.clinic_open?.slice(0, 5)} - ${dayView.clinic_close?.slice(0, 5)}`}
              </p>

              {dayView.floor_suggestion && (
                <div className="break-alert" role="status">
                  <strong>Floor Guidance:</strong> {dayView.floor_suggestion}
                </div>
              )}

              <h3>Scheduled Appointments</h3>
              {dayView.bookings.length === 0 ? (
                <div className="state-box state-empty">
                  <p>No scheduled bookings for {dayView.visit_date}.</p>
                </div>
              ) : (
                <ul className="booking-list">
                  {dayView.bookings.map((b) => (
                    <li key={b.booking_id} className="booking-card">
                      <div className="booking-header">
                        <strong>
                          {b.start_time.slice(11, 16)} - {b.end_time.slice(11, 16)} · {b.customer_name}
                        </strong>
                        <span className={`badge badge-${b.status.toLowerCase()}`}>{b.status}</span>
                      </div>
                      <p>
                        {b.service_name} ({b.duration_minutes} mins)
                      </p>
                      {b.customer_notes && (
                        <p className="muted small">Logistical note: {b.customer_notes}</p>
                      )}
                      {b.doctor_break_notice && (
                        <p className="break-alert">{b.doctor_break_notice}</p>
                      )}
                      {b.status === "Confirmed" && (
                        <div className="btn-row">
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => void handleCompleteBooking(b.booking_id)}
                          >
                            {t.completeVisitBtn} {b.customer_name}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => void handleNoShow(b.booking_id)}
                          >
                            {t.noShowBtn} {b.customer_name}
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </AsyncStateView>
      </section>

      <section className="card" aria-labelledby="walkin-heading">
        <h2 id="walkin-heading">{t.registerWalkInTitle}</h2>

        <form onSubmit={handleRegisterWalkIn} noValidate className="form-stack">
          <div className="field-group">
            <label htmlFor="walkin-name">{t.visitorNameLabel}</label>
            <input
              id="walkin-name"
              type="text"
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
              aria-invalid={!!walkInErrors.patientName}
              aria-describedby={walkInErrors.patientName ? "walkin-name-err" : undefined}
            />
            {walkInErrors.patientName && (
              <p id="walkin-name-err" role="alert" className="field-error">
                {walkInErrors.patientName[0]}
              </p>
            )}
          </div>

          <button type="submit" className="btn btn-accent">
            {t.registerWalkInBtn}
          </button>
        </form>

        <h3>Today&apos;s Walk-In Queue</h3>
        {!dayView || dayView.walk_in_queue.length === 0 ? (
          <div className="state-box state-empty">
            <p>{t.queueEmpty}</p>
          </div>
        ) : (
          <ul className="booking-list">
            {dayView.walk_in_queue.map((q) => (
              <li key={q.id} className="booking-card">
                <div className="booking-header">
                  <strong>
                    Ticket #{q.queue_number} — {q.patient_name}
                  </strong>
                  <span className={`badge badge-${q.status.toLowerCase()}`}>{q.status}</span>
                </div>
                <div className="btn-row">
                  {q.status === "Waiting" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleQueueTransition(q.id, "InService")}
                      >
                        Call Ticket #{q.queue_number} In Service
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        onClick={() => void handleQueueTransition(q.id, "Left")}
                      >
                        Mark Ticket #{q.queue_number} Left
                      </button>
                    </>
                  )}
                  {q.status === "InService" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleQueueTransition(q.id, "Done")}
                      >
                        Complete Ticket #{q.queue_number}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        onClick={() => void handleQueueTransition(q.id, "Left")}
                      >
                        Mark Ticket #{q.queue_number} Left
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="leave-heading">
        <h2 id="leave-heading">Block Staff Leave / Break Time</h2>
        <form onSubmit={handleCreateLeave} noValidate className="form-stack">
          <div className="form-row">
            <div className="field-group">
              <label htmlFor="leave-start">Leave Start Time</label>
              <input
                id="leave-start"
                type="time"
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
                aria-invalid={!!leaveErrors.startTime}
                aria-describedby={leaveErrors.startTime ? "leave-start-err" : undefined}
              />
              {leaveErrors.startTime && (
                <p id="leave-start-err" role="alert" className="field-error">{leaveErrors.startTime[0]}</p>
              )}
            </div>

            <div className="field-group">
              <label htmlFor="leave-end">Leave End Time</label>
              <input
                id="leave-end"
                type="time"
                value={leaveEnd}
                onChange={(e) => setLeaveEnd(e.target.value)}
                aria-invalid={!!leaveErrors.endTime}
                aria-describedby={leaveErrors.endTime ? "leave-end-err" : undefined}
              />
              {leaveErrors.endTime && (
                <p id="leave-end-err" role="alert" className="field-error">{leaveErrors.endTime[0]}</p>
              )}
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="leave-reason">Leave Reason (Optional)</label>
            <input
              id="leave-reason"
              type="text"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              aria-invalid={!!leaveErrors.reason}
              aria-describedby={leaveErrors.reason ? "leave-reason-err" : undefined}
            />
            {leaveErrors.reason && (
              <p id="leave-reason-err" role="alert" className="field-error">{leaveErrors.reason[0]}</p>
            )}
          </div>

          <button type="submit" className="btn btn-secondary">
            Block Time Off on {visitDate}
          </button>
        </form>
      </section>
    </div>
  );
};
