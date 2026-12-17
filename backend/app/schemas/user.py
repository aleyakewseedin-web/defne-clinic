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
    """What any signed-in user may know about a staff member: no contact details."""
    id: int
    display_name: str
    service_ids: list[int] = Field(default_factory=list)


class AccountCreate(BaseModel):
    """An administrator adds a patient or staff account."""
    name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=6, max_length=100)
    role: Role
    phone: Optional[str] = Field(default=None, max_length=50)
    display_name: Optional[str] = Field(default=None, max_length=150, description="Staff only: the name patients see")


class AccountUpdate(BaseModel):
    """An administrator edits any account. The password is changed only when one is sent."""
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=50)
    display_name: Optional[str] = Field(default=None, max_length=150)
    password: Optional[str] = Field(default=None, min_length=6, max_length=100)
