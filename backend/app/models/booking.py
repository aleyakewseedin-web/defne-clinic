from datetime import datetime
from sqlalchemy import (
    Column, Integer, DateTime, Enum as SQLEnum, ForeignKey, Index
)
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.models.base import utc_now
from app.models.enums import BookingStatus


class Booking(Base):
    __tablename__ = "bookings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    staff_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    service_id = Column(Integer, ForeignKey("services.id", ondelete="RESTRICT"), nullable=False, index=True)

    # Half-open interval: [start_time, end_time)
    start_time = Column(DateTime, nullable=False, index=True)
    end_time = Column(DateTime, nullable=False, index=True)
    status = Column(SQLEnum(BookingStatus), default=BookingStatus.CONFIRMED, nullable=False, index=True)
    
    created_at = Column(DateTime, default=utc_now, nullable=False)
    created_by = Column(Integer, nullable=False)
    cancelled_by = Column(Integer, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    customer = relationship("Customer", back_populates="bookings", foreign_keys=[customer_id])
    staff = relationship("Staff", back_populates="delivered_bookings", foreign_keys=[staff_id])
    service = relationship("Service", back_populates="bookings")
    reminder = relationship("Reminder", back_populates="booking", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_bookings_staff_time_overlap", "staff_id", "start_time", "end_time", "status"),
    )

    def confirm(self):
        self.status = BookingStatus.CONFIRMED

    def complete(self):
        self.status = BookingStatus.COMPLETED
        self.completed_at = utc_now()

    def reschedule(self, new_start: datetime, new_end: datetime):
        self.start_time = new_start
        self.end_time = new_end

    def cancel(self, cancelled_by_id: int):
        self.status = BookingStatus.CANCELLED
        self.cancelled_by = cancelled_by_id
        self.cancelled_at = utc_now()
