from typing import List, Optional
from pydantic import BaseModel, Field, ConfigDict


class ServiceBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=150, examples=["General Nurse Consultation"])
    duration_minutes: int = Field(..., gt=0, le=480, examples=[30], description="Fixed procedure duration in minutes")
    active: bool = Field(default=True, description="Active status for future bookings (FR-2.6)")


class ServiceCreate(ServiceBase):
    staff_ids: Optional[List[int]] = Field(default=None, description="Optional list of staff IDs who deliver this service")


class ServiceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    duration_minutes: Optional[int] = Field(default=None, gt=0, le=480)
    active: Optional[bool] = Field(default=None)
    staff_ids: Optional[List[int]] = Field(default=None)


class StaffSummary(BaseModel):
    id: int
    name: str
    display_name: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)


class ServiceResponse(ServiceBase):
    id: int
    staff_members: List[StaffSummary] = []

    model_config = ConfigDict(from_attributes=True)
