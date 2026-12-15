from typing import List, Optional
from sqlalchemy.orm import Session

from app.models import Service, Staff


class ServiceRepository:
    """The clinic's service catalogue (FR-2.1)."""

    def __init__(self, db: Session):
        self.db = db

    def list(self, active_only: bool = True) -> List[Service]:
        query = self.db.query(Service)
        if active_only:
            query = query.filter(Service.active == True)  # noqa: E712 (SQLAlchemy needs ==)
        return query.all()

    def get(self, service_id: int) -> Optional[Service]:
        return self.db.query(Service).filter(Service.id == service_id).first()

    def get_by_name(self, name: str) -> Optional[Service]:
        return self.db.query(Service).filter(Service.name == name).first()

    def _staff(self, staff_ids: List[int]) -> List[Staff]:
        return self.db.query(Staff).filter(Staff.id.in_(staff_ids)).all()

    def create(self, name: str, duration_minutes: int, active: bool = True,
               staff_ids: Optional[List[int]] = None) -> Service:
        service = Service(name=name, duration_minutes=duration_minutes, active=active)
        if staff_ids:
            service.staff_members.extend(self._staff(staff_ids))
        self.db.add(service)
        self.db.commit()
        self.db.refresh(service)
        return service

    def update(self, service: Service, name: Optional[str] = None,
               duration_minutes: Optional[int] = None, active: Optional[bool] = None,
               staff_ids: Optional[List[int]] = None) -> Service:
        """Change only the fields that are given. Existing bookings are not touched (FR-2.6)."""
        if name is not None:
            service.name = name
        if duration_minutes is not None:
            service.duration_minutes = duration_minutes
        if active is not None:
            service.active = active
        if staff_ids is not None:
            service.staff_members = self._staff(staff_ids)
        self.db.commit()
        self.db.refresh(service)
        return service
