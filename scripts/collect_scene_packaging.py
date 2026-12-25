#!/usr/bin/env python3
"""How competitors package models into ready-made use cases (guides, courses).

A model release says "X is out". A packaged use case says "if you run Meta ads,
start here, click once, come back next week". This collector records the second
kind from official competitor pages only: title, summary, date, which scenes it
targets, which models it names, and whether it offers a one-click start, a
repeatable loop, or downloadable skills/templates.

Sources (official pages only):
- Higgsfield guides: found from the home page (new guides are linked there
  first), from guides already known, and from links between guides. Most carry
  schema.org Article data; the rest show a dated <time> and a meta description.
- Higgsfield's own studio blog: listed in the community blog sitemap. Titles are
  English, so a plain Chinese title is built from the model and scene named.
- Higgsfield Academy courses: listed in the academy sitemap; course pages have no
  date, so a course is dated by when it was first seen. Courses already present
  on the first run form the baseline and are not reported as new.

Output: site/data/scene-packaging.json
"""
import html
import http.client
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/data/scene-packaging.json"
UA = "Mozilla/5.0 (compatible; AI-Creator-Radar/1.0; +https://github.com/Ai-luren/AI-Creator-Radar)"
GUIDE_ROOT = "https://higgsfield.ai/zh/guides/"
HOME = "https://higgsfield.ai/zh"
GUIDE_SEEDS = [HOME] + [GUIDE_ROOT + x for x in ("meta-video-ads", "muse-video-film", "itokiri-anime")]
BLOG_SITEMAP = "https://higgsfield.ai/sitemap-community-blog.xml"
BLOG_RE = r"<loc>(https://higgsfield\.ai/@higgsfield\.studio/blogs/[a-z0-9-]+)</loc>"
MAX_POSTS = 30
TOPICS = [(r"credits", "怎么省积分"), (r"consistent", "怎么保持角色一致"), (r"breakdown", "完整场景拆解")]
ACADEMY_SITEMAP = "https://higgsfield.ai/academy/sitemap.xml"
MAX_GUIDES = 40
MAX_COURSES = 60
KEEP_DAYS = 120
REREAD_HOURS = 20  # known pages rarely change; new ones are still looked for on every run

# Same scene words as site/radar-overview.js sceneOf(); keep the two in step.
SCENES = [
    ("广告营销", r"广告|营销|带货|投放|品牌|商品|电商|ads?\b|marketing|commercial|ugc"),
    ("短剧", r"短剧|短漫剧|drama"),
    ("动漫", r"动漫|动画|漫画|二次元|anime|animation|cartoon|comic"),
    ("电影短片", r"电影|短片|影片|大片|film|cinematic|movie"),
    ("数字人口播", r"数字人|口播|对口型|avatar|talking|lip.?sync"),
    ("音乐 MV", r"音乐|\bmv\b|music"),
    ("游戏 3D", r"游戏|3d|game"),
    ("自媒体", r"频道|账号|博主|无脸|faceless|youtube|tiktok|涨粉"),
    ("代码 / CGI 制作", r"代码成片|代码动画|\bcgi\b|houdini|unreal|blender"),
]
MODEL_RE = re.compile(
    r"\b(muse (?:video|image)|seedance|seedream|happy ?wan|kling|veo|sora|nano ?banana|gpt image|wan|magi|flux|hailuo|vidu|pixverse|midjourney)"
    r"[\s-]*v?(\d+(?:\.\d+)?(?![\dk]))?", re.I)
ONE_CLICK = r"复刻|一键|\brecreate\b|one[- ]click"
LOOP = r"每周|下周|再来一轮|下一轮|weekly|every week|next week"
FILES = r"\.md\b|\.csv\b|下载技能|技能和追踪表|skill file|download"

# Higgsfield's home page answers with more than the 100 header lines Python accepts by default,
# so the page that links new guides first was never read.
http.client._MAXHEADERS = 1000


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
        label = " ".join(w[:1].upper() + w[1:] for w in name.lower().split()).replace("Gpt", "GPT").replace("Happywan", "HappyWan").replace("Happy Wan", "HappyWan")
        label = label + (" " + re.sub(r"\.0$", "", ver) if ver else "")
        if label not in out and not any(o.startswith(label + " ") for o in out):
            out = [o for o in out if not label.startswith(o + " ")] + [label]
    return out[:6]


