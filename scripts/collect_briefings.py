#!/usr/bin/env python3
"""Collect structured, compact daily digests from AIHOT and Juya public pages."""
from __future__ import annotations

import argparse
import json
import re
import tempfile
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
OUTPUTS = {
    "aihot": ROOT / "site" / "data" / "aihot-daily.json",
    "juya": ROOT / "site" / "data" / "juya-daily.json",
}
JUYA_WEEK = ROOT / "site" / "data" / "juya-week.json"
JUYA_WEEK_DAYS = 7
AIHOT_URL = "https://aihot.news/daily"
JUYA_ARCHIVE_URL = "https://daily.juya.uk/archive/"
JUYA_RSS_URL = "https://daily.juya.uk/rss.xml"
CHINA = timezone(timedelta(hours=8))
JUYA_ISSUE_PATH = re.compile(r"/issues/(20\d{2}-\d{2}-\d{2})/?")
USER_AGENT = "AI-Creator-Radar/1.0 (+https://github.com/Ai-luren/AI-Creator-Radar)"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


class Node:
    def __init__(self, tag: str, attrs=()):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children: list[Node | str] = []

    def text(self) -> str:
        parts = [child if isinstance(child, str) else child.text() for child in self.children]
        return re.sub(r"\s+", " ", " ".join(part for part in parts if part.strip())).strip()

    def find_all(self, tag: str):
        for child in self.children:
            if isinstance(child, Node):
                if child.tag == tag:
                    yield child
                yield from child.find_all(tag)

    def direct(self, tag: str):
        return [child for child in self.children if isinstance(child, Node) and child.tag == tag]


class TreeParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root")
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def parse_html(body: bytes | str) -> Node:
    parser = TreeParser()
    parser.feed(body.decode("utf-8", errors="replace") if isinstance(body, bytes) else body)
    parser.close()
    return parser.root


def request(url: str, accept: str = "text/html,application/xml") -> bytes:
    req = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": USER_AGENT})
    last_error = None
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                body = response.read(5 * 1024 * 1024 + 1)
            break
        except (urllib.error.URLError, TimeoutError) as error:
            last_error = error
            if isinstance(error, urllib.error.HTTPError) and (error.code not in (500,502,503,504) or (error.headers or {}).get('Retry-After')):
                raise
            if attempt == 1:
                raise
            time.sleep(1)
    else:
        raise last_error or RuntimeError(f"Could not fetch {url}")
    if len(body) > 5 * 1024 * 1024:
        raise ValueError(f"Page exceeds 5 MB safety limit: {url}")
    return body


def anchors(node: Node, base: str) -> list[dict]:
    result = []
    for anchor in node.find_all("a"):
        href = anchor.attrs.get("href", "").strip()
        if not href:
            continue
        result.append({"label": anchor.text()[:120], "url": urljoin(base, href)})
    return result


def aihot_flash(report: Node, source_url: str, articles: list[dict]) -> list[dict]:
    """Preserve the publisher's headline-only follow-ups without fetching each one."""
    seen = {link["url"] for item in articles for link in item.get("links", [])}
    section = next((s for s in report.direct("section") if s.attrs.get("id") == "s-flash"), None)
    if section is None:
        return []
    results = []
    for li in section.find_all("li"):
        candidates = ((a.text(), urljoin(source_url, a.attrs.get("href", ""))) for a in li.find_all("a"))
        link = next(((title, url) for title, url in candidates
                     if title and re.fullmatch(r"https://aihot\.news/items/[A-Za-z0-9_-]+/?", url)), None)
        if not link or link[1] in seen:
            continue
        title, url = link
        seen.add(url)
        names = [span.text() for wrapper in li.direct("span") for span in wrapper.direct("span")
                 if span.text() and not span.attrs.get("title")]
        results.append({"category": "快讯", "title": title[:300], "summary": "",
                        "sourceName": names[0][:180] if names else "",
                        "contentStatus": "headline-only",
                        "links": [{"label": "资讯条目", "url": url}]})
    return results


