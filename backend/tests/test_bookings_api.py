from datetime import datetime, date, timedelta
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models import Service, Staff, Customer, Booking, LeaveBlock, Reminder, AuditEvent
from app.models.base import utc_now
from app.models.enums import BookingStatus

client = TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def test_create_booking_success_and_reminder(db, customer_h):
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    # Tuesday 2026-12-08 at 09:00
    start_time = datetime(2026, 12, 8, 9, 0)
    # Clean up prior test data if exists
    db.query(Booking).filter(Booking.staff_id == staff.id, Booking.start_time == start_time).delete()
    db.commit()

    payload = {
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": start_time.isoformat()
    }

    res = client.post("/api/bookings", json=payload, headers=customer_h)
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "Confirmed"
    assert data["customer_name"] == customer.name
    assert data["staff_name"] == "Nurse Anna"
    assert data["service_name"] == service.name
    assert data["is_back_to_back"] is False
    assert data["doctor_break_needed"] is False
    assert data["reminder_message"] is not None

    booking_id = data["id"]

    # Verify reminder exists in database
    reminder = db.query(Reminder).filter(Reminder.booking_id == booking_id).first()
    assert reminder is not None
    assert reminder.is_withdrawn is False
    assert "Appointment confirmed" in reminder.message

    # Clean up
    db.delete(reminder)
    b = db.query(Booking).filter(Booking.id == booking_id).first()
    db.delete(b)
    db.commit()


