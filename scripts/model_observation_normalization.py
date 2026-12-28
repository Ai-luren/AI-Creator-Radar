"""Pure model observation normalization and merge rules; no network or persistence."""
from __future__ import annotations

import email.utils
import hashlib
import html
import re
from datetime import datetime, timezone
from urllib.parse import urljoin, urlsplit, urlunsplit, parse_qsl, urlencode

PRE_RELEASE_TERMS = (
    "coming soon", "available soon", "waitlist", "pre-register",
    "join the waitlist", "即将开放", "即将上线", "即将发布", "发布预告",
    "开放预约", "开启预约", "预约体验", "候补名单", "内测招募",
)
TEST_VERSION = re.compile(r"(?:[a-z]+-)?v?\d+(?:\.\d+)+[-.]?(?:alpha|beta|rc|dev|nightly|canary|pre)(?:[-.]?\d+)*$", re.I)


def clean_text(value: str) -> str:
    value = re.sub(r"<[^>]+>", " ", value or "")
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def normalize_url(url: str) -> str:
    if not url:
        return ""
    parts = urlsplit(url.strip())
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
             if not k.lower().startswith("utm_") and k.lower() not in {"fbclid", "gclid", "ref"}]
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(),
                       parts.path or "/", urlencode(query), ""))


def parse_date(value: str | None) -> str | None:
    if not value:
        return None
    raw = html.unescape(str(value)).strip()
    iso = raw.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(iso)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except ValueError:
        pass

    chinese = re.search(r"(20\d{2})[年./-]\s*(\d{1,2})[月./-]\s*(\d{1,2})日?", raw)
    if chinese:
        year, month, day = map(int, chinese.groups())
        try:
            return datetime(year, month, day, tzinfo=timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        except ValueError:
            return None

    for fmt in ("%B %d, %Y", "%b %d, %Y", "%d %B %Y", "%d %b %Y",
                "%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d", "%m/%d/%Y"):
        try:
            parsed = datetime.strptime(raw[:40], fmt).replace(tzinfo=timezone.utc)
            return parsed.isoformat(timespec="seconds").replace("+00:00", "Z")
        except ValueError:
            continue
    try:
        parsed = email.utils.parsedate_to_datetime(raw)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except (TypeError, ValueError, OverflowError):
        return None


def find_date(value: str | None) -> str | None:
    if not value:
        return None
    raw = str(value)
    candidates = [
        r"20\d{2}[年./-]\s*\d{1,2}[月./-]\s*\d{1,2}日?",
        r"\d{1,2}/\d{1,2}/20\d{2}",
        r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+20\d{2}",
        r"\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+20\d{2}",
    ]
    direct = parse_date(raw)
    if direct:
        return direct
    for pattern in candidates:
        match = re.search(pattern, raw, flags=re.I)
        if match:
            parsed = parse_date(match.group(0))
            if parsed:
                return parsed
    return None


def match_model(text: str, source: dict) -> str | None:
    haystack = text.casefold()
    for model_id, terms in source.get("modelMatches", {}).items():
        for term in terms:
            if term.startswith("re:"):
                if re.search(term[3:], text, flags=re.I):
                    return model_id
            elif term.casefold() in haystack:
                return model_id
    return None



def make_item(raw: dict, source: dict, models: dict, now_iso: str, observed_upper_bound=None) -> dict:
    model_id = None if raw.get("updateType") == "product-announcement" else raw.get("modelId") or match_model(raw["title"] + " " + raw.get("summary", ""), source)
    model = models.get(model_id, {})
    url = normalize_url(urljoin(source["url"], raw.get("url") or source["url"]))
    identity = url if url != normalize_url(source["url"]) else source["id"] + "|" + raw["title"].casefold()
    # Shared announcements can contain different model families. Preserve each family.
    if model_id:
        identity += "|" + model_id
    stable_id = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:18]
    version = None
    version_pattern = source.get("versionPatterns", {}).get(model_id)
    if version_pattern:
        version_match = re.search(version_pattern, raw["title"] + " " + raw.get("summary", ""), flags=re.I)
        if version_match:
            version = clean_text(version_match.group(1))
    update_type = raw.get("updateType") or source.get("updateType", "release")
    title_lower = raw["title"].casefold()
    if update_type in {"release", "model-release", "model-card"} and any(term in title_lower for term in PRE_RELEASE_TERMS):
        update_type = "announcement"
    return {
        "id": stable_id,
        "modelId": model_id,
        "modelName": model.get("name") or source.get("vendor") or source["name"],
        "vendor": model.get("vendor") or source.get("vendor") or source["name"],
        "category": model.get("category") or source.get("category") or "video",
        "title": clean_text(raw["title"]),
        "summary": clean_text(raw.get("summary", ""))[:520],
        "url": url,
        "publishedAt": raw.get("publishedAt"),
        "discoveredAt": now_iso,
        "firstSeenAt": now_iso,
        "lastSeenAt": now_iso,
        "sourceId": source["id"],
        "sourceName": source["name"],
        "official": bool(source.get("official", True)),
        "updateType": update_type,
        "modelVersion": version,
        **({"publicationDateKind": raw["publicationDateKind"], "publicationObservedAt": now_iso}
           if raw.get("publicationDateKind") else {}),
        **({"listingPublishedAt": raw["listingPublishedAt"]} if raw.get("listingPublishedAt") else {}),
        **({"launchModelNames": raw["launchModelNames"], "launchStatement": raw["launchStatement"]}
           if raw.get("launchModelNames") and raw.get("launchStatement") else {}),
        **({"preciseFeedPublishedAt":raw["preciseFeedPublishedAt"],
            "feedTimestampFirstObservedBy":observed_upper_bound}
           if observed_upper_bound and raw.get("publicationDateKind")=="feed-published"
           and raw.get("preciseFeedPublishedAt") and raw["preciseFeedPublishedAt"]==raw.get("publishedAt") else {}),
    }