def compact_aihot(body: bytes | str, source_url: str, fetched_at: str) -> dict:
    root = parse_html(body)
    main = next(root.find_all("main"), None)
    if not main:
        raise ValueError("AIHOT daily page has no main element")
    report = next(main.find_all("article"), None)
    if not report:
        raise ValueError("AIHOT daily page has no report article")
    items = []
    # Keep the report's lead story as a distinct item.
    for section in report.direct("section"):
        classes = section.attrs.get("class", "")
        if "grid" in classes and not list(section.find_all("article")):
            title = next((x.text() for x in section.find_all("h2") if x.text()), "")
            paragraphs = [p.text() for p in section.find_all("p") if p.text()]
            if title and paragraphs:
                items.append({"category": "头条", "title": title, "summary": paragraphs[0][:1800], "links": anchors(section, source_url)[:8]})
            break
    for section in report.direct("section"):
        if "grid" in section.attrs.get("class", ""):
            continue
        category = next((x.text() for x in section.find_all("h2") if x.text()), "AI 日报")
        for article in section.find_all("article"):
            title = next((x.text() for x in article.direct("h3") if x.text()), "")
            summary = next((x.text() for x in article.direct("p") if x.text()), "")
            if not title or not summary:
                continue
            links = anchors(article, source_url)
            source_name = next((x.text() for x in article.find_all("div") if x.text()), "")[:180]
            item = {
                "category": category,
                "title": title[:300],
                "summary": summary[:1800],
                "sourceName": source_name,
                "url": next((link["url"] for link in links if link["label"] in {"原文", "查看原文"}), ""),
                "links": links[:8],
            }
            # The upstream can expose a quote as nothing but a URL (including
            # truncated link preview text). Preserve both links, not a claim.
            if re.fullmatch(r"https?://\S+", title, re.I):
                item["title"] = f"{source_name or '来源条目'} · 仅有链接"
                preview_anchor = any(a.text() == summary for p in article.direct("p")
                                     for a in p.find_all("a"))
                if preview_anchor or re.fullmatch(r"https?://\S+", summary, re.I):
                    item["summary"] = "上游未提供可读摘要，请查看原文。"
                item["contentStatus"] = "link-only"
                item["sourceCategory"] = category
                item["category"] = "待补原文"
                item["links"] = [
                    {**link, "label": "资讯条目"} if link["label"] == title[:120] else link
                    for link in item["links"]
                ]
            items.append(item)
    title = next((h.text() for h in report.find_all("h1") if h.text()), "AIHOT 日报")
    # A genuinely small edition is not a network failure. On 2026-11-29
    # the publisher declared one major story and marked the edition complete.
    # Do not accept a partial parse merely because it returned one lead.
    # A published quiet edition has explicit publisher text, not merely
    # an empty parser result. Keep the real issue date and zero news items.
    if not items:
        quiet_heading = any(re.fullmatch(r"今日安静[，,、]\s*无大事发生[。]?", h.text())
                            for h in report.find_all("h2"))
        quiet_body = any(re.search(r"没有新的\s*AI\s*大事", p.text(), re.I)
                         for p in report.find_all("p"))
        complete = bool(re.search(r"[（(]\s*本期完\s*[）)]", main.text()))
        if quiet_heading and quiet_body and complete and not list(report.find_all("article")) and edition_day({"title": title}):
            return {"source": "AIHOT 日报", "sourceUrl": source_url, "title": title[:300],
                    "fetchedAt": fetched_at, "items": [], "editionStatus": "publisher-confirmed-empty"}
    if len(items) < 2:
        declared = re.search(r"(?<!\d)(\d+)\s*件\s*大事", report.text())
        has_end = bool(re.search(r"[（(]\s*本期完\s*[）)]", main.text()))
        has_original = len(items) == 1 and any(
            link.get("label") in {"原文", "查看原文"} and
            link.get("url", "").startswith(("https://", "http://"))
            for link in items[0].get("links", [])
        )
        if not (len(items) == 1 and declared and declared.group(1) == "1"
                and has_end and has_original and edition_day({"title": title})):
            raise ValueError(f"AIHOT daily parse returned too few digest items ({len(items)})")
    items.extend(aihot_flash(report, source_url, items))
    return {"source": "AIHOT 日报", "sourceUrl": source_url, "title": title[:300], "fetchedAt": fetched_at, "items": items}


