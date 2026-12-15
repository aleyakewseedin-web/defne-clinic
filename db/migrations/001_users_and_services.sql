-- 001_users_and_services.sql
-- People and the service catalogue.
-- Safe to run on a database that already has these tables (IF NOT EXISTS).
-- SQLAlchemy stores enum columns by member NAME (e.g. 'ADMINISTRATOR', 'CONFIRMED'),
-- so seed data and queries must use those names.

-- Users: one table for Customer, Staff and Administrator (single-table inheritance).
-- phone/notes are used by customers, display_name by staff.
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER      NOT NULL,
    name          VARCHAR(150) NOT NULL,
    email         VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          VARCHAR(13)  NOT NULL,
    created_at    DATETIME     NOT NULL,
    phone         VARCHAR(50),
    notes         TEXT,
    display_name  VARCHAR(150),
    PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);

CREATE TABLE IF NOT EXISTS services (
    id               INTEGER      NOT NULL,
    name             VARCHAR(150) NOT NULL,
    duration_minutes INTEGER      NOT NULL,
    active           BOOLEAN      NOT NULL,
    PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_services_name ON services (name);

-- Which staff member can deliver which service (many-to-many).
CREATE TABLE IF NOT EXISTS staff_services (
    staff_id   INTEGER NOT NULL,
    service_id INTEGER NOT NULL,
    PRIMARY KEY (staff_id, service_id),
    FOREIGN KEY (staff_id)   REFERENCES users (id)    ON DELETE CASCADE,
    FOREIGN KEY (service_id) REFERENCES services (id) ON DELETE CASCADE
);