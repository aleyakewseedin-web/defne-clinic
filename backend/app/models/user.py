from sqlalchemy import Column, Integer, String, Text, DateTime, Enum as SQLEnum
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.models.base import utc_now
from app.models.enums import Role
from app.models.service import staff_services


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(150), nullable=False)
    email = Column(String(150), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(SQLEnum(Role), nullable=False, default=Role.CUSTOMER)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    # Subclass specific attributes (Single Table Inheritance)
    phone = Column(String(50), nullable=True)          # Customer
    notes = Column(Text, nullable=True)               # Customer logistical notes (NFR-10)
    display_name = Column(String(150), nullable=True)  # Staff

    __mapper_args__ = {
        "polymorphic_on": role,
        "polymorphic_identity": None
    }

    def login(self) -> bool:
        return True


class Customer(User):
    __mapper_args__ = {"polymorphic_identity": Role.CUSTOMER}

    bookings = relationship("Booking", back_populates="customer", foreign_keys="Booking.customer_id", cascade="all, delete-orphan")
    queue_entries = relationship("QueueEntry", back_populates="customer", foreign_keys="QueueEntry.customer_id")
    reminders = relationship("Reminder", back_populates="customer", foreign_keys="Reminder.customer_id", cascade="all, delete-orphan")

    def update_profile(self, name: str, phone: str, email: str, notes: str = None):
        self.name = name
        self.phone = phone
        self.email = email
        if notes is not None:
            self.notes = notes

    def search_slots(self):
        pass

    def book(self):
        pass

    def reschedule(self):
        pass

    def cancel(self):
        pass


class Staff(User):
    __mapper_args__ = {"polymorphic_identity": Role.STAFF}

    availabilities = relationship("StaffAvailability", back_populates="staff", cascade="all, delete-orphan")
    leave_blocks = relationship("LeaveBlock", back_populates="staff", cascade="all, delete-orphan")
    services = relationship("Service", secondary=staff_services, back_populates="staff_members")
    delivered_bookings = relationship("Booking", back_populates="staff", foreign_keys="Booking.staff_id")
    served_queue = relationship("QueueEntry", back_populates="staff", foreign_keys="QueueEntry.staff_id")

    def view_day(self):
        pass

    def register_walk_in(self):
        pass

    def update_queue_status(self):
        pass

    def block_leave(self):
        pass


class Administrator(User):
    __mapper_args__ = {"polymorphic_identity": Role.ADMINISTRATOR}

    def manage_services(self):
        pass

    def manage_profiles(self):
        pass

    def run_report(self):
        pass
