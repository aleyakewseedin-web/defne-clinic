# Defne Family Clinic: appointment and queue system

A web app for a small family clinic. **Customers** book, reschedule and cancel
appointments and see their reminders. **Staff** see their day and run the walk-in
queue. **Administrators** manage services, opening hours, staff and reports.
The core rule is that one staff member can never be booked twice for the same time.

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Zod (form and response validation) |
| Backend | Python 3.13, FastAPI, Pydantic |
| Data access | Repository classes on top of SQLAlchemy |
| Database | SQLite file (`backend/defne_clinic.db`), schema in numbered SQL migrations |

## Run it from a clean start

You need Python 3.13 and Node 20 or newer. Open two terminals.

**1. Backend** (from the `backend` folder)

```powershell
pip install -r requirements.txt
python -m app.db.migrate --seed        # create the tables, then load the starter data
python -m app.db.seed_extra            # optional: 2 more customers and 4 more nurses
python -m uvicorn app.main:app --reload
```

The API is now on http://127.0.0.1:8000, with interactive docs at http://127.0.0.1:8000/api/docs.

To start again from nothing, stop the server, delete `backend/defne_clinic.db`
and repeat the three commands above.

**2. Frontend** (from the `frontend` folder)

```powershell
npm install
npm run dev
```

Open http://localhost:5173. The dev server forwards `/api` to the backend on port 8000.

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Customer | alice@example.com | customer123 |
| Customer | carlos@example.com, ece@example.com | customer123 |
| Staff | anna@defneclinic.com | staff123 |
| Staff | mehmet@, zeynep@, deniz@, selin@defneclinic.com | staff123 |
| Administrator | admin@defneclinic.com | admin123 |

The extra customers and nurses exist only after `seed_extra`.

## Tests

```powershell
cd backend
python -m pytest
```

Covers the slot engine, bookings, the walk-in queue, logins and role checks, a
two-request race for the same slot, the migrations and the repositories.

## Database migrations

Schema changes live in `db/migrations/` as numbered SQL files (`001_...sql`,
`002_...sql`). `python -m app.db.migrate` applies the ones that have not run yet and
records them in a `schema_migrations` table. `python -m app.db.migrate --status`
lists what is applied. `db/seed.sql` holds the starter data and can be run again safely.
To change a table, add a new numbered file rather than editing an old one.

## How the code is organised

```
backend/app/
  api/            routes: decide who may do what, return JSON
  core/           settings, login tokens, role guards, password hashing
  schemas/        Pydantic models: the shape of requests and responses
  repositories/   every database query lives here
  models/         SQLAlchemy tables
  services/       slot engine: calculates free times
  db/             migration runner, seed scripts
db/               migrations/ and seed.sql
frontend/src/
  components/     pages; components/patient/ is the customer area
  schemas/        Zod validation
  api/            fetch client, sends the login token
docs/             design notes and bug notes
```

A request travels: React page, Zod check, API client, FastAPI route (login and role
checked), Pydantic check, repository, SQLAlchemy, SQLite.

## Where the code differs from the design document

The UML design describes PostgreSQL with a database-level exclusion constraint,
UUID ids and separate profile tables. The running code uses SQLite, integer ids and
one users table. See `docs/design-vs-implementation.md` for the full list and the plan.

## 
Repositories live in backend/app/repositories/ (the FastAPI equivalent of lib/repositories). Routes in backend/app/api/ call them and do not import the ORM session directly.