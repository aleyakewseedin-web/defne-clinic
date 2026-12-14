from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.auth import any_user, admin_only, staff_or_admin
from app.models import OpeningHours, LeaveBlock, Staff, User   # add User
from app.models.enums import Role

from app.core.database import get_db
from app.models import OpeningHours, LeaveBlock, Staff
from app.schemas.schedule import (
    OpeningHoursResponse, OpeningHoursUpdate,
    LeaveBlockCreate, LeaveBlockResponse
)

router = APIRouter(prefix="/schedule", tags=["Clinic Schedule & Availability"])


@router.get("/opening-hours", response_model=List[OpeningHoursResponse])
def get_opening_hours(db: Session = Depends(get_db),_user=Depends(any_user)):
    """View clinic opening hours for all weekdays (FR-2.2)."""
    return db.query(OpeningHours).order_by(OpeningHours.weekday).all()


@router.put("/opening-hours/{weekday}", response_model=OpeningHoursResponse)
def update_opening_hours(weekday: int, payload: OpeningHoursUpdate, db: Session = Depends(get_db), _user=Depends(admin_only)):
    """Administrator configures clinic opening hours or opens/closes a day (FR-2.2, FR-2.5)."""
    hours = db.query(OpeningHours).filter(OpeningHours.weekday == weekday).first()
    if not hours:
        raise HTTPException(status_code=404, detail="Opening hours for this weekday not found")

    if payload.open_time is not None:
        hours.open_time = payload.open_time
    if payload.close_time is not None:
        hours.close_time = payload.close_time
    if payload.is_day_closed is not None:
        hours.is_day_closed = payload.is_day_closed

    db.commit()
    db.refresh(hours)
    return hours


@router.post("/leave-blocks", response_model=LeaveBlockResponse, status_code=status.HTTP_201_CREATED)
def create_leave_block(payload: LeaveBlockCreate, db: Session = Depends(get_db), _user=Depends(staff_or_admin)):
    """Staff or Administrator schedules a day off or leave block (FR-2.4)."""
    staff = db.query(Staff).filter(Staff.id == payload.staff_id).first()
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    if payload.start_time >= payload.end_time:
        raise HTTPException(status_code=400, detail="Leave start time must be before end time")

    leave = LeaveBlock(
        staff_id=payload.staff_id,
        start_time=payload.start_time,
        end_time=payload.end_time,
        reason=payload.reason
    )
    db.add(leave)
    db.commit()
    db.refresh(leave)
    return leave


@router.get("/leave-blocks", response_model=List[LeaveBlockResponse])
def list_leave_blocks(staff_id: Optional[int] = None, db: Session = Depends(get_db), current: User = Depends(staff_or_admin)):
    """List staff leave blocks (FR-2.4)."""
    if current.role == Role.STAFF:
        if staff_id is not None and staff_id != current.id:
            raise HTTPException(status_code=403, detail="You can only view your own leave")
        staff_id = current.id
    query = db.query(LeaveBlock)
    if staff_id:
        query = query.filter(LeaveBlock.staff_id == staff_id)
    return query.order_by(LeaveBlock.start_time).all()
