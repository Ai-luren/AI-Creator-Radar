"""Coverage and evidence-gap rules over already-read product snapshots.

No network or persistence. Coverage is a bounded observation, not proof of
absence, adoption, source completeness or independently verified authorship.
"""
from __future__ import annotations

from datetime import timedelta
import hashlib
import re
from urllib.parse import urlencode, urlsplit, parse_qs

try:
    from scripts.collect_product_state import parse_stamp
except ModuleNotFoundError:
    from collect_product_state import parse_stamp

try:
    from scripts.product_model_watch import (
        MODEL_WATCH_BRANDS, RETIRED_PRODUCT_BRANDS, china_calendar_day,
        valid_watch_term, model_watch_pattern, model_watch_counts, release_calendar_age, creator_launch_signal,
        product_query_lane,
    )
except ModuleNotFoundError:
    from product_model_watch import (
        MODEL_WATCH_BRANDS, RETIRED_PRODUCT_BRANDS, china_calendar_day,
        valid_watch_term, model_watch_pattern, model_watch_counts, release_calendar_age, creator_launch_signal,
        product_query_lane,
    )

def selected_validation_stamp(payload, endpoint="items"):
    """Freshness of a successful representation read, not an article date.

    Legacy AIHOT checkedAt was written only after a valid same-URL 304.
    Legacy AIPick fetchedAt certifies the last complete read; checkedAt
    alone may reflect a partial failure and must not certify either endpoint.
    """
    if not isinstance(payload,dict) or endpoint not in {"items","hotTopics"}:
        return None
    if not isinstance(payload.get(endpoint),list):
        return None
    explicit=parse_stamp(payload.get(endpoint+"ValidatedAt"))
    fetched=parse_stamp(payload.get("fetchedAt"))
    if explicit:
        return explicit
    if (endpoint=="items" and payload.get("source")=="AIHOT"
            and payload.get("requestUrl")=="https://aihot.news/api/v1/items?mode=selected&window=7d&limit=30"
            and payload.get("window")=="7d" and payload.get("etag")):
        checked=parse_stamp(payload.get("checkedAt"))
        if checked and (not fetched or checked>=fetched):
            return checked
    return fetched


def readable_competitor_lanes(snapshots,term,now):
    """Only recent selected original links actually present in saved reading data."""
    found=set()
    if not term:
        return found
    for payload in (snapshots or {}).values():
        if not isinstance(payload,dict):
            continue
        stamp=selected_validation_stamp(payload)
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


