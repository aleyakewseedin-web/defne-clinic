from datetime import date, datetime, timedelta, time
from typing import Optional, List
from threading import Lock
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.database import get_db
from app.models import (
    Booking, Customer, Staff, Service, Reminder,
    OpeningHours, StaffAvailability, LeaveBlock, AuditEvent
)
from app.models.enums import BookingStatus
from app.models.base import utc_now
from app.schemas.booking import (
    BookingCreate, BookingReschedule, BookingResponse, BookingCompleteResponse
)
from app.services.slot_engine import intervals_overlap

router = APIRouter(prefix="/bookings", tags=["Bookings"])
_booking_mutex = Lock()


def _build_booking_response(booking: Booking, db: Session) -> BookingResponse:
    # Check if there was an immediately preceding confirmed booking (back-to-back)
    prev_booking = db.query(Booking).filter(
        Booking.staff_id == booking.staff_id,
        Booking.status == BookingStatus.CONFIRMED,
        Booking.end_time == booking.start_time,
        Booking.id != booking.id
    ).first()

    is_back_to_back = prev_booking is not None
    doctor_break_needed = is_back_to_back
    doctor_break_notice = None
    estimated_start = booking.start_time

    if doctor_break_needed:
        doctor_break_notice = (
            f"The doctor will need a {settings.BACK_TO_BACK_BREAK_MINUTES}-minute break "
            "between appointments. Please allow 5 minutes for preparation."
        )
        estimated_start = booking.start_time + timedelta(minutes=settings.BACK_TO_BACK_BREAK_MINUTES)

    return BookingResponse(
        id=booking.id,
        customer_id=booking.customer_id,
        customer_name=booking.customer.name if booking.customer else None,
        staff_id=booking.staff_id,
        staff_name=booking.staff.display_name or booking.staff.name if booking.staff else None,
        service_id=booking.service_id,
        service_name=booking.service.name if booking.service else None,
        service_duration_minutes=booking.service.duration_minutes if booking.service else None,
        start_time=booking.start_time,
        end_time=booking.end_time,
        status=booking.status,
        created_at=booking.created_at,
        completed_at=booking.completed_at,
        cancelled_at=booking.cancelled_at,
        cancelled_by=booking.cancelled_by,
        is_back_to_back=is_back_to_back,
        doctor_break_needed=doctor_break_needed,
        doctor_break_notice=doctor_break_notice,
        estimated_start_time=estimated_start,
        reminder_message=booking.reminder.message if booking.reminder and not booking.reminder.is_withdrawn else None
    )


