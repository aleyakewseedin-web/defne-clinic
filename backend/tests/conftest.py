# ---------------------------------------------------------------------------
# Authentication fixtures: log in as each seeded role and return ready-made
# Authorization headers. Every protected endpoint now requires one of these.
# ---------------------------------------------------------------------------
import pytest  # noqa: E402

_SEEDED = {
    "admin": ("admin@defneclinic.com", "admin123"),
    "staff": ("anna@defneclinic.com", "staff123"),
    "customer": ("alice@example.com", "customer123"),
}


def _login_headers(email: str, password: str) -> dict:
    from fastapi.testclient import TestClient
    from app.main import app
    from app.db.seed import seed_database

    seed_database()  # idempotent: skips when data already exists
    res = TestClient(app).post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin_h():
    return _login_headers(*_SEEDED["admin"])


@pytest.fixture(scope="session")
def staff_h():
    return _login_headers(*_SEEDED["staff"])


@pytest.fixture(scope="session")
def customer_h():
    return _login_headers(*_SEEDED["customer"])