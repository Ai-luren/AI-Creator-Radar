#!/usr/bin/env python3
"""Bounded lookup of unresolved model leads in the two curated indexes (AIHOT, AIPick).

No paid API, guessed publisher paths, benchmark URLs, or inferred release dates.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import hashlib
import gzip
import io
import json
from pathlib import Path
import re
import urllib.error
import urllib.request
from urllib.parse import urlencode, urlsplit

try:
    from scripts.collect_models import SameHostRedirect, USER_AGENT, clean_text, non_release_title, write_json, access_retry_at, retryable_source_error
    from scripts.collect_cross_platform import article_url, https_url
    from scripts.collect_model_intake import INTAKE_SNAPSHOTS, candidate_name
    from scripts.collect_release_recall import url_key
    from scripts.event_identity import identify, model_index
except ModuleNotFoundError:
    from collect_models import SameHostRedirect, USER_AGENT, clean_text, non_release_title, write_json, access_retry_at, retryable_source_error
    from collect_cross_platform import article_url, https_url
    from collect_model_intake import INTAKE_SNAPSHOTS, candidate_name
    from collect_release_recall import url_key
    from event_identity import identify, model_index

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/data/source-search.json"
AIHOT_ENDPOINT = "https://aihot.news/api/v1/items"
AIHOT_ATTRIBUTION = {"name": "AIHOT", "url": "https://aihot.news"}
AIPICK_ENDPOINT = "https://aipick.news/api/v1/items"
AIPICK_ATTRIBUTION = {"name": "AIPick", "url": "https://aipick.news"}
MAX_BYTES = 2 * 1024 * 1024
NAMES_PER_RUN = 3


def stable_id(*parts):
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def stamp(value):
    try:
        dt = datetime.fromisoformat(str(value or "").replace("Z", "+00:00"))
        return dt if dt.tzinfo else None
    except ValueError:
        return None


def safe_name(value, discovery_backed=False):
    name = str(value or "").strip()
    # Never pass arbitrary article text, query operators, or URLs to the API.
    return name if (5 <= len(name) <= 90 and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 ._+-]*", name)
                    and re.search(r"[A-Za-z]", name) and (re.search(r"\d", name)
                         or discovery_backed and re.fullmatch(r"[A-Za-z]{5,45}", name))) else None


def repository_backed_names(discovery):
    """Literal repository labels from existing listings or curated original links.

    A model-hosting URL does not verify the account owner, artifact role,
    release stage or date. Keep it only as a pointer for exact-name discovery.
    Never generate a repository URL from a headline.
    """
    names = {}
    for row in discovery.get("items", []):
        source = str(row.get("sourceId", ""))
        raw = str(row.get("url") or "")
        match = re.fullmatch(r"https://huggingface\.co/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)", raw)
        if not match or any(part in {".", ".."} for part in match[1].split("/")):
            continue
        repo = match[1]
        name = safe_name(repo.split("/", 1)[1])
        if not name:
            continue
        listing = row.get("dateKind") == "repository-created-at" and source.startswith("hf-")
        briefing = source.startswith(("local-aihot-", "local-juya-")) and exact_label_match(row.get("title"), name)
        if (listing and row.get("title") == repo) or briefing:
            names.setdefault(name.casefold(), []).append((name, row))
    return names


def exact_label_match(title, name):
    pattern = r"(?<![A-Za-z0-9_.-])" + re.escape(name) + r"(?![A-Za-z0-9_.-]|\s+(?:pro|plus|flash|mini|lite|live|medical|fast|preview|ultra|max|omni|next|code|instruct)\b)"
    return bool(re.search(pattern, str(title or ""), re.I))


def exact_repository_names(title, names):
    hits = []
    for values in names.values():
        name = values[0][0]
        if len({row["url"] for _, row in values}) != 1:
            continue
        if exact_label_match(title, name):
            hits.append(name)
    return hits if len(hits) == 1 else []


def scheduling_day(value):
    """Calendar date of a source claim, not a verified release fact."""
    raw = str(value or "")
    if not re.match(r"^\d{4}-\d{2}-\d{2}(?:$|T| )", raw):
        return None
    try:
        return datetime.fromisoformat(raw[:10]).date().isoformat()
    except ValueError:
        return None


def build_targets(families, discovery):
    index = model_index(families)
    names = {(f["id"], v["id"]): (safe_name(v.get("name")) or safe_name((v.get("releaseEvidence") or {}).get("modelName")))
             for f in families for v in f.get("versions", [])}
    targets = {}
    repository_names = repository_backed_names(discovery)

    def add(name, identity, origin, first, repository_backed=False, reported=None, discovery_backed=False):
        name = safe_name(name, discovery_backed)
        if not name:
            return
        tid = stable_id("canonical", *identity) if identity else stable_id("unclassified", name.casefold())
        target = targets.setdefault(tid, {"id": tid, "query": name, "identity": (
            {"modelFamilyId": identity[0], "modelVersionId": identity[1]} if identity else None),
            "originIds": [], "firstDetectedAt": first, "priorityDay": None})
        # A dated source report or repository/catalog claim is authoritative
        # only for scheduling. Re-observation or task creation cannot make
        # an old dated item fresh. Distinct newer reports can restore priority.
        day = scheduling_day(reported) or scheduling_day(first)
        if day:
            target["priorityDay"] = max(target.get("priorityDay") or day, day)
        target["repositoryBacked"] = bool(target.get("repositoryBacked") or repository_backed)
        if discovery_backed:
            target["discoveryBacked"] = True
        target["originIds"] = sorted(set(target["originIds"] + [origin]))
        target["firstDetectedAt"] = min(x for x in (target["firstDetectedAt"], first) if x) if first or target["firstDetectedAt"] else None

    for lead in discovery.get("items", []):
        if lead.get("sourceId") == "local-official-candidates" or lead.get("dateKind") == "repository-created-at" or lead.get("officialArticleUrls"):
            continue
        identity = identify(index, lead.get("title"), lead.get("titleHints") or ())
        if identity in names:
            add(names[identity], identity, lead["id"], lead.get("firstSeenAt"), reported=lead.get("reportedAt"))
        elif not identity and lead.get("sourceId") in INTAKE_SNAPSHOTS:
            matches = exact_repository_names(lead.get("title"), repository_names)
            if matches:
                add(matches[0], None, lead["id"], lead.get("firstSeenAt"), repository_backed=True, reported=lead.get("reportedAt"))
            elif scheduling_day(lead.get("reportedAt")) and https_url(lead.get("url")):
                # Stage a name before it exists in the directory. It gets the
                # existing bounded index budget, not a direct arbitrary URL probe.
                add(candidate_name(lead.get("title")), None, lead["id"], lead.get("firstSeenAt"),
                    reported=lead.get("reportedAt"), discovery_backed=True)
    return targets


def parse_aihot_pointers(payload, target, allowed, families, provider="aihot-targeted"):
    """Consume bounded results transiently. Keep only original publisher pointers,
    exact local model labels and attribution, never AIHOT headlines or summaries.
    """
    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        raise ValueError("Unexpected AIHOT response schema")
    identity = target.get("identity") or {}
    expected = (identity.get("modelFamilyId"), identity.get("modelVersionId"))
    if not all(expected) and not ((target.get("repositoryBacked") or target.get("discoveryBacked"))
                                  and safe_name(target.get("query"), target.get("discoveryBacked"))):
        return []
    index = model_index(families)
    if provider not in {"aihot-targeted","aipick-targeted"}:
        raise ValueError("Unsupported aggregation provider")
    host = "aihot.news" if provider=="aihot-targeted" else "aipick.news"
    attribution = AIHOT_ATTRIBUTION if provider=="aihot-targeted" else AIPICK_ATTRIBUTION
    found = {}
    for item in payload["items"][:20]:
        if not isinstance(item, dict) or item.get("category") != "ai-models":
            continue
        title = clean_text(item.get("title") or "")
        original = clean_text(item.get("originalTitle") or "")
        if not title or non_release_title(title) or (original and non_release_title(original)):
            continue
        if all(expected):
            if identify(index, title, [original] if original else []) != expected:
                continue
        elif not (exact_label_match(title, target["query"]) or exact_label_match(original, target["query"])):
            continue
        links = item.get("links") or {}
        if not isinstance(links, dict):
            continue
        url = article_url(links.get("original"), allowed)
        canonical = https_url(links.get("aihot"))
        p = urlsplit(canonical or "")
        if not url or p.hostname != host or not re.fullmatch(r"/items/[A-Za-z0-9_-]{1,100}", p.path) or p.query or p.fragment:
            continue
        key = url_key(url)
        if not key:
            continue
        found[key] = {"url": url, "title": target["query"], "domain": urlsplit(url).hostname,
                      "indexSeenAt": None, "officialCandidateUrl": url,
                      "claimType": "index-discovery", "provider": provider,
                      "attribution": attribution, "discoveryPointer": canonical}
    return sorted(found.values(), key=lambda r:r["url"])[:2]


def fetch_aggregator(target, allowed, families, etag=None, provider="aihot-targeted"):
    query = urlencode({"mode": "all", "category": "ai-models", "window": "7d",
                       "q": target["query"], "limit": 20})
    endpoint = AIHOT_ENDPOINT if provider=="aihot-targeted" else AIPICK_ENDPOINT
    headers = {"Accept": "application/json", "Accept-Encoding": "gzip",
               "User-Agent": "aihot-api/2.0.0 " + USER_AGENT if provider=="aihot-targeted" else USER_AGENT}
    if etag:
        headers["If-None-Match"] = etag
    req = urllib.request.Request(endpoint+"?"+query, headers=headers)
    try:
        with urllib.request.build_opener(SameHostRedirect()).open(req, timeout=15) as response:
            body = response.read(MAX_BYTES+1)
            new_etag = response.headers.get("ETag")
            compressed = response.headers.get("Content-Encoding", "").lower()=="gzip"
    except urllib.error.HTTPError as exc:
        if exc.code==304 and etag:
            return None, etag
        raise
    if len(body)>MAX_BYTES:
        raise ValueError("AIHOT response exceeds size limit")
    if compressed:
        with gzip.GzipFile(fileobj=io.BytesIO(body)) as stream:
            body=stream.read(MAX_BYTES+1)
    if len(body)>MAX_BYTES:
        raise ValueError("AIHOT decompressed response exceeds size limit")
    return parse_aihot_pointers(json.loads(body),target,allowed,families,provider),new_etag


def fetch_aihot(target, allowed, families, etag=None):
    return fetch_aggregator(target,allowed,families,etag)


def fetch_aipick(target, allowed, families, etag=None):
    return fetch_aggregator(target,allowed,families,etag,"aipick-targeted")


def search(families, discovery, previous, allowed, now, aihot_fetcher=None, aipick_fetcher=None):
    if previous and previous.get("schema") != "source-search/v1":
        raise ValueError("Unknown source search schema")
    checked = now.isoformat(timespec="seconds")
    active = build_targets(families, discovery)
    old = {t["id"]: t for t in previous.get("targets", [])}
    if len(old) != len(previous.get("targets", [])):
        raise ValueError("Duplicate source search target")
    targets = {}
    for tid, target in active.items():
        prior = old.get(tid, {})
        same = prior.get("query") == target["query"]
        targets[tid] = {**(prior if same else {}), **target, "active": True,
                        "firstDetectedAt": prior.get("firstDetectedAt") or target.get("firstDetectedAt") or checked}
    for tid, prior in old.items():
        if tid not in targets:
            targets[tid] = {**prior, "active": False}
    def recent_tier(target):
        # Match the reader's China-local calendar windows, not the time a
        # historical feed was ingested. Retain original detection for audit.
        day = active[target["id"]].get("priorityDay")
        if not day:
            return 2
        age = ((now + timedelta(hours=8)).date() - datetime.fromisoformat(day).date()).days
        return 0 if 0 <= age <= 2 else 1 if 3 <= age <= 6 else 2

    # Latest three days first, then the rest of the seven-day window.
    # Older targets keep local context but receive no index requests.
    def priority_key(t):
        return (recent_tier(t), -datetime.fromisoformat(t["priorityDay"]).date().toordinal())

    attempted = 0
    # The two curated indexes keep their own health and per-target cooldown. One request total.
    aihot_service = dict(previous.get("aihotService", {}))
    aipick_service = dict(previous.get("aipickService", {}))
    aihot_attempted = aipick_attempted = 0

    def eligible(prefix, provider_state):
        until = stamp(provider_state.get("nextAttemptAt"))
        if until and until>now:
            return []
        rows = [t for t in targets.values() if t["active"] and (t.get("identity") or t.get("repositoryBacked") or t.get("discoveryBacked"))
                and recent_tier(t)<2
                and not any(r.get("officialCandidateUrl") for r in t.get("results",[]))
                and (not stamp(t.get(prefix+"NextAttemptAt")) or stamp(t[prefix+"NextAttemptAt"])<=now)]
        if prefix=="aipick":
            # AIPick complements, not duplicates, the primary model index.
            # Prefer previously attempted primary queries; permit fresh targets
            # only when the entire primary provider is in failure backoff.
            primary_failed=bool(aihot_service.get("error") and stamp(aihot_service.get("nextAttemptAt"))
                                and stamp(aihot_service["nextAttemptAt"])>now)
            rows=[t for t in rows if t.get("aihotLastAttemptAt") or primary_failed]
        return sorted(rows,key=lambda t:(*priority_key(t),t.get(prefix+"LastAttemptAt") or "",t["firstDetectedAt"],t["id"]))

    def search_aggregated(target, provider, prefix, provider_state, fetch_fn):
        target[prefix+"LastAttemptAt"]=checked
        try:
            rows,etag=fetch_fn(target,allowed,families,target.get(prefix+"ETag"))
            if rows is not None and not isinstance(rows,list):
                raise ValueError("Invalid aggregate pointers")
            if rows is None and not target.get(prefix+"ETag"):
                raise ValueError("Unexpected aggregate 304")
        except (OSError,ValueError,TypeError) as exc:
            failures=int(provider_state.get("consecutiveFailures",0))+1
            # A server error or timeout clears by itself; only refusals earn the long back-off.
            wait=timedelta(minutes=min(180,30*2**min(failures-1,3))) if retryable_source_error(str(exc)) else timedelta(hours=min(48,6*2**min(failures-1,3)))
            delay=access_retry_at(exc,now,now+wait)
            provider_state.update(lastAttemptAt=checked,error=f"{type(exc).__name__}: {str(exc)[:160]}",
                                  consecutiveFailures=failures,nextAttemptAt=delay.isoformat())
            target.update({prefix+"Status":"index-unavailable",prefix+"NextAttemptAt":delay.isoformat()})
        else:
            if rows is not None:
                retained={url_key(r["url"]):r for r in target.get("results",[]) if r.get("provider")!=provider}
                prior={url_key(r["url"]):r for r in target.get("results",[]) if r.get("provider")==provider}
                for row in rows[:2]:
                    key=url_key(row["url"])
                    if key and key not in retained:
                        retained[key]={**row,"firstObservedAt":prior.get(key,{}).get("firstObservedAt") or checked,
                                       "lastObservedAt":checked}
                target["results"]=sorted(retained.values(),key=lambda r:(r["lastObservedAt"],r["url"]),reverse=True)[:40]
            target.update({prefix+"ETag":etag,prefix+"LastSuccessAt":checked,
                           prefix+"Status":"unchanged" if rows is None else "index-candidates" if rows else "no-matching-index-results",
                           prefix+"NextAttemptAt":(now+timedelta(hours=24)).isoformat()})
            provider_state.update(lastAttemptAt=checked,lastSuccessAt=checked,error=None,
                                  consecutiveFailures=0,nextAttemptAt=(now+timedelta(minutes=30)).isoformat())

    def ask(rows, provider, prefix, provider_state, fetch_fn):
        for asked, target in enumerate(rows[:NAMES_PER_RUN], 1):
            search_aggregated(target, provider, prefix, provider_state, fetch_fn)
            if provider_state["error"]:
                break
        return asked

    if not attempted:
        primary=eligible("aihot",aihot_service) if aihot_fetcher else []
        secondary=eligible("aipick",aipick_service) if aipick_fetcher else []
        if primary:
            aihot_attempted=attempted=ask(primary,"aihot-targeted","aihot",aihot_service,aihot_fetcher)
        elif secondary:
            aipick_attempted=attempted=ask(secondary,"aipick-targeted","aipick",aipick_service,aipick_fetcher)
    active_rows = [t for t in targets.values() if t["active"]]
    for target in targets.values():
        for retired in ("localContext", "status", "lastAttemptAt", "lastSuccessfulSearchAt", "nextAttemptAt"):
            target.pop(retired, None)
    counts = Counter(t.get("aihotStatus") or t.get("aipickStatus") or "awaiting-search" for t in active_rows)
    return {"schema": "source-search/v1", "checkedAt": checked, "aihotService": aihot_service, "aipickService": aipick_service,
            "targets": sorted(targets.values(), key=lambda t: t["id"]),
            "summary": {"activeTargets": len(active_rows), "attemptedThisRun": attempted,
                        "targetStates": dict(sorted(counts.items())),
                        "priorityTargetCounts": {"latestThreeDays": sum(recent_tier(t)==0 for t in active_rows),
                                                 "remainingSevenDays": sum(recent_tier(t)==1 for t in active_rows),
                                                 "outsideHotWindowOrUnknown": sum(recent_tier(t)==2 for t in active_rows)},
                        "officialCandidates": sum(bool(r.get("officialCandidateUrl")) for t in active_rows for r in t.get("results", [])),
                        "indexReports": sum(not r.get("officialCandidateUrl") for t in active_rows for r in t.get("results", [])),
                        "aipickAttemptedThisRun": aipick_attempted,
                        "aipickLastSuccessAt": aipick_service.get("lastSuccessAt"),
                        "aipickError": aipick_service.get("error"),
                        "aipickPointers": sum(r.get("provider")=="aipick-targeted" for t in active_rows for r in t.get("results", [])),
                        "aihotAttemptedThisRun": aihot_attempted,
                        "aihotLastSuccessAt": aihot_service.get("lastSuccessAt"),
                        "aihotError": aihot_service.get("error"),
                        "aihotPointers": sum(r.get("provider")=="aihot-targeted" for t in active_rows for r in t.get("results", []))},
            "policy": "Search only unresolved observed names. Search hits and index observation times are not release facts, and mirrors are not independent official sources."}


def augment_discovery(discovery, search_state):
    """Add separately attributed publisher URL candidates, never fake a source date."""
    items = list(discovery.get("items", []))
    seen = {r["id"] for r in items}
    for target in search_state.get("targets", []):
        if not target.get("active"):
            continue
        for result in target.get("results", []):
            url = result.get("officialCandidateUrl")
            if not url_key(url):
                continue
            rid = "index-" + stable_id(target["id"], url_key(url))[:20]
            if rid in seen:
                continue
            seen.add(rid)
            provider=result.get("provider")
            if provider not in {"aihot-targeted","aipick-targeted"}:
                continue
            items.append({"id": rid, "title": result["title"], "url": url,
                          "sourceId": provider,
                          "sourceName": {"aihot-targeted":"AIHOT 定向寻源","aipick-targeted":"AIPick 定向寻源"}[provider],
                          "titleHints": [target["query"]], "officialArticleUrls": [url],
                          "reportedAt": None, "dateKind": "index-observed-only",
                          "firstSeenAt": result["firstObservedAt"], "lastSeenAt": result["lastObservedAt"],
                          "verificationStatus": "unverified-lead",
                          "attribution": {"aihot-targeted":AIHOT_ATTRIBUTION,"aipick-targeted":AIPICK_ATTRIBUTION}[provider],
                          "discoveryPointer": result["discoveryPointer"],
                          "searchTargetId": target["id"]})
    return {**discovery, "items": items}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--discovery", type=Path)
    p.add_argument("--report", type=Path)
    args = p.parse_args()
    directory = ROOT / "site/data"
    def read(path, optional=False):
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() or not optional else {}
    config = read(ROOT / "config/cross-platform-sources.json")
    result = search(read(directory / "models.json"), read(args.discovery or directory / "cross-platform-discovery.json"),
                    read(OUTPUT, True), config["officialArticleHosts"], datetime.now(timezone.utc), aihot_fetcher=fetch_aihot, aipick_fetcher=fetch_aipick)
    print("Source search:", json.dumps(result["summary"], ensure_ascii=False))
    if args.report:
        write_json(args.report, result)
    if not args.dry_run:
        write_json(OUTPUT, result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
