#!/usr/bin/env python3
"""What Renoise publicly offers, so "competitors have it, do we?" is answered from evidence.

Public sources only (this site and repository are public):
- renoise.ai/models and renoise.ai/features: schema.org ItemList of every model and feature page;
- renoise.ai/sitemap*.xml: studio, feature, guide and blog pages, with what their title, description and
  headings say, so "do we present this model to users" is answered from our own pages too;
- the public plugin repository's model-routing guide: model ids Renoise routes to.

A page that fails to load keeps the previous copy; it never turns "has it" into "missing".
Output: site/data/renoise-catalog.json
"""
import html
import json
import re
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/data/renoise-catalog.json"
UA = "Mozilla/5.0 (compatible; AI-Creator-Radar/1.0)"
SITE = "https://renoise.ai"
PLUGIN = "https://raw.githubusercontent.com/renoise-ai/renoise-plugins-official/HEAD/skills/model-routing/references/"
PLUGIN_PAGE = "https://github.com/renoise-ai/renoise-plugins-official/blob/main/skills/model-routing/references/"
# Product pages that the feature list leaves out.
SITE_FEATURES = [("Renoise MCP", "/mcp"), ("Marketing Studio", "/marketing-studio"), ("Motion Studio", "/motion-studio"),
                 ("Avatar Studio", "/avatar-studio"), ("Cinematic Studio", "/cinematic-studio"), ("Renoise Desktop", "/desktop")]
SITEMAPS = ("/sitemap-seo.xml", "/sitemap.xml")
PAGE_RE = re.compile(r"/(?:(guides|features|blog)/(?!author/)[a-z0-9-]+|[a-z]+-studio)")
PAGE_KINDS = {"guides": "指南", "features": "功能页", "blog": "博客", None: "工作室"}
MIN_PAGES = 60
# Agent abilities documented in the public plugin rather than on a feature page.
PLUGIN_FEATURES = [("Renoise Agent · 用代码做视频（code-built video）", "skills/director/references/code-built-video.md")]
PLUGIN_ROOT = PLUGIN.split("skills/")[0]
PLUGIN_FILES = ("video.md", "video-specialists.md", "image.md", "audio-music.md", "audio-speech.md")
MIN_MODELS, MIN_FEATURES, MIN_SLUGS = 15, 30, 8
VARIANTS = {"flash", "prime", "lite", "mini", "pro", "fast", "max", "turbo", "wild", "image", "video", "sfx", "dubbing", "music"}
ALIASES = {"mj": "midjourney", "elevenlabs": "eleven", "hailuo": "minimax"}
SISTERS = {"niji": "midjourney"}  # sold as one line; a sibling counts as "same family", never as the version
# Words that carry no identity: hosting suffixes, stage words, roles.
NOISE = {"byteplus", "preview", "the", "ai", "generator", "model", "official"}


def tokens(value) -> list:
    """'Hy Image3.5' -> hy image 3.5; 'mj-v8.2' -> midjourney 8.2; 'MAGI-2' -> magi 2; 'Suno v6.1-wild' -> suno 6.1 wild."""
    text = re.sub(r"[\u2010-\u2015]", "-", html.unescape(str(value or ""))).lower()
    text = re.sub(r"\bhappy ?wan\b", "happywan", text)
    text = re.sub(r"([a-z]{3,})(\d)", r"\1 \2", text)
    out = []
    for word in re.findall(r"v\d+(?:\.\d+)*|[a-z\u3400-\u9fff]+(?:\d+[a-z]*)?|\d+(?:\.\d+)*[a-z]*", text):
        word = re.sub(r"^v(?=\d)", "", word)
        word = re.sub(r"^(\d+)\.0$", r"\1", word)
        if word != "v" and word not in NOISE:
            out.append(ALIASES.get(word, word))
    return out


def identity(name) -> tuple:
    """(family words, version, variants) of one model name."""
    words = tokens(name)
    at = next((i for i, w in enumerate(words) if re.fullmatch(r"\d+(?:\.\d+)*", w)), None)
    version = words[at] if at is not None else ""
    rest = words[:at] + words[at + 1:] if at is not None else words
    head = rest[0] if rest else ""
    return head, version, frozenset(rest[1:])


