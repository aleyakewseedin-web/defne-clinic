from datetime import date, datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field
from app.models.enums import QueueStatus


class QueueCreate(BaseModel):
    patient_name: str = Field(..., min_length=2, max_length=150, description="Walk-in visitor name")
    customer_id: Optional[int] = Field(default=None, description="Optional linked customer profile ID")
    staff_id: Optional[int] = Field(default=None, description="Optional assigned staff member ID")
    day: Optional[date] = Field(default=None, description="Queue date (defaults to today)")
    registered_by: Optional[int] = Field(default=None, description="Staff/Admin user ID registering the walk-in")


class QueueTransition(BaseModel):
    next_status: QueueStatus = Field(..., description="Target queue status (InService, Done, or Left)")
    staff_id: Optional[int] = Field(default=None, description="Staff member calling or serving the walk-in")
    actor_id: Optional[int] = Field(default=None, description="User ID performing the transition")


class QueueEntryResponse(BaseModel):
    id: int
    day: date
    queue_number: int
    status: QueueStatus
    patient_name: str
    customer_id: Optional[int] = None
    staff_id: Optional[int] = None
    staff_name: Optional[str] = None
    registered_at: datetime
    in_service_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
