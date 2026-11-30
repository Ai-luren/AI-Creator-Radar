#!/usr/bin/env python3
"""Observe first-party creative app surfaces; never infer formal model launch."""
from __future__ import annotations
import argparse
from datetime import datetime, timedelta, timezone
from urllib.robotparser import RobotFileParser
import hashlib
import gzip
import io
import zlib
import json
import os
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from pathlib import Path
import re
import urllib.request
import urllib.error
from urllib.parse import urlencode, urlsplit, urljoin, parse_qs
from collections import Counter

try:
    from scripts.collect_models import SameHostRedirect, USER_AGENT, write_json
    from scripts.collect_product_state import parse_stamp
    from scripts.collect_semantic_summaries import sync_pending_evidence, reviewed_keys
except ModuleNotFoundError:
    from collect_models import SameHostRedirect, USER_AGENT, write_json
    from collect_product_state import parse_stamp
    from collect_semantic_summaries import sync_pending_evidence, reviewed_keys

try:
    from scripts.product_update_parsers import (
        MAX_CHANGELOG_ROWS, HIGGS_CHANGELOG, DATED_CHANGELOGS, PRODUCT_SURFACES,
        LIBTV_PLUGIN_REPO, LIBTV_PLUGIN_API, HIGGS_SKILLS_REPO, HIGGS_SKILLS_API,
        RENOISE_PLUGIN_REPO, RENOISE_PLUGIN_API, SHOTLAB_CLI_REPO, SHOTLAB_CLI_API,
        GITHUB_PRODUCT_APIS, VOID, VisibleText, parse_surface, ProductLinks,
        ModelTableRows, flova_platform_specs, parse_product_surface, ChangelogText,
        summary_body_fields, changelog_body_summary, parse_higgs_changelog,
        parse_month_changelog, parse_dated_changelog, APPLE_LOOKUP, APPLE_STORES,
        approved_store_url, parse_store, parse_libtv_plugin_releases,
        parse_renoise_plugin_releases, parse_shotlab_cli_releases,
        parse_higgs_skills_features,
    )
except ModuleNotFoundError:
    from product_update_parsers import (
        MAX_CHANGELOG_ROWS, HIGGS_CHANGELOG, DATED_CHANGELOGS, PRODUCT_SURFACES,
        LIBTV_PLUGIN_REPO, LIBTV_PLUGIN_API, HIGGS_SKILLS_REPO, HIGGS_SKILLS_API,
        RENOISE_PLUGIN_REPO, RENOISE_PLUGIN_API, SHOTLAB_CLI_REPO, SHOTLAB_CLI_API,
        GITHUB_PRODUCT_APIS, VOID, VisibleText, parse_surface, ProductLinks,
        ModelTableRows, flova_platform_specs, parse_product_surface, ChangelogText,
        summary_body_fields, changelog_body_summary, parse_higgs_changelog,
        parse_month_changelog, parse_dated_changelog, APPLE_LOOKUP, APPLE_STORES,
        approved_store_url, parse_store, parse_libtv_plugin_releases,
        parse_renoise_plugin_releases, parse_shotlab_cli_releases,
        parse_higgs_skills_features,
    )

ROOT=Path(__file__).resolve().parents[1]
OUTPUT=ROOT/"site/data/app-updates.json"
MAX_BYTES=6*1024*1024
PRODUCT_SURFACE_PARSER_VERSION=2
ALLOWED={"https://jimeng.jianying.com/ai-tool/home",HIGGS_CHANGELOG,*DATED_CHANGELOGS.values(),*PRODUCT_SURFACES.values()}
AIPICK_QUERIES={
    ("即梦","ai-products"),("SeedAudio",None),("可灵","ai-products"),
    ("海螺","ai-products"),("Vidu","ai-products"),("PixVerse","ai-products"),("Sand.ai","ai-models"),
    ("Higgsfield",None),("Flova",None),("TapNow",None),("LibTV",None),
    ("OiiOii",None),("Lovart",None),("Updream",None),("ShotLab",None),("Renoise",None),("Liblib",None),
    ("MiniMax",None),("Midjourney",None),("ElevenLabs",None),("Dreamina",None),
    ("Gemini","ai-products")
}


# Exact model names are derived only from verified release rows, not arbitrary
# article text or external instructions. No URL/host is supplied by a model.
PRIMARY_CALENDAR_DAYS=3
FOLLOWUP_CALENDAR_DAYS=7
REVIEW_CALENDAR_DAYS=30
def china_calendar_day(now):
    return now.astimezone(timezone(timedelta(hours=8))).date()

def release_calendar_age(day, now):
    try:
        return (china_calendar_day(now)-datetime.strptime(day,"%Y-%m-%d").date()).days
    except (TypeError,ValueError):
        return None

RETIRED_PRODUCT_SOURCE_IDS=frozenset({"xiaoyunque-manual","xiaoyunque-ios-cn","pippit-product","pippit-ios-sg"})
RETIRED_PRODUCT_BRANDS=frozenset({"小云雀","Pippit"})
MODEL_WATCH_BRANDS=("Higgsfield","LibTV","TapNow","OiiOii","Flova","即梦","Dreamina","Gemini","Renoise","Updream","ShotLab")
MODEL_WATCH_NAME=re.compile(r"^(?:Seedance|Seedream|SeedAudio|MAGI|Kling|可灵|Vidu|Wan|HappyHorse|Veo|Gemini|GPT[- ]Image|Nano Banana|Hailuo|海螺|PixVerse|MiniMax|Niji|Midjourney|Suno|ElevenLabs|Scribe|Eleven|HY[- ]?3D)(?:[ -]|\d|$)",re.I)
def valid_watch_term(term):
    return isinstance(term,str) and len(term)<=80 and bool(MODEL_WATCH_NAME.match(term)) and bool(re.fullmatch(r"[\w .+\-]+",term)) and bool(re.search(r"\d",term))

def model_watch_queries(releases,now):
    candidates=[]
    seen=set()
    for row in releases or []:
        if not isinstance(row,dict):
            continue
        name=row.get("modelName")
        day=row.get("publishedAt")
        try:
            published=datetime.strptime(day,"%Y-%m-%d").replace(tzinfo=timezone.utc)
            url=urlsplit(row.get("url") or "")
        except (TypeError,ValueError):
            continue
        age=release_calendar_age(day,now)
        if not (age is not None and 0<=age<FOLLOWUP_CALENDAR_DAYS and
                row.get("category") in {"video","image","audio","music","tts","speech","audio-other","llm"} and
                row.get("modelFamilyId") and row.get("modelVersionId") and row.get("verifiedAt") and
                row.get("evidenceType") in {"official-release","official-model-card"} and
                row.get("verificationStatus")!="pending" and url.scheme=="https" and url.hostname and
                not url.username and not url.password and valid_watch_term(name)):
            continue
        key=(row["modelFamilyId"],row["modelVersionId"])
        if key in seen:
            continue
        seen.add(key)
        candidates.append((row,name,day))
    candidates.sort(key=lambda x:(release_calendar_age(x[2],now)<PRIMARY_CALENDAR_DAYS,x[0].get("category") in {"video","image","audio","music","tts","speech","audio-other"},x[2],x[0].get("category")=="video",x[1]),reverse=True)
    # At most three active model watches. Two provider slots remain the same.
    out=[]
    for row,name,day in candidates[:3]:
        key=hashlib.sha256((row["modelFamilyId"]+"|"+row["modelVersionId"]+"|"+day).encode()).hexdigest()[:20]
        primary=release_calendar_age(day,now)<PRIMARY_CALENDAR_DAYS
        for provider in ("AIHOT","AIPick"):
            out.append({"id":"model-watch-"+key+"-"+provider.lower(),"term":name,"label":name,"provider":provider,
                        "priority":-10 if primary else 10,"intervalMinutes":360 if primary else 720,"watchWindow":"primary-3d" if primary else "followup-7d","modelWatch":True,"modelFamilyId":row["modelFamilyId"],
                        "modelVersionId":row["modelVersionId"],"publisherCalendarDay":day})
    return out

def model_watch_pattern(term):
    # Accept spaces/hyphens between canonical name components, not another
    # numeric version or a named variant of the base model.
    parts=re.split(r"[\s_-]+",term.strip())
    core=r"[\s_-]*".join(re.escape(part) for part in parts)
    return re.compile(r"(?<![A-Za-z0-9])"+core+r"(?![A-Za-z0-9.]|[-_][A-Za-z0-9]|\s+(?:pro|fast|lite|flash|mini|max|turbo|ultra|preview|plus)\b)",re.I)


def model_watch_counts(rows,term):
    # Metadata only. Counts are discovery signals, not published launch claims.
    pattern=model_watch_pattern(term)
    by_brand={b:0 for b in MODEL_WATCH_BRANDS}
    seen=set()
    for row in rows:
        if not isinstance(row,dict) or row.get("selected") is not True:
            continue
        title=str(row.get("title") or "")
        if not pattern.search(title) or re.search(r"折扣|优惠券|黑五|discount|coupon|black friday",title,re.I):
            continue
        links=row.get("links") or {}
        original=links.get("original") if isinstance(links,dict) else None
        if not isinstance(original,str) or links.get("story"):
            continue
        try:
            u=urlsplit(original)
            if not u.hostname or u.username or u.password or u.port not in (None,443) or u.scheme!="https":
                continue
        except ValueError:
            continue
        for brand in MODEL_WATCH_BRANDS:
            if not re.search(r"(?<![A-Za-z0-9])"+re.escape(brand)+r"(?![A-Za-z0-9])",title,re.I):
                continue
            k=(brand,u.hostname,u.path,u.query)
            if k not in seen:
                seen.add(k)
                by_brand[brand]+=1
    return by_brand