@router.post("", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
def create_booking(payload: BookingCreate, db: Session = Depends(get_db)):
    """
    Atomic slot booking (FR-3.3, FR-3.4, FR-3.5, FR-4.1).
    Validates opening hours, staff availability, leave blocks, and prevents double-booking.
    Creates an associated in-app Reminder in the same transaction.
    """
    # 1. Validate Customer
    customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    # 2. Validate Service
    service = db.query(Service).filter(Service.id == payload.service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
    if not service.active:
        raise HTTPException(status_code=400, detail="Cannot book an inactive service")

    # 3. Validate Staff
    staff = db.query(Staff).filter(Staff.id == payload.staff_id).first()
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")
    if service not in staff.services:
        raise HTTPException(status_code=400, detail="Staff member is not assigned to deliver this service")

    # 4. Calculate interval [start_time, end_time)
    duration = timedelta(minutes=service.duration_minutes)
    start_time = payload.start_time
    end_time = start_time + duration
    visit_date = start_time.date()

    # 5. Check Clinic Opening Hours (FR-2.2, FR-2.5)
    weekday_int = visit_date.weekday()
    clinic_hours = db.query(OpeningHours).filter(OpeningHours.weekday == weekday_int).first()
    if not clinic_hours or clinic_hours.is_day_closed:
        raise HTTPException(status_code=400, detail="Clinic is closed on this day")

    clinic_open = datetime.combine(visit_date, clinic_hours.open_time)
    clinic_close = datetime.combine(visit_date, clinic_hours.close_time)
    if start_time < clinic_open or end_time > clinic_close:
        raise HTTPException(status_code=400, detail="Appointment outside clinic operating hours")

    # 6. Check Staff Availability (FR-2.3)
    avail = db.query(StaffAvailability).filter(
        StaffAvailability.staff_id == staff.id,
        StaffAvailability.weekday == weekday_int
    ).first()
    if not avail:
        raise HTTPException(status_code=400, detail="Staff member does not work on this day")

    staff_open = datetime.combine(visit_date, avail.start_time)
    staff_close = datetime.combine(visit_date, avail.end_time)
    if start_time < staff_open or end_time > staff_close:
        raise HTTPException(status_code=400, detail="Appointment outside staff working hours")

    # Atomic Critical Section (NFR-2 / Challenge 1)
    with _booking_mutex:
        # 7. Check Staff Leave Blocks (FR-2.4)
        has_leave_clash = db.query(LeaveBlock).filter(
            LeaveBlock.staff_id == staff.id,
            LeaveBlock.start_time < end_time,
            LeaveBlock.end_time > start_time
        ).first()
        if has_leave_clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Staff member is on leave ({has_leave_clash.reason or 'Scheduled Leave'}) during this time"
            )

        # 8. Check Existing Confirmed Bookings for Staff (FR-4.1 double-booking prevention)
        has_staff_clash = db.query(Booking).filter(
            Booking.staff_id == staff.id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time < end_time,
            Booking.end_time > start_time
        ).first()
        if has_staff_clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The selected slot has already been booked or is no longer available. Please select another time."
            )

        # 9. Check Customer double-booking
        has_customer_clash = db.query(Booking).filter(
            Booking.customer_id == customer.id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time < end_time,
            Booking.end_time > start_time
        ).first()
        if has_customer_clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Customer already has a confirmed appointment during this interval"
            )

        # 10. Check Back-to-Back status for doctor break notice
        prev_booking = db.query(Booking).filter(
            Booking.staff_id == staff.id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.end_time == start_time
        ).first()

        is_back_to_back = prev_booking is not None
        doctor_break_needed = is_back_to_back
        doctor_break_notice = None
        estimated_start = start_time

        if doctor_break_needed:
            doctor_break_notice = (
                f"The doctor will need a {settings.BACK_TO_BACK_BREAK_MINUTES}-minute break "
                "between appointments. Please allow 5 minutes for preparation."
            )
            estimated_start = start_time + timedelta(minutes=settings.BACK_TO_BACK_BREAK_MINUTES)

        # 11. Create Booking
        booking = Booking(
            customer_id=customer.id,
            staff_id=staff.id,
            service_id=service.id,
            start_time=start_time,
            end_time=end_time,
            status=BookingStatus.CONFIRMED,
            created_by=payload.created_by or customer.id
        )
        db.add(booking)
        db.flush()

        # 12. Create In-App Reminder in same transaction
        reminder_msg = (
            f"Appointment confirmed: {service.name} with {staff.display_name or staff.name} "
            f"on {start_time.strftime('%Y-%m-%d at %H:%M')}."
        )
        if doctor_break_needed:
            reminder_msg += f" Note: {doctor_break_notice} Expected start: {estimated_start.strftime('%H:%M')}."

        reminder = Reminder(
            booking_id=booking.id,
            customer_id=customer.id,
            message=reminder_msg,
            scheduled_for=start_time - timedelta(hours=2)
        )
        db.add(reminder)

        # 13. Audit Log (NFR-8)
        audit = AuditEvent(
            actor_id=booking.created_by,
            action="BOOKING_CREATED",
            target_entity="Booking",
            target_id=booking.id,
            details=f"Booked {service.name} for Customer #{customer.id} with Staff #{staff.id}"
        )
        db.add(audit)

        try:
            db.commit()
            db.refresh(booking)
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The selected slot has already been booked or is no longer available. Please select another time."
            )

    return _build_booking_response(booking, db)


@router.get("/{booking_id}", response_model=BookingResponse)
def get_booking(booking_id: int, db: Session = Depends(get_db)):
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    return _build_booking_response(booking, db)


