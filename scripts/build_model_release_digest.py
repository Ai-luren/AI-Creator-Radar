#!/usr/bin/env python3
"""Build the 30-day release view from version-level official evidence."""
from __future__ import annotations

import argparse
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

try:
    from scripts.collect_models import non_release_title
    from scripts.collect_resolve_model_leads import candidate_rows, reconcile_candidate_dates, title_agrees
    from scripts.collect_release_recall import url_key
    from scripts.collect_semantic_summaries import cached_model_reading, analysis_candidates, reviewed_descriptions
    from scripts.single_source_reading import confirmed_items
except ModuleNotFoundError:
    from collect_models import non_release_title
    from collect_resolve_model_leads import candidate_rows, reconcile_candidate_dates, title_agrees
    from collect_release_recall import url_key
    from collect_semantic_summaries import cached_model_reading, analysis_candidates, reviewed_descriptions
    from single_source_reading import confirmed_items

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "site/data/models.json"
OUTPUT = ROOT / "site/data/model-releases-30d.json"
UPDATES = ROOT / "site/data/model-updates.json"
RESOLUTION = ROOT / "site/data/lead-resolution.json"


CATEGORIES = ("video", "image", "llm", "music", "tts", "audio", "3d")


# Source-reviewed dispositions: identity, date, original URL and title must
# still match. Stage records must remain in the verified-stage projection.
# Never mark other rows with the same model or rolling URL as verified.
REVIEWED_PENDING_DISPOSITIONS = {
    "98d2bdcffca1339e0a": ("qwen-audio-realtime", "2026-11-23", "https://www.alibabacloud.com/help/zh/model-studio/newly-released-models", "qwen-audio-3.1-live", "stage-v48-qwen-0001"),
    "9b4e4228387e830531": ("gpt-live", "2026-11-20", "https://community.openai.com/t/gpt-live-1-1-has-arrived-in-the-api/1418537", "GPT-Live-1.1 has arrived in the API", "stage-radar-20261126-gpt-live-1-1-api"),
    "633fc816a4a57ffa07": ("mureka", "2026-11-17", "https://platform.mureka.ai/docs/en/changelog.html", "Duration control for Prompt to song and instrumental generation: Prompt to song and Generate instrumental now accept the optional duration parameter. With mureka-9.5, set a target duration of 2–5 minutes, or omit it or s", "non-model"),
    "262f5442d739957cd9": ("mureka", "2026-11-12", "https://platform.mureka.ai/docs/en/changelog.html", "Remix API: the mureka-9.5 model is now available to all users ($0.5/song). Supports audio up to 8 minutes, vocal-only / accompaniment-only / instrumental input, optional lyrics, and vocal gender control via prompt. Start", "stage-review-20261126-mureka-mureka-remix-v9-5-api-availability-20261112"),
    "8e450599cbb0276aac": ("gpt", "2026-11-04", "https://openai.com/index/devrev-enterprise-self-service", "DevRev delivers autonomous self-service with GPT-6.1 Sol", "non-model"),
}


def reviewed_pending_disposition(update, verified_stages=()):
    # Reviewed dated stages can resolve the exact observation without changing
    # the underlying discovery data or putting the stage in first-release counts.
    if update.get("official") is True:
        for stage in verified_stages:
            lead = stage.get("reviewedLead")
            if (lead and lead.get("id") == update.get("id")
                    and lead.get("title") == update.get("title")
                    and stage.get("modelFamilyId") == update.get("modelId")
                    and stage.get("stageDate") == str(update.get("publishedAt") or "")[:10]
                    and url_key(stage.get("url")) == url_key(update.get("url"))
                    and stage.get("verifiedAt")):
                return "already-reviewed-stage"
    row=REVIEWED_PENDING_DISPOSITIONS.get(update.get("id"))
    if not row:
        return None
    family,day,url,title,stage_id=row
    if (update.get("modelId")!=family or str(update.get("publishedAt") or "")[:10]!=day
            or url_key(update.get("url"))!=url_key(url) or update.get("title")!=title
            or update.get("official") is not True):
        return None
    if stage_id=="non-model":
        return "reviewed-non-model"
    if any(s.get("id")==stage_id and s.get("modelFamilyId")==family
           and s.get("stageDate")==day and s.get("stage")=="api-availability"
           and s.get("verifiedAt") for s in verified_stages):
        return "already-reviewed-stage"
    return None


