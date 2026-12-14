from datetime import time, datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


class OpeningHoursBase(BaseModel):
    weekday: int = Field(..., ge=0, le=6, description="0=Monday, 6=Sunday")
    open_time: time = Field(..., examples=["09:00:00"])
    close_time: time = Field(..., examples=["17:00:00"])
    is_day_closed: bool = Field(default=False)


class OpeningHoursUpdate(BaseModel):
    open_time: Optional[time] = None
    close_time: Optional[time] = None
    is_day_closed: Optional[bool] = None


class OpeningHoursResponse(OpeningHoursBase):
    id: int
    model_config = ConfigDict(from_attributes=True)


class StaffAvailabilityResponse(BaseModel):
    id: int
    staff_id: int
    weekday: int
    start_time: time
    end_time: time
    model_config = ConfigDict(from_attributes=True)


class LeaveBlockCreate(BaseModel):
    staff_id: int
    start_time: datetime
    end_time: datetime
    reason: Optional[str] = Field(default=None, max_length=255)


class LeaveBlockResponse(BaseModel):
    id: int
    staff_id: int
    start_time: datetime
    end_time: datetime
    reason: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)
