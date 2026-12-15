-- 003_bookings_and_reminders.sql
-- Appointments and their in-app reminders. Needs 001 (users, services).
-- Safe to run on a database that already has these tables (IF NOT EXISTS).

-- Appointments. The interval is half-open: [start_time, end_time).
-- A service cannot be deleted while bookings reference it (ON DELETE RESTRICT).
CREATE TABLE IF NOT EXISTS bookings (
    id           INTEGER     NOT NULL,
    customer_id  INTEGER     NOT NULL,
    staff_id     INTEGER     NOT NULL,
    service_id   INTEGER     NOT NULL,
    start_time   DATETIME    NOT NULL,
    end_time     DATETIME    NOT NULL,
    status       VARCHAR(9)  NOT NULL,
    created_at   DATETIME    NOT NULL,
    created_by   INTEGER     NOT NULL,
    cancelled_by INTEGER,
    cancelled_at DATETIME,
    completed_at DATETIME,
    PRIMARY KEY (id),
    FOREIGN KEY (customer_id) REFERENCES users (id)    ON DELETE CASCADE,
    FOREIGN KEY (staff_id)    REFERENCES users (id)    ON DELETE CASCADE,
    FOREIGN KEY (service_id)  REFERENCES services (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_bookings_customer_id ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS ix_bookings_staff_id    ON bookings (staff_id);
CREATE INDEX IF NOT EXISTS ix_bookings_service_id  ON bookings (service_id);
CREATE INDEX IF NOT EXISTS ix_bookings_start_time  ON bookings (start_time);
CREATE INDEX IF NOT EXISTS ix_bookings_end_time    ON bookings (end_time);
CREATE INDEX IF NOT EXISTS ix_bookings_status      ON bookings (status);
-- Speeds up the overlap check for one staff member's day.
CREATE INDEX IF NOT EXISTS ix_bookings_staff_time_overlap
    ON bookings (staff_id, start_time, end_time, status);

-- One in-app reminder per booking.
CREATE TABLE IF NOT EXISTS reminders (
    id            INTEGER  NOT NULL,
    booking_id    INTEGER  NOT NULL,
    customer_id   INTEGER  NOT NULL,
    message       TEXT     NOT NULL,
    created_at    DATETIME NOT NULL,
    scheduled_for DATETIME,
    is_withdrawn  BOOLEAN  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE (booking_id),
    FOREIGN KEY (booking_id)  REFERENCES bookings (id) ON DELETE CASCADE,
    FOREIGN KEY (customer_id) REFERENCES users (id)    ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_reminders_customer_id ON reminders (customer_id);