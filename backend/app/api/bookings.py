from datetime import date, datetime, timedelta, time
from typing import Optional, List
from threading import Lock
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.core.auth import any_user, staff_or_admin
from app.core.config import settings
from app.core.database import get_db
from app.models import Booking, Reminder, User
from app.models.enums import BookingStatus, Role
from app.models.base import utc_now
from app.schemas.booking import (
    BookingCreate, BookingReschedule, BookingResponse, BookingCompleteResponse
)
from app.repositories import (
    AuditRepository, BookingRepository, ScheduleRepository, ServiceRepository, UserRepository,
)

router = APIRouter(prefix="/bookings", tags=["Bookings"])
_booking_mutex = Lock()


def _can_access(user: User, booking: Booking) -> bool:
    """Customers see their own visits, staff their own schedule, administrators all."""
    if user.role == Role.ADMINISTRATOR:
        return True
    if user.role == Role.STAFF:
        return booking.staff_id == user.id
    return booking.customer_id == user.id


def _get_accessible_booking(db: Session, booking_id: int, user: User) -> Booking:
    booking = BookingRepository(db).get(booking_id)
    # 404 (not 403) when not permitted, so booking ids cannot be probed
    if not booking or not _can_access(user, booking):
        raise HTTPException(status_code=404, detail="Booking not found")
    return booking


def _build_booking_response(booking: Booking, db: Session) -> BookingResponse:
    # Check if there was an immediately preceding confirmed booking (back-to-back)
    prev_booking = BookingRepository(db).find_ending_at(
        booking.staff_id, booking.start_time, exclude_id=booking.id
    )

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
def create_booking(payload: BookingCreate, db: Session = Depends(get_db), current: User = Depends(any_user)):
    """
    Atomic slot booking (FR-3.3, FR-3.4, FR-3.5, FR-4.1).
    Validates opening hours, staff availability, leave blocks, and prevents double-booking.
    Creates an associated in-app Reminder in the same transaction.
    """
    # 0. Authorisation: customers book for themselves; staff only on their own schedule
    if current.role == Role.CUSTOMER and payload.customer_id != current.id:
        raise HTTPException(status_code=403, detail="You can only book appointments for yourself")
    if current.role == Role.STAFF and payload.staff_id != current.id:
        raise HTTPException(status_code=403, detail="You can only book on your own schedule")

    bookings = BookingRepository(db)
    users = UserRepository(db)
    schedule = ScheduleRepository(db)
    audit_log = AuditRepository(db)

    # 1. Validate Customer
    customer = users.get_customer(payload.customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    # 2. Validate Service
    service = ServiceRepository(db).get(payload.service_id)
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
    if not service.active:
        raise HTTPException(status_code=400, detail="Cannot book an inactive service")

    # 3. Validate Staff
    staff = users.get_staff(payload.staff_id)
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")
    if not users.staff_delivers(staff, service):
        raise HTTPException(status_code=400, detail="Staff member is not assigned to deliver this service")

    # 4. Calculate interval [start_time, end_time)
    duration = timedelta(minutes=service.duration_minutes)
    start_time = payload.start_time
    end_time = start_time + duration
    visit_date = start_time.date()

    # 5. Check Clinic Opening Hours (FR-2.2, FR-2.5)
    weekday_int = visit_date.weekday()
    clinic_hours = schedule.get_opening_hours(weekday_int)
    if not clinic_hours or clinic_hours.is_day_closed:
        raise HTTPException(status_code=400, detail="Clinic is closed on this day")

    clinic_open = datetime.combine(visit_date, clinic_hours.open_time)
    clinic_close = datetime.combine(visit_date, clinic_hours.close_time)
    if start_time < clinic_open or end_time > clinic_close:
        raise HTTPException(status_code=400, detail="Appointment outside clinic operating hours")

    # 6. Check Staff Availability (FR-2.3)
    avail = schedule.get_staff_availability(staff.id, weekday_int)
    if not avail:
        raise HTTPException(status_code=400, detail="Staff member does not work on this day")

    staff_open = datetime.combine(visit_date, avail.start_time)
    staff_close = datetime.combine(visit_date, avail.end_time)
    if start_time < staff_open or end_time > staff_close:
        raise HTTPException(status_code=400, detail="Appointment outside staff working hours")

    # Atomic Critical Section (NFR-2 / Challenge 1)
    with _booking_mutex:
        # 7. Check Staff Leave Blocks (FR-2.4)
        has_leave_clash = schedule.find_leave_clash(staff.id, start_time, end_time)
        if has_leave_clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Staff member is on leave ({has_leave_clash.reason or 'Scheduled Leave'}) during this time"
            )

        # 8. Check Existing Confirmed Bookings for Staff (FR-4.1 double-booking prevention)
        has_staff_clash = bookings.find_staff_clash(staff.id, start_time, end_time)
        if has_staff_clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The selected slot has already been booked or is no longer available. Please select another time."
            )

        # 9. Check Customer double-booking
        has_customer_clash = bookings.find_customer_clash(customer.id, start_time, end_time)
        if has_customer_clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Customer already has a confirmed appointment during this interval"
            )

        # 10. Check Back-to-Back status for doctor break notice
        prev_booking = bookings.find_ending_at(staff.id, start_time)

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
            created_by=current.id
        )
        bookings.add(booking)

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
        bookings.add_reminder(reminder)

        # 13. Audit Log (NFR-8)
        audit_log.record(
            actor_id=booking.created_by,
            action="BOOKING_CREATED",
            target_entity="Booking",
            target_id=booking.id,
            details=f"Booked {service.name} for Customer #{customer.id} with Staff #{staff.id}"
        )

        try:
            bookings.commit()
            bookings.refresh(booking)
        except IntegrityError:
            bookings.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The selected slot has already been booked or is no longer available. Please select another time."
            )

    return _build_booking_response(booking, db)


