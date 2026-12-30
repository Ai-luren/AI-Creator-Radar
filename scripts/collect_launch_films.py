#!/usr/bin/env python3
"""New model versions the moment an official place shows them, and the films published for them.

Two results, one pass:
* sightings: a version number higher than any our library knows, of a model family it does know
  (whatever the number is), seen on a competitor's own menu or arena, or on the maker's own account.
  Two platforms' accounts naming it count as well; one platform's account alone may be guessing.
  A sighting leaves the list when the library has the version.
* items: films and announcements by model makers and platforms, for sightings and for the releases of
  the last 30 days. Sources: official YouTube channels (public feed), official X accounts (via AIHOT's
  public API; X itself is not read) and official pages that name the model in their heading and carry
  a video. Tutorials, comparisons, sales, contests and creators' reposts are left out.
A failed read keeps what was found before.
Output: site/data/launch-films.json
"""
import html
import json
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from collect_followed_accounts import fetch as fetch_aihot  # noqa: E402

CONFIG = ROOT / "config/launch-films.json"
RELEASES = ROOT / "site/data/model-releases-30d.json"
OUTPUT = ROOT / "site/data/launch-films.json"
DATA = ROOT / "site/data"
FEED = "https://www.youtube.com/feeds/videos.xml?channel_id="
AIHOT = "https://aihot.news/api/v1/items?mode=all&window=7d&limit=100&q="
UA = "Mozilla/5.0 (compatible; AI-Creator-Radar/1.0)"
CHINA = timezone(timedelta(hours=8))
KEEP_DAYS, TEASER_DAYS, FILM_DAYS, POST_DAYS = 90, 14, 21, 7
CREATIVE = {"video", "image", "3d", "audio", "music", "speech"}
ATOM, YT, MEDIA = "{http://www.w3.org/2005/Atom}", "{http://www.youtube.com/xml/schemas/2015}", "{http://search.yahoo.com/mrss/}"
NOT_A_FILM = re.compile(
    r"tutorial|\bhow (?:to|i)\b|\bguide\b|academy|\bvs\b|versus|compar|% off|\bsale\b|\bdeals?\b|discount|coupon|giveaway|contest"
    r"|(?:merry|happy) (?:christmas|holidays|new year)|challenge|winners?\b|prizes?\b|behind the scenes|\bwas made\b|\btips\b|recruit|教程|对比|评测|优惠|折扣|大赛|招募", re.I)
REPOST = re.compile(r"video from \w+ creators?|trending template|follow along", re.I)
# Words that carry a number without being a model family of their own.
NOT_A_FAMILY = {"video", "voice", "image", "music", "audio", "speech", "seed", "sfx", "scribe", "eleven", "gemini", "gpt", "gpt-live"}


def models(releases, aliases):
    """Recent creative models, each with the names a headline may use and its first official day."""
    found = {}
    for row, day in [(x, x.get("publishedAt")) for x in releases.get("items", [])] + [
            (x, x.get("stageDate")) for x in releases.get("verifiedStages", [])]:
        key, name = row.get("modelVersionId"), row.get("modelName")
        if not key or not name or not day or row.get("category") not in CREATIVE:
            continue
        one = found.setdefault(key, {"modelFamilyId": row.get("modelFamilyId"), "modelVersionId": key, "modelName": name,
                                     "vendor": row.get("vendor", ""), "day": day[:10], "category": row["category"], "urls": []})
        one["day"] = min(one["day"], day[:10])
        one["urls"].append((row.get("vendor", ""), row.get("url") or ""))
    for row in releases.get("platformIntegrations", []):
        if row.get("modelVersionId") in found:
            found[row["modelVersionId"]]["urls"].append((row.get("brand", ""), row.get("sourceUrl") or ""))
    for key, one in found.items():
        names = {one["modelName"], re.sub(r"\s+Preview$", "", one["modelName"]), *aliases.get(key, [])}
        one["names"] = sorted(names, key=len, reverse=True)
    return found


def named(text, catalogue):
    """Ids of the models a text names; a longer name wins over the shorter one inside it."""
    hits, text = [], html.unescape(text or "")
    for name, key in sorted(((n, k) for k, m in catalogue.items() for n in m["names"]), key=lambda x: -len(x[0])):
        # "PixVerse V7", "PixVerse-V7" and "#pixverseV7" are one name; "V7.5" is another.
        pattern = r"(?<![\w.])" + r"[\s-]*".join(re.escape(p) for p in re.split(r"[\s-]+", name)) + r"(?![\w]|\.\d)"
        text, count = re.subn(pattern, " \x00 ", text, flags=re.I)
        if count and key not in hits:
            hits.append(key)
    return hits


