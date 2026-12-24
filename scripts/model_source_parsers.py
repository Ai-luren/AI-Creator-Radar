"""Pure RSS, HTML, JSON-LD and Markdown model-source parsing."""
from __future__ import annotations

import email.utils
import html
import json
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

try:
    from scripts.model_observation_normalization import clean_text, normalize_url, parse_date, find_date, match_model, PRE_RELEASE_TERMS
except ModuleNotFoundError:
    from model_observation_normalization import clean_text, normalize_url, parse_date, find_date, match_model, PRE_RELEASE_TERMS

try:
    from scripts.model_release_evidence import titled_names
except ModuleNotFoundError:
    from model_release_evidence import titled_names

MAX_ITEMS_PER_SOURCE = 80

RELEASE_TERMS = (
    "release", "released", "introducing", "announcing", "announced",
    "launch", "launched", "now available", "officially available", "open-sourced", "open sourced", "开源",
    "正式发布", "正式上线", "发布", "上线", "推出", "新模型", "模型发布",
)
VERSION_RE = re.compile(r"(?<![a-z])v?\d+(?:\.\d+){1,3}(?!\d)", re.I)


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def child_text(element: ET.Element, names: set[str]) -> str:
    for child in list(element):
        if local_name(child.tag) in names:
            value = " ".join(part.strip() for part in child.itertext() if part.strip())
            if value:
                return value
    return ""


def entry_link(element: ET.Element) -> str:
    for child in list(element):
        if local_name(child.tag) == "link":
            href = child.attrib.get("href")
            if href and child.attrib.get("rel", "alternate") in {"alternate", ""}:
                return href.strip()
            if child.text and child.text.strip():
                return child.text.strip()
    return child_text(element, {"guid", "id"})


