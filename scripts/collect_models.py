#!/usr/bin/env python3
"""Collect official model-release updates without LLM APIs or third-party packages."""
from __future__ import annotations

import argparse
import concurrent.futures
import email.utils
import hashlib
import html
import json
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit, parse_qsl, urlencode

try:
    from scripts.plan_refresh import model_check_stamps
except ModuleNotFoundError:
    from plan_refresh import model_check_stamps

try:
    from scripts.model_observation_normalization import (
        PRE_RELEASE_TERMS,
        clean_text,
        normalize_url,
        parse_date,
        find_date,
        match_model,
        make_item,
        update_identity,
        merge_item,
    )
except ModuleNotFoundError:
    from model_observation_normalization import (
        PRE_RELEASE_TERMS,
        clean_text,
        normalize_url,
        parse_date,
        find_date,
        match_model,
        make_item,
        update_identity,
        merge_item,
    )

try:
    from scripts.model_release_evidence import titled_names
except ModuleNotFoundError:
    from model_release_evidence import titled_names

try:
    from scripts.model_source_parsers import (
        MAX_ITEMS_PER_SOURCE,
        RELEASE_TERMS,
        VERSION_RE,
        local_name,
        child_text,
        entry_link,
        BlockParser,
        walk_jsonld,
        jsonld_items,
        non_release_title,
        title_identity,
        compact_heading,
        exact_article_heading,
        ArticleMetaParser,
        article_publication_date,
        published_metadata_date,
        article_meta_date,
        markdown_release_entries,
        is_release_candidate,
        find_date_near_title,
        valid_article_url,
        find_related_url,
        dedupe_candidates,
        model_card_items,
        dated_heading_items,
        markdown_dated_model_items,
        markdown_dated_card_items,
        version_document_items,
        markdown_dated_release_headings,
        version_document_json_items,
        jsonld_article,
        hunyuan_research_items,
        release_topic_items,
        html_page_items,
        zhipu_research_items,
        niji_release_items,
        precise_feed_timestamp,
        rss_items,
        markdown_news_items,
    )
except ModuleNotFoundError:
    from model_source_parsers import (
        MAX_ITEMS_PER_SOURCE,
        RELEASE_TERMS,
        VERSION_RE,
        local_name,
        child_text,
        entry_link,
        BlockParser,
        walk_jsonld,
        jsonld_items,
        non_release_title,
        title_identity,
        compact_heading,
        exact_article_heading,
        ArticleMetaParser,
        article_publication_date,
        published_metadata_date,
        article_meta_date,
        markdown_release_entries,
        is_release_candidate,
        find_date_near_title,
        valid_article_url,
        find_related_url,
        dedupe_candidates,
        model_card_items,
        dated_heading_items,
        markdown_dated_model_items,
        markdown_dated_card_items,
        version_document_items,
        markdown_dated_release_headings,
        version_document_json_items,
        jsonld_article,
        hunyuan_research_items,
        release_topic_items,
        html_page_items,
        zhipu_research_items,
        niji_release_items,
        precise_feed_timestamp,
        rss_items,
        markdown_news_items,
    )

try:
    from scripts.model_source_policy import (
        FEED_CACHE_MAX_AGE,
        feed_cache_key,
        valid_feed_validator,
        feed_items_hash,
        reusable_feed_cache,
        access_fault_domain,
        access_fault_code,
        access_retry_at,
        retryable_source_error,
    )
except ModuleNotFoundError:
    from model_source_policy import (
        FEED_CACHE_MAX_AGE,
        feed_cache_key,
        valid_feed_validator,
        feed_items_hash,
        reusable_feed_cache,
        access_fault_domain,
        access_fault_code,
        access_retry_at,
        retryable_source_error,
    )

try:
    from scripts.snapshot_io import load_json, write_json
except ModuleNotFoundError:
    from snapshot_io import load_json, write_json

ROOT = Path(__file__).resolve().parents[1]
CONFIG_FILE = ROOT / "config" / "model-sources.json"
MODELS_FILE = ROOT / "site" / "data" / "models.json"
SEEDS_FILE = ROOT / "config" / "model-family-seeds.json"
UPDATES_FILE = ROOT / "site" / "data" / "model-updates.json"
STATUS_FILE = ROOT / "site" / "data" / "model-monitor-status.json"
STATE_FILE = ROOT / "site" / "data" / "model-monitor-state.json"
MAX_BYTES = 6 * 1024 * 1024
RETENTION_DAYS = 730
USER_AGENT = "AI-Creator-Radar/2.0 (+https://github.com/Ai-luren/AI-Creator-Radar)"

class SameHostRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        old, new = urlsplit(req.full_url), urlsplit(newurl)
        if new.scheme != "https" or new.hostname != old.hostname or new.port not in (None, 443) or new.username or new.password:
            raise urllib.error.HTTPError(req.full_url, code, "Cross-host article redirect rejected", headers, fp)
        # Python < 3.11 does not follow 308 (e.g. openai.com adding a trailing slash).
        return super().redirect_request(req, fp, 307 if code == 308 else code, msg, headers, newurl)

    http_error_308 = urllib.request.HTTPRedirectHandler.http_error_302


