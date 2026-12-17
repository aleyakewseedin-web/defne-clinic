from datetime import time
from typing import Optional
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models import AuditEvent, Booking, Customer, QueueEntry, Service, Staff, StaffAvailability, User
from app.models.enums import Role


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

    # ---- administrator account management ----

    def list_all(self, role: Optional[Role] = None) -> list[User]:
        query = self.db.query(User)
        if role is not None:
            query = query.filter(User.role == role)
        return query.order_by(User.id.asc()).all()

    def get(self, user_id: int) -> Optional[User]:
        return self.db.query(User).filter(User.id == user_id).first()

    def email_taken(self, email: str, except_id: Optional[int] = None) -> bool:
        query = self.db.query(User).filter(User.email == email)
        if except_id is not None:
            query = query.filter(User.id != except_id)
        return query.first() is not None

    def create_account(self, *, name: str, email: str, password: str, role: Role,
                       phone: Optional[str] = None, display_name: Optional[str] = None) -> User:
        """Add a patient or staff account. New staff work Monday to Friday 09:00-17:00 until changed."""
        if role == Role.STAFF:
            user: User = Staff(name=name, email=email, role=Role.STAFF, phone=phone,
                               display_name=display_name or name,
                               password_hash=get_password_hash(password))
        else:
            user = Customer(name=name, email=email, role=Role.CUSTOMER, phone=phone,
                            password_hash=get_password_hash(password))
        self.db.add(user)
        self.db.flush()
        if role == Role.STAFF:
            for weekday in range(5):
                self.db.add(StaffAvailability(staff_id=user.id, weekday=weekday,
                                              start_time=time(9, 0), end_time=time(17, 0)))
        return user

    def has_history(self, user: User) -> bool:
        """True when the account appears in bookings, the walk-in queue or the audit trail."""
        if self.db.query(Booking).filter((Booking.customer_id == user.id) | (Booking.staff_id == user.id)).first():
            return True
        if self.db.query(QueueEntry).filter((QueueEntry.customer_id == user.id) | (QueueEntry.staff_id == user.id)).first():
            return True
        return self.db.query(AuditEvent).filter(AuditEvent.actor_id == user.id).first() is not None

    def delete(self, user: User) -> None:
        self.db.delete(user)
