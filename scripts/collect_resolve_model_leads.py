#!/usr/bin/env python3
"""Recover first-party publication candidates from external leads, never promote them to releases."""
from __future__ import annotations
import argparse
import concurrent.futures
import hashlib
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

try:
    from scripts.collect_models import (BlockParser, MAX_BYTES, USER_AGENT, SameHostRedirect,
        article_publication_date, title_identity, compact_heading, match_model, non_release_title, is_release_candidate, write_json, parts_for_leading_date,
        access_fault_domain, access_fault_code, access_retry_at)
    from scripts.collect_cross_platform import article_url
    from scripts.collect_release_recall import url_key, article_day_stamp
    from scripts.collect_source_search import augment_discovery
except ModuleNotFoundError:
    from collect_models import (BlockParser, MAX_BYTES, USER_AGENT, SameHostRedirect,
        article_publication_date, title_identity, compact_heading, match_model, non_release_title, is_release_candidate, write_json, parts_for_leading_date,
        access_fault_domain, access_fault_code, access_retry_at)
    from collect_cross_platform import article_url
    from collect_release_recall import url_key, article_day_stamp
    from collect_source_search import augment_discovery

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/data/lead-resolution.json"
MAX_PROBES = 12
RESOLVER_REVISION = 5
CATEGORY = {"video", "image", "llm", "music", "tts", "audio", "3d"}


def title_agrees(actual, expected):
    if title_identity(actual) == title_identity(expected) or compact_heading(actual) == compact_heading(expected):
        return True
    # Structured dataset model names may be shorter than the publisher headline.
    # Boundary protection prevents matching GPT-6.2 against GPT-6.2.1.
    if len(expected) > 100 or not re.search(r"\d", expected):
        return False
    parts = re.split(r"[\s_-]+", expected.strip())
    pattern = r"(?<![\w.])" + r"[\s_-]*".join(re.escape(p) for p in parts) + r"(?![\w.]|[-_]\w|\s+(?:turbo|flash|pro|lite|mini|ultra|plus|max|preview|thinking|live|fast|medical)\b)"
    return bool(re.search(pattern, actual, re.I))


def source_families(url, title, sources):
    host = urlsplit(url).hostname
    families = set()
    for s in sources:
        if s.get("active") is not True or s.get("official") is not True:
            continue
        endpoints = [s["url"], *s.get("fallbackUrls", []),
                     *(e["url"] for e in s.get("fallbackEndpoints", []))]
        hosts = {urlsplit(u).hostname for u in endpoints} | set(s.get("articleHosts", [])) | set(s.get("announcementHosts", []))
        if host in hosts:
            found = match_model(title, s)
            if found:
                families.add(found)
    return families


def explicit_body_release(blocks, title, family, heading_title=None):
    """Return exact present-day launch wording from the matched introduction."""
    names = {v.get("name", "") for v in family.get("versions", [])}
    names = sorted((name for name in names if name and re.search(r"\d", name)
                    and title_agrees(title, name)), key=len, reverse=True)
    if not names:
        return False
    name = names[0]
    model_pattern = r"[\s_-]+".join(re.escape(p) for p in re.split(r"[\s_-]+", name))
    vendor_pattern = re.escape(family["vendor"])
    heading = next((b["sequence"] for b in blocks if b["tag"] == "h1" and b["text"] == (heading_title or title)), None)
    if heading is None:
        return False
    paragraphs = [b["text"] for b in blocks if b["tag"] == "p" and heading < b["sequence"] <= heading + 80][:8]
    pattern = (r"(?:^|[.!?]\s+)Today,\s+(?:" + vendor_pattern + r"\s+(?:is releasing|has released|is launching|has launched|introduces)|we\s+(?:are releasing|have released|are launching|have launched|introduce))\s+"
               + model_pattern + r"(?=\s*[,.;:!?—–]|\s*$)")
    for paragraph in paragraphs:
        match = re.search(pattern, paragraph, re.I)
        if match:
            return {"modelName": name, "statement": match.group(0).lstrip(".!? ")}
    return None