def parts_for_leading_date(url):
    return urlsplit(url).hostname in {"www.anthropic.com", "anthropic.com", "z.ai", "www.zhipuai.cn", "sand.ai", "www.sand.ai"}


class ArticleDateProbeCache:
    """Share identical in-flight probes within one collection run only."""
    def __init__(self):
        self.lock = threading.Lock()
        self.probes = {}
        self.requests = 0
        self.reused = 0

    def get(self, key, fetch):
        with self.lock:
            future = self.probes.get(key)
            owner = future is None
            if owner:
                future = concurrent.futures.Future()
                self.probes[key] = future
                self.requests += 1
            else:
                self.reused += 1
        if not owner:
            return future.result()
        try:
            value = fetch()
            future.set_result(value)
            return value
        except BaseException as exc:
            future.set_exception(exc)
            raise
        finally:
            # Do not retain an unsuccessful probe; a later source can retry.
            with self.lock:
                if not future.done() or future.exception() is not None or future.result() is None:
                    self.probes.pop(key, None)


def probe_article_date(url, title):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
        with urllib.request.build_opener(SameHostRedirect()).open(req, timeout=12) as response:
            raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            return None
        page = raw.decode("utf-8", errors="replace")
        stamp = article_publication_date(page, title, leading_date=parts_for_leading_date(url),
                                         publisher_host=urlsplit(url).hostname)
        # The article's own labelled "Published" field is structured, like JSON-LD datePublished.
        if stamp and stamp[:10] in {published_metadata_date(page), article_meta_date(page, urlsplit(url).hostname)}:
            return stamp, "article-published-metadata"
        return stamp
    except (OSError, ValueError, TypeError):
        return None


def enrich_article_dates(source, items, article_cache=None):
    if not source.get("articleDateCheck"):
        return items
    allowed = set(source.get("articleHosts", [])) | {urlsplit(source["url"]).hostname}
    selected, seen, same_url = [], set(), {}
    for item in items:
        url = normalize_url(item.get("url") or "")
        if url in seen:
            # Listing pages repeat one article in several cards with neighbouring dates;
            # the article's own date applies to every card.
            same_url.setdefault(url, []).append(item)
            continue
        parts = urlsplit(url)
        if (url == normalize_url(source["url"]) or not parts.path.strip("/")
                or parts.scheme != "https" or parts.hostname not in allowed
                or parts.username or parts.password or parts.port not in (None, 443)
                or non_release_title(item.get("title")) or len(selected) >= 5):
            continue
        seen.add(url)
        selected.append((item, url))

    def probe(pair):
        item, url = pair
        title = item.get("articleTitle") or item["title"]
        stamp = (article_cache.get((url, title), lambda: probe_article_date(url, title))
                 if article_cache is not None else probe_article_date(url, title))
        kind = "article-explicit-date"
        if isinstance(stamp, tuple):
            stamp, kind = stamp
        if stamp:
            for card in [item, *same_url.get(url, [])]:
                if card is not item and card.get("title") != item.get("title"):
                    continue
                listing = card.get("publishedAt")
                if listing and listing[:10] != stamp[:10]:
                    card["listingPublishedAt"] = listing
                card["publishedAt"] = stamp
                card["publicationDateKind"] = kind

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(probe, selected))
    return items


# A launch article whose headline names a programme, not the model ("Introducing OpenAI
# Voyager"), still counts when its body states plainly which model ships.
BODY_LAUNCH_FORMS = (
    r"\bthe first model we(?:'|’)re (?:making available|releasing|launching)(?:\s+(?:through|via|in|on|with)\s+[^.,;]{{1,60}})?\s+is\s+(?P<name>{n})",
    r"(?P<name>{n}),?[^.;]{{0,80}}?\bis the first (?:model )?we(?:'|’)re making available",
    r"\b(?:today|now),?\s+(?:we(?:'|’)re|we are|[A-Z]\w+ is)\s+(?:releasing|launching|introducing|announcing)\s+(?P<name>{n})\b(?:\s+and\s+(?P<second>{n})\b)?",
)


def body_launch_statement(page, name_pattern):
    """The model(s) named by an explicit first-release sentence, with that sentence; else None.

    Every launch sentence in the article must name the same set of models."""
    text = re.sub(r"<script\b.*?</script>|<style\b.*?</style>|<nav\b.*?</nav>|<footer\b.*?</footer>", " ", page or "", flags=re.I | re.S)
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text)))
    found = {}
    for form in BODY_LAUNCH_FORMS:
        for match in re.finditer(form.format(n=name_pattern), text, re.I):
            names = [clean_text(value).rstrip(".,") for value in match.groupdict().values() if value]
            start = max(text.rfind(". ", 0, match.start()) + 1, match.start() - 60)
            end = text.find(". ", match.end())
            identity = frozenset(re.sub(r"[\s_\-‐‑]+", "", name.casefold()) for name in names)
            found.setdefault(identity, (names, text[start:end + 1 if end >= 0 else None].strip()[:300]))
    return next(iter(found.values())) if len(found) == 1 else None


