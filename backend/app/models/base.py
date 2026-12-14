from datetime import datetime, timezone


def utc_now() -> datetime:
    """Returns current UTC datetime without tzinfo for standard database storage (SRS 6.2)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
