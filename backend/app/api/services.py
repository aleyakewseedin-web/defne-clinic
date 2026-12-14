from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.auth import any_user, admin_only, staff_or_admin
from app.core.database import get_db
from app.models import Service, Staff
from app.schemas.service import ServiceCreate, ServiceUpdate, ServiceResponse

router = APIRouter(prefix="/services", tags=["Services"])


@router.get("", response_model=List[ServiceResponse])
def list_services(active_only: bool = True, db: Session = Depends(get_db), _user=Depends(any_user)):
    """List clinic services. By default returns only active offerings (FR-2.1)."""
    query = db.query(Service)
    if active_only:
        query = query.filter(Service.active == True)
    return query.all()


@router.get("/{service_id}", response_model=ServiceResponse)
def get_service(service_id: int, db: Session = Depends(get_db), _user=Depends(any_user)):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
    return service


@router.post("", response_model=ServiceResponse, status_code=status.HTTP_201_CREATED)
def create_service(payload: ServiceCreate, db: Session = Depends(get_db), _user=Depends(admin_only)):
    """Administrator creates a new clinic service (FR-2.1)."""
    existing = db.query(Service).filter(Service.name == payload.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Service with this name already exists")

    service = Service(
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        active=payload.active
    )

    if payload.staff_ids:
        staff_members = db.query(Staff).filter(Staff.id.in_(payload.staff_ids)).all()
        service.staff_members.extend(staff_members)

    db.add(service)
    db.commit()
    db.refresh(service)
    return service


@router.patch("/{service_id}", response_model=ServiceResponse)
def update_service(service_id: int, payload: ServiceUpdate, db: Session = Depends(get_db), _user=Depends(admin_only)):
    """
    Administrator modifies or deactivates a service (FR-2.1, FR-2.6).
    Deactivating or changing duration applies to subsequent bookings only.
    """
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")

    if payload.name is not None:
        service.name = payload.name
    if payload.duration_minutes is not None:
        service.duration_minutes = payload.duration_minutes
    if payload.active is not None:
        service.active = payload.active
    if payload.staff_ids is not None:
        staff_members = db.query(Staff).filter(Staff.id.in_(payload.staff_ids)).all()
        service.staff_members = staff_members

    db.commit()
    db.refresh(service)
    return service
