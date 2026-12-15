from typing import Optional
from sqlalchemy.orm import Session

from app.models import AuditEvent


class AuditRepository:
    """Who did what, and when (NFR-8)."""

    def __init__(self, db: Session):
        self.db = db

    def record(self, actor_id: int, action: str, target_entity: str, target_id: int,
               details: Optional[str] = None) -> AuditEvent:
        """Stage an audit row. It is saved with the caller's transaction (no commit here)."""
        event = AuditEvent(
            actor_id=actor_id,
            action=action,
            target_entity=target_entity,
            target_id=target_id,
            details=details,
        )
        self.db.add(event)
        return event
