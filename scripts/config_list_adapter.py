"""Configuration-driven list adapters (inspired by AIHOT web_list/json_list).

Adding an ordinary public list page or JSON API becomes a reviewed config
entry instead of a new hand-written parser. Pure functions: input is an
already-fetched page or decoded JSON plus the source spec; no network access.

Selectors are deliberately small: a compound simple selector made of an
optional tag, any number of `.class` tokens and `[attr=value]` / `[attr^=value]`
filters, e.g. `a[href^=/blog/]` or `li.news-item`. No combinators, no
JavaScript execution: content that only appears after client rendering cannot
be produced by a selector and must use another source.
"""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

MAX_ITEMS = 60
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
SKIP = {"script", "style", "noscript", "template", "svg"}
SELECTOR_RE = re.compile(r"^([a-z][a-z0-9-]*)?((?:\.[A-Za-z0-9_:-]+)*)((?:\[[a-zA-Z-]+\^?=[^\]]+\])*)$")
ATTR_RE = re.compile(r"\[([a-zA-Z-]+)(\^?=)([^\]]+)\]")
PROMO_RE = re.compile(r"折扣|优惠|黑五|积分|会员促销|\b(?:pricing|discount|coupon|black friday|giveaway|contest|sale)\b", re.I)
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


class Node:
    __slots__ = ("tag", "attrs", "children", "parent")

    def __init__(self, tag, attrs, parent):
        self.tag, self.attrs, self.children, self.parent = tag, attrs, [], parent

    def text(self):
        out = []
        for child in self.children:
            out.append(child if isinstance(child, str) else child.text())
        return " ".join(" ".join(out).split())

    def walk(self):
        for child in self.children:
            if isinstance(child, Node):
                yield child
                yield from child.walk()


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root", {}, None)
        self.cur = self.root
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if self.skip or tag in SKIP:
            self.skip += tag not in VOID
            return
        node = Node(tag, {k.lower(): (v or "") for k, v in attrs}, self.cur)
        self.cur.children.append(node)
        if tag not in VOID:
            self.cur = node

    def handle_endtag(self, tag):
        if self.skip:
            self.skip -= 1
            return
        node = self.cur
        while node is not self.root and node.tag != tag:
            node = node.parent
        if node is not self.root:
            self.cur = node.parent

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.cur.children.append(data)


def compile_selector(value: str):
    value = (value or "").strip()
    match = SELECTOR_RE.match(value)
    if not value or not match:
        raise ValueError("Unsupported selector: " + value)
    tag, classes, attrs = match.groups()
    return (tag, [c for c in classes.split(".") if c], ATTR_RE.findall(attrs))


def matches(node: Node, selector) -> bool:
    tag, classes, attrs = selector
    if tag and node.tag != tag:
        return False
    tokens = node.attrs.get("class", "").split()
    if any(c not in tokens for c in classes):
        return False
    for name, op, expected in attrs:
        actual = node.attrs.get(name.lower())
        if actual is None or (actual != expected if op == "=" else not actual.startswith(expected)):
            return False
    return True


def compile_selectors(value: str):
    """Comma-separated alternatives in priority order: the first that matches wins."""
    return [compile_selector(part) for part in (value or "").split(",")]


def first(node: Node, selectors, include_self=True):
    for selector in selectors if isinstance(selectors, list) else [selectors]:
        if include_self and matches(node, selector):
            return node
        found = next((n for n in node.walk() if matches(n, selector)), None)
        if found is not None:
            return found
    return None