def collect_pending(families: list, updates: list, confirmed: list, today: date, verified_stages=()) -> list:
    """Display discovery separately; never infer publication or verification dates."""
    family_map = {family["id"]: family for family in families}
    # Only canonical IDs: retired aliases may point to unrelated derivative products.
    confirmed_keys = {
        (row["modelFamilyId"], str(row["publishedAt"])[:10], url_key(row["url"]))
        for row in confirmed
    }
    def normalize(value):
        return "".join(ch for ch in str(value).casefold() if ch.isalnum())

    confirmed_update_ids = {uid for family in families for version in family.get("versions", [])
                            for uid in (version.get("releaseEvidence") or {}).get("sourceUpdateIds", [])}
    start = today - timedelta(days=29)
    candidates = {}
    for update in updates:
        if (non_release_title(update.get("title")) or update.get("id") in confirmed_update_ids
                or reviewed_pending_disposition(update, verified_stages)):
            continue
        family = family_map.get(update.get("modelId"))
        if not family or update.get("official") is not True:
            continue
        if update.get("updateType") not in {"release", "model-release", "model-card", "announcement"}:
            continue
        category = family.get("category")
        url, title = update.get("url"), update.get("title")
        if category not in CATEGORIES or not isinstance(url, str) or not url.startswith("https://") or not title or not update.get("id"):
            continue
        published = update.get("publishedAt")
        discovered = update.get("firstSeenAt") or update.get("discoveredAt")
        try:
            event_day = date.fromisoformat(str(published or discovered)[:10])
        except ValueError:
            continue
        if not start <= event_day <= today:
            continue
        if published and (family["id"], str(published)[:10], url_key(url)) in confirmed_keys:
            continue
        # Equivalent translated URLs or model-card entries with the same model and date.
        # Do not hide a conflicting date, or collapse distinct models on a rolling URL.
        normalized_title = normalize(title)
        if not published and family["id"] == "suno" and normalized_title == "introducingthev6familyofmusicmodels" and url.rstrip("/") == "https://suno.com/release-notes" and any(v.get("id") == "suno-v6" and v.get("releaseEvidence", {}).get("publishedAt") == "2026-09-09" for v in family.get("versions", [])):
            continue
        if published and any(
            row["modelFamilyId"] == family["id"]
            and str(row["publishedAt"])[:10] == str(published)[:10]
            and normalize(row.get("modelName", "")) in normalized_title
            and normalize(row.get("modelName", ""))
            for row in confirmed
        ):
            continue
        # Reject static assets accidentally extracted as articles.
        if url.split("?", 1)[0].lower().endswith((".svg", ".png", ".jpg", ".jpeg", ".webp", ".css", ".js", ".ico")):
            continue
        key = (family["id"], str(published or discovered)[:10], normalized_title)
        candidate = {
            "id": update["id"], "category": category,
            "vendor": family.get("vendor") or update.get("vendor", ""),
            "title": title, "summary": update.get("summary", ""),
            "url": url, "sourceName": update.get("sourceName", "官方来源"),
            "publishedAt": published, "discoveredAt": discovered,
            "modelFamilyId": family["id"], "updateType": update.get("updateType"),
            "verificationStatus": "pending",
            **({"modelVersion":update["modelVersion"]} if update.get("modelVersion") else {}),
        }
        old = candidates.get(key)
        if old is None or str(candidate.get("discoveredAt") or "") < str(old.get("discoveredAt") or ""):
            candidates[key] = candidate
    return sorted(candidates.values(), key=lambda item: (item["publishedAt"] or item["discoveredAt"] or "", item["id"]), reverse=True)


