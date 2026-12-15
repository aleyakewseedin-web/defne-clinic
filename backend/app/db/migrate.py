"""Tiny migration runner for the Defne Family Clinic database (SQLite).

Migrations are plain SQL files in  db/migrations/  named  NNN_description.sql
(001_initial_schema.sql, 002_...). They run in number order, each one inside a
transaction, and every applied file is recorded in the schema_migrations table,
so running the command again only applies what is new.

Usage (from the backend folder):

    python -m app.db.migrate              apply all new migrations
    python -m app.db.migrate --status     show applied / pending migrations
    python -m app.db.migrate --seed       apply migrations, then run db/seed.sql

The database is the one in DATABASE_URL (default: sqlite:///./defne_clinic.db).
"""
import argparse
import hashlib
import os
import re
import sqlite3
import sys
from pathlib import Path

DEFAULT_URL = "sqlite:///./defne_clinic.db"
FILE_PATTERN = re.compile(r"^(\d{3})_[A-Za-z0-9_\-]+\.sql$")
# backend/app/db/migrate.py -> project root is three folders up
PROJECT_ROOT = Path(__file__).resolve().parents[3]


def database_url() -> str:
    try:  # use the same setting as the API (it also reads .env)
        from app.core.config import settings
        return settings.DATABASE_URL
    except ImportError:  # running without the API's dependencies installed
        return os.environ.get("DATABASE_URL", DEFAULT_URL)


def sqlite_path(url: str) -> str:
    prefix = "sqlite:///"
    if not url.startswith(prefix):
        raise SystemExit(
            f"This runner supports SQLite only (got '{url.split(':')[0]}'). "
            "Apply the .sql files with your database's own client instead."
        )
    return url[len(prefix):]


def sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def list_migrations(folder: Path):
    """Return [(version, filename, path)] sorted by version."""
    found = []
    for path in sorted(folder.glob("*.sql")):
        match = FILE_PATTERN.match(path.name)
        if match:
            found.append((match.group(1), path.name, path))
    versions = [v for v, _, _ in found]
    if len(versions) != len(set(versions)):
        raise SystemExit("Two migration files share the same number.")
    return found


def ensure_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations ("
        " version TEXT PRIMARY KEY,"
        " name TEXT NOT NULL,"
        " checksum TEXT NOT NULL,"
        " applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    conn.commit()


def applied(conn: sqlite3.Connection) -> dict:
    rows = conn.execute("SELECT version, name, checksum FROM schema_migrations").fetchall()
    return {version: (name, checksum) for version, name, checksum in rows}


def run_script(conn: sqlite3.Connection, script: str) -> None:
    """Run a script all-or-nothing."""
    try:
        conn.executescript("BEGIN;\n" + script + "\nCOMMIT;")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise


def migrate(db_file: str, folder: Path, out=print) -> int:
    """Apply pending migrations. Returns how many were applied."""
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        ensure_table(conn)
        done = applied(conn)
        count = 0
        for version, name, path in list_migrations(folder):
            sql = path.read_text(encoding="utf-8")
            if version in done:
                if done[version][1] != sha256(sql):
                    out(f"  warning: {name} was changed after it was applied. "
                        "Add a new migration instead of editing an old one.")
                continue
            out(f"  applying {name} ...")
            run_script(
                conn,
                sql + f"\nINSERT INTO schema_migrations (version, name, checksum) "
                      f"VALUES ({quote(version)}, {quote(name)}, {quote(sha256(sql))});",
            )
            count += 1
        out(f"Done. {count} migration(s) applied." if count else "Database is up to date.")
        return count
    finally:
        conn.close()


def status(db_file: str, folder: Path, out=print) -> None:
    conn = sqlite3.connect(db_file)
    try:
        ensure_table(conn)
        done = applied(conn)
        for version, name, _ in list_migrations(folder):
            out(f"  [{'x' if version in done else ' '}] {name}")
    finally:
        conn.close()


def seed(db_file: str, seed_file: Path, out=print) -> None:
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        run_script(conn, seed_file.read_text(encoding="utf-8"))
        out(f"Seed data loaded from {seed_file.name} (safe to run again).")
    finally:
        conn.close()


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--status", action="store_true", help="list applied and pending migrations")
    parser.add_argument("--seed", action="store_true", help="run db/seed.sql after migrating")
    parser.add_argument("--dir", default=str(PROJECT_ROOT / "db"),
                        help="folder that holds migrations/ and seed.sql (default: <project>/db)")
    args = parser.parse_args(argv)

    base = Path(args.dir)
    if not (base / "migrations").is_dir():
        sys.exit(f"Cannot find {base / 'migrations'}. Use --dir to point at the db folder.")
    db_file = sqlite_path(database_url())
    print(f"Database: {db_file}")

    if args.status:
        status(db_file, base / "migrations")
        return
    migrate(db_file, base / "migrations")
    if args.seed:
        seed(db_file, base / "seed.sql")


if __name__ == "__main__":
    main()