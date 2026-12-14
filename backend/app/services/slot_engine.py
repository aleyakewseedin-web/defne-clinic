from datetime import datetime, date, time, timedelta
from typing import List, Optional
from sqlalchemy.orm import Session

from app.models import (
    Service, Staff, StaffAvailability, LeaveBlock, OpeningHours, Booking
)
from app.models.enums import BookingStatus
from app.schemas.slot import SlotResponse


def intervals_overlap(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    """
    Half-open interval overlap: [a_start, a_end) and [b_start, b_end).
    A booking ending at 10:00 does NOT conflict with a booking starting at 10:00 (FR-4.1).
    """
    return max(a_start, b_start) < min(a_end, b_end)


def calculate_free_slots(
    db: Session,
    service_id: int,
    target_date: date,
    staff_id: Optional[int] = None,
    buffer_minutes: int = 0
) -> List[SlotResponse]:
    """
    Mathematical slot generation engine (FR-3.1, FR-3.2, FR-4.5).
    Filters candidate intervals by:
    1. Active service duration
    2. Clinic opening hours
    3. Staff working hours
    4. Staff leave blocks
    5. Existing confirmed bookings
    """
    # 1. Fetch Service
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service or not service.active:
        return []

    duration = timedelta(minutes=service.duration_minutes)
    if duration <= timedelta(0):
        return []

    # 2. Check Clinic Opening Hours for this weekday
    weekday_int = target_date.weekday()  # 0=Monday, 6=Sunday
    clinic_hours = db.query(OpeningHours).filter(OpeningHours.weekday == weekday_int).first()
    if not clinic_hours or clinic_hours.is_day_closed:
        return []  # Clinic is closed on this day (FR-2.5)

    clinic_open = datetime.combine(target_date, clinic_hours.open_time)
    clinic_close = datetime.combine(target_date, clinic_hours.close_time)

    # 3. Determine Eligible Staff
    candidate_staff: List[Staff] = []
    if staff_id:
        s = db.query(Staff).filter(Staff.id == staff_id).first()
        if s and service in s.services:
            candidate_staff.append(s)
    else:
        # All staff qualified to deliver this service (Many-to-Many)
        candidate_staff = [s for s in service.staff_members]

    if not candidate_staff:
        return []

    available_slots: List[SlotResponse] = []

    # 4. Process Each Staff Member
    for staff in candidate_staff:
        # 4a. Check Staff Working Hours for this weekday (FR-2.3)
        avail = db.query(StaffAvailability).filter(
            StaffAvailability.staff_id == staff.id,
            StaffAvailability.weekday == weekday_int
        ).first()
        if not avail:
            continue

        staff_start = datetime.combine(target_date, avail.start_time)
        staff_end = datetime.combine(target_date, avail.end_time)

        # Clip staff hours to clinic opening hours
        effective_start = max(staff_start, clinic_open)
        effective_end = min(staff_end, clinic_close)
        if effective_start >= effective_end:
            continue

        # 4b. Fetch Leave Blocks overlapping this day (FR-2.4)
        day_start = datetime.combine(target_date, time.min)
        day_end = datetime.combine(target_date, time.max)
        
        leaves = db.query(LeaveBlock).filter(
            LeaveBlock.staff_id == staff.id,
            LeaveBlock.start_time < day_end,
            LeaveBlock.end_time > day_start
        ).all()

        # 4c. Fetch Existing Confirmed Bookings for this staff member (FR-4.1)
        confirmed_bookings = db.query(Booking).filter(
            Booking.staff_id == staff.id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time < day_end,
            Booking.end_time > day_start
        ).all()

        # 4d. Generate Candidate Intervals [current, current + duration)
        current = effective_start
        while current + duration <= effective_end:
            slot_end = current + duration

            # Check overlap with leave blocks
            has_leave_clash = any(
                intervals_overlap(current, slot_end, lb.start_time, lb.end_time)
                for lb in leaves
            )

            # Check overlap with confirmed bookings (including turnaround buffer if configured)
            has_booking_clash = any(
                intervals_overlap(
                    current,
                    slot_end,
                    b.start_time,
                    b.end_time + (timedelta(minutes=buffer_minutes) if buffer_minutes > 0 else timedelta(0))
                )
                for b in confirmed_bookings
            )

            if not has_leave_clash and not has_booking_clash:
                available_slots.append(
                    SlotResponse(
                        start_time=current,
                        end_time=slot_end,
                        duration_minutes=service.duration_minutes,
                        staff_id=staff.id,
                        staff_name=staff.display_name or staff.name,
                        service_id=service.id,
                        service_name=service.name,
                        formatted_time=f"{current.strftime('%H:%M')} - {slot_end.strftime('%H:%M')}"
                    )
                )

            # Step forward by service duration + buffer
            step = duration + (timedelta(minutes=buffer_minutes) if buffer_minutes > 0 else timedelta(0))
            current = current + step

    # Sort slots chronologically
    available_slots.sort(key=lambda s: (s.start_time, s.staff_name))
    return available_slots