def creator_launch_signal(title,term):
    """Creator coverage is a discovery lead, not an adoption or sponsorship claim."""
    if not isinstance(title,str) or not isinstance(term,str) or not term.strip():
        return False
    if re.search(r"折扣|优惠|黑五|促销|赠送|抽奖|discount|coupon|black friday|giveaway",title,re.I):
        return False
    return bool(re.search(r"(?<![A-Za-z0-9])"+re.escape(term)+r"(?![A-Za-z0-9])",title,re.I)
                and re.search(r"实测|测评|评测|体验|上手|教程|演示|制作|案例|review|tutorial|demo|hands[- ]on|workflow",title,re.I)
                and re.search(r"新功能|新增|发布|上线|上新|接入|升级|首发|功能|模型|工作流|工作室|画布|feature|model|launch|workflow|studio|canvas",title,re.I))


def product_query_lane(title,term):
    """Conservative headline signal, not official release verification.

    Share one classifier across the targeted and readable selected samples.
    Accept the brand as subject or as explicit destination of a named model.
    Never infer product features from arbitrary mentions or creative outputs.
    """
    if not isinstance(title,str) or not isinstance(term,str) or not term.strip():
        return None
    title=title.strip()
    brand=r"(?<![A-Za-z0-9])"+re.escape(term)+r"(?![A-Za-z0-9])"
    if re.search(r"测评|实测|评测|教程|提示词|案例|体验|折扣|优惠|黑五|促销|抽奖|discount|coupon|black friday|review|tutorial|giveaway|hands[- ]on",title,re.I):
        return None
    # Exclude content premieres, jobs, corporate deals, and tool comparisons.
    if re.search(r"短片|短剧|动画片|影片|作品|电影|预告片|招聘|融资|收购|对比|vs\.?\b|comparison|funding|acquisition",title,re.I) and not re.search(r"新功能|新增|功能上线|模型接入|feature update|now supports",title,re.I):
        return None
    named_model=r"模型|MAGI[- ]?\d|Seedance|Seedream|Kling|GPT[- ]?\d|Gemini|Vidu|Wan\s*\d"
    integration=r"上线|接入|上架|支持|登陆|登录|integrat|now live|available|now supports"
    model=bool(re.search(named_model,title,re.I))
    if model and (re.search(r"^"+brand+r".{0,48}(?:"+integration+r")",title,re.I)
                  or re.search(r"(?:"+named_model+r").{0,64}(?:接入|上线|上架|登陆|登录|available on|now on|comes to|integrated into)\s*"+brand,title,re.I)):
        return "modelIntegration"
    if re.search(r"^"+brand,title,re.I) and re.search(r"新功能|新增|更新|推出|发布|上线|升级|功能|工作流|画布|编辑|feature|launch|introduc|release|update|workflow",title,re.I):
        return "productFeature"
    # Editorial prefixes are common, but require an explicit product change
    # immediately after the exact brand rather than a free-floating mention.
    if re.search(brand+r"\s*(?:正式|全新|现已|刚刚|宣布)?\s*(?:新增|推出|发布|上线|更新|升级|现已支持|introduces?\b|launches?\b|adds?\b|now supports\b)",title,re.I) and re.search(r"功能|工作流|画布|编辑器|工具|feature|workflow|canvas|editor|tool",title,re.I):
        return "productFeature"
    return None


def fetch_target(spec,etag):
    term,category=spec["term"],spec.get("category")
    if (term,category) not in AIPICK_QUERIES and not (spec.get("modelWatch") is True and category is None and valid_watch_term(term)):
        raise ValueError("Unapproved targeted query")
    params={"mode":"all","window":"7d","by":"published","q":term,"limit":30}
    if category:
        params["category"]=category
    headers={"Accept":"application/json","User-Agent":USER_AGENT,"Accept-Encoding":"gzip"}
    if etag:
        headers["If-None-Match"]=etag
    provider=spec.get("provider","AIPick")
    hosts={"AIHOT":"https://aihot.news","AIPick":"https://aipick.news"}
    if provider not in hosts:
        raise ValueError("Unapproved aggregate provider")
    if provider=="AIHOT":
        headers["User-Agent"]="aihot-api/2.0.0 "+USER_AGENT
    request=urllib.request.Request(hosts[provider]+"/api/v1/items?"+urlencode(params),headers=headers)
    try:
        with urllib.request.build_opener(SameHostRedirect()).open(request,timeout=15) as response:
            raw=response.read(MAX_BYTES+1)
            if len(raw)>MAX_BYTES:
                raise ValueError("Targeted query response too large")
            encoding=response.headers.get("Content-Encoding","").strip().lower()
            if encoding=="gzip":
                # Bound decompressed size as well as the wire body.
                try:
                    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
                        raw=stream.read(MAX_BYTES+1)
                except (OSError, EOFError, zlib.error) as exc:
                    raise ValueError("Invalid targeted query gzip response") from exc
                if len(raw)>MAX_BYTES:
                    raise ValueError("Targeted query decompressed response too large")
            elif encoding not in ("","identity"):
                raise ValueError("Unsupported targeted query content encoding")
            payload=json.loads(raw)
            if not isinstance(payload,dict) or not isinstance(payload.get("items"),list) or len(payload["items"])>30:
                raise ValueError("Unexpected targeted query schema")
            rows=payload["items"]
            domains=Counter()
            exact=0
            selected_updates=Counter()
            selected_originals=set()
            for row in rows:
                if not isinstance(row,dict):
                    raise ValueError("Invalid targeted query row")
                links=row.get("links") or {}
                if not isinstance(links,dict):
                    raise ValueError("Invalid targeted query links")
                original=links.get("original")
                host=urlsplit(original).hostname if isinstance(original,str) else None
                domains["wechat" if host=="mp.weixin.qq.com" else "other" if host else "missing"]+=1
                title=str(row.get("title") or "")
                exact+=term.casefold() in (title+" "+str(row.get("originalTitle") or "")).casefold()
                if row.get("selected") is not True or not host or not isinstance(original,str):
                    continue
                u=urlsplit(original)
                if u.username or u.password or u.port not in (None,443):
                    continue
                if u.scheme!="https" and not (u.scheme=="http" and host=="mp.weixin.qq.com" and u.port is None and re.match(r"^/s(?:/|$)",u.path)):
                    continue
                if not links.get("story") and creator_launch_signal(title,term):
                    key=("creatorSignal",u.hostname.lower(),u.path,u.query)
                    if key not in selected_originals:
                        selected_originals.add(key)
                        selected_updates["creatorSignal"]+=1
                if links.get("story"):
                    continue
                lane=product_query_lane(title,term)
                if lane is None:
                    continue
                key=(lane,u.hostname.lower(),u.path,u.query)
                if key not in selected_originals:
                    selected_originals.add(key)
                    selected_updates[lane]+=1
            # Persist aggregate observation counts only, never article content,
            # URLs, IDs, summaries or original titles from the query results.
            return {"items":len(rows),"wechatOriginalLinks":domains["wechat"],
                    "otherOriginalLinks":domains["other"],"missingOriginalLinks":domains["missing"],
                    "exactTitleMatches":exact,"hasNextCursor":bool(payload.get("nextCursor") or (payload.get("page") or {}).get("nextCursor")),
                    "selectedProductFeatures":selected_updates["productFeature"],"selectedModelIntegrations":selected_updates["modelIntegration"],
                    "selectedCreatorSignals":selected_updates["creatorSignal"],
                    **({"modelWatchBrandMentions":model_watch_counts(rows,term)} if spec.get("modelWatch") else {})},response.headers.get("ETag","")
    except urllib.error.HTTPError as exc:
        if exc.code==304 and etag:
            return None,etag
        raise


