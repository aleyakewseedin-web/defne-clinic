from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.auth import any_user, admin_only
from app.core.database import get_db
from app.core.security import get_password_hash
from app.models import User, Staff, AuditEvent
from app.models.enums import Role
from app.repositories import AuditRepository, UserRepository
from app.schemas.user import AccountCreate, AccountUpdate, UserResponse, ProfileUpdate, StaffPublic

router = APIRouter(prefix="/users", tags=["Users & Profiles"])


@router.get("", response_model=List[UserResponse])
def list_users(
    role: Optional[Role] = Query(default=None, description="Filter accounts by role"),
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    """List clinic accounts with full profiles. Administrator only (FR-1.1, FR-1.2, NFR-10)."""
    query = db.query(User)
    if role is not None:
        query = query.filter(User.role == role)
    return query.order_by(User.id.asc()).all()


@router.get("/staff", response_model=List[StaffPublic])
def list_staff_directory(db: Session = Depends(get_db), _user: User = Depends(any_user)):
    """Minimal staff directory (id and display name only) for choosing who to book with."""
    staff = db.query(Staff).order_by(Staff.id.asc()).all()
    return [
        StaffPublic(id=s.id, display_name=s.display_name or s.name, service_ids=[sv.id for sv in s.services])
        for s in staff
    ]


def _ensure_self_or_admin(current: User, user_id: int) -> None:
    if current.id != user_id and current.role != Role.ADMINISTRATOR:
        # 404 rather than 403 so account ids cannot be probed
        raise HTTPException(status_code=404, detail="User not found")


@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: int, db: Session = Depends(get_db), current: User = Depends(any_user)):
    _ensure_self_or_admin(current, user_id)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.patch("/{user_id}/profile", response_model=UserResponse)
def update_customer_profile(
    user_id: int,
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current: User = Depends(any_user),
):
    """Update a profile and strictly logistical notes (FR-1.3, NFR-10). Own profile, or any as Administrator."""
    _ensure_self_or_admin(current, user_id)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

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
        actor_id=current.id,
        action="PROFILE_UPDATED",
        target_entity="User",
        target_id=user.id,
        details="Updated profile details"
    )
    db.add(audit)
    db.commit()
    db.refresh(user)
    return user


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_account(
    payload: AccountCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    """Administrator adds a patient or staff account (FR-1.1)."""
    if payload.role not in (Role.CUSTOMER, Role.STAFF):
        raise HTTPException(status_code=400, detail="Only patient and staff accounts can be created here")
    users = UserRepository(db)
    if users.email_taken(payload.email):
        raise HTTPException(status_code=400, detail="Email address is already in use")
    user = users.create_account(
        name=payload.name, email=payload.email, password=payload.password, role=payload.role,
        phone=payload.phone, display_name=payload.display_name,
    )
    AuditRepository(db).record(admin.id, "ACCOUNT_CREATED", "User", user.id, f"Created {payload.role.value} account")
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}/account", response_model=UserResponse)
def update_account(
    user_id: int,
    payload: AccountUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    """Administrator edits any account's details, or resets its password."""
    users = UserRepository(db)
    user = users.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.email is not None and payload.email != user.email:
        if users.email_taken(payload.email, except_id=user_id):
            raise HTTPException(status_code=400, detail="Email address is already in use")
        user.email = payload.email
    if payload.name is not None:
        user.name = payload.name
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.display_name is not None:
        user.display_name = payload.display_name
    if payload.password is not None:
        user.password_hash = get_password_hash(payload.password)
    AuditRepository(db).record(admin.id, "ACCOUNT_UPDATED", "User", user.id, "Administrator edited account")
    db.commit()
    db.refresh(user)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    """Remove a patient or staff account. Accounts that appear in bookings, the queue or the
    audit trail cannot be removed, so the clinic's records stay intact."""
    users = UserRepository(db)
    user = users.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id or user.role == Role.ADMINISTRATOR:
        raise HTTPException(status_code=400, detail="Administrator accounts cannot be removed here")
    if users.has_history(user):
        raise HTTPException(
            status_code=409,
            detail="This account has bookings or visit history and cannot be removed.",
        )
    users.delete(user)
    AuditRepository(db).record(admin.id, "ACCOUNT_DELETED", "User", user_id, f"Removed {user.role.value} account")
    db.commit()
