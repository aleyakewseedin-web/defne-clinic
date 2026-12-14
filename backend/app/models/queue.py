from datetime import date, datetime
from sqlalchemy import Column, Integer, String, Date, DateTime, Enum as SQLEnum, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.models.base import utc_now
from app.models.enums import QueueStatus


class QueueEntry(Base):
    __tablename__ = "queue_entries"

    id = Column(Integer, primary_key=True, autoincrement=True)
    day = Column(Date, default=date.today, nullable=False, index=True)
    queue_number = Column(Integer, nullable=False)
    status = Column(SQLEnum(QueueStatus), default=QueueStatus.WAITING, nullable=False, index=True)
    
    patient_name = Column(String(150), nullable=False)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    staff_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    registered_at = Column(DateTime, default=utc_now, nullable=False)
    in_service_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    customer = relationship("Customer", back_populates="queue_entries", foreign_keys=[customer_id])
    staff = relationship("Staff", back_populates="served_queue", foreign_keys=[staff_id])

    __table_args__ = (
        UniqueConstraint("day", "queue_number", name="uq_queue_day_number"),
    )

    def advance(self, next_status: QueueStatus):
        self.status = next_status
        if next_status == QueueStatus.INSERVICE:
            self.in_service_at = utc_now()
        elif next_status in (QueueStatus.DONE, QueueStatus.LEFT):
            self.completed_at = utc_now()
