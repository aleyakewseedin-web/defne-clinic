from datetime import datetime, timedelta
import concurrent.futures
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models import Service, Staff, Customer, Booking, Reminder
from app.models.enums import BookingStatus

client = TestClient(app)


def test_concurrent_double_booking_race_condition(customer_h):
    """
    NFR-2 / Challenge 1: Concurrency stress test.
    Two simultaneous requests race to book the exact same slot for Nurse Anna.
    Strictly asserts:
    1. Exactly 1 request gets HTTP 201 Created.
    2. Exactly 1 request gets HTTP 409 Conflict.
    3. Exactly 1 booking record is persisted in the database.
    """
    db = SessionLocal()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    # Wednesday 2026-12-16 at 09:30
    slot_time = datetime(2026, 12, 16, 9, 30)

    # Clean up prior test data
    db.query(Booking).filter(Booking.staff_id == staff.id, Booking.start_time == slot_time).delete()
    db.commit()

    payload = {
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": slot_time.isoformat()
    }

    def attempt_booking():
        # Each thread uses a fresh test client instance
        t_client = TestClient(app)
        return t_client.post("/api/bookings", json=payload, headers=customer_h)

    # Fire 2 simultaneous racing requests using ThreadPoolExecutor
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f1 = executor.submit(attempt_booking)
        f2 = executor.submit(attempt_booking)
        res1 = f1.result()
        res2 = f2.result()

    statuses = [res1.status_code, res2.status_code]

    # Exactly one 201 and one 409
    assert 201 in statuses, f"Expected one 201, got {statuses}"
    assert 409 in statuses, f"Expected one 409 conflict, got {statuses}"

    winner_res = res1 if res1.status_code == 201 else res2
    loser_res = res2 if res1.status_code == 201 else res1

    assert winner_res.json()["status"] == "Confirmed"
    assert "already been booked" in loser_res.json()["detail"].lower()

    # Verify database has strictly 1 confirmed booking
    persisted = db.query(Booking).filter(
        Booking.staff_id == staff.id,
        Booking.start_time == slot_time,
        Booking.status == BookingStatus.CONFIRMED
    ).all()
    assert len(persisted) == 1

    # Clean up
    created_id = winner_res.json()["id"]
    db.query(Reminder).filter(Reminder.booking_id == created_id).delete()
    db.query(Booking).filter(Booking.id == created_id).delete()
    db.commit()
    db.close()