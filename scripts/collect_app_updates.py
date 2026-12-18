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

try:
    from scripts.product_model_watch import (
        PRIMARY_CALENDAR_DAYS, FOLLOWUP_CALENDAR_DAYS, REVIEW_CALENDAR_DAYS,
        china_calendar_day, release_calendar_age, RETIRED_PRODUCT_SOURCE_IDS,
        RETIRED_PRODUCT_BRANDS, MODEL_WATCH_BRANDS, MODEL_WATCH_NAME, valid_watch_term,
        model_watch_queries, model_watch_pattern, model_watch_counts, official_watch_leads,
        creator_launch_signal, product_query_lane, model_watch_official_gap,
    )
except ModuleNotFoundError:
    from product_model_watch import (
        PRIMARY_CALENDAR_DAYS, FOLLOWUP_CALENDAR_DAYS, REVIEW_CALENDAR_DAYS,
        china_calendar_day, release_calendar_age, RETIRED_PRODUCT_SOURCE_IDS,
        RETIRED_PRODUCT_BRANDS, MODEL_WATCH_BRANDS, MODEL_WATCH_NAME, valid_watch_term,
        model_watch_queries, model_watch_pattern, model_watch_counts, official_watch_leads,
        creator_launch_signal, product_query_lane, model_watch_official_gap,
    )

try:
    from scripts.product_source_coverage import (
        readable_competitor_lanes, aggregate_coverage, PLATFORM_CONTENT_PATHS,
        platform_key, snapshot_platform_coverage, propagation_feature_name,
        propagation_official_gap, propagation_source_identity,
        propagation_source_learning, official_freshness_fallback, core_official_gap_due, product_run_diagnostics,
        competitor_gap_diagnostics, shared_model_watch_leads,
    )
except ModuleNotFoundError:
    from product_source_coverage import (
        readable_competitor_lanes, aggregate_coverage, PLATFORM_CONTENT_PATHS,
        platform_key, snapshot_platform_coverage, propagation_feature_name,
        propagation_official_gap, propagation_source_identity,
        propagation_source_learning, official_freshness_fallback, core_official_gap_due, product_run_diagnostics,
        competitor_gap_diagnostics, shared_model_watch_leads,
    )

try:
    from scripts.product_observation_state import (
        PRODUCT_SURFACE_PARSER_VERSION, correct_model_improvement,
        retained_events, merge_source_observations,
    )
except ModuleNotFoundError:
    from product_observation_state import (
        PRODUCT_SURFACE_PARSER_VERSION, correct_model_improvement,
        retained_events, merge_source_observations,
    )

