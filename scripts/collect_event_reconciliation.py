#!/usr/bin/env python3
"""Shadow evidence ledger and durable gap reconciliation; never write canonical facts."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path

try:
    from scripts.collect_models import write_json
    from scripts.collect_release_recall import url_key
    from scripts.audit_model_completeness import audit
    from scripts.audit_publisher_statements import inspect_statements
    from scripts.event_identity import associate_leads, day, identify, model_index
    from scripts.collect_source_search import augment_discovery
except ModuleNotFoundError:
    from collect_models import write_json
    from collect_release_recall import url_key
    from audit_model_completeness import audit
    from audit_publisher_statements import inspect_statements
    from event_identity import associate_leads, day, identify, model_index
    from collect_source_search import augment_discovery

try:
    from scripts.event_reconciliation_evidence import build_event_evidence, digest, evidence_id
except ModuleNotFoundError:
    from event_reconciliation_evidence import build_event_evidence, digest, evidence_id

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/data/event-reconciliation.json"


def task_id(*identity):
    return "task-" + digest(identity)


def reconcile(families, discovery, resolution, gaps, previous, now, product_state=None, search_state=None, independent=None, historical=None, publisher_statements=None):
    stamp = now.isoformat(timespec="seconds")
    ledger, prior_count, current, versions, probes, statement_ids, conflicts = build_event_evidence(
        families, resolution, previous, now, publisher_statements)

    old_tasks = {}
    for task in previous.get("tasks", []):
        if not task.get("id") or task["id"] in old_tasks:
            raise ValueError("Invalid or duplicate stored reconciliation task")
        old_tasks[task["id"]] = task
    tasks = {}

    def save(tid, payload):
        old = old_tasks.get(tid, {})
        tasks[tid] = {"id": tid, "firstDetectedAt": old.get("firstDetectedAt", stamp), **payload}

    # Recompute associations from raw original URLs, not cached associations.
    leads = associate_leads([dict(r) for r in discovery.get("items", [])], families)
    grouped = defaultdict(list)
    for lead in leads:
        if lead.get("sourceId") == "local-official-candidates" or lead.get("dateKind") == "repository-created-at":
            continue
        identity = lead.get("canonicalModelIdentity")
        reported = day(lead.get("reportedAt"))
        if identity and reported:
            k = ("model-lead", identity["modelFamilyId"], identity["modelVersionId"], reported)
        else:
            k = ("unclassified-lead", lead["id"])
        grouped[k].append(lead)

    for k, rows in sorted(grouped.items()):
        tid = task_id(*k)
        raw_urls = {url_key(u): u for r in rows for u in r.get("officialArticleUrls", []) if url_key(u)}
        states = {url: sorted({p.get("status", "unknown") for p in probes[url]}) for url in sorted(raw_urls)}
        if not raw_urls:
            state = "needs-source"
        elif any(not values for values in states.values()):
            state = "awaiting-probe"
        elif any(s not in {"article-date-verified", "not-model-announcement", "outside-current-window"}
                 for values in states.values() for s in values):
            state = "probe-unresolved"
        elif any("article-date-verified" in values for values in states.values()):
            state = "article-date-observed"
        else:
            state = "articles-excluded"
        identity = rows[0].get("canonicalModelIdentity") if k[0] == "model-lead" else None
        next_attempt = min((p["nextAttemptAt"] for url in raw_urls for p in probes[url]
                            if p.get("nextAttemptAt") and p.get("status") not in
                            {"article-date-verified", "not-model-announcement", "outside-current-window"}),
                           default=None)
        save(tid, {"taskType": "lead-review", "identity": identity,
                   "reportedDay": k[-1] if identity else day(rows[0].get("reportedAt")),
                   "state": state, "leadIds": sorted({r["id"] for r in rows}),
                   "sourceIds": sorted({r["sourceId"] for r in rows}),
                   "titles": sorted({r["title"] for r in rows}),
                   "lastSourceObservationAt": max((r.get("lastSeenAt") or r.get("firstSeenAt") or "" for r in rows), default="") or None,
                   "originalUrls": sorted(raw_urls.values()), "probeStates": states,
                   "nextAttemptAt": next_attempt})

    # Catalog observations are not publication evidence. Stage only recent additions
    # or recent third-party metadata claims; known catalog identities do not imply omissions.
    product_state = product_state or {}
    for event in product_state.get("events", []):
        if event.get("eventType") not in {"added-to-catalog", "baseline-recent-reported-date"}:
            continue
        ident = event.get("identity")
        if ident and (ident.get("modelFamilyId"), ident.get("modelVersionId")) in versions:
            continue
        product = event["product"]
        save(task_id("product-observation", event["sourceId"], event["productKey"]), {
            "taskType": "product-observation", "identity": None, "state": "needs-product-identity",
            "modelName": product.get("name"), "sourceUrl": event["sourceUrl"],
            "productId": product.get("productId"), "observedAt": event["observedAt"],
            "reportedReleaseDate": product.get("reportedReleaseDate"), "claimType": "catalog-observation",
            "sourceEventId": event["id"]})

    # Independently captured repository misses become review tasks AFTER the
    # initial audit outcome is fixed. A repository is not a release event.
    for row in (independent or {}).get("observations", []):
        if row.get("initialPipelineTag") not in {"text-generation","image-text-to-text","text-to-image","image-to-image",
                "text-to-video","image-to-video","image-text-to-video","video-to-video","text-to-audio","text-to-speech",
                "automatic-speech-recognition","audio-to-audio"}:
            continue
        if row.get("initialState") == "exact-catalog-match":
            continue
        card = row.get("cardReview") or {}
        state = ("repository-identity-matched" if row["currentState"] == "exact-catalog-match"
                 else "repository-auxiliary-classified" if card.get("role") == "auxiliary-prompt-expander"
                 else "needs-repository-identity")
        save(task_id("independent-repository",row["id"]), {
            "taskType":"independent-repository","identity":row["currentMatches"][0] if state=="repository-identity-matched" else None,
            "state":state,"modelName":row["modelName"],"sourceUrl":row["url"],
            "repositoryCreatedAt":row["repositoryCreatedAt"],"sourceEventId":row["id"],
            "claimType":"repository-observation","initialAuditState":row["initialState"],
            "modelCardRole":card.get("role"),"modelCardEvidenceId":card.get("currentEvidenceId"),
            "parentIdentity":card.get("parentIdentity") if state=="repository-auxiliary-classified" else None})

    historical_by_identity={(t["identity"]["modelFamilyId"],t["identity"]["modelVersionId"]):t
                            for t in (historical or {}).get("tasks",[]) if t.get("active")}
    for gap in gaps:
        if gap.get("reviewKind") != "release-source-review":
            continue
        fid, vid = gap["modelFamilyId"], gap["modelVersionId"]
        save(task_id("release-gap", fid, vid), {"taskType": "release-gap",
             "identity": {"modelFamilyId": fid, "modelVersionId": vid},
             "state": "needs-release-evidence", "modelName": gap.get("modelName"),
             "candidateSourceUrl": gap.get("candidateSourceUrl"), "existingDate": gap.get("existingDate"),
             "historicalRepair": {"status": historical_by_identity.get((fid,vid),{}).get("status"),
                                  "evidenceIds": [r["id"] for r in historical_by_identity.get((fid,vid),{}).get("evidence",[])],
                                  "platformEvidenceIds": [r["id"] for r in historical_by_identity.get((fid,vid),{}).get("platformEvidence",[])],
                                  "repositoryEvidenceIds": [r["id"] for r in historical_by_identity.get((fid,vid),{}).get("repositoryEvidence",[])],
                                  "nextAttemptAt": historical_by_identity.get((fid,vid),{}).get("nextAttemptAt")}})

    for tid, old in old_tasks.items():
        if tid in tasks:
            continue
        identity = old.get("identity") or {}
        version = versions.get((identity.get("modelFamilyId"), identity.get("modelVersionId")), {})
        state = ("catalog-evidence-present" if old["taskType"] == "release-gap" and version.get("releaseEvidence")
                 else "no-longer-in-current-input")
        tasks[tid] = {**old, "state": state}

    # A search task may have useful historical or product context even when the
    # external index is blocked. Link it, but do not close an unresolved event
    # on a catalog listing, a different date, or a prior canonical assertion.
    searches = (search_state or {}).get("targets", [])
    by_identity = {(s["identity"]["modelFamilyId"], s["identity"]["modelVersionId"]): s
                   for s in searches if s.get("active") and s.get("identity")}
    by_origin = {origin: s for s in searches if s.get("active") for origin in s.get("originIds", [])}
    for task in tasks.values():
        obj = task.get("identity") or {}
        # Identity-related evidence is context, not proof that the reported day,
        # announcement stage or missing formal release has been resolved.
        linked=statement_ids.get((obj.get("modelFamilyId"),obj.get("modelVersionId")),[])
        if linked:
            task["relatedPublisherStatementEvidenceIds"]=sorted(linked)
        else:
            task.pop("relatedPublisherStatementEvidenceIds",None)
        target = by_identity.get((obj.get("modelFamilyId"), obj.get("modelVersionId"))) or by_origin.get(task["id"])
        if not target:
            target = next((by_origin[lead] for lead in task.get("leadIds", []) if lead in by_origin), None)
        if target:
            task["sourceSearch"] = {"targetId": target["id"], "status": target.get("status", "awaiting-search"),
                                    "nextAttemptAt": target.get("nextAttemptAt"),
                                    "localContextKinds": dict(sorted(Counter(r["kind"] for r in target.get("localContext", [])).items())),
                                    "indexCandidates": sum(bool(r.get("officialCandidateUrl")) for r in target.get("results", [])),
                                    "indexReports": sum(not r.get("officialCandidateUrl") for r in target.get("results", []))}
        else:
            task.pop("sourceSearch", None)

    counts = dict(sorted(Counter(t["state"] for t in tasks.values()).items()))
    return {"schema": "event-reconciliation/v1", "checkedAt": stamp,
            "inputObservations": {"discovery": discovery.get("checkedAt"), "resolution": resolution.get("checkedAt")},
            "evidence": sorted(ledger.values(), key=lambda r: r["id"]),
            "currentEvidenceIds": sorted(current), "historicalReleaseDateDifferences": conflicts,
            "tasks": sorted(tasks.values(), key=lambda r: r["id"]),
            "summary": {"evidenceCount": len(ledger), "newEvidence": len(ledger)-prior_count,
                        "currentlyReferencedEvidence": len(current),
                        "relatedLeads": sum(bool(r.get("relatedArticleCandidates")) for r in leads),
                        "publisherStatementEvidence":sum(map(len,statement_ids.values())),
                        "tasksWithPublisherStatementContext":sum(bool(t.get("relatedPublisherStatementEvidenceIds")) for t in tasks.values()),
                        "taskStates": counts},
            "policy": "Shadow reconciliation only. Same-model same-day reports are related leads, not equivalent release claims. Historical evidence is retained, not re-certified. No canonical facts are changed."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--discovery", type=Path)
    parser.add_argument("--resolution", type=Path)
    parser.add_argument("--product-state", type=Path)
    parser.add_argument("--source-search", type=Path)
    parser.add_argument("--independent", type=Path)
    parser.add_argument("--historical", type=Path)
    parser.add_argument("--claims", type=Path)
    args = parser.parse_args()
    def read(path, optional=False):
        if optional and not path.exists():
            return {}
        return json.loads(path.read_text(encoding="utf-8"))
    directory = ROOT / "site/data"
    families = read(directory / "models.json")
    report = audit(families, read(directory / "topics.json"), read(ROOT / "config/chronicle-release-links.json"))
    if report["errors"]:
        raise ValueError("Cannot reconcile an invalid canonical catalog")
    discovery = read(args.discovery or directory / "cross-platform-discovery.json")
    search_state = read(args.source_search or directory / "source-search.json", optional=True)
    result = reconcile(families, augment_discovery(discovery, search_state),
                       read(args.resolution or directory / "lead-resolution.json"),
                       report["gaps"], read(OUTPUT, optional=True), datetime.now(timezone.utc),
                       read(args.product_state or directory / "product-state.json", optional=True), search_state,
                       read(args.independent or directory / "independent-coverage.json", optional=True),
                       read(args.historical or directory / "historical-evidence.json", optional=True),
                       read(args.claims or directory / "event-claims.json", optional=True).get("publisherStatements",{}))
    print("Event reconciliation:", json.dumps(result["summary"], ensure_ascii=False))
    if not args.dry_run:
        write_json(OUTPUT, result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
