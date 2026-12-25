#!/usr/bin/env python3
"""Creative model launches the news reported that our own library does not have yet.

Official sources are only polled for makers on the watch list, so a launch by anyone else used to stay
a news headline. A headline counts here only when it links to the maker's own site and that page names
the model and carries a date; the page is the release, the headline only the pointer to it.
Output: site/data/news-launches.json. A model leaves the list once the library has it.
"""
import html
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect_essays import CHINA, fetch, robots_allow  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site/data"
OUTPUT = DATA / "news-launches.json"
KEEP_DAYS, MAX_PAGES, MAX_TRIES = 30, 5, 3

LAUNCH = re.compile(r"(?:正式)?(?:发布|推出|开源|上线)")
NAME = re.compile(r"[A-Z][\w\-]*(?:\.\d+)*(?: (?:[A-Z][\w\-]*|v?\d[\w\-]*)(?:\.\d+)*)*")
KINDS = (("3d", re.compile(r"3D|三维|世界模型", re.I)),
         ("audio", re.compile(r"语音|音频|声音|音乐|配音|音效|转录|\bTTS\b|\bASR\b", re.I)),
         ("video", re.compile(r"视频")), ("image", re.compile(r"图像|图片|生图|绘画")))
IS_MODEL = re.compile(r"(?<!实物)模型|生成器")
# Products, tools, tests and offers around a model are not the launch of one.
NOT_MODEL = re.compile(r"插件|应用|助手|平台|活动|限免|教程|技能|skill|工具包|榜|评测|基准|数据集|浏览器|接入|打印", re.I)
MONTHS = "January February March April May June July August September October November December".split()


def key(text):
    return re.sub(r"[^a-z0-9]+", "", str(text or "").lower())


def makers_own(maker, url):
    """The site's own name is the maker's: zyphra.com, docs.mistral.ai, hume.ai for 'Hume AI', blog.google."""
    parts = urlsplit(url or "")
    labels = (parts.hostname or "").split(".")
    if parts.scheme != "https" or len(labels) < 2 or not labels[-1].isalpha():
        return False
    name = key(maker)
    return len(name) >= 3 and name in {key(labels[-2]), key(labels[-2] + labels[-1]), labels[-1]}


def lead(title, url, category=""):
    """{modelName, vendor, category} when a headline reports a creative model on its maker's own site."""
    verb = LAUNCH.search(title or "")
    if not verb or NOT_MODEL.search(title) or not (IS_MODEL.search(title) or category == "ai-models"):
        return None
    kind = next((k for k, words in KINDS if words.search(title)), None)
    maker = re.findall(r"[A-Za-z][\w.\-]*(?: [A-Za-z][\w.\-]*)*", title[:verb.start()])
    name = next((n for n in NAME.findall(title[verb.end():]) if key(n) not in {"tts", "asr", "ai", "api", "3d"}), None)
    if not kind or not maker or not name or not makers_own(maker[-1], url):
        return None
    return {"modelName": name, "vendor": maker[-1], "category": kind}


def page_day(page, url, today):
    """The day the maker's page gives: structured date, date in the address, then the first date in the text."""
    text = html.unescape(re.sub(r"<(script|style)\b.*?</\1>|<[^>]+>", " ", page, flags=re.S | re.I))
    found = re.findall(r"(?:datePublished|article:published_time)[^0-9]{1,30}(\d{4}-\d\d-\d\d)", page)
    found += re.findall(r"\d{4}-\d\d-\d\d", url)
    found += [f"{y}-{MONTHS.index(m) + 1:02d}-{int(d):02d}" for m, d, y in
              re.findall(rf"\b({'|'.join(MONTHS)}) (\d{{1,2}}), (\d{{4}})", text)[:1]]
    for value in found:
        try:
            if timedelta(-1) <= today - date.fromisoformat(value) <= timedelta(KEEP_DAYS):
                return value
        except ValueError:
            continue
    return None


def confirm(row, url, today, get):
    """The release row when the maker's page names the model in its title and gives a day, else a reason."""
    parts = urlsplit(url)
    try:
        robots = get(f"https://{parts.hostname}/robots.txt")
    except Exception:  # noqa: BLE001 - no readable robots file means no rule against reading
        robots = ""
    if not robots_allow(robots, parts.path or "/"):
        return None, "robots"
    page = get(url)
    heads = re.findall(r"<title[^>]*>(.*?)</title>|<h1[^>]*>(.*?)</h1>", page, re.S | re.I)
    if not any(key(row["modelName"]) in key(html.unescape(re.sub(r"<[^>]+>", " ", a or b))) for a, b in heads):
        return None, "name-not-in-title"
    day = page_day(page, url, today)
    return ({**row, "publishedAt": day, "url": url}, None) if day else (None, "no-date")


def known_models(families):
    return {key(v.get("name")) for f in families for v in f.get("versions", [])} - {""}


def headlines(data):
    """(title, original link, category) of every stored news item."""
    def read(name):
        path = data / name
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    pick = read("aipick-data.json")
    issues = [read("juya-daily.json")] + (read("juya-week.json").get("issues") or [])
    for x in (read("aihot-items.json").get("items") or []) + (pick.get("items") or []) + (pick.get("hotTopics") or []):
        yield x.get("title") or "", (x.get("links") or {}).get("original") or "", x.get("category") or ""
    for issue in issues:
        for x in issue.get("items") or []:
            yield x.get("title") or "", x.get("url") or "", ""


def update(doc, news, known, today, get=fetch):
    oldest = (today - timedelta(KEEP_DAYS)).isoformat()
    has = lambda name: any(k == key(name) or k.startswith(key(name)) for k in known)  # noqa: E731
    items = {x["url"]: x for x in doc.get("items", []) if x["publishedAt"] >= oldest and not has(x["modelName"])}
    tried = {u: t for u, t in (doc.get("tried") or {}).items() if t["day"] >= oldest}
    pages = 0
    for title, url, category in news:
        row = lead(title, url, category)
        if not row or has(row["modelName"]) or any(key(x["modelName"]) == key(row["modelName"]) for x in items.values()):
            continue
        before = tried.get(url, {"times": 0, "day": ""})
        if before["times"] >= MAX_TRIES or before["day"] == today.isoformat() or pages >= MAX_PAGES:
            continue
        pages += 1
        try:
            found, reason = confirm(row, url, today, get)
        except Exception as exc:  # noqa: BLE001 - one unreadable page must not stop the others
            found, reason = None, type(exc).__name__
        if found:
            items[url] = {**found, "summary": title, "foundOn": today.isoformat()}
            tried.pop(url, None)
        else:
            tried[url] = {"times": before["times"] + 1, "day": today.isoformat(), "reason": reason}
    return {"schema": "news-launches/v1", "items": sorted(items.values(), key=lambda x: (x["publishedAt"], x["modelName"]), reverse=True),
            "tried": tried}


def main():
    doc = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    families = json.loads((DATA / "models.json").read_text(encoding="utf-8")) + json.loads(
        (ROOT / "config/model-family-seeds.json").read_text(encoding="utf-8"))
    new = update(doc, headlines(DATA), known_models(families), datetime.now(CHINA).date())
    if {k: new[k] for k in ("items", "tried")} != {k: doc.get(k) for k in ("items", "tried")}:
        new["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        OUTPUT.write_text(json.dumps(new, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("news launches:", [x["modelName"] for x in new["items"]], "tried:", {u: t["reason"] for u, t in new["tried"].items()})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
