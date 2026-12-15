"""FR-2.1: editing a service never changes existing confirmed bookings."""
from datetime import date, datetime, timedelta, time as clock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models import Staff, Customer, Booking, Service

client = TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def _next_weekday(weekday: int) -> date:
    day = date.today() + timedelta(days=28)  # far from the dates other tests use
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return day


def test_editing_service_does_not_change_existing_booking(db, admin_h, customer_h):
    anna = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    alice = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    # 1. A throwaway 30-minute service that Anna can deliver.
    created = client.post("/api/services", headers=admin_h, json={
        "name": f"Edit test {uuid4().hex[:6]}",
        "duration_minutes": 30,
        "staff_ids": [anna.id],
    })
    assert created.status_code == 201, created.text
    service = created.json()

    # 2. Alice books it: 10:00-10:30 on a future Tuesday.
    start = datetime.combine(_next_weekday(1), clock(10, 0))
    booked = client.post("/api/bookings", headers=customer_h, json={
        "customer_id": alice.id, "staff_id": anna.id,
        "service_id": service["id"], "start_time": start.isoformat(),
    })
    assert booked.status_code == 201, booked.text
    before = booked.json()
    assert datetime.fromisoformat(before["end_time"]) == start + timedelta(minutes=30)

    # 3. The administrator changes the duration and the name.
    edited = client.patch(f"/api/services/{service['id']}", headers=admin_h, json={
        "duration_minutes": 45, "name": "Renamed " + service["name"],
    })
    assert edited.status_code == 200, edited.text
    assert edited.json()["duration_minutes"] == 45

    # 4. The existing booking keeps its original interval.
    after = client.get(f"/api/bookings/{before['id']}", headers=customer_h)
    assert after.status_code == 200, after.text
    after = after.json()
    assert after["start_time"] == before["start_time"]
    assert after["end_time"] == before["end_time"]
    assert after["status"] == before["status"]

    # 5. A NEW booking uses the new 45-minute duration.
    second = client.post("/api/bookings", headers=customer_h, json={
        "customer_id": alice.id, "staff_id": anna.id,
        "service_id": service["id"],
        "start_time": (start + timedelta(hours=3)).isoformat(),
    })
    assert second.status_code == 201, second.text
    s = second.json()
    assert datetime.fromisoformat(s["end_time"]) - datetime.fromisoformat(s["start_time"]) == timedelta(minutes=45)

    # Clean up so later tests see the same data as before.
    db.query(Booking).filter(Booking.service_id == service["id"]).delete()
    db.query(Service).filter(Service.id == service["id"]).delete()
    db.commit()