-- 004_walk_in_queue.sql
-- The walk-in queue. Needs 001 (users).
-- Safe to run on a database that already has these tables (IF NOT EXISTS).

-- Walk-in queue. The UNIQUE constraint stops two patients getting the same
-- number on the same day, even if two requests arrive at once.
CREATE TABLE IF NOT EXISTS queue_entries (
    id            INTEGER      NOT NULL,
    day           DATE         NOT NULL,
    queue_number  INTEGER      NOT NULL,
    status        VARCHAR(9)   NOT NULL,
    patient_name  VARCHAR(150) NOT NULL,
    customer_id   INTEGER,
    staff_id      INTEGER,
    registered_at DATETIME     NOT NULL,
    in_service_at DATETIME,
    completed_at  DATETIME,
    PRIMARY KEY (id),
    CONSTRAINT uq_queue_day_number UNIQUE (day, queue_number),
    FOREIGN KEY (customer_id) REFERENCES users (id) ON DELETE SET NULL,
    FOREIGN KEY (staff_id)    REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_queue_entries_day    ON queue_entries (day);
CREATE INDEX IF NOT EXISTS ix_queue_entries_status ON queue_entries (status);