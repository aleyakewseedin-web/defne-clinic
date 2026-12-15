-- 005_audit_events.sql
-- Audit trail of who did what, and when.
-- Safe to run on a database that already has these tables (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS audit_events (
    id            INTEGER      NOT NULL,
    actor_id      INTEGER      NOT NULL,
    action        VARCHAR(100) NOT NULL,
    target_entity VARCHAR(100) NOT NULL,
    target_id     INTEGER      NOT NULL,
    timestamp     DATETIME     NOT NULL,
    details       TEXT,
    PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS ix_audit_events_actor_id  ON audit_events (actor_id);
CREATE INDEX IF NOT EXISTS ix_audit_events_target_id ON audit_events (target_id);
CREATE INDEX IF NOT EXISTS ix_audit_events_timestamp ON audit_events (timestamp);