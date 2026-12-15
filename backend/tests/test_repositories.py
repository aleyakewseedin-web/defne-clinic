"""Repository tests: the queries behind booking and service rules, on a throwaway database.

Each test gets its own empty in-memory SQLite database, so these never touch
defne_clinic.db and need no running server.
"""
from datetime import date, datetime, time

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import Booking, Customer, LeaveBlock, Service, Staff
from app.models.enums import BookingStatus, Role
from app.repositories import BookingRepository, ScheduleRepository, ServiceRepository

DAY = date(2027, 1, 12)  # a Tuesday


def at(hour, minute=0):
    return datetime.combine(DAY, time(hour, minute))


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def _fk_on(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()
    engine.dispose()


@pytest.fixture
def world(db):
    """One customer, one nurse, one 30-minute service."""
    customer = Customer(name="Alice", email="a@example.com", password_hash="x", role=Role.CUSTOMER)
    nurse = Staff(name="Anna", display_name="Anna", email="n@example.com", password_hash="x", role=Role.STAFF)
    service = Service(name="Consultation", duration_minutes=30, active=True)
    db.add_all([customer, nurse, service])
    db.commit()
    return customer, nurse, service


def make_booking(db, world, start, end, status=BookingStatus.CONFIRMED):
    customer, nurse, service = world
    booking = Booking(customer_id=customer.id, staff_id=nurse.id, service_id=service.id,
                      start_time=start, end_time=end, status=status, created_by=customer.id)
    BookingRepository(db).add(booking)
    db.commit()
    return booking


# ----------------------------------------------------------------- BookingRepository
def test_overlapping_booking_is_a_clash(db, world):
    _, nurse, _ = world
    make_booking(db, world, at(9, 30), at(10, 0))
    assert BookingRepository(db).find_staff_clash(nurse.id, at(9, 45), at(10, 15)) is not None


def test_back_to_back_is_not_a_clash(db, world):
    """Half-open intervals: a booking ending at 10:00 does not block one starting at 10:00."""
    _, nurse, _ = world
    make_booking(db, world, at(9, 30), at(10, 0))
    repo = BookingRepository(db)
    assert repo.find_staff_clash(nurse.id, at(10, 0), at(10, 30)) is None
    assert repo.find_staff_clash(nurse.id, at(9, 0), at(9, 30)) is None


def test_cancelled_booking_frees_the_slot(db, world):
    _, nurse, _ = world
    make_booking(db, world, at(9, 30), at(10, 0), status=BookingStatus.CANCELLED)
    assert BookingRepository(db).find_staff_clash(nurse.id, at(9, 30), at(10, 0)) is None


def test_clash_check_can_ignore_the_booking_being_moved(db, world):
    """Rescheduling must not clash with itself."""
    _, nurse, _ = world
    booking = make_booking(db, world, at(9, 30), at(10, 0))
    repo = BookingRepository(db)
    assert repo.find_staff_clash(nurse.id, at(9, 30), at(10, 0)) is not None
    assert repo.find_staff_clash(nurse.id, at(9, 30), at(10, 0), exclude_id=booking.id) is None


def test_customer_cannot_hold_two_overlapping_visits(db, world):
    customer, _, _ = world
    make_booking(db, world, at(11, 0), at(11, 30))
    repo = BookingRepository(db)
    assert repo.find_customer_clash(customer.id, at(11, 15), at(11, 45)) is not None
    assert repo.find_customer_clash(customer.id, at(11, 30), at(12, 0)) is None


def test_search_filters_and_orders_by_start_time(db, world):
    customer, nurse, _ = world
    late = make_booking(db, world, at(14, 0), at(14, 30))
    early = make_booking(db, world, at(9, 0), at(9, 30))
    cancelled = make_booking(db, world, at(12, 0), at(12, 30), status=BookingStatus.CANCELLED)
    repo = BookingRepository(db)
    assert [b.id for b in repo.search(customer_id=customer.id)] == [early.id, cancelled.id, late.id]
    assert [b.id for b in repo.search(status=BookingStatus.CANCELLED)] == [cancelled.id]
    assert repo.search(visit_date=date(2027, 1, 13)) == []


def test_find_ending_at_detects_back_to_back(db, world):
    _, nurse, _ = world
    first = make_booking(db, world, at(9, 30), at(10, 0))
    repo = BookingRepository(db)
    assert repo.find_ending_at(nurse.id, at(10, 0)).id == first.id
    assert repo.find_ending_at(nurse.id, at(10, 15)) is None


# ---------------------------------------------------------------- ScheduleRepository
def test_leave_block_clash_is_half_open(db, world):
    _, nurse, _ = world
    db.add(LeaveBlock(staff_id=nurse.id, start_time=at(10, 0), end_time=at(12, 0), reason="Seminar"))
    db.commit()
    repo = ScheduleRepository(db)
    assert repo.find_leave_clash(nurse.id, at(11, 30), at(12, 0)) is not None
    assert repo.find_leave_clash(nurse.id, at(9, 30), at(10, 0)) is None   # ends as leave starts
    assert repo.find_leave_clash(nurse.id, at(12, 0), at(12, 30)) is None  # starts as leave ends


# ----------------------------------------------------------------- ServiceRepository
def test_create_service_and_find_it_by_name(db, world):
    repo = ServiceRepository(db)
    created = repo.create("Flu jab", 15)
    assert created.id is not None and created.active is True
    assert repo.get_by_name("Flu jab").id == created.id
    assert repo.get_by_name("Nope") is None


def test_list_hides_inactive_services_unless_asked(db, world):
    repo = ServiceRepository(db)
    repo.create("Old service", 20, active=False)
    assert {s.name for s in repo.list()} == {"Consultation"}
    assert {s.name for s in repo.list(active_only=False)} == {"Consultation", "Old service"}


def test_update_changes_only_the_fields_given(db, world):
    _, nurse, service = world
    repo = ServiceRepository(db)
    repo.update(service, active=False)
    assert service.active is False and service.name == "Consultation" and service.duration_minutes == 30
    repo.update(service, duration_minutes=45, staff_ids=[nurse.id])
    assert service.duration_minutes == 45 and [s.id for s in service.staff_members] == [nurse.id]