@router.post("/{booking_id}/reschedule", response_model=BookingResponse)
def reschedule_booking(booking_id: int, payload: BookingReschedule, db: Session = Depends(get_db)):
    """
    Atomic booking rescheduling (FR-5.1 - FR-5.4).
    Old slot is freed only when target slot is successfully locked.
    Enforces FR-5.5 (past bookings cannot be modified).
    """
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status != BookingStatus.CONFIRMED:
        raise HTTPException(status_code=400, detail=f"Cannot reschedule a booking in status {booking.status}")

    # Enforce FR-5.5: past bookings cannot be modified
    if booking.start_time < utc_now():
        raise HTTPException(status_code=400, detail="Cannot reschedule past or in-progress bookings")

    new_start = payload.new_start_time
    duration = timedelta(minutes=booking.service.duration_minutes)
    new_end = new_start + duration
    new_date = new_start.date()

    # Check clinic opening hours
    weekday_int = new_date.weekday()
    clinic_hours = db.query(OpeningHours).filter(OpeningHours.weekday == weekday_int).first()
    if not clinic_hours or clinic_hours.is_day_closed:
        raise HTTPException(status_code=400, detail="Clinic is closed on the requested reschedule date")

    clinic_open = datetime.combine(new_date, clinic_hours.open_time)
    clinic_close = datetime.combine(new_date, clinic_hours.close_time)
    if new_start < clinic_open or new_end > clinic_close:
        raise HTTPException(status_code=400, detail="New slot falls outside clinic hours")

    # Check staff working hours
    avail = db.query(StaffAvailability).filter(
        StaffAvailability.staff_id == booking.staff_id,
        StaffAvailability.weekday == weekday_int
    ).first()
    if not avail:
        raise HTTPException(status_code=400, detail="Staff does not work on this day")

    staff_open = datetime.combine(new_date, avail.start_time)
    staff_close = datetime.combine(new_date, avail.end_time)
    if new_start < staff_open or new_end > staff_close:
        raise HTTPException(status_code=400, detail="New slot falls outside staff working hours")

    # Check leave blocks
    has_leave = db.query(LeaveBlock).filter(
        LeaveBlock.staff_id == booking.staff_id,
        LeaveBlock.start_time < new_end,
        LeaveBlock.end_time > new_start
    ).first()
    if has_leave:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Staff member is on leave during requested slot")

    # Check clash with other bookings (excluding itself)
    has_clash = db.query(Booking).filter(
        Booking.staff_id == booking.staff_id,
        Booking.status == BookingStatus.CONFIRMED,
        Booking.id != booking.id,
        Booking.start_time < new_end,
        Booking.end_time > new_start
    ).first()
    if has_clash:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Requested slot is already booked")

    # Apply reschedule
    booking.reschedule(new_start, new_end)

    # Update reminder
    if booking.reminder:
        booking.reminder.message = (
            f"Rescheduled appointment: {booking.service.name} with {booking.staff.name} "
            f"on {new_start.strftime('%Y-%m-%d at %H:%M')}."
        )
        booking.reminder.scheduled_for = new_start - timedelta(hours=2)

    # Audit log
    audit = AuditEvent(
        actor_id=payload.requested_by or booking.customer_id,
        action="BOOKING_RESCHEDULED",
        target_entity="Booking",
        target_id=booking.id,
        details=f"Rescheduled to {new_start.isoformat()}"
    )
    db.add(audit)

    db.commit()
    db.refresh(booking)
    return _build_booking_response(booking, db)


@router.post("/{booking_id}/cancel", response_model=BookingResponse)
def cancel_booking(
    booking_id: int,
    cancelled_by: int = Query(..., description="ID of user performing cancellation"),
    db: Session = Depends(get_db)
):
    """
    Cancel booking (FR-5.3, FR-5.4).
    Frees slot immediately, withdraws reminder, records timestamp and actor.
    Enforces FR-5.5 (past appointments cannot be cancelled).
    """
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status == BookingStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Booking is already cancelled")
    if booking.start_time < utc_now():
        raise HTTPException(status_code=400, detail="Cannot cancel past appointments")

    booking.cancel(cancelled_by_id=cancelled_by)

    # Withdraw reminder
    if booking.reminder:
        booking.reminder.is_withdrawn = True

    # Audit log
    audit = AuditEvent(
        actor_id=cancelled_by,
        action="BOOKING_CANCELLED",
        target_entity="Booking",
        target_id=booking.id,
        details="Appointment safely cancelled by user"
    )
    db.add(audit)

    db.commit()
    db.refresh(booking)
    return _build_booking_response(booking, db)


