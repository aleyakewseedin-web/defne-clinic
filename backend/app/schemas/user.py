from typing import Optional
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from app.models.enums import Role


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: Role
    phone: Optional[str] = None
    notes: Optional[str] = None
    display_name: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=50)
    email: Optional[EmailStr] = None
    # Strictly logistical visit notes (FR-1.3, NFR-10)
    notes: Optional[str] = Field(default=None, max_length=500, description="Logistical notes only (e.g. wheelchair access, language preference). Do not enter medical symptoms.")

class StaffPublic(BaseModel):
    id: int
    display_name: str
    service_ids: list[int] = Field(default_factory=list)