def day_of(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone(CHINA).date().isoformat()


def record(model, brand, platform, title, url, day, **extra):
    return {"modelFamilyId": model["modelFamilyId"], "modelVersionId": model["modelVersionId"], "modelName": model["modelName"],
            "category": model["category"], "brand": brand, "platform": platform, "title": title, "url": url, "day": day, **extra}


def near_launch(model, day):
    start = datetime.fromisoformat(model["day"]).date()
    return -TEASER_DAYS <= (datetime.fromisoformat(day).date() - start).days <= FILM_DAYS


def maker_of(name, makers):
    """The brand whose family a model name belongs to: "Kling 5.0" is 可灵's."""
    return next((b for prefix, b in makers.items() if name.casefold().startswith(prefix)), None)


def families(library):
    """{name before the number: (highest known number, family)}: "Kling" -> 4.5."""
    known = {}
    for family in library:
        if family.get("category") not in CREATIVE:
            continue
        for version in family.get("versions", []):
            name = version.get("name", "")
            match = re.match(r"(.*?[^\W\d_])[\s-]*?(?:(?<=[\s-])v)?(\d+(?:\.\d+)?)(?!\d)", name, re.I)
            # A family that began without a number ("HappyWan") continues at 2.
            base, number = (match[1], float(match[2])) if match else (name, 1.0)
            if match is None and re.search(r"\d", name) or len(base) < 3 or base.casefold() in NOT_A_FAMILY or number > 100:
                continue
            old = known.get(base.casefold())
            if not old or number > old[1]:
                known[base.casefold()] = (base, number, family)
    return known


def unknown_versions(text, known):
    """[(id, name as written, family)] of versions a text names that are newer than the library's newest."""
    out = {}
    for base, number, family in known.values():
        name = r"[\s-]*".join(re.escape(p) for p in re.split(r"[\s-]+", base))
        # "45s", "30 秒", "4K" and "2026" are not versions; nor is a jump of more than two.
        for match in re.finditer(r"(?<![\w.])" + name + r"[\s-]*v?(\d{1,2}(?:\.\d)?)(?![\w%]|\.\d|\s*(?:s|sec\w*|min\w*|秒|分钟|x|k|fps|个|条|款|new|ways?|tips|videos?|days?|people|shots?)(?![a-z]))",
                                 html.unescape(text or ""), re.I):
            if number < float(match[1]) <= int(number) + 2:
                key = re.sub(r"[^a-z0-9]+", "-", f"{base} {match[1]}".casefold())
                out[key] = (" ".join(match[0].split()), family)
    return [(key, *value) for key, value in out.items()]


def sight(seen, library, makers, previous, today):
    """seen: (text, brand, link, day, on a site's own menu or arena)."""
    known, found = families(library), {}
    for text, brand, url, day, listed in seen:
        for key, name, family in unknown_versions(text, known):
            one = found.setdefault(key, {"name": name, "family": family, "sources": {}, "sure": False})
            if sum(map(str.isupper, name)) > sum(map(str.isupper, one["name"])):
                one["name"] = name  # "MAGI-2.5" reads better than "#magi2.5"
            one["sure"] = one["sure"] or listed or brand == maker_of(name, makers)
            if brand not in one["sources"] or day < one["sources"][brand]["day"]:
                one["sources"][brand] = {"brand": brand, "url": url, "day": day}
    # Once the library has the version, it is no longer unknown and its sighting ends.
    old = {x["modelVersionId"]: x for x in previous if unknown_versions(x["modelName"], known)}
    rows = []
    for key in set(found) | set(old):
        one = found.get(key)
        if not one or not (one["sure"] or len(one["sources"]) > 1):
            if key in old and (today - datetime.fromisoformat(old[key]["day"]).date()).days <= KEEP_DAYS:
                rows.append(old[key])
            continue
        sources = {**one["sources"], **{x["brand"]: x for x in old.get(key, {}).get("sources", [])}}
        sources = sorted(sources.values(), key=lambda x: (x["day"], x["brand"]))
        family = one["family"]
        rows.append({"modelFamilyId": family["id"], "modelVersionId": key, "modelName": one["name"],
                     "category": family["category"], "vendor": family.get("vendor", ""), "day": sources[0]["day"], "sources": sources})
    return sorted(rows, key=lambda x: (x["day"], x["modelName"]), reverse=True)


def recorded_by_hand(practice):
    """Films a person recorded, for platforms a program may not read (site/data/model-practice.json)."""
    kinds = {"视频": "video", "图片": "image", "音乐": "music", "音频": "audio", "语音": "audio", "3D": "3d"}
    return [{"modelFamilyId": x.get("modelFamilyId", ""), "modelVersionId": x.get("modelVersionId", ""), "modelName": x["model"],
             "category": kinds.get(x.get("category"), "video"), "brand": x["publisher"], "title": x["title"], "url": x["url"],
             "day": x["publishedOn"], "byHand": True}
            for x in practice.get("cases", []) if x.get("launchFilm") is True and x.get("publishedOn") and x.get("url")]


def listed_places(entries, boards):
    """Names on competitors' own menus and arenas, with the day we first saw each."""
    for item in entries.get("items", []):
        if item.get("kind") == "模型接入":
            yield item.get("title", ""), item["brand"], item["sourceUrl"], item["observedOn"], True
    names = {"higgsfield": "Higgsfield", "libtv": "LibTV", "oiioii": "OiiOii", "tapnow": "TapNow"}
    for key, group in boards.items():
        brand = names.get(key.split("_")[0])
        for board in group if brand and isinstance(group, list) else []:
            for row in board.get("rows", []):
                first = [h["date"] for h in board.get("history", []) if row[1] in h.get("ranks", {})]
                yield row[1].split("\n")[0], brand, board["url"], min(first + [board["date"]]), True


def videos(raw, channel):
    if b"<!doctype" in raw.lower() or b"<!entity" in raw.lower():
        raise ValueError("unexpected document declaration")
    out = []
    for entry in ET.fromstring(raw).iter(ATOM + "entry"):
        video = entry.findtext(YT + "videoId", "")
        title = " ".join(entry.findtext(ATOM + "title", "").split())
        about = entry.findtext(".//" + MEDIA + "description") or ""
        if entry.findtext(YT + "channelId") != channel or not re.fullmatch(r"[\w-]{11}", video, re.ASCII) or not title:
            continue
        if not NOT_A_FILM.search(title) and not REPOST.search(about):
            link = next((x.get("href", "") for x in entry.findall(ATOM + "link")), "")
            out.append({"title": title, "about": about, "url": "https://www.youtube.com/watch?v=" + video,
                        "day": day_of(entry.findtext(ATOM + "published", "")), "short": "/shorts/" in link})
    return out


def channel_films(rows, brand, catalogue, makers):
    out = {}
    for video in rows:
        hits = named(video["title"], catalogue)
        if not hits:  # A maker may leave its own model's name to the description; hashtags are on every video.
            hits = [k for k in named(re.sub(r"#\w+", " ", video["about"]), catalogue) if maker_of(catalogue[k]["modelName"], makers) == brand]
            hits = hits if len(hits) == 1 else []
        for key in hits:
            if near_launch(catalogue[key], video["day"]):
                # The same film cut as a Short and as a full video is one film.
                same = (key, video["title"].casefold())
                if same not in out or not video["short"]:
                    out[same] = record(catalogue[key], brand, "YouTube", video["title"], video["url"], video["day"])
    return list(out.values())


def official_posts(doc, handles):
    known = {h.casefold(): b for h, b in handles.items()}
    out = []
    for item in doc.get("items", []):
        link = (item.get("links") or {}).get("original") or ""
        match = re.fullmatch(r"https://x\.com/(\w+)/status/\d+", link)
        brand = match and known.get(match[1].casefold())
        text = " ".join(str(item.get(k) or "") for k in ("title", "originalTitle"))
        if brand and item.get("title") and item.get("publishedAt") and not NOT_A_FILM.search(text):
            out.append({"brand": brand, "title": item["title"], "text": text, "url": link, "day": day_of(item["publishedAt"])})
    return out


def announcements(posts, catalogue):
    """One announcement per account and model: its earliest post that names the model."""
    first = {}
    for post in sorted(posts, key=lambda p: (p["day"], p["url"])):
        for key in named(post["text"], catalogue):
            if near_launch(catalogue[key], post["day"]):
                first.setdefault((key, post["brand"]), record(catalogue[key], post["brand"], "X", post["title"], post["url"], post["day"], kind="官宣帖"))
    return list(first.values())


def page_film(page, url, brand, catalogue, day):
    """An official page counts when its title or heading names the model and its body carries a video."""
    title = re.search(r"(?is)<title[^>]*>(.*?)</title>", page)
    body = re.sub(r"(?is)<(header|nav|script|style|footer)\b.*?</\1>", "", page)
    heads = [title[1] if title else ""] + re.findall(r"(?is)<h1\b[^>]*>(.*?)</h1>", body)
    heads = [" ".join(html.unescape(re.sub(r"<[^>]+>", " ", h)).split()) for h in heads]
    count = len(re.findall(r"(?i)<video\b|youtube(?:-nocookie)?\.com/embed/|player\.(?:vimeo|bilibili)\.com", body))
    if not count:
        return []
    out = []
    for key in dict.fromkeys(k for h in heads for k in named(h, catalogue)):
        head = next(h for h in heads if key in named(h, catalogue))
        out.append(record(catalogue[key], brand, "官网", head[:120], url, day, kind="官网视频"))
    return out


def get(url, attempts=3):
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=15) as response:
                return response.read(5_000_000)
        except OSError as error:
            # YouTube's feed answers 404/500/503 at random; a refusal is final.
            if attempt == attempts - 1 or getattr(error, "code", 0) in (401, 403, 429):
                raise
            time.sleep(attempt + 0.5)