def parse_day(value: str, offset_hours: float = 8.0) -> str | None:
    """Return a publisher calendar day; reject partial dates and versions."""
    raw = " ".join(str(value or "").split())
    if not raw:
        return None
    iso = re.match(r"(20\d{2}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?", raw)
    try:
        if iso:
            day, clock, zone = iso.groups()
            if not clock:
                return datetime.strptime(day, "%Y-%m-%d").date().isoformat()
            stamp = datetime.fromisoformat((day + "T" + clock + (zone or "")).replace("Z", "+00:00"))
            if stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=timezone(timedelta(hours=offset_hours)))
            # Calendar day in the publisher's configured zone.
            return stamp.astimezone(timezone(timedelta(hours=offset_hours))).date().isoformat()
        zh = re.search(r"(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日", raw)
        if zh:
            return datetime(*map(int, zh.groups())).date().isoformat()
        en = re.search(r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(20\d{2})\b", raw)
        if en and en.group(1)[:3].lower() in MONTHS:
            return datetime(int(en.group(3)), MONTHS.index(en.group(1)[:3].lower()) + 1, int(en.group(2))).date().isoformat()
    except ValueError:
        return None
    return None


def header_month_day(text: str, now: datetime | None) -> str | None:
    """Group headings such as `12月18·周五` carry no year: take the latest past year."""
    full = parse_day(text)
    if full:
        return full
    match = re.search(r"(\d{1,2})月\s*(\d{1,2})", text or "")
    if not match or now is None:
        return None
    try:
        day = datetime(now.year, int(match.group(1)), int(match.group(2))).date()
        if day > (now + timedelta(days=1)).date():
            day = datetime(now.year - 1, int(match.group(1)), int(match.group(2))).date()
        return day.isoformat()
    except ValueError:
        return None


def node_day(node: Node | None, offset: float) -> str | None:
    if node is None:
        return None
    for key in ("datetime", "content", "title"):
        day = parse_day(node.attrs.get(key, ""), offset)
        if day:
            return day
    return parse_day(node.text(), offset)


def allowed_url(url: str, spec: dict) -> bool:
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password or parts.port not in (None, 443):
        return False
    prefixes = spec["listConfig"].get("allowUrlPrefixes") or []
    if not prefixes:
        return parts.hostname == urlsplit(spec["url"]).hostname
    # Prefixes end at a path boundary so https://x.com/ cannot admit https://x.com.evil/.
    return any(url.startswith(p) and (p.endswith(("/", "?", "=")) or url[len(p):len(p) + 1] in ("", "/", "?")) for p in prefixes)


def classify(title: str) -> str:
    if re.search(r"\b(?:now supports|adds?|upgrades?|improve\w*|update[sd]?)\b|升级|优化|新增", title, re.I):
        return "product-improvement"
    if re.search(r"\b(?:is (?:here|live|now available)|now available|launch\w*|introduc\w*)\b|上线|发布|推出|接入", title, re.I):
        return "product-update"
    return "product-update"


def entry(spec: dict, title: str, url: str, day: str, summary: str = "") -> tuple[str, dict]:
    claim = "external-product-report" if spec.get("role") == "discovery" else "first-party-product-changelog"
    pattern = spec["listConfig"].get("modelIntegrationPattern")
    kind = "model-integration" if pattern and re.search(pattern, title, re.I) else classify(title)
    value = {"featureName": title, "featureUrl": url, "sourceUrl": url, "updateType": kind,
             "productArea": spec["listConfig"].get("productArea", ""), "publisherLabel": spec["listConfig"].get("label", "List"),
             "category": "app", "claimType": claim, "publisherCalendarDay": day, "extractionMethod": "config-list-v1"}
    if summary:
        value["_summaryBody"] = summary[:600]
    return hashlib.sha256((day + "|" + url).encode()).hexdigest(), value


def keep(title: str, day: str | None, now: datetime | None, spec: dict) -> bool:
    cfg = spec["listConfig"]
    if not day or not 4 <= len(title) <= 200 or PROMO_RE.search(title):
        return False
    if cfg.get("titleAllowPattern") and not re.search(cfg["titleAllowPattern"], title, re.I):
        return False
    if cfg.get("titleDenyPattern") and re.search(cfg["titleDenyPattern"], title, re.I):
        return False
    if now is not None:
        max_age = int(spec["listConfig"].get("maxAgeDays", 120))
        parsed = datetime.strptime(day, "%Y-%m-%d").date()
        if parsed > (now + timedelta(days=1)).date() or parsed < (now - timedelta(days=max_age)).date():
            return False
    return True


def parse_web_list(page: str, spec: dict, now: datetime | None = None) -> dict:
    cfg = spec["listConfig"]
    item_sel = compile_selector(cfg["itemSelector"])
    link_sel = compile_selectors(cfg.get("linkSelector") or "a")
    title_sel = compile_selectors(cfg["titleSelector"]) if cfg.get("titleSelector") else None
    date_sel = compile_selectors(cfg.get("publishedAtSelector") or "time")
    summary_sel = compile_selectors(cfg["summarySelector"]) if cfg.get("summarySelector") else None
    offset = float(cfg.get("publishedAtUtcOffset", 8))
    base = cfg.get("baseUrl") or spec["url"]
    builder = TreeBuilder()
    builder.feed(page)
    builder.close()
    header_sel = compile_selectors(cfg["dateHeaderSelector"]) if cfg.get("dateHeaderSelector") else None
    rows = {}
    header_day = None
    for item in builder.root.walk():
        if header_sel and any(matches(item, h) for h in header_sel):
            header_day = header_month_day(item.text(), now)
            continue
        if not matches(item, item_sel):
            continue
        link = first(item, link_sel)
        if link is None or not link.attrs.get("href"):
            continue
        url = urljoin(base, link.attrs["href"]).split("#", 1)[0]
        if not allowed_url(url, spec) or url.rstrip("/") == spec["url"].rstrip("/"):
            continue
        title_node = first(item, title_sel) if title_sel else next((n for n in item.walk() if n.tag in {"h1", "h2", "h3", "h4"}), link)
        title = title_node.text() if title_node is not None else ""
        day = node_day(first(item, date_sel), offset) or header_day
        if not keep(title, day, now, spec):
            continue
        summary = first(item, summary_sel, False).text() if summary_sel and first(item, summary_sel, False) else ""
        key, value = entry(spec, title, url, day, summary)
        rows.setdefault(key, value)
        if len(rows) >= MAX_ITEMS:
            break
    if not rows:
        raise ValueError("No configured list items matched; check selectors against the raw server response")
    return rows


def path_get(value, path: str):
    for part in [p for p in (path or "").split(".") if p]:
        if isinstance(value, dict):
            value = value.get(part)
        elif isinstance(value, list) and part.isdigit() and int(part) < len(value):
            value = value[int(part)]
        else:
            return None
    return value


def parse_json_list(payload, spec: dict, now: datetime | None = None) -> dict:
    cfg = spec["listConfig"]
    items = path_get(payload, cfg.get("itemsPath", "")) if cfg.get("itemsPath") else payload
    if not isinstance(items, list):
        raise ValueError("itemsPath did not resolve to an array: " + str(cfg.get("itemsPath")))
    offset = float(cfg.get("publishedAtUtcOffset", 8))
    rows = {}
    for item in items[:200]:
        title = next((" ".join(str(v).split()) for v in (path_get(item, p) for p in cfg.get("titlePaths", ["title"])) if v), "")
        template = cfg.get("urlTemplate", "{raw:url}")
        url = re.sub(r"\{raw:([^}]+)\}", lambda m: str(path_get(item, m.group(1)) or ""), template)
        raw_date = path_get(item, cfg.get("publishedAtPath", "published_at"))
        unit = cfg.get("publishedAtUnit")
        if unit in {"epoch_s", "epoch_ms"} and isinstance(raw_date, (int, float)):
            seconds = raw_date / (1000 if unit == "epoch_ms" else 1)
            raw_date = datetime.fromtimestamp(seconds, timezone.utc).isoformat()
        day = parse_day(str(raw_date or ""), offset)
        if not allowed_url(url, spec) or not keep(title, day, now, spec):
            continue
        summary = next((str(v) for v in (path_get(item, p) for p in cfg.get("summaryPaths", [])) if v), "")
        key, value = entry(spec, title, url, day, summary)
        rows.setdefault(key, value)
        if len(rows) >= MAX_ITEMS:
            break
    if not rows:
        raise ValueError("No JSON list items mapped; check titlePaths/urlTemplate/publishedAtPath")
    return rows


def validate_list_spec(spec: dict) -> None:
    """Reviewed-config gate used by the collector and tests."""
    cfg = spec.get("listConfig")
    if not isinstance(cfg, dict) or cfg.get("parseMode") not in {"html", "json"}:
        raise ValueError("config-list source needs listConfig.parseMode html|json")
    parts = urlsplit(spec.get("url", ""))
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password or parts.query and "token" in parts.query.lower():
        raise ValueError("config-list URL must be a credential-free https URL")
    for prefix in cfg.get("allowUrlPrefixes") or []:
        if not prefix.startswith("https://") or not urlsplit(prefix).hostname:
            raise ValueError("allowUrlPrefixes must be https URLs")
        # First-party lists only claim their own site; discovery lists may point to originals.
        if spec.get("role") != "discovery" and urlsplit(prefix).hostname != parts.hostname:
            raise ValueError("first-party allowUrlPrefixes must stay on the list host")
    for key in ("titleAllowPattern", "titleDenyPattern", "modelIntegrationPattern"):
        if cfg.get(key):
            re.compile(cfg[key])
    if cfg["parseMode"] == "html":
        compile_selector(cfg.get("itemSelector", ""))
        for key in ("linkSelector", "titleSelector", "publishedAtSelector", "summarySelector", "dateHeaderSelector"):
            if cfg.get(key):
                compile_selectors(cfg[key])