# Only explicitly reviewed, recent model stages are exposed here.
# Do not promote generic API updates, beta access or later rollout into first releases.
VERIFIED_MODEL_STAGES = {
    ("gpt-live", "gpt-live-1-1", "radar-20261126-gpt-live-1-1-api"),
    ("qwen-audio-realtime", "qwen-audio-3-1-live", "v48-qwen-0001"),
    ("mureka", "mureka-remix-v9-5", "review-20261126-mureka-mureka-remix-v9-5-api-availability-20261112"),
}


REVIEWED_RECENT_STAGES = {"announcement", "preview", "api-availability", "model-update"}


def collect_verified_stages(families: list, today: date, model_only=()) -> list:
    explicit = {(s["modelFamilyId"],s["modelVersionId"],s["chronicleAuditId"]):s for s in model_only if s.get("showInRecent") is True}
    start = today - timedelta(days=29)
    rows = []
    for family in families:
        for version in family.get("versions", []):
            for stage in version.get("historicalMilestones", []):
                key = (family["id"], version["id"], stage.get("chronicleAuditId"))
                reviewed=explicit.get(key)
                allowed=key in VERIFIED_MODEL_STAGES and stage.get("stage")=="api-availability"
                if (reviewed and reviewed.get("stage") in REVIEWED_RECENT_STAGES
                        and str(reviewed.get("sourceName") or "").strip()
                        and (reviewed["stage"] == "preview" or str(reviewed.get("access") or "").strip())
                        and all(stage.get(k) == reviewed.get(k) for k in
                                ("date", "stage", "sourceUrl", "datePrecision", "verifiedAt", "summary", "sourceName", "access", "reviewedLead"))):
                    allowed=True
                if not allowed or stage.get("datePrecision") != "day":
                    continue
                if not stage.get("verifiedAt") or not str(stage.get("sourceUrl", "")).startswith("https://"):
                    continue
                day = date.fromisoformat(stage["date"])
                if not start <= day <= today:
                    continue
                rows.append({
                    "id": "stage-" + key[2], "stageDate": stage["date"], "stage": stage["stage"],
                    "category": family["category"], "vendor": family["vendor"],
                    "modelName": version["name"], "summary": stage.get("summary", ""),
                    "url": stage["sourceUrl"], "sourceName": stage.get("sourceName", "官方来源"),
                    "modelFamilyId": family["id"], "modelVersionId": version["id"],
                    "verifiedAt": stage["verifiedAt"],
                    **({"access": stage["access"]} if stage.get("access") else {}),
                    **({"reviewedLead": stage["reviewedLead"]} if stage.get("reviewedLead") else {}),
                })
    return sorted(rows, key=lambda x: (x["stageDate"], x["id"]), reverse=True)


def daily_research_focus(app,today,reviewed):
    """Compact reading projection, not a new event store or AI recommendation."""
    now=datetime.combine(today,datetime.min.time(),tzinfo=timezone.utc)
    rows=analysis_candidates(app,now,reviewed)
    ordered=sorted((r for r in rows.values() if r["sourceUrl"].startswith("https://")),key=lambda r:(r["day"],r["id"]),reverse=True)
    chosen=[]
    brands=set()
    for row in ordered:
        if row["brand"] in brands:
            continue
        chosen.append(row)
        brands.add(row["brand"])
        if len(chosen)==4:
            break
    if len(chosen)<4:
        chosen.extend([r for r in ordered if r not in chosen][:4-len(chosen)])
    return {"asOf":today.isoformat(),"competitorUpdates":chosen}


