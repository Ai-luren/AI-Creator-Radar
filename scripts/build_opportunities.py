"""Renoise gap table and the daily opportunity cards.

The gap table answers "competitors have it, do we?" from public official records.
The cards pick at most three things worth a look today, each one: what happened,
where Renoise stands, one optional suggestion. No network, no language model.
Writes site/data/renoise-gap.json, model-packaging.json and opportunities.json (Actions only).
"""
from __future__ import annotations

import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect_scene_packaging import SCENES  # noqa: E402
from feature_studios import load as load_studios  # noqa: E402
from renoise_catalog import find_model, identity, mentions  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site/data/opportunities.json"
GAP_OUT = ROOT / "site/data/renoise-gap.json"
PACK_OUT = ROOT / "site/data/model-packaging.json"
TREND_DAYS = 30
TREND_MIN_BRANDS = 2


def norm(value) -> str:
    return "".join(ch for ch in str(value or "").casefold() if ch.isalnum())


def day_of(value):
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def is_renoise(value) -> bool:
    return "renoise" in str(value or "").casefold()


GAP_CATEGORIES = ("video", "image", "music", "tts", "audio", "3d")
# Live conversation and transcription models are not something a video/image studio "lacks".
GAP_SKIP_FAMILIES = {"gpt-live", "gemini-live", "gemini-transcribe", "qwen-audio-realtime", "fish-audio-realtime"}
GAP_BRANDS = {"Higgsfield", "LibTV", "TapNow", "OiiOii", "Flova", "ChatCut", "Descript", "invideo", "Runway", "即梦", "Pika", "OpenArt", "PixVerse", "Vidu", "可灵"}


# Reviewed observations may cite the press; only a page on the brand's own site counts as an official record.
BRAND_HOSTS = {"Higgsfield": "higgsfield.ai", "LibTV": "libtv.com|liblib.tv", "TapNow": "tapnow.ai|tapnow.media", "OiiOii": "oiioii.ai|oiioii.tv",
               "Flova": "flova.ai", "ChatCut": "chatcut.io", "Descript": "descript.com", "invideo": "invideo.io", "Runway": "runwayml.com", "即梦": "jimeng.jianying.com", "可灵": "kling.ai|klingai.com", "Renoise": "renoise.ai|renoise.tv"}


def on_brand_site(brand, url) -> bool:
    host = urlsplit(str(url or "")).hostname or ""
    return any(host == h or host.endswith("." + h) for h in BRAND_HOSTS.get(re.sub(r"（.*）$", "", str(brand or "")), "").split("|") if h)


def official_records(app_updates: dict, releases: dict, brand_of: dict, entries: list = ()) -> list:
    """Every official competitor / Renoise record as brand, title, url, day, observed (day = first seen, not launch)."""
    out = []

    def add(brand, title, url, dated, seen, integration=False, packaged=False):
        day = day_of(dated) or day_of(seen)
        brand = re.sub(r"（.*）$", "", str(brand or ""))
        if brand and title and day and str(url or "").startswith("https://"):
            out.append({"brand": brand, "title": str(title)[:120], "url": url, "day": day.isoformat(), "observed": not day_of(dated),
                        **({"integration": True} if integration else {}), **({"packaged": True} if packaged else {})})

    for e in app_updates.get("events", []):
        if str(e.get("claimType", "")).startswith("first-party"):
            add(brand_of.get(e.get("sourceId")), e.get("featureName"), e.get("sourceUrl") or e.get("featureUrl"),
                e.get("publisherCalendarDay") or e.get("releaseDate") or china_day(e.get("videoPublishedAt")), china_day(e.get("observedAt")))
    for e in app_updates.get("reviewedObservations", []):
        if not on_brand_site(e.get("brand") or brand_of.get(e.get("sourceId")), e.get("sourceUrl")):
            continue
        add(e.get("brand") or brand_of.get(e.get("sourceId")), e.get("title") or e.get("featureName"), e.get("sourceUrl"),
            e.get("releaseDate") or e.get("historicalEvidenceDate") or china_day(e.get("publisherPublishedAt")), e.get("observedOn"),
            packaged=bool(e.get("packaging")))
    # New menu entries on a brand's own site; a studio often shows up there before any announcement.
    for e in entries:
        if e.get("kind") != "模型接入":
            add(e.get("brand"), e.get("title"), e.get("sourceUrl"), None, e.get("observedOn"))
    for e in releases.get("platformIntegrations", []):
        add(e.get("brand"), e.get("modelName"), e.get("sourceUrl"), None, e.get("date"), True)
    return out