def mentions(name, text) -> bool:
    """Does this text name exactly this model? 'Seedance 2.6 Flash' is not 'Seedance 2.6'; 'Seedance 2.6 and 2.6 Flash' is both."""
    head, version, extra = identity(name)
    words = tokens(text)
    if head not in words:
        return False
    here = set(words)
    if not version:
        starts = [i for i, w in enumerate(words) if w == head]
    else:
        starts = [i for i, w in enumerate(words) if w == version]
    variants = extra & VARIANTS
    if not (extra - VARIANTS) <= here:
        return False
    for i in starts:
        after = set()
        for w in words[i + 1:]:
            if w not in VARIANTS:
                break
            after.add(w)
        # "Muse Video 2": the kind sits before the version.
        before = set()
        for w in reversed(words[:i]):
            if w not in VARIANTS:
                break
            before.add(w)
        around = after | before
        if variants <= around and not (after - variants - {"image", "video", "music"}):
            kinds = {"image", "video", "music"}
            if not (variants & kinds) or not (around & kinds) or (variants & kinds) & around:
                return True
    return False


def fetch(url) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=12) as r:
        return r.read(3_000_000).decode("utf-8", "replace")


def item_list(page) -> list:
    for raw in re.findall(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', page, re.S):
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        for node in data if isinstance(data, list) else data.get("@graph", [data]):
            rows = ((node.get("mainEntity") or {}) if isinstance(node, dict) else {}).get("itemListElement") or []
            rows = [{"name": str(r.get("name") or "").strip(), "url": str(r.get("url") or "")} for r in rows if isinstance(r, dict)]
            rows = [r for r in rows if r["name"] and r["url"].startswith(SITE + "/")]
            if rows:
                return rows
    return []


def page_text(page, name) -> str:
    """Title, description and same-family variants, for list names that carry no version ('Midjourney')."""
    title = re.search(r"<title>(.*?)</title>", page, re.S)
    desc = re.search(r'name="description" content="([^"]*)', page)
    parts = [m.group(1) for m in (title, desc) if m]
    head = re.escape(name.split()[0])
    parts += sorted(set(re.findall(head + r" (?:Prime|Flash|Pro|Max)\b", page, re.I)))
    return " | ".join(html.unescape(p).strip() for p in parts)[:600]


def headline_text(page) -> str:
    """Title, description and headings: what the page is presented as. Menus and model lists do not count."""
    body = re.sub(r"<(script|style)\b.*?</\1>", " ", page, flags=re.S)
    main = re.search(r"<main\b.*?</main>", body, re.S)
    title = re.search(r"<title>(.*?)</title>", page, re.S)
    desc = re.search(r'name="description" content="([^"]*)', page)
    parts = [m.group(1) for m in (title, desc) if m] + re.findall(r"<h[12]\b[^>]*>(.*?)</h[12]>", main.group(0) if main else "", re.S)
    parts = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", p))).strip() for p in parts]
    return " | ".join(dict.fromkeys(p for p in parts if p))[:900]


def site_pages(old, get, today) -> list:
    """Studio, feature, guide and blog pages; one is read again only when its sitemap date changes, or daily without one."""
    listed = {}
    for path in SITEMAPS:
        for block in re.findall(r"<url>(.*?)</url>", get(SITE + path), re.S):
            loc = re.search(r"<loc>\s*([^<\s]+)", block)
            hit = PAGE_RE.fullmatch(loc.group(1)[len(SITE):]) if loc and loc.group(1).startswith(SITE + "/") else None
            if hit:
                mod = re.search(r"<lastmod>\s*(\d{4}-\d{2}-\d{2})", block)
                listed.setdefault(loc.group(1), {"url": loc.group(1), "kind": PAGE_KINDS[hit.group(1)], "modified": mod.group(1) if mod else ""})
    known = {r["url"]: r for r in old}

    def read(row):
        before = known.get(row["url"], {})
        if before.get("text") and before.get("read") == (row["modified"] or today):
            return {**row, "text": before["text"], "read": before["read"]}
        try:
            return {**row, "text": headline_text(get(row["url"])), "read": row["modified"] or today}
        except Exception:  # noqa: BLE001 - keep what was read before; an unread page stays marked as unread
            return {**row, "text": before.get("text", ""), "read": before.get("read", "")}

    with ThreadPoolExecutor(6) as pool:
        return list(pool.map(read, listed.values()))


def plugin_ids(text) -> list:
    return sorted(set(s for s in re.findall(r"`([a-z][a-z0-9.-]{3,60})`", text)
                      if s.count("-") and re.search(r"\d", s)) | set(re.findall(r"`(happywan(?:-prime)?)`", text)))


def with_first_seen(rows, previous, key, today):
    """firstSeen is only a date for entries that appeared after the first successful read."""
    old = {r[key]: r for r in previous}
    for row in rows:
        row["firstSeen"] = old[row[key]].get("firstSeen") if row[key] in old else (today if previous else None)
    return rows


def refresh(previous, now, get=fetch) -> dict:
    today = now.date().isoformat()
    doc = {"schema": "renoise-catalog/v1", "checkedAt": now.isoformat(timespec="seconds"), "errors": []}

    def part(name, minimum, key, read):
        old = previous.get(name, [])
        try:
            rows = read(old)
            if len(rows) < minimum:
                raise ValueError("only %d entries" % len(rows))
            doc[name] = with_first_seen(rows, old, key, today)
        except Exception as error:  # noqa: BLE001 - keep the last good copy
            doc[name] = old
            doc["errors"].append(name + ": " + str(error)[:100])

    def models(old):
        known = {r["url"]: r for r in old}
        rows = item_list(get(SITE + "/models"))
        for row in rows:
            if re.search(r"\d", row["name"]):
                continue
            before = known.get(row["url"], {})
            if before.get("detailDay") == today:
                row.update(detail=before["detail"], detailDay=today)
                continue
            try:
                row.update(detail=page_text(get(row["url"]), row["name"]), detailDay=today)
            except Exception as error:  # noqa: BLE001
                if before.get("detail"):
                    row.update(detail=before["detail"], detailDay=before.get("detailDay"))
                doc["errors"].append(row["name"] + ": " + str(error)[:80])
        return rows

    def features(_old):
        rows = item_list(get(SITE + "/features"))
        extra = [(name, SITE + path, SITE + path) for name, path in SITE_FEATURES]
        extra += [(name, PLUGIN_ROOT + path, PLUGIN_PAGE.split("skills/")[0] + path) for name, path in PLUGIN_FEATURES]
        for name, source, url in extra:
            try:
                get(source)
            except urllib.error.HTTPError as error:
                if error.code == 404:  # removed on purpose; any other failure keeps the old list
                    continue
                raise
            rows.append({"name": name, "url": url})
        return rows

    def plugin(_old):
        rows = {}
        for name in PLUGIN_FILES:
            for slug in plugin_ids(get(PLUGIN + name)):
                rows.setdefault(slug, {"name": slug, "url": PLUGIN_PAGE + name})
        return list(rows.values())

    part("models", MIN_MODELS, "url", models)
    part("features", MIN_FEATURES, "url", features)
    part("plugin", MIN_SLUGS, "name", plugin)
    part("pages", MIN_PAGES, "url", lambda old: site_pages(old, get, today))
    return doc


def find_model(catalog, name) -> tuple:
    """('version'|'family'|'none', entry). Family means an older or sibling version is listed."""
    rows = list(catalog.get("models", [])) + list(catalog.get("plugin", []))
    text = lambda r: r["name"] + " | " + r.get("detail", "")
    for row in rows:
        if mentions(name, text(row)):
            return "version", row
    head, _, extra = identity(name)
    head = SISTERS.get(head, head)
    kinds = extra & {"image", "video", "music", "audio", "dubbing", "sfx"}
    for row in rows:
        words = set(tokens(text(row)))
        if head in words and kinds <= words and (extra - VARIANTS) <= words:
            return "family", row
    return "none", None


def main():
    try:
        previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        previous = {}
    doc = refresh(previous, datetime.now(timezone(timedelta(hours=8))))
    if not doc["models"] and not doc["plugin"]:
        print("renoise catalog: nothing read", doc["errors"])
        return 1
    OUTPUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("renoise catalog:", len(doc["models"]), "models,", len(doc["features"]), "features,", len(doc["plugin"]), "plugin ids,",
          sum(1 for p in doc["pages"] if p["text"]), "of", len(doc["pages"]), "pages read,", doc["errors"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