# Exact publisher hosts. Third-party API providers and sightings are not product integrations.
PLATFORM_EVIDENCE_HOSTS = {
    "Higgsfield": {"higgsfield.ai", "www.higgsfield.ai"},
    "LibTV": {"libtv.com", "www.libtv.com", "www.liblib.tv"},
    "TapNow": {"tapnow.ai", "tapnow.media", "docs.tapnow.ai"},
    "TapNow（国内）": {"app.tapnow.media"},
    "TapNow（海外）": {"app.tapnow.ai"},
    "OiiOii": {"oiioii.ai", "www.oiioii.ai", "oiioii.tv", "www.oiioii.tv"},
    "Flova": {"flova.ai", "www.flova.ai"},
    "ShotLab": {"aigc.xinpianchang.com", "www.xinpianchang.com"},
    "Updream": {"updream.cn", "www.updream.cn"},
    "Renoise": {"renoise.ai", "renoise.tv"},
    "即梦": {"jimeng.jianying.com"},
    "Dreamina": {"dreamina.capcut.com"},
}


def verified_platform_integrations(families, start, today, stages=()):
    """Project source-backed platform access without generating a new release."""
    rows = {}
    verified_versions = {(r["modelFamilyId"], r["modelVersionId"]) for r in stages if r.get("verifiedAt")}
    for family in families:
        for version in family.get("versions", []):
            proof = version.get("releaseEvidence")
            verified_release = isinstance(proof, dict) and proof.get("verifiedAt")
            if not version.get("name") or not (verified_release or (family["id"], version["id"]) in verified_versions):
                continue
            for event in version.get("accessTimeline") or []:
                if not isinstance(event, dict) or event.get("kind") != "platform":
                    continue
                brand, url, raw_day = event.get("surface"), event.get("sourceUrl"), event.get("date")
                try:
                    day = date.fromisoformat(raw_day)
                    source = urlsplit(url)
                    if (raw_day != day.isoformat() or not start <= day <= today or source.scheme != "https"
                            or source.hostname not in PLATFORM_EVIDENCE_HOSTS.get(brand, ())
                            or source.username or source.password or source.port not in (None, 443)):
                        continue
                except (TypeError, ValueError, AttributeError):
                    continue
                key = (raw_day, brand, family["id"], version["id"])
                rows.setdefault(key, {"brand": brand, "date": raw_day, "modelFamilyId": family["id"],
                    "modelVersionId": version["id"], "modelName": version["name"], "sourceUrl": url,
                    "summary": event.get("detail") or ""})
    return [rows[k] for k in sorted(rows, reverse=True)]


