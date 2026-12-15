import time
import pytest
from datetime import date, datetime, timedelta, time as clock
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal
from app.models import Service, Staff, Booking, LeaveBlock, Customer
from app.models.enums import BookingStatus

client = TestClient(app)


def upcoming(weekday: int) -> date:
    """A future date (at least a week away, so it is always valid) on the given weekday, 0 = Monday."""
    day = date.today() + timedelta(days=7)
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return day


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def test_slot_search_on_closed_day(db, customer_h):
    sunday = upcoming(6)
    assert sunday.weekday() == 6

    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    assert service is not None

    res = client.get(f"/api/slots/search?service_id={service.id}&date={sunday.isoformat()}", headers=customer_h)
    assert res.status_code == 200
    slots = res.json()
    # Clinic is closed on Sundays (FR-2.5) -> must return 0 slots
    assert len(slots) == 0


def test_slot_search_on_open_weekday(db, customer_h):
    tuesday = upcoming(1)
    assert tuesday.weekday() == 1

    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    nurse = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    assert service.duration_minutes == 30

    start_bench = time.perf_counter()
    res = client.get(f"/api/slots/search?service_id={service.id}&date={tuesday.isoformat()}&staff_id={nurse.id}", headers=customer_h)
    elapsed = time.perf_counter() - start_bench

    assert res.status_code == 200
    slots = res.json()
    # Performance benchmark: must return well under 2 seconds (NFR-6)
    assert elapsed < 0.5

    # Nurse Anna works 09:00 - 17:00 (8 hours = 480 mins). 480 / 30 = 16 slots.
    assert len(slots) == 16
    assert slots[0]["formatted_time"] == "09:00 - 09:30"
    assert slots[-1]["formatted_time"] == "16:30 - 17:00"


def test_slot_search_filters_leave_block(db, customer_h):
    test_date = upcoming(1)
    nurse = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()

    # Add a Leave Block from 10:00 to 12:00 for Nurse Anna (FR-2.4)
    leave = LeaveBlock(
        staff_id=nurse.id,
        start_time=datetime.combine(test_date, clock(10, 0)),
        end_time=datetime.combine(test_date, clock(12, 0)),
        reason="Medical Seminar"
    )
    db.add(leave)
    db.commit()

    res = client.get(f"/api/slots/search?service_id={service.id}&date={test_date.isoformat()}&staff_id={nurse.id}", headers=customer_h)
    assert res.status_code == 200
    slots = res.json()
    formatted = [s["formatted_time"] for s in slots]

    # Slots inside [10:00, 12:00) must be absent:
    assert "10:00 - 10:30" not in formatted
    assert "10:30 - 11:00" not in formatted
    assert "11:00 - 11:30" not in formatted
    assert "11:30 - 12:00" not in formatted

    # Half-open interval boundary: 09:30 - 10:00 and 12:00 - 12:30 must be available!
    assert "09:30 - 10:00" in formatted
    assert "12:00 - 12:30" in formatted

    # Clean up
    db.delete(leave)
    db.commit()


def test_slot_search_filters_confirmed_booking(db, customer_h):
    test_date = upcoming(2)
    nurse = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).first()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()

    # Pre-book Nurse Anna at 14:00 - 14:30
    booking = Booking(
        customer_id=customer.id,
        staff_id=nurse.id,
        service_id=service.id,
        start_time=datetime.combine(test_date, clock(14, 0)),
        end_time=datetime.combine(test_date, clock(14, 30)),
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(booking)
    db.commit()

    res = client.get(f"/api/slots/search?service_id={service.id}&date={test_date.isoformat()}&staff_id={nurse.id}", headers=customer_h)
    assert res.status_code == 200
    slots = res.json()
    formatted = [s["formatted_time"] for s in slots]

    # Confirmed interval 14:00 - 14:30 must be excluded (FR-3.2, FR-4.1)
    assert "14:00 - 14:30" not in formatted
    # Neighboring half-open slots must remain available
    assert "13:30 - 14:00" in formatted
    assert "14:30 - 15:00" in formatted

    # Clean up
    db.delete(booking)
    db.commit()