def china_day(value):
    try:
        stamp = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return (stamp.astimezone(timezone(timedelta(hours=8))) if stamp.tzinfo else stamp).date().isoformat()


def earliest_by_brand(hits: list) -> list:
    best = {}
    for hit in sorted(hits, key=lambda h: (h["day"], h["observed"])):
        best.setdefault(hit["brand"], {k: v for k, v in hit.items() if k not in ("integration", "packaged")})
    return sorted(best.values(), key=lambda h: h["day"])


def renoise_status(catalog: dict, records: list, name: str) -> dict:
    """version / family / none, with the public page that proves it. Catalog first, then official plugin notes."""
    level, entry = find_model(catalog, name)
    own = [r for r in records if is_renoise(r["brand"]) and mentions(name, r["title"])
           and not re.search(r"\b(?:drop|demote|remove|retire)", r["title"], re.I)]
    if level != "version" and own:
        level, entry = "version", {"name": own[0]["title"], "url": own[0]["url"]}
    # A plugin note mentioning a model is proof we have it, not the day we got it; only an integration record or a
    # page that appeared after the first catalog read dates it.
    day = min([r["day"] for r in own if r.get("integration")] + ([entry["firstSeen"]] if level == "version" and entry.get("firstSeen") else []), default=None)
    out = {"level": level}
    if entry:
        # Plugin ids read as names: flux-3-video -> Flux 3 Video.
        title = entry["name"]
        if re.fullmatch(r"[a-z0-9.-]+", title):
            title = " ".join(w[:1].upper() + w[1:] for w in title.split("-") if w != "byteplus")
        out.update(title=title, url=entry["url"])
    if level == "version" and day:
        out["day"] = day
    return out


def model_gaps(releases: dict, catalog: dict, records: list, today: date) -> list:
    """New creative models of the last 30 days: which competitors offer each one, and whether Renoise does."""
    rows = {}
    for item in releases.get("items", []) + releases.get("verifiedStages", []):
        day = day_of(item.get("publishedAt") or item.get("stageDate"))
        if not day or item.get("category") not in GAP_CATEGORIES or item.get("modelFamilyId") in GAP_SKIP_FAMILIES:
            continue
        old = rows.get(item["modelName"])
        if not old or day.isoformat() < old["day"]:
            rows[item["modelName"]] = {"name": item["modelName"], "category": item["category"], "vendor": item.get("vendor"),
                                       "day": day.isoformat(), "url": item.get("url")}
    out = []
    for row in rows.values():
        maker = norm(row["vendor"]) + norm(row["name"])
        hits = [r for r in records if r["brand"] in GAP_BRANDS and norm(r["brand"]) not in maker
                # 即梦 is ByteDance's own product, not a third party adopting its models.
                and not (r["brand"] == "即梦" and re.match(r"seed", row["name"], re.I))
                and row["day"] <= r["day"] <= today.isoformat() and mentions(row["name"], r["title"])]
        row["competitors"] = earliest_by_brand(hits)
        row["renoise"] = renoise_status(catalog, records, row["name"])
        first = row["competitors"][0]["day"] if row["competitors"] else None
        ours = row["renoise"].get("day")
        if first and row["renoise"]["level"] != "version":
            row["behindDays"] = (today - date.fromisoformat(first)).days
        elif first and ours:
            row["lagDays"] = (date.fromisoformat(ours) - date.fromisoformat(first)).days
        out.append(row)
    rank = {"none": 0, "family": 0, "version": 1}
    return sorted(out, key=lambda r: (rank[r["renoise"]["level"]], -len(r["competitors"]), [-ord(c) for c in r["day"]], r["name"]))