def sand_graphic_heading_title(page, url, headings, titles):
    """Sand.ai renders the model mark as an image inside the article H1.

    Require one real heading, a publisher document title whose descriptive
    suffix exactly matches that heading, and an independently matching lead.
    The caller must also verify a present-day launch in the article body.
    """
    parts = urlsplit(url)
    if parts.hostname not in {"sand.ai", "www.sand.ai"} or not parts.path.startswith("/blog/") or len(headings) != 1:
        return None

    class DocumentTitleParser(BlockParser):
        CAPTURE = BlockParser.CAPTURE | {"title"}

        def __init__(self):
            super().__init__()
            self.meta_titles = []

        def handle_starttag(self, tag, attrs):
            super().handle_starttag(tag, attrs)
            attrs = dict(attrs)
            if tag == "meta" and attrs.get("property", "").lower() == "og:title" and attrs.get("content"):
                self.meta_titles.append(attrs["content"])

    parser = DocumentTitleParser()
    parser.feed(page)
    parser.close()
    candidates = []
    for raw in parser.meta_titles + [x["text"] for x in parser.blocks if x["tag"] == "title"]:
        title = re.sub(r"\s+(?:\||–|—)\s+Sand\.ai\s*$", "", raw.strip(), flags=re.I)
        prefix, sep, suffix = title.partition(":")
        if sep and prefix.strip() and compact_heading(suffix) == compact_heading(headings[0]) and any(title_agrees(title, hint) for hint in titles):
            candidates.append(title)
    distinct = {title_identity(t): t for t in candidates}
    return next(iter(distinct.values())) if len(distinct) == 1 else None


def parse_article(page, url, titles, sources, catalog, now):
    parser = BlockParser()
    parser.feed(page)
    parser.close()
    headings = [b["text"] for b in sorted(parser.blocks, key=lambda b: b["sequence"]) if b["tag"] == "h1"]
    matches = list(dict.fromkeys(t for t in headings if any(title_agrees(t, x) for x in titles)))
    graphic_heading = False
    if len(matches) == 1:
        title = matches[0]
        heading_title = title
    elif not matches:
        title = sand_graphic_heading_title(page, url, headings, titles)
        if not title:
            return {"status": "identity-unresolved"}
        heading_title = headings[0]
        graphic_heading = True
    else:
        return {"status": "identity-unresolved"}
    if non_release_title(title) or re.search(r"\b(?:partnership|case study|customer story|pricing|tutorial|guide)\b|合作伙伴|使用教程", title, re.I):
        return {"status": "not-model-announcement", "title": title}
    ids = source_families(url, title, sources) & set(catalog)
    if len(ids) != 1:
        # Record an unclassified official article without fabricating a family.
        stamp = article_publication_date(page, heading_title, leading_date=parts_for_leading_date(url), publisher_host=urlsplit(url).hostname)
        return {"status": "family-unresolved", "title": title,
                "articlePublishedAt": stamp, "possibleModelFamilyIds": sorted(ids)}
    family = catalog[ids.pop()]
    if family.get("category") not in CATEGORY:
        return {"status": "outside-model-scope", "title": title}
    stamp = article_publication_date(page, heading_title, leading_date=parts_for_leading_date(url), publisher_host=urlsplit(url).hostname)
    if not stamp:
        return {"status": "date-unresolved", "title": title, "modelId": family["id"]}
    day = article_day_stamp(stamp, url)[:10]
    if not (now - timedelta(days=45)).date().isoformat() <= day <= now.date().isoformat():
        return {"status": "outside-current-window", "title": title, "articlePublishedAt": stamp,
                "modelId": family["id"], "vendor": family["vendor"], "category": family["category"]}
    body_proof = explicit_body_release(sorted(parser.blocks, key=lambda b: b["sequence"]), title, family, heading_title)
    if (graphic_heading or not is_release_candidate(title, stamp, True)) and not body_proof:
        return {"status": "not-model-announcement", "title": title}
    result = {"status": "article-date-verified", "title": title, "modelId": family["id"],
              "vendor": family["vendor"], "category": family["category"], "articlePublishedAt": stamp}
    if graphic_heading:
        result["titleMethod"] = "publisher-document-title-plus-heading-and-launch"
    if body_proof:
        result["publisherReleaseStatement"] = {**body_proof, "calendarDay": day, "kind": "explicit-present-day-launch"}
    return result