@router.get("/{booking_id}", response_model=BookingResponse)
def get_booking(booking_id: int, db: Session = Depends(get_db), current: User = Depends(any_user)):
    booking = _get_accessible_booking(db, booking_id, current)
    return _build_booking_response(booking, db)


@router.post("/{booking_id}/reschedule", response_model=BookingResponse)
def reschedule_booking(
    booking_id: int,
    payload: BookingReschedule,
    db: Session = Depends(get_db),
    current: User = Depends(any_user),
):
    """
    Atomic booking rescheduling (FR-5.1 - FR-5.4).
    Old slot is freed only when target slot is successfully locked.
    Enforces FR-5.5 (past bookings cannot be modified).
    """
    bookings = BookingRepository(db)
    schedule = ScheduleRepository(db)
    booking = _get_accessible_booking(db, booking_id, current)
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
    clinic_hours = schedule.get_opening_hours(weekday_int)
    if not clinic_hours or clinic_hours.is_day_closed:
        raise HTTPException(status_code=400, detail="Clinic is closed on the requested reschedule date")

    clinic_open = datetime.combine(new_date, clinic_hours.open_time)
    clinic_close = datetime.combine(new_date, clinic_hours.close_time)
    if new_start < clinic_open or new_end > clinic_close:
        raise HTTPException(status_code=400, detail="New slot falls outside clinic hours")

    # Check staff working hours
    avail = schedule.get_staff_availability(booking.staff_id, weekday_int)
    if not avail:
        raise HTTPException(status_code=400, detail="Staff does not work on this day")

    staff_open = datetime.combine(new_date, avail.start_time)
    staff_close = datetime.combine(new_date, avail.end_time)
    if new_start < staff_open or new_end > staff_close:
        raise HTTPException(status_code=400, detail="New slot falls outside staff working hours")

    # Check leave blocks
    has_leave = schedule.find_leave_clash(booking.staff_id, new_start, new_end)
    if has_leave:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Staff member is on leave during requested slot")

    # Check clash with other bookings (excluding itself)
    has_clash = bookings.find_staff_clash(booking.staff_id, new_start, new_end, exclude_id=booking.id)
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
    AuditRepository(db).record(
        actor_id=current.id,
        action="BOOKING_RESCHEDULED",
        target_entity="Booking",
        target_id=booking.id,
        details=f"Rescheduled to {new_start.isoformat()}"
    )

    bookings.commit()
    bookings.refresh(booking)
    return _build_booking_response(booking, db)