def is_test_version(item: dict) -> bool:
    """A title that is only a test build number, such as 0.181.0-alpha.32. News about a preview model is not one."""
    return bool(TEST_VERSION.match(str(item.get("title") or "").strip()))


def update_identity(item: dict) -> tuple:
    url = normalize_url(item.get("url") or "")
    title = " ".join(str(item.get("title") or "").casefold().split())
    published = str(item.get("publishedAt") or "")[:10]
    return (item.get("modelId"), url, title, published)


def merge_item(old: dict, new: dict) -> dict:
    merged = dict(old)
    last_seen = new.get("lastSeenAt") or new.get("discoveredAt") or old.get("lastSeenAt") or old.get("discoveredAt")
    discovered = [value for value in (old.get("discoveredAt"), new.get("discoveredAt")) if value]
    if last_seen:
        merged["lastSeenAt"] = last_seen
    if discovered:
        merged["discoveredAt"] = min(discovered)
    first_seen = [value for value in (old.get("firstSeenAt"), new.get("firstSeenAt"), *discovered) if value]
    if first_seen:
        merged["firstSeenAt"] = min(first_seen)
    if (new.get("publicationDateKind") in {"article-explicit-date", "article-published-metadata"} and new.get("sourceId") == old.get("sourceId")
            and new.get("publishedAt") and new.get("publishedAt") != old.get("publishedAt")):
        previous = [*old.get("previousSourceDates", []), old.get("publishedAt"), new.get("listingPublishedAt")]
        merged["previousSourceDates"] = list(dict.fromkeys(d for d in previous if d and d != new["publishedAt"]))
        merged["publishedAt"] = new["publishedAt"]
    if not merged.get("publishedAt") and new.get("publishedAt"):
        merged["publishedAt"] = new["publishedAt"]
    if new.get("listingPublishedAt") and old.get("sourceId") == new.get("sourceId"):
        merged["listingPublishedAt"] = new["listingPublishedAt"]
    if (new.get("publicationDateKind") and old.get("sourceId") == new.get("sourceId")
            and merged.get("publishedAt") == new.get("publishedAt")):
        merged["publicationDateKind"] = new["publicationDateKind"]
        merged["publicationObservedAt"] = new["publicationObservedAt"]
    # This measurement is separate from canonical publication dates. A later
    # conflicting clock must not silently preserve an apparently fast sample.
    if old.get("sourceId")==new.get("sourceId"):
        a=old.get("preciseFeedPublishedAt")
        b=new.get("preciseFeedPublishedAt")
        if a and b and a!=b:
            merged["feedTimestampConflict"]=True
        if merged.get("publicationDateKind")!="feed-published" or (
                a and merged.get("publishedAt")!=a):
            merged.pop("preciseFeedPublishedAt",None)
            merged.pop("feedTimestampFirstObservedBy",None)
        if (b and new.get("feedTimestampFirstObservedBy") and
                merged.get("publicationDateKind")=="feed-published" and
                merged.get("publishedAt")==b and not merged.get("feedTimestampConflict")):
            prior=merged.get("feedTimestampFirstObservedBy") if merged.get("preciseFeedPublishedAt")==b else None
            merged["preciseFeedPublishedAt"]=b
            merged["feedTimestampFirstObservedBy"]=min(x for x in (prior,new["feedTimestampFirstObservedBy"]) if x)
    if len(new.get("summary", "")) > len(old.get("summary", "")):
        merged["summary"] = new["summary"]
    if new.get("modelVersion"):
        merged["modelVersion"] = new["modelVersion"]
    existing_sources = old.get("sourceNames")
    if not isinstance(existing_sources, list):
        existing_sources = [old.get("sourceName", "")]
    sources = list(dict.fromkeys(existing_sources + [new.get("sourceName", "")]))
    merged["sourceNames"] = [value for value in sources if value]
    return merged


