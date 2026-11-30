"""Model-adoption watch selection and conservative headline signals.

Pure rules over verified release metadata and selected reports. A match is a
discovery signal, never a confirmed platform integration or launch.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import re
from urllib.parse import urlsplit

try:
    from scripts.collect_product_state import parse_stamp
except ModuleNotFoundError:
    from collect_product_state import parse_stamp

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
MODEL_WATCH_NAME=re.compile(r"^(?:Seedance|Seedream|Seed[\s-]*Audio|MAGI|Kling|可灵|Vidu|Wan|HappyHorse|Veo|Gemini|GPT[- ]Image|Nano Banana|Hailuo|海螺|PixVerse|MiniMax|Niji|Midjourney|Suno|ElevenLabs|Scribe|Eleven|HY[- ]?3D|SenseNova)(?:[ -]|\d|$)",re.I)
def valid_watch_term(term):
    return isinstance(term,str) and len(term)<=80 and bool(MODEL_WATCH_NAME.match(term)) and bool(re.fullmatch(r"[\w .+\-]+",term)) and bool(re.search(r"\d",term))

def official_watch_leads(pending,now,direct=()):
    """A dated explicit publisher announcement may initiate discovery, not release confirmation."""
    out=[]
    # These are direct_article_candidates outputs from configured official
    # sources, not arbitrary provider summaries or user-supplied URL hints.
    proofs={p["id"]:p for p in direct if p.get("id")}
    for row in pending or []:
        if not isinstance(row,dict) or row.get("verificationStatus")!="pending" or row.get("updateType") not in {"release","model-release"}:
            continue
        proof=proofs.get("direct-"+str(row.get("id") or ""))
        if proof and proof.get("modelId")==row.get("modelFamilyId") and proof.get("url")==row.get("url") and proof.get("articlePublishedAt")==row.get("publishedAt"):
            day=str(row.get("publishedAt") or "")[:10]
            age=release_calendar_age(day,now)
            name=re.sub(r"\s*正式发布$","",str(proof.get("title") or ""))
            if age is not None and 0<=age<FOLLOWUP_CALENDAR_DAYS and valid_watch_term(name):
                fid=row["modelFamilyId"]
                version=(name.split()[-1].replace(".","-") if fid=="seed-audio" else hashlib.sha256((fid+"|"+re.sub(r"[\s_-]+","",name.casefold())).encode()).hexdigest()[:16])
                out.append({"modelName":name,"modelFamilyId":fid,"modelVersionId":"watch-lead-"+version,
                            "publishedAt":day,"category":row.get("category"),"url":row["url"],
                            "verificationStatus":"pending","watchLead":True,"watchLeadOrigin":"direct-publisher"})
                continue
        # The digest includes only official-source candidates. Narrow this
        # first extension to the known Seed audio publisher and exact version.
        if row.get("modelFamilyId")!="seed-audio" or row.get("category")!="audio":
            continue
        try:
            u=urlsplit(row.get("url") or "")
            if u.scheme!="https" or u.hostname!="seed.bytedance.com" or u.username or u.password or u.port not in (None,443) or not re.match(r"^/(?:zh|en)/blog/",u.path):
                continue
            day=str(row.get("publishedAt") or "")[:10]
            age=release_calendar_age(day,now)
        except (TypeError,ValueError):
            continue
        if age is None or not 0<=age<FOLLOWUP_CALENDAR_DAYS:
            continue
        title=str(row.get("title") or "")
        m=re.search(r"(?<![A-Za-z0-9])Seed[\s-]*Audio\s*(\d+(?:\.\d+){1,2})\s*正式发布[！!。.]?$",title,re.I)
        if not m or re.search(r"预览|内测|灰度|即将|公测|传闻|preview|beta|coming soon",title,re.I):
            continue
        name="Seed Audio "+m.group(1)
        out.append({"modelName":name,"modelFamilyId":"seed-audio",
                    "modelVersionId":"watch-lead-"+m.group(1).replace(".","-"),
                    "publishedAt":day,"category":"audio","url":row["url"],
                    "verificationStatus":"pending","watchLead":True})
    return out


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
                row.get("modelFamilyId") and row.get("modelVersionId") and
                ((row.get("verifiedAt") and row.get("evidenceType") in {"official-release","official-model-card","automatic-dual-official"} and row.get("verificationStatus")!="pending") or
                 (row.get("watchLead") is True and row.get("verificationStatus")=="pending" and (row.get("modelFamilyId")=="seed-audio" or row.get("watchLeadOrigin")=="direct-publisher"))) and url.scheme=="https" and url.hostname and
                not url.username and not url.password and valid_watch_term(name)):
            continue
        key=(row["modelFamilyId"],re.sub(r"[\s_-]+","",name.casefold()))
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
                        "modelVersionId":row["modelVersionId"],"publisherCalendarDay":day,**({"watchLead":True,"watchLeadUrl":row["url"]} if row.get("watchLead") else {})})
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
        if re.search(r"折扣|优惠券|黑五|discount|coupon|black friday",title,re.I):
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
        # Resolve the set of explicitly named destinations first, then count
        # each brand once per original URL. Never copy upstream summaries.
        matched=set()
        if pattern.search(title):
            matched.update(b for b in MODEL_WATCH_BRANDS if re.search(r"(?<![A-Za-z0-9])"+re.escape(b)+r"(?![A-Za-z0-9])",title,re.I))
        summary=row.get("summary")
        sentences=re.split(r"[。！？!?；;\n]+|(?<!\d)\.(?=\s|$)",summary[:2500]) if isinstance(summary,str) else []
        positive=r"(?:已(?:正式)?(?:上线|接入|上架|登陆|登录|支持)|现已(?:上线|接入|支持)|now available on|now live on|now supports|has integrated)"
        negative=r"尚未|暂未|未接入|未上线|没有接入|不支持|即将|计划|预计|将于|将上线|将接入|未来|coming soon|not yet|will be|planned|comparison|对比|教程"
        aliases={b.casefold():b for b in MODEL_WATCH_BRANDS}
        for sentence in sentences:
            for clause in re.split(r"[，,](?=\s*(?:API\b|预计|计划|即将|尚未|暂未|将于|将上线|将接入|未来))",sentence,flags=re.I):
                if not pattern.search(clause) or re.search(negative,clause,re.I):
                    continue
                # Destination-list form: model identity immediately before
                # explicit adoption verb, then bounded list of exact names.
                for m in re.finditer(pattern.pattern+r"\s*(?:模型)?\s*"+positive+r"\s*([^，,。；;！？!?\n]{1,180}(?:\s*[,，]\s*[^，,。；;！？!?\n]{1,40}){0,6})",clause,re.I):
                    for token in re.split(r"[、,，/&]|\s+(?:and|和|及)\s+|和|及",m.group(1)):
                        brand=aliases.get(token.strip().casefold())
                        if brand:
                            matched.add(brand)
                # Subject form: exact brand, adoption verb, exact model.
                for brand in MODEL_WATCH_BRANDS:
                    bp=r"(?<![A-Za-z0-9])"+re.escape(brand)+r"(?![A-Za-z0-9])"
                    if re.search(bp+r"\s*(?:平台)?\s*"+positive+r"\s*"+pattern.pattern,clause,re.I):
                        matched.add(brand)
        for brand in sorted(matched):
            k=(brand,u.hostname,u.path,u.query)
            if k not in seen:
                seen.add(k)
                by_brand[brand]+=1
    return by_brand

def shared_watch_diagnostics(targeted,snapshots,now):
    """Read already persisted selected samples without claiming a query ran.
    
    Separate per-provider counts are not additive and do not establish adoption.
    """
    groups={}
    for q in targeted.get("queries",[]):
        day=q.get("publisherCalendarDay")
        age=release_calendar_age(day,now)
        if q.get("modelWatch") is not True or not valid_watch_term(q.get("term")) or age is None or not 0<=age<FOLLOWUP_CALENDAR_DAYS:
            continue
        groups.setdefault((q["term"],day),[]).append(q)
    result=[]
    for (term,day),queries in sorted(groups.items()):
        providers=[]
        for name in ("AIHOT","AIPick"):
            payload=(snapshots or {}).get(name,{})
            stamp=parse_stamp(payload.get("itemsValidatedAt") or payload.get("fetchedAt"))
            fresh=bool(stamp and now-timedelta(hours=12)<=stamp<=now and payload.get("window","7d")=="7d"
                       and not any(str(e).startswith("items:") for e in payload.get("errors",[])))
            items=[x for x in payload.get("items",[]) if isinstance(x,dict) and (p:=parse_stamp(x.get("publishedAt"))) and now-timedelta(days=7)<=p<=now] if fresh else []
            mentions=model_watch_counts(items,term)
            q=next((q for q in queries if q.get("provider")==name),{})
            providers.append({"provider":name,"sampleAt":stamp.isoformat() if stamp else None,"sampleFresh":fresh,
                              "brandMentions":{k:v for k,v in mentions.items() if v},
                              "queryStatus":"not-attempted" if not q.get("lastAttemptAt") else "old-classifier" if q.get("queryLaneVersion")!=3 else "failed" if q.get("error") else "queried"})
        result.append({"term":term,"publisherCalendarDay":day,"providers":providers})
    return result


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


def model_watch_official_gap(spec,targeted,previous,now,shared=()):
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
        # Two recent attempts remain a valid broad gap check. A single
        # successful, recent brand-specific mention may also authorize the
        # existing official probe when the other provider is unavailable.
        # A mention is never proof of integration; source-local cooldown
        # and circuit breaker are still enforced by collect().
        day=rows[0].get("publisherCalendarDay") or ""
        age=release_calendar_age(day,now)
        if age is None or not 0<=age<FOLLOWUP_CALENDAR_DAYS or any(r.get("publisherCalendarDay")!=day for r in rows):
            continue
        limit=now-timedelta(hours=12)
        two_attempts=all(limit<=(parse_stamp(r.get("lastAttemptAt")) or datetime.min.replace(tzinfo=timezone.utc))<=now for r in rows)
        def fresh_mention(r):
            stamp=parse_stamp(r.get("lastSuccessAt"))
            mentions=(r.get("counts") or {}).get("modelWatchBrandMentions") or {}
            count=mentions.get(brand,0) if isinstance(mentions,dict) else 0
            return (r.get("status") in {"observed","unchanged"} and not r.get("error")
                    and stamp and limit<=stamp<=now
                    and type(count) is int and count>0)
        shared_mention=any(x.get("term")==term and x.get("publisherCalendarDay")==day and any(p.get("sampleFresh") is True and (p.get("brandMentions") or {}).get(brand,0)>0 for p in x.get("providers",[])) for x in shared)
        if not two_attempts and not any(fresh_mention(r) for r in rows) and not shared_mention:
            continue
        pattern=model_watch_pattern(term)
        if not any(d>=day and pattern.search(name) for name,d in evidence if isinstance(name,str) and isinstance(d,str)):
            gaps.append(term)
    return sorted(set(gaps))