def juya_url_day(url: str) -> date | None:
    parsed = urlsplit(url)
    match = JUYA_ISSUE_PATH.fullmatch(parsed.path)
    if parsed.scheme == "https" and parsed.netloc == "daily.juya.uk" and match:
        try:
            return date.fromisoformat(match[1])
        except ValueError:
            pass
    return None


def find_juya_url(*, expected_day: date | None = None, latest_day: date | None = None) -> str:
    """Read official indexes, consulting the feed when the archive is behind."""
    import xml.etree.ElementTree as ET

    def valid_issues(links, base):
        result = []
        for link in links:
            url = urljoin(base, link.strip())
            parsed = urlsplit(url)
            issue = juya_url_day(url)
            if issue and (latest_day is None or issue <= latest_day):
                result.append(f"https://daily.juya.uk{parsed.path.rstrip('/')}/")
        return result

    errors = []
    archive = ""
    try:
        root = parse_html(request(JUYA_ARCHIVE_URL))
        issues = valid_issues((a.attrs.get("href", "") for a in root.find_all("a")), JUYA_ARCHIVE_URL)
        if issues:
            archive = max(issues)
            if expected_day is None or juya_url_day(archive) >= expected_day:
                return archive
        else:
            errors.append("official archive contains no valid issue links")
    except (OSError, ValueError) as error:
        errors.append(f"archive: {error}")

    # A fresh RSS response, rather than the repository's previous cached feed,
    # handles an unreachable archive or changed archive markup.
    try:
        rss = ET.fromstring(request(JUYA_RSS_URL, "application/rss+xml,application/xml"))
        links = [child.text.strip() for item in rss.iter()
                 if item.tag.rsplit("}", 1)[-1].lower() == "item"
                 for child in item
                 if child.tag.rsplit("}", 1)[-1].lower() == "link" and child.text]
        issues = valid_issues(links, JUYA_RSS_URL)
        if issues:
            return max([archive, *issues])
        errors.append("official RSS contains no valid issue links")
    except (OSError, ValueError, ET.ParseError) as error:
        errors.append(f"RSS: {error}")
    if archive:
        return archive
    raise ValueError("Could not confirm the latest Juya issue URL: " + "; ".join(errors))


def compact_juya(body: bytes | str, source_url: str, fetched_at: str) -> dict:
    root = parse_html(body)
    main = next(root.find_all("main"), None)
    if not main:
        raise ValueError("Juya issue page has no main element")
    title = next((x.text() for x in main.find_all("h1") if x.text()), "橘鸦 AI 早报")
    items = []
    category = "今日要闻"
    for child in main.children:
        if not isinstance(child, Node):
            continue
        if child.tag == "h2" and child.text():
            category = child.text()
        if child.tag != "section" or "news-item" not in child.attrs.get("class", ""):
            continue
        headline = next((x.text() for x in child.direct("h3") if x.text()), "")
        if not headline:
            continue
        paragraphs = [x.text() for x in child.find_all("p") if x.text() and not x.text().startswith("相关链接")]
        links = anchors(child, source_url)
        summary = "\n\n".join(paragraphs)[:2400]
        if not summary:
            summary = headline
        items.append({"category": category, "title": re.sub(r"\s+#\d+$", "", headline)[:300], "summary": summary, "url": next((x["url"] for x in links if x["url"] != source_url), ""), "links": links[:8]})
    if len(items) < 2:
        raise ValueError(f"Juya issue parse returned too few digest items ({len(items)})")
    return {"source": "橘鸦 AI 早报", "sourceUrl": source_url, "title": title[:300], "fetchedAt": fetched_at, "items": items}