def plain(fragment):
    fragment = re.sub(r"<(script|style|svg)\b.*?</\1>", " ", fragment, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


SKIP_STEP = r"^(将 Higgsfield 连接|更多文章|所需条件|已使用模型|已附加|模型和工具|探索项目|技能和追踪表|问题$|常见问题|关于 .*问题|观看影片|Related Posts|Claude$|Connect )"


def how_it_is_built(page):
    """The page's own steps, the tools it says it used, and the command that starts it."""
    body = re.sub(r"<(script|style|svg)\b.*?</\1>", " ", page, flags=re.S)
    steps = [t for t in map(plain, re.findall(r"<h2\b[^>]*>(.*?)</h2>", body, re.S)) if t and not re.search(SKIP_STEP, t)]
    tools, command = [], ""
    at = re.search(r">\s*(?:已使用模型|模型和工具)\s*<", body)
    for part in re.findall(r">([^<>]+)<", body[at.end() - 1:at.end() + 6000]) if at else []:
        part = html.unescape(part).strip()
        if re.fullmatch(r"/[a-z][a-z-]{2,30}", part):
            command = part
            break
        if len(part) > 40 or "©" in part:
            break
        if part and part not in tools:
            tools.append(part)
    return {"steps": steps[:7], "tools": tools[:6], "command": command}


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


def page_facts(page):
    """(title, summary, day) from Article data, else from the visible title, description and dated <time>."""
    art = next((x for x in ld_items(page) if x.get("@type") in ("Article", "BlogPosting", "HowTo") and x.get("headline")), {})
    title = art.get("headline") or plain((re.search(r"<title>(.*?)</title>", page, re.S) or ["", ""])[1])
    summary = art.get("description") or html.unescape((re.search(r'<meta name="description" content="([^"]*)', page) or ["", ""])[1])
    day = str(art.get("datePublished") or (re.search(r'<time[^>]*datetime="([^"]+)', page, re.I) or ["", ""])[1])
    # A full timestamp is moved to the Beijing calendar day; a bare date stays as printed.
    if "T" in day:
        try:
            day = datetime.fromisoformat(day.replace("Z", "+00:00")).astimezone(timezone(timedelta(hours=8))).date().isoformat()
        except ValueError:
            day = ""
    return title, summary, day[:10] if re.fullmatch(r"\d{4}-\d{2}-\d{2}", day[:10]) else ""


def collect_posts(previous, reread=True):
    """Higgsfield's own studio posts: one per model or studio, showing what to make with it."""
    try:
        urls = list(dict.fromkeys(re.findall(BLOG_RE, fetch(BLOG_SITEMAP))))[:MAX_POSTS]
    except Exception as error:  # noqa: BLE001
        print("blog sitemap skipped", str(error)[:80])
        urls = []
    items, known = {}, set() if reread else {x["url"] for x in previous.values()}
    for url in (u for u in urls if u not in known):
        try:
            page = fetch(url)
        except Exception as error:  # noqa: BLE001
            print("post skipped", url, str(error)[:80])
            continue
        title, summary, day = page_facts(page)
        if not title or not day:
            continue
        item = describe("博客", url, title, summary, body_text(page), day, False)
        named = models_in(title + " " + summary) or [x for x in re.findall(r"\b([A-Z][a-z]+ Studio)\b", title + " " + summary)][:1]
        what = "、".join(item["scenes"]) or ("图片" if named and "Image" in named[0] else "视频")
        topic = next((zh for rx, zh in TOPICS if re.search(rx, title, re.I)), "官方教程")
        item.update(title="用 " + named[0] + " 做" + what + "：官方拆解" if named else what + "制作：" + topic,
                    originalTitle=title.strip(), summary="", models=models_in(title + " " + summary), steps=[])
        items[item["id"]] = item
    return list({**{k: x for k, x in previous.items() if x["kind"] == "博客"}, **items}.values())


def collect_guides(previous=None, reread=True):
    known = [x["url"] for x in (previous or {}).values() if x["kind"] == "指南"]
    queue, seen, items = list(dict.fromkeys(GUIDE_SEEDS + known)), set(), []
    if not reread:
        queue, seen = [u for u in GUIDE_SEEDS if u not in known], set(known)
    limit = len(seen) + MAX_GUIDES
    while queue and len(seen) < limit:
        url = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        try:
            page = fetch(url)
        except Exception as error:  # noqa: BLE001 - one bad page must not stop the rest
            print("guide skipped", url, str(error)[:80])
            continue
        for slug in sorted(set(re.findall(r'href="(?:https://higgsfield\.ai)?(?:/zh)?/guides/([a-z0-9-]+)["?#]', page))):
            nxt = GUIDE_ROOT + slug
            if nxt not in seen:
                queue.append(nxt)
        title, summary, day = page_facts(page)
        if url == HOME or not title or not day:
            continue
        item = {**describe("指南", url, re.sub(r"\s*[•|]\s*Higgsfield$", "", title), summary, body_text(page), day, False), **how_it_is_built(page)}
        # Multi-day CGI and game builds carry the same button, but nothing about them is one click.
        item["oneClick"] = bool(item["command"]) or item["oneClick"] and "代码 / CGI 制作" not in item["scenes"]
        # Pages without Article data only print their last update; the first day we saw is closer to publication.
        item["day"] = min(day, ((previous or {}).get(item["id"]) or item)["day"])
        items.append(item)
    read = {x["id"] for x in items}
    return items + [x for x in (previous or {}).values() if x["kind"] == "指南" and x["id"] not in read]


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
    last = doc.get("rereadAt")
    reread = not last or now - datetime.fromisoformat(last) >= timedelta(hours=REREAD_HOURS)
    guides = collect_guides(previous, reread) + collect_posts(previous, reread)
    courses = collect_courses(previous, today, baseline=not previous)
    cutoff = (now.date() - timedelta(days=KEEP_DAYS)).isoformat()
    items = [x for x in guides + courses if x["day"] >= cutoff or x.get("baseline")]
    items.sort(key=lambda x: (x["day"], x["id"]), reverse=True)
    OUTPUT.write_text(json.dumps({"schema": "scene-packaging/v1", "updatedAt": now.isoformat(timespec="seconds"),
                                  "rereadAt": now.isoformat(timespec="seconds") if reread else last,
                                  "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    print("scene packaging:", len(guides), "guides and posts,", len(courses), "courses")


if __name__ == "__main__":
    main()