ROOT=Path(__file__).resolve().parents[1]
OUTPUT=ROOT/"site/data/app-updates.json"
MAX_BYTES=6*1024*1024
ALLOWED={"https://jimeng.jianying.com/ai-tool/home",HIGGS_CHANGELOG,*DATED_CHANGELOGS.values(),*PRODUCT_SURFACES.values()}
AIPICK_QUERIES={
    ("即梦","ai-products"),("SeedAudio",None),("可灵","ai-products"),
    ("海螺","ai-products"),("Vidu","ai-products"),("PixVerse","ai-products"),("Sand.ai","ai-models"),
    ("Higgsfield",None),("Flova",None),("TapNow",None),("LibTV",None),
    ("OiiOii",None),("Lovart",None),("Updream",None),("ShotLab",None),("Renoise",None),("Liblib",None),
    ("MiniMax",None),("Midjourney",None),("ElevenLabs",None),("Dreamina",None),
    ("Gemini","ai-products")
}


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
        lane_version=3 if row.get("modelWatch") else 2
        if row.get("queryLaneVersion")!=lane_version:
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
            errors=selected.get("errors",[]) if isinstance(selected,dict) else []
            validated=parse_stamp(selected.get("itemsValidatedAt")) if isinstance(selected,dict) else None
            # Unknown or selected-endpoint errors must block reuse. Only an
            # explicitly revalidated selected endpoint may survive a known
            # hot-topics-only failure.
            hot_only=(isinstance(errors,list) and bool(errors)
                      and all(isinstance(e,str) and e.startswith("hotTopics:") for e in errors)
                      and validated and now-timedelta(hours=12)<=validated<=now)
            if isinstance(selected,dict) and (not errors or hot_only) and selected.get("window")=="7d":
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
            if result is None and ("counts" not in row or not row.get("etag") or row.get("queryLaneVersion")!=(3 if row.get("modelWatch") else 2)):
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
                row["queryLaneVersion"]=3 if row.get("modelWatch") else 2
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
    "tapnow-youtube-official":"https://www.youtube.com/feeds/videos.xml?channel_id=UCJseBI5X3K2D59uPGUMuJlg",
    "tapnow-bilibili-official":"https://rsshub.app/bilibili/user/video/492667734/0",
}
OFFICIAL_SOCIAL_FEEDS={
    "tapnow-youtube-official":{
        "platform":"YouTube","accountUrl":"https://www.youtube.com/@tapnow_global",
        "accountId":"UCJseBI5X3K2D59uPGUMuJlg","handle":"@tapnow_global","adapter":"native-atom",
    },
    "tapnow-bilibili-official":{
        "platform":"B站","accountUrl":"https://space.bilibili.com/492667734",
        "accountId":"492667734","handle":"TapNow","adapter":"RSSHub",
    },
}
DISCOVERY_BRANDS=MODEL_WATCH_BRANDS
def parse_official_social_feed(raw,source,now):
    """Read public titles, publication dates and canonical links from verified TapNow social accounts.

    No video description, transcript, aggregator summary or article body is copied.
    A social publication date is never promoted to a product release date.
    """
    expected=OFFICIAL_SOCIAL_FEEDS.get(source.get("id"))
    if (not expected or PRODUCT_DISCOVERY_FEEDS.get(source.get("id"))!=source.get("url")
            or source.get("vendor")!="TapNow" or source.get("role")!="competitor"
            or source.get("officialSocial")!=expected
            or not any(isinstance(x,dict) and x.get("url")==expected["accountUrl"] for x in source.get("links",[]))):
        raise ValueError("Unapproved official social feed identity")
    if b"<!doctype" in raw.lower() or b"<!entity" in raw.lower():
        raise ValueError("Unexpected official social feed declaration")
    try:
        root=ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError("Invalid official social RSS/Atom XML") from exc
    def tag(node):
        return node.tag.rsplit("}",1)[-1].lower()
    def child_text(node,name):
        for child in list(node):
            if tag(child)==name:
                if name=="author":
                    nested=next((x.text for x in list(child) if tag(x)=="name" and x.text),None)
                    if nested:
                        return nested.strip()
                if child.text:
                    return child.text.strip()
        return ""
    root_tag=tag(root)
    if root_tag=="rss":
        channel=next((x for x in list(root) if tag(x)=="channel"),None)
        if channel is None:
            raise ValueError("Official RSS channel missing")
        feed_title=child_text(channel,"title")
        entries=[x for x in channel.iter() if tag(x) in {"item","entry"}][:100]
    elif root_tag in {"feed","rdf"}:
        feed_title=child_text(root,"title")
        entries=[x for x in root.iter() if tag(x) in {"item","entry"}][:100]
    else:
        raise ValueError("Expected official RSS or Atom feed")
    platform=expected["platform"]
    if platform=="B站" and "tapnow" not in feed_title.casefold():
        raise ValueError("Bilibili feed title does not match the verified TapNow account")
    rows={}
    china=timezone(timedelta(hours=8))
    model_pattern=re.compile(r"Seed\s?Audio|SeedAudio|Kling|MiniMax|HappyWan|Astra|GPT[- ]?\d|Seedance|OPUS|Wan\s?\d|Qwen|PixVerse|Veo|Muse|Fish\s?Audio",re.I)
    feature_pattern=re.compile(r"CreativeOS|Super Agent|Astra Studio|CineMap|Monta|Canvas|Studio|Agent|工作流|画布|创作系统|剪辑|编辑",re.I)
    excluded_pattern=re.compile(r"academy|masterclass|festival|hackathon|arena peak|creator interview|course|challenge|tutorial|创作者|巅峰赛|挑战赛|课程|访谈|采访|黑五|折扣|优惠|抽奖|giveaway|discount|coupon|pricing",re.I)
    for item in entries:
        title=" ".join(child_text(item,"title").split())
        if not 4<=len(title)<=220 or excluded_pattern.search(title):
            continue
        has_model=bool(model_pattern.search(title))
        has_feature=bool(feature_pattern.search(title))
        if not (has_model or has_feature):
            continue
        published_value=child_text(item,"published") or child_text(item,"pubdate") or child_text(item,"updated")
        if not published_value:
            continue
        try:
            try:
                published=parsedate_to_datetime(published_value)
            except (TypeError,ValueError):
                published=datetime.fromisoformat(published_value.replace("Z","+00:00"))
            if published.tzinfo is None or published>now or published<now-timedelta(days=int(source.get("retentionDays",30))):
                continue
        except (TypeError,ValueError,OverflowError):
            continue
        author=child_text(item,"author") or child_text(item,"creator")
        link=""
        for child in list(item):
            if tag(child)=="link":
                link=child.get("href") or (child.text or "").strip()
                if link:
                    break
        if platform=="YouTube":
            channel_id=child_text(item,"channelid")
            video_id=child_text(item,"videoid")
            if not video_id:
                match=re.fullmatch(r"yt:video:([A-Za-z0-9_-]{11})",child_text(item,"id"))
                video_id=match.group(1) if match else ""
            if channel_id!=expected["accountId"] or not re.fullmatch(r"[A-Za-z0-9_-]{11}",video_id):
                continue
            if link:
                u=urlsplit(link)
                query=parse_qs(u.query)
                linked_id=(query.get("v") or [None])[0] if u.hostname in {"youtube.com","www.youtube.com"} and u.path=="/watch" else u.path.strip("/") if u.hostname=="youtu.be" else None
                if u.scheme!="https" or linked_id!=video_id:
                    continue
            original=f"https://www.youtube.com/watch?v={video_id}"
        else:
            if author and "tapnow" not in author.casefold():
                continue
            u=urlsplit(link)
            match=re.fullmatch(r"/video/(BV[A-Za-z0-9]{10})/?",u.path)
            if u.scheme!="https" or u.hostname not in {"bilibili.com","www.bilibili.com"} or not match:
                continue
            original=f"https://www.bilibili.com/video/{match.group(1)}/"
        preview=bool(re.search(r"preview|预览|预告|beta|内测",title,re.I))
        if has_model and preview:
            update_type="model-integration-preview"
            area="模型预览宣发"
            summary="TapNow 官方账号发布模型预览演示；只确认预览宣发，不代表正式开放、全量可用或行业首发。"
        elif has_model:
            update_type="model-integration"
            area="模型接入宣发"
            summary="TapNow 官方账号发布模型接入或上线宣传；只记录社媒发帖日，不推断正式全量开放或行业首发。"
        elif has_feature:
            update_type="product-feature"
            area="产品功能宣发"
            summary="TapNow 官方账号发布产品功能演示；视频发布时间不是功能上线日期，具体能力以原帖为准。"
        else:
            update_type="product-promo"
            area="产品宣发"
            summary="TapNow 官方账号发布产品宣传内容；只记录原帖发布日期，不推断功能上线或模型接入。"
        day=published.astimezone(china).date().isoformat()
        identity=hashlib.sha256((platform+"|"+original).encode()).hexdigest()
        rows[identity]={
            "featureName":title,"publisherCalendarDay":day,"publisherCalendarMonth":day[:7],
            "publishedAt":published.isoformat(),"reportPublishedAt":published.isoformat(),
            "sourceUrl":original,"category":"app","claimType":"first-party-social-post",
            "updateType":update_type,"productArea":area,"socialPlatform":platform,
            "socialAccountUrl":expected["accountUrl"],"socialAccountId":expected["accountId"],
            "socialAccountHandle":expected["handle"],"publisherLabel":f"官方 {platform} 账号",
            "summaryZh":summary,
        }
    return rows


