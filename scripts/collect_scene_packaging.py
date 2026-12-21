#!/usr/bin/env python3
"""How competitors package models into ready-made use cases (guides, courses).

A model release says "X is out". A packaged use case says "if you run Meta ads,
start here, click once, come back next week". This collector records the second
kind from official competitor pages only: title, summary, date, which scenes it
targets, which models it names, and whether it offers a one-click start, a
repeatable loop, or downloadable skills/templates.

Sources (official pages only):
- Higgsfield guides: crawled from guide pages, which link to each other; each
  page carries schema.org Article data with headline and datePublished.
- Higgsfield Academy courses: listed in the academy sitemap; course pages have no
  date, so a course is dated by when it was first seen. Courses already present
  on the first run form the baseline and are not reported as new.

Output: site/data/scene-packaging.json
"""
import html
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/data/scene-packaging.json"
UA = "Mozilla/5.0 (compatible; AI-Creator-Radar/1.0; +https://github.com/Ai-luren/AI-Creator-Radar)"
GUIDE_SEEDS = ["https://higgsfield.ai/zh/guides/meta-video-ads", "https://higgsfield.ai/zh/guides/muse-video-2"]
ACADEMY_SITEMAP = "https://higgsfield.ai/academy/sitemap.xml"
MAX_GUIDES = 40
MAX_COURSES = 60
KEEP_DAYS = 120

# Same scene words as site/radar-overview.js sceneOf(); keep the two in step.
SCENES = [
    ("广告营销", r"广告|营销|带货|投放|品牌|商品|电商|ads?\b|marketing|commercial|ugc"),
    ("短剧", r"短剧|短漫剧|drama"),
    ("动漫", r"动漫|动画|二次元|anime|animation|cartoon"),
    ("电影短片", r"电影|短片|影片|大片|film|cinematic|movie"),
    ("数字人口播", r"数字人|口播|对口型|avatar|talking|lip.?sync"),
    ("音乐 MV", r"音乐|\bmv\b|music"),
    ("游戏 3D", r"游戏|3d|game"),
    ("自媒体", r"频道|账号|博主|无脸|faceless|youtube|tiktok|涨粉"),
]
MODEL_RE = re.compile(
    r"\b(muse (?:video|image)|seedance|seedream|happy ?wan|kling|veo|sora|nano ?banana|gpt image|wan|magi|flux|hailuo|vidu|pixverse|midjourney)"
    r"[\s-]*v?(\d+(?:\.\d+)?(?![\dk]))?", re.I)
ONE_CLICK = r"复刻|重新创作|一键|复制提示词|在 ?claude ?中|recreate|copy prompt|one[- ]click"
LOOP = r"每周|下周|再来一轮|下一轮|weekly|every week|next week"
FILES = r"\.md\b|\.csv\b|下载技能|技能和追踪表|skill file|download"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf8", "replace")


def ld_items(page):
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', page, re.S):
        try:
            data = json.loads(m.group(1))
        except ValueError:
            continue
        for x in data if isinstance(data, list) else data.get("@graph", [data]):
            if isinstance(x, dict):
                yield x


def body_text(page):
    # Main content only: header/footer navigation would match every page.
    m = re.search(r"<main\b.*?</main>", page, re.S)
    text = re.sub(r"<script\b.*?</script>|<style\b.*?</style>|<nav\b.*?</nav>", " ", m.group(0) if m else page, flags=re.S)
    return html.unescape(re.sub(r"<[^>]+>", " ", text))


def models_in(text):
    out = []
    for name, ver in MODEL_RE.findall(text):
        label = " ".join(w[:1].upper() + w[1:] for w in name.lower().split()).replace("Gpt", "GPT")
        label = label + (" " + re.sub(r"\.0$", "", ver) if ver else "")
        if label not in out and not any(o.startswith(label + " ") for o in out):
            out = [o for o in out if not label.startswith(o + " ")] + [label]
    return out[:6]


