import uuid
import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_list_active_services(customer_h):
    response = client.get("/api/services", headers=customer_h)
    assert response.status_code == 200
    data = response.json()
    assert len(data) >= 3
    service_names = [s["name"] for s in data]
    assert "General Nurse Consultation" in service_names
    assert "Blood Pressure & Vital Signs Check" in service_names


def test_create_and_deactivate_service(admin_h, customer_h):
    test_service_name = f"Pediatric Vaccination {uuid.uuid4().hex[:6]}"
    # 1. Create new service
    payload = {
        "name": test_service_name,
        "duration_minutes": 20,
        "active": True
    }
    create_res = client.post("/api/services", json=payload, headers=admin_h)
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["name"] == test_service_name
    assert created["duration_minutes"] == 20
    service_id = created["id"]

    # 2. Deactivate service (FR-2.6)
    patch_res = client.patch(f"/api/services/{service_id}", json={"active": False}, headers=admin_h)
    assert patch_res.status_code == 200
    assert patch_res.json()["active"] is False

    # 3. Inactive service should not appear in active-only list
    list_res = client.get("/api/services?active_only=true", headers=customer_h)
    active_names = [s["name"] for s in list_res.json()]
    assert test_service_name not in active_names


def test_opening_hours_and_close_day(customer_h):
    # 1. Fetch opening hours
    res = client.get("/api/schedule/opening-hours", headers=customer_h)
    assert res.status_code == 200
    hours = res.json()
    assert len(hours) == 7

    # 2. Sunday should be closed in seed data
    sunday = next(h for h in hours if h["weekday"] == 6)
    assert sunday["is_day_closed"] is True