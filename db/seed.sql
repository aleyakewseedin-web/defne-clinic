-- seed.sql: starter data for development and demos.
-- Safe to run again and again: every row is looked up by its natural key
-- (email, service name, weekday) and only inserted when it is missing.
--
-- Accounts (the hashes are bcrypt, the same ones app/db/seed.py creates):
--   admin@defneclinic.com  / admin123
--   anna@defneclinic.com   / staff123
--   alice@example.com      / customer123
--
-- Enum columns hold the member NAME (ADMINISTRATOR, STAFF, CUSTOMER).

-- Users -----------------------------------------------------------------
INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at, phone, notes, display_name)
VALUES ('Bob Manager', 'admin@defneclinic.com',
        '$2b$12$qX31VCQjThpm93VjLtmLLO86Yhq3CxBhcZtg/N32hGXs6TH3NEu3O',
        'ADMINISTRATOR', CURRENT_TIMESTAMP, NULL, NULL, NULL);

INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at, phone, notes, display_name)
VALUES ('Nurse Anna', 'anna@defneclinic.com',
        '$2b$12$GF1wDHVgK7eXGG9xTnvLcuNX2L5BJtoyH30vG/lLROidfImfIEK0K',
        'STAFF', CURRENT_TIMESTAMP, NULL, NULL, 'Nurse Anna');

INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at, phone, notes, display_name)
VALUES ('Alice Smith', 'alice@example.com',
        '$2b$12$hTa8QFLiVtfaom0ywQOw9.Ymgd0PjVGBBKQgKdiq5bByp5xPg8B6q',
        'CUSTOMER', CURRENT_TIMESTAMP, '+90 555 123 4567',
        'Requires ground floor access (wheelchair).', NULL);

-- Service catalogue -------------------------------------------------------
INSERT OR IGNORE INTO services (name, duration_minutes, active)
VALUES ('Blood Pressure & Vital Signs Check', 15, 1);
INSERT OR IGNORE INTO services (name, duration_minutes, active)
VALUES ('General Nurse Consultation', 30, 1);
INSERT OR IGNORE INTO services (name, duration_minutes, active)
VALUES ('Wound Dressing & Bandaging', 20, 1);

-- Nurse Anna delivers all three services ----------------------------------
INSERT OR IGNORE INTO staff_services (staff_id, service_id)
SELECT u.id, s.id
FROM users u
JOIN services s ON s.name IN ('Blood Pressure & Vital Signs Check',
                              'General Nurse Consultation',
                              'Wound Dressing & Bandaging')
WHERE u.email = 'anna@defneclinic.com';

-- Clinic opening hours (0 = Monday ... 6 = Sunday; Sunday closed) -----------
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (0, '09:00:00', '17:00:00', 0);
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (1, '09:00:00', '17:00:00', 0);
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (2, '09:00:00', '17:00:00', 0);
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (3, '09:00:00', '17:00:00', 0);
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (4, '09:00:00', '17:00:00', 0);
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (5, '09:00:00', '13:00:00', 0);
INSERT OR IGNORE INTO opening_hours (weekday, open_time, close_time, is_day_closed) VALUES (6, '09:00:00', '17:00:00', 1);

-- Nurse Anna works Monday to Friday, 09:00 to 17:00 ---------------------------
-- (no unique key on this table, so check for an existing row first)
INSERT INTO staff_availabilities (staff_id, weekday, start_time, end_time)
SELECT u.id, d.weekday, '09:00:00', '17:00:00'
FROM users u
JOIN (SELECT 0 AS weekday UNION ALL SELECT 1 UNION ALL SELECT 2
      UNION ALL SELECT 3 UNION ALL SELECT 4) d
WHERE u.email = 'anna@defneclinic.com'
  AND NOT EXISTS (SELECT 1 FROM staff_availabilities a
                  WHERE a.staff_id = u.id AND a.weekday = d.weekday);