from datetime import date, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from app.core.auth import any_user
from app.core.database import get_db
from app.models import Service
from app.schemas.slot import SlotResponse
from app.services.slot_engine import calculate_free_slots
from app.models.user import Staff

router = APIRouter(prefix="/slots", tags=["Slot Search"])
MAX_RANGE_DAYS = 14
MAX_ADVANCE_DAYS = 180 

@router.get("/search", response_model=List[SlotResponse])
def search_slots(
    service_id: int = Query(..., description="ID of the service to book"),
    visit_date: date = Query(..., alias="date", description="Date to search, or first date of a range (YYYY-MM-DD)"),
    end_date: Optional[date] = Query(default=None, alias="end_date", description="Last date of a range, inclusive. Omit to search one day only. Max range is 14 days."),
    staff_id: Optional[int] = Query(default=None, description="Optional staff member ID filter"),
    buffer_minutes: int = Query(default=0, ge=0, le=60, description="Turnaround break between slots in minutes"),
    db: Session = Depends(get_db), _user=Depends(any_user),

):

    """
    Search free slots by service, date (or date range) and optionally staff member (FR-3.1, FR-3.2).
    Only returns free intervals within clinic opening hours and staff working hours,
    outside leave blocks, and not overlapping existing confirmed bookings.
    Supports optional turnaround buffer (e.g. 10 mins) between consecutive bookings.
    """
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
    if not service.active:
        raise HTTPException(status_code=400, detail="Service is inactive and cannot be booked")

    today = date.today()
    if visit_date < today:
        raise HTTPException(status_code=400, detail="Please choose today or a future date")
    if visit_date > today + timedelta(days=MAX_ADVANCE_DAYS):
        raise HTTPException(status_code=400, detail=f"Bookings can only be made up to {MAX_ADVANCE_DAYS} days ahead")

    if staff_id is not None:
        staff = db.query(Staff).filter(Staff.id == staff_id).first()
        if not staff:
            raise HTTPException(status_code=404, detail="Staff member not found")
        if service not in staff.services:
            raise HTTPException(status_code=400, detail="That staff member does not deliver this service")

    last_day = end_date or visit_date
    if last_day < visit_date:
        raise HTTPException(status_code=400, detail="End date cannot be before the start date")
    if (last_day - visit_date).days >= MAX_RANGE_DAYS:
        raise HTTPException(status_code=400, detail=f"Date range cannot exceed {MAX_RANGE_DAYS} days")


    slots = []
    day = visit_date
    while day <= last_day:
        slots.extend(calculate_free_slots(
            db=db,
            service_id=service_id,
            target_date=day,
            staff_id=staff_id,
            buffer_minutes=buffer_minutes,
        ))
        day += timedelta(days=1)
    return slots
