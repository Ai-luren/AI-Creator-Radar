"""Pure feed cache eligibility and source access retry policy."""
from __future__ import annotations

import email.utils
import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

try:
    from scripts.model_source_parsers import MAX_ITEMS_PER_SOURCE
    from scripts.snapshot_io import parse_stamp
except ModuleNotFoundError:
    from model_source_parsers import MAX_ITEMS_PER_SOURCE
    from snapshot_io import parse_stamp

FEED_CACHE_MAX_AGE = timedelta(hours=6)


def feed_cache_key(source, parser_revision):
    return hashlib.sha256(json.dumps([source, parser_revision], sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def valid_feed_validator(value):
    return isinstance(value, str) and 0 < len(value) <= 512 and not re.search(r"[\r\n]", value)


def feed_items_hash(items):
    return hashlib.sha256(json.dumps(items, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def reusable_feed_cache(source, entry, now, parser_revision):
    # Listing validators cannot validate independently mutable article dates.
    if (not parser_revision or source.get("type", "html").lower() != "rss"
            or source.get("articleDateCheck") or not isinstance(entry, dict)
            or entry.get("key") != feed_cache_key(source, parser_revision)
            or not valid_feed_validator(entry.get("etag"))):
        return None
    items = entry.get("items")
    if (not isinstance(items, list) or len(items) > MAX_ITEMS_PER_SOURCE
            or not all(isinstance(row, dict) and isinstance(row.get("title"), str)
                       and isinstance(row.get("url"), str) for row in items)
            or entry.get("itemsHash") != feed_items_hash(items)):
        return None
    try:
        fetched = datetime.fromisoformat(entry["downloadedAt"])
        if not fetched.tzinfo or not timedelta(0) <= now-fetched < FEED_CACHE_MAX_AGE:
            return None
    except (KeyError, TypeError, ValueError):
        return None
    return entry


def access_fault_domain(url):
    """Group language variants of a route, not unrelated HTML and API routes."""
    parts = urlsplit(url)
    segments = [p.casefold() for p in parts.path.split("/") if p]
    if segments and re.fullmatch(r"(?:en|zh|ja|ko|fr|es|de)(?:-[a-z]{2,4})?", segments[0]):
        segments.pop(0)
    return (parts.hostname or "").lower() + "/" + (segments[0] if segments else "")


def access_fault_code(error):
    code = getattr(error, "code", None)
    if code in (403, 429):
        return code
    m = re.search(r"\bHTTP(?: Error)?\s+(403|429)\b", str(error or ""), re.I)
    return int(m[1]) if m else None


def access_retry_at(error, now, minimum):
    """Never request ahead of a provider's Retry-After."""
    value = getattr(error, "headers", None)
    value = value.get("Retry-After", "") if value else ""
    if not value:
        m = re.search(r"; Retry-After: ([^\r\n]+)$", str(error or ""))
        value = m[1] if m else ""
    if str(value).isdigit():
        try:
            return max(minimum, now + timedelta(seconds=int(value)))
        except OverflowError:
            return datetime.max.replace(tzinfo=timezone.utc)
    if value:
        try:
            retry = email.utils.parsedate_to_datetime(value)
            if retry.tzinfo is not None:
                return max(minimum, retry)
        except (ValueError, TypeError, OverflowError):
            pass
    return minimum


def dead_page_pause(last_success, now):
    """A page with no good read in two weeks is left alone for a week at a time.

    One that worked more recently gets no pause beyond its growing retry delay: two hiccups
    within hours must not silence it for a day."""
    last=parse_stamp(last_success)
    return timedelta(0) if last and now-last<=timedelta(days=14) else timedelta(days=7)


def retryable_source_error(error: str) -> bool:
    # Do not retry 403, invalid XML, or deterministic parsing errors.
    return bool(re.search(r"HTTP Error (?:408|5\d\d)\b|timed? ?out|temporary failure|connection reset", error, re.I))


