"""Run-local projection of release proofs and durable cross-cycle ledger; no catalog writes."""
from __future__ import annotations

from collections import defaultdict
import re
from datetime import date, datetime, timedelta

try:
    from scripts.model_release_evidence import (release_name, launch_name, launch_names, body_launch_name, key, evidence_item, evidence_rejection, fingerprint, proof_key, ledger_record, prior_eligible, STAGE_WARNING)
    from scripts.model_observation_normalization import normalize_url
except ModuleNotFoundError:
    from model_release_evidence import (release_name, launch_name, launch_names, body_launch_name, key, evidence_item, evidence_rejection, fingerprint, proof_key, ledger_record, prior_eligible, STAGE_WARNING)
    from model_observation_normalization import normalize_url

def collect_release_proofs(families, updates, sources, status, vendor_topics, today, previous=None, outcomes=None):
    source_by_id = {s["id"]: s for s in sources}
    source_status = {s["id"]: s for s in status.get("sources", [])}
    vendor_group = {vendor.casefold(): topic for topic, vendors in vendor_topics.items() for vendor in vendors}
    groups = defaultdict(list)
    conflicts = defaultdict(set)
    fam_by_id = {f["id"]: f for f in families}
    def report(item, reason):
        if outcomes is None or not item.get("id") or item.get("official") is not True:
            return
        if item.get("updateType") not in {"release", "model-release", "model-card", "announcement"}:
            return
        try:
            day = date.fromisoformat(str(item.get("publishedAt") or item.get("firstSeenAt")
                                         or item.get("discoveredAt"))[:10])
        except ValueError:
            return
        if today - timedelta(days=29) <= day <= today:
            outcomes[item["id"]] = {"sourceUpdateId": item["id"], "modelFamilyId": item.get("modelId"),
                                      "sourceId": item.get("sourceId"), "candidateDay": day.isoformat(),
                                      "reason": reason}

    for item in updates:
        family = fam_by_id.get(item.get("modelId"))
        source = source_by_id.get(item.get("sourceId"))
        if not family or family.get("category") not in {"video", "image", "llm", "music", "tts", "audio", "3d"} or not source:
            report(item, "unmapped-family-or-source")
            continue
        topic = vendor_group.get(str(family.get("vendor", "")).casefold())
        if not topic or vendor_group.get(str(source.get("vendor", "")).casefold()) != topic:
            report(item, "publisher-family-mismatch")
            continue
        if item.get("official") is not True or source.get("official") is not True or not source.get("active"):
            report(item, "source-not-approved")
            continue
        name = body_launch_name(item) or launch_name(item.get("title"))
        if not name:
            title = str(item.get("title") or "")
            reason = ("needs-release-stage-review" if re.search(
                r"\b(?:preview|alpha|beta|early access|coming soon|waitlist)\b|预览|内测|公测|灰度|即将", title, re.I)
                      else "needs-primary-release-article" if item.get("updateType") == "model-card"
                      else "needs-explicit-release-title")
            report(item, reason)
            continue
        for name in ([body_launch_name(item)] if body_launch_name(item) else launch_names(item.get("title"))):
            identity = (family["id"], key(name))
            try:
                conflicts[identity].add(date.fromisoformat(str(item.get("publishedAt"))[:10]).isoformat())
            except ValueError:
                pass
            proof = evidence_item(item, source, source_status.get(source["id"]), today, name)
            if proof:
                groups[identity].append(proof)
                report(item, "needs-current-source-observation")
            else:
                report(item, evidence_rejection(item, source, source_status.get(source["id"]), today))

    # Persist only source-validated, structured-date observations. A later
    # independent article may corroborate an earlier one even if its origin
    # is temporarily offline. A retained record never becomes a fresh read.
    ledger = {}
    current_keys = set()
    if previous is not None:
        if previous.get("proofLedgerSchema") not in (None, "release-proof-ledger/v1"):
            raise ValueError("Unknown release proof ledger schema")
        for record in previous.get("proofLedger", []):
            body = {k: record[k] for k in ("modelFamilyId", "proof", "sourceConfigHash")}
            if record.get("id") != fingerprint(body) or record["id"] in ledger:
                raise ValueError("Invalid stored release proof")
            ledger[record["id"]] = dict(record)
        # A genuinely newer observation of the same publisher article with
        # incompatible wording/date quarantines prior proof, even if the new
        # observation itself is not a qualifying release statement.
        for record in ledger.values():
            proof = record["proof"]
            state = source_status.get(proof["sourceId"], {})
            checked = state.get("checkedAt")
            if state.get("error") or state.get("deferred") or not checked:
                continue
            try:
                newer = datetime.fromisoformat(checked.replace("Z", "+00:00")) > datetime.fromisoformat(proof["observedAt"].replace("Z", "+00:00"))
            except (ValueError, TypeError):
                newer = False
            if not newer:
                continue
            for obs in state.get("publicationObservations", []):
                if normalize_url(obs.get("url") or "") != proof["sourceUrl"]:
                    continue
                if (obs.get("modelId") != record["modelFamilyId"]
                        or obs.get("title") != proof["title"]
                        or str(obs.get("publishedAt") or "")[:10] != proof["publishedAt"]
                        or any(u.get("sourceId") == proof["sourceId"]
                               and normalize_url(u.get("url") or "") == proof["sourceUrl"]
                               and u.get("title") == obs.get("title")
                               and u.get("publishedAt") == obs.get("publishedAt")
                               and u.get("publicationObservedAt") == checked
                               and STAGE_WARNING.search(str(u.get("summary") or ""))
                               for u in updates)):
                    record["quarantineReason"] = "later-publisher-observation-conflict"
                    break
        captured = {(r["modelFamilyId"], proof_key(r["proof"]), r["sourceConfigHash"]): r
                    for r in ledger.values() if not r.get("quarantineReason")}
        for identity, proofs in list(groups.items()):
            for proof in proofs:
                state = source_status[proof["sourceId"]]
                # Legacy cached rows are insufficient for future cross-run use.
                if ("publicationObservations" not in state or state.get("deferred")
                        or not status.get("checkedAt") or state.get("checkedAt") != status["checkedAt"]):
                    continue
                source = source_by_id[proof["sourceId"]]
                record = ledger_record(identity[0], proof, source)
                if not prior_eligible(record, source, fam_by_id.get(identity[0]), vendor_group, today):
                    continue
                match = (identity[0], proof_key(proof), record["sourceConfigHash"])
                if match not in captured:
                    ledger[record["id"]] = record
                    captured[match] = record
                current_keys.add((identity, proof_key(proof)))
        # The ordinary grouping may include a previously successful deferred
        # source. In production it must pass the same persisted-proof gate as
        # all other retained observations, never count as a new read.
        for identity in list(groups):
            groups[identity] = [p for p in groups[identity] if (identity, proof_key(p)) in current_keys]
            if not groups[identity]:
                del groups[identity]
        for record in ledger.values():
            proof = record["proof"]
            fid = record["modelFamilyId"]
            identity = (fid, key(proof["modelName"]))
            if identity not in groups or not any(k[0] == identity for k in current_keys):
                continue
            source = source_by_id.get(proof["sourceId"])
            if not prior_eligible(record, source, fam_by_id.get(fid), vendor_group, today):
                continue
            # The old proof may not override a conflicting current date.
            if all(proof_key(p) != proof_key(proof) for p in groups[identity]):
                groups[identity].append(proof)
            conflicts[identity].add(proof["publishedAt"])
        # Never choose between a quarantined assertion and a fresh assertion
        # for the same model without an explicit correction review.
        for record in ledger.values():
            if record.get("quarantineReason"):
                proof = record["proof"]
                identity = (record["modelFamilyId"], key(proof["modelName"]))
                if identity in groups:
                    conflicts[identity].add("quarantined-publisher-observation")
    return groups, conflicts, fam_by_id, ledger, current_keys
