from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.auth import admin_only, staff_or_admin
from app.models import User
from app.models.enums import BookingStatus, QueueStatus, Role   # add Role


from app.core.config import settings
from app.core.database import get_db
from app.models import (
    Staff, OpeningHours, StaffAvailability, LeaveBlock,
    Booking, QueueEntry, Service
)
from app.models.enums import BookingStatus, QueueStatus
from app.schemas.staff_report import (
    DayViewBookingItem, DayViewLeaveItem, DayViewQueueItem, StaffDayViewResponse,
    ServiceReportItem, BookingReportResponse
)

staff_router = APIRouter(prefix="/staff", tags=["Staff Day View"])
reports_router = APIRouter(prefix="/reports", tags=["Clinic Reports"])


@staff_router.get("/day-view", response_model=StaffDayViewResponse)
def get_staff_day_view(
    staff_id: int = Query(..., description="Staff member ID (e.g. Nurse Anna)"),
    visit_date: date = Query(default_factory=date.today, alias="date"),
    db: Session = Depends(get_db), current: User = Depends(staff_or_admin),
):
    """
    Unified Staff Day View (FR-7.1, FR-7.2).
    Combines clinic hours, staff shift, leave blocks, scheduled appointments,
    walk-in queue visitors, and live floor suggestions (early completion / 5-min break).
    """
    if current.role == Role.STAFF and staff_id != current.id:
        raise HTTPException(status_code=403, detail="You can only view your own day")
    
    staff = db.query(Staff).filter(Staff.id == staff_id).first()
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    weekday_int = visit_date.weekday()
    clinic_hours = db.query(OpeningHours).filter(OpeningHours.weekday == weekday_int).first()
    is_clinic_closed = clinic_hours.is_day_closed if clinic_hours else True

    avail = db.query(StaffAvailability).filter(
        StaffAvailability.staff_id == staff_id,
        StaffAvailability.weekday == weekday_int
    ).first()

    day_start = datetime.combine(visit_date, time.min)
    day_end = datetime.combine(visit_date, time.max)

    leaves = db.query(LeaveBlock).filter(
        LeaveBlock.staff_id == staff_id,
        LeaveBlock.start_time < day_end,
        LeaveBlock.end_time > day_start
    ).order_by(LeaveBlock.start_time.asc()).all()

    bookings = db.query(Booking).filter(
        Booking.staff_id == staff_id,
        Booking.start_time >= day_start,
        Booking.start_time <= day_end,
        Booking.status != BookingStatus.CANCELLED
    ).order_by(Booking.start_time.asc()).all()

    booking_items = []
    prev_end_time: Optional[datetime] = None
    for b in bookings:
        is_b2b = (
            b.status == BookingStatus.CONFIRMED
            and prev_end_time is not None
            and prev_end_time == b.start_time
        )
        notice = (
            f"Doctor needs a {settings.BACK_TO_BACK_BREAK_MINUTES}-minute preparation break before this patient."
            if is_b2b else None
        )
        booking_items.append(
            DayViewBookingItem(
                booking_id=b.id,
                customer_id=b.customer_id,
                customer_name=b.customer.name if b.customer else f"Customer #{b.customer_id}",
                customer_phone=b.customer.phone if b.customer else None,
                customer_notes=b.customer.notes if b.customer else None,
                service_id=b.service_id,
                service_name=b.service.name if b.service else f"Service #{b.service_id}",
                duration_minutes=b.service.duration_minutes if b.service else 0,
                start_time=b.start_time,
                end_time=b.end_time,
                status=b.status,
                completed_at=b.completed_at,
                is_back_to_back=is_b2b,
                doctor_break_notice=notice,
            )
        )
        if b.status == BookingStatus.CONFIRMED:
            prev_end_time = b.end_time

    queue_entries = db.query(QueueEntry).filter(
        QueueEntry.day == visit_date
    ).order_by(QueueEntry.queue_number.asc()).all()

    waiting_count = sum(1 for q in queue_entries if q.status == QueueStatus.WAITING)
    last_completed = max(
        (b for b in bookings if b.status == BookingStatus.COMPLETED and b.completed_at is not None),
        key=lambda x: x.completed_at,
        default=None
    )
    next_confirmed = next(
        (b for b in bookings if b.status == BookingStatus.CONFIRMED),
        None
    )

    floor_suggestion = None
    if last_completed and next_confirmed:
        gap_mins = (next_confirmed.start_time - last_completed.completed_at).total_seconds() / 60.0
        if gap_mins > 10 and waiting_count > 0:
            floor_suggestion = (
                f"Consultation completed early ({int(gap_mins)} mins until next appointment). "
                f"{waiting_count} walk-in visitor(s) waiting — you may call the next walk-in or invite the next patient early."
            )
        elif gap_mins <= 5:
            floor_suggestion = (
                f"Previous consultation ended near next patient's time. Allow a "
                f"{settings.BACK_TO_BACK_BREAK_MINUTES}-minute doctor break before calling {next_confirmed.customer.name}."
            )
    elif waiting_count > 0 and not next_confirmed:
        floor_suggestion = f"{waiting_count} walk-in visitor(s) waiting in queue with no remaining confirmed bookings today."

    return StaffDayViewResponse(
        staff_id=staff.id,
        staff_name=staff.display_name or staff.name,
        visit_date=visit_date,
        is_clinic_closed=is_clinic_closed,
        clinic_open=clinic_hours.open_time if clinic_hours else None,
        clinic_close=clinic_hours.close_time if clinic_hours else None,
        staff_works_today=avail is not None,
        staff_start=avail.start_time if avail else None,
        staff_end=avail.end_time if avail else None,
        leave_blocks=[
            DayViewLeaveItem(id=lb.id, start_time=lb.start_time, end_time=lb.end_time, reason=lb.reason)
            for lb in leaves
        ],
        bookings=booking_items,
        walk_in_queue=[
            DayViewQueueItem(
                id=q.id,
                queue_number=q.queue_number,
                patient_name=q.patient_name,
                status=q.status,
                registered_at=q.registered_at,
                in_service_at=q.in_service_at,
                completed_at=q.completed_at,
            )
            for q in queue_entries
        ],
        floor_suggestion=floor_suggestion,
    )


