from datetime import datetime
from typing import Optional
from sqlalchemy.orm import Session

from app.models import LeaveBlock, OpeningHours, StaffAvailability


class ScheduleRepository:
    """Opening hours, staff working hours and leave (FR-2.2 to FR-2.5)."""

    def __init__(self, db: Session):
        self.db = db

    def get_opening_hours(self, weekday: int) -> Optional[OpeningHours]:
        return self.db.query(OpeningHours).filter(OpeningHours.weekday == weekday).first()

    def get_staff_availability(self, staff_id: int, weekday: int) -> Optional[StaffAvailability]:
        return self.db.query(StaffAvailability).filter(
            StaffAvailability.staff_id == staff_id,
            StaffAvailability.weekday == weekday,
        ).first()

    def find_leave_clash(self, staff_id: int, start: datetime, end: datetime) -> Optional[LeaveBlock]:
        """A leave block that overlaps the half-open interval [start, end)."""
        return self.db.query(LeaveBlock).filter(
            LeaveBlock.staff_id == staff_id,
            LeaveBlock.start_time < end,
            LeaveBlock.end_time > start,
        ).first()