def probe_body_launch(url, name_pattern):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
        with urllib.request.build_opener(SameHostRedirect()).open(req, timeout=12) as response:
            raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            return None
        return body_launch_statement(raw.decode("utf-8", errors="replace"), name_pattern)
    except (OSError, ValueError, TypeError):
        return None


def enrich_body_launches(source, items, now=None):
    """Turn a dated official launch announcement into a model candidate only on an explicit body statement."""
    patterns = source.get("bodyLaunchNames") or {}
    if not patterns:
        return items
    today = (now or datetime.now(timezone.utc)).date()
    hosts = set(source.get("announcementHosts", []))
    checked = 0
    for item in items:
        url = normalize_url(item.get("url") or "")
        parts = urlsplit(url)
        published = parse_date(item.get("publishedAt"))
        if (item.get("updateType") != "product-announcement" or item.get("publicationDateKind") != "feed-published"
                or not published or not (item.get("bodyLaunchCandidate")
                                         or re.match(r"(?:introducing|announcing)\s", str(item.get("title") or ""), re.I))
                or parts.scheme != "https" or parts.hostname not in hosts or not parts.path.strip("/")
                or not today - timedelta(days=29) <= date.fromisoformat(published[:10]) <= today or checked >= 5):
            continue
        checked += 1
        for family, pattern in patterns.items():
            statement = probe_body_launch(url, pattern)
            if statement:
                item.pop("updateType", None)
                item.pop("bodyLaunchCandidate", None)
                item.update({"modelId": family, "launchModelNames": statement[0], "launchStatement": statement[1]})
                break
    # Articles read only because their summary names a model are dropped unless the body announces it.
    return [item for item in items if not item.get("bodyLaunchCandidate")]


def jsonld_article_items(page, source):
    """Listing of official articles whose own JSON-LD carries headline and datePublished."""
    paths = list(dict.fromkeys(re.findall(source["articlePath"], page)))[:5]
    items = []
    for path in paths:
        url = urljoin(source["url"], path)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
            with urllib.request.build_opener(SameHostRedirect()).open(req, timeout=12) as response:
                raw = response.read(MAX_BYTES + 1)
        except OSError:
            continue
        if len(raw) > MAX_BYTES:
            continue
        item = jsonld_article(raw.decode("utf-8", errors="replace"), source)
        if item:
            # One article may launch models of two families ("Muse Video 2 and Muse Image 2").
            families = [f for f in source.get("launchTitles", {}) if titled_names(item["title"], source, f)]
            items += [{**item, "url": url, "modelId": f} for f in families] or [{**item, "url": url}]
    if not paths:
        raise ValueError("Expected article links in the official listing")
    return items


def source_coverage(sources: list, models: dict) -> dict:
    configured = {key for source in sources if source.get("active")
                  for key in source.get("modelMatches", {})}
    return {
        "catalogFamilies": len(models),
        "configuredFamilies": len(configured & set(models)),
        "unmappedFamilyIds": sorted(configured - set(models)),
        "unmonitoredFamilyIds": sorted(set(models) - configured),
    }



def effective_coverage(entries, models):
    """Separate transport success from matched catalog families and recent dated candidates."""
    successful = [e for e in entries if not e.get("error")]
    matched = [e for e in successful if e.get("matchedModelFamilyIds")]
    actual = set().union(*(set(e.get("matchedModelFamilyIds", [])) for e in matched))
    recent = set().union(*(set(e.get("recentDatedModelFamilyIds", [])) for e in matched))
    return {"reachableSources": len(successful), "matchingModelSources": len(matched),
            "recentDatedModelSources": sum(bool(e.get("recentDatedModelFamilyIds")) for e in matched),
            "distinctMatchingEndpoints": len({e.get("effectiveUrl") for e in matched if e.get("effectiveUrl")}),
            "matchedFamilies": len(actual & set(models)), "recentDatedFamilies": len(recent & set(models)),
            "unmatchedFamilies": sorted(set(models) - actual),
            "fallbackSources": sum(e.get("primaryDegraded") is True and not e.get("error") for e in successful)}


