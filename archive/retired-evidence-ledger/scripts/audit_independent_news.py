"""Compare a held-out editorial cohort to observed and persisted layers, read-only."""
from datetime import date, datetime
import re
from zoneinfo import ZoneInfo

try:
    from scripts.collect_release_recall import url_key
except ModuleNotFoundError:
    from collect_release_recall import url_key

DAY = re.compile(r"^20\d{2}-\d{2}-\d{2}$")
CATEGORIES = ("video", "image", "llm", "audio")

def beijing_day(value):
    try:
        t = datetime.fromisoformat(value)
        return t.astimezone(ZoneInfo("Asia/Shanghai")).date() if t.tzinfo else None
    except (TypeError, ValueError):
        return None

def evidence_url(value):
    return (url_key(value) or "", value.partition("#")[2]) if isinstance(value,str) else ("","")

def match_observation(expected, rows):
    url = evidence_url(expected["sourceUrl"])
    found = [row for row in rows if url in [evidence_url(u) for u in row.get("officialArticleUrls",[])]]
    return min((r["firstSeenAt"] for r in found if beijing_day(r.get("firstSeenAt"))),default=None)

def audit_independent(cohort, releases, products, discovery, source_monitor):
    sources = {r["id"]:r for r in products.get("sources",[]) if r.get("role")!="discovery"}
    result = []
    for expected in cohort["items"]:
        stage = expected["stage"]
        url = evidence_url(expected["sourceUrl"])
        day = expected["publisherDay"]
        if not DAY.fullmatch(day) or expected["datePrecision"]!="day" or expected["category"] not in CATEGORIES:
            raise ValueError(f"Unsupported expected sample: {expected['id']}")
        if stage == "platform-integration":
            matches = [r for r in products.get("events",[]) if
                       r.get("claimType")=="first-party-product-changelog" and r.get("updateType")=="model-integration"
                       and sources.get(r.get("sourceId"),{}).get("vendor")==expected["platform"]
                       and str(r.get("featureName","")).casefold()==expected["modelName"].casefold()
                       and r.get("publisherCalendarDay")==day and evidence_url(r.get("sourceUrl"))==url]
            # An explicitly reviewed product article can backfill the exact fact
            # before a recurring adapter exists. It does not count as automatic.
            matches += [r for r in products.get("reviewedObservations",[]) if
                        r.get("kind")=="模型接入" and r.get("observationMethod")=="官方文章发布日期"
                        and r.get("brand")==expected["platform"]
                        and sources.get(r.get("sourceId"),{}).get("vendor")==expected["platform"]
                        and evidence_url(sources[r["sourceId"]].get("url"))==url
                        and str(r.get("modelName","")).casefold()==expected["modelName"].casefold()
                        and r.get("releaseDate")==day and evidence_url(r.get("sourceUrl"))==url]
        elif stage == "formal-release":
            matches = [r for r in releases.get("items",[]) if r.get("modelVersionId")==expected["modelVersionId"]
                       and str(r.get("publishedAt",""))[:10]==day and evidence_url(r.get("url"))==url
                       and r.get("verifiedAt") and r.get("verificationStatus")!="pending"]
        elif stage == "model-update":
            matches = [r for r in releases.get("verifiedStages",[]) if r.get("modelVersionId")==expected["modelVersionId"]
                       and r.get("stage")==stage and r.get("stageDate")==day and evidence_url(r.get("url"))==url
                       and r.get("verifiedAt") and r.get("verificationStatus")!="pending"]
        else:
            raise ValueError(f"Unknown sample stage: {stage}")
        observed = match_observation(expected,discovery.get("items",[]))
        observed_day = beijing_day(observed)
        lag = (observed_day-date.fromisoformat(day)).days if observed_day else None
        result.append({**expected,"firstDiscoveryObservedAt":observed,"observedCalendarDayLag":lag if lag is not None and lag>=0 else None,
                       "exactSnapshotMatch":bool(matches),"snapshotEvidenceIds":[r["id"] for r in matches],"liveRendering":"not-measured"})
    counts = {k:{"matched":sum(r["exactSnapshotMatch"] for r in result if r["category"]==k),
                 "expected":sum(r["category"]==k for r in result)} for k in CATEGORIES}
    source_issues = [{"id":s.get("id"),"attemptState":"deferred" if s.get("deferred") else "failed" if s.get("error") else "read",
                      "parserState":s.get("resultStatus"),"lastSuccessAt":s.get("lastSuccessAt"),"lastMatchAt":s.get("lastMatchAt"),
                      "nextAttemptAt":s.get("nextAttemptAt"),"error":s.get("error")}
                     for s in source_monitor.get("sources",[]) if s.get("active") and (s.get("deferred") or s.get("error") or s.get("resultStatus")=="zero-match")]
    return {"cohort":cohort["cohort"],"coverage":counts,"samples":result,"sourceIssues":source_issues,
            "precision":"Publisher dates are calendar days, not precise latency. Missing first observation and live rendering are not zero."}
