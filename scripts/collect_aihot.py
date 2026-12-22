#!/usr/bin/env python3
"""Fetch the latest selected AIHOT items into the site data snapshot."""

from __future__ import annotations

import argparse
import gzip
import json
import os
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

try:
    from scripts.aggregator_pages import week_items
except ModuleNotFoundError:
    from aggregator_pages import week_items

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site" / "data" / "aihot-items.json"
API_URL = "https://aihot.news/api/v1/items?mode=selected&window=7d&limit=100"
ACTOR = "0b482b0d-92b0-493c-8b24-5cac9f005987"


def read_existing() -> dict:
    try:
        value = json.loads(OUTPUT.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def atomic_write(payload: dict) -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".aihot-items-", suffix=".json", dir=OUTPUT.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(payload, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
        os.replace(temporary, OUTPUT)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def fetch_later_page(url: str) -> dict:
    request = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "User-Agent": f"aihot-api/2.0.0 aihot-actor/{ACTOR}",
    })
    with urllib.request.urlopen(request, timeout=20) as response:
        body = response.read()
        if response.headers.get("Content-Encoding", "").lower() == "gzip":
            body = gzip.decompress(body)
    return json.loads(body.decode("utf-8"))


def collect(dry_run: bool = False) -> tuple[int, bool]:
    previous = read_existing()
    headers = {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "User-Agent": f"aihot-api/2.0.0 aihot-actor/{ACTOR}",
    }
    # A conditional token is valid only for the same representation.
    if previous.get("requestUrl") == API_URL and isinstance(previous.get("items"), list) and previous.get("etag"):
        headers["If-None-Match"] = previous["etag"]
    request = urllib.request.Request(API_URL, headers=headers)

    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            body = response.read()
            if response.headers.get("Content-Encoding", "").lower() == "gzip":
                body = gzip.decompress(body)
            data = json.loads(body.decode("utf-8"))
            if not isinstance(data, dict) or not isinstance(data.get("items"), list):
                raise ValueError("AIHOT response is missing an items array")
            items, swept, page_error = week_items(
                data, previous.get("items"), previous.get("lastFullSweepAt"), API_URL, fetch_later_page)
            if page_error:
                print("AIHOT warning:", page_error)
            payload = {
                "source": "AIHOT",
                "sourceUrl": "https://aihot.news",
                "attribution": {"name": "AIHOT", "url": "https://aihot.news"},
                "window": "7d",
                "requestUrl": API_URL,
                "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "etag": response.headers.get("ETag", ""),
                "schemaVersion": data.get("schemaVersion"),
                "page": data.get("page", {}),
                "lastFullSweepAt": swept,
                "items": items,
            }
    except urllib.error.HTTPError as error:
        if error.code != 304:
            raise
        if "If-None-Match" not in headers or not isinstance(previous.get("items"), list):
            raise RuntimeError("AIHOT returned 304 without a matching existing snapshot") from error
        checked = datetime.now(timezone.utc).isoformat(timespec="seconds")
        payload = {**previous, "checkedAt": checked, "itemsValidatedAt": checked}
        if not dry_run:
            atomic_write(payload)
        return len(payload["items"]), True

    payload["itemsValidatedAt"] = payload["fetchedAt"]
    if not dry_run:
        atomic_write(payload)
    return len(payload["items"]), False


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch AIHOT selected items for the creator radar.")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and validate without writing the snapshot.")
    args = parser.parse_args()
    count, unchanged = collect(dry_run=args.dry_run)
    action = "validated; unchanged (304)" if unchanged else "validated"
    if not args.dry_run:
        action += f" and wrote {OUTPUT.relative_to(ROOT)}"
    print(f"AIHOT: {count} items {action}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