def apply_recent_model_versions(models: dict, items: list[dict], now: datetime) -> list[str]:
    """Apply only explicitly configured, dated version announcements from the last 4 days."""
    cutoff = now - timedelta(days=4)
    changed = []
    dated = sorted(items, key=lambda item: item.get("publishedAt") or "")
    for item in dated:
        if item.get("official") is False or item.get("updateType") in {"product-release", "announcement", "model-card"}:
            continue
        model_id = item.get("modelId")
        model = models.get(model_id)
        if not model and model_id:
            # Family consolidation keeps old collector IDs on versions so existing
            # source configuration continues to update the right family.
            model = next((candidate for candidate in models.values()
                          if model_id in candidate.get("legacyIds", [])), None)
        version = item.get("modelVersion")
        published = find_date(item.get("publishedAt"))
        if not model or not version or not published:
            continue
        published_dt = datetime.fromisoformat(published.replace("Z", "+00:00"))
        if published_dt < cutoff or published_dt > now:
            continue
        previous_dt = find_date(model.get("versionUpdatedAt"))
        if previous_dt and published_dt < datetime.fromisoformat(previous_dt.replace("Z", "+00:00")):
            continue
        structured = model.setdefault("versions", [])
        current = next((entry for entry in structured
                        if entry.get("name") == version or entry.get("id") == re.sub(r"[^a-z0-9]+", "-", version.lower()).strip("-")), None)
        if current and (current.get("releaseEvidence") or current.get("releaseDate")):
            # Never overwrite an existing publication date or reviewed evidence.
            # Conflicting source announcements remain visible in the discovery stream.
            continue
        if not current:
            version_id = re.sub(r"[^a-z0-9]+", "-", version.lower()).strip("-")
            current = {"id": version_id, "name": version, "legacyIds": [],
                       "leaderboardAliases": [], "status": "官方发布"}
            structured.append(current)
        current["releaseDate"] = published
        current["releaseUrl"] = item.get("url")
        current["status"] = "官方来源自动收录 · 待复核"
        if model_id and model_id not in current.setdefault("legacyIds", []):
            current["legacyIds"].append(model_id)
        model["version"] = " / ".join(dict.fromkeys(
            entry.get("name", "") for entry in structured if entry.get("name")))
        model["versionUpdatedAt"] = published
        model["versionSourceUrl"] = item.get("url")
        changed.append(f"{model_id} → {version}")
    return changed


def release_topic_index_items(page, source):
    """The newest official release posts of a forum category; each post names its own models."""
    urls = list(dict.fromkeys(re.findall(source["articlePath"], page)))[:3]
    if not urls:
        raise ValueError("Expected release posts in the official listing")
    items, failures = [], 0
    for url in urls:
        url = urljoin(source["url"], url)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
            with urllib.request.build_opener(SameHostRedirect()).open(req, timeout=12) as response:
                raw = response.read(MAX_BYTES + 1)
        except OSError:
            failures += 1
            continue
        if len(raw) <= MAX_BYTES:
            items += [{**item, "url": url} for item in release_topic_items(raw.decode("utf-8", errors="replace"), source)]
    if failures == len(urls):
        raise ValueError("No release post could be read")
    return items


def fetch_source_once(source: dict, article_cache=None, conditional=None) -> tuple[dict, list[dict], str | None]:
    # conditional is supplied only by the production collector, not independent diagnostics.
    cache = None
    if conditional:
        cache = reusable_feed_cache(source, conditional.get("entry"), conditional["now"], conditional["revision"])
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8",
    }
    if cache:
        headers["If-None-Match"] = cache["etag"]
    payload = None
    if source.get("postJson") is not None:
        payload = json.dumps(source["postJson"]).encode("utf-8")
        headers.update({"Content-Type": "application/json", "Accept": "application/json",
                        "Accept-Language": source.get("acceptLanguage", "zh")})
    request = urllib.request.Request(source["url"], data=payload, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=source.get('requestTimeoutSeconds', 24)) as response:
            body = response.read(MAX_BYTES + 1)
            content_type = response.headers.get("Content-Type", "")
            etag = response.headers.get("ETag", "")
        if len(body) > MAX_BYTES:
            raise ValueError("Source exceeds 6 MB safety limit")
        source_type = source.get("type", "html").lower()
        if source_type == "rss":
            items = rss_items(body, source)
        else:
            charset = "utf-8"
            match = re.search(r"charset=([\w-]+)", content_type, flags=re.I)
            if match:
                charset = match.group(1)
            try:
                page = body.decode(charset, errors="replace")
            except LookupError:
                page = body.decode("utf-8", errors="replace")
            required_text = source.get("requiredText")
            if required_text and not re.search(required_text, page, flags=re.I):
                raise ValueError("Expected model text is absent; the official page may be client-rendered or changed")
            if source_type == "markdown-dated-models":
                if not re.search(r"(?m)^\*\*20\d{2}-\d{2}-\d{2}\*\*\s*$", page):
                    raise ValueError("Expected explicit Markdown date sections")
                items = markdown_dated_model_items(page, source)
            elif source_type == "markdown-dated-cards":
                items = markdown_dated_card_items(page, source)
            elif source_type == "markdown-dated-release-headings":
                items = markdown_dated_release_headings(page, source)
            elif source_type == "version-document-json":
                items = version_document_json_items(page, source)
            elif source_type == "markdown-release-entries":
                items = markdown_release_entries(page, source)
            elif source_type == "jsonld-article-index":
                items = jsonld_article_items(page, source)
            elif source_type == "release-topic-index":
                items = release_topic_index_items(page, source)
            elif source_type == "hunyuan-research-json":
                items = hunyuan_research_items(page, source)
            else:
                items = markdown_news_items(page, source) if source_type == "markdown-news" else html_page_items(page, source)
        items = enrich_article_dates(source, items, article_cache)
        items = enrich_body_launches(source, items)
        effective = source
        if (conditional and source_type == "rss" and not source.get("articleDateCheck")
                and valid_feed_validator(etag)):
            effective = {**source, "_feedCache": {
                "key":feed_cache_key(source, conditional["revision"]), "etag":etag,
                "downloadedAt":conditional["now"].isoformat(timespec="seconds"),
                "items":items, "itemsHash":feed_items_hash(items)}}
        return effective, items, None
    except Exception as exc:
        if isinstance(exc, urllib.error.HTTPError) and exc.code == 304 and cache:
            # The same validated representation is still current. Never fabricate
            # dates or infer missing entries from the merged cross-source archive.
            exc.close()
            return {**source, "_feedCache":cache, "_notModified":True}, cache["items"], None
        error = f"{type(exc).__name__}: {str(exc)[:220]}"
        if isinstance(exc, urllib.error.HTTPError) and exc.code == 429 and exc.headers:
            retry = str(exc.headers.get("Retry-After", "")).strip()
            if retry and len(retry) <= 80 and not re.search(r"[\r\n]", retry):
                error += "; Retry-After: " + retry
        return source, [], error