def trend_records(records: list, trend: dict, today: date) -> list:
    start = (today - timedelta(days=TREND_DAYS - 1)).isoformat()
    pattern = re.compile(trend["pattern"], re.I)
    return [r for r in records if start <= r["day"] <= today.isoformat() and pattern.search(r["title"])]


def feature_gaps(records: list, catalog: dict, studios_doc: dict, today: date) -> list:
    """Same kind of feature at two or more competitors in 30 days, next to the Renoise page that covers it."""
    out = []
    for trend in studios_doc.get("trends", []):
        found = [r for r in trend_records(records, trend, today) if r["brand"] in GAP_BRANDS]
        # Once a person has checked what the studio does, that says more than the first tutorial or menu entry.
        checked = {r["brand"] for r in found if r.get("packaged")}
        hits = earliest_by_brand([r for r in found if r.get("packaged") or r["brand"] not in checked])
        if len(hits) < TREND_MIN_BRANDS:
            continue
        out.append({"id": trend["id"], "name": trend["name"], "competitors": hits, "renoise": feature_status(catalog, trend)})
    return sorted(out, key=lambda r: (r["renoise"]["level"] != "none", -len(r["competitors"])))


def feature_status(catalog: dict, trend: dict) -> dict:
    """'page' = Renoise has a public feature page for this; whether it matches the competitors' depth is the reader's call."""
    pattern = trend.get("renoisePattern")
    entry = next((f for f in catalog.get("features", []) if pattern and re.search(pattern, f["name"], re.I)), None)
    return {"level": "page", "title": entry["name"], "url": entry["url"]} if entry else {"level": "none"}


MAX_PICKS = 3
# Same scene names as scripts/collect_scene_packaging.py, matched to Renoise's public feature pages.
SCENE_PAGES = {"广告营销": r"^marketing studio|product video", "短剧": r"short drama", "动漫": r"anime|cartoon", "电影短片": r"movie maker|cinematic studio",
               "数字人口播": r"avatar", "音乐 MV": r"music video", "自媒体": r"reels|youtube", "图片编辑": r"photo editor|image editor",
               "代码 / CGI 制作": r"motion studio|code-built"}
STALE_DAYS = 3  # after three days on top with nothing new, a card steps back for the next one
NEW_MODEL_DAYS = 7
PACKAGE_DAYS = 14
INTERNAL_TEXT = re.compile(r"官方发布原文|独立官方来源|statement")


def strength_of(strengths: dict, name: str) -> dict:
    return next((x for x in (strengths.get("items") or {}).values() if x.get("modelName") == name and x.get("tags")), {})


def scene_pages(catalog: dict, scenes: list) -> tuple:
    """(Renoise pages covering these scenes, scenes with no page)."""
    pages, missing = [], []
    for scene in scenes:
        rx = SCENE_PAGES.get(scene)
        hits = [f for f in catalog.get("features", []) if rx and re.search(rx, f["name"], re.I)]
        page = next((f for f in hits if re.search(r"studio", f["name"], re.I)), hits[0] if hits else None)
        if not page:
            missing.append(scene)
        elif page not in pages:
            pages.append(page)
    return pages, missing


def one_line(text) -> str:
    """First Chinese sentence of a release summary, never the internal verification note."""
    first = re.split(r"[。；;]", str(text or ""))[0].strip()
    return first if re.search(r"[\u3400-\u9fff]{4}", first) and not INTERNAL_TEXT.search(str(text)) and not re.search(r"公布|发布|大会", first) else ""


def brands_text(hits: list) -> str:
    return "、".join(h["brand"] for h in hits)


def when(hit: dict) -> str:
    return hit["day"][5:] + (" 发现" if hit.get("observed") else "")


