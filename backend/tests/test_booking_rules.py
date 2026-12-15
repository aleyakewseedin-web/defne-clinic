"""Booking rules: opening hours, closed days, leave blocks, atomic reschedule (FR-4.5, FR-5.2)."""
from datetime import date, datetime, timedelta, time as clock

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models import Service, Staff, Customer, Booking, LeaveBlock, Reminder

client = TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def world(db):
    return {
        "service": db.query(Service).filter(Service.name == "General Nurse Consultation").first(),
        "anna": db.query(Staff).filter(Staff.display_name == "Nurse Anna").first(),
        "alice": db.query(Customer).filter(Customer.email == "alice@example.com").first(),
    }


def future_day(weekday: int) -> date:
    """A date about five weeks away on the given weekday (0 = Monday), far from other tests."""
    day = date.today() + timedelta(days=35)
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return day


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, clock(hour, minute))


def book(world, start: datetime, headers):
    return client.post("/api/bookings", headers=headers, json={
        "customer_id": world["alice"].id, "staff_id": world["anna"].id,
        "service_id": world["service"].id, "start_time": start.isoformat(),
    })


def cleanup(db, staff_id, day):
    ids = [b.id for b in db.query(Booking).filter(
        Booking.staff_id == staff_id,
        Booking.start_time >= at(day, 0), Booking.start_time < at(day, 0) + timedelta(days=1))]
    if ids:
        db.query(Reminder).filter(Reminder.booking_id.in_(ids)).delete(synchronize_session=False)
        db.query(Booking).filter(Booking.id.in_(ids)).delete(synchronize_session=False)
    db.commit()


def test_booking_on_closed_day_is_refused(db, world, customer_h):
    sunday = future_day(6)
    res = book(world, at(sunday, 10), customer_h)
    assert res.status_code == 400
    assert "closed" in res.json()["detail"].lower()


def test_booking_before_opening_time_is_refused(db, world, customer_h):
    tuesday = future_day(1)
    res = book(world, at(tuesday, 7, 30), customer_h)
    assert res.status_code == 400
    assert "outside" in res.json()["detail"].lower()


def test_booking_that_runs_past_closing_time_is_refused(db, world, customer_h):
    tuesday = future_day(1)
    # Anna finishes at 17:00; a 30-minute visit starting 16:45 would end at 17:15.
    res = book(world, at(tuesday, 16, 45), customer_h)
    assert res.status_code == 400
    assert "outside" in res.json()["detail"].lower()


def test_booking_inside_a_leave_block_is_refused(db, world, customer_h):
    tuesday = future_day(1)
    leave = LeaveBlock(staff_id=world["anna"].id, start_time=at(tuesday, 10),
                       end_time=at(tuesday, 12), reason="Training")
    db.add(leave)
    db.commit()
    try:
        inside = book(world, at(tuesday, 10, 30), customer_h)
        assert inside.status_code == 409
        assert "leave" in inside.json()["detail"].lower()

        # Half-open: a visit ending exactly when the leave starts is allowed.
        edge = book(world, at(tuesday, 9, 30), customer_h)
        assert edge.status_code == 201, edge.text
    finally:
        db.delete(leave)
        db.commit()
        cleanup(db, world["anna"].id, tuesday)


def test_reschedule_to_a_taken_slot_leaves_original_unchanged(db, world, customer_h):
    tuesday = future_day(1)
    try:
        mine = book(world, at(tuesday, 9), customer_h)
        assert mine.status_code == 201, mine.text
        original = mine.json()

        # Another visit occupies 11:00-11:30 for the same nurse (created directly in the DB).
        taken = Booking(customer_id=world["alice"].id, staff_id=world["anna"].id,
                        service_id=world["service"].id, start_time=at(tuesday, 11),
                        end_time=at(tuesday, 11, 30), created_by=world["alice"].id)
        # Use a different customer if one exists so the customer-clash rule is not what refuses us.
        other = db.query(Customer).filter(Customer.id != world["alice"].id).first()
        if other:
            taken.customer_id = other.id
        db.add(taken)
        db.commit()

        res = client.post(f"/api/bookings/{original['id']}/reschedule", headers=customer_h,
                          json={"new_start_time": at(tuesday, 11, 15).isoformat()})
        assert res.status_code == 409
        assert "booked" in res.json()["detail"].lower()

        # FR-5.2: the original booking is untouched and still Confirmed.
        after = client.get(f"/api/bookings/{original['id']}", headers=customer_h).json()
        assert after["start_time"] == original["start_time"]
        assert after["end_time"] == original["end_time"]
        assert after["status"] == "Confirmed"
    finally:
        cleanup(db, world["anna"].id, tuesday)