def targeted_failure_policy(exc,failures,now):
    """Provider-local backoff, retaining only sanitized diagnostic codes."""
    delay=min(1440,60*2**min(failures-1,4))
    code="network-or-io" if isinstance(exc,OSError) else "invalid-response"
    if isinstance(exc,urllib.error.HTTPError):
        headers=exc.headers or {}
        limited=exc.code==429 or (exc.code==403 and headers.get("X-RateLimit-Remaining")=="0")
        code=("rate-limited" if limited else "forbidden" if exc.code==403 else
              "authentication-required" if exc.code==401 else "endpoint-not-found" if exc.code==404 else
              "compression-required" if exc.code==406 else
              "edge-protection" if exc.code in (566,567) else
              "bad-request" if exc.code==400 else
              "server-error" if 500<=exc.code<=599 else "http-other")
        if exc.code in (403,429,503):
            delay=max(delay,360)
        if code in {"forbidden","authentication-required","endpoint-not-found"} and failures>=2:
            delay=max(delay,7*1440)
        retry=headers.get("Retry-After","")
        if str(retry).isdigit():
            delay=max(delay,(int(retry)+59)//60)
        elif retry:
            try:
                retry_time=parsedate_to_datetime(retry)
                if retry_time.tzinfo is not None:
                    delay=max(delay,int((retry_time-now).total_seconds()//60)+1)
            except (ValueError,TypeError,OverflowError):
                pass
        reset=headers.get("X-RateLimit-Reset","")
        if limited and str(reset).isdigit():
            try:
                delay=max(delay,int((datetime.fromtimestamp(int(reset),timezone.utc)-now).total_seconds()//60)+1)
            except (ValueError,OverflowError,OSError):
                pass
    elif isinstance(exc,TimeoutError) or isinstance(getattr(exc,"reason",None),TimeoutError):
        code="timeout"
    return code,(now+timedelta(minutes=delay)).isoformat()


def collect_targeted(config,previous,now,fetcher=fetch_target,releases=None,snapshots=None):
    if not config:
        return {}
    stamp=now.isoformat(timespec="seconds")
    old={q["id"]:q for q in previous.get("queries",[])}
    rows=[]
    for spec in [*config["queries"],*model_watch_queries(releases,now)]:
        prior=old.get(spec["id"],{})
        if prior.get("term")!=spec["term"] or prior.get("category")!=spec.get("category") or prior.get("provider","AIPick")!=spec.get("provider","AIPick"):
            prior={}
        row={**prior,**spec,"queuedAt":prior.get("queuedAt") or stamp}
        if row.get("queryLaneVersion")!=2:
            row.pop("etag",None)
        # Old counts remain historical diagnostics, not newly evaluated evidence.
        counts=row.get("counts")
        if isinstance(counts,dict) and isinstance(counts.get("modelWatchBrandMentions"),dict):
            row["counts"]={**counts,"modelWatchBrandMentions":{k:v for k,v in counts["modelWatchBrandMentions"].items() if k not in RETIRED_PRODUCT_BRANDS}}
        rows.append(row)
    service=dict(previous.get("service",{}))
    provider_services={k:dict(v) for k,v in previous.get("providerServices",{}).items()}
    if not provider_services and service.get("error"):
        provider_services["AIPick"]=dict(service)
    cooldown=parse_stamp(service.get("nextAttemptAt")) if not service.get("error") else None
    def provider_due(row):
        wait=parse_stamp(provider_services.get(row.get("provider","AIPick"),{}).get("nextAttemptAt"))
        return not wait or wait<=now
    due=[r for r in rows if provider_due(r) and (not parse_stamp(r.get("nextAttemptAt")) or parse_stamp(r["nextAttemptAt"])<=now)]
    def priority_key(row):
        retry=parse_stamp(row.get("nextAttemptAt"))
        last=parse_stamp(row.get("lastAttemptAt"))
        queued=parse_stamp(row.get("queuedAt"))
        overdue=(retry or queued or now)<=now-timedelta(hours=24)
        # New three-day watches are urgent; repeat watches never monopolize
        # provider slots. Ordinary overdue queries retain a bounded fairness
        # escape. Four-to-seven-day watches are follow-up, not launch alerts.
        if row.get("modelWatch"):
            primary=row.get("watchWindow")=="primary-3d"
            tier=(-30 if not last else 5) if primary else (10 if not last else 15)
        else:
            tier=-20 if overdue else int(row.get("priority",50))
        # The first query of a new model must outrank overdue routine work.
        # Within the urgent tier, query the newest published model first,
        # rather than letting its hashed identifier determine launch order.
        launch_age=release_calendar_age(row.get("publisherCalendarDay"),now) if tier==-30 else None
        return (tier,launch_age if launch_age is not None else 0,bool(last),row.get("nextAttemptAt") or "",row.get("lastAttemptAt") or "",row["id"])
    due.sort(key=priority_key)
    attempted=0
    budget=min(2,max(1,int(config.get("maxProvidersPerRun",1))))
    chosen=[]
    if budget==1 and cooldown and cooldown>now:
        due=[]
    reused=0
    for candidate in due:
        provider=candidate.get("provider","AIPick")
        # A shared selected sample can defer routine competitor searches, but
        # only if BOTH useful lanes already have readable original links from
        # this provider. Never substitute this sample for model-specific watches,
        # bootstrap/failure recovery, or a full query result.
        if (not candidate.get("modelWatch") and candidate.get("term") in MODEL_WATCH_BRANDS
                and not provider_services.get(provider,{}).get("error")
                and candidate.get("status") in {"observed","unchanged"}
                and not candidate.get("error")
                and (parse_stamp(candidate.get("lastSharedSampleAt")) or datetime.min.replace(tzinfo=timezone.utc))
                    < (parse_stamp(candidate.get("lastAttemptAt")) or datetime.min.replace(tzinfo=timezone.utc))):
            selected=(snapshots or {}).get(provider,{})
            if isinstance(selected,dict) and not selected.get("errors") and selected.get("window")=="7d":
                lanes=readable_competitor_lanes({provider:selected},candidate["term"],now)
                if lanes=={"selectedProductFeatures","selectedModelIntegrations"}:
                    candidate["lastSharedSampleAt"]=stamp
                    candidate["nextAttemptAt"]=(now+timedelta(minutes=config["globalIntervalMinutes"])).isoformat()
                    reused+=1
                    continue
        if provider not in {x.get("provider","AIPick") for x in chosen}:
            chosen.append(candidate)
        if len(chosen)>=budget:
            break
    for row in chosen:
        attempted+=1
        row["lastAttemptAt"]=stamp
        provider_state=provider_services.setdefault(row.get("provider","AIPick"),{})
        try:
            result,etag=fetcher(row,row.get("etag",""))
            if result is None and ("counts" not in row or not row.get("etag") or row.get("queryLaneVersion")!=2):
                raise ValueError("304 without matching prior classifier counts")
        except (OSError,ValueError,TypeError) as exc:
            failures=int(provider_state.get("consecutiveFailures",0))+1
            code,retry_at=targeted_failure_policy(exc,failures,now)
            row.update(status="unavailable",error=type(exc).__name__,errorCode=code,nextAttemptAt=retry_at)
            provider_state.update(consecutiveFailures=failures,error=type(exc).__name__,errorCode=code,nextAttemptAt=retry_at)
            service.update(consecutiveFailures=failures,error=type(exc).__name__,errorCode=code,nextAttemptAt=retry_at)
            for state in (row,provider_state,service):
                if isinstance(exc,urllib.error.HTTPError):
                    state["httpStatus"]=exc.code
                else:
                    state.pop("httpStatus",None)
        else:
            if result is not None:
                row["counts"]=result
                row["countsObservedAt"]=stamp
                row["queryLaneVersion"]=2
            row.pop("errorCode",None)
            provider_state.pop("errorCode",None)
            service.pop("errorCode",None)
            for state in (row,provider_state,service):
                state.pop("httpStatus",None)
            row.update(status="unchanged" if result is None else "observed",etag=etag,lastSuccessAt=stamp,error=None,
                       nextAttemptAt=(now+timedelta(minutes=max(360,int(row.get("intervalMinutes",config["intervalMinutes"]))))).isoformat())
            provider_state.update(consecutiveFailures=0,error=None,lastSuccessAt=stamp,
                           nextAttemptAt=(now+timedelta(minutes=config["globalIntervalMinutes"])).isoformat())
            service.update(consecutiveFailures=0,error=None,lastSuccessAt=stamp,
                           nextAttemptAt=(now+timedelta(minutes=config["globalIntervalMinutes"])).isoformat())
    return {"source":"AIHOT + AIPick" if any(r.get("provider")=="AIHOT" for r in rows) else "AIPick","checkedAt":stamp,"queries":rows,"service":service,"providerServices":provider_services,
            "attemptedThisRun":attempted,"sharedSamplesReusedThisRun":reused,
            "recentPolicy":{"calendarTimezone":"Asia/Shanghai","primaryCalendarDays":PRIMARY_CALENDAR_DAYS,"followupCalendarDays":FOLLOWUP_CALENDAR_DAYS,"reviewCalendarDays":REVIEW_CALENDAR_DAYS},
            "policy":"Aggregate query diagnostics only; zero results do not prove absence of product updates. No article redistribution."}


class PluginNoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, "Plugin API redirect rejected", headers, fp)


def plugin_request(source_id="libtv-codex-plugin"):
    """Send optional Actions token only to a fixed approved GitHub API URL."""
    if source_id not in GITHUB_PRODUCT_APIS:
        raise ValueError("Unapproved GitHub product API")
    headers={"Accept":"application/vnd.github+json","User-Agent":USER_AGENT,"X-GitHub-Api-Version":"2022-11-28"}
    token=os.environ.get("RADAR_GITHUB_API_TOKEN","").strip()
    if token:
        headers["Authorization"]="Bearer "+token
    return urllib.request.Request(GITHUB_PRODUCT_APIS[source_id][1],headers=headers)


PRODUCT_DISCOVERY_FEEDS={
    "aiguanchao-featured":"https://aiguanchao.com/feed/featured.xml",
    "kreatorflow-creator-news":"https://kreatorflow.ai/news/rss.xml",
}
DISCOVERY_BRANDS=MODEL_WATCH_BRANDS
def parse_product_discovery_feed(raw,source,now):
    """Public RSS titles and source pointers only; report date is not launch."""
    if PRODUCT_DISCOVERY_FEEDS.get(source.get("id"))!=source.get("url"):
        raise ValueError("Unapproved product discovery feed")
    if b"<!doctype" in raw.lower() or b"<!entity" in raw.lower():
        raise ValueError("Unexpected feed document declaration")
    try:
        root=ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError("Invalid RSS XML") from exc
    def tag(node):
        return node.tag.rsplit("}",1)[-1].lower()
    if tag(root) not in {"rss","feed","rdf"}:
        raise ValueError("Expected RSS or Atom feed")
    rows={}
    for item in [x for x in root.iter() if tag(x) in {"item","entry"}][:100]:
        fields={tag(x):(x.text or "").strip() for x in item}
        title=" ".join(fields.get("title","").split())
        if not 4<=len(title)<=200 or re.search(r"折扣|优惠|黑五|积分|会员促销|\b(?:pricing|discount|coupon|black friday|giveaway|contest)\b",title,re.I):
            continue
        if not re.search(r"上线|发布|推出|上新|更新|接入|支持|功能|工作流|\b(?:launch(?:es|ed)?|release[sd]?|introduc\w*|update[sd]?|integrat\w*|feature|now available|now supports|workflow)\b",title,re.I):
            continue
        link=fields.get("link","")
        if not link:
            link=next((x.get("href","") for x in item if tag(x)=="link" and x.get("rel","alternate")=="alternate"),"")
        try:
            u=urlsplit(link)
            if u.scheme!="https" or not u.hostname or u.username or u.password or u.port not in (None,443) or not u.path or u.path=="/":
                continue
            value=fields.get("pubdate") or fields.get("published") or fields.get("updated")
            if not value:
                continue
            try:
                published=parsedate_to_datetime(value)
            except (TypeError,ValueError):
                published=datetime.fromisoformat(value.replace("Z","+00:00"))
            if published.tzinfo is None or published>now or published<now-timedelta(days=7):
                continue
        except (ValueError,TypeError,OverflowError):
            continue
        for brand in DISCOVERY_BRANDS:
            if not re.search(r"(?<![A-Za-z0-9])"+re.escape(brand)+r"(?![A-Za-z0-9])",title,re.I):
                continue
            key=hashlib.sha256((brand+"|"+link).encode()).hexdigest()
            rows[key]={"featureName":title,"reportedBrand":brand,"reportPublishedAt":published.isoformat(),"sourceUrl":link,
                       "category":"app","claimType":"external-product-report","updateType":"discovery-report","productArea":"第三方报道"}
    return rows

def app_probe_retry_at(exc, now, count):
    delay=timedelta(minutes=min(720,60*2**min(count-1,3)))
    if isinstance(exc,urllib.error.HTTPError) and exc.code in (403,429,503):
        delay=max(delay,timedelta(hours=6))
        headers=exc.headers or {}
        retry=headers.get("Retry-After","")
        if str(retry).isdigit():
            delay=max(delay,timedelta(seconds=int(retry)))
        reset=headers.get("X-RateLimit-Reset","")
        if str(reset).isdigit() and headers.get("X-RateLimit-Remaining")=="0":
            delay=max(delay,datetime.fromtimestamp(int(reset),timezone.utc)-now+timedelta(minutes=1))
    # Repeated inaccessible/changed pages are not a critical path. A second
    # failure opens a seven-day circuit rather than spending every run on it.
    if count>=2:
        delay=max(delay,timedelta(days=7))
    elif isinstance(exc,urllib.error.HTTPError) and exc.code==403 and (exc.headers or {}).get("X-RateLimit-Remaining")!="0":
        delay=max(delay,timedelta(days=1))
    return (now+delay).isoformat()


def fetch(source):
    is_feed=source.get("type")=="product-discovery-feed"
    is_store=source.get("type")=="apple-store-version"
    is_plugin=source.get("type") in {"github-plugin-release","github-feature-merge","github-tag-release"}
    if is_plugin:
        approved=GITHUB_PRODUCT_APIS.get(source.get("id"))
        expected={"shotlab-cli-releases":"github-tag-release","renoise-plugin-releases":"github-tag-release","libtv-codex-plugin":"github-plugin-release","higgsfield-skills-features":"github-feature-merge"}
        if not approved or source.get("url")!=approved[0] or source.get("type")!=expected.get(source.get("id")):
            raise ValueError("Unapproved GitHub product repository")
        url=approved[1]
    elif is_feed:
        if PRODUCT_DISCOVERY_FEEDS.get(source.get("id"))!=source.get("url"):
            raise ValueError("Unapproved discovery feed")
        url=source["url"]
    elif is_store:
        url=approved_store_url(source)
    else:
        if source["url"] not in ALLOWED:
            raise ValueError("Unapproved app surface")
        url=source["url"]
    if source.get("type") in {"higgs-changelog","dated-changelog","product-surface"}:
        if source.get("type")=="product-surface" and PRODUCT_SURFACES.get(source["id"])!=url:
            raise ValueError("Unapproved public product surface")
        if source.get("type")=="dated-changelog" and DATED_CHANGELOGS.get(source["id"])!=url:
            raise ValueError("Unapproved dated changelog")
        # Same-host fixed endpoints and robots policy, no alternate identity.
        robots=urllib.request.Request("https://"+urlsplit(url).hostname+"/robots.txt",headers={"User-Agent":USER_AGENT,"Accept":"text/plain"})
        with urllib.request.build_opener(SameHostRedirect()).open(robots,timeout=8) as response:
            raw=response.read(256*1024+1)
        if len(raw)>256*1024 or b"<html" in raw.lower():
            raise ValueError("Invalid robots response")
        rules=RobotFileParser()
        rules.parse(raw.decode("utf-8").splitlines())
        if not rules.can_fetch(USER_AGENT,url):
            raise ValueError("Changelog robots policy disallows access")
    req=plugin_request(source['id']) if is_plugin else urllib.request.Request(url,headers={"Accept":"application/rss+xml, application/atom+xml, application/xml" if is_feed else "application/json" if is_store else "text/html","User-Agent":USER_AGENT})
    with urllib.request.build_opener(PluginNoRedirect() if is_plugin else SameHostRedirect()).open(req,timeout=18) as response:
        data=response.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES:
        raise ValueError("App surface exceeds byte limit")
    if is_feed:
        return parse_product_discovery_feed(data,source,datetime.now(timezone.utc))
    if is_plugin:
        return {'shotlab-cli-releases':parse_shotlab_cli_releases,'renoise-plugin-releases':parse_renoise_plugin_releases,'higgsfield-skills-features':parse_higgs_skills_features,'libtv-codex-plugin':parse_libtv_plugin_releases}[source['id']](json.loads(data),source)
    if source.get("type")=="higgs-changelog":
        return parse_higgs_changelog(data.decode("utf-8"),source)
    if source.get("type")=="dated-changelog":
        return (parse_month_changelog if source["id"]=="oiioii-changelog-entry" else parse_dated_changelog)(data.decode("utf-8"),source)
    if source.get("type")=="product-surface":
        return parse_product_surface(data.decode("utf-8"),source)
    return parse_store(json.loads(data),source) if is_store else parse_surface(data.decode("utf-8"),source)

def readable_competitor_lanes(snapshots,term,now):
    """Only recent selected original links actually present in saved reading data."""
    found=set()
    if not term:
        return found
    for payload in (snapshots or {}).values():
        if not isinstance(payload,dict):
            continue
        stamp=parse_stamp(payload.get("fetchedAt"))
        if not stamp or not now-timedelta(hours=12)<=stamp<=now:
            continue
        for item in payload.get("items",[]):
            if not isinstance(item,dict) or item.get("selected") is not True:
                continue
            when=parse_stamp(item.get("publishedAt"))
            links=item.get("links") or {}
            if not when or not now-timedelta(days=7)<=when<=now or not isinstance(links,dict) or links.get("story"):
                continue
            original=links.get("original")
            if not isinstance(original,str):
                continue
            try:
                u=urlsplit(original)
                if not u.hostname or u.username or u.password or u.port not in (None,443) or not (u.scheme=="https" or u.scheme=="http" and u.hostname=="mp.weixin.qq.com" and re.match(r"^/s(?:/|$)",u.path)):
                    continue
            except ValueError:
                continue
            title=str(item.get("title") or "").strip()
            lane=product_query_lane(title,term)
            if lane:
                found.add({"productFeature":"selectedProductFeatures","modelIntegration":"selectedModelIntegrations"}[lane])
    return found


def read_selected_snapshots(data_dir):
    snapshots={}
    for provider,filename in (("AIHOT","aihot-items.json"),("AIPick","aipick-data.json")):
        try:
            snapshots[provider]=json.loads((data_dir/filename).read_text(encoding="utf-8"))
        except (OSError,ValueError):
            pass
    return snapshots


def aggregate_coverage(spec,targeted,now,snapshots=None):
    """Selected-report coverage, not a proof of completeness or release facts."""
    ids=spec.get("aggregateQueryIds")
    if not ids:
        return None
    observed={q["id"]:q for q in targeted.get("queries",[])}
    rows=[observed.get(qid,{}) for qid in ids]
    if len(rows)!=2 or {r.get("provider","AIPick") for r in rows}!={"AIHOT","AIPick"}:
        return {"status":"awaiting-aggregate","missingLanes":[]}
    limit=now-timedelta(hours=12)
    fresh=[]
    for r in rows:
        last=parse_stamp(r.get("lastAttemptAt"))
        if not last or last<limit or last>now:
            return {"status":"awaiting-aggregate","missingLanes":[]}
        success=parse_stamp(r.get("lastSuccessAt"))
        counts=r.get("counts") or {}
        if r.get("status") in {"observed","unchanged"} and success and limit<=success<=now and all(k in counts for k in ("selectedProductFeatures","selectedModelIntegrations")):
            fresh.append(counts)
    lanes=("selectedProductFeatures","selectedModelIntegrations")
    queried={lane for lane in lanes if any(c.get(lane,0)>0 for c in fresh)}
    visible=readable_competitor_lanes(snapshots,spec.get("vendor") or rows[0].get("term"),now)
    missing=[lane for lane in lanes if lane not in queried or lane not in visible]
    return {"status":"aggregate-gap" if missing else "aggregate-covered-sample","missingLanes":missing,
            "queryLanes":sorted(queried),"readableLanes":sorted(visible),
            "successfulProviders":len(fresh),"policy":"Require both query and readable selected evidence; not exhaustive coverage."}



# Recognize content permalinks, not merely an approved domain. Opaque
# redirect links are deliberately not treated as resolved post identities.
PLATFORM_CONTENT_PATHS={
    "douyin":r"/(?:video|note)/[0-9]+",
    "xiaohongshu":r"/(?:explore|discovery/item)/[A-Za-z0-9]+",
    "kuaishou":r"/(?:short-video|photo)/[A-Za-z0-9_-]+",
    "bilibili":r"/(?:video/(?:BV[A-Za-z0-9]+|av[0-9]+)|read/cv[0-9]+|opus/[0-9]+)",
    "weibo":r"/(?:[0-9]+/[A-Za-z0-9]+|detail/[A-Za-z0-9]+|status/[A-Za-z0-9]+)",
    "zhihu":r"/(?:question/[0-9]+/answer/[0-9]+|p/[0-9]+)",
    "wechat-video":r"/(?:web/)?(?:video|feed)/[A-Za-z0-9_-]+",
    "tiktok":r"/@[^/]+/(?:video|photo)/[0-9]+",
    "instagram":r"/(?:p|reel|tv)/[A-Za-z0-9_-]+",
    "youtube":r"/(?:shorts|live|embed)/[A-Za-z0-9_-]{11}",
    "x":r"/(?:[^/]+/status|i/web/status)/[0-9]+",
    "reddit":r"/r/[^/]+/comments/[A-Za-z0-9]+(?:/[^/]+){0,2}",
    "linkedin":r"/(?:posts/[^/]+|feed/update/urn:li:[^/]+|pulse/[^/]+)",
    "facebook":r"/(?:[^/]+/(?:posts|videos)/[^/]+|reel/[0-9]+|groups/[^/]+/posts/[^/]+)",
    "grokipedia":r"/page/[^/]+"
}


def platform_key(original,platforms):
    """Conservative content-pointer recognition; no request or redirect resolution."""
    if not isinstance(original,str):
        return None
    try:
        u=urlsplit(original)
        host=(u.hostname or "").lower().rstrip(".")
        if u.username or u.password or u.scheme not in ("http","https"):
            return None
        if u.port not in (None,443 if u.scheme=="https" else 80):
            return None
    except ValueError:
        return None
    if u.scheme=="http" and host!="mp.weixin.qq.com":
        return None
    from urllib.parse import parse_qs
    path=u.path.rstrip("/")
    query=parse_qs(u.query)
    for spec in platforms:
        if not any(host==domain or host.endswith("."+domain) for domain in spec["domains"]):
            continue
        key=spec["id"]
        if key=="wechat-article":
            valid=host=="mp.weixin.qq.com" and (
                bool(re.fullmatch(r"/s/[A-Za-z0-9_-]+",path)) or
                path=="/s" and bool(query.get("mid")))
        elif key=="wechat-search":
            valid=host=="weixin.sogou.com" and path=="/weixin" and bool(query.get("query"))
        elif key=="youtube":
            valid=(host=="youtu.be" and bool(re.fullmatch(r"/[A-Za-z0-9_-]{11}",path))) or (
                host!="youtu.be" and (path=="/watch" and bool(re.fullmatch(r"[A-Za-z0-9_-]{11}",query.get("v",[""])[0])) or
                bool(re.fullmatch(PLATFORM_CONTENT_PATHS[key],path))))
        elif key=="facebook":
            valid=bool(re.fullmatch(PLATFORM_CONTENT_PATHS[key],path)) or (
                path in ("/story.php","/permalink.php") and bool(query.get("story_fbid")))
        else:
            valid=bool(re.fullmatch(PLATFORM_CONTENT_PATHS.get(key,r"(?!)"),path))
        return key if valid else None
    return None


def snapshot_platform_coverage(platforms,snapshots,now):
    """Recent distinct original pointers in existing selected snapshots only."""
    rows={s["id"]:{"id":s["id"],"label":s["label"],"role":s["role"],"originals":set(),"providers":set(),"hotMentions":set()} for s in platforms}
    source_states=[]
    for provider,payload in snapshots.items():
        if not isinstance(payload,dict):
            continue
        stamp=parse_stamp(payload.get("fetchedAt"))
        source_states.append({"provider":provider,"fetchedAt":payload.get("fetchedAt"),
                              "selectedItems":len(payload.get("items",[])),
                              "hotTopics":len(payload.get("hotTopics",[])),
                              "errors":payload.get("errors",[]),
                              "stale":not stamp or stamp>now or now-stamp>timedelta(hours=12)})
        for item in payload.get("items",[]):
            if not isinstance(item,dict) or item.get("selected") is not True:
                continue
            date=parse_stamp(item.get("publishedAt") or item.get("discoveredAt"))
            if not date or not now-timedelta(days=7)<=date<=now:
                continue
            links=item.get("links") or {}
            if not isinstance(links,dict) or links.get("story"):
                continue
            original=links.get("original")
            key=platform_key(original,platforms)
            if not key:
                continue
            u=urlsplit(original)
            host=(u.hostname or "").lower()
            if host.startswith("www."):
                host=host[4:]
            if host=="twitter.com":
                host="x.com"
            # Preserve meaningful query parameters, remove tracking and fragment.
            from urllib.parse import parse_qsl
            query=urlencode(sorted((k,v) for k,v in parse_qsl(u.query,keep_blank_values=True) if not k.lower().startswith("utm_") and k.lower() not in {"fbclid","gclid"}))
            rows[key]["originals"].add((host,u.path.rstrip("/"),query))
            rows[key]["providers"].add(provider)
        # Names in a topic are reported channel mentions, not original links.
        for topic in payload.get("hotTopics",[]):
            if not isinstance(topic,dict):
                continue
            date=parse_stamp(topic.get("latestAt"))
            if not date or not now-timedelta(hours=48)<=date<=now:
                continue
            for name in topic.get("sourceNames",[]):
                if not isinstance(name,str):
                    continue
                for spec in platforms:
                    label=spec["label"]
                    aliases=[label]
                    if spec["id"]=="wechat-article":
                        aliases+=["公众号"]
                    if spec["id"]=="x":
                        aliases+=["Twitter"]
                    if any(name==alias or name.startswith(alias+" ") or name.startswith(alias+" ·") or name.startswith(alias+"：") for alias in aliases):
                        rows[spec["id"]]["hotMentions"].add((provider,name))
    result=[]
    for row in rows.values():
        count=len(row["originals"])
        result.append({"id":row["id"],"label":row["label"],"role":row["role"],
                       "originalCount":count,"providers":sorted(row["providers"]),
                       "hotSourceMentionCount":len(row["hotMentions"]),
                       "status":"original-observed" if count else "hot-mention-only" if row["hotMentions"] else "not-observed"})
    return {"checkedAt":now.isoformat(timespec="seconds"),"window":"7d","sources":source_states,"platforms":result,
            "policy":"Distinct recent selected original-link pointers in available snapshots, not direct platform access, verified update facts or exhaustive coverage. Hot source-name mentions are separate; zero is no sample observation, not an outage."}


def correct_model_improvement(row):
    """Correct a derived label using existing first-party tags, without re-observing."""
    if (row.get("claimType")=="first-party-product-changelog"
            and row.get("publisherLabel")=="Improvement"
            and row.get("productArea")=="Models"
            and row.get("updateType")=="model-integration"):
        return {**row,"updateType":"product-improvement"}
    return row


def model_watch_official_gap(spec,targeted,previous,now):
    """A recent model-specific two-provider attempt authorizes the existing
    official gap probe, even if generic brand-level query counts look covered.
    Do not skip on mention counts or an unattempted model watch."""
    brand=spec.get("vendor")
    if brand not in MODEL_WATCH_BRANDS or spec.get("type") not in {"higgs-changelog","dated-changelog","product-surface"}:
        return []
    groups={}
    for row in targeted.get("queries",[]):
        if row.get("modelWatch") is True:
            groups.setdefault((row.get("modelFamilyId"),row.get("modelVersionId"),row.get("term")),[]).append(row)
    source_ids={s["id"] for s in previous.get("sources",[]) if s.get("vendor")==brand}
    evidence=[]
    for event in previous.get("events",[]):
        if event.get("sourceId") in source_ids and event.get("claimType")=="first-party-product-changelog" and event.get("updateType")=="model-integration":
            evidence.append((event.get("featureName",""),event.get("publisherCalendarDay","")))
    gaps=[]
    for (_,_,term),rows in groups.items():
        if not valid_watch_term(term) or {r.get("provider") for r in rows}!={"AIHOT","AIPick"}:
            continue
        if any(not (now-timedelta(hours=12)<=(parse_stamp(r.get("lastAttemptAt")) or datetime.min.replace(tzinfo=timezone.utc))<=now) for r in rows):
            continue
        pattern=model_watch_pattern(term)
        day=rows[0].get("publisherCalendarDay") or ""
        if not any(d>=day and pattern.search(name) for name,d in evidence if isinstance(name,str) and isinstance(d,str)):
            gaps.append(term)
    return sorted(set(gaps))


def propagation_feature_name(title,brand):
    """Named feature only; ambiguous or generic titles cannot trigger a probe."""
    if not isinstance(title,str) or not isinstance(brand,str) or not brand:
        return None
    if re.search(r"折扣|优惠|黑五|促销|赠送|抽奖|discount|coupon|black friday|giveaway|pricing",title,re.I):
        return None
    match=re.search(r"(?<![A-Za-z0-9])"+re.escape(brand)+r"(?![A-Za-z0-9])",title,re.I)
    if not match or not (creator_launch_signal(title,brand) or re.search(r"发布|推出|上线|上新|新增|接入|首发|更新|升级|launch|release|introduc|now available",title,re.I)):
        return None
    tail=title[match.end():].strip()
    name=(re.match(r"([\u4e00-\u9fff]{2,8}(?:工作室|导演台|造型室|编辑器|工具箱))",tail)
          or re.search(r'(?:新功能|功能|feature)\s*[「『“"]?([A-Za-z][A-Za-z0-9-]{2,35})(?=[」』”"\s，,。:：]|$)',title,re.I)
          or re.search(r'[「『“"]([^」』”"\n]{3,35})[」』”"]\s*(?:功能|工作流|工具)',title))
    if not name or re.fullmatch(r"new|the|and|with|for|model|feature|workflow|studio|canvas|video|image|audio",name[1],re.I):
        return None
    return name[1]


def propagation_official_gap(spec,previous,snapshots,now):
    """Existing fresh snapshots can authorize an existing official probe once.
    No new endpoint, query, author identity, sponsorship or release inference.
    A successful source read newer than the signal satisfies this probe trigger;
    source cooldown and circuit breaker are still enforced by collect().
    """
    brand=spec.get("vendor")
    if not spec.get("aggregateQueryIds") or not brand or spec.get("type") not in {"higgs-changelog","dated-changelog","product-surface"}:
        return []
    groups={}
    for payload in (snapshots or {}).values():
        if not isinstance(payload,dict):
            continue
        stamp=parse_stamp(payload.get("fetchedAt"))
        if not stamp or not now-timedelta(hours=12)<=stamp<=now:
            continue
        for story,items in ((False,payload.get("items",[])),(True,payload.get("hotTopics",[]))):
            for item in items if isinstance(items,list) else []:
                if not isinstance(item,dict) or not story and item.get("selected") is not True:
                    continue
                date=parse_stamp(item.get("latestAt") if story else item.get("publishedAt"))
                if not date or not now-timedelta(days=3)<=date<=now:
                    continue
                name=propagation_feature_name(item.get("title"),brand)
                if not name:
                    continue
                links=item.get("links") or {}
                if not isinstance(links,dict) or not story and links.get("story"):
                    continue
                url=links.get("story" if story else "original")
                if not isinstance(url,str):
                    continue
                try:
                    u=urlsplit(url)
                    host=u.hostname
                    if not host or u.username or u.password or u.port not in (None,443) or not (u.scheme=="https" or u.scheme=="http" and host=="mp.weixin.qq.com" and re.match(r"^/s(?:/|$)",u.path)):
                        continue
                except ValueError:
                    continue
                group=groups.setdefault(name.casefold(),{"name":name,"originals":set(),"story":False,"latest":date})
                if story:
                    labels=item.get("sourceNames")
                    if host not in {"aihot.news","aipick.news"} or not re.fullmatch(r"/story/[A-Za-z0-9-]{1,128}",u.path) or not isinstance(labels,list) or len({x.strip() for x in labels if isinstance(x,str) and x.strip()})<2:
                        continue
                    group["story"]=True
                else:
                    # Drop tracking query parameters; preserve identifiers on
                    # query-addressed WeChat and YouTube permalinks.
                    q=parse_qs(u.query)
                    identity=tuple((k,tuple(q[k])) for k in ("__biz","mid","idx","sn","v") if k in q)
                    group["originals"].add((host.lower(),u.path.rstrip("/"),identity))
                group["latest"]=max(group["latest"],date)
    last=parse_stamp(next((s.get("lastSuccessAt") for s in previous.get("sources",[]) if s.get("id")==spec["id"]),None))
    source_ids={s["id"] for s in previous.get("sources",[]) if s.get("vendor")==brand}|{spec["id"]}
    evidence=[e.get("featureName","") for e in previous.get("events",[]) if e.get("sourceId") in source_ids and e.get("claimType") in {"first-party-product-changelog","first-party-plugin-release","first-party-developer-change"}]
    result=[]
    for g in groups.values():
        if not (g["story"] or len(g["originals"])>=2) or last and last>=g["latest"]:
            continue
        name=g["name"]
        pattern=re.compile((r"(?<![A-Za-z0-9])" if re.match(r"[A-Za-z0-9]",name) else "")+re.escape(name)+(r"(?![A-Za-z0-9])" if re.search(r"[A-Za-z0-9]$",name) else ""),re.I)
        if not any(isinstance(e,str) and pattern.search(e) for e in evidence):
            result.append(name)
    return sorted(result)[:3]


def propagation_source_identity(item,platforms):
    """Public post account identifiers or upstream-attributed labels, never guessed authors."""
    links=item.get("links") or {}
    if not isinstance(links,dict) or links.get("story"):
        return None
    url=links.get("original")
    platform=platform_key(url,platforms)
    if platform not in {"x","tiktok","wechat-article","youtube","douyin","xiaohongshu","bilibili"}:
        return None
    u=urlsplit(url)
    label=str((item.get("source") or {}).get("name") or "").strip()[:100] if isinstance(item.get("source"),dict) else ""
    if platform=="x":
        m=re.fullmatch(r"/([A-Za-z0-9_]{1,15})/status/[0-9]+/?",u.path)
        if m:
            handle=m[1].lower()
            return {"id":"x:"+handle,"platform":platform,"label":"@"+handle,"identity":"account-in-post-url","profileUrl":"https://x.com/"+handle}
    if platform=="tiktok":
        m=re.fullmatch(r"/@([A-Za-z0-9_.]{1,50})/(?:video|photo)/[0-9]+/?",u.path)
        if m:
            handle=m[1].lower()
            return {"id":"tiktok:"+handle,"platform":platform,"label":"@"+handle,"identity":"account-in-post-url","profileUrl":"https://www.tiktok.com/@"+handle}
    # Names from upstream are not resolved author IDs. Topic/search labels
    # must never become an account, regardless of the number of posts.
    name=re.sub(r"^(?:微信公众号|公众号|YouTube|B站|哔哩哔哩|抖音|小红书|X|TikTok)\s*[·:：]\s*","",label,flags=re.I).strip()
    if not name or re.search(r"热点|话题|搜索|搜[「『“\"]|^#|trending|search|topic",name,re.I) or name.casefold() in {"youtube","bilibili","douyin","抖音","小红书","公众号","微信公众号","x","tiktok","未知","unknown"}:
        return None
    if platform=="wechat-article":
        biz=parse_qs(u.query).get("__biz",[""])[0]
        if biz:
            return {"id":"wechat:"+hashlib.sha256(biz.encode()).hexdigest()[:24],"platform":platform,"label":name,"identity":"publisher-id-in-post-url"}
    # No synthetic homepage URL and no cross-platform identity merging.
    return {"id":"label:"+hashlib.sha256((platform+"|"+name.casefold()).encode()).hexdigest()[:24],"platform":platform,"label":name,"identity":"upstream-attributed-label"}


def propagation_source_learning(config,previous,snapshots,releases,now):
    """Bounded 30-calendar-day metadata ledger from already saved original posts.
    Distinct named product/model events, not repost volume or commercial relationships.
    No new article copies, raw URLs, fetches or subscription changes.
    """
    today=china_calendar_day(now)
    oldest=(today-timedelta(days=29)).isoformat()
    latest=today.isoformat()
    ledger={}
    for row in (previous or {}).get("observations",[]):
        if not isinstance(row,dict) or not isinstance(row.get("source"),dict) or not isinstance(row.get("day"),str):
            continue
        if row.get("brand") not in RETIRED_PRODUCT_BRANDS and oldest<=row["day"]<=latest and isinstance(row.get("eventKey"),str) and row["source"].get("id"):
            ledger[(row["source"]["id"],row["eventKey"])]=row
    brands=MODEL_WATCH_BRANDS
    models=[]
    for model in releases or []:
        if not isinstance(model,dict) or model.get("category") not in {"video","image","audio","music","tts","speech","audio-other"}:
            continue
        name=model.get("modelName")
        if not (valid_watch_term(name) and model.get("vendor") and model.get("modelFamilyId") and model.get("modelVersionId") and model.get("verifiedAt") and model.get("evidenceType") in {"official-release","official-model-card"} and model.get("verificationStatus")!="pending"):
            continue
        models.append((model,model_watch_pattern(name)))
    for payload in (snapshots or {}).values():
        if not isinstance(payload,dict):
            continue
        stamp=parse_stamp(payload.get("fetchedAt"))
        if not stamp or not now-timedelta(hours=12)<=stamp<=now:
            continue
        for item in payload.get("items",[]):
            if not isinstance(item,dict) or item.get("selected") is not True:
                continue
            published=parse_stamp(item.get("publishedAt"))
            title=item.get("title")
            if not published or not now-timedelta(days=7)<=published<=now or not isinstance(title,str) or re.search(r"折扣|优惠|黑五|促销|赠送|抽奖|discount|coupon|black friday|giveaway|pricing",title,re.I):
                continue
            source=propagation_source_identity(item,config.get("monitoredPlatforms",[]))
            if not source:
                continue
            features=[(brand,propagation_feature_name(title,brand)) for brand in brands]
            features=[(brand,name) for brand,name in features if name]
            hits=[m for m,p in models if p.search(title)]
            if len(features)==1:
                brand,name=features[0]
                identity="feature|"+brand.casefold()+"|"+name.casefold()
            elif not features and len(hits)==1 and re.search(r"发布|推出|上线|上新|接入|实测|测评|评测|体验|上手|教程|演示|制作|案例|发布|review|tutorial|demo|hands[- ]on|workflow|launch|release|introduc",title,re.I):
                model=hits[0]
                brand=model["vendor"]
                identity="model|"+model["modelFamilyId"]+"|"+model["modelVersionId"]
            else:
                continue
            key=hashlib.sha256(identity.encode()).hexdigest()[:32]
            day=china_calendar_day(published).isoformat()
            record={"source":source,"eventKey":key,"brand":brand,"day":day}
            old=ledger.get((source["id"],key))
            if not old or day>old["day"]:
                ledger[(source["id"],key)]=record
    observations=sorted(ledger.values(),key=lambda x:(x["day"],x["source"]["id"],x["eventKey"]),reverse=True)[:300]
    candidates={}
    for row in observations:
        source=row["source"]
        c=candidates.setdefault(source["id"],{**source,"distinctEvents":0,"brands":set(),"lastPublishedDay":row["day"]})
        c["distinctEvents"]+=1
        c["brands"].add(row["brand"])
    # Score independent observed event contribution, not number of reposts.
    event_sources={}
    source_events={}
    for row in observations:
        sid=row["source"]["id"]
        event_sources.setdefault(row["eventKey"],set()).add(sid)
        source_events.setdefault(sid,set()).add(row["eventKey"])
    rows=[]
    for c in candidates.values():
        keys=source_events[c["id"]]
        exclusive=sum(len(event_sources[k])==1 for k in keys)
        recent=sum(row["source"]["id"]==c["id"] and row["day"]>=(today-timedelta(days=6)).isoformat() for row in observations)
        rows.append({**c,"brands":sorted(c["brands"]),"exclusiveObservedEvents":exclusive,
                     "sharedObservedEvents":len(keys)-exclusive,"recentSevenDayEvents":recent})
    # Observed recent and exclusive yield is useful for discovery, but never
    # a reliability/author-verification score. Preserve bounded ledger and ties.
    rows.sort(key=lambda x:(x["recentSevenDayEvents"],x["exclusiveObservedEvents"],x["distinctEvents"],x["lastPublishedDay"],x["id"]),reverse=True)
    return {"windowDays":30,"observations":observations,"candidates":rows[:60],"policy":"Named relevant events only; exclusivity is within the bounded observed ledger, not a real-world exclusive or first release. Upstream-attributed labels are not verified authors. No automatic subscriptions."}


def official_freshness_fallback(spec,old,targeted,now):
    """An aggregate sample cannot indefinitely prevent a due official-source read."""
    if spec.get("type") not in {"higgs-changelog","dated-changelog","product-surface"} or not spec.get("aggregateQueryIds"):
        return False
    last=parse_stamp(old.get("lastSuccessAt"))
    if last:
        if last<=now-timedelta(hours=24):
            return True
        # Dated logs and a bounded set of high-yield public product/model
        # surfaces have independent discovery value during an upstream outage.
        # Their existing nextAttemptAt and source circuit are enforced by collect().
        core_surface=(spec.get("type")=="product-surface" and spec.get("id") in {
            "higgsfield-home","libtv-home","oiioii-model-directory","flova-model-directory"})
        if spec.get("type") in {"higgs-changelog","dated-changelog"} or core_surface:
            return any(
                q.get("id") in spec["aggregateQueryIds"]
                and targeted.get("providerServices",{}).get(q.get("provider","AIPick"),{}).get("error")
                for q in targeted.get("queries",[])
            )
        return False
    # New official source: retain aggregate-first bootstrap unless the relevant
    # provider is failing or the initial query has waited a full day.
    for q in targeted.get("queries",[]):
        if q.get("id") not in spec["aggregateQueryIds"]:
            continue
        service=targeted.get("providerServices",{}).get(q.get("provider","AIPick"),{})
        queued=parse_stamp(q.get("queuedAt"))
        if service.get("error") or (queued and queued<=now-timedelta(hours=24)):
            return True
    return False


def collect(config,previous,now,fetcher=fetch,target_fetcher=fetch_target,releases=None,snapshots=None,summary_queue=None):
    if previous and previous.get("schema")!="app-updates/v1":
        raise ValueError("Unexpected app updates schema")
    stamp=now.isoformat(timespec="seconds")
    prior={s["id"]:s for s in previous.get("sources",[])}
    events={e["id"]:correct_model_improvement(e) if e.get("sourceId")=="higgsfield-changelog" else e
            for e in previous.get("events",[]) if e.get("sourceId") not in RETIRED_PRODUCT_SOURCE_IDS and (e.get("claimType")!="external-product-report" or (parse_stamp(e.get("reportPublishedAt")) or datetime.min.replace(tzinfo=timezone.utc))>=now-timedelta(days=7))}
    evidence_candidates=[]
    targeted=collect_targeted(config.get("targetedDiscovery"),previous.get("targetedDiscovery",{}),now,target_fetcher,releases,snapshots)
    sources=[]
    for spec in config["sources"]:
        old=prior.get(spec["id"],{})
        row={**old,**{k:spec[k] for k in ("id","name","vendor","url","links")}}
        row["type"]=spec.get("type","visible-model-labels")
        if spec.get("role"): row["role"]=spec["role"]
        if spec.get("type")=="navigation-only":
            sources.append({**row,"status":"navigation-only","entries":{},"lastSuccessAt":None,"error":None,"deferred":True})
            continue
        entries=old.get("entries",{})
        is_feed=spec.get("type")=="product-discovery-feed"
        if is_feed:
            entries={k:v for k,v in entries.items() if (parse_stamp(v.get("reportPublishedAt")) or datetime.min.replace(tzinfo=timezone.utc))>=now-timedelta(days=7)}
        if spec["id"]=="higgsfield-changelog" and spec.get("type")=="higgs-changelog":
            entries={k:correct_model_improvement(v) for k,v in entries.items()}
            row["entries"]=entries
        coverage=aggregate_coverage(spec,targeted,now,snapshots)
        model_gaps=model_watch_official_gap(spec,targeted,previous,now)
        if model_gaps:
            row["modelWatchGap"]=model_gaps
        else:
            row.pop("modelWatchGap",None)
        propagation_gaps=propagation_official_gap(spec,previous,snapshots,now)
        if propagation_gaps:
            row["propagationGap"]=propagation_gaps
        else:
            row.pop("propagationGap",None)
        row.pop("officialFreshnessFallback",None)
        if coverage is not None:
            fallback=coverage["status"]!="aggregate-gap" and official_freshness_fallback(spec,old,targeted,now)
            row["aggregateCoverage"]=coverage
            if fallback:
                row["officialFreshnessFallback"]="aggregate-not-a-substitute-for-daily-official-read"
            if coverage["status"]!="aggregate-gap" and not model_gaps and not propagation_gaps and not fallback:
                sources.append({**row,"entries":entries,"status":old.get("status","awaiting-aggregate"),"deferred":True,"skipReason":coverage["status"]})
                continue
        row.pop("skipReason",None)
        next_at=parse_stamp(old.get("nextAttemptAt"))
        if int(old.get("consecutiveFailures",0))>=2 and old.get("status")=="probe-unavailable":
            last_failure=parse_stamp(old.get("checkedAt"))
            if last_failure:
                next_at=max(next_at or now,last_failure+timedelta(days=7))
                row["nextAttemptAt"]=next_at.isoformat()
                if next_at>now:
                    row["skipReason"]="source-circuit-open"
        if next_at and next_at>now:
            sources.append({**row,"entries":entries,"deferred":True})
            continue
        try:
            fresh=fetcher(spec)
            if not fresh and not is_feed:
                raise ValueError("Empty app observations")
        except (OSError,ValueError,TypeError) as exc:
            count=int(old.get("consecutiveFailures",0))+1
            sources.append({**row,"entries":entries,"checkedAt":stamp,"lastSuccessAt":old.get("lastSuccessAt"),
                            "status":"probe-unavailable","error":f"{type(exc).__name__}: {str(exc)[:160]}","deferred":False,
                            "consecutiveFailures":count,"nextAttemptAt":app_probe_retry_at(exc,now,count)})
            continue
        surface_version=PRODUCT_SURFACE_PARSER_VERSION+(1 if spec["id"]=="oiioii-agent-home" else 0)
        surface_migration=(spec.get("type")=="product-surface" and old.get("surfaceParserVersion")!=surface_version)
        if spec.get("type")=="product-surface":
            row["surfaceParserVersion"]=surface_version
        # Absence from home marketing/navigation is NOT a withdrawal or
        # delisting; preserve historical observations, track only current view.
        merged={k:{**v,"visibleInLatestRead":False} for k,v in entries.items()}
        for k,value in fresh.items():
            value=dict(value)
            body=value.pop("_summaryBody","")
            prev=entries.get(k,{})
            merged[k]={**value,"firstObservedAt":prev.get("firstObservedAt") or stamp,"lastObservedAt":stamp,"visibleInLatestRead":True}
            if k in entries and value.get("claimType") in {"first-party-product-changelog","first-party-product-milestone"}:
                # An improved parser can correct the existing record, without
                # making a duplicate event or resetting the original observation.
                original_stamp=prev.get("firstObservedAt")
                eid=hashlib.sha256((spec["id"]+"|"+k+"|"+str(original_stamp)).encode()).hexdigest()
                old_event=events.get(eid)
                if old_event and old_event.get("sourceId")==spec["id"] and old_event.get("featureName")==value.get("featureName") and old_event.get("publisherCalendarDay")==value.get("publisherCalendarDay") and old_event.get("publisherCalendarMonth")==value.get("publisherCalendarMonth"):
                    updated={**old_event,**value}
                    if old_event.get("summaryMethod")=="official-body-rule-v1" and "summaryMethod" not in value:
                        updated.pop("summaryZh",None)
                        updated.pop("summaryMethod",None)
                    events[eid]=updated
            if k not in entries:
                if value.get("claimType")=="external-product-report":
                    kind="external-product-report"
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
                        if summary_queue is not None:
                            summary_queue.append(candidate)
        sources.append({**row,"entries":merged,"checkedAt":stamp,"lastSuccessAt":stamp,"status":"observed",
                        "error":None,"deferred":False,"consecutiveFailures":0,
                        "nextAttemptAt":(now+timedelta(minutes=spec["minIntervalMinutes"])).isoformat()})
    result={"schema":"app-updates/v1","checkedAt":stamp,"sources":sources,"targetedDiscovery":targeted,
            "reviewedObservations":config.get("reviewedObservations",[]),
            **({"semanticSummaryStatus":previous["semanticSummaryStatus"]} if "semanticSummaryStatus" in previous else {}),
            **({"semanticModelSummaries":previous["semanticModelSummaries"]} if "semanticModelSummaries" in previous else {}),
            **({k:previous[k] for k in ("productDesignAnalysis","productAnalysisStatus","semanticHotDigest","semanticPendingEvidence") if k in previous}),
            "propagationSources":propagation_source_learning(config,previous.get("propagationSources",{}),snapshots,releases,now),
            "events":sorted(events.values(),key=lambda e:(e["observedAt"],e["id"]),reverse=True),
            "summary":{"configuredSources":len(config["sources"]),"successfulThisRun":sum(not s.get("deferred") and s["status"]=="observed" for s in sources),
                       "baselineSources":sum(bool(s.get("lastSuccessAt")) for s in sources),
                       "listedModels":sum(sum(v.get("visibleInLatestRead",False) and v.get("claimType")=="first-party-visible-label" for v in s["entries"].values()) for s in sources),
                       "reviewedObservations":len(config.get("reviewedObservations",[]))},
            "policy":"App visible model label or public feature entry is a product observation, not launch date, availability guarantee or withdrawal. Manual observations separate from automated counts. Private notice and guide links are navigation only."}

    sync_pending_evidence(result,evidence_candidates,now,reviewed_keys(ROOT/"site/creator-intel.js"))
    return result


def competitor_gap_diagnostics(config,result,now):
    """Per-brand source and query gaps, never infer no product updates."""
    today=china_calendar_day(now).isoformat()
    queries=result.get("targetedDiscovery",{}).get("queries",[])
    rows=[]
    for brand in MODEL_WATCH_BRANDS:
        sources=[s for s in result.get("sources",[]) if s.get("vendor")==brand or brand=="即梦" and s.get("vendor")=="字节跳动" and str(s.get("id","")).startswith("jimeng")]
        readable=[s for s in sources if s.get("type")!="navigation-only" and s.get("role")!="discovery"]
        successful=[s for s in readable if (stamp:=parse_stamp(s.get("lastSuccessAt"))) and now-timedelta(days=1)<=stamp<=now and s.get("status")=="observed"]
        qrows=[q for q in queries if not q.get("modelWatch") and q.get("term")==brand]
        fresh=[q for q in qrows if q.get("status") in {"observed","unchanged"} and (stamp:=parse_stamp(q.get("lastSuccessAt"))) and now-timedelta(days=1)<=stamp<=now]
        gaps=[]
        if not readable:gaps.append("official-source-missing")
        elif not successful:gaps.append("official-read-stale-or-unavailable")
        if not qrows:gaps.append("aggregate-query-missing")
        elif {q.get("provider","AIPick") for q in fresh}!={"AIHOT","AIPick"}:gaps.append("aggregate-query-incomplete")
        if fresh and not any((q.get("counts") or {}).get(k,0)>0 for q in fresh for k in ("selectedProductFeatures","selectedModelIntegrations","selectedCreatorSignals")):gaps.append("no-relevant-aggregate-sample")
        rows.append({"brand":brand,"readableOfficialSources":len(readable),"freshOfficialReads":len(successful),"configuredQueries":len(qrows),"freshAggregateProviders":sorted({q.get("provider","AIPick") for q in fresh}),"gaps":gaps})
    return {"day":today,"brands":rows,"policy":"Source/query health sample only; not independent event recall, not evidence that no update exists."}


def refresh_platform_coverage(config, result, data_dir, now):
    """Rebuild derived coverage from the final on-disk snapshots, without network IO."""
    if result.get("schema")!="app-updates/v1":
        raise ValueError("Unexpected app updates schema")
    snapshots={}
    for provider,filename in (("AIHOT","aihot-items.json"),("AIPick","aipick-data.json")):
        try:
            snapshots[provider]=json.loads((data_dir/filename).read_text(encoding="utf-8"))
        except (OSError,ValueError):
            pass
    # Recompute learning from the final upstream snapshots, including coverage-only runs.
    try:
        releases=json.loads((data_dir/"model-releases-30d.json").read_text(encoding="utf-8")).get("items",[])
    except (OSError,ValueError,TypeError,AttributeError):
        releases=[]
    return {**result,"platformCoverage":snapshot_platform_coverage(config.get("monitoredPlatforms",[]),snapshots,now),
            "propagationSources":propagation_source_learning(config,result.get("propagationSources",{}),snapshots,releases,now),
            "competitorGapDiagnostics":competitor_gap_diagnostics(config,result,now)}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--dry-run",action="store_true")
    p.add_argument("--report",type=Path)
    p.add_argument("--coverage-only",action="store_true",help="Rebuild coverage after all upstream snapshot writes, without fetching")
    a=p.parse_args()
    read=lambda path:json.loads(path.read_text(encoding="utf-8"))
    config=read(ROOT/"config/app-update-sources.json")
    previous=read(OUTPUT) if OUTPUT.exists() else {}
    queue_path=os.environ.get("RADAR_SUMMARY_QUEUE")
    queue=[] if queue_path and not a.dry_run and not a.coverage_only else None
    if a.coverage_only:
        # No source probe, query budget use or mutation of collector timestamps.
        result=previous
    else:
        release_path=ROOT/"site/data/model-releases-30d.json"
        releases=read(release_path).get("items",[]) if release_path.exists() else []
        result=collect(config,previous,datetime.now(timezone.utc),releases=releases,snapshots=read_selected_snapshots(ROOT/"site/data"),summary_queue=queue)
    result=refresh_platform_coverage(config,result,ROOT/"site/data",datetime.now(timezone.utc))
    print("Platform coverage:",json.dumps(result["platformCoverage"],ensure_ascii=False))
    if not a.coverage_only:
        print("App updates:",json.dumps(result["summary"],ensure_ascii=False))
        for source in result["sources"]:
            print("[APP]",source["id"],source["status"],"error=",source.get("error"))
        print("AIPick targeted coverage:",json.dumps({"attempted":result["targetedDiscovery"].get("attemptedThisRun"),"queries":[{k:q.get(k) for k in ("id","status","counts","lastSuccessAt","error")} for q in result["targetedDiscovery"].get("queries",[])]},ensure_ascii=False))
    if a.report:
        write_json(a.report,result)
    if not a.dry_run:
        write_json(OUTPUT,result)
        if queue is not None:
            try:
                Path(queue_path).write_text(json.dumps(queue,ensure_ascii=False),encoding="utf-8")
            except OSError:
                print("Optional semantic summary queue unavailable")
    return 0
if __name__=="__main__":
    raise SystemExit(main())