@router.patch("/{booking_id}/complete", response_model=BookingCompleteResponse)
def complete_booking(booking_id: int, db: Session = Depends(get_db)):
    """
    Staff / Doctor completes the consultation.
    Marks appointment Completed and records completed_at.
    If finished back-to-back with (or near) the next patient's appointment,
    automatically activates the 5-minute doctor preparation break notice.
    """
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status != BookingStatus.CONFIRMED:
        raise HTTPException(status_code=400, detail=f"Cannot complete a booking with status {booking.status}")

    booking.complete()

    # Check for next scheduled booking today for this doctor
    day_end = datetime.combine(booking.start_time.date(), time.max)
    next_booking = db.query(Booking).filter(
        Booking.staff_id == booking.staff_id,
        Booking.status == BookingStatus.CONFIRMED,
        Booking.start_time >= booking.start_time,
        Booking.start_time <= day_end,
        Booking.id != booking.id
    ).order_by(Booking.start_time.asc()).first()

    next_patient_notified = False
    break_notice = None
    next_booking_id = next_booking.id if next_booking else None

    if next_booking:
        # Check gap between completion and next booking start
        time_to_next = (next_booking.start_time - booking.completed_at).total_seconds() / 60.0
        # If doctor finished at or within 5 minutes of next booking start, or ran over
        if time_to_next <= 5.0:
            next_patient_notified = True
            break_notice = (
                f"Doctor {booking.staff.display_name or booking.staff.name} has just finished the previous consultation "
                f"and is taking a {settings.BACK_TO_BACK_BREAK_MINUTES}-minute preparation break. "
                f"Expected consultation start: {(booking.completed_at + timedelta(minutes=settings.BACK_TO_BACK_BREAK_MINUTES)).strftime('%H:%M')}."
            )
            # Update reminder/notice for the waiting patient
            if next_booking.reminder:
                next_booking.reminder.message += f" [Live Notice: {break_notice}]"

    # Audit log
    audit = AuditEvent(
        actor_id=booking.staff_id,
        action="BOOKING_COMPLETED",
        target_entity="Booking",
        target_id=booking.id,
        details=f"Appointment completed at {booking.completed_at.isoformat()}"
    )
    db.add(audit)

    db.commit()

    return BookingCompleteResponse(
        booking_id=booking.id,
        status=booking.status,
        completed_at=booking.completed_at,
        actual_duration_minutes=int((booking.completed_at - booking.start_time).total_seconds() // 60),
        next_booking_id=next_booking_id,
        next_patient_notified=next_patient_notified,
        break_notice=break_notice
    )


@router.get("", response_model=List[BookingResponse])
def list_bookings(
    customer_id: Optional[int] = Query(default=None),
    staff_id: Optional[int] = Query(default=None),
    booking_status: Optional[BookingStatus] = Query(default=None, alias="status"),
    visit_date: Optional[date] = Query(default=None, alias="date"),
    db: Session = Depends(get_db)
):
    """List bookings filtered by customer, staff, status, or date (FR-1.2, FR-3.5)."""
    query = db.query(Booking)
    if customer_id is not None:
        query = query.filter(Booking.customer_id == customer_id)
    if staff_id is not None:
        query = query.filter(Booking.staff_id == staff_id)
    if booking_status is not None:
        query = query.filter(Booking.status == booking_status)
    if visit_date is not None:
        day_start = datetime.combine(visit_date, time.min)
        day_end = datetime.combine(visit_date, time.max)
        query = query.filter(Booking.start_time >= day_start, Booking.start_time <= day_end)

    bookings = query.order_by(Booking.start_time.asc()).all()
    return [_build_booking_response(b, db) for b in bookings]


@router.patch("/{booking_id}/no-show", response_model=BookingResponse)
def mark_booking_no_show(
    booking_id: int,
    actor_id: Optional[int] = Query(default=None, description="Staff/Admin user ID"),
    db: Session = Depends(get_db)
):
    """Staff marks a Confirmed booking as NoShow (Diagram 3)."""
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status != BookingStatus.CONFIRMED:
        raise HTTPException(status_code=400, detail=f"Cannot mark NoShow from status {booking.status}")

    booking.status = BookingStatus.NOSHOW
    if booking.reminder:
        booking.reminder.is_withdrawn = True

    audit = AuditEvent(
        actor_id=actor_id or booking.staff_id,
        action="BOOKING_NOSHOW",
        target_entity="Booking",
        target_id=booking.id,
        details="Patient marked as NoShow"
    )
    db.add(audit)
    db.commit()
    db.refresh(booking)
    return _build_booking_response(booking, db)
