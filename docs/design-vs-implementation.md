# Design document vs. what is built

This compares the UML and System Design Specification (November 2026) with the code as
it stands at the halfway point. Each row says whether the code **matches**, **differs**
or is **missing**, with the reason and what is planned.

## Behaviour that matches the design

| Design (page) | In the code | Evidence |
|---|---|---|
| Three roles with strict guards (p.2, FR-1.1 to 1.5) | Login returns a signed token. `any_user`, `staff_or_admin` and `admin_only` guard every route. Customers see only their own data, staff only their own schedule. Other people's bookings answer 404, so ids cannot be guessed. | `core/auth.py`, `tests/test_auth_api.py` |
| Half-open interval rule (p.2, 1.2) | A booking ending at 10:00 does not clash with one starting at 10:00. | `services/slot_engine.py`, `BookingRepository.find_staff_clash`, `test_back_to_back_is_not_a_clash` |
| Slot search (p.6, FR-3.1 to 3.2) | Free times within opening hours and staff hours, minus leave and confirmed bookings. A date range of up to 14 days. | `api/slots.py`, `tests/test_slot_engine.py` |
| Booking with plain-language 409 (p.6, 8, FR-4.1 to 4.3) | A taken slot returns 409 with "The selected slot has already been booked or is no longer available." | `api/bookings.py`, `tests/test_concurrency.py` |
| Booking lifecycle (p.5, FR-5.x) | Confirmed, then Completed, Cancelled or NoShow. Cancelled rows are kept with who and when. Past bookings cannot be rescheduled or cancelled. | `api/bookings.py`, `tests/test_bookings_api.py` |
| In-app reminder (p.4, FR-8.x) | Created in the same transaction as the booking, updated on reschedule, withdrawn on cancel or no-show. | `api/bookings.py` |
| Audit trail (NFR-8) | Every booking, queue and profile change writes an `audit_events` row. | `AuditRepository` |
| Walk-in queue (p.5, FR-6.x) | Unique number per day. Status moves forward only: Waiting, InService, Done. | `api/queue.py`, constraint `uq_queue_day_number` |
| Reports and day view (FR-7.x) | Counts by service and status, no-shows, and a staff day view. | `api/staff.py` |

## Where the code differs from the design

| Design says | Code does | Why / consequence | Plan |
|---|---|---|---|
| **PostgreSQL 16**, with a GiST exclusion constraint `no_overlapping_confirmed_bookings` so the database itself refuses overlaps (p.4, 8, FR-4.4) | **SQLite**. Overlaps are refused by a query inside a lock (`threading.Lock`) in the route. | SQLite has no exclusion constraints. The lock works for one server process only. Several workers could race. The two-request test passes because both requests run in one process. | Move to PostgreSQL and add the constraint as a migration. |
| UUID primary keys | Integer ids | Simpler for a first version. Ids are not secret because ownership is checked on every route. | Keep, or change with the move to PostgreSQL. |
| `User` plus separate `CustomerProfile` and `StaffProfile` tables (p.4) | One `users` table with Customer, Staff and Administrator subclasses (single-table inheritance) | Fewer joins. Subclass-only columns (`phone`, `notes`, `display_name`) are empty for other roles. | Keep. Documented in the data model. |
| `username` on User | Login by `email` | Email is unique and already required. | Keep. |
| Reschedule is one atomic transaction that locks the target slot (p.7, FR-5.2) | Checks for a clash and then saves, **without** taking the booking lock | A tiny window where two requests could take the same new time. Booking itself takes the lock. | Take the same lock, then rely on the database constraint. |
| Names: `Service.is_active`, `OpeningHours.is_closed`, `QueueEntry.visit_date`, `served_by_staff_id`, `BookingStatus.NO_SHOW`, `QueueStatus.IN_SERVICE` and `LEFT_CANCELLED` | `active`, `is_day_closed`, `day`, `staff_id`, `NOSHOW`, `INSERVICE`, `LEFT` | Naming only. Behaviour is the same. | Update the diagrams to the code names. |
| `AuditEvent.details` as JSON | Plain text | Enough for reading the log. | Keep. |
| Queue: a patient can leave only while Waiting (p.5) | A patient can also leave while In Service | A patient may walk out during treatment. | Update the state diagram. |
| `Reminder.update_time()` and `withdraw()`, `LeaveBlock.overlaps_with()` methods | The same logic lives in the routes and the slot engine | Behaviour matches, but not as methods on the classes. | Optional. |

## Missing

| Design item | State |
|---|---|
| Clash warning when a walk-in arrives close to a booked visit (FR-6.6, priority "extra") | Not built. |
| Rejecting a booking that starts in the past when it is created (FR-5.5 covers changes only) | Not built. Changes to past bookings are refused. |
| Docker setup (design lists Docker) | Not built. The app runs with Python and Node directly. |

## Data model summary

10 tables: `users`, `services`, `staff_services` (many-to-many), `opening_hours`,
`staff_availabilities`, `leave_blocks`, `bookings`, `reminders` (one per booking),
`queue_entries` and `audit_events`. Constraints added on purpose:

- `uq_queue_day_number`: no two walk-ins share a number on the same day.
- `ix_bookings_staff_time_overlap`: index on staff, start, end and status, which speeds
  up the overlap check.
- `bookings.service_id ... ON DELETE RESTRICT`: a service with bookings cannot be deleted.
- `reminders.booking_id UNIQUE ... ON DELETE CASCADE`: one reminder per booking, and it
  cannot outlive its booking.
