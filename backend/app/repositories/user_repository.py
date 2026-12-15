from typing import Optional
from sqlalchemy.orm import Session

from app.models import Customer, Service, Staff


class UserRepository:
    """Lookups of customers and staff members."""

    def __init__(self, db: Session):
        self.db = db

    def get_customer(self, customer_id: int) -> Optional[Customer]:
        return self.db.query(Customer).filter(Customer.id == customer_id).first()

    def get_staff(self, staff_id: int) -> Optional[Staff]:
        return self.db.query(Staff).filter(Staff.id == staff_id).first()

    @staticmethod
    def staff_delivers(staff: Staff, service: Service) -> bool:
        """True when this staff member is assigned to deliver the service."""
        return service in staff.services
