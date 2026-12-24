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
        SINGLE_METHOD,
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
        SINGLE_METHOD,
    )

try:
    from scripts.model_release_ledger import collect_release_proofs
except ModuleNotFoundError:
    from model_release_ledger import collect_release_proofs

ROOT = Path(__file__).resolve().parents[1]


def family_prefixes(family):
    """ASCII lead of the family name/aliases, e.g. 'GPT-Live' -> 'gptlive', '通义千问 Qwen' -> 'qwen'."""
    out = set()
    for value in [family.get("name")] + list(family.get("aliases") or []):
        match = re.search(r"[A-Za-z][A-Za-z\- ]*", str(value or ""))
        if match and len(key(match.group(0))) >= 3:
            out.add(key(match.group(0)))
    return out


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
                 if independent_article_pair(a, b)
                 # Dual proof needs a plain release title in both articles.
                 and all(key(release_name(p["title"])) == identity for p in (a, b))]
        reason = None
        if len(dates) != 1 or len(conflicts[(fid, identity)]) > 1:
            reason = "conflicting-publication-dates"
        # A vendor's own dated release article confirms on its own (user decision 2026-12-20);
        # a second independent official article upgrades it to dual-source verification.
        single = not pairs
        versions = family.get("versions", [])
        matches = [v for v in versions if key(v.get("name")) == identity]
        if len(matches) > 1:
            reason = "ambiguous-canonical-identity"
        version = matches[0] if len(matches) == 1 else None
        upgrade = bool(version and (version.get("releaseEvidence") or {}).get("verificationMethod") == SINGLE_METHOD
                       and pairs and version.get("releaseDate") in dates and len(dates) == 1)
        if version and version.get("releaseEvidence") and not upgrade:
            report_group(records, "canonical-release-already-verified")
            continue
        if version and not upgrade and (version.get("recordKind") or version.get("historicalMilestones") or version.get("derivedFrom") or version.get("provider")):
            reason = "existing-stage-or-identity-needs-review"
        if version and version.get("releaseDate") and str(version["releaseDate"])[:10] not in dates:
            reason = "existing-release-date-conflict"
        if not version and not re.fullmatch(NEW_NAMES.get(fid, r"(?!)"), label, re.I) and not (
                # A name without a version number only when the vendor's article states it ships.
                (re.search(r"\d", label) or all(p.get("launchStatement") for p in records)) and len(label.split()) <= 4
                and not re.search(r"\b(?:in|on|for|with|via|to|at|by|and)\b|[\u3400-\u9fff]", label, re.I)
                and any(key(label).startswith(p) for p in family_prefixes(family))):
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
        if single:
            a = sorted(records, key=lambda p: (p["sourceId"], p["sourceUrl"]))[0]
            proofs = [a]
        else:
            a, b = sorted(pairs, key=lambda pair: tuple(sorted(p["sourceId"] for p in pair)))[0]
            a, b = sorted([a, b], key=lambda p: (p["sourceId"], p["sourceUrl"]))
            proofs = [a, b]
        if version is None:
            version = {"id": vid, "name": label, "legacyIds": [], "leaderboardAliases": [],
                       "status": "官方发布 · 自动单源核验" if single else "官方发布 · 自动双源核验"}
            family.setdefault("versions", []).append(version)
            family["version"] = " / ".join(dict.fromkeys(v["name"] for v in family["versions"]))
        day = a["publishedAt"]
        if upgrade and str(version.get("status", "")).endswith("自动单源核验"):
            version["status"] = "官方发布 · 自动双源核验"
        version["releaseDate"] = day
        version["releaseUrl"] = a["sourceUrl"]
        version["releaseEvidence"] = {
            "eventId": "auto-" + hashlib.sha256(f"{fid}|{version['id']}|{day}".encode()).hexdigest()[:20],
            "publishedAt": day, "modelName": version["name"], "category": family["category"],
            "sourceUrl": a["sourceUrl"], "sourceName": a["sourceName"],
            "evidenceType": "official-release" if single else METHOD,
            "verificationMethod": SINGLE_METHOD if single else METHOD, "verifiedAt": today.isoformat(),
            "sourceUpdateIds": [p["sourceUpdateId"] for p in proofs],
            "corroboratingSources": proofs,
            **({"audioSubtype": family["audioSubtype"]} if family.get("audioSubtype") else {}),
            **({"statement": a["launchStatement"]} if a.get("launchStatement") else {}),
            "summary": (("厂商官方发布原文正文明确写出首发型号（见 statement），发布日期取自官方来源；未自动推断许可或可用性。"
                         if a.get("launchStatement") else
                         "厂商官方发布原文的明确发布标题与结构化发布日期；第二个独立官方来源尚未出现，未自动推断许可或可用性。") if single
                        else "两条不同官方站点的明确发布标题及结构化发布日期一致；未自动推断许可或可用性。"),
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



def add_seeds(models, seeds):
    """Declared families join the check; releases reviewed by hand in a seed enter the library once.

    For publishers whose site refuses our server. Returns whether a reviewed release was added."""
    by_id, added = {family["id"]: family for family in models}, False
    for seed in seeds:
        family = by_id.get(seed["id"])
        if family is None:
            models.append(seed)
            added = added or bool(seed.get("versions"))
            continue
        have = {key(v.get("name")) for v in family.get("versions", [])}
        new = [v for v in seed.get("versions", []) if key(v["name"]) not in have]
        if new:
            family.setdefault("versions", []).extend(new)
            family["version"] = " / ".join(dict.fromkeys(v["name"] for v in family["versions"]))
            added = True
    return added


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    def read(path):
        return json.loads((ROOT / path).read_text(encoding="utf-8"))
    models = read("site/data/models.json")
    known = {family["id"] for family in models}
    reviewed = add_seeds(models, read("config/model-family-seeds.json"))
    today = datetime.now(timezone.utc).date()
    result = reconcile(models, read("site/data/model-updates.json")["items"],
                       read("config/model-sources.json"), read("site/data/model-monitor-status.json"),
                       read("config/chronicle-release-links.json")["vendorTopics"], today,
                       read("site/data/model-release-verification-status.json")
                       if (ROOT / "site/data/model-release-verification-status.json").exists() else {})
    if not args.dry_run:
        if result["confirmed"] or reviewed:
            write_json(ROOT / "site/data/models.json", [f for f in models if f["id"] in known or f.get("versions")])
        write_json(ROOT / "site/data/model-release-verification-status.json", {
            "checkedAt": datetime.now(timezone.utc).isoformat(), **result})
    print(json.dumps({"confirmed": len(result["confirmed"]), "pending": len(result["pending"])}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
