from datetime import date, datetime, timedelta
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models import Staff, Customer, Service, Booking, QueueEntry, Reminder
from app.models.enums import BookingStatus, QueueStatus

client = TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def test_walk_in_queue_sequential_and_transitions(db, staff_h):
    test_day = date(2026, 12, 22)
    db.query(QueueEntry).filter(QueueEntry.day == test_day).delete()
    db.commit()

    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()

    # 1. Register two walk-ins -> #1 and #2
    r1 = client.post("/api/queue", json={
        "patient_name": "Walk-in Layla",
        "day": test_day.isoformat(),
        "registered_by": staff.id
    },
        headers=staff_h)
    assert r1.status_code == 201
    q1 = r1.json()
    assert q1["queue_number"] == 1
    assert q1["status"] == "Waiting"

    r2 = client.post("/api/queue", json={
        "patient_name": "Walk-in Omar",
        "day": test_day.isoformat(),
        "registered_by": staff.id
    },
        headers=staff_h)
    assert r2.status_code == 201
    q2 = r2.json()
    assert q2["queue_number"] == 2
    assert q2["status"] == "Waiting"

    # 2. Transition #1: Waiting -> InService -> Done
    t1 = client.patch(f"/api/queue/{q1['id']}/transition", json={
        "next_status": "InService",
        "staff_id": staff.id
    },
        headers=staff_h)
    assert t1.status_code == 200
    assert t1.json()["status"] == "InService"
    assert t1.json()["in_service_at"] is not None

    t2 = client.patch(f"/api/queue/{q1['id']}/transition", json={
        "next_status": "Done",
        "staff_id": staff.id
    },
        headers=staff_h)
    assert t2.status_code == 200
    assert t2.json()["status"] == "Done"
    assert t2.json()["completed_at"] is not None

    # 3. Invalid transition from terminal Done -> InService must fail
    bad_t = client.patch(f"/api/queue/{q1['id']}/transition", json={"next_status": "InService"}, headers=staff_h)
    assert bad_t.status_code == 400

    # 4. Transition #2: Waiting -> Left
    t_left = client.patch(f"/api/queue/{q2['id']}/transition", json={"next_status": "Left"}, headers=staff_h)
    assert t_left.status_code == 200
    assert t_left.json()["status"] == "Left"

    # 5. List queue
    q_list = client.get(f"/api/queue?date={test_day.isoformat()}", headers=staff_h)
    assert q_list.status_code == 200
    assert len(q_list.json()) == 2

    # Clean up
    db.query(QueueEntry).filter(QueueEntry.day == test_day).delete()
    db.commit()


def test_staff_day_view_and_reports(db, admin_h, staff_h):
    test_day = date(2026, 12, 23)  # Wednesday
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()

    # Clean up day first
    db.query(QueueEntry).filter(QueueEntry.day == test_day).delete()
    day_start = datetime.combine(test_day, datetime.min.time())
    day_end = datetime.combine(test_day, datetime.max.time())
    old_bookings = db.query(Booking).filter(
        Booking.staff_id == staff.id,
        Booking.start_time >= day_start,
        Booking.start_time <= day_end
    ).all()
    for ob in old_bookings:
        db.delete(ob)
    db.commit()

    # Create 1 confirmed booking and 1 waiting walk-in
    b = Booking(
        customer_id=customer.id,
        staff_id=staff.id,
        service_id=service.id,
        start_time=datetime(2026, 12, 23, 10, 0),
        end_time=datetime(2026, 12, 23, 10, 30),
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(b)
    q = QueueEntry(
        day=test_day,
        queue_number=1,
        patient_name="Walk-in Deniz",
        status=QueueStatus.WAITING
    )
    db.add(q)
    db.commit()

    # 1. Fetch Staff Day View
    dv_res = client.get(f"/api/staff/day-view?staff_id={staff.id}&date={test_day.isoformat()}", headers=staff_h)
    assert dv_res.status_code == 200
    dv = dv_res.json()
    assert dv["staff_name"] == "Nurse Anna"
    assert dv["is_clinic_closed"] is False
    assert dv["staff_works_today"] is True
    assert len(dv["bookings"]) == 1
    assert "wheelchair" in dv["bookings"][0]["customer_notes"].lower()
    assert len(dv["walk_in_queue"]) == 1
    assert dv["walk_in_queue"][0]["patient_name"] == "Walk-in Deniz"

    # 2. Fetch Admin Booking Report
    rep_res = client.get(f"/api/reports/bookings?start_date={test_day.isoformat()}&end_date={test_day.isoformat()}", headers=admin_h)
    assert rep_res.status_code == 200
    rep = rep_res.json()
    assert rep["total_bookings"] >= 1
    assert rep["confirmed"] >= 1
    assert rep["walk_ins_total"] >= 1
    assert rep["walk_ins_waiting"] >= 1

    # 3. Clean up
    db.delete(b)
    db.delete(q)
    db.commit()


def test_users_directory_and_booking_noshow(db, admin_h, staff_h, customer_h):
    users_res = client.get("/api/users", headers=admin_h)
    assert users_res.status_code == 200
    roles = {u["role"] for u in users_res.json()}
    assert {"Administrator", "Staff", "Customer"}.issubset(roles)

    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()

    # Create booking then mark NoShow
    b_res = client.post("/api/bookings", json={
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": datetime(2026, 12, 24, 15, 0).isoformat()
    },
        headers=customer_h)
    assert b_res.status_code == 201
    b_id = b_res.json()["id"]

    ns_res = client.patch(f"/api/bookings/{b_id}/no-show", headers=staff_h)
    assert ns_res.status_code == 200
    assert ns_res.json()["status"] == "NoShow"

    # Verify list bookings filter
    list_res = client.get(f"/api/bookings?customer_id={customer.id}", headers=customer_h)
    assert list_res.status_code == 200
    assert any(item["id"] == b_id for item in list_res.json())

    # Clean up
    db.query(Reminder).filter(Reminder.booking_id == b_id).delete()
    db.query(Booking).filter(Booking.id == b_id).delete()
    db.commit()