def fetch_page(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
    with urllib.request.build_opener(SameHostRedirect()).open(request, timeout=12) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("Article exceeds size limit")
    return data.decode("utf-8", errors="replace")


def choose_article_url(task, old, config):
    """One request per article per cycle. Retry a publisher's language variant
    only after a missing heading, never after access denial or a date conflict."""
    primary = task["url"]
    key = url_key(primary)
    allowed = config["officialArticleHosts"]
    variants = [primary, *sorted(task["urls"] - {primary})]
    parts = urlsplit(primary)
    policy = config.get("articleLocaleQueries", {}).get(parts.hostname, {})
    # Configuration is publisher-specific and may only vary the known locale key.
    if policy.get("key") == "lang" and policy.get("value") in {"en", "zh"}:
        pairs = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != "lang"]
        candidate = urlunsplit((parts.scheme, parts.netloc, parts.path,
                                urlencode(pairs + [("lang", policy["value"])]), ""))
        variants.append(candidate)
    variants = list(dict.fromkeys(u for u in variants if article_url(u, allowed) and url_key(u) == key))
    last = old.get("url")
    if old.get("status") == "identity-unresolved" and len(variants) > 1:
        return variants[(variants.index(last) + 1) % len(variants)] if last in variants else variants[1]
    # Recheck the exact previously fetched representation when still allowed.
    return last if last in variants else primary