def reviewed_packaging(app_updates: dict) -> list:
    """Ready-made tools a competitor built on one model, seen by a person on the brand's own site."""
    return [{"brand": e["brand"], "title": e["title"], "url": e["sourceUrl"], "day": e["observedOn"], "observed": True, "summary": "".join(re.findall(r"文案(「[^」]+」)", e.get("note") or "")[:1]), **e["packaging"]}
            for e in app_updates.get("reviewedObservations", []) if e.get("packaging") and on_brand_site(e.get("brand"), e.get("sourceUrl"))]


def recency(day: str, today: date) -> int:
    age = (today - date.fromisoformat(day)).days
    return 3 if age <= 2 else 2 if age <= 7 else 1 if age <= 14 else 0


OVERALL_BOARDS = {"image": [("higgsfield_image", "Higgsfield 图片榜")],
                  "video": [("higgsfield", "Higgsfield 视频榜"), ("libtv", "LibTV 视频榜"), ("oiioii", "OiiOii 视频榜"),
                            ("tapnow", "TapNow 视频榜")]}


def arena_places(arena: dict, name: str, category: str) -> str:
    """Top-3 places on the platforms' own overall boards, e.g. Higgsfield 图片榜第 1; unranked rows do not count."""
    out = []
    for key, label in OVERALL_BOARDS.get(category, []):
        board = next((x for x in arena.get(key) or [] if x.get("name") in ("总榜", "总排行榜")), {})
        place = next((r[0] for r in board.get("rows", []) if norm(str(r[1]).split("\n")[0]) == norm(name)), "")
        if place in ("1", "2", "3"):
            out.append(label + "第 " + place)
    return "、".join(out)


def model_cards(gaps: list, catalog: dict, packaging: dict, strengths: dict, summaries: dict, today: date, arena: dict = {}) -> list:
    out = []
    for row in gaps:
        name, ours, hits = row["name"], row["renoise"], row["competitors"]
        strength = strength_of(strengths, name)
        good = strength.get("bestFor") or one_line(summaries.get(name))
        base = {"id": "model:" + norm(name), "title": name, "category": row["category"], "why": good, "evidence": hits, "sourceUrl": row.get("url")}
        if ours["level"] == "version":
            # We have the model; the opening is what a competitor built on top of it.
            packs = [x for x in packaging.get("items", []) if not x.get("baseline") and x.get("scenes") and not is_renoise(x.get("brand"))
                     and day_of(x.get("day")) and 0 <= (today - day_of(x["day"])).days <= PACKAGE_DAYS
                     and any(mentions(name, m) for m in x.get("models", []))]
            if not packs:
                continue
            scenes = list(dict.fromkeys(s for x in packs for s in x["scenes"]))
            brands = list(dict.fromkeys(x["brand"] for x in packs))
            last = max(x["day"] for x in packs)
            pages, missing = scene_pages(catalog, scenes)
            text = "模型已有" + ("；相关页面：" + "、".join(p["name"] for p in pages) if pages else "") + (
                "；没看到" + "、".join(missing) + "页面" if missing else "")
            out.append({**base, "id": "package:" + norm(name), "kind": "package", "title": "把 " + name + " 做成场景方案",
                        "fact": "、".join(brands) + " 已用它做了" + "、".join(scenes) + "方案",
                        "ours": {"level": "version", "text": text, "url": pages[0]["url"] if pages else ours.get("url")},
                        "suggestion": "可考虑：" + ("在 " + pages[0]["name"] + " 里" if pages else "") + "加一个用 " + name + " 做" + scenes[0] + "的一键方案"
                        if not pages or pages == scene_pages(catalog, scenes[:1])[0] else "可考虑：加一个用 " + name + " 做" + "或".join(scenes[:2]) + "的一键方案",
                        "evidence": [{"brand": x["brand"], "title": x["title"], "url": x["url"], "day": x["day"], "observed": bool(x.get("observed"))} for x in packs],
                        "day": last, "score": 3 + len(brands) + min(len(scenes), 2) + recency(last, today)})
            continue
        family = ours["level"] == "family"
        places = arena_places(arena, name, row["category"])
        places = "；" + places if places else ""
        ours_card = {"level": ours["level"], "url": ours.get("url"),
                     "text": "有同系列（" + ours["title"] + "），没看到这一版" if family else "官网和公开插件里没看到"}
        if hits:
            last = max(h["day"] for h in hits)
            out.append({**base, "kind": "gap", "ours": ours_card, "day": last,
                        "fact": brands_text(hits) + " 已上线，最早 " + when(hits[0]) + places,
                        "suggestion": ("可考虑：同系列升级到 " if family else "可考虑：接入 ") + name,
                        "score": 4 + min(len(hits), 4) + recency(last, today) + (0 if family else 1)})
        elif (today - date.fromisoformat(row["day"])).days < NEW_MODEL_DAYS:
            out.append({**base, "kind": "early", "ours": ours_card, "day": row["day"],
                        "fact": row["day"][5:] + " 发布，跟踪的竞品里还没看到" + places,
                        "suggestion": "可考虑：先试效果，合适就抢先上 " + name,
                        "score": 2 + recency(row["day"], today) + (1 if row["category"] in ("video", "image") else 0)})
    return out