def edition_day(data: dict) -> str | None:
    match = re.search(r"(20\d{2})\s*[-年]\s*(\d{1,2})\s*[-月]\s*(\d{1,2})", str(data.get("title") or ""))
    if not match:
        return None
    try:
        return datetime(*map(int, match.groups())).date().isoformat()
    except ValueError:
        return None


def validate_edition(data: dict) -> str:
    incoming = edition_day(data)
    if not incoming:
        raise ValueError("Daily edition has no valid date; retaining previous snapshot")
    stamp = data.get("fetchedAt")
    if stamp:
        collected_at = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if collected_at.tzinfo is None or incoming > collected_at.astimezone(CHINA).date().isoformat():
            raise ValueError("Daily edition date is ahead of Beijing fetch date; retaining previous snapshot")
    issue = juya_url_day(data.get("sourceUrl") or "")
    if issue and incoming != issue.isoformat():
        raise ValueError("Juya edition title disagrees with the official issue URL; retaining previous snapshot")
    return incoming


def write_snapshot(path: Path, data: dict):
    incoming = validate_edition(data)
    if path.exists():
        previous = edition_day(json.loads(path.read_text(encoding="utf-8")))
        if previous and incoming < previous:
            raise ValueError("Daily edition regressed; retaining previous snapshot")
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as stream:
        json.dump(data, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
        temporary = Path(stream.name)
    temporary.replace(path)


def update_juya_week(current: dict, now: str, path: Path | None = None) -> list[str]:
    """Keep the last seven issues; read any missing day once from its official issue page."""
    path = path or JUYA_WEEK
    try:
        stored = json.loads(path.read_text(encoding="utf-8"))["issues"]
    except (OSError, ValueError, KeyError, TypeError):
        stored = []
    by_day = {edition_day(issue): issue for issue in stored if isinstance(issue, dict)}
    latest = validate_edition(current)
    by_day[latest] = current
    days = [(date.fromisoformat(latest) - timedelta(days=n)).isoformat() for n in range(JUYA_WEEK_DAYS)]
    for day in days:
        if day in by_day:
            continue
        url = f"https://daily.juya.uk/issues/{day}/"
        try:
            issue = compact_juya(request(url), url, now)
            if validate_edition(issue) == day:
                by_day[day] = issue
        except (OSError, ValueError) as exc:
            print(f"Juya {day} unavailable: {exc}")
    kept = [day for day in days if day in by_day]
    payload = {"schema": "juya-week/v1", "updatedAt": now, "issues": [by_day[day] for day in kept]}
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as stream:
        json.dump(payload, stream, ensure_ascii=False, separators=(",", ":"))
        stream.write("\n")
        temporary = Path(stream.name)
    temporary.replace(path)
    return kept


def collect(which: str, dry_run: bool = False) -> dict:
    observed = datetime.now(timezone.utc)
    now = observed.isoformat(timespec="seconds").replace("+00:00", "Z")
    result = {}
    if which in {"all", "aihot"}:
        result["aihot"] = compact_aihot(request(AIHOT_URL), AIHOT_URL, now)
        if dry_run:
            validate_edition(result["aihot"])
        else:
            write_snapshot(OUTPUTS["aihot"], result["aihot"])
    if which in {"all", "juya"}:
        local = observed.astimezone(CHINA)
        expected = local.date() - timedelta(days=int((local.hour, local.minute) < (10, 5)))
        url = find_juya_url(expected_day=expected, latest_day=local.date())
        result["juya"] = compact_juya(request(url), url, now)
        if dry_run:
            validate_edition(result["juya"])
        else:
            write_snapshot(OUTPUTS["juya"], result["juya"])
            print("Juya issues kept:", ", ".join(update_juya_week(result["juya"], now)))
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch structured AIHOT and Juya daily briefings.")
    parser.add_argument("source", choices=("all", "aihot", "juya"), nargs="?", default="all")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and validate without writing snapshots.")
    args = parser.parse_args()
    result = collect(args.source, args.dry_run)
    for name, data in result.items():
        print(f"{name}: {len(data['items'])} digest items ({data['title']})")
        if not args.dry_run:
            print(f"Wrote {OUTPUTS[name].relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
