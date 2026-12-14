from datetime import time
from app.core.database import Base, engine, SessionLocal
from app.core.security import get_password_hash
from app.models import (
    Customer, Staff, Administrator, Service,
    OpeningHours, StaffAvailability, Weekday, Role
)


def seed_database():
    print("Creating all database tables matching architectural diagrams...")
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    try:
        # Check if already seeded
        existing_admin = db.query(Administrator).first()
        if existing_admin:
            print("Database already contains seed data. Skipping seed.")
            return

        print("Seeding initial users and profiles (FR-1.1)...")
        
        # 1. Administrator
        admin_user = Administrator(
            name="Bob Manager",
            email="admin@defneclinic.com",
            password_hash=get_password_hash("admin123"),
            role=Role.ADMINISTRATOR
        )
        db.add(admin_user)

        # 2. Staff: Nurse Anna
        staff_user = Staff(
            name="Nurse Anna",
            display_name="Nurse Anna",
            email="anna@defneclinic.com",
            password_hash=get_password_hash("staff123"),
            role=Role.STAFF
        )
        db.add(staff_user)

        # 3. Customer: Alice
        customer_user = Customer(
            name="Alice Smith",
            email="alice@example.com",
            phone="+90 555 123 4567",
            notes="Requires ground floor access (wheelchair).",
            password_hash=get_password_hash("customer123"),
            role=Role.CUSTOMER
        )
        db.add(customer_user)
        db.flush()

        # 4. Services
        print("Seeding service catalogue (FR-2.1)...")
        s1 = Service(name="Blood Pressure & Vital Signs Check", duration_minutes=15, active=True)
        s2 = Service(name="General Nurse Consultation", duration_minutes=30, active=True)
        s3 = Service(name="Wound Dressing & Bandaging", duration_minutes=20, active=True)
        db.add_all([s1, s2, s3])
        db.flush()

        # Link services to Nurse Anna
        staff_user.services.extend([s1, s2, s3])

        # 5. Clinic Opening Hours
        print("Seeding clinic opening hours (FR-2.2)...")
        weekdays_config = [
            (Weekday.MONDAY, time(9, 0), time(17, 0), False),
            (Weekday.TUESDAY, time(9, 0), time(17, 0), False),
            (Weekday.WEDNESDAY, time(9, 0), time(17, 0), False),
            (Weekday.THURSDAY, time(9, 0), time(17, 0), False),
            (Weekday.FRIDAY, time(9, 0), time(17, 0), False),
            (Weekday.SATURDAY, time(9, 0), time(13, 0), False),
            (Weekday.SUNDAY, time(9, 0), time(17, 0), True),
        ]
        
        for w, op, cl, closed in weekdays_config:
            hours = OpeningHours(
                weekday=w.value,
                open_time=op,
                close_time=cl,
                is_day_closed=closed
            )
            db.add(hours)

        # 6. Staff Availability for Nurse Anna
        print("Seeding Nurse Anna's working hours (FR-2.3)...")
        for w in [Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY, Weekday.THURSDAY, Weekday.FRIDAY]:
            avail = StaffAvailability(
                staff_id=staff_user.id,
                weekday=w.value,
                start_time=time(9, 0),
                end_time=time(17, 0)
            )
            db.add(avail)

        db.commit()
        print("\nSeed data loaded successfully!")
        print("------------------------------------------")
        print("Seeded Accounts (Matching Diagram 5):")
        print("1. Administrator: email='admin@defneclinic.com' password='admin123'")
        print("2. Staff Member:  email='anna@defneclinic.com'  password='staff123'")
        print("3. Customer:      email='alice@example.com'     password='customer123'")
        print("------------------------------------------")
    except Exception as e:
        db.rollback()
        print(f"Error seeding database: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
