from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.auth import any_user, admin_only
from app.models import User, Staff, AuditEvent
from app.schemas.user import UserResponse, ProfileUpdate, StaffPublic

from app.core.database import get_db
from app.models.enums import Role
from app.schemas.user import UserResponse, ProfileUpdate

router = APIRouter(prefix="/users", tags=["Users & Profiles"])


@router.get("", response_model=List[UserResponse])
def list_users(
    role: Optional[Role] = Query(default=None, description="Filter accounts by role"),
    db: Session = Depends(get_db), _admin: User = Depends(admin_only)
):
    """List seeded or registered clinic accounts (FR-1.1, FR-1.2)."""
    query = db.query(User)
    if role is not None:
        query = query.filter(User.role == role)
    return query.order_by(User.id.asc()).all()

@router.get("/staff", response_model=List[StaffPublic])
def list_staff_directory(db: Session = Depends(get_db), _user: User = Depends(any_user)):
    staff = db.query(Staff).order_by(Staff.id.asc()).all()
    return [StaffPublic(id=s.id, display_name=s.display_name or s.name,
                        service_ids=[sv.id for sv in s.services]) for s in staff]


def _ensure_self_or_admin(current: User, user_id: int) -> None:
    if current.id != user_id and current.role != Role.ADMINISTRATOR:
        raise HTTPException(status_code=404, detail="User not found")

@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: int, db: Session = Depends(get_db), current: User = Depends(any_user)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    _ensure_self_or_admin(current, user_id)
    return user


@router.patch("/{user_id}/profile", response_model=UserResponse)
def update_customer_profile(user_id: int, payload: ProfileUpdate, db: Session = Depends(get_db),current: User = Depends(any_user),):
    """Update customer profile and strictly logistical notes (FR-1.3, NFR-10)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    _ensure_self_or_admin(current, user_id)

    if payload.email is not None and payload.email != user.email:
        clash = db.query(User).filter(User.email == payload.email, User.id != user_id).first()
        if clash:
            raise HTTPException(status_code=400, detail="Email address is already in use")
        user.email = payload.email

    if payload.name is not None:
        user.name = payload.name
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.notes is not None:
        user.notes = payload.notes

    audit = AuditEvent(
        actor_id=user.id,
        action="PROFILE_UPDATED",
        target_entity="User",
        target_id=user.id,
        details="Updated profile details"
    )
    db.add(audit)
    db.commit()
    db.refresh(user)
    return user