PACK_TABLE_DAYS = 30
# A comparison, price or review article is not a way to use the model.
ARTICLE_RE = re.compile(r"\bvs\b|review|pricing|price|cost|cheap|alternative|unlimited|best-|explained|overview|benchmark", re.I)


HOWTO_RE = re.compile(r"how-to|prompt|tutorial", re.I)


def scene_of_text(text: str) -> list:
    return [name for name, rx in SCENES if re.search(rx, text, re.I)]


def renoise_packaging(catalog: dict, name: str, scenes: list) -> dict:
    """Do our own pages present this model as something to make? packaged / article / scene / none, with the pages."""
    pages = [p for p in catalog.get("pages", []) if p.get("text")]
    names = {f["url"]: f["name"] for f in catalog.get("features", [])}
    link = lambda p: {"kind": p["kind"], "title": names.get(p["url"]) or p["text"].split(" | ")[0].split(" • ")[0], "url": p["url"]}
    named = sorted((p for p in pages if name and mentions(name, p["text"])), key=lambda p: not mentions(name, p["text"].split(" | ")[0]))
    slug = lambda p: p["url"].rsplit("/", 1)[-1]
    # A blog post counts only when it teaches making something; news about the model does not.
    use = [p for p in named if not ARTICLE_RE.search(slug(p)) and (p["kind"] != "博客" or HOWTO_RE.search(slug(p)))]
    if use:
        return {"packaging": "packaged", "pages": [link(p) for p in use[:3]]}
    ours, _ = scene_pages(catalog, scenes)
    covers = [{"kind": "场景页", "title": p["name"], "url": p["url"]} for p in ours[:3]]
    if named:
        return {"packaging": "article", "pages": [link(p) for p in named[:2]] + covers[:2]}
    return {"packaging": "scene" if covers else "none", "pages": covers}