def parse_product_discovery_feed(raw,source,now):
    """Public RSS titles and source pointers only; report date is not launch."""
    if source.get("id") in OFFICIAL_SOCIAL_FEEDS:
        return parse_official_social_feed(raw,source,now)
    if PRODUCT_DISCOVERY_FEEDS.get(source.get("id"))!=source.get("url"):
        raise ValueError("Unapproved product discovery feed")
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

def read_selected_snapshots(data_dir):
    snapshots={}
    for provider,filename in (("AIHOT","aihot-items.json"),("AIPick","aipick-data.json")):
        try:
            snapshots[provider]=json.loads((data_dir/filename).read_text(encoding="utf-8"))
        except (OSError,ValueError):
            pass
    return snapshots


def collect(config,previous,now,fetcher=fetch,target_fetcher=fetch_target,releases=None,snapshots=None,summary_queue=None):
    if previous and previous.get("schema")!="app-updates/v1":
        raise ValueError("Unexpected app updates schema")
    stamp=now.isoformat(timespec="seconds")
    prior={s["id"]:s for s in previous.get("sources",[])}
    events=retained_events(previous,now)
    evidence_candidates=[]
    targeted=collect_targeted(config.get("targetedDiscovery"),previous.get("targetedDiscovery",{}),now,target_fetcher,releases,snapshots)
    sources=[]
    for spec in config["sources"]:
        old=prior.get(spec["id"],{})
        row={**old,**{k:spec[k] for k in ("id","name","vendor","url","links","officialSocial","retentionDays") if k in spec}}
        row["type"]=spec.get("type","visible-model-labels")
        if spec.get("role"): row["role"]=spec["role"]
        if spec.get("type")=="navigation-only":
            sources.append({**row,"status":"navigation-only","entries":{},"lastSuccessAt":None,"error":None,"deferred":True})
            continue
        entries=old.get("entries",{})
        is_feed=spec.get("type")=="product-discovery-feed"
        if is_feed:
            retention_days=max(1,min(30,int(spec.get("retentionDays",7))))
            entries={k:v for k,v in entries.items() if (parse_stamp(v.get("reportPublishedAt") or v.get("publishedAt")) or datetime.min.replace(tzinfo=timezone.utc))>=now-timedelta(days=retention_days)}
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
        row.pop("coreOfficialGapFallback",None)
        if coverage is not None:
            fallback=coverage["status"]!="aggregate-gap" and official_freshness_fallback(spec,old,targeted,now)
            row["aggregateCoverage"]=coverage
            if fallback:
                row["officialFreshnessFallback"]="aggregate-not-a-substitute-for-daily-official-read"
            core_gap=core_official_gap_due(spec,old,targeted,coverage,snapshots,now)
            if core_gap:
                row["coreOfficialGapFallback"]="due-core-source-with-incomplete-useful-aggregate-sample"
            if coverage["status"]!="aggregate-gap" and not model_gaps and not propagation_gaps and not fallback and not core_gap:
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
            row.setdefault("skipReason","interval-cooldown")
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
        merged,surface_version,candidates=merge_source_observations(spec,old,entries,fresh,events,now)
        if spec.get("type")=="product-surface":
            row["surfaceParserVersion"]=surface_version
        evidence_candidates.extend(candidates)
        if summary_queue is not None:
            summary_queue.extend(candidates)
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

    result["runDiagnostics"]=product_run_diagnostics(sources,previous,result["events"],now)
    sync_pending_evidence(result,evidence_candidates,now,reviewed_keys())
    return result


def refresh_platform_coverage(config, result, data_dir, now):
    """Rebuild derived coverage from the final on-disk snapshots, without network IO."""
    if result.get("schema")!="app-updates/v1":
        raise ValueError("Unexpected app updates schema")
    snapshots=read_selected_snapshots(data_dir)
    # Recompute learning from the final upstream snapshots, including coverage-only runs.
    try:
        releases=json.loads((data_dir/"model-releases-30d.json").read_text(encoding="utf-8")).get("items",[])
    except (OSError,ValueError,TypeError,AttributeError):
        releases=[]
    return {**result,"modelWatchSharedLeads":shared_model_watch_leads(result.get("targetedDiscovery",{}),snapshots,now),
            "platformCoverage":snapshot_platform_coverage(config.get("monitoredPlatforms",[]),snapshots,now),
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
        digest=read(release_path) if release_path.exists() else {}
        now=datetime.now(timezone.utc)
        intake_path=ROOT/"site/data/model-intake.json"
        intake=read(intake_path) if intake_path.exists() else {}
        releases=[*digest.get("items",[]),*official_watch_leads(digest.get("pending",[]),now,intake)]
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