def resolve(discovery, previous, config, sources, families, now, fetcher=fetch_page):
    catalog = {m["id"]: m for m in families}
    stamp = now.isoformat(timespec="seconds")
    allowed = config["officialArticleHosts"]
    queue = {}
    for lead in discovery.get("items", []):
        for raw in lead.get("officialArticleUrls", []):
            url = article_url(raw, allowed)
            if not url:
                continue
            key = url_key(url)
            if not key:
                continue
            item = queue.setdefault(key, {"url": url, "urls": set(), "titles": set(), "leadIds": set(), "sourceIds": set(),
                                         "reportedDates": set(), "latest": ""})
            item["urls"].add(url)
            item["titles"].add(lead["title"])
            item["titles"].update(t for t in lead.get("titleHints", []) if isinstance(t, str) and t.strip())
            item["leadIds"].add(lead["id"])
            item["sourceIds"].add(lead["sourceId"])
            if lead.get("reportedAt"):
                item["reportedDates"].add(lead["reportedAt"][:10])
            item["latest"] = max(item["latest"], lead.get("reportedAt") or lead.get("firstSeenAt") or "")
    # Related URLs only affect scheduling when already present as an original
    # URL of an actual lead. They are not added as additional source evidence.
    related_counts = {}
    for lead in discovery.get("items", []):
        for candidate in lead.get("relatedArticleCandidates", []):
            key = url_key(candidate.get("url"))
            if key in queue and set(candidate.get("supportingLeadIds", [])) & queue[key]["leadIds"]:
                related_counts.setdefault(key, set()).add(lead["id"])
    previous_rows = {r["urlKey"]: r for r in previous.get("items", [])}
    # Preserve observed failures across process runs, never refresh their clocks
    # for skipped requests. A locale sibling shares the same access fault domain.
    domains = {}
    def remember_fault(domain, record):
        try:
            until = datetime.fromisoformat(str(record.get("blockedUntil") or "").replace("Z", "+00:00"))
            if until.tzinfo and until > now and access_fault_code(record.get("error")):
                prior = domains.get(domain)
                if not prior or until > prior[0]:
                    domains[domain] = (until, record)
        except (ValueError, TypeError, AttributeError):
            pass
    for domain, record in previous.get("accessFaultDomains", {}).items():
        remember_fault(domain, record)
    for old in previous_rows.values():
        if old.get("status") == "fetch-failed" and access_fault_code(old.get("error")) and old.get("url"):
            remember_fault(access_fault_domain(old["url"]), {"blockedUntil": old.get("nextAttemptAt"),
                           "error": old["error"], "sourceUrl": old["url"], "observedAt": old.get("checkedAt")})
    def due(key):
        old = previous_rows.get(key, {})
        return (not old.get("nextAttemptAt") or old["nextAttemptAt"] <= stamp
                or (old.get("status") in {"not-model-announcement", "identity-unresolved", "family-unresolved", "date-unresolved"} and old.get("resolverRevision", 0) < RESOLVER_REVISION)
                or (old.get("status") in {"identity-unresolved", "family-unresolved"}
                    and (not set(queue[key]["leadIds"]).issubset(old.get("leadIds", []))
                         or not set(queue[key]["titles"]).issubset(old.get("titleHintsChecked", [])))))
    def age_tier(key):
        # Use a verified publisher date when known; a fresh index appearance
        # cannot turn an old article into fresh news. Otherwise use the lead's
        # original report/observation solely for probe priority.
        old = previous_rows.get(key, {})
        proof = old if old.get("articlePublishedAt") else old.get("lastVerifiedObservation") or {}
        published = proof.get("articlePublishedAt")
        value = article_day_stamp(published, old["url"]) if published and old.get("url") else queue[key]["latest"] or old.get("firstAttemptAt")
        try:
            day = datetime.fromisoformat(str(value).replace("Z", "+00:00")).date()
        except (ValueError, TypeError):
            return 1
        age = ((now + timedelta(hours=8)).date() - day).days
        return 0 if 0 <= age <= 2 else 1 if 0 <= age <= 6 else 2 if 0 <= age <= 29 else 3

    tiers = {key: age_tier(key) for key in queue}
    ordered = sorted(queue, key=lambda k: (-tiers[k], k not in previous_rows, len(queue[k]["sourceIds"]), len(related_counts.get(k, ())), queue[k]["latest"]), reverse=True)
    # Historical observations remain available for date reconciliation, but
    # are not repeatedly fetched on the hot path. Unknown-date first probes
    # remain possible; they are not treated as formal releases.
    eligible = [key for key in ordered if tiers[key] < 2 and due(key)]
    priority = []
    for tier in (0, 1):
        group = [key for key in eligible if tiers[key] == tier]
        new = [key for key in group if key not in previous_rows]
        retries = sorted((key for key in group if key in previous_rows), key=lambda k: previous_rows[k].get("nextAttemptAt") or "")
        first = new[:8] + retries[:4]
        priority.extend(first + [key for key in group if key not in first])
    # Only when no fresh request is due, allow one untried 8–30 day
    # pointer. Do not periodically re-fetch older resolved or failed URLs.
    if not priority:
        priority = [key for key in ordered if tiers[key] == 2 and key not in previous_rows][:1]
    def probe(key):
        task, old = queue[key], previous_rows.get(key, {})
        request_url = choose_article_url(task, old, config)
        access_error = None
        try:
            outcome = parse_article(fetcher(request_url), request_url, sorted(task["titles"]), sources, catalog, now)
        except (OSError, ValueError, TypeError) as exc:
            outcome = {"status": "fetch-failed", "error": f"{type(exc).__name__}: {str(exc)[:180]}"}
            if access_fault_code(exc):
                access_error = exc
        state = outcome["status"]
        failures = 0 if state == "article-date-verified" else int(old.get("consecutiveUnresolved", 0)) + 1
        delay = 24 * 60 if state in {"article-date-verified", "not-model-announcement", "outside-current-window"} else min(24 * 60, 30 * 2 ** min(failures, 6))
        next_attempt = now + timedelta(minutes=delay)
        if access_error is not None:
            if access_fault_code(access_error) == 429:
                next_attempt = max(next_attempt, now + timedelta(hours=6))
            next_attempt = access_retry_at(access_error, now, next_attempt)
        row = {"id": "recovery-" + hashlib.sha256(key.encode()).hexdigest()[:20], "urlKey": key, "url": request_url,
               "leadIds": sorted(task["leadIds"]), "discoverySourceIds": sorted(task["sourceIds"]),
               "titleHintsChecked": sorted(task["titles"]), "resolverRevision": RESOLVER_REVISION,
               "reportedDates": sorted(task["reportedDates"]), "checkedAt": stamp,
               "firstAttemptAt": old.get("firstAttemptAt", stamp), "consecutiveUnresolved": failures,
               "nextAttemptAt": next_attempt.isoformat(timespec="seconds"), **outcome}
        if state == "article-date-verified":
            row["firstVerifiedAt"] = old.get("firstVerifiedAt") or (old.get("lastVerifiedObservation") or {}).get("firstVerifiedAt") or stamp
        # Preserve last confirmed observation on transient failure without claiming a new successful read.
        elif state == "fetch-failed" and (old.get("status") == "article-date-verified" or old.get("lastVerifiedObservation")):
            prior = old.get("lastVerifiedObservation") or {k: old[k] for k in ("title", "modelId", "vendor", "category", "articlePublishedAt", "firstVerifiedAt", "checkedAt")}
            if old.get("publisherReleaseStatement") and "publisherReleaseStatement" not in prior:
                prior["publisherReleaseStatement"] = old["publisherReleaseStatement"]
            row["lastVerifiedObservation"] = prior
        return key, row
    # Schedule one request per access domain in each wave. A denied domain
    # relinquishes its remaining budget to independent channels in this run.
    current = {}
    deferred = set()
    remaining = list(priority)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        while remaining and len(current) < MAX_PROBES:
            wave = []
            wave_domains = set()
            keep = []
            capacity = min(4, MAX_PROBES - len(current))
            for key in remaining:
                domain = access_fault_domain(choose_article_url(queue[key], previous_rows.get(key, {}), config))
                if domain in domains:
                    deferred.add(key)
                elif len(wave) < capacity and domain not in wave_domains:
                    wave.append(key)
                    wave_domains.add(domain)
                else:
                    keep.append(key)
            remaining = keep
            if not wave:
                break
            for key, row in pool.map(probe, wave):
                current[key] = row
                if row.get("status") == "fetch-failed" and access_fault_code(row.get("error")):
                    domain = access_fault_domain(row["url"])
                    remember_fault(domain, {"blockedUntil": row["nextAttemptAt"], "error": row["error"],
                                           "sourceUrl": row["url"], "observedAt": row["checkedAt"]})
    # Count skipped URLs even when they were not due individually.
    deferred.update(key for key in queue if key not in current and
                    access_fault_domain(choose_article_url(queue[key], previous_rows.get(key, {}), config)) in domains)
    rows = [current.get(key) or previous_rows[key] for key in ordered if key in current or key in previous_rows]
    counts = {"uniqueOfficialUrls": len(queue), "attempted": len(current), "accessDomainDeferred": len(deferred),
              "articleDateVerified": sum(r["status"] == "article-date-verified" for r in rows),
              "newlyCheckedVerified": sum(r["status"] == "article-date-verified" for r in current.values()),
              "awaitingProbe": len(queue) - len(rows),
              "unresolved": sum(r["status"] not in {"article-date-verified", "not-model-announcement", "outside-current-window"} for r in rows),
              "notAnnouncement": sum(r["status"] == "not-model-announcement" for r in rows)}
    return {"schema": "lead-resolution/v1", "checkedAt": stamp, "summary": counts, "items": rows[:500],
            "accessFaultDomains": {k: record for k, (_, record) in sorted(domains.items())},
            "deferredAccessDomainUrls": sorted(deferred)}