def collect(config, releases, library, seen, by_hand, previous, now, get=get, aihot=fetch_aihot):
    """(films, sightings, what could not be read)"""
    today = now.astimezone(CHINA).date()
    makers, failed = config["makers"], []

    def read_all(jobs):
        def run(job):
            try:
                return job[0], job[1](), None
            except Exception as error:  # noqa: BLE001 - one unreadable source must not lose the others
                return job[0], [], str(error)[:80] or type(error).__name__
        with ThreadPoolExecutor(6) as pool:
            results = list(pool.map(run, jobs))
        failed.extend(f"{name}: {error}" for name, _, error in results if error)
        return [(name, rows) for name, rows, _ in results]

    channels = read_all([(c, lambda c=c: videos(get(FEED + c), c)) for c in config["channels"]])
    channels = [(config["channels"][c], rows) for c, rows in channels]
    posts = [p for _, rows in read_all([("X " + q, lambda q=q: official_posts(aihot(AIHOT + quote(q)), config["xHandles"]))
                                       for q in config["searches"]]) for p in rows]
    seen = list(seen) + [(v["title"], b, v["url"], v["day"], False) for b, rows in channels for v in rows]
    seen += [(p["text"], p["brand"], p["url"], p["day"], False) for p in posts]
    sightings = sight(seen, library, makers, previous.get("sightings", []), today)

    catalogue = models(releases, config.get("aliases", {}))
    for one in sightings:
        catalogue.setdefault(one["modelVersionId"], {**{k: one[k] for k in ("modelFamilyId", "modelVersionId", "modelName", "vendor", "day", "category")},
                                                     "names": [one["modelName"]], "urls": []})
    fresh = [x for b, rows in channels for x in channel_films(rows, b, catalogue, makers)] + announcements(posts, catalogue)
    old = {(x["modelVersionId"], x["url"]): x for x in previous.get("items", []) if not x.get("byHand")}
    pages = {}
    for model in catalogue.values():
        for brand, url in model["urls"]:
            new = (today - datetime.fromisoformat(model["day"]).date()).days <= POST_DAYS
            if new and url.startswith("https://") and (model["modelVersionId"], url) not in old \
                    and urlsplit(url).hostname not in {"x.com", "twitter.com", "www.youtube.com"}:
                pages[url] = brand
    fresh += [x for _, rows in read_all([(u, lambda u=u, b=b: page_film(get(u, 1).decode("utf-8", "replace"), u, b, catalogue, today.isoformat()))
                                         for u, b in pages.items()]) for x in rows]
    for row in fresh:
        # A page has no publishing date: its day is the day we first saw it.
        key = (row["modelVersionId"], row["url"])
        old[key] = {**row, "day": old[key]["day"]} if key in old and row.get("kind") == "官网视频" else row
    # The hand-written record of an address replaces the collected one.
    urls = {x["url"] for x in by_hand}
    rows = [x for x in old.values() if x["url"] not in urls] + by_hand
    since = (today - timedelta(days=KEEP_DAYS)).isoformat()
    items = sorted((x for x in rows if x["day"] >= since), key=lambda x: (x["day"], x["url"], x["modelVersionId"]), reverse=True)
    return items, sightings, failed


def load(name):
    try:
        return json.loads((DATA / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def main():
    now = datetime.now(timezone.utc)
    previous = load(OUTPUT.name)
    items, sightings, failed = collect(
        json.loads(CONFIG.read_text(encoding="utf-8")), json.loads(RELEASES.read_text(encoding="utf-8")),
        json.loads((DATA / "models.json").read_text(encoding="utf-8")),
        listed_places(load("site-entries.json"), load("arena-boards.json")),
        recorded_by_hand(load("model-practice.json")), previous, now)
    print("launch films:", len(items), "for", len({x["modelVersionId"] for x in items}), "models; new versions sighted:",
          [x["modelName"] for x in sightings], "; unread:", failed)
    if (items, sightings) != (previous.get("items"), previous.get("sightings")):
        OUTPUT.write_text(json.dumps({"schema": "launch-films/v1", "updatedAt": now.isoformat(timespec="seconds"), "sightings": sightings,
                                      "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
