# Bug notes

Each note follows the same steps: what I saw (symptom), where it entered the system
(boundary), the real cause, the fix, and how it is now guarded.

## 1. Slot search quietly returned nothing for a past date

- **Symptom:** `GET /api/slots/search?date=2023-10-23` answered `200 OK` with `[]`. A
  customer would read that as "the clinic is fully booked", not "that date is wrong".
- **Boundary:** the API edge. The `date` value was accepted without being checked.
- **Cause:** the slot engine only calculates; it treats any date as valid and, for a
  date in the past, simply finds no future time.
- **Fix:** the route now answers `400 Please choose today or a future date`, rejects dates
  more than 180 days ahead, and limits a range search to 14 days. It also checks that
  the staff member exists and delivers the service.
- **Guard:** the slot tests build their dates from today (`upcoming(weekday)`) instead of
  fixed calendar dates.

## 2. A route used a variable it never declared

- **Symptom:** viewing leave blocks was going to crash with `NameError: name 'current'
  is not defined`. The editor showed the name `_user` greyed out as unused.
- **Boundary:** inside the route function, after adding login checks.
- **Cause:** the dependency was written `_user: User = Depends(staff_or_admin)` but the
  body used `current`. A leading underscore means "unused", so the two names drifted
  apart when the access rule was added.
- **Fix:** the parameter is now `current: User = Depends(staff_or_admin)`, and the body
  uses it to make sure staff only see their own leave.
- **Guard:** `tests/test_auth_api.py` checks that a staff member asking for another staff
  member's leave blocks is refused (403).

## 3. The API docs page had no Authorize button

- **Symptom:** after login was added, the Swagger page returned 401 for every call and
  offered no way to paste a token.
- **Boundary:** how the API describes its login scheme to the docs page.
- **Cause:** the token was read from a plain `Authorization` header parameter, which
  FastAPI does not present as a security scheme.
- **Fix:** read it with `HTTPBearer(auto_error=False)`. The docs page then shows
  **Authorize**, and a missing token still returns the friendly "Please sign in" message.
- **Guard:** `test_endpoints_require_sign_in` checks that every protected route returns 401
  without a token.

## 4. Tests broke because their dates had expired

- **Symptom:** after login and date validation were added, four slot tests failed with
  `401`. After the extra demo nurses were added, the same tests counted 62 free slots
  where they expected 16.
- **Boundary:** the test data, not the app.
- **Causes:** (1) the tests did not send a login token. (2) They hard-coded dates such as
  `2026-12-01`, which become "past dates" that the new rule correctly refuses. (3) They
  assumed Nurse Anna was the only nurse, so every extra nurse added more slots.
- **Fix:** tests use the `customer_h` login fixture, ask for a date at least a week ahead
  on the weekday they need, and search with Nurse Anna's `staff_id`.
- **Guard:** the suite is run on a database with only the three base accounts and again
  after `seed_extra`; both must pass.