def test_back_to_back_booking_triggers_5min_break_notice(db, customer_h):
    """
    When an appointment starts right when a preceding appointment ends (0 gap),
    the patient must be notified that the doctor needs a 5-minute break.
    """
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    # Appointment 1: Tuesday 2026-12-08 from 10:00 to 10:30
    start_1 = datetime(2026, 12, 8, 10, 0)
    end_1 = start_1 + timedelta(minutes=service.duration_minutes)

    # Clean up prior data
    db.query(Booking).filter(
        Booking.staff_id == staff.id,
        Booking.start_time >= start_1,
        Booking.start_time <= end_1
    ).delete()
    db.commit()

    b1 = Booking(
        customer_id=customer.id,
        staff_id=staff.id,
        service_id=service.id,
        start_time=start_1,
        end_time=end_1,
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(b1)
    db.commit()

    # Appointment 2: Starts at 10:30 (Back-to-Back with Appointment 1)
    payload_2 = {
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": end_1.isoformat()
    }

    res_2 = client.post("/api/bookings", json=payload_2, headers=customer_h)
    assert res_2.status_code == 201
    data_2 = res_2.json()

    # Verify Back-to-Back Detection and 5-min Doctor Break Notice
    assert data_2["is_back_to_back"] is True
    assert data_2["doctor_break_needed"] is True
    assert "5-minute break" in data_2["doctor_break_notice"]
    assert "10:35" in data_2["estimated_start_time"]
    assert "5-minute break" in data_2["reminder_message"]

    # Clean up
    b2_id = data_2["id"]
    db.query(Reminder).filter(Reminder.booking_id.in_([b1.id, b2_id])).delete()
    db.query(Booking).filter(Booking.id.in_([b1.id, b2_id])).delete()
    db.commit()


def test_double_booking_conflict_prevention_409(db, customer_h):
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    # Book slot 11:00 - 11:30
    start = datetime(2026, 12, 8, 11, 0)
    end = start + timedelta(minutes=service.duration_minutes)

    b = Booking(
        customer_id=customer.id,
        staff_id=staff.id,
        service_id=service.id,
        start_time=start,
        end_time=end,
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(b)
    db.commit()

    # Attempt to book overlapping slot (11:15 - 11:45)
    overlap_payload = {
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": datetime(2026, 12, 8, 11, 15).isoformat()
    }

    res = client.post("/api/bookings", json=overlap_payload, headers=customer_h)
    assert res.status_code == 409
    assert "already been booked" in res.json()["detail"].lower()

    # Clean up
    db.delete(b)
    db.commit()


def test_complete_booking_triggers_realtime_break_notice(db, staff_h):
    """
    When the doctor completes an appointment at or near the start time of the next
    appointment, the system activates the 5-minute break notice for the next patient.
    """
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    now = utc_now()
    # Booking 1: Current consultation ending now
    b1 = Booking(
        customer_id=customer.id,
        staff_id=staff.id,
        service_id=service.id,
        start_time=now - timedelta(minutes=25),
        end_time=now + timedelta(minutes=5),
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(b1)

    # Booking 2: Next patient scheduled starting right around now
    b2 = Booking(
        customer_id=customer.id,
        staff_id=staff.id,
        service_id=service.id,
        start_time=now + timedelta(minutes=2),
        end_time=now + timedelta(minutes=32),
        status=BookingStatus.CONFIRMED,
        created_by=customer.id
    )
    db.add(b2)
    db.flush()

    rem2 = Reminder(
        booking_id=b2.id,
        customer_id=customer.id,
        message="Your appointment is coming up."
    )
    db.add(rem2)
    db.commit()

    # Doctor completes Booking 1
    res = client.patch(f"/api/bookings/{b1.id}/complete", headers=staff_h)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "Completed"
    assert data["next_booking_id"] == b2.id
    assert data["next_patient_notified"] is True
    assert "5-minute" in data["break_notice"]

    # Clean up
    db.delete(rem2)
    db.delete(b1)
    db.delete(b2)
    db.commit()


def test_reschedule_and_cancel_booking(db, customer_h):
    service = db.query(Service).filter(Service.name == "General Nurse Consultation").first()
    staff = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    customer = db.query(Customer).filter(Customer.email == "alice@example.com").first()

    # A Wednesday at least 9 days ahead, so the booking is never in the past
    day = date.today() + timedelta(days=9)
    while day.weekday() != 2:
        day += timedelta(days=1)

    # Create initial booking in the future
    start = datetime(day.year, day.month, day.day, 13, 0)
    payload = {
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": start.isoformat()
    }
    create_res = client.post("/api/bookings", json=payload, headers=customer_h)
    assert create_res.status_code == 201
    booking_id = create_res.json()["id"]

    # 1. Reschedule to 14:00
    new_start = datetime(day.year, day.month, day.day, 14, 0)
    resched_res = client.post(
        f"/api/bookings/{booking_id}/reschedule",
        json={"new_start_time": new_start.isoformat()},
        headers=customer_h)
    assert resched_res.status_code == 200
    resched_data = resched_res.json()
    assert "14:00" in resched_data["start_time"]

    # 2. Cancel booking
    cancel_res = client.post(f"/api/bookings/{booking_id}/cancel", headers=customer_h)
    assert cancel_res.status_code == 200
    cancel_data = cancel_res.json()
    assert cancel_data["status"] == "Cancelled"
    assert cancel_data["cancelled_at"] is not None

    # Reminder must be withdrawn
    rem = db.query(Reminder).filter(Reminder.booking_id == booking_id).first()
    assert rem.is_withdrawn is True

    # Interval 14:00 - 14:30 is now immediately free again
    rebook_res = client.post("/api/bookings", json={
        "customer_id": customer.id,
        "staff_id": staff.id,
        "service_id": service.id,
        "start_time": new_start.isoformat()
    },
        headers=customer_h)
    assert rebook_res.status_code == 201
    new_b_id = rebook_res.json()["id"]

    # Clean up
    db.query(Reminder).filter(Reminder.booking_id.in_([booking_id, new_b_id])).delete()
    db.query(Booking).filter(Booking.id.in_([booking_id, new_b_id])).delete()
    db.commit()


def test_slot_search_with_turnaround_buffer_10min(customer_h, db):
    # A Tuesday at least a week ahead, for Nurse Anna only (other nurses may exist)
    test_date = date.today() + timedelta(days=7)
    while test_date.weekday() != 1:
        test_date += timedelta(days=1)
    anna = db.query(Staff).filter(Staff.display_name == "Nurse Anna").first()
    who = f"&staff_id={anna.id}"

    # Standard search: 30 min step -> 16 slots
    res_standard = client.get(f"/api/slots/search?service_id=2&date={test_date.isoformat()}&buffer_minutes=0{who}", headers=customer_h)
    assert res_standard.status_code == 200
    assert len(res_standard.json()) == 16

    # Buffered search: 30 min duration + 10 min turnaround buffer = 40 min step
    # Working day: 09:00 - 17:00 (480 mins). 480 / 40 = 12 slots
    res_buffered = client.get(f"/api/slots/search?service_id=2&date={test_date.isoformat()}&buffer_minutes=10{who}", headers=customer_h)
    assert res_buffered.status_code == 200
    buffered_slots = res_buffered.json()
    assert len(buffered_slots) == 12
    assert buffered_slots[0]["formatted_time"] == "09:00 - 09:30"
    assert buffered_slots[1]["formatted_time"] == "09:40 - 10:10"
    assert buffered_slots[2]["formatted_time"] == "10:20 - 10:50"