def shared_model_watch_leads(targeted,snapshots,now):
    """Reconcile active watches with final already-read selected snapshots.
    No query timestamps, counts, or formal release/adoption claims are changed.
    """
    watches={}
    for q in targeted.get("queries",[]):
        term=q.get("term")
        age=release_calendar_age(q.get("publisherCalendarDay"),now)
        if q.get("modelWatch") is True and valid_watch_term(term) and age is not None and 0<=age<7:
            watches[(q.get("modelFamilyId"),term)]=q
    leads={}
    for provider,payload in sorted((snapshots or {}).items()):
        stamp=selected_validation_stamp(payload)
        if not stamp or not now-timedelta(hours=12)<=stamp<=now:
            continue
        for row in payload.get("items",[]):
            if not isinstance(row,dict) or row.get("selected") is not True:
                continue
            when=parse_stamp(row.get("publishedAt"))
            links=row.get("links") or {}
            if not when or not now-timedelta(days=7)<=when<=now or not isinstance(links,dict) or links.get("story"):
                continue
            url=links.get("original")
            if not isinstance(url,str):
                continue
            title=str(row.get("title") or "").strip()
            if not title:
                continue
            for (fid,term),q in watches.items():
                if china_calendar_day(when).isoformat()<q["publisherCalendarDay"]:
                    continue
                for brand,count in model_watch_counts([row],term).items():
                    if not count:
                        continue
                    u=urlsplit(url)
                    key=(fid,term,brand,u.hostname,u.path,u.query)
                    item=leads.setdefault(key,{"modelFamilyId":fid,"modelName":term,"brand":brand,
                        "title":title[:300],"url":url,"reportPublishedAt":row["publishedAt"],
                        "providers":[],"claimType":"aggregate-model-watch-lead"})
                    if provider not in item["providers"]:
                        item["providers"].append(provider)
    return sorted(leads.values(),key=lambda r:(r["reportPublishedAt"],r["brand"],r["url"]),reverse=True)[:120]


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
        stamp=selected_validation_stamp(payload)
        source_states.append({"provider":provider,"fetchedAt":payload.get("fetchedAt"),
                              "itemsValidatedAt":stamp.isoformat() if stamp else None,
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
        stamp=selected_validation_stamp(payload)
        for story,items in ((False,payload.get("items",[])),(True,payload.get("hotTopics",[]))):
            stamp=selected_validation_stamp(payload,"hotTopics" if story else "items")
            if not stamp or not now-timedelta(hours=12)<=stamp<=now:
                continue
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
        stamp=selected_validation_stamp(payload)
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


def core_official_gap_due(spec, old, targeted, coverage, snapshots, now):
    """A mature core source may fill a known reading gap at its existing cadence.

    A single provider's empty sample is not absence of news. Do not wait for
    the second query when a due, established official source can fill the gap.
    Bootstrap, healthy covered samples and source-local cooldown remain intact.
    """
    if not coverage or coverage.get("status") != "awaiting-aggregate":
        return False
    if spec.get("id") not in {"higgsfield-changelog", "flova-changelog",
            "tapnow-changelog", "higgsfield-home", "libtv-home",
            "oiioii-model-directory", "flova-model-directory"}:
        return False
    last = parse_stamp(old.get("lastSuccessAt"))
    due = parse_stamp(old.get("nextAttemptAt"))
    if not last or not due or due > now or last > now:
        return False
    if now - last < timedelta(minutes=spec["minIntervalMinutes"]):
        return False
    ids = set(spec.get("aggregateQueryIds", []))
    recent = [q for q in targeted.get("queries", []) if q.get("id") in ids
              and q.get("status") in {"observed", "unchanged"}
              and (stamp := parse_stamp(q.get("lastSuccessAt")))
              and now - timedelta(hours=12) <= stamp <= now]
    if not recent:
        return False
    lanes = {"selectedProductFeatures", "selectedModelIntegrations"}
    counted = {lane for lane in lanes if any((q.get("counts") or {}).get(lane, 0) > 0 for q in recent)}
    visible = readable_competitor_lanes(snapshots, spec.get("vendor"), now)
    return bool(lanes - (counted & visible))


def product_run_diagnostics(sources, previous, events, now):
    """Separate transport, deliberate deferral, and newly observed records."""
    dispositions = {}
    for row in sources:
        if row.get("type") == "navigation-only":
            state = "navigation-only"
        elif row.get("deferred"):
            state = row.get("skipReason") or "interval-cooldown"
        else:
            state = "read-success" if row.get("status") == "observed" else "read-failed"
        dispositions[state] = dispositions.get(state, 0) + 1
    prior_ids = {e["id"] for e in previous.get("events", [])}
    today = china_calendar_day(now)
    lower = (today - timedelta(days=6)).isoformat()
    upper = today.isoformat()
    substantive = {"new-changelog-entry", "new-product-milestone", "new-developer-change", "new-plugin-release"}
    new = [e for e in events if e["id"] not in prior_ids]
    recent = [e for e in new if e.get("kind") in substantive
              and e.get("updateType") in {"product-feature", "product-improvement", "model-integration"}
              and lower <= (e.get("publisherCalendarDay") or "") <= upper]
    return {"sourceDispositions": dict(sorted(dispositions.items())),
            "attemptedDirectSources": dispositions.get("read-success", 0) + dispositions.get("read-failed", 0),
            "newObservedRecords": len(new),
            "newRecentDatedProductRecords": len(recent),
            "newRecentDatedProductRecordIds": sorted(e["id"] for e in recent),
            "newBaselineOrHistoricalRecords": sum(str(e.get("kind", "")).startswith(("baseline-", "historical-")) for e in new),
            "policy": "Run-local records, not independent event recall. No baseline, backfill, external report or undated surface counts as a recent dated product change."}


def competitor_gap_diagnostics(config,result,now):
    """Per-brand source and query gaps, never infer no product updates."""
    today=china_calendar_day(now).isoformat()
    queries=result.get("targetedDiscovery",{}).get("queries",[])
    rows=[]
    for brand in MODEL_WATCH_BRANDS:
        sources=[s for s in result.get("sources",[]) if s.get("vendor")==brand or brand=="即梦" and s.get("vendor")=="字节跳动" and str(s.get("id","")).startswith("jimeng")]
        readable=[s for s in sources if s.get("type")!="navigation-only" and s.get("role")!="discovery"]
        successful=[s for s in readable if (stamp:=parse_stamp(s.get("lastSuccessAt"))) and now-timedelta(days=1)<=stamp<=now and s.get("status")=="observed"]
        old_logs=[]
        for source in successful:
            if source.get("type") != "dated-changelog":
                continue
            entries=[e for e in (source.get("entries") or {}).values()
                     if e.get("visibleInLatestRead") is not False]
            dated=[e["publisherCalendarDay"] for e in entries
                   if isinstance(e.get("publisherCalendarDay"), str)
                   and (age:=release_calendar_age(e["publisherCalendarDay"],now)) is not None and age>=0]
            if not dated:
                continue
            latest=max(dated)
            # A month-only heading may supersede the last precise date.
            if any(isinstance(e.get("publisherCalendarMonth"), str)
                   and re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])",e["publisherCalendarMonth"])
                   and latest[:7] <= e["publisherCalendarMonth"] <= today[:7] for e in entries):
                continue
            if release_calendar_age(latest,now) >= 30:
                old_logs.append({"sourceId":source["id"],"latestPublishedDay":latest})
        qrows=[q for q in queries if not q.get("modelWatch") and q.get("term")==brand]
        fresh=[q for q in qrows if q.get("status") in {"observed","unchanged"} and (stamp:=parse_stamp(q.get("lastSuccessAt"))) and now-timedelta(days=1)<=stamp<=now]
        gaps=[]
        if not readable:gaps.append("official-source-missing")
        elif not successful:gaps.append("official-read-stale-or-unavailable")
        if old_logs:gaps.append("official-changelog-content-old")
        if not qrows:gaps.append("aggregate-query-missing")
        elif {q.get("provider","AIPick") for q in fresh}!={"AIHOT","AIPick"}:gaps.append("aggregate-query-incomplete")
        if fresh and not any((q.get("counts") or {}).get(k,0)>0 for q in fresh for k in ("selectedProductFeatures","selectedModelIntegrations","selectedCreatorSignals")):gaps.append("no-relevant-aggregate-sample")
        rows.append({"brand":brand,"readableOfficialSources":len(readable),"freshOfficialReads":len(successful),"configuredQueries":len(qrows),"freshAggregateProviders":sorted({q.get("provider","AIPick") for q in fresh}),"gaps":gaps,
                     **({"oldOfficialChangelogs":old_logs} if old_logs else {})})
    return {"day":today,"brands":rows,"policy":"Source/query health sample only; not independent event recall, not evidence that no update exists."}
