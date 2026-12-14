import time
import pytest
from datetime import date, datetime, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal
from app.models import Service, Staff, Booking, LeaveBlock, Customer
from app.models.enums import BookingStatus

client = TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def test_slot_search_on_closed_day(db):
    # Find a Sunday (e.g. 2026-11-29 is a Sunday)
    sunday = date(2026, 11, 29)
    assert sunday.weekday() == 6

    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    assert service is not None

    res = client.get(f"/api/slots/search?service_id={service.id}&date={sunday.isoformat()}")
    assert res.status_code == 200
    slots = res.json()
    # Clinic is closed on Sundays (FR-2.5) -> must return 0 slots
    assert len(slots) == 0


def test_slot_search_on_open_weekday(db):
    # Tuesday 2026-11-24 (weekday 1)
    tuesday = date(2026, 11, 24)
    assert tuesday.weekday() == 1

    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    assert service.duration_minutes == 30

    start_bench = time.perf_counter()
    res = client.get(f"/api/slots/search?service_id={service.id}&date={tuesday.isoformat()}")
    elapsed = time.perf_counter() - start_bench

    assert res.status_code == 200
    slots = res.json()
    # Performance benchmark: must return well under 2 seconds (NFR-6)
    assert elapsed < 0.5

    # Nurse Anna works 09:00 - 17:00 (8 hours = 480 mins). 480 / 30 = 16 slots.
    assert len(slots) == 16
    assert slots[0]["formatted_time"] == "09:00 - 09:30"
    assert slots[-1]["formatted_time"] == "16:30 - 17:00"


def test_slot_search_filters_leave_block(db):
    # Tuesday 2026-12-01
    test_date = date(2026, 12, 1)
    nurse = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()

    # Add a Leave Block from 10:00 to 12:00 for Nurse Anna (FR-2.4)
    leave = LeaveBlock(
        staff_id=nurse.id,
        start_time=datetime(2026, 12, 1, 10, 0),
        end_time=datetime(2026, 12, 1, 12, 0),
        reason="Medical Seminar"
    )
    db.add(leave)
    db.commit()

    res = client.get(f"/api/slots/search?service_id={service.id}&date={test_date.isoformat()}")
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


def test_slot_search_filters_confirmed_booking(db):
    # Wednesday 2026-12-02
    test_date = date(2026, 12, 2)
    nurse = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).first()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()

    # Pre-book Nurse Anna at 14:00 - 14:30
    booking = Booking(
        customer_id=customer.id,
        staff_id=nurse.id,
        service_id=service.id,
        start_time=datetime(2026, 12, 2, 14, 0),
        end_time=datetime(2026, 12, 2, 14, 30),
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(booking)
    db.commit()

    res = client.get(f"/api/slots/search?service_id={service.id}&date={test_date.isoformat()}")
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
