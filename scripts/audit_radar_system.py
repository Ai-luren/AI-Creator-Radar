#!/usr/bin/env python3
"""Cross-module structural check: stop a snapshot whose records contradict each other."""
from __future__ import annotations
import json
from collections import Counter
from pathlib import Path
try:
    from scripts.audit_model_completeness import audit
except ModuleNotFoundError:
    from audit_model_completeness import audit
ROOT=Path(__file__).resolve().parents[1]


def inspect(data, config):
    families=data["models"]
    topics=data["topics"]
    report=audit(families,topics,config)
    errors=list(report["errors"])
    audit_ids=Counter(e["auditId"] for t in topics for e in t.get("milestones",[]) if e.get("auditId"))
    if any(n>1 for n in audit_ids.values()): errors.append("Duplicate reviewed chronicle IDs")
    version_keys={(f["id"],v["id"]) for f in families for v in f.get("versions",[])}
    if len(version_keys)!=sum(len(f.get("versions",[])) for f in families): errors.append("Duplicate canonical version IDs")
    if len({f["id"] for f in families})!=len(families): errors.append("Duplicate canonical family IDs")
    releases=data["digest"].get("items",[])
    if any(n>1 for n in Counter(r["id"] for r in releases).values()): errors.append("Duplicate confirmed release event IDs")
    if any((r.get("modelFamilyId"),r.get("modelVersionId")) not in version_keys for r in releases):
        errors.append("Unresolved confirmed release identity")
    negatives=data.get("recall",{}).get("negativeControls",[])
    if any(n.get("incorrectConfirmedIds") for n in negatives): errors.append("Negative-control article incorrectly confirmed")
    return {"errors":errors,"counts":{"families":report["families"],"versions":report["versions"],"chronicleNodes":report["chronicleNodes"],
                                      "missingEvidence":report["missingEvidence"],"confirmedRecentReleases":len(releases),
                                      "pendingRecentCandidates":len(data["digest"].get("pending",[]))}}


def main():
    def read(name):return json.loads((ROOT/name).read_text(encoding="utf-8"))
    report=inspect({"models":read("site/data/models.json"),"topics":read("site/data/topics.json"),
                    "digest":read("site/data/model-releases-30d.json"),"recall":read("site/data/release-recall-status.json")},
                   read("config/chronicle-release-links.json"))
    print("System audit:",json.dumps(report,ensure_ascii=False))
    return 1 if report["errors"] else 0


if __name__=="__main__":raise SystemExit(main())
