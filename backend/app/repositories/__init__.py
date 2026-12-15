"""Repository layer: the only place that talks to the database session.

Routes (app/api) ask a repository a question ("is this slot taken?") and never
write queries themselves. That keeps SQL/ORM details in one place, makes the
queries easy to test on their own, and lets a route read like the business rule.
"""
from app.repositories.audit_repository import AuditRepository
from app.repositories.booking_repository import BookingRepository
from app.repositories.schedule_repository import ScheduleRepository
from app.repositories.service_repository import ServiceRepository
from app.repositories.user_repository import UserRepository

__all__ = [
    "AuditRepository",
    "BookingRepository",
    "ScheduleRepository",
    "ServiceRepository",
    "UserRepository",
]
