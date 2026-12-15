-- 002_scheduling.sql
-- Clinic opening hours, staff working hours and time off.
-- Safe to run on a database that already has these tables (IF NOT EXISTS).

-- Clinic opening hours: one row per weekday (0 = Monday ... 6 = Sunday).
CREATE TABLE IF NOT EXISTS opening_hours (
    id            INTEGER NOT NULL,
    weekday       INTEGER NOT NULL,
    open_time     TIME    NOT NULL,
    close_time    TIME    NOT NULL,
    is_day_closed BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    UNIQUE (weekday)
);

-- A staff member's regular weekly working hours.
CREATE TABLE IF NOT EXISTS staff_availabilities (
    id         INTEGER NOT NULL,
    staff_id   INTEGER NOT NULL,
    weekday    INTEGER NOT NULL,
    start_time TIME    NOT NULL,
    end_time   TIME    NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY (staff_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_staff_availabilities_staff_id ON staff_availabilities (staff_id);

-- Time off (holiday, sick leave) that blocks a staff member's slots.
CREATE TABLE IF NOT EXISTS leave_blocks (
    id         INTEGER  NOT NULL,
    staff_id   INTEGER  NOT NULL,
    start_time DATETIME NOT NULL,
    end_time   DATETIME NOT NULL,
    reason     VARCHAR(255),
    PRIMARY KEY (id),
    FOREIGN KEY (staff_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_leave_blocks_staff_id   ON leave_blocks (staff_id);
CREATE INDEX IF NOT EXISTS ix_leave_blocks_start_time ON leave_blocks (start_time);
CREATE INDEX IF NOT EXISTS ix_leave_blocks_end_time   ON leave_blocks (end_time);