def packaging_table(gaps: list, catalog: dict, packaging: dict, today: date) -> dict:
    """One row per recent model competitors turned into a use case, then the use cases sold without naming a model."""
    recent = [x for x in packaging.get("items", []) if not x.get("baseline") and x.get("scenes") and not is_renoise(x.get("brand"))
              and day_of(x.get("day")) and 0 <= (today - day_of(x["day"])).days < PACK_TABLE_DAYS]
    offer = lambda x: {"brand": x["brand"], "title": x["title"], "url": x["url"], "day": x["day"], "observed": bool(x.get("observed")), "scenes": x["scenes"],
                       "hook": x.get("summary") or "", "start": x.get("command") or "", "files": bool(x.get("files")), "steps": x.get("steps") or []}
    # Two parts of one breakdown share a title; one line is enough.
    newest = lambda packs: list({(x["brand"], x["title"]): offer(x) for x in sorted(packs, key=lambda x: (x["day"], bool(x.get("steps"))))}.values())[::-1]
    union = lambda packs: list(dict.fromkeys(s for x in packs for s in x["scenes"]))
    models, used = [], set()
    for row in gaps:
        # Only what the page itself is about: a model merely compared or listed in the body does not count.
        packs = [x for x in recent if any(mentions(row["name"], m) for m in x.get("models", []))
                 and (x.get("kind") not in ("指南", "博客") or mentions(row["name"], x["title"] + " | " + str(x.get("summary")) + " | " + " | ".join(x.get("tools") or [])))]
        if not packs:
            continue
        used |= {x["url"] for x in packs}
        level = row["renoise"]["level"]
        ours = renoise_packaging(catalog, row["name"], union(packs))
        models.append({"name": row["name"], "category": row["category"], "day": row["day"], "offers": newest(packs), "scenes": union(packs),
                       "renoise": {"model": level, "modelUrl": row["renoise"].get("url"), **ours}})
    # Have the model but do not present it: first, because no integration work stands in the way.
    order = lambda r: (0 if r["renoise"]["model"] == "version" and r["renoise"]["packaging"] != "packaged" else 1 if r["renoise"]["model"] != "version" else 2,
                       -len({o["brand"] for o in r["offers"]}), -len(r["offers"]), r["name"])
    scenes = []
    rest = [x for x in recent if x["url"] not in used]
    for name in dict.fromkeys(s for s, _ in SCENES if any(x["scenes"][-1] == s for x in rest)):
        packs = [x for x in rest if x["scenes"][-1] == name]
        ours, _ = scene_pages(catalog, [name])
        guides = [p for p in catalog.get("pages", []) if p.get("kind") in ("指南", "博客") and p.get("text") and not ARTICLE_RE.search(p["url"].rsplit("/", 1)[-1])
                  and name in scene_of_text(p["text"].split(" | ")[0])]
        pages = [{"kind": "场景页", "title": p["name"], "url": p["url"]} for p in ours] + [{"kind": p["kind"], "title": p["text"].split(" | ")[0], "url": p["url"]} for p in guides]
        scenes.append({"name": name, "offers": newest(packs), "renoise": {"packaging": "scene" if pages else "none", "pages": pages[:3]}})
    pages = catalog.get("pages", [])
    return {"schema": "model-packaging/v1", "windowEnd": today.isoformat(), "models": sorted(models, key=order), "scenes": scenes,
            "pagesRead": sum(1 for p in pages if p.get("text")), "pagesListed": len(pages)}


def feature_cards(features: list, studios_doc: dict, today: date) -> list:
    ideas = {t["id"]: t.get("suggestion", "") for t in studios_doc.get("trends", [])}
    out = []
    for row in features:
        hits, missing = row["competitors"], row["renoise"]["level"] == "none"
        last = max(h["day"] for h in hits)
        out.append({"id": "feature:" + row["id"], "kind": "feature", "title": row["name"], "category": "feature", "why": "",
                    "fact": brands_text(hits) + " 都在做，最近一家 " + when(max(hits, key=lambda h: h["day"])),
                    "ours": {"level": row["renoise"]["level"], "url": row["renoise"].get("url"),
                             "text": "官网和公开插件里没看到" if missing else "有相关页面：" + row["renoise"]["title"]},
                    "suggestion": ideas.get(row["id"], ""), "evidence": hits, "day": last,
                    "score": (4 if missing else 1) + min(len(hits), 4) + recency(last, today)})
    return out


def signature(card: dict) -> str:
    return card["ours"]["level"] + "|" + ",".join(sorted({h["brand"] for h in card["evidence"]}))


def line_of(card: dict) -> str:
    """FLUX 3.1 Image and FLUX 3.1 Video are one topic for a three-card list."""
    return card["id"] if card["kind"] == "feature" else identity(re.sub(r"^把 | 做成场景方案$", "", card["title"]))[0]


