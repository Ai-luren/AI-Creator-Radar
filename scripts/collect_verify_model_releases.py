#!/usr/bin/env python3
"""Conservative, zero-token confirmation of recent releases from two official publications.

Only structured publication dates (not modified dates or nearby HTML dates) and
unambiguous release titles qualify. Uncertain candidates remain in discovery.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

try:
    from scripts.snapshot_io import write_json
    from scripts.model_observation_normalization import normalize_url
except ModuleNotFoundError:
    from snapshot_io import write_json
    from model_observation_normalization import normalize_url

try:
    from scripts.model_release_evidence import (
        METHOD,
        DATE_KINDS,
        NEW_NAMES,
        STAGE_WARNING,
        TITLE_FORMS,
        release_name,
        key,
        host_for,
        independent_article_pair,
        evidence_item,
        fingerprint,
        proof_key,
        ledger_record,
        prior_eligible,
        automatic_evidence_valid,
    )
except ModuleNotFoundError:
    from model_release_evidence import (
        METHOD,
        DATE_KINDS,
        NEW_NAMES,
        STAGE_WARNING,
        TITLE_FORMS,
        release_name,
        key,
        host_for,
        independent_article_pair,
        evidence_item,
        fingerprint,
        proof_key,
        ledger_record,
        prior_eligible,
        automatic_evidence_valid,
    )

try:
    from scripts.model_release_ledger import collect_release_proofs
except ModuleNotFoundError:
    from model_release_ledger import collect_release_proofs

ROOT = Path(__file__).resolve().parents[1]
def reconcile(families, updates, sources, status, vendor_topics, today, previous=None):
    outcomes = {}
    groups, conflicts, fam_by_id, ledger, current_keys = collect_release_proofs(
        families, updates, sources, status, vendor_topics, today, previous, outcomes)
    confirmed, pending = [], []
    def report_group(records, reason):
        for proof in records:
            uid = proof["sourceUpdateId"]
            if uid in outcomes:
                outcomes[uid]["reason"] = reason
    for (fid, identity), records in sorted(groups.items()):
        family = fam_by_id[fid]
        label = records[0]["modelName"]
        dates = {p["publishedAt"] for p in records}
        pairs = [(a, b) for i, a in enumerate(records) for b in records[i+1:]
                 if independent_article_pair(a, b)]
        reason = None
        if len(dates) != 1 or len(conflicts[(fid, identity)]) > 1:
            reason = "conflicting-publication-dates"
        elif not pairs:
            reason = "independent-official-publication-required"
        versions = family.get("versions", [])
        matches = [v for v in versions if key(v.get("name")) == identity]
        if len(matches) > 1:
            reason = "ambiguous-canonical-identity"
        version = matches[0] if len(matches) == 1 else None
        if version and version.get("releaseEvidence"):
            report_group(records, "canonical-release-already-verified")
            continue
        if version and (version.get("recordKind") or version.get("historicalMilestones") or version.get("derivedFrom") or version.get("provider")):
            reason = "existing-stage-or-identity-needs-review"
        if version and version.get("releaseDate") and str(version["releaseDate"])[:10] not in dates:
            reason = "existing-release-date-conflict"
        if not version and not re.fullmatch(NEW_NAMES.get(fid, r"(?!)"), label, re.I):
            reason = "new-identity-needs-review"
        vid = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
        numeric_suffix = re.search(r"\d+(?:\.\d+)*$", label)
        short_identity = key(numeric_suffix.group(0)) if numeric_suffix else ""
        if not version and (not vid or any(v.get("id") == vid or key(v.get("id")) in {identity, short_identity}
                    or key(v.get("name")) in {identity, short_identity}
                    or any(key(a.get("name")) in {identity, short_identity} for a in v.get("leaderboardAliases", [])) for v in versions)):
            reason = "new-identity-collides-with-existing-version"
        if reason:
            report_group(records, reason)
            pending.append({"modelFamilyId": fid, "modelName": label, "reason": reason, "evidence": records})
            continue
        a, b = sorted(pairs, key=lambda pair: tuple(sorted(p["sourceId"] for p in pair)))[0]
        a, b = sorted([a, b], key=lambda p: (p["sourceId"], p["sourceUrl"]))
        if version is None:
            version = {"id": vid, "name": label, "legacyIds": [], "leaderboardAliases": [],
                       "status": "官方发布 · 自动双源核验"}
            family.setdefault("versions", []).append(version)
            family["version"] = " / ".join(dict.fromkeys(v["name"] for v in family["versions"]))
        day = a["publishedAt"]
        version["releaseDate"] = day
        version["releaseUrl"] = a["sourceUrl"]
        version["releaseEvidence"] = {
            "eventId": "auto-" + hashlib.sha256(f"{fid}|{version['id']}|{day}".encode()).hexdigest()[:20],
            "publishedAt": day, "modelName": version["name"], "category": family["category"],
            "sourceUrl": a["sourceUrl"], "sourceName": a["sourceName"],
            "evidenceType": METHOD, "verificationMethod": METHOD, "verifiedAt": today.isoformat(),
            "sourceUpdateIds": [a["sourceUpdateId"], b["sourceUpdateId"]],
            "corroboratingSources": [a, b],
            "summary": "两条不同官方站点的明确发布标题及结构化发布日期一致；未自动推断许可或可用性。",
        }
        report_group(records, "canonical-release-auto-confirmed")
        confirmed.append({"modelFamilyId": fid, "modelVersionId": version["id"], "eventId": version["releaseEvidence"]["eventId"]})
    result = {"confirmed": confirmed, "pending": pending,
              "candidateOutcomes": sorted(outcomes.values(), key=lambda row: row["sourceUpdateId"])}
    if previous is not None:
        result.update({"proofLedgerSchema": "release-proof-ledger/v1",
                       "proofLedger": sorted(ledger.values(), key=lambda r: r["id"]),
                       "proofLedgerSummary": {"records": len(ledger),
                                              "quarantined": sum(bool(r.get("quarantineReason")) for r in ledger.values()),
                                              "currentValidatedProofs": len(current_keys)}})
    return result



def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    def read(path):
        return json.loads((ROOT / path).read_text(encoding="utf-8"))
    models = read("site/data/models.json")
    today = datetime.now(timezone.utc).date()
    result = reconcile(models, read("site/data/model-updates.json")["items"],
                       read("config/model-sources.json"), read("site/data/model-monitor-status.json"),
                       read("config/chronicle-release-links.json")["vendorTopics"], today,
                       read("site/data/model-release-verification-status.json")
                       if (ROOT / "site/data/model-release-verification-status.json").exists() else {})
    if not args.dry_run:
        if result["confirmed"]:
            write_json(ROOT / "site/data/models.json", models)
        write_json(ROOT / "site/data/model-release-verification-status.json", {
            "checkedAt": datetime.now(timezone.utc).isoformat(), **result})
    print(json.dumps({"confirmed": len(result["confirmed"]), "pending": len(result["pending"])}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
