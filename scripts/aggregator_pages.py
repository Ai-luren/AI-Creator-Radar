"""Walk every page of an aggregator's seven-day selection.

AIHOT and AIPick ask clients to stop paging at the first item they already have,
so older pages are read again only once a day; that pass also removes withdrawn items.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote

MAX_PAGES = 8
WINDOW = timedelta(days=7)
FULL_SWEEP_EVERY = timedelta(hours=24)


def parse_stamp(value):
    try:
        stamp = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return stamp if stamp.tzinfo else None


def week_items(first, previous_items, last_sweep, url, fetch_page, now=None):
    """Return (items, sweep stamp, error). A failed later page keeps what is already stored."""
    now = now or datetime.now(timezone.utc)
    known = {row["id"]: row for row in previous_items or [] if isinstance(row, dict) and row.get("id")}
    swept = parse_stamp(last_sweep)
    full = not known or not swept or not timedelta(0) <= now - swept < FULL_SWEEP_EVERY
    rows, page, pages, error = list(first["items"]), first, 1, None
    while True:
        cursor = (page.get("page") or {}).get("nextCursor")
        complete = not cursor
        if complete or pages >= MAX_PAGES or (not full and any(row.get("id") in known for row in page["items"])):
            break
        try:
            page = fetch_page(url + "&cursor=" + quote(str(cursor), safe=""))
            if not isinstance(page, dict) or not isinstance(page.get("items"), list):
                raise ValueError("page is missing an items array")
        except (OSError, ValueError) as exc:
            error = f"later page: {exc}"
            break
        rows += page["items"]
        pages += 1
    if not complete:
        # Not every page was read: keep stored items that are still inside the window.
        rows += [row for row in known.values() if (parse_stamp(row.get("publishedAt")) or now) >= now - WINDOW]
    unique, seen = [], set()
    for row in rows:
        if row.get("id") and row["id"] in seen:
            continue
        seen.add(row.get("id"))
        unique.append(row)
    return unique, now.isoformat(timespec="seconds") if complete else last_sweep, error
