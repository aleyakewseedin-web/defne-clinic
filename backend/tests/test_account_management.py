"""Administrator account management: add, edit and remove patient and staff accounts."""
import uuid

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _email():
    return f"new_{uuid.uuid4().hex[:8]}@example.com"


def test_admin_creates_a_patient_who_can_sign_in(admin_h):
    email = _email()
    res = client.post("/api/users", headers=admin_h, json={
        "name": "Test Patient", "email": email, "password": "secret12", "role": "Customer"})
    assert res.status_code == 201, res.text
    assert res.json()["role"] == "Customer"
    login = client.post("/api/auth/login", json={"email": email, "password": "secret12"})
    assert login.status_code == 200


def test_new_staff_gets_default_working_days(admin_h):
    email = _email()
    res = client.post("/api/users", headers=admin_h, json={
        "name": "New Nurse", "email": email, "password": "secret12", "role": "Staff",
        "display_name": "Nurse New"})
    assert res.status_code == 201, res.text
    staff_id = res.json()["id"]
    login = client.post("/api/auth/login", json={"email": email, "password": "secret12"}).json()
    h = {"Authorization": f"Bearer {login['access_token']}"}
    day = client.get("/api/staff/day-view", headers=h, params={"staff_id": staff_id, "date": "2030-01-07"})
    assert day.status_code == 200
    assert day.json()["staff_works_today"] is True  # a Monday


def test_duplicate_email_is_refused(admin_h):
    res = client.post("/api/users", headers=admin_h, json={
        "name": "Dup", "email": "alice@example.com", "password": "secret12", "role": "Customer"})
    assert res.status_code == 400


def test_only_admin_can_manage_accounts(customer_h, staff_h):
    body = {"name": "Nope Nope", "email": _email(), "password": "secret12", "role": "Customer"}
    assert client.post("/api/users", headers=customer_h, json=body).status_code == 403
    assert client.post("/api/users", headers=staff_h, json=body).status_code == 403
    assert client.delete("/api/users/1", headers=customer_h).status_code == 403


def test_admin_edits_an_account_and_resets_password(admin_h):
    email = _email()
    uid = client.post("/api/users", headers=admin_h, json={
        "name": "Before Name", "email": email, "password": "oldpass1", "role": "Customer"}).json()["id"]
    res = client.patch(f"/api/users/{uid}/account", headers=admin_h, json={
        "name": "After Name", "phone": "+90 555 000 0000", "password": "newpass1"})
    assert res.status_code == 200
    assert res.json()["name"] == "After Name"
    assert client.post("/api/auth/login", json={"email": email, "password": "oldpass1"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": "newpass1"}).status_code == 200


def test_account_without_history_can_be_removed(admin_h):
    uid = client.post("/api/users", headers=admin_h, json={
        "name": "Remove Me", "email": _email(), "password": "secret12", "role": "Customer"}).json()["id"]
    assert client.delete(f"/api/users/{uid}", headers=admin_h).status_code == 204
    assert client.get(f"/api/users/{uid}", headers=admin_h).status_code == 404


def test_account_with_bookings_cannot_be_removed(admin_h):
    users = client.get("/api/users", headers=admin_h).json()
    alice = next(u for u in users if u["email"] == "alice@example.com")
    # make sure alice has at least one booking, whatever ran before
    from datetime import datetime, timedelta
    from app.core.database import SessionLocal
    from app.models import Booking, Service, Staff
    from app.models.enums import BookingStatus
    db = SessionLocal()
    try:
        if not db.query(Booking).filter(Booking.customer_id == alice["id"]).first():
            svc = db.query(Service).first()
            staff = db.query(Staff).first()
            start = datetime.now() + timedelta(days=200)
            db.add(Booking(customer_id=alice["id"], staff_id=staff.id, service_id=svc.id, start_time=start,
                           end_time=start + timedelta(minutes=svc.duration_minutes), status=BookingStatus.CONFIRMED, created_by=alice["id"]))
            db.commit()
    finally:
        db.close()
    res = client.delete(f"/api/users/{alice['id']}", headers=admin_h)
    assert res.status_code == 409


def test_administrator_cannot_be_removed(admin_h):
    users = client.get("/api/users", headers=admin_h).json()
    admin = next(u for u in users if u["role"] == "Administrator")
    assert client.delete(f"/api/users/{admin['id']}", headers=admin_h).status_code == 400