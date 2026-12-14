from datetime import time

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models import Customer, Staff, Service, StaffAvailability, User, Role, Weekday

EXTRA_CUSTOMERS = [
    ("Carlos Demir", "carlos@example.com", "+90 555 222 3344", "Prefers morning appointments."),
    ("Ece Yilmaz", "ece@example.com", "+90 555 333 4455", None),
]

EXTRA_STAFF = [
    # name, email, shift start, shift end
    ("Nurse Mehmet", "mehmet@defneclinic.com", time(9, 0), time(17, 0)),
    ("Nurse Zeynep", "zeynep@defneclinic.com", time(9, 0), time(17, 0)),
    ("Nurse Deniz", "deniz@defneclinic.com", time(12, 0), time(17, 0)),   # afternoons only
    ("Nurse Selin", "selin@defneclinic.com", time(9, 0), time(13, 0)),    # mornings only
]


def seed_extra():
    db = SessionLocal()
    try:
        for name, email, phone, notes in EXTRA_CUSTOMERS:
            if db.query(User).filter(User.email == email).first():
                continue
            db.add(Customer(name=name, email=email, phone=phone, notes=notes,
                            password_hash=get_password_hash("customer123"), role=Role.CUSTOMER))

        services = db.query(Service).all()
        for name, email, shift_start, shift_end in EXTRA_STAFF:
            if db.query(User).filter(User.email == email).first():
                continue
            staff = Staff(name=name, display_name=name, email=email,
                          password_hash=get_password_hash("staff123"), role=Role.STAFF)
            staff.services.extend(services)
            db.add(staff)
            db.flush()
            for w in [Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY, Weekday.THURSDAY, Weekday.FRIDAY]:
                db.add(StaffAvailability(staff_id=staff.id, weekday=w.value,
                                         start_time=shift_start, end_time=shift_end))
        db.commit()
        print("Extra demo accounts added (skipped any that already existed).")
    finally:
        db.close()


if __name__ == "__main__":
    seed_extra()