def candidate_rows(resolution):
    rows = []
    for row in resolution.get("items", []):
        # A failed recheck must not remove a previously proven publication-date observation.
        proof = row if row.get("status") == "article-date-verified" else row.get("lastVerifiedObservation")
        if not proof:
            continue
        rows.append({"id": row["id"], "title": proof["title"], "modelId": proof["modelId"], "vendor": proof["vendor"],
                     "category": proof["category"], "url": row["url"], "sourceId": "official-article-recovery",
                     "sourceName": "官方文章原文 · 跨平台发现", "official": True, "updateType": "model-card",
                     "summary": "已读取官方文章日期及型号标题；正式首发阶段仍待核验。",
                     "publishedAt": article_day_stamp(proof["articlePublishedAt"], row["url"]),
                     "articlePublishedAt": proof["articlePublishedAt"], "discoveredAt": proof["firstVerifiedAt"],
                     "firstSeenAt": proof["firstVerifiedAt"], "lastSeenAt": proof["checkedAt"],
                     "publicationDateKind": "article-explicit-date"})
    return rows



def reconcile_candidate_dates(updates, resolution):
    """Correct weak listing observations in derived views; do not mutate raw evidence."""
    index = {}
    for proof in candidate_rows(resolution):
        key = (proof["modelId"], url_key(proof["url"]))
        if key[1]:
            index.setdefault(key, []).append(proof)
    # Historical observations must also correct undated duplicates; otherwise a
    # rediscovered old article re-enters the rolling recent window forever.
    for row in resolution.get("items", []):
        if row.get("status") != "outside-current-window" or not row.get("articlePublishedAt") or not row.get("checkedAt"):
            continue
        article_date = article_day_stamp(row["articlePublishedAt"], row["url"])
        try:
            observed = datetime.fromisoformat(row["checkedAt"].replace("Z", "+00:00"))
            day = datetime.fromisoformat(article_date.replace("Z", "+00:00")).date()
        except (ValueError, TypeError):
            continue
        if day >= (observed - timedelta(days=45)).date():
            continue
        # Migrate older proof records that predate modelId: only same article,
        # exact normalized title, official provenance, and one unique family.
        matched = {u.get("modelId") for u in updates if u.get("official") is True and u.get("modelId")
                   and url_key(u.get("url")) == url_key(row["url"])
                   and title_identity(u.get("title") or "") == title_identity(row.get("title") or "")}
        fid = row.get("modelId") or (next(iter(matched)) if len(matched) == 1 else None)
        if not fid or matched != {fid}:
            continue
        proof = {"id": row["id"], "title": row["title"], "modelId": fid, "url": row["url"],
                 "publishedAt": article_date, "articlePublishedAt": row["articlePublishedAt"],
                 "lastSeenAt": row["checkedAt"]}
        index.setdefault((fid, url_key(row["url"])), []).append(proof)
    output = []
    corrections = []
    for original in updates:
        item = dict(original)
        key = (item.get("modelId"), url_key(item.get("url")))
        matches = [p for p in index.get(key, [])
                   if title_agrees(p["title"], item.get("title") or "") or title_agrees(item.get("title") or "", p["title"])]
        days = {p["publishedAt"][:10] for p in matches}
        current_day = str(item.get("publishedAt") or "")[:10]
        if (item.get("official") is True and len(days) == 1
                and item.get("publicationDateKind") not in {"jsonld-datePublished", "feed-published", "article-explicit-date", "article-published-metadata"}
                and current_day not in days):
            proof = matches[0]
            item["listingPublishedAt"] = item.get("publishedAt")
            item["publishedAt"] = proof["publishedAt"]
            item["publicationDateKind"] = "article-explicit-date"
            item["publicationObservedAt"] = proof["lastSeenAt"]
            item["articlePublishedAt"] = proof.get("articlePublishedAt", proof["publishedAt"])
            item["recoveryProofId"] = proof["id"]
            corrections.append({"updateId": item["id"], "previousDate": original.get("publishedAt"),
                                "articleDate": item["publishedAt"], "proofId": proof["id"]})
        output.append(item)
    return output, corrections


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--discovery", type=Path)
    parser.add_argument("--source-search", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    def read(path, default=None):
        p = ROOT / path
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default
    discovery = json.loads(args.discovery.read_text(encoding="utf-8")) if args.discovery else read("site/data/cross-platform-discovery.json", {})
    search_state = read(args.source_search, {}) if args.source_search else ({} if args.discovery else read("site/data/source-search.json", {}))
    discovery = augment_discovery(discovery, search_state)
    result = resolve(discovery, {} if args.discovery else read(OUTPUT, {}),
                     read("config/cross-platform-sources.json"), read("config/model-sources.json"),
                     read("site/data/models.json"), datetime.now(timezone.utc))
    _, corrections = reconcile_candidate_dates(read("site/data/model-updates.json", {}).get("items", []), result)
    result["candidateDateCorrections"] = corrections
    result["summary"]["weakCandidateDatesCorrected"] = len(corrections)
    print("Lead resolution:", json.dumps(result["summary"], ensure_ascii=False))
    for row in result["items"]:
        print("[PROOF]", row["url"], row["status"], row.get("articlePublishedAt"), row.get("error", ""))
    if args.report:
        write_json(args.report, result)
    if not args.dry_run:
        write_json(OUTPUT, result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