@reports_router.get("/bookings", response_model=BookingReportResponse)
def get_booking_report(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    db: Session = Depends(get_db),_admin: User = Depends(admin_only)
):
    """Administrator aggregated report for bookings and walk-in queue volume (FR-8.1)."""
    b_query = db.query(Booking)
    q_query = db.query(QueueEntry)

    if start_date is not None:
        start_dt = datetime.combine(start_date, time.min)
        b_query = b_query.filter(Booking.start_time >= start_dt)
        q_query = q_query.filter(QueueEntry.day >= start_date)
    if end_date is not None:
        end_dt = datetime.combine(end_date, time.max)
        b_query = b_query.filter(Booking.start_time <= end_dt)
        q_query = q_query.filter(QueueEntry.day <= end_date)

    bookings = b_query.all()
    queue_entries = q_query.all()

    service_stats = defaultdict(lambda: {"name": "", "total": 0, "completed": 0, "confirmed": 0, "cancelled": 0, "no_show": 0})
    for b in bookings:
        s_bucket = service_stats[b.service_id]
        s_bucket["name"] = b.service.name if b.service else f"Service #{b.service_id}"
        s_bucket["total"] += 1
        if b.status == BookingStatus.COMPLETED:
            s_bucket["completed"] += 1
        elif b.status == BookingStatus.CONFIRMED:
            s_bucket["confirmed"] += 1
        elif b.status == BookingStatus.CANCELLED:
            s_bucket["cancelled"] += 1
        elif b.status == BookingStatus.NOSHOW:
            s_bucket["no_show"] += 1

    return BookingReportResponse(
        start_date=start_date,
        end_date=end_date,
        total_bookings=len(bookings),
        confirmed=sum(1 for b in bookings if b.status == BookingStatus.CONFIRMED),
        completed=sum(1 for b in bookings if b.status == BookingStatus.COMPLETED),
        cancelled=sum(1 for b in bookings if b.status == BookingStatus.CANCELLED),
        no_show=sum(1 for b in bookings if b.status == BookingStatus.NOSHOW),
        walk_ins_total=len(queue_entries),
        walk_ins_waiting=sum(1 for q in queue_entries if q.status == QueueStatus.WAITING),
        walk_ins_in_service=sum(1 for q in queue_entries if q.status == QueueStatus.INSERVICE),
        walk_ins_done=sum(1 for q in queue_entries if q.status == QueueStatus.DONE),
        walk_ins_left=sum(1 for q in queue_entries if q.status == QueueStatus.LEFT),
        by_service=[
            ServiceReportItem(
                service_id=sid,
                service_name=stats["name"],
                total_bookings=stats["total"],
                completed=stats["completed"],
                confirmed=stats["confirmed"],
                cancelled=stats["cancelled"],
                no_show=stats["no_show"],
            )
            for sid, stats in sorted(service_stats.items())
        ],
    )
