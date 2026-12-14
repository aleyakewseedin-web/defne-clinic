import pytest
from datetime import datetime, date, timedelta
from sqlalchemy.exc import IntegrityError
from app.core.database import SessionLocal
from app.core.security import verify_password
from app.models import (
    User, Customer, Staff, Administrator, Service,
    OpeningHours, StaffAvailability, Booking, QueueEntry,
    Role, BookingStatus, QueueStatus
)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def test_user_inheritance_and_polymorphism(db):
    admin = db.query(Administrator).filter(Administrator.email == "admin@defneclinic.com").first()
    assert admin is not None
    assert admin.role == Role.ADMINISTRATOR
    assert verify_password("admin123", admin.password_hash)

    staff = db.query(Staff).filter(Staff.email == "anna@defneclinic.com").first()
    assert staff is not None
    assert staff.role == Role.STAFF
    assert staff.display_name == "Nurse Anna"
    assert len(staff.services) == 3

    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()
    assert customer is not None
    assert customer.role == Role.CUSTOMER
    assert "wheelchair" in customer.notes.lower()
    assert customer.phone == "+90 555 123 4567"


def test_queue_entry_status_lifecycle_and_uniqueness(db):
    test_day = date(2026, 12, 15)
    db.query(QueueEntry).filter(QueueEntry.day == test_day).delete()
    db.commit()

    # Step 1: Register walk-in -> Status: Waiting (Diagram 2 & 4)
    q1 = QueueEntry(
        day=test_day,
        queue_number=1,
        patient_name="Visitor Bob",
        status=QueueStatus.WAITING
    )
    db.add(q1)
    db.commit()
    db.refresh(q1)
    assert q1.status == QueueStatus.WAITING

    # Step 2: Staff calls visitor -> Status: InService (Diagram 2 & 4)
    q1.advance(QueueStatus.INSERVICE)
    db.commit()
    assert q1.status == QueueStatus.INSERVICE
    assert q1.in_service_at is not None

    # Step 3: Visit finished -> Status: Done (Diagram 2 & 4)
    q1.advance(QueueStatus.DONE)
    db.commit()
    assert q1.status == QueueStatus.DONE
    assert q1.completed_at is not None

    # Verify duplicate queue_number on same day fails (FR-6.4)
    q_dup = QueueEntry(
        day=test_day,
        queue_number=1,
        patient_name="Another Visitor",
        status=QueueStatus.WAITING
    )
    db.add(q_dup)
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_booking_methods_and_statuses(db):
    customer = db.query(Customer).first()
    staff = db.query(Staff).first()
    service = db.query(Service).first()

    start = datetime(2026, 11, 25, 10, 0)
    end = start + timedelta(minutes=service.duration_minutes)

    booking = Booking(
        customer_id=customer.id,
        staff_id=staff.id,
        service_id=service.id,
        start_time=start,
        end_time=end,
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    assert booking.status == BookingStatus.CONFIRMED
    assert booking.service.name == service.name

    # Test reschedule method (Diagram 3 & 5)
    new_start = datetime(2026, 11, 25, 14, 0)
    new_end = new_start + timedelta(minutes=service.duration_minutes)
    booking.reschedule(new_start, new_end)
    db.commit()
    assert booking.start_time == new_start

    # Test cancel method (Diagram 3 & 5)
    booking.cancel(cancelled_by_id=customer.id)
    db.commit()
    assert booking.status == BookingStatus.CANCELLED
    assert booking.cancelled_at is not None

    # Cleanup
    db.delete(booking)
    db.commit()
