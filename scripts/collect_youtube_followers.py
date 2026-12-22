#!/usr/bin/env python3
"""Daily subscriber counts of verified official YouTube channels, read signed out.

YouTube is the only tracked platform whose public page may be read by a program
(robots.txt) and shows the count without a login or a human check, so it is the
only one collected in the cloud. The other platforms stay with the local task.

Reads site/data/social-accounts.json (never writes it); each count is the
channel's own header, as displayed (rounded by YouTube). A channel that cannot be
read keeps its last count and date.
Output: site/data/social-youtube.json
"""
import json
import re
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ACCOUNTS = ROOT / "site/data/social-accounts.json"
OUTPUT = ROOT / "site/data/social-youtube.json"
UA = "Mozilla/5.0 (compatible; AI-Creator-Radar/1.0)"
UNITS = {"": 1, "K": 1_000, "M": 1_000_000, "B": 1_000_000_000}


class Blocked(Exception):
    """YouTube asked for a check or a pause: stop for this run."""


def fetch(url):
    request = urllib.request.Request(url + "?hl=en", headers={"User-Agent": UA, "Accept-Language": "en"})
    try:
        with urllib.request.urlopen(request, timeout=20) as r:
            final, page = r.geturl(), r.read().decode("utf8", "replace")
    except urllib.error.HTTPError as error:
        if error.code in (403, 429):
            raise Blocked("HTTP %d" % error.code)
        raise
    if not final.startswith("https://www.youtube.com/"):
        raise Blocked("redirected to " + final.split("?")[0])
    return page


def subscribers(page, url):
    """The channel's own count, or None. Recommended channels on the page have counts too."""
    want = url.rstrip("/").rsplit("/", 1)[-1].casefold()
    handles = {m.casefold() for m in re.findall(r'"vanityChannelUrl":"[^"]*/(@[^"/]+)"', page)}
    if want not in handles | {m.casefold() for m in re.findall(r'"externalId":"(UC[\w-]+)"', page)}:
        return None
    # Only the channel header pairs the count with the number of videos.
    header = {number(*m) for m in re.findall(r'"accessibilityLabel":"([\d.,]+)( thousand| million| billion)? subscribers?, [\d.,]+[^"]{0,12} videos?"', page)}
    # Elsewhere the channel is listed by handle, sometimes with a slightly older count: a big difference means a misread.
    marks = re.sub(r"\\u206[89]|[\u2068\u2069]", "", page)
    listed = {number(n, u) for h, n, u in re.findall(r"(@[\w.·-]+) • ([\d.,]+)([KMB]?) subscribers?\b", marks) if h.casefold() in handles}
    if len(header) != 1:
        return None
    count = header.pop()
    return count if all(abs(x - count) <= max(count, x) * 0.1 for x in listed) else None


def number(value, unit):
    return round(float(value.replace(",", "")) * UNITS[unit.strip()[:1].upper().replace("T", "K")])


def display(count):
    if count < 10_000:
        return str(count)
    return re.sub(r"\.0$", "", "%.1f" % (count / 10_000)) + "万"


def collect(accounts, previous, today, get=fetch, pause=1.0):
    urls = list(dict.fromkeys(a["url"] for b in accounts.get("brands", []) for a in b.get("accounts", [])
                              if a.get("platform") == "YouTube" and a.get("status") == "verified" and a.get("url")))
    items = {u: previous[u] for u in urls if u in previous}
    failed = []
    for url in urls:
        if items.get(url, {}).get("day") == today:
            continue
        try:
            count = subscribers(get(url), url)
        except Blocked as error:
            failed.append({"url": url, "reason": str(error)})
            break
        except (OSError, ValueError) as error:
            failed.append({"url": url, "reason": str(error)[:80]})
            continue
        if count is None:
            failed.append({"url": url, "reason": "no own subscriber count on the page"})
        else:
            items[url] = {"followers": count, "followersDisplay": display(count), "day": today}
        time.sleep(pause)
    return items, failed


def main():
    now = datetime.now(timezone(timedelta(hours=8)))
    try:
        previous = json.loads(OUTPUT.read_text(encoding="utf8"))
    except (OSError, ValueError):
        previous = {}
    items, failed = collect(json.loads(ACCOUNTS.read_text(encoding="utf8")), previous.get("items", {}), now.date().isoformat())
    print("youtube followers:", sum(x["day"] == now.date().isoformat() for x in items.values()), "today of", len(items), "failed:", failed)
    if items != previous.get("items"):
        OUTPUT.write_text(json.dumps({"schema": "social-youtube/v1", "updatedAt": now.isoformat(timespec="seconds"), "items": items},
                                     ensure_ascii=False, indent=1) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
