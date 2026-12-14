from datetime import date
from threading import Lock
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.auth import staff_or_admin
from app.models import QueueEntry, Staff, Customer, AuditEvent, User   
from app.core.database import get_db
from app.models.enums import QueueStatus
from app.schemas.queue import QueueCreate, QueueTransition, QueueEntryResponse

router = APIRouter(prefix="/queue", tags=["Walk-In Queue"])
_queue_mutex = Lock()

# Valid state machine transitions matching Diagram 4
_ALLOWED_QUEUE_TRANSITIONS = {
    QueueStatus.WAITING: {QueueStatus.INSERVICE, QueueStatus.LEFT},
    QueueStatus.INSERVICE: {QueueStatus.DONE, QueueStatus.LEFT},
    QueueStatus.DONE: set(),
    QueueStatus.LEFT: set(),
}


def _to_queue_response(entry: QueueEntry) -> QueueEntryResponse:
    return QueueEntryResponse(
        id=entry.id,
        day=entry.day,
        queue_number=entry.queue_number,
        status=entry.status,
        patient_name=entry.patient_name,
        customer_id=entry.customer_id,
        staff_id=entry.staff_id,
        staff_name=(entry.staff.display_name or entry.staff.name) if entry.staff else None,
        registered_at=entry.registered_at,
        in_service_at=entry.in_service_at,
        completed_at=entry.completed_at,
    )


@router.post("", response_model=QueueEntryResponse, status_code=status.HTTP_201_CREATED)
def register_walk_in(payload: QueueCreate, db: Session = Depends(get_db), current: User = Depends(staff_or_admin)):
    """
    Register a walk-in visitor into the daily queue (FR-6.1, FR-6.4, FR-6.6).
    Assigns the next sequential ticket number for the day and sets status to Waiting.
    Walk-ins never block or estimate future calendar slot durations.
    """
    target_day = payload.day or date.today()

    if payload.customer_id is not None:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Customer profile not found")

    if payload.staff_id is not None:
        staff = db.query(Staff).filter(Staff.id == payload.staff_id).first()
        if not staff:
            raise HTTPException(status_code=404, detail="Staff member not found")

    with _queue_mutex:
        max_num = db.query(func.max(QueueEntry.queue_number)).filter(
            QueueEntry.day == target_day
        ).scalar()
        next_number = (max_num or 0) + 1

        entry = QueueEntry(
            day=target_day,
            queue_number=next_number,
            status=QueueStatus.WAITING,
            patient_name=payload.patient_name.strip(),
            customer_id=payload.customer_id,
            staff_id=payload.staff_id,
        )
        db.add(entry)
        db.flush()

        audit = AuditEvent(
            actor_id=current.id,
            action="WALK_IN_REGISTERED",
            target_entity="QueueEntry",
            target_id=entry.id,
            details=f"Assigned Queue #{next_number} on {target_day.isoformat()} for {entry.patient_name}"
        )
        db.add(audit)
        db.commit()
        db.refresh(entry)

    return _to_queue_response(entry)


@router.get("", response_model=List[QueueEntryResponse])
def list_walk_in_queue(
    visit_date: date = Query(default_factory=date.today, alias="date"),
    status_filter: Optional[QueueStatus] = Query(default=None, alias="status"),
    db: Session = Depends(get_db), _user: User = Depends(staff_or_admin)
):
    """List walk-in queue entries for a given day ordered by ticket number (FR-6.2)."""
    query = db.query(QueueEntry).filter(QueueEntry.day == visit_date)
    if status_filter is not None:
        query = query.filter(QueueEntry.status == status_filter)
    entries = query.order_by(QueueEntry.queue_number.asc()).all()
    return [_to_queue_response(e) for e in entries]


@router.patch("/{entry_id}/transition", response_model=QueueEntryResponse)
def transition_walk_in_status(entry_id: int, payload: QueueTransition, db: Session = Depends(get_db), current: User = Depends(staff_or_admin)):
    """
    Transition a walk-in entry along Diagram 4 lifecycle:
    Waiting -> InService | Left
    InService -> Done | Left
    """
    entry = db.query(QueueEntry).filter(QueueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found")

    allowed = _ALLOWED_QUEUE_TRANSITIONS.get(entry.status, set())
    if payload.next_status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid queue transition from {entry.status.value} to {payload.next_status.value}"
        )

    if payload.staff_id is not None:
        staff = db.query(Staff).filter(Staff.id == payload.staff_id).first()
        if not staff:
            raise HTTPException(status_code=404, detail="Staff member not found")
        entry.staff_id = payload.staff_id

    prev_status = entry.status
    entry.advance(payload.next_status)

    audit = AuditEvent(
        actor_id=current.id,
        action="QUEUE_STATUS_UPDATED",
        target_entity="QueueEntry",
        target_id=entry.id,
        details=f"Ticket #{entry.queue_number} transitioned {prev_status.value} -> {payload.next_status.value}"
    )
    db.add(audit)
    db.commit()
    db.refresh(entry)
    return _to_queue_response(entry)
