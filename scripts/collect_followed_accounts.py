#!/usr/bin/env python3
"""Every post of the official accounts the user asked to follow, not only the ones an aggregator selected.

Accounts: config/followed-accounts.json. Posts come from AIHOT's public API (mode=all); X itself is not read.
Posts of one thread become one row led by its most important post; threads below minScore (community
galleries, small tips) are left out. A failed read keeps the account's previous rows.
Output: site/data/followed-posts.json
"""
import gzip
import json
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from collect_aihot import ACTOR  # noqa: E402

CONFIG = ROOT / "config/followed-accounts.json"
OUTPUT = ROOT / "site/data/followed-posts.json"
API = "https://aihot.news/api/v1/items?mode=all&window=7d&limit=100&q="
THREAD_GAP, MAX_PAGES = timedelta(minutes=5), 4


def fetch(url):
    request = urllib.request.Request(url, headers={
        "Accept": "application/json", "Accept-Encoding": "gzip", "User-Agent": f"aihot-api/2.0.0 aihot-actor/{ACTOR}"})
    with urllib.request.urlopen(request, timeout=20) as response:
        body = response.read()
        if response.headers.get("Content-Encoding", "").lower() == "gzip":
            body = gzip.decompress(body)
    return json.loads(body.decode("utf-8"))


def stamp(value):
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


def posts_of(account, get):
    """The account's own posts: the link must be a post of that handle, whatever else the search returns."""
    url, cursor, out = API + quote(account["name"]), "", {}
    prefix = f"https://x.com/{account['handle']}/status/".lower()
    for _ in range(MAX_PAGES):
        doc = get(url + ("&cursor=" + quote(cursor) if cursor else ""))
        if not isinstance(doc.get("items"), list):
            raise ValueError("no items")
        for x in doc["items"]:
            link = (x.get("links") or {}).get("original") or ""
            if link.lower().startswith(prefix) and x.get("title") and x.get("publishedAt"):
                out[link] = {"title": x["title"], "summary": str(x.get("summary") or "")[:300], "url": link,
                             "publishedAt": x["publishedAt"], "score": int(x.get("score") or 0)}
        cursor = (doc.get("page") or {}).get("nextCursor") or ""
        if not cursor:
            break
    return sorted(out.values(), key=lambda p: stamp(p["publishedAt"]))


def threads(posts, minimum):
    groups = []
    for post in posts:
        if groups and stamp(post["publishedAt"]) - stamp(groups[-1][-1]["publishedAt"]) <= THREAD_GAP:
            groups[-1].append(post)
        else:
            groups.append([post])
    rows = []
    for group in groups:
        lead = max(group, key=lambda p: p["score"])
        if lead["score"] >= minimum:
            rows.append({**lead, "more": [{"title": p["title"], "url": p["url"]} for p in group if p is not lead]})
    return rows[::-1]


def refresh(previous, config, now, get=fetch):
    rows, errors = [], []
    since = now - timedelta(days=7)
    for account in config["accounts"]:
        try:
            mine = threads(posts_of(account, get), config["minScore"])
        except Exception as error:  # noqa: BLE001 - keep what was read before
            errors.append(account["handle"] + ": " + type(error).__name__)
            mine = [x for x in previous.get("items", []) if x.get("handle") == account["handle"]]
        rows += [{**x, "account": account["name"], "handle": account["handle"]} for x in mine if stamp(x["publishedAt"]) >= since]
    rows.sort(key=lambda x: stamp(x["publishedAt"]), reverse=True)
    checked = previous.get("checkedAt", "") if len(errors) == len(config["accounts"]) else now.isoformat(timespec="seconds")
    return {"schema": "followed-posts/v1", "source": "AIHOT", "checkedAt": checked, "errors": errors, "items": rows}


def main():
    try:
        previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        previous = {}
    doc = refresh(previous, json.loads(CONFIG.read_text(encoding="utf-8")), datetime.now(timezone.utc))
    OUTPUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("followed accounts:", len(doc["items"]), "rows;", doc["errors"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