def choose(cards: list, previous: dict, today: date) -> tuple:
    """Top cards for today, plus how long each has been on top with unchanged evidence."""
    history = previous.get("history") or {}

    def shown_since(card):
        old = history.get(card["id"]) or {}
        return old.get("since") if old.get("sig") == signature(card) else None

    def stale(card):
        since = day_of(shown_since(card))
        return bool(since) and (today - since).days >= STALE_DAYS

    ranked = sorted(cards, key=lambda c: (stale(c), -c["score"], [-ord(ch) for ch in c["day"]], c["id"]))
    picks, kinds, lines = [], set(), set()
    for one_each in (True, False):  # first one of each kind, then fill the remaining places
        for card in ranked:
            line = (card["kind"], line_of(card))
            if len(picks) == MAX_PICKS or card["id"] in picks or not card["suggestion"] or line in lines or (one_each and card["kind"] in kinds):
                continue
            picks.append(card["id"])
            kinds.add(card["kind"])
            lines.add(line)
    keep = {}
    for card in cards:
        since = shown_since(card)
        if since or card["id"] in picks:
            keep[card["id"]] = {"since": since or today.isoformat(), "sig": signature(card)}
    return picks, keep, ranked


def read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path: Path, doc) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def build(releases, app_updates, catalog, studios_doc, brand_of, packaging, strengths, previous, today, arena={}, entries=()) -> tuple:
    records = official_records(app_updates, releases, brand_of, entries)
    models, features = model_gaps(releases, catalog, records, today), feature_gaps(records, catalog, studios_doc, today)
    gap = {"schema": "renoise-gap/v1", "windowEnd": today.isoformat(), "catalogCheckedAt": catalog.get("checkedAt"),
           "catalogErrors": len(catalog.get("errors", [])), "models": models, "features": features}
    summaries = {x["modelName"]: x.get("summary") for x in releases.get("verifiedStages", []) + releases.get("items", []) if x.get("modelName")}
    packaging = {"items": packaging.get("items", []) + reviewed_packaging(app_updates)}
    cards = model_cards(models, catalog, packaging, strengths, summaries, today, arena) + feature_cards(features, studios_doc, today)
    picks, history, ranked = choose(cards, previous, today)
    return gap, {"schema": "opportunities/v2", "windowEnd": today.isoformat(), "picks": picks, "history": history, "cards": ranked}


def main() -> int:
    data = ROOT / "site/data"
    catalog = read_json(data / "renoise-catalog.json", {})
    if not catalog.get("models"):  # without the catalog every row would read as a gap
        print("Opportunity cards skipped: no Renoise catalog")
        return 0
    releases = read_json(data / "model-releases-30d.json", {})
    today = day_of(releases.get("windowEnd")) or datetime.now(timezone(timedelta(hours=8))).date()
    sources = read_json(ROOT / "config/app-update-sources.json", {}).get("sources", [])
    brand_of = {s["id"]: s.get("brand") or s.get("vendor") for s in sources if s.get("id")}
    previous = read_json(OUT, {})
    gap, doc = build(releases, read_json(data / "app-updates.json", {}), catalog, load_studios(), brand_of,
                     read_json(data / "scene-packaging.json", {}), read_json(data / "model-strengths.json", {}), previous, today, read_json(data / "arena-boards.json", {}),
                     read_json(data / "site-entries.json", {}).get("items", []))
    write_json(GAP_OUT, gap)
    # Without our own pages every row would claim we do not present the model; keep the last table instead.
    if any(p.get("text") for p in catalog.get("pages", [])):
        guides = read_json(data / "scene-packaging.json", {}).get("items", [])
        write_json(PACK_OUT, packaging_table(gap["models"], catalog, {"items": guides + reviewed_packaging(read_json(data / "app-updates.json", {}))}, today))
    if doc != {k: v for k, v in previous.items() if k != "updatedAt"}:
        write_json(OUT, {**doc, "updatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")})
    print("Opportunities:", len(doc["cards"]), "cards; today:", ", ".join(doc["picks"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
