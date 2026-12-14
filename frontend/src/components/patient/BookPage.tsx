import React, { useEffect, useRef, useState } from "react";
import { clinicApi } from "../../api/client";
import type { PatientText } from "../../i18n/patientText";
import type { Language } from "../../i18n/translations";
import { BookingSubmitSchema } from "../../schemas/clinicSchemas";
import type { Booking, Service, StaffPublic, User } from "../../types/api";
import { OtherServiceBox, ServicePicker, type ServiceChoice } from "./ServicePicker";
import { SlotPicker, type SlotChoice } from "./SlotPicker";
import { longDate, parseLocal, timeOf, type PageId } from "./format";

/** The service dropdown lists at most this many clinic services. */
const MAX_SERVICES = 25;

interface BookPageProps {
  user: User;
  services: Service[];
  staffMembers: StaffPublic[];
  lang: Language;
  t: PatientText;
  onBookingsChanged: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export const BookPage: React.FC<BookPageProps> = ({
  user,
  services,
  staffMembers,
  lang,
  t,
  onBookingsChanged,
  onNavigate,
}) => {
  const catalogue = services.slice(0, MAX_SERVICES);

  const [choice, setChoice] = useState<ServiceChoice>(null);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [otherText, setOtherText] = useState("");
  const [staffIdStr, setStaffIdStr] = useState("");
  const [selected, setSelected] = useState<SlotChoice | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Booking | null>(null);
  const confirmedTitleRef = useRef<HTMLHeadingElement>(null);

  const service = choice?.kind === "service" ? catalogue.find((s) => s.id === choice.id) ?? null : null;
  const staffOptions = staffMembers.filter((st) => !service || st.service_ids.includes(service.id));
  const staffId = staffIdStr ? Number(staffIdStr) : null;

  useEffect(() => {
    if (confirmed) confirmedTitleRef.current?.focus();
  }, [confirmed]);

  const handleServiceChange = (next: ServiceChoice) => {
    setChoice(next);
    setServiceError(null);
    setSelected(null);
    setFeedback(null);
    if (next?.kind !== "other") setOtherText("");
    if (next?.kind === "service") {
      const picked = next.id;
      setStaffIdStr((current) => {
        const stillOk = staffMembers.some((st) => String(st.id) === current && st.service_ids.includes(picked));
        return stillOk ? current : "";
      });
    }
  };

  const resetForm = () => {
    setChoice(null);
    setOtherText("");
    setStaffIdStr("");
    setSelected(null);
    setFeedback(null);
    setServiceError(null);
    setConfirmed(null);
  };

  const handleConfirm = async () => {
    setFeedback(null);
    if (!service) {
      setServiceError(t.picker.serviceRequired);
      document.getElementById("pp-service-button")?.focus();
      return;
    }
    if (!selected) {
      setFeedback(t.book.chooseTime);
      return;
    }
    const parsed = BookingSubmitSchema.safeParse({
      customerId: user.id,
      staffId: selected.staff_id,
      serviceId: service.id,
      startTime: selected.start_time,
    });
    if (!parsed.success) {
      setFeedback(parsed.error.issues[0]?.message ?? t.book.confirmFailed);
      return;
    }
    setSubmitting(true);
    try {
      const created = await clinicApi.createBooking({
        customer_id: parsed.data.customerId,
        staff_id: parsed.data.staffId,
        service_id: parsed.data.serviceId,
        start_time: parsed.data.startTime,
      });
      setConfirmed(created);
      await onBookingsChanged();
    } catch (err) {
      // Most often a 409: someone else took the time in the last moments
      setFeedback(err instanceof Error ? err.message : t.book.confirmFailed);
      setSelected(null);
      setRefreshToken((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <header className="pp-page-head">
      <p className="pp-eyebrow">{t.book.eyebrow}</p>
      <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
        {t.book.title}
      </h1>
      <p className="pp-lead">{t.book.subtitle}</p>
    </header>
  );

  if (confirmed) {
    const start = parseLocal(confirmed.start_time);
    return (
      <>
        {header}
        <section className="pp-card pp-confirmed" aria-labelledby="pp-confirmed-title">
          <p className="pp-eyebrow">{t.book.confirmedLead}</p>
          <h2 id="pp-confirmed-title" tabIndex={-1} ref={confirmedTitleRef} className="pp-h2">
            {t.book.confirmedTitle}
          </h2>
          <p className="pp-review-title">{confirmed.service_name}</p>
          <dl className="pp-dl">
            <div>
              <dt>{t.book.date}</dt>
              <dd>{longDate(start, lang)}</dd>
            </div>
            <div>
              <dt>{t.book.time}</dt>
              <dd>
                {timeOf(confirmed.start_time)} – {timeOf(confirmed.end_time)}
              </dd>
            </div>
            <div>
              <dt>{t.book.staff}</dt>
              <dd>{confirmed.staff_name}</dd>
            </div>
          </dl>
          {confirmed.doctor_break_needed && confirmed.doctor_break_notice && (
            <p className="pp-note-warn" role="note">
              {confirmed.doctor_break_notice}
            </p>
          )}
          <p className="pp-muted">{t.book.reminderAdded}</p>
          <div className="pp-actions">
            <button type="button" className="pp-btn pp-btn-primary" onClick={() => onNavigate("appointments")}>
              {t.book.viewMine}
            </button>
            <button type="button" className="pp-btn pp-btn-secondary" onClick={resetForm}>
              {t.book.bookAnother}
            </button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="pp-book-grid">
        <section className="pp-card" aria-labelledby="pp-step1">
          <div className="pp-card-head">
            <h2 id="pp-step1" className="pp-h2">
              <span className="pp-step" aria-hidden="true">
                01
              </span>
              {t.book.step1}
            </h2>
            <span className="pp-muted pp-small">{t.book.requiredNote}</span>
          </div>

          <div className="pp-grid-2">
            <ServicePicker
              id="pp-service"
              label={t.book.serviceLabel}
              placeholder={t.book.servicePlaceholder}
              services={catalogue}
              value={choice}
              onChange={handleServiceChange}
              error={serviceError}
              text={t.picker}
            />
            <div className="pp-field">
              <label htmlFor="pp-staff" className="pp-label">
                {t.book.staffLabel}
              </label>
              <select
                id="pp-staff"
                className="pp-input"
                value={staffIdStr}
                onChange={(e) => {
                  setStaffIdStr(e.target.value);
                  setSelected(null);
                }}
              >
                <option value="">{t.book.staffAny}</option>
                {staffOptions.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.display_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {choice?.kind === "other" && (
            <OtherServiceBox
              id="pp-other"
              services={catalogue}
              value={otherText}
              onChange={setOtherText}
              onUse={(s) => handleServiceChange({ kind: "service", id: s.id })}
              text={t.picker}
            />
          )}

          <hr className="pp-rule" />

          <div className="pp-card-head">
            <h2 id="pp-step2" className="pp-h2">
              <span className="pp-step" aria-hidden="true">
                02
              </span>
              {t.book.step2}
            </h2>
            <span className="pp-muted pp-small">{t.istanbulTime}</span>
          </div>

          <SlotPicker
            serviceId={service?.id ?? null}
            staffId={staffId}
            durationMinutes={service?.duration_minutes ?? null}
            selected={selected}
            onSelect={setSelected}
            refreshToken={refreshToken}
            lang={lang}
            idPrefix="pp-book"
            t={t}
          />
        </section>

        <aside className="pp-card pp-review" aria-labelledby="pp-step3">
          <h2 id="pp-step3" className="pp-h2">
            <span className="pp-step" aria-hidden="true">
              03
            </span>
            {t.book.step3}
          </h2>

          {service && selected ? (
            <>
              <p className="pp-review-title">{service.name}</p>
              <dl className="pp-dl">
                <div>
                  <dt>{t.book.date}</dt>
                  <dd>{longDate(parseLocal(selected.start_time), lang)}</dd>
                </div>
                <div>
                  <dt>{t.book.time}</dt>
                  <dd>
                    {timeOf(selected.start_time)} – {timeOf(selected.end_time)}
                  </dd>
                </div>
                <div>
                  <dt>{t.book.staff}</dt>
                  <dd>{selected.staff_name}</dd>
                </div>
                <div>
                  <dt>{t.book.bookedFor}</dt>
                  <dd>{user.name}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="pp-muted">{t.book.reviewEmpty}</p>
          )}

          <button
            type="button"
            className="pp-btn pp-btn-primary pp-btn-block"
            aria-disabled={submitting}
            onClick={() => {
              if (!submitting) void handleConfirm();
            }}
          >
            {submitting ? t.book.confirming : t.book.confirm}
            <span aria-hidden="true"> →</span>
          </button>
          <p className="pp-muted pp-small">{t.book.reminderNote}</p>

          <div role="alert" className="pp-alert-slot">
            {feedback && <p className="pp-error">{feedback}</p>}
          </div>
        </aside>
      </div>
    </>
  );
};