@router.post("/{booking_id}/cancel", response_model=BookingResponse)
def cancel_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(any_user),
):
    """
    Cancel booking (FR-5.3, FR-5.4).
    Frees slot immediately, withdraws reminder, records timestamp and actor.
    Enforces FR-5.5 (past appointments cannot be cancelled).
    """
    booking = _get_accessible_booking(db, booking_id, current)
    if booking.status == BookingStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Booking is already cancelled")
    if booking.start_time < utc_now():
        raise HTTPException(status_code=400, detail="Cannot cancel past appointments")

    booking.cancel(cancelled_by_id=current.id)

    # Withdraw reminder
    if booking.reminder:
        booking.reminder.is_withdrawn = True

    # Audit log
    AuditRepository(db).record(
        actor_id=current.id,
        action="BOOKING_CANCELLED",
        target_entity="Booking",
        target_id=booking.id,
        details="Appointment safely cancelled by user"
    )

    bookings = BookingRepository(db)
    bookings.commit()
    bookings.refresh(booking)
    return _build_booking_response(booking, db)


@router.patch("/{booking_id}/complete", response_model=BookingCompleteResponse)
def complete_booking(booking_id: int, db: Session = Depends(get_db), current: User = Depends(staff_or_admin)):
    """
    Staff / Doctor completes the consultation.
    Marks appointment Completed and records completed_at.
    If finished back-to-back with (or near) the next patient's appointment,
    automatically activates the 5-minute doctor preparation break notice.
    """
    booking = _get_accessible_booking(db, booking_id, current)
    if booking.status != BookingStatus.CONFIRMED:
        raise HTTPException(status_code=400, detail=f"Cannot complete a booking with status {booking.status}")

    booking.complete()

    # Check for next scheduled booking today for this doctor
    day_end = datetime.combine(booking.start_time.date(), time.max)
    next_booking = BookingRepository(db).find_next_confirmed(
        booking.staff_id, booking.start_time, day_end, exclude_id=booking.id
    )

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
    AuditRepository(db).record(
        actor_id=current.id,
        action="BOOKING_COMPLETED",
        target_entity="Booking",
        target_id=booking.id,
        details=f"Appointment completed at {booking.completed_at.isoformat()}"
    )

    BookingRepository(db).commit()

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
    db: Session = Depends(get_db),
    current: User = Depends(any_user),
):
    """List bookings filtered by customer, staff, status, or date (FR-1.2, FR-3.5).

    Customers only ever get their own visits; staff only their own schedule.
    """
    if current.role == Role.CUSTOMER:
        if customer_id is not None and customer_id != current.id:
            raise HTTPException(status_code=403, detail="You can only view your own bookings")
        customer_id = current.id
    elif current.role == Role.STAFF:
        if staff_id is not None and staff_id != current.id:
            raise HTTPException(status_code=403, detail="You can only view your own schedule")
        staff_id = current.id

    bookings = BookingRepository(db).search(
        customer_id=customer_id,
        staff_id=staff_id,
        status=booking_status,
        visit_date=visit_date,
    )
    return [_build_booking_response(b, db) for b in bookings]


@router.patch("/{booking_id}/no-show", response_model=BookingResponse)
def mark_booking_no_show(
    booking_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(staff_or_admin),
):
    """Staff marks a Confirmed booking as NoShow (Diagram 3)."""
    booking = _get_accessible_booking(db, booking_id, current)
    if booking.status != BookingStatus.CONFIRMED:
        raise HTTPException(status_code=400, detail=f"Cannot mark NoShow from status {booking.status}")

    booking.status = BookingStatus.NOSHOW
    if booking.reminder:
        booking.reminder.is_withdrawn = True

    AuditRepository(db).record(
        actor_id=current.id,
        action="BOOKING_NOSHOW",
        target_entity="Booking",
        target_id=booking.id,
        details="Patient marked as NoShow"
    )
    bookings = BookingRepository(db)
    bookings.commit()
    bookings.refresh(booking)
    return _build_booking_response(booking, db)