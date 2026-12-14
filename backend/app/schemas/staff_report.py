from datetime import date, datetime, time
from typing import List, Optional
from pydantic import BaseModel
from app.models.enums import BookingStatus, QueueStatus


class DayViewBookingItem(BaseModel):
    booking_id: int
    customer_id: int
    customer_name: str
    customer_phone: Optional[str] = None
    customer_notes: Optional[str] = None
    service_id: int
    service_name: str
    duration_minutes: int
    start_time: datetime
    end_time: datetime
    status: BookingStatus
    completed_at: Optional[datetime] = None
    is_back_to_back: bool = False
    doctor_break_notice: Optional[str] = None


class DayViewLeaveItem(BaseModel):
    id: int
    start_time: datetime
    end_time: datetime
    reason: Optional[str] = None


class DayViewQueueItem(BaseModel):
    id: int
    queue_number: int
    patient_name: str
    status: QueueStatus
    registered_at: datetime
    in_service_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class StaffDayViewResponse(BaseModel):
    staff_id: int
    staff_name: str
    visit_date: date
    is_clinic_closed: bool
    clinic_open: Optional[time] = None
    clinic_close: Optional[time] = None
    staff_works_today: bool
    staff_start: Optional[time] = None
    staff_end: Optional[time] = None
    leave_blocks: List[DayViewLeaveItem] = []
    bookings: List[DayViewBookingItem] = []
    walk_in_queue: List[DayViewQueueItem] = []
    floor_suggestion: Optional[str] = None


class ServiceReportItem(BaseModel):
    service_id: int
    service_name: str
    total_bookings: int
    completed: int
    confirmed: int
    cancelled: int
    no_show: int


class BookingReportResponse(BaseModel):
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    total_bookings: int
    confirmed: int
    completed: int
    cancelled: int
    no_show: int
    walk_ins_total: int
    walk_ins_waiting: int
    walk_ins_in_service: int
    walk_ins_done: int
    walk_ins_left: int
    by_service: List[ServiceReportItem] = []