def fetch_source(source: dict, prior=None, now=None, article_cache=None, feed_state=None, parser_revision=None) -> tuple[dict, list[dict], str | None]:
    """Back off a repeatedly blocked endpoint without suppressing its independent fallback."""
    now = now or datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds")
    fingerprint = hashlib.sha256(json.dumps(source, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    previous = (prior or {}) if (prior or {}).get("sourceConfigHash") == fingerprint else {}
    old_attempts = {a["url"]: a for a in previous.get("attempts", []) if isinstance(a, dict) and a.get("url")}
    attempts = []
    blocked = {}
    for old in old_attempts.values():
        if old.get("skipReason") or not access_fault_code(old.get("error")):
            continue
        try:
            retry = datetime.fromisoformat(old.get("nextAttemptAt", "").replace("Z", "+00:00"))
            domain = access_fault_domain(old["url"])
            if retry > now and (domain not in blocked or retry > blocked[domain][0]):
                blocked[domain] = (retry, old)
        except (ValueError, TypeError, AttributeError):
            pass
    primary_url = source["url"]
    endpoints = [{"url": primary_url}]
    endpoints.extend({"url": url} for url in source.get("fallbackUrls", []))
    endpoints.extend(source.get("fallbackEndpoints", []))
    endpoints = list({e["url"]: e for e in endpoints}.values())[:5]
    last_error = None
    empty = None
    requested = False
    for endpoint_config in endpoints:
        endpoint = {**source, **endpoint_config}
        url = endpoint["url"]
        old = old_attempts.get(url, {})
        domain = access_fault_domain(url)
        if domain in blocked:
            until, cause = blocked[domain]
            if cause["url"] == url:
                attempts.append({**cause, "deferred": True})
            else:
                attempts.append({"url": url, "deferred": True, "skipReason": "access-domain-cooldown",
                                 "blockedByUrl": cause["url"], "checkedAt": old.get("checkedAt"),
                                 "itemCount": old.get("itemCount"), "error": old.get("error"),
                                 "nextAttemptAt": until.isoformat(timespec="seconds")})
            last_error = cause["error"]
            continue
        try:
            retry = datetime.fromisoformat(old.get("nextAttemptAt", "").replace("Z", "+00:00"))
            if old.get("error") and now < retry <= now + timedelta(hours=8):
                attempts.append({**old, "deferred": True})
                last_error = old["error"]
                continue
        except (ValueError, TypeError, AttributeError):
            pass
        requested = True
        max_attempts = source.get('maxTransientAttempts', 2)
        for attempt in range(max_attempts):
            conditional = ({"entry":feed_state, "now":now, "revision":parser_revision}
                           if parser_revision else None)
            if conditional:
                fetched_endpoint, items, error = fetch_source_once(endpoint, article_cache, conditional)
            else:
                fetched_endpoint, items, error = (fetch_source_once(endpoint, article_cache) if article_cache is not None
                                                  else fetch_source_once(endpoint))
            record = {"url": url, "error": error, "itemCount": len(items) if error is None else None,
                      "checkedAt": stamp, "deferred": False}
            if fetched_endpoint.get("_notModified"):
                record["httpNotModified"] = True
            if fetched_endpoint.get("_feedCache"):
                record["representationFetchedAt"] = fetched_endpoint["_feedCache"]["downloadedAt"]
            # Access denial and missing routes need a different source, not immediate repeated requests.
            if error and re.search(r"HTTP Error (?:403|404)\b", error):
                count = old.get("hardFailures", 0)
                count = count if type(count) is int and 0 <= count <= 10000 else 0
                count += 1
                record.update(hardFailures=count, nextAttemptAt=(now + timedelta(minutes=min(480, 60 * 2 ** min(count - 1, 3)))).isoformat(timespec="seconds"))
            code = access_fault_code(error)
            if code:
                minimum = now + timedelta(hours=6 if code == 429 else 1)
                if record.get("nextAttemptAt"):
                    minimum = max(minimum, datetime.fromisoformat(record["nextAttemptAt"]))
                retry = access_retry_at(error, now, minimum)
                record["nextAttemptAt"] = retry.isoformat(timespec="seconds")
                blocked[domain] = (retry, record)
            attempts.append(record)
            if error is None:
                result = {**endpoint, **({"_feedCache":fetched_endpoint["_feedCache"]} if fetched_endpoint.get("_feedCache") else {}),
                          "primaryUrl": primary_url, "attempts": attempts,
                          "primaryDegraded": url != primary_url, "sourceConfigHash": fingerprint}
                if items or not source.get("fallbackOnZeroMatch"):
                    return result, items, None
                empty = empty or result
                break
            last_error = error
            if attempt + 1 >= max_attempts or not retryable_source_error(error):
                break
            time.sleep(2)
    if empty:
        return {**empty, "attempts": attempts}, [], None
    return {**source, "primaryUrl": primary_url, "attempts": attempts,
            "sourceConfigHash": fingerprint, "sourceDeferred": not requested}, [], last_error


def isolated_source_worker():
    """No data writes: parent owns all persistence and may terminate this process."""
    payload = json.load(sys.stdin)
    source = payload["source"]
    result = fetch_source(source, payload.get("prior"), datetime.fromisoformat(payload["now"]),
                          ArticleDateProbeCache(), payload.get("feedState"), payload.get("parserRevision"))
    print(json.dumps(result, ensure_ascii=False))
    return 0


def fetch_with_hard_deadline(source, prior, now, article_cache, feed_state, parser_revision, runner=subprocess.run):
    budget = source.get("hardDeadlineSeconds")
    if budget is None:
        return fetch_source(source, prior, now, article_cache, feed_state, parser_revision)
    if type(budget) is not int or not 1 <= budget <= 120:
        raise ValueError("Invalid per-source hard deadline")
    payload = {"source":source,"prior":prior,"now":now.isoformat(),
               "feedState":feed_state,"parserRevision":parser_revision}
    error = None
    try:
        result = runner([sys.executable, str(Path(__file__).resolve()), "--isolated-source-worker"],
                        input=json.dumps(payload, ensure_ascii=False), text=True,
                        capture_output=True, check=True, timeout=budget)
        effective, items, failure = json.loads(result.stdout)
        if not isinstance(effective, dict) or effective.get("id") != source["id"] or not isinstance(items,list):
            raise ValueError("Invalid isolated source result")
        return effective, items, failure
    except subprocess.TimeoutExpired:
        # Socket timeouts are not wall-clock limits (DNS, TLS and slow reads).
        # subprocess.run kills and reaps the worker on timeout, including its threads.
        error = f"SourceDeadlineExceeded: hard wall-clock budget {budget}s"
    except (subprocess.SubprocessError, OSError, ValueError, TypeError) as exc:
        error = f"IsolatedSourceError: {type(exc).__name__}"
    fingerprint = hashlib.sha256(json.dumps(source, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return {**source, "primaryUrl":source["url"], "sourceConfigHash":fingerprint,
            "attempts":[{"url":source["url"],"error":error,"itemCount":None,
                         "checkedAt":now.isoformat(timespec="seconds"),"deferred":False,
                         "scope":"source-hard-deadline","budgetSeconds":budget}],
            "sourceDeferred":False}, [], error


def parser_cache_revision(directory=None):
    """Invalidate cached representations when any parsing dependency changes."""
    directory = Path(directory) if directory is not None else Path(__file__).resolve().parent
    digest = hashlib.sha256()
    for name in ("collect_models.py", "model_source_parsers.py",
                 "model_observation_normalization.py", "model_source_policy.py"):
        digest.update(name.encode("utf-8") + b"\x00")
        digest.update(hashlib.sha256((directory / name).read_bytes()).digest())
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description="Collect official model version announcements.")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and report without writing JSON.")
    parser.add_argument("--source", help="Only check a source by ID.")
    parser.add_argument("--report", type=Path, help="Write a local JSON diagnostic report; requires --dry-run.")
    args = parser.parse_args()
    if args.report and not args.dry_run:
        parser.error("--report requires --dry-run")

    sources = load_json(CONFIG_FILE, [])
    active = [source for source in sources if source.get("active") and source.get("url")]
    if args.source:
        active = [source for source in active if source.get("id") == args.source]
        if not active:
            parser.error(f"Unknown or inactive source: {args.source}")

    models_list = load_json(MODELS_FILE, [])
    # Seed families are created in models.json only once a release of theirs is verified.
    models = {model["id"]: model for model in [*load_json(SEEDS_FILE, []), *models_list] if model.get("id")}
    previous_updates = load_json(UPDATES_FILE, {"items": []})
    previous_status = load_json(STATUS_FILE, {"sources": []})
    old_status = {entry.get("id"): entry for entry in previous_status.get("sources", [])}
    previous_state = load_json(STATE_FILE, {})
    feed_state = previous_state.get("conditionalFeedCache", {}) if isinstance(previous_state, dict) else {}
    if not isinstance(feed_state, dict):
        feed_state = {}
    parser_revision = None if args.dry_run else parser_cache_revision()
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat(timespec="seconds").replace("+00:00", "Z")

    fetched = []
    article_cache = ArticleDateProbeCache()
    started = time.monotonic()
    def timed_source(source):
        begin = time.monotonic()
        result = fetch_with_hard_deadline(source, None if args.dry_run else old_status.get(source["id"]), now, article_cache,
                                         feed_state.get(source["id"]), parser_revision)
        return result, round(time.monotonic() - begin, 3)

    durations = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(8, max(1, len(active)))) as pool:
        futures = [pool.submit(timed_source, source) for source in active]
        for future in concurrent.futures.as_completed(futures):
            result, seconds = future.result()
            fetched.append(result)
            durations.append({"id":result[0]["id"],"seconds":seconds,"attempts":len(result[0].get("attempts", []))})
    print("Model collector timing:", json.dumps({
        "wallSeconds":round(time.monotonic()-started, 3),
        "articleProbeRequests":article_cache.requests,
        "articleProbeReused":article_cache.reused,
        "conditionalFeed304":sum(a.get("httpNotModified", False) for s, _, _ in fetched for a in s.get("attempts", [])),
        "sources":sorted(durations, key=lambda row:(-row["seconds"],row["id"]))
    }), flush=True)

    # All source reads have completed; this is a conservative observation
    # upper bound, unlike the historical batch-start firstSeenAt.
    observed_upper_bound = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00","Z")
    by_id = {}
    for item in previous_updates.get("items", []):
        if item.get("id"):
            by_id[item["id"]] = item
    existing_keys = {update_identity(item): key for key, item in by_id.items()}
    status_entries = []
    success_count = 0
    new_count = 0
    new_recent = 0
    new_undated = 0
    new_historical = 0
    new_future = 0

    for source, raw_items, error in sorted(fetched, key=lambda value: value[0]["name"]):
        old = old_status.get(source["id"], {})
        if error is None:
            success_count += 1
            incoming = [make_item(item, source, models, now_iso, observed_upper_bound) for item in raw_items]
            for item in incoming:
                key = update_identity(item)
                item_id = existing_keys.get(key) or item["id"]
                if item_id in by_id and update_identity(by_id[item_id])[:3] != key[:3]:
                    # A single URL can be a rolling page; do not merge unrelated entries.
                    item_id = hashlib.sha256(repr(key).encode("utf-8")).hexdigest()[:18]
                if item_id in by_id:
                    by_id[item_id] = merge_item(by_id[item_id], item)
                else:
                    item["id"] = item_id
                    by_id[item_id] = item
                    new_count += 1
                    published = parse_date(item.get("publishedAt"))
                    if not published:
                        new_undated += 1
                    else:
                        dt = datetime.fromisoformat(published.replace("Z", "+00:00"))
                        if dt.date() > now.date():
                            new_future += 1
                        elif dt.date() >= (now - timedelta(days=29)).date():
                            new_recent += 1
                        else:
                            new_historical += 1
                existing_keys[key] = item_id
            matched_ids = sorted({i["modelId"] for i in incoming if i.get("modelId") in models})
            recent_ids = sorted({i["modelId"] for i in incoming if i.get("modelId") in models
                                 and i.get("publishedAt") and (now - timedelta(days=29)).date().isoformat()
                                 <= i["publishedAt"][:10] <= now.date().isoformat()})
            status_entries.append({
                "matchedModelFamilyIds": matched_ids, "recentDatedModelFamilyIds": recent_ids,
                "publicationObservations": [{k: i.get(k) for k in ("modelId", "url", "title", "publishedAt")}
                                            for i in incoming if i.get("modelId") in models and i.get("publishedAt")
                                            and (now - timedelta(days=45)).date().isoformat() <= i["publishedAt"][:10] <= now.date().isoformat()],
                "primaryDegraded": source.get("primaryDegraded", False),
                "id": source["id"], "name": source["name"], "type": source.get("type", "html"),
                "url": source.get("primaryUrl", source["url"]), "effectiveUrl": source["url"],
                "attempts": source.get("attempts", []), "sourceConfigHash": source.get("sourceConfigHash"),
                "deferred": False, "active": True, "official": bool(source.get("official", True)),
                "checkedAt": now_iso, "lastSuccessAt": now_iso, "itemCount": len(incoming),
                "latestItemAt": max((item.get("publishedAt") or "" for item in incoming), default="") or old.get("latestItemAt"),
                "resultStatus": "matched" if incoming else "zero-match",
                "lastMatchAt": now_iso if incoming else old.get("lastMatchAt") or (old.get("lastSuccessAt") if old.get("itemCount") else None),
                "error": None,
            })
        else:
            status_entries.append({
                "id": source["id"], "name": source["name"], "type": source.get("type", "html"),
                "url": source.get("primaryUrl", source["url"]), "effectiveUrl": None,
                "attempts": source.get("attempts", []), "sourceConfigHash": source.get("sourceConfigHash"),
                "deferred": bool(source.get("sourceDeferred")), "active": True, "official": bool(source.get("official", True)),
                "checkedAt": old.get("checkedAt") if source.get("sourceDeferred") else now_iso, "lastSuccessAt": old.get("lastSuccessAt"),
                "itemCount": old.get("itemCount", 0), "latestItemAt": old.get("latestItemAt"),
                "resultStatus": "failed",
                "lastMatchAt": old.get("lastMatchAt") or (old.get("lastSuccessAt") if old.get("itemCount") else None),
                "error": error,
            })

    cutoff = now - timedelta(days=RETENTION_DAYS)
    retained = []
    for item in by_id.values():
        published = find_date(item.get("publishedAt")) or find_date(item.get("discoveredAt"))
        if published and datetime.fromisoformat(published.replace("Z", "+00:00")) < cutoff:
            continue
        retained.append(item)
    retained.sort(key=lambda item: item.get("publishedAt") or item.get("discoveredAt") or "", reverse=True)
    retained = retained[:1000]

    recent_incoming = [item for source_entry in status_entries
                       for item in by_id.values()
                       if item.get("sourceId") == source_entry["id"] and item.get("lastSeenAt") == now_iso]
    # Automatic discoveries are not reviewed release evidence. Keep the canonical
    # version registry untouched; publish candidates via the pending discovery stream.
    version_changes = []
    status = {
        **model_check_stamps(previous_status, now_iso, success_count, len(active)),
        "zeroMatchSources": sum(e.get("resultStatus") == "zero-match" for e in status_entries),
        "coverage": source_coverage(sources, models),
        "effectiveCoverage": effective_coverage(status_entries, models),
        "checkedAt": now_iso, "totalSources": len(active), "successSources": success_count,
        "failedSources": len(active) - success_count,
        "deferredSources": sum(bool(e.get("deferred")) for e in status_entries),
        "attemptedFailedSources": sum(bool(e.get("error")) and not e.get("deferred") for e in status_entries), "newUpdates": new_count,
        "newRecentDated": new_recent, "newUndated": new_undated, "newHistorical": new_historical, "newFutureDated": new_future,
        "sources": status_entries,
    }
    updates = {"generatedAt": now_iso, "items": retained}
    print(f"Model monitor: {success_count}/{len(active)} official sources OK; "
          f"{new_count} new items; {len(retained)} retained.")
    print(f"New candidates by source date: recent={new_recent}, undated={new_undated}, historical={new_historical}, future={new_future}.")
    coverage = status["coverage"]
    print(f"Source coverage: {coverage['configuredFamilies']}/{coverage['catalogFamilies']} canonical families; {len(coverage['unmappedFamilyIds'])} unmapped IDs.")
    print("Effective model coverage:", json.dumps(status["effectiveCoverage"], ensure_ascii=False, sort_keys=True))
    if version_changes:
        print("Model versions updated from recent official sources: " + ", ".join(version_changes))
    for entry in status_entries:
        label = "WARN" if entry["error"] or entry.get("resultStatus") == "zero-match" else "OK"
        print(f"[{label}] {entry['name']}: {entry['itemCount']} matched updates"
              + (f" — {entry['error']}" if entry["error"] else " — no matching items; parser and source need review" if entry.get("resultStatus") == "zero-match" else ""))
        if entry.get("error") or entry.get("resultStatus") == "zero-match" or entry.get("primaryDegraded"):
            print("  Endpoint attempts:", json.dumps(entry.get("attempts", []), ensure_ascii=False))

    if args.source and not args.dry_run:
        parser.error("--source requires --dry-run; partial writes would replace full monitor status")
    if args.report:
        write_json(args.report, {"status": status, "items": retained})
        # Run the independent sample audit on the actual diagnostic snapshot.
        # It never injects benchmark URLs into discovery or mutates canonical data.
        if not args.source and (ROOT / "config/release-recall-benchmark.json").is_file():
            try:
                from scripts.collect_release_recall import assess
            except ModuleNotFoundError:
                from collect_release_recall import assess
            sample = load_json(ROOT / "config/release-recall-benchmark.json", {})
            digest = load_json(ROOT / "site/data/model-releases-30d.json", {})
            result = assess(sample, retained, status, digest, now.date())
            print("Release sample recall:", json.dumps(result["allSample"], ensure_ascii=False))
            for row in result["events"]:
                print(f"[RECALL] {row['id']}: {row['outcome']}; dates={row['actualDates']}; canonical={row['canonicalComplete']}")
    if not args.dry_run:
        if success_count:
            write_json(UPDATES_FILE, updates)
        else:
            print("All model sources failed; retaining the last model-updates snapshot unchanged.")
        write_json(STATUS_FILE, status)
        write_json(STATE_FILE, {"checkedAt": now_iso, "sourceIds": [s["id"] for s in active],
                               "conditionalFeedCache": {s["id"]:s["_feedCache"] for s, _, error in fetched
                                                        if error is None and s.get("_feedCache")}})
    return 0


if __name__ == "__main__":
    sys.exit(isolated_source_worker() if sys.argv[1:] == ["--isolated-source-worker"] else main())