def describe(kind, url, title, summary, text, day, observed):
    head = (title + " " + summary).lower()
    scenes = [name for name, rx in SCENES if re.search(rx, head, re.I)]
    return {
        "id": "higgsfield:" + url.rstrip("/").rsplit("/", 1)[-1],
        "brand": "Higgsfield", "kind": kind, "title": title.strip(), "summary": summary.strip()[:160],
        "url": url, "day": day, "observed": observed, "scenes": scenes,
        "models": models_in(title + " " + summary + " " + text[:4000]),
        "oneClick": bool(re.search(ONE_CLICK, text, re.I)),
        "loop": bool(re.search(LOOP, text, re.I)),
        "files": bool(re.search(FILES, text, re.I)),
    }


def collect_guides():
    queue, seen, items = list(GUIDE_SEEDS), set(), []
    while queue and len(seen) < MAX_GUIDES:
        url = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        try:
            page = fetch(url)
        except Exception as error:  # noqa: BLE001 - one bad page must not stop the rest
            print("guide skipped", url, str(error)[:80])
            continue
        for slug in sorted(set(re.findall(r'href="(?:/zh)?/guides/([a-z0-9-]+)"', page))):
            nxt = "https://higgsfield.ai/zh/guides/" + slug
            if nxt not in seen:
                queue.append(nxt)
        art = next((x for x in ld_items(page) if x.get("@type") in ("Article", "BlogPosting", "HowTo")), None)
        if not art or not art.get("headline") or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(art.get("datePublished", ""))[:10]):
            continue
        items.append(describe("指南", url, art["headline"], art.get("description", ""), body_text(page),
                              art["datePublished"][:10], False))
    return items


def collect_courses(previous, today, baseline):
    try:
        locs = re.findall(r"<loc>(https://higgsfield\.ai/academy/courses/[a-z0-9-]+)</loc>", fetch(ACADEMY_SITEMAP))
    except Exception as error:  # noqa: BLE001
        print("academy sitemap skipped", str(error)[:80])
        return [x for x in previous.values() if x["kind"] == "课程"]
    items = []
    for loc in list(dict.fromkeys(locs))[:MAX_COURSES]:
        slug = loc.rsplit("/", 1)[-1]
        old = previous.get("higgsfield:" + slug)
        if old:
            items.append(old)
            continue
        url = "https://higgsfield.ai/zh/academy/courses/" + slug
        try:
            page = fetch(url)
        except Exception as error:  # noqa: BLE001
            print("course skipped", slug, str(error)[:80])
            continue
        course = next((x for x in ld_items(page) if x.get("@type") == "Course" and x.get("name")), None)
        if not course:
            continue
        item = describe("课程", url, course["name"], course.get("description", ""), body_text(page), today, True)
        item["baseline"] = baseline
        items.append(item)
    return items


def main():
    now = datetime.now(timezone(timedelta(hours=8)))
    today = now.date().isoformat()
    try:
        doc = json.loads(OUTPUT.read_text(encoding="utf8"))
    except (OSError, ValueError):
        doc = {}
    previous = {x["id"]: x for x in doc.get("items", [])}
    guides = collect_guides()
    if not guides:
        guides = [x for x in previous.values() if x["kind"] == "指南"]
        print("no guides read; previous guides kept")
    courses = collect_courses(previous, today, baseline=not previous)
    cutoff = (now.date() - timedelta(days=KEEP_DAYS)).isoformat()
    items = [x for x in guides + courses if x["day"] >= cutoff or x.get("baseline")]
    items.sort(key=lambda x: (x["day"], x["id"]), reverse=True)
    OUTPUT.write_text(json.dumps({"schema": "scene-packaging/v1", "updatedAt": now.isoformat(timespec="seconds"),
                                  "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    print("scene packaging:", len(guides), "guides,", len(courses), "courses")


if __name__ == "__main__":
    main()
