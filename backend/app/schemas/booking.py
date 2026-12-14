from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field
from app.models.enums import BookingStatus


class BookingCreate(BaseModel):
    customer_id: int = Field(..., description="ID of the customer being booked")
    staff_id: int = Field(..., description="ID of the staff member delivering the service")
    service_id: int = Field(..., description="ID of the requested clinic service")
    start_time: datetime = Field(..., description="Desired appointment start time (ISO 8601)")
    created_by: Optional[int] = Field(None, description="User ID of whoever created the booking (Admin/Staff/Customer)")


class BookingReschedule(BaseModel):
    new_start_time: datetime = Field(..., description="Target new appointment start time (ISO 8601)")
    requested_by: Optional[int] = Field(None, description="User ID requesting the reschedule")


class BookingResponse(BaseModel):
    id: int
    customer_id: int
    customer_name: Optional[str] = None
    staff_id: int
    staff_name: Optional[str] = None
    service_id: int
    service_name: Optional[str] = None
    service_duration_minutes: Optional[int] = None
    start_time: datetime
    end_time: datetime
    status: BookingStatus
    created_at: datetime
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    cancelled_by: Optional[int] = None

    # Turnaround & Back-to-Back doctor break fields
    is_back_to_back: bool = Field(False, description="True if this appointment starts immediately when preceding booking ends")
    doctor_break_needed: bool = Field(False, description="True if a 5-minute doctor rest/sanitization break is required")
    doctor_break_notice: Optional[str] = Field(None, description="Explanatory notification message for the patient")
    estimated_start_time: Optional[datetime] = Field(None, description="Expected consultation start time after doctor break")

    reminder_message: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class BookingCompleteResponse(BaseModel):
    booking_id: int
    status: BookingStatus
    completed_at: datetime
    actual_duration_minutes: Optional[int] = None
    next_booking_id: Optional[int] = None
    next_patient_notified: bool = False
    break_notice: Optional[str] = None
