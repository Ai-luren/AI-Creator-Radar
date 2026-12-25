"""Read-only shadow evidence projection. Never certify releases or write the catalog."""
from __future__ import annotations

from collections import defaultdict
import hashlib
import json

try:
    from scripts.collect_release_recall import url_key
    from scripts.audit_publisher_statements import inspect_statements
    from scripts.event_identity import day, identify, model_index
except ModuleNotFoundError:
    from collect_release_recall import url_key
    from audit_publisher_statements import inspect_statements
    from event_identity import day, identify, model_index

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()


def evidence_id(row):
    return "evidence-" + digest({k: v for k, v in row.items() if k != "id"})


def build_event_evidence(families, resolution, previous, now, publisher_statements=None):
    if previous and previous.get("schema") != "event-reconciliation/v1":
        raise ValueError("Unrecognized evidence ledger schema; refusing to replace it")
    ledger = {}
    for row in previous.get("evidence", []):
        if row.get("id") != evidence_id(row) or row["id"] in ledger:
            raise ValueError("Invalid or duplicate stored evidence")
        ledger[row["id"]] = row
    prior_count = len(ledger)
    current = set()
    versions = {}
    index = model_index(families)

    def append(kind, fid, vid, source, asserted, verified, ref, precision="day"):
        if not url_key(source) or not asserted:
            return
        body = {"claimType": kind, "modelFamilyId": fid, "modelVersionId": vid,
                "sourceUrl": source, "assertedDate": asserted, "datePrecision": precision,
                "originalVerificationAt": verified, "sourceRecordId": ref}
        eid = evidence_id(body)
        ledger.setdefault(eid, {"id": eid, **body})
        current.add(eid)
        return eid

    for family in families:
        fid = family["id"]
        for version in family.get("versions", []):
            vid = version["id"]
            versions[(fid, vid)] = version
            proof = version.get("releaseEvidence") or {}
            if day(proof.get("publishedAt")) and proof.get("verifiedAt"):
                append("catalog-release", fid, vid, proof.get("sourceUrl"), proof["publishedAt"],
                       proof["verifiedAt"], proof.get("eventId"))
            for milestone in version.get("historicalMilestones", []):
                value = milestone.get("date")
                if milestone.get("verifiedAt") and milestone.get("stage") and value:
                    append("historical-" + milestone["stage"], fid, vid, milestone.get("sourceUrl"),
                           value, milestone["verifiedAt"], milestone.get("chronicleAuditId"),
                           milestone.get("datePrecision") or "unknown")

    probes = defaultdict(list)
    for row in resolution.get("items", []):
        url = url_key(row.get("url"))
        if not url:
            continue
        probes[url].append(row)
        proof = row if row.get("status") == "article-date-verified" else (
            row.get("lastVerifiedObservation") if row.get("status") == "fetch-failed" else None)
        if not proof or not proof.get("modelId") or not day(proof.get("articlePublishedAt")):
            continue
        identity = identify(index, proof.get("title"), family_id=proof["modelId"])
        append("article-publication", proof["modelId"], identity[1] if identity else None,
               row["url"], proof["articlePublishedAt"],
               proof.get("firstVerifiedAt") or proof.get("checkedAt"), row.get("id"),
               "publisher-timestamp-or-day")

    statements, statement_audit = inspect_statements(publisher_statements or {}, families, now)
    if statement_audit["errors"]:
        raise ValueError("Invalid persisted publisher statement: " + statement_audit["errors"][0])
    statement_ids = defaultdict(list)
    for record in statements:
        fact=record["fact"]
        ident=(fact["modelFamilyId"],fact["modelVersionId"])
        eid=append("publisher-"+fact["claimType"],ident[0],ident[1],
                   fact["sourceUrl"],fact["publisherCalendarDay"],record["firstObservedAt"],
                   record["id"],"publisher-calendar-day")
        if eid:
            statement_ids[ident].append(eid)

    # Historical records persist even if the original URL becomes inaccessible.
    # Current canonical assertions remain separate from historic observations.
    by_release = defaultdict(set)
    for row in ledger.values():
        if row["claimType"] == "catalog-release":
            by_release[(row["modelFamilyId"], row["modelVersionId"])].add(row["assertedDate"][:10])
    conflicts = [{"modelFamilyId": fid, "modelVersionId": vid, "historicalDates": sorted(values)}
                 for (fid, vid), values in sorted(by_release.items()) if len(values) > 1]

    return ledger, prior_count, current, versions, probes, statement_ids, conflicts
