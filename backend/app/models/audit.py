from sqlalchemy import Column, Integer, String, Text, DateTime
from app.core.database import Base
from app.models.base import utc_now


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    actor_id = Column(Integer, nullable=False, index=True)
    action = Column(String(100), nullable=False)
    target_entity = Column(String(100), nullable=False)
    target_id = Column(Integer, nullable=False, index=True)
    timestamp = Column(DateTime, default=utc_now, nullable=False, index=True)
    details = Column(Text, nullable=True)
