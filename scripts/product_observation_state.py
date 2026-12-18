"""Merge product observations without requests or filesystem access.

The caller owns the snapshot write and decides whether a source may be read.
Event IDs, historical observations, and exact summary evidence bindings remain
stable; the mutable events index is local to one collection run.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib

try:
    from scripts.collect_product_state import parse_stamp
    from scripts.product_model_watch import (
        china_calendar_day, REVIEW_CALENDAR_DAYS, RETIRED_PRODUCT_SOURCE_IDS,
    )
except ModuleNotFoundError:
    from collect_product_state import parse_stamp
    from product_model_watch import (
        china_calendar_day, REVIEW_CALENDAR_DAYS, RETIRED_PRODUCT_SOURCE_IDS,
    )

PRODUCT_SURFACE_PARSER_VERSION=2

def correct_model_improvement(row):
    """Correct a derived label using existing first-party tags, without re-observing."""
    if (row.get("claimType")=="first-party-product-changelog"
            and row.get("publisherLabel")=="Improvement"
            and row.get("productArea")=="Models"
            and row.get("updateType")=="model-integration"):
        return {**row,"updateType":"product-improvement"}
    return row


def retained_events(previous, now):
    """Keep historical events except retired sources and expired discovery reports."""
    return {e["id"]:correct_model_improvement(e) if e.get("sourceId")=="higgsfield-changelog" else e
            for e in previous.get("events",[]) if e.get("sourceId") not in RETIRED_PRODUCT_SOURCE_IDS and (e.get("claimType")!="external-product-report" or (parse_stamp(e.get("reportPublishedAt")) or datetime.min.replace(tzinfo=timezone.utc))>=now-timedelta(days=7))}


def merge_source_observations(spec, old, entries, fresh, events, now):
    """Update the run-local event index; return entries, parser version and evidence."""
    stamp=now.isoformat(timespec="seconds")
    evidence_candidates=[]
    # A canonical URL change can change observation IDs, so LibTV starts a new baseline.
    surface_version=PRODUCT_SURFACE_PARSER_VERSION+(1 if spec["id"] in {"oiioii-agent-home","libtv-home"} else 0)
    surface_migration=(spec.get("type")=="product-surface" and old.get("surfaceParserVersion")!=surface_version)
    # Absence from home marketing/navigation is NOT a withdrawal or
    # delisting; preserve historical observations, track only current view.
    merged={k:{**v,"visibleInLatestRead":False} for k,v in entries.items()}
    for k,value in fresh.items():
        value=dict(value)
        body=value.pop("_summaryBody","")
        prev=entries.get(k,{})
        merged[k]={**value,"firstObservedAt":prev.get("firstObservedAt") or stamp,"lastObservedAt":stamp,"visibleInLatestRead":True}
        if k in entries and value.get("claimType") in {"first-party-product-changelog","first-party-product-milestone","first-party-social-post"}:
            # An improved parser can correct the existing record, without
            # making a duplicate event or resetting the original observation.
            original_stamp=prev.get("firstObservedAt")
            eid=hashlib.sha256((spec["id"]+"|"+k+"|"+str(original_stamp)).encode()).hexdigest()
            old_event=events.get(eid)
            if old_event and old_event.get("sourceId")==spec["id"]:
                if value.get("claimType")=="first-party-social-post":
                    events[eid]={**old_event,**value}
                elif old_event.get("featureName")==value.get("featureName") and old_event.get("publisherCalendarDay")==value.get("publisherCalendarDay") and old_event.get("publisherCalendarMonth")==value.get("publisherCalendarMonth"):
                    updated={**old_event,**value}
                    if old_event.get("summaryMethod")=="official-body-rule-v1" and "summaryMethod" not in value:
                        updated.pop("summaryZh",None)
                        updated.pop("summaryMethod",None)
                    events[eid]=updated
        if k not in entries:
            if value.get("claimType")=="external-product-report":
                kind="external-product-report"
            elif value.get("claimType")=="first-party-social-post":
                kind="new-official-social-post" if old.get("lastSuccessAt") else "baseline-official-social-post"
            elif value.get("claimType")=="first-party-store-version":
                kind="store-version-or-notes-changed" if old.get("lastSuccessAt") else "baseline-store-version"
            elif value.get("claimType")=="first-party-product-milestone":
                kind="new-product-milestone" if old.get("lastSuccessAt") else "baseline-product-milestone"
            elif value.get("claimType")=="first-party-developer-change":
                kind="new-developer-change" if old.get("lastSuccessAt") else "baseline-developer-change"
            elif value.get("claimType")=="first-party-plugin-release":
                kind="new-plugin-release" if old.get("lastSuccessAt") else "baseline-plugin-release"
            elif value.get("claimType")=="first-party-product-changelog":
                old_day=(china_calendar_day(now)-timedelta(days=REVIEW_CALENDAR_DAYS-1)).isoformat()
                kind=("historical-changelog-backfill" if value.get("publisherCalendarDay","")<old_day else
                      "new-changelog-entry" if old.get("lastSuccessAt") else "baseline-changelog-entry")
            elif value.get("claimType")=="first-party-product-surface":
                kind="new-product-surface" if old.get("lastSuccessAt") and not surface_migration else "baseline-product-surface"
            else:
                kind="new-visible-label" if old.get("lastSuccessAt") else "baseline-visible-label"
            eid=hashlib.sha256((spec["id"]+"|"+k+"|"+stamp).encode()).hexdigest()
            events[eid]={"id":eid,"sourceId":spec["id"],"sourceUrl":spec["url"],"kind":kind,
                         "observedAt":stamp,"releaseDate":None,**value}
        # Only exact first-party dated events may supply semantic summary evidence.
        if value.get("claimType") in {"first-party-product-changelog","first-party-product-milestone","first-party-plugin-release","first-party-developer-change"}:
            eid=hashlib.sha256((spec["id"]+"|"+k+"|"+str(prev.get("firstObservedAt") or stamp)).encode()).hexdigest()
            event=events.get(eid)
            if event and event.get("sourceId")==spec["id"] and event.get("featureName")==value.get("featureName") and event.get("publisherCalendarDay")==value.get("publisherCalendarDay") and event.get("publisherCalendarMonth")==value.get("publisherCalendarMonth") and event.get("sourceUrl")==value.get("sourceUrl",spec["url"]):
                digest=hashlib.sha256(body.encode()).hexdigest() if body else None
                if event.get("semanticEvidenceHash")!=digest:
                    event={k2:v2 for k2,v2 in event.items() if k2 not in {"semanticSummaryZh","semanticSummaryModel","semanticEvidenceHash"}}
                if digest:
                    event={**event,"semanticEvidenceHash":digest}
                events[eid]=event
                day=value.get("publisherCalendarDay","")
                oldest=(china_calendar_day(now)-timedelta(days=6)).isoformat()
                if digest and oldest<=day<=china_calendar_day(now).isoformat() and not event.get("semanticSummaryZh"):
                    candidate={"id":eid,"day":day,"title":value.get("featureName",""),"sourceUrl":event["sourceUrl"],"hash":digest,"body":body}
                    evidence_candidates.append(candidate)
    return merged, surface_version, evidence_candidates