class BlockParser(HTMLParser):
    """Extract headings, links, dates and paragraphs from server-rendered pages."""
    CAPTURE = {"h1", "h2", "h3", "h4", "h5", "h6", "a", "time", "p", "li", "tr", "td", "th", "button"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active = []
        self.blocks = []
        self.sequence = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.CAPTURE:
            self.active.append({
                "tag": tag, "attrs": dict(attrs), "text": [], "sequence": self.sequence
            })
            self.sequence += 1
        elif tag == "br":
            for block in self.active:
                block["text"].append(" ")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_data(self, data):
        for block in self.active:
            block["text"].append(data)

    def handle_endtag(self, tag):
        for index in range(len(self.active) - 1, -1, -1):
            if self.active[index]["tag"] == tag:
                block = self.active.pop(index)
                block["text"] = re.sub(r"\s+", " ", "".join(block["text"])).strip()
                block["endSequence"] = self.sequence
                if block["text"] or block["attrs"].get("datetime"):
                    self.blocks.append(block)
                break

    def close(self):
        super().close()
        for block in self.active:
            block["text"] = re.sub(r"\s+", " ", "".join(block["text"])).strip()
            block["endSequence"] = self.sequence
            if block["text"] or block["attrs"].get("datetime"):
                self.blocks.append(block)
        self.active = []


def walk_jsonld(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from walk_jsonld(child)
    elif isinstance(value, list):
        for child in value:
            yield from walk_jsonld(child)


def jsonld_items(page: str, source: dict) -> list[dict]:
    results = []
    scripts = re.findall(
        r"<script\b[^>]*type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>",
        page, flags=re.I | re.S
    )
    for raw in scripts:
        try:
            payload = json.loads(html.unescape(raw.strip()))
        except json.JSONDecodeError:
            continue
        for obj in walk_jsonld(payload):
            title = clean_text(str(obj.get("headline") or obj.get("name") or ""))
            if not title:
                continue
            description = clean_text(str(obj.get("description") or ""))
            model_id = match_model(title, source) or (None if source.get("titleModelOnly") else match_model(title + " " + description, source))
            published = find_date(obj.get("datePublished") or obj.get("dateCreated"))
            if not model_id or not is_release_candidate(title, published):
                continue
            results.append({
                "title": title,
                "summary": description,
                "url": valid_article_url(obj.get("url") or obj.get("mainEntityOfPage"), source["url"]) or source["url"],
                "publishedAt": published,
                **({"publicationDateKind": "jsonld-datePublished"} if parse_date(obj.get("datePublished")) else {}),
            })
    return results


def jsonld_article(page: str, source: dict) -> dict | None:
    """The page's single dated Article node about a configured model."""
    found = []
    for raw in re.findall(r"<script\b[^>]*type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>", page, flags=re.I | re.S):
        try:
            payload = json.loads(html.unescape(raw.strip()))
        except json.JSONDecodeError:
            continue
        found += [obj for obj in walk_jsonld(payload)
                  if obj.get("@type") in {"Article", "NewsArticle", "BlogPosting", "TechArticle"}]
    if len(found) != 1:
        return None
    title = clean_text(str(found[0].get("headline") or ""))
    published = parse_date(found[0].get("datePublished"))
    # "Meet Kimi K3.2 Flash, ..." is a launch headline too.
    launch = is_release_candidate(title, published) or (re.match(r"meet\s", title, re.I) and not non_release_title(title)) or any(
        titled_names(title, source, family) for family in source.get("launchTitles", {}))
    if not published or not match_model(title, source) or not launch:
        return None
    return {"title": title, "summary": clean_text(str(found[0].get("description") or "")),
            "publishedAt": published, "publicationDateKind": "jsonld-datePublished"}


def release_topic_items(page: str, source: dict) -> list[dict]:
    """One official forum release post: models listed under its own "New Models" heading.

    The headline may only carry a date ("Release — 11.3.2026"). Models named elsewhere in the
    post (comparisons, "Moving to Legacy") and replies by users are not releases."""
    stamp = re.search(r"<meta\b[^>]*property=[\"']article:published_time[\"'][^>]*content=[\"']([^\"']+)", page, re.I)
    published = parse_date(stamp.group(1)) if stamp else None
    # The first post ends where the first reply starts.
    post = re.split(r"itemprop=[\"']comment[\"']", page, maxsplit=1)[0]
    blocks = [(tag.lower(), clean_text(html.unescape(re.sub(r"<[^>]+>", " ", text))))
              for tag, text in re.findall(r"<(h[1-6]|p)\b[^>]*>(.*?)</\1>", post, re.I | re.S)]
    start = next((i for i, (_, text) in enumerate(blocks) if text.casefold() == "new models"), None)
    if not published or start is None:
        return []
    results = []
    for i, (tag, text) in enumerate(blocks[start + 1:], start + 1):
        if tag != "p" and not any(re.match(n, text, re.I) for n in source["modelNames"].values()):
            break
        for family, pattern in source["modelNames"].items():
            # "Starlight 2.7 (sl-2.7)", "Astra 2 — Enhanced …" or the bare name on its own line.
            match = re.fullmatch(rf"({pattern})(?:\s*\([^)]*\))?(?:\s+[—–-]\s+(.+))?", text, re.I)
            if not match:
                continue
            following = blocks[i + 1][1] if i + 1 < len(blocks) else ""
            about = match.groups()[-1] or following
            if re.search(r"\b(?:preview|beta|alpha|early access|waitlist|coming soon)\b", text + " " + about, re.I):
                continue
            name = match.group(1)
            results.append({"title": name, "summary": "官方发布帖的新模型一节列出该型号。",
                            "publishedAt": published, "publicationDateKind": "article-published-metadata",
                            "modelId": family, "launchModelNames": [name],
                            "launchStatement": f"New Models: {name} — {about}"[:300]})
    return results


def hunyuan_research_items(page: str, source: dict) -> list[dict]:
    """Tencent Hy public research list. displayPublishTime is the date shown on the article (Beijing day)."""
    payload = json.loads(page)
    rows = (payload.get("data") or {}).get("list")
    if payload.get("code") != 0 or not isinstance(rows, list) or not rows:
        raise ValueError("Unexpected Tencent Hy research list")
    results = []
    for row in rows:
        title, stamp = clean_text(str(row.get("title") or "")), row.get("displayPublishTime")
        if row.get("publicVisible") != 1 or not isinstance(stamp, int) or not match_model(title, source):
            continue
        day = (datetime.fromtimestamp(stamp, timezone.utc) + timedelta(hours=8)).date().isoformat()
        published = parse_date(day)
        if not is_release_candidate(title, published):
            continue
        results.append({"title": title, "summary": clean_text(str(row.get("desc") or ""))[:520],
                        "url": source["articleBase"] + str(row.get("customUrl") or row.get("id")),
                        "publishedAt": published, "publicationDateKind": "article-published-metadata"})
    return results


def non_release_title(title):
    return bool(re.search(r"\b(?:how to|tutorial|prompting guide|user guide|review[s]?:|"
                          r"review[s]?\s+of|vs\.?\s+|alternatives in|case study)"
                          r"|评测[：:]|使用教程|提示词指南|使用指南|实战教程", str(title or ""), re.I))


def title_identity(value):
    return "".join(ch for ch in clean_text(value).casefold() if ch.isalnum())


def compact_heading(title):
    # Many publishers omit the introductory verb and repeated brand in H1.
    title = re.sub(r"^(?:introducing|announcing|meet)\s+", "", str(title or "").strip(), flags=re.I)
    first = re.match(r"^([A-Za-z][A-Za-z0-9-]+)\s+", title)
    if first:
        title = re.sub(r"(\band\s+|&\s*)" + re.escape(first.group(1)) + r"\s+", r"\1", title, flags=re.I)
    return title_identity(title)


def exact_article_heading(actual, expected, allow_compact=False):
    """Allow publisher heading formatting, never a model/version substring."""
    a, b = title_identity(actual), title_identity(expected)
    return bool(a and b and (a == b or (allow_compact and compact_heading(actual) == compact_heading(expected))))


class ArticleMetaParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.dates = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta" and (attrs.get("property") or attrs.get("name") or "").lower() in {
                "article:published_time", "datepublished"}:
            stamp = parse_date(attrs.get("content"))
            if stamp:
                self.dates.append(stamp)


PUBLISHED_METADATA = re.compile(
    r"<dt\b[^>]*>\s*(?:Published|Publication date|发布日期|发布时间)\s*</dt>\s*<dd\b[^>]*>\s*"
    r"<time\b[^>]*\bdatetime=[\"']([^\"']+)[\"']", re.I)


def published_metadata_date(page):
    """The article's own labelled 'Published' field (dt/dd with <time datetime>)."""
    days = {d[:10] for d in (parse_date(v) for v in PUBLISHED_METADATA.findall(page or "")) if d}
    return days.pop() if len(days) == 1 else None


def article_meta_date(page, host=None):
    """The article's own machine-readable publication day (meta tag, or Seed's PublishDate)."""
    parser = ArticleMetaParser()
    parser.feed(page or "")
    days = {d[:10] for d in parser.dates}
    if host == "seed.bytedance.com":
        # Epoch milliseconds at Beijing midnight.
        days |= {datetime.fromtimestamp(int(v) / 1000, timezone(timedelta(hours=8))).date().isoformat()
                 for v in re.findall(r'"ArticleMeta":\{[^{}]*?"PublishDate":(\d{13})\b', page or "")[:1]}
    return days.pop() if len(days) == 1 else None


def article_publication_date(page, expected_title, leading_date=False, publisher_host=None):
    """Require matching article heading; never use modified dates or neighbouring cards."""
    # A few publisher templates put a date-only span/div immediately before H1.
    # Capture those only for a direct, matched article, not for listing pages.
    class HeaderParser(BlockParser):
        CAPTURE = BlockParser.CAPTURE | {"span", "div"}
    parser = HeaderParser() if leading_date else BlockParser()
    parser.feed(page)
    parser.close()
    blocks = sorted(parser.blocks, key=lambda b: b["sequence"])
    # Launch pages often drop the "Introducing" verb from their H1.
    compact = leading_date or bool(re.match(r"(?:introducing|announcing|meet)\s", str(expected_title or ""), re.I))
    headings = [i for i, b in enumerate(blocks) if b["tag"] == "h1"
                and exact_article_heading(b["text"], expected_title, allow_compact=compact)]
    if not headings or len({title_identity(blocks[i]["text"]) for i in headings}) != 1:
        return None
    metadata = ArticleMetaParser()
    metadata.feed(page)
    dates = list(metadata.dates)
    for labelled in (published_metadata_date(page),
                     article_meta_date(page, publisher_host) if publisher_host == "seed.bytedance.com" else None):
        if labelled:
            dates.append(parse_date(labelled))
    for raw in re.findall(r"<script\b[^>]*type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>", page, flags=re.I | re.S):
        try:
            payload = json.loads(html.unescape(raw.strip()))
        except (ValueError, TypeError):
            continue
        for obj in walk_jsonld(payload):
            if exact_article_heading(str(obj.get("headline") or ""), expected_title, allow_compact=leading_date):
                stamp = parse_date(obj.get("datePublished"))
                if stamp:
                    dates.append(stamp)
    def zhipu_header_day(value):
        # Publisher's actual localized header contains date, time and category.
        # Keep the displayed calendar day; the page does not specify a timezone.
        if publisher_host != "www.zhipuai.cn":
            return None
        m = re.fullmatch(r"(20\d{2}/\d{1,2}/\d{1,2})\s+(?:[01]\d|2[0-3]):[0-5]\d\s*(?:基座模型|多模态|推理模型|代码模型|Agent|Foundation Model|Multimodal|Reasoning Model|Coding Model)?", value, re.I)
        return parse_date(m.group(1)) if m else None

    for i in headings:
        if leading_date:
            heading_seq = blocks[i]["sequence"]
            preceding = [b for b in blocks[:i] if b.get("endSequence", b["sequence"] + 1) <= heading_seq
                         and heading_seq - b.get("endSequence", b["sequence"]) <= 8]
            # Only exact date-only blocks next to the verified title, not prose/navigation.
            for b in preceding:
                value = b["text"].strip()
                match = re.fullmatch(r"((?:[A-Za-z]+\s+\d{1,2},\s+20\d{2}|20\d{2}[-/]\d{1,2}[-/]\d{1,2}|20\d{2}年\d{1,2}月\d{1,2}日))(?:\s*[·・•]\s*(?:Research|研究))?", value, re.I)
                if match:
                    stamp = parse_date(match.group(1))
                    if stamp:
                        dates.append(stamp)
                elif zhipu_header_day(value):
                    dates.append(zhipu_header_day(value))
        section = []
        for b in blocks[i+1:i+14]:
            if b["tag"] in {"h1", "h2", "h3", "h4", "h5", "h6"}:
                break
            section.append(b)
        for j, b in enumerate(section):
            value = b["text"].strip()
            if b["tag"] == "time" and b["attrs"].get("datetime"):
                stamp = parse_date(b["attrs"]["datetime"])
            elif re.fullmatch(r"(?:published|publication date|date|发布日期|发布时间|日期)\s*[:：]?", value, re.I) and j+1 < len(section):
                stamp = parse_date(section[j+1]["text"])
            elif re.fullmatch(r"(?:[A-Za-z]+\s+\d{1,2},\s+20\d{2}|20\d{2}[-/]\d{1,2}[-/]\d{1,2}|20\d{2}年\d{1,2}月\d{1,2}日)", value):
                stamp = parse_date(value)
            else:
                stamp = zhipu_header_day(value)
            if stamp:
                dates.append(stamp)
    if not dates or len({d[:10] for d in dates}) != 1:
        return None
    return dates[0]


def is_release_candidate(title: str, published_at: str | None, allow_version_only: bool = False) -> bool:
    lowered = title.casefold()
    if non_release_title(title):
        return False
    if any(term in lowered for term in PRE_RELEASE_TERMS):
        return True
    has_release_word = any(term in lowered for term in RELEASE_TERMS)
    has_version = bool(VERSION_RE.search(title))
    # A bare model heading is not an announcement; model-card tables have their own parser.
    return has_release_word or (has_version and published_at is not None and
                                (allow_version_only or len(title.split()) >= 3))



def find_date_near_title(page: str, title: str) -> str | None:
    patterns = (
        r"20\d{2}[年./-]\s*\d{1,2}[月./-]\s*\d{1,2}日?",
        r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+20\d{2}",
        r"\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+20\d{2}",
    )
    for match in re.finditer(re.escape(title), page, flags=re.I):
        start = max(0, match.start() - 700)
        end = min(len(page), match.end() + 700)
        window = page[start:end]
        found = []
        for pattern in patterns:
            for date_match in re.finditer(pattern, window, flags=re.I):
                parsed = find_date(date_match.group(0))
                if parsed:
                    absolute_position = start + date_match.start()
                    found.append((abs(absolute_position - match.start()), parsed))
        if found:
            return min(found, key=lambda item: item[0])[1]
    return None
def valid_article_url(value: str, base_url: str) -> str:
    if not isinstance(value, str) or not value.strip():
        return ""
    resolved = urljoin(base_url, html.unescape(value))
    parts = urlsplit(resolved)
    if parts.scheme != "https" or not parts.netloc or parts.path.lower().endswith(
        (".svg", ".png", ".jpg", ".jpeg", ".webp", ".css", ".js", ".ico", ".woff", ".woff2")
    ):
        return ""
    return resolved


def find_related_url(page: str, title: str, base_url: str) -> str:
    # Do not pick nearby arbitrary hrefs (often navigation, icons, or a different article).
    # An enclosing anchor or a matching nested anchor is handled by html_page_items.
    return base_url


def dedupe_candidates(candidates: list[dict]) -> list[dict]:
    deduped = {}
    for item in candidates:
        key = item["title"].casefold() + "|" + (item.get("publishedAt") or "")
        old = deduped.get(key)
        if old is None:
            deduped[key] = item
            continue
        old_path = urlsplit(old.get("url") or "").path
        new_path = urlsplit(item.get("url") or "").path
        if (item.get("publicationDateKind") and not old.get("publicationDateKind")) or (bool(item.get("publicationDateKind")) == bool(old.get("publicationDateKind")) and len(new_path) > len(old_path)):
            deduped[key] = item
    return list(deduped.values())[:MAX_ITEMS_PER_SOURCE]


def model_card_items(blocks: list[dict], source: dict) -> list[dict]:
    results = []
    rows = [block for block in blocks if block["tag"] == "tr"]
    for row in rows:
        if len(row.get("text", "")) > int(source.get("maxRowLength", 260)):
            continue
        nested = [
            block for block in blocks
            if row["sequence"] < block["sequence"] < row.get("endSequence", row["sequence"] + 1)
            and block["tag"] in {"td", "th", "a", "time"}
        ]
        row_text = row["text"]
        published_at = find_date(row_text)
        if not published_at:
            for block in nested:
                published_at = find_date(block.get("attrs", {}).get("datetime")) or find_date(block["text"])
                if published_at:
                    break
        model_id = match_model(row_text, source)
        if not model_id or not published_at:
            continue
        matching_titles = [
            block["text"] for block in nested
            if block["tag"] in {"td", "th", "a"} and match_model(block["text"], source)
        ]
        title = min(matching_titles, key=len) if matching_titles else ""
        title = title or row_text
        article_url = source["url"]
        for block in nested:
            if block["tag"] == "a" and block["attrs"].get("href"):
                article_url = urljoin(source["url"], block["attrs"]["href"])
                break
        results.append({
            "title": clean_text(title)[:220],
            "summary": clean_text(row_text)[:520] or "官方模型资料页记录的更新。",
            "url": article_url,
            "publishedAt": published_at,
            "modelId": model_id,
        })
    return dedupe_candidates(results)


def dated_heading_items(blocks: list[dict], source: dict) -> list[dict]:
    """Read explicit date section headings, never infer dates from neighboring articles."""
    results = []
    current_date = None
    for block in blocks:
        if block["tag"] not in {"h1", "h2", "h3", "h4", "h5", "h6"} | ({"button"} if source.get("dateButtons") else set()):
            continue
        title = clean_text(block["text"])
        if re.fullmatch(r"20\d{2}[./-]\d{1,2}[./-]\d{1,2}", title):
            current_date = parse_date(title)
            continue
        if re.fullmatch(r"20\d{2}", title):
            current_date = None
            continue
        model_id = match_model(title, source)
        if not current_date or not model_id or len(title) > 220:
            continue
        results.append({"title": title, "summary": "官方模型可用性目录条目；具体发布阶段待复核。",
                        "url": source["url"], "publishedAt": current_date, "modelId": model_id})
    return dedupe_candidates(results)


def markdown_dated_model_items(page: str, source: dict) -> list[dict]:
    """Read official date + standalone model-name sections, not mentions in prose."""
    results = []
    current_date = None
    expected_name = source.get("modelTitlePattern", r"(?!)")
    for raw in page.splitlines():
        line = raw.strip()
        if not line:
            continue
        plain = line.strip("*").strip()
        if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", plain):
            current_date = parse_date(plain)
            continue
        if line.startswith("#"):
            current_date = None
            continue
        if not current_date or not re.fullmatch(expected_name, plain, re.I):
            continue
        model_id = match_model(plain, source)
        if model_id:
            results.append({"title": plain, "summary": "官方模型目录的日期条目；发布阶段待核验。",
                            "url": source["url"], "publishedAt": current_date,
                            "modelId": model_id, "updateType": "model-card"})
    return dedupe_candidates(results)


def markdown_dated_card_items(page: str, source: dict) -> list[dict]:
    """Read official dated release-note headings and the card titles directly under them."""
    results = []
    current_date = None
    host = urlsplit(source["url"]).hostname
    allowed = {host, *source.get("articleHosts", [])}
    for raw in page.splitlines():
        line = raw.strip()
        heading = re.fullmatch(r"#{2,6}\s+([A-Z][a-z]{2,8})\.?\s+(\d{1,2}),\s+(20\d{2})", line)
        if heading:
            month, day, year = heading.groups()
            try:
                stamp = datetime.strptime(f"{month[:3]} {day} {year}", "%b %d %Y").replace(tzinfo=timezone.utc)
                current_date = stamp.isoformat(timespec="seconds").replace("+00:00", "Z")
            except ValueError:
                current_date = None
            continue
        if line.startswith("#"):
            current_date = None
            continue
        card = re.fullmatch(r">\s*\[card\]\s*\[([^\]]{2,160})\]\((https://[^)\s]+)\)", line)
        if not current_date or not card:
            continue
        title, url = clean_text(card.group(1)), card.group(2)
        if urlsplit(url).hostname not in allowed:
            url = source["url"]
        model_id = match_model(title, source)
        if model_id:
            results.append({"title": title, "summary": "官方模型更新记录的日期条目；发布阶段待核验。",
                            "url": url, "publishedAt": current_date,
                            "modelId": model_id, "updateType": "model-card"})
    return dedupe_candidates(results)


def version_document_items(blocks: list[dict], source: dict) -> list[dict]:
    """Official version reference: accept named sections and explicit local launch dates only."""
    results = []
    current = None
    for block in blocks:
        tag = block["tag"]
        title = clean_text(block["text"])
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            current = None
            if re.fullmatch(source.get("modelTitlePattern", r"(?!)"), title, re.I):
                model_id = match_model(title, source)
                if model_id:
                    current = (title, model_id)
            continue
        if tag != "p" or not current:
            continue
        name, model_id = current
        # Restrict date to the same sentence as the section's named model and event.
        sentence = re.search(r"(?:^|[.!?]\s+)" + re.escape(name)
                             + r"(?:\s+model)?(?:,\s*launched\s+on|\s+(?:was\s+)?(?:released|launched)\s+(?:as the default version\s+)?on)"
                             + r"\s+([A-Za-z]+\s+\d{1,2},\s+20\d{2})", title, re.I)
        if sentence:
            published = parse_date(sentence.group(1))
            if published:
                results.append({"title": name, "summary": "官方版本文档记载的发布或开放阶段；不是自动确认首发。",
                                "url": source["url"], "publishedAt": published,
                                "modelId": model_id, "updateType": "model-card",
                                # The vendor's own dated "V9 released … on December 9, 2026" sentence.
                                **({"updateType": "release", "summary": "官方版本文档写明该版本的发布日期。",
                                    "publicationDateKind": "official-version-document"}
                                   if source.get("documentConfirms") else {})})
                current = None
    return dedupe_candidates(results)



def markdown_dated_release_headings(page: str, source: dict) -> list[dict]:
    """Explicit full-date sections and exact model headings in a first-party changelog."""
    results = []
    day = None
    for line in page.splitlines():
        heading = re.match(r"^(#{2,6})\s+(.+?)\s*$", line)
        if not heading:
            continue
        level, title = len(heading.group(1)), clean_text(heading.group(2))
        if level == 2:
            day = parse_date(title) if re.fullmatch(r"[A-Za-z]+\s+\d{1,2},\s+20\d{2}", title) else None
            continue
        if level != 3 or not day or not re.fullmatch(source.get("modelTitlePattern", r"(?!)"), title, re.I):
            continue
        model_id = match_model(title, source)
        if model_id:
            results.append({"title": title, "summary": "官方开发日志的型号条目；具体发布阶段待核验。",
                            "url": source["url"], "publishedAt": day, "modelId": model_id,
                            "updateType": "model-card"})
    return dedupe_candidates(results)


def markdown_release_entries(page: str, source: dict) -> list[dict]:
    """Dated first-party changelog lines that say a named model was released.

    `* **Gemini Helium (`gemini-helium`) generally available (GA)**: Released [Gemini Helium](/docs/models/…) …`
    Previews, deprecations and feature lines are not releases."""
    results = []
    sections = re.split(r"(?m)^##\s+", page)[1:]
    if not any(re.match(r"[A-Za-z]+ \d{1,2}, 20\d{2}\b", s) for s in sections):
        raise ValueError("Expected dated changelog sections")
    for section in sections:
        heading = re.match(r"([A-Za-z]+ \d{1,2}, 20\d{2})\b", section)
        day = parse_date(heading.group(1)) if heading else None
        if not day:
            continue
        for bullet in re.split(r"(?m)^\s*[*-]\s+", section)[1:]:
            text = " ".join(bullet.split())
            entry = re.match(r"\*\*([^*`(]+?) \(`([\w.-]+)`\)(?: generally available \(GA\))?\*\*:\s*"
                             r"Released \[([^\]]+)\]\((/docs/models/[\w.-]+)\)", text)
            if not entry or entry.group(1) != entry.group(3):
                continue
            sentence = re.sub(r"\[([^\]]+)\]\([^)]*\)|[*`]", lambda m: m.group(1) or "", text)[:300]
            if re.search(r"\b(?:preview|experimental|early access)\b", entry.group(2).replace("-", " ") + " " + sentence, re.I):
                continue
            model_id = match_model(entry.group(1), source)
            if not model_id:
                continue
            name = entry.group(1).removeprefix(source.get("namePrefixStrip", {}).get(model_id, ""))
            results.append({"title": name, "summary": "官方日志写明当天发布该型号。",
                            "url": urljoin(source.get("articleBase", source["url"]), entry.group(4)),
                            "publishedAt": day, "publicationDateKind": "official-changelog-entry",
                            "modelId": model_id, "launchModelNames": [name], "launchStatement": sentence})
    return dedupe_candidates(results)


def version_document_json_items(page: str, source: dict) -> list[dict]:
    """Use the public help center article API, not the page wrapper or updated_at."""
    article = json.loads(page).get("article", {})
    if (article.get("id") != source.get("articleId") or article.get("draft") is not False
            or not isinstance(article.get("body"), str)):
        raise ValueError("Unexpected public help-center article")
    return html_page_items(article["body"], {**source, "type": "version-document",
                           "url": source["articleUrl"]})


def html_page_items(page: str, source: dict) -> list[dict]:
    parser = BlockParser()
    parser.feed(page)
    parser.close()
    blocks = sorted(parser.blocks, key=lambda block: block["sequence"])

    if source.get("id") == "sandai-research":
        # Research cards carry the publication date inside the enclosing link.
        # Never borrow a date from a neighbouring card or promote a research
        # announcement to a confirmed model release.
        candidates = []
        for block in blocks:
            if block["tag"] != "a":
                continue
            url = valid_article_url(block["attrs"].get("href", ""), source["url"])
            parts = urlsplit(url)
            if parts.hostname not in {"sand.ai", "www.sand.ai"} or not parts.path.startswith("/blog/"):
                continue
            title = clean_text(block["text"])
            published = find_date(title)
            model_id = match_model(title, source)
            if model_id and published and len(title) <= 220:
                candidates.append({"title": title, "summary": "", "url": url,
                                   "publishedAt": published, "modelId": model_id,
                                   "updateType": "announcement"})
        return dedupe_candidates(candidates)

    if source.get("type") == "zhipu-research-index":
        return zhipu_research_items(blocks, source)
    if source.get("type") == "version-document":
        return version_document_items(blocks, source)
    if source.get("type") == "niji-release-index":
        return niji_release_items(blocks, source)
    if source.get("type") == "dated-headings":
        return dated_heading_items(blocks, source)
    if source.get("type") == "model-cards":
        cards = model_card_items(blocks, source)
        if cards or not source.get("fallbackHeadings"):
            return cards

    headings = [i for i, block in enumerate(blocks) if block["tag"] in {"h1", "h2", "h3", "h4", "h5", "h6"}]
    anchors = [block for block in blocks if block["tag"] == "a"]
    candidates = []

    for heading_position, block_index in enumerate(headings):
        heading = blocks[block_index]
        title = clean_text(heading["text"])
        if not title or len(title) > 220:
            continue
        next_heading = headings[heading_position + 1] if heading_position + 1 < len(headings) else len(blocks)
        nearby = blocks[block_index + 1:min(next_heading, block_index + 14)]
        summary_parts = []
        published_at = find_date(heading["attrs"].get("datetime"))
        article_url = ""
        enclosing = [
            block for block in anchors
            if block["sequence"] < heading["sequence"]
            < block.get("endSequence", block["sequence"] + 1)
        ]
        for anchor in reversed(enclosing):
            article_url = valid_article_url(anchor["attrs"].get("href", ""), source["url"])
            if article_url:
                published_at = published_at or find_date(anchor["text"])
                break
        for candidate in nearby:
            attrs = candidate["attrs"]
            if candidate["tag"] == "time":
                published_at = published_at or find_date(attrs.get("datetime") or candidate["text"])
            elif candidate["tag"] in {"p", "li"}:
                candidate_date = find_date(candidate["text"])
                published_at = published_at or candidate_date
                if candidate["text"] and not candidate_date and len(summary_parts) < 2:
                    summary_parts.append(candidate["text"])
            elif candidate["tag"] == "a":
                href = attrs.get("href", "")
                anchor_text = clean_text(candidate["text"])
                if href and anchor_text and (
                    title.casefold() in anchor_text.casefold()
                    or anchor_text.casefold() in title.casefold()
                ):
                    if not article_url:
                        article_url = valid_article_url(href, source["url"])
        combined = title + " " + " ".join(summary_parts)
        model_id = match_model(title, source) or (None if source.get("titleModelOnly") else match_model(combined, source))
        # A heading without a matched model cannot produce a candidate.
        # Avoid a whole-page regex scan for navigation and unrelated headings.
        if not model_id:
            continue
        published_at = published_at or find_date_near_title(page, title)
        if not article_url:
            # Accept a direct "Learn more" link only in this heading's own section.
            for candidate in nearby:
                if candidate["tag"] == "a" and candidate["text"].strip().casefold() in {"learn more", "read more", "了解更多", "阅读更多", "查看详情"}:
                    article_url = valid_article_url(candidate["attrs"].get("href", ""), source["url"])
                    if article_url:
                        break
        article_url = article_url or source["url"]
        if model_id and (is_release_candidate(title, published_at) or (source.get("allowNamedVersion") and published_at and re.search(r"^\s*(?:version|v|niji)\s*v?\d+(?:\.\d+)*\b", title, re.I))):
            candidates.append({
                "title": title,
                "summary": " ".join(summary_parts),
                "url": article_url,
                "publishedAt": published_at,
                "modelId": model_id,
            })

    # Only fall back to standalone links when the page has no usable headings.
    if not candidates:
        for index, block in enumerate(blocks):
            if block["tag"] != "a" or not block["attrs"].get("href"):
                continue
            title = clean_text(block["text"])
            if not title or len(title) > 220:
                continue
            model_id = match_model(title, source)
            if not model_id:
                continue
            nearby = blocks[index + 1:index + 6]
            published_at = next(
                (find_date(item.get("attrs", {}).get("datetime")) or find_date(item["text"])
                 for item in nearby if find_date(item.get("attrs", {}).get("datetime")) or find_date(item["text"])),
                None,
            )
            article_url = valid_article_url(block["attrs"]["href"], source["url"])
            if article_url and (is_release_candidate(title, published_at) or (source.get("allowNamedVersion") and published_at and re.search(r"^\s*(?:version|v|niji)\s*v?\d+(?:\.\d+)*\b", title, re.I))):
                candidates.append({
                    "title": title, "summary": "", "url": article_url,
                    "publishedAt": published_at, "modelId": model_id,
                })

    candidates.extend(jsonld_items(page, source))
    return dedupe_candidates(candidates)


def zhipu_research_items(blocks: list[dict], source: dict) -> list[dict]:
    """Only real official research/news links, without English release-keyword bias.

    Index timestamps are discovery context, not verified publication dates.
    A link with an exact model headline is still worth an article probe even
    when the index has no date. Never manufacture a URL from a model name.
    """
    results = []
    for block in blocks:
        if block["tag"] != "a":
            continue
        url = valid_article_url(block["attrs"].get("href", ""), source["url"])
        parts = urlsplit(url)
        if (parts.hostname != "www.zhipuai.cn" or parts.username or parts.password
                or parts.port not in (None, 443)
                or not re.fullmatch(r"/(?:zh|en)/(?:news|research)/\d+/?", parts.path)):
            continue
        headings = list(dict.fromkeys(
            clean_text(b["text"]) for b in blocks
            if b["tag"] in {"h1","h2","h3","h4","h5","h6"}
            and block["sequence"] < b["sequence"] < block.get("endSequence", block["sequence"]+1)
            and re.match(r"^GLM[- ]\d+(?:\.\d+)*(?![\d.])", b["text"], re.I)))
        if len(headings) > 1:
            continue
        title = headings[0] if headings else clean_text(block["text"])
        # Non-heading links may contain their own leading category/date.
        if not headings:
            title = re.sub(r"^(?:(?:基座模型|Foundation Model|Agent|多模态|Multimodal AI)\s*)?(?:20\d{2}[./-]\d{1,2}[./-]\d{1,2}\s*)?", "", title, flags=re.I)
        if (not re.match(r"^GLM[- ]\d+(?:\.\d+)*(?![\d.])", title, re.I)
                or len(title)>220 or non_release_title(title)):
            continue
        family = match_model(title, source)
        if not family:
            continue
        results.append({"title": title, "articleTitle": title, "summary": "",
                        "url": url, "publishedAt": None, "modelId": family,
                        "updateType":"model-card"})
    return dedupe_candidates(results)


def niji_release_items(blocks: list[dict], source: dict) -> list[dict]:
    """Only accept dedicated numbered Niji release article links, not tutorials."""
    results = []
    for block in blocks:
        if block["tag"] != "a":
            continue
        url = valid_article_url(block["attrs"].get("href", ""), source["url"])
        parts = urlsplit(url)
        match = re.fullmatch(r"/(?:zh/|ja/|ko/|en/)?blog/niji-v?(\d+(?:\.\d+)*)(?:/)?", parts.path, re.I)
        if not match or parts.hostname not in {"nijijourney.com", "www.nijijourney.com"}:
            continue
        version = match.group(1)
        title = clean_text(block["text"])
        if not re.search(rf"(?<![A-Za-z0-9])niji\s*v?{re.escape(version)}(?![A-Za-z0-9.])", title, re.I):
            continue
        headings = [b["text"] for b in blocks if b["tag"] in {"h1", "h2", "h3", "h4"}
                    and block["sequence"] < b["sequence"] < block.get("endSequence", block["sequence"] + 1)
                    and re.search(rf"(?<![A-Za-z0-9])niji\s*v?{re.escape(version)}(?![A-Za-z0-9.])", b["text"], re.I)]
        article_title = headings[0] if len(set(headings)) == 1 else title if len(title) <= 120 and not headings else None
        results.append({"title": f"Niji {version} 官方发布公告", "summary": title[:520],
                        "url": url, "publishedAt": None, "modelId": "midjourney",
                        **({"articleTitle": article_title} if article_title else {})})
    return dedupe_candidates(results)


def precise_feed_timestamp(value):
    """Only publisher-supplied clock seconds and explicit timezone qualify."""
    raw = str(value or "").strip()
    if not re.search(r"\d{2}:\d{2}:\d{2}", raw):
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = email.utils.parsedate_to_datetime(raw)
        except (ValueError, TypeError, OverflowError):
            return None
    if parsed is None or parsed.tzinfo is None or parsed.utcoffset() is None:
        return None
    return parsed.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00","Z")


def rss_items(body: bytes, source: dict) -> list[dict]:
    root = ET.fromstring(body)
    if local_name(root.tag) not in {"rss", "feed", "rdf"}:
        raise ValueError("Expected RSS or Atom feed, received a different XML document")
    entries = [node for node in root.iter() if local_name(node.tag) in {"item", "entry"}]
    results = []
    for entry in entries[:MAX_ITEMS_PER_SOURCE]:
        title = clean_text(child_text(entry, {"title"}))
        if not title:
            continue
        summary = clean_text(child_text(entry, {"description", "summary", "content", "encoded"}))
        model_id = match_model(title, source) or (None if source.get("titleModelOnly") else match_model(title + " " + summary, source))
        raw_published = child_text(entry, {"pubdate", "published"})
        explicit_published = parse_date(raw_published)
        precise_published = precise_feed_timestamp(raw_published)
        published = explicit_published or parse_date(child_text(entry, {"date", "created", "updated"}))
        url = entry_link(entry)
        model_release = model_id and is_release_candidate(title, published, source.get("allowVersionOnly", False))
        product = source.get("allowProductAnnouncements") and published and re.search(
            r"\b(?:introducing|launch(?:ing|es)?|release(?:d)?|availability|pricing|subscription|credits|access|upgrade|update(?:s|d)?|new feature|now available)\b",
            title, re.I
        ) and urlsplit(url).scheme == "https" and urlsplit(url).hostname in source.get("announcementHosts", [])
        # Marketing headlines may leave the model to the summary; the article body decides.
        candidate = not model_release and not product and explicit_published and any(
            re.search(pattern, title + " " + summary) for pattern in (source.get("bodyLaunchNames") or {}).values())
        if not model_release and not product and not candidate:
            continue
        results.append({
            "title": title, "summary": summary, "url": url,
            "publishedAt": published, "modelId": model_id if model_release else None,
            **({"publicationDateKind": "feed-published"} if explicit_published else {}),
            **({"preciseFeedPublishedAt": precise_published} if precise_published and precise_published == explicit_published else {}),
            **({"updateType": "product-announcement"} if not model_release else {}),
            **({"bodyLaunchCandidate": True} if candidate else {}),
        })
    return results


def markdown_news_items(page: str, source: dict) -> list[dict]:
    """Read dated announcement bullets from a named section in an official Markdown page."""
    section_name = re.escape(source.get("section", "News"))
    section = re.search(rf"^#+\s+{section_name}\s*$([\s\S]*?)(?=^#{{1,6}}\s|\Z)", page, flags=re.I | re.M)
    if not section:
        return []
    results = []
    for line in section.group(1).splitlines():
        bullet = re.match(r"^\s*[-*+]\s+(.+)$", line)
        if not bullet:
            continue
        raw = bullet.group(1).strip()
        links = re.findall(r"\[([^\]]+)\]\((https?://[^)]+)\)", raw)
        plain = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", raw)
        plain = plain.replace("**", "").replace("`", "")
        title = clean_text(plain)
        published = find_date(title)
        model_id = match_model(title, source)
        if not model_id or not published or not is_release_candidate(title, published, True):
            continue
        summary = re.sub(r"^20\d{2}[年./-]\s*\d{1,2}[月./-]\s*\d{1,2}日?\s*[:：-]?\s*", "", title)
        results.append({
            "title": title[:220], "summary": summary[:520],
            "url": links[0][1] if links else source["url"],
            "publishedAt": published, "modelId": model_id,
        })
    return dedupe_candidates(results)


