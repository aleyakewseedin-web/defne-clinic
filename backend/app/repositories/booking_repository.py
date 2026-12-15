from datetime import date, datetime, time
from typing import List, Optional
from sqlalchemy.orm import Session

from app.models import Booking, Reminder
from app.models.enums import BookingStatus


class BookingRepository:
    """Appointments and their reminders. All intervals are half-open: [start, end)."""

    def __init__(self, db: Session):
        self.db = db

    # ---- reading ---------------------------------------------------------
    def get(self, booking_id: int) -> Optional[Booking]:
        return self.db.query(Booking).filter(Booking.id == booking_id).first()

    def search(self, customer_id: Optional[int] = None, staff_id: Optional[int] = None,
               status: Optional[BookingStatus] = None,
               visit_date: Optional[date] = None) -> List[Booking]:
        """Bookings filtered by customer, staff, status or day, earliest first."""
        query = self.db.query(Booking)
        if customer_id is not None:
            query = query.filter(Booking.customer_id == customer_id)
        if staff_id is not None:
            query = query.filter(Booking.staff_id == staff_id)
        if status is not None:
            query = query.filter(Booking.status == status)
        if visit_date is not None:
            query = query.filter(
                Booking.start_time >= datetime.combine(visit_date, time.min),
                Booking.start_time <= datetime.combine(visit_date, time.max),
            )
        return query.order_by(Booking.start_time.asc()).all()

    # ---- conflict checks (FR-4.1) -----------------------------------------
    def find_staff_clash(self, staff_id: int, start: datetime, end: datetime,
                         exclude_id: Optional[int] = None) -> Optional[Booking]:
        """A confirmed booking for this staff member that overlaps [start, end)."""
        query = self.db.query(Booking).filter(
            Booking.staff_id == staff_id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time < end,
            Booking.end_time > start,
        )
        if exclude_id is not None:
            query = query.filter(Booking.id != exclude_id)
        return query.first()

    def find_customer_clash(self, customer_id: int, start: datetime, end: datetime) -> Optional[Booking]:
        """A confirmed booking for this customer that overlaps [start, end)."""
        return self.db.query(Booking).filter(
            Booking.customer_id == customer_id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time < end,
            Booking.end_time > start,
        ).first()

    def find_ending_at(self, staff_id: int, moment: datetime,
                       exclude_id: Optional[int] = None) -> Optional[Booking]:
        """The confirmed booking that ends exactly when the next one starts (back-to-back)."""
        query = self.db.query(Booking).filter(
            Booking.staff_id == staff_id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.end_time == moment,
        )
        if exclude_id is not None:
            query = query.filter(Booking.id != exclude_id)
        return query.first()

    def find_next_confirmed(self, staff_id: int, not_before: datetime, day_end: datetime,
                            exclude_id: int) -> Optional[Booking]:
        """The staff member's next confirmed booking later the same day."""
        return self.db.query(Booking).filter(
            Booking.staff_id == staff_id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time >= not_before,
            Booking.start_time <= day_end,
            Booking.id != exclude_id,
        ).order_by(Booking.start_time.asc()).first()

    # ---- writing ----------------------------------------------------------
    def add(self, booking: Booking) -> Booking:
        """Stage a new booking and give it an id. Call commit() to save."""
        self.db.add(booking)
        self.db.flush()
        return booking

    def add_reminder(self, reminder: Reminder) -> Reminder:
        self.db.add(reminder)
        return reminder

    def commit(self) -> None:
        self.db.commit()

    def rollback(self) -> None:
        self.db.rollback()

    def refresh(self, booking: Booking) -> Booking:
        self.db.refresh(booking)
        return booking
