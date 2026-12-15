from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import any_user, admin_only
from app.core.database import get_db
from app.repositories import ServiceRepository
from app.schemas.service import ServiceCreate, ServiceUpdate, ServiceResponse

router = APIRouter(prefix="/services", tags=["Services"])


@router.get("", response_model=List[ServiceResponse])
def list_services(active_only: bool = True, db: Session = Depends(get_db), _user=Depends(any_user)):
    """List clinic services. By default returns only active offerings (FR-2.1)."""
    return ServiceRepository(db).list(active_only=active_only)


@router.get("/{service_id}", response_model=ServiceResponse)
def get_service(service_id: int, db: Session = Depends(get_db), _user=Depends(any_user)):
    service = ServiceRepository(db).get(service_id)
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
    return service


@router.post("", response_model=ServiceResponse, status_code=status.HTTP_201_CREATED)
def create_service(payload: ServiceCreate, db: Session = Depends(get_db), _admin=Depends(admin_only)):
    """Administrator creates a new clinic service (FR-2.1)."""
    services = ServiceRepository(db)
    if services.get_by_name(payload.name):
        raise HTTPException(status_code=400, detail="Service with this name already exists")
    return services.create(
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        active=payload.active,
        staff_ids=payload.staff_ids,
    )


@router.patch("/{service_id}", response_model=ServiceResponse)
def update_service(service_id: int, payload: ServiceUpdate, db: Session = Depends(get_db), _admin=Depends(admin_only)):
    """
    Administrator modifies or deactivates a service (FR-2.1, FR-2.6).
    Deactivating or changing duration applies to subsequent bookings only.
    """
    services = ServiceRepository(db)
    service = services.get(service_id)
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
    return services.update(
        service,
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        active=payload.active,
        staff_ids=payload.staff_ids,
    )