def build(today: date) -> dict:
    families = json.loads(MODELS.read_text(encoding="utf-8"))
    start = today - timedelta(days=29)
    items = []
    for family in families:
        for version in family.get("versions", []):
            evidence = version.get("releaseEvidence")
            if not isinstance(evidence, dict):
                continue
            published = evidence.get("publishedAt") or version.get("releaseDate")
            if not published:
                continue
            try:
                release_day = date.fromisoformat(str(published)[:10])
            except ValueError:
                continue
            if not start <= release_day <= today:
                continue
            items.append({
                "id": evidence["eventId"],
                "publishedAt": published,
                "category": evidence.get("category", family.get("category", "other")),
                "vendor": family.get("vendor", "未知厂商"),
                "modelName": evidence.get("modelName", version.get("name", "未知型号")),
                "summary": evidence.get("summary", ""),
                "access": evidence.get("access", version.get("access", "")),
                "url": evidence["sourceUrl"],
                "sourceName": evidence.get("sourceName", "官方原文"),
                "modelFamilyId": family["id"],
                "modelVersionId": version["id"],
                "evidenceType": evidence.get("evidenceType", "official-release"),
                "verifiedAt": evidence.get("verifiedAt", ""),
                **({"verificationMethod": evidence["verificationMethod"], "corroboratingSources": evidence["corroboratingSources"]}
                   if evidence.get("verificationMethod") == "automatic-dual-official" else {}),
                **({"audioSubtype": evidence["audioSubtype"]} if evidence.get("audioSubtype") else {}),
            })
    items.sort(key=lambda item: (item["publishedAt"], item["vendor"], item["modelName"]), reverse=True)
    updates = json.loads(UPDATES.read_text(encoding="utf-8")).get("items", []) if UPDATES.exists() else []
    resolution = json.loads(RESOLUTION.read_text(encoding="utf-8")) if RESOLUTION.exists() else {}
    # Reading annotation is derived independently; canonical release facts remain intact.
    app_path=MODELS.parent / "app-updates.json"
    app=json.loads(app_path.read_text(encoding="utf-8")) if app_path.exists() else {}
    reading_cache=app.get("semanticModelSummaries",{})
    for row in items:
        reading=cached_model_reading(row,updates,reading_cache)
        if reading:
            row["readingSummaryZh"]=reading
    updates, _ = reconcile_candidate_dates(updates, resolution)
    recovered = [p for p in candidate_rows(resolution) if not any(
        u.get("official") is True and u.get("modelId") == p["modelId"]
        and url_key(u.get("url")) == url_key(p["url"])
        and str(u.get("publishedAt") or "")[:10] == p["publishedAt"][:10]
        and (title_agrees(p["title"], u.get("title") or "") or title_agrees(u.get("title") or "", p["title"])) for u in updates)]
    stages = collect_verified_stages(families, today, json.loads((ROOT / "config/chronicle-release-links.json").read_text(encoding="utf-8")).get("modelOnlyStages", []))
    integrations = verified_platform_integrations(families, start, today, stages)
    pending = collect_pending(families, updates + recovered, items, today, stages)
    # Vendor's own dated release article with explicit release wording confirms on day one
    # (user decision 2026-12-20); labelled official-single-source, never merged into models.json.
    known_versions = {(f["id"], v.get("id")) for f in families for v in f.get("versions", [])}
    taken = {(i["modelFamilyId"], str(i["publishedAt"])[:10]) for i in items}
    single = [i for i in confirmed_items(pending, today)
              if (i["modelFamilyId"], i["publishedAt"]) not in taken
              and (i["modelFamilyId"], i["modelVersionId"]) not in known_versions
              and not any(st.get("modelFamilyId") == i["modelFamilyId"] and st.get("modelVersionId") == i["modelVersionId"] for st in stages)]
    promoted = {i["sourceUpdateId"] for i in single}
    pending = [p for p in pending if p["id"] not in promoted and not any(
        p["modelFamilyId"] == i["modelFamilyId"] and str(p.get("publishedAt") or "")[:10] == i["publishedAt"] for i in single)]
    items = sorted(items + single, key=lambda item: (item["publishedAt"], item["vendor"] or "", item["modelName"]), reverse=True)
    return {
        "schema": "model-release-digest/v2",
        "sourceOfTruth": "site/data/models.json",
        "windowDays": 30,
        "windowStart": start.isoformat(),
        "windowEnd": today.isoformat(),
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "categories": list(CATEGORIES),
        "items": items,
        "verifiedStages": stages,
        **({"platformIntegrations": integrations} if integrations else {}),
        "researchFocus":daily_research_focus(app,today,reviewed_descriptions()),
        "pending": pending,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--today", help="Override date for repeatable generation (YYYY-MM-DD)")
    parser.add_argument("--check", action="store_true", help="Fail if the checked-in digest differs")
    args = parser.parse_args()
    today = date.fromisoformat(args.today) if args.today else datetime.now(timezone.utc).date()
    result = build(today)
    rendered = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.check:
        if not OUTPUT.exists():
            raise SystemExit("30-day release digest is missing")
        previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
        previous.pop("updatedAt", None)
        expected = dict(result)
        expected.pop("updatedAt", None)
        if previous != expected:
            raise SystemExit("30-day release digest is stale; run scripts/build_model_release_digest.py")
        return 0
    OUTPUT.write_text(rendered, encoding="utf-8")
    print(f"Built {len(result['items'])} releases for {result['windowStart']} to {result['windowEnd']}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
