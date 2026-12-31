"""Pure parsers for first-party creative-product updates.

Inputs are already-fetched HTML or decoded API payloads. No network access,
snapshot mutation or promotion of observations into formal model releases.
Keep source-specific evidence rules here; orchestration stays in collect_app_updates.
"""
from __future__ import annotations

from datetime import datetime
from email.utils import parsedate_to_datetime
import xml.etree.ElementTree as ET
from html import unescape
from html.parser import HTMLParser
import hashlib
import re
from urllib.parse import urlencode, urlsplit, urljoin, parse_qs

try:
    from scripts.snapshot_io import parse_stamp
except ModuleNotFoundError:
    from snapshot_io import parse_stamp

MAX_CHANGELOG_ROWS=400
HIGGS_CHANGELOG="https://higgsfield.ai/creator-hub/changelog"
RUNWAY_DEV_LOG="https://docs.dev.runwayml.com/changelog/"
RUNWAY_DEV_FEED=RUNWAY_DEV_LOG.rstrip("/")+".xml"
DATED_CHANGELOGS={"runway-dev-official-log":RUNWAY_DEV_FEED,
                  "jimeng-web-changelog":"https://jimeng.jianying.com/tutorials/changelog",
                  "flova-changelog":"https://www.flova.ai/en/docs/changelog/",
                  "tapnow-changelog":"https://docs.tapnow.ai/en/docs/changelog",
                  "oiioii-changelog-entry":"https://www.oiioii.ai/zh/changelog",
                  "chatcut-changelog":"https://chatcut.io/docs/changelog",
                  "descript-changelog":"https://feedback.descript.com/announcements",
                  "invideo-news":"https://invideo.io/news/"}
EDITOR_CHANGELOGS={"chatcut-changelog","descript-changelog","invideo-news"}
PRODUCT_SURFACES={"higgsfield-home":"https://higgsfield.ai/","libtv-home":"https://www.libtv.com/",
                  "oiioii-model-directory":"https://www.oiioii.ai/zh/explore/models",
                  "tapnow-agent-docs":"https://docs.tapnow.ai/en/docs/mcp/use-tapnow-in-other-agents",
                  "flova-agent-docs":"https://www.flova.ai/en/agent-mcp/",
                  "flova-model-directory":"https://www.flova.ai/en/docs/features/generation/models/",
                  "oiioii-agent-home":"https://www.oiioii.ai/",
                  "renoise-features":"https://renoise.ai/features",
                  "renoise-cutting-room-guide":"https://renoise.tv/features/ai-video-editor",
                  "tapnow-app-catalog":"https://app.tapnow.media/home/app-store",
                  "tapnow-seed-audio-1-5-model-cn":"https://app.tapnow.media/models/seed-audio-1-5",
                  "tapnow-seed-audio-1-5-model-global":"https://app.tapnow.ai/tools",
                  "tapnow-seed-audio-1-5-studio":"https://app.tapnow.media/home/app-store?detail=skill&name=seed-audio-1-5-lab",
                  "flova-public-home":"https://www.flova.ai/en/",
                  "jimeng-tutorial-nav":"https://jimeng.jianying.com/tutorials",
                  "jimeng-desktop-capabilities":"https://jimeng.jianying.com/tutorials/desktop-manual",
                  "capcut-studio-nav":"https://www.capcut.com/blog",
                  "jianying-model-hub":"https://www.jianying.com/"}
LIBTV_PLUGIN_REPO="https://github.com/liblib-ai/marketplace"
LIBTV_PLUGIN_API="https://api.github.com/repos/liblib-ai/marketplace/commits?sha=main&per_page=30"
HIGGS_SKILLS_REPO="https://github.com/higgsfield-ai/skills"
HIGGS_SKILLS_API="https://api.github.com/repos/higgsfield-ai/skills/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=30"
RENOISE_PLUGIN_REPO="https://github.com/renoise-ai/renoise-plugins-official"
RENOISE_PLUGIN_API="https://api.github.com/repos/renoise-ai/renoise-plugins-official/releases?per_page=30"
GITHUB_PRODUCT_APIS={"renoise-plugin-releases":(RENOISE_PLUGIN_REPO,RENOISE_PLUGIN_API),"libtv-codex-plugin":(LIBTV_PLUGIN_REPO,LIBTV_PLUGIN_API),"higgsfield-skills-features":(HIGGS_SKILLS_REPO,HIGGS_SKILLS_API)}
VOID={"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}

class VisibleText(HTMLParser):
    """Conservative server-rendered text only, not bundled JS or hidden fields."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack=[]
        self.parts=[]
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        hidden=(tag in {"script","style","template","noscript","head","svg"} or "hidden" in attrs
                or attrs.get("aria-hidden")=="true" or bool(re.search(r"display\s*:\s*none|visibility\s*:\s*hidden",attrs.get("style") or "",re.I)))
        if tag not in VOID:
            self.stack.append((tag,hidden or any(v for _,v in self.stack)))
    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in VOID:
            self.handle_endtag(tag)
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==tag:
                del self.stack[i:]
                break
    def handle_data(self,data):
        if not any(v for _,v in self.stack):
            self.parts.append(data)

def parse_surface(page,source):
    p=VisibleText()
    p.feed(page)
    p.close()
    text=" ".join(" ".join(p.parts).split())
    if not all(a in text for a in source["anchors"]):
        raise ValueError("Expected app navigation absent; login, client-rendered shell or changed template")
    prefixes="|".join(re.escape(p) for p in source["modelPrefixes"])
    pattern=rf"(?<![A-Za-z0-9_.-])({prefixes})\s*(\d+(?:\.\d+)+)(?![\d.]|[-_][A-Za-z0-9])"
    labels={}
    for m in re.finditer(pattern,text,re.I):
        tail=text[m.end():]
        # Variant suffixes must not be silently reduced to a base model.
        if re.match(r"\s+(?:pro|lite|fast|mini|plus|preview|turbo|ultra|vip)\b",tail,re.I):
            continue
        prefix=next(x for x in source["modelPrefixes"] if x.casefold()==m[1].casefold())
        name=prefix+" "+m[2]
        key=name.casefold().replace(" ","")
        labels[key]={"modelName":name,"category":"audio" if prefix.casefold()=="seedaudio" else "video" if prefix.casefold()=="seedance" else "image",
                     "claimType":"first-party-visible-label"}
    if not labels:
        raise ValueError("No explicit model labels in readable app surface")
    return labels


class ProductLinks(VisibleText):
    """Visible same-host navigation labels; never execute the page or follow links."""
    def __init__(self):
        super().__init__()
        self.links=[]
        self.active=None

    def handle_starttag(self,tag,attrs):
        super().handle_starttag(tag,attrs)
        if tag=="a" and not any(hidden for _,hidden in self.stack):
            a=dict(attrs)
            self.active={"href":a.get("href",""),"label":a.get("aria-label",""),"parts":[]}

    def handle_data(self,data):
        super().handle_data(data)
        if self.active is not None and not any(hidden for _,hidden in self.stack):
            self.active["parts"].append(data)

    def handle_endtag(self,tag):
        if tag=="a" and self.active is not None:
            self.links.append(self.active)
            self.active=None
        super().handle_endtag(tag)


class JianyingModelMenu(HTMLParser):
    """The 剪映 site's collapsed 模型广场 (now 功能与模型) menu, scoped by its test ids.

    Only anchors inside one of ``MENUS`` with an ``nav-model-item-<slug>``
    id are read; the model name is the first text and a ``nav-model-badge`` span is
    the publisher's own badge (首发 etc.). No dates are read: none are published.
    """
    MENUS={"nav-model-plaza-dropdown","nav-features-models-dropdown"}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth=0
        self.menu_depth=None
        self.item=None
        self.badge=False
        self.items=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in VOID:
            return
        self.depth+=1
        testid=a.get("data-testid") or ""
        if self.menu_depth is None and testid in self.MENUS:
            self.menu_depth=self.depth
        elif self.menu_depth is not None and tag=="a" and testid.startswith("nav-model-item-"):
            self.item={"slug":testid[len("nav-model-item-"):],"href":a.get("href",""),"parts":[],"badge":"","depth":self.depth}
        elif self.item is not None and testid.startswith("nav-model-badge-"):
            self.badge=True
    def handle_endtag(self,tag):
        if tag in VOID:
            return
        if self.item is not None and tag=="a" and self.depth==self.item["depth"]:
            self.items.append(self.item)
            self.item=None
        if self.badge and tag=="span":
            self.badge=False
        if self.menu_depth is not None and self.depth==self.menu_depth:
            self.menu_depth=None
        self.depth-=1
    def handle_data(self,data):
        if self.item is None or not data.strip():
            return
        if self.badge:
            self.item["badge"]+=data.strip()
        else:
            self.item["parts"].append(data.strip())


class ModelTableRows(VisibleText):
    """Read visible model-table rows only; ignore navigation and hidden markup."""
    def __init__(self):
        super().__init__()
        self.rows=[]
        self.row=None
        self.cell=None
    def handle_starttag(self,tag,attrs):
        super().handle_starttag(tag,attrs)
        if any(hidden for _,hidden in self.stack):
            return
        if tag=="tr" and any(t=="table" for t,_ in self.stack):
            self.row=[]
        elif tag in {"td","th"} and self.row is not None:
            self.cell=[]
    def handle_data(self,data):
        super().handle_data(data)
        if self.cell is not None and not any(hidden for _,hidden in self.stack):
            self.cell.append(data)
    def handle_endtag(self,tag):
        if tag in {"td","th"} and self.cell is not None and self.row is not None:
            self.row.append(" ".join(" ".join(self.cell).split()))
            self.cell=None
        elif tag=="tr" and self.row is not None:
            self.rows.append(self.row)
            self.row=None
            self.cell=None
        super().handle_endtag(tag)


def flova_platform_specs(value):
    """Extract bounded numeric claims from the publisher's specification cell.

    These are platform-listed output choices, not native model capabilities.
    No membership/pricing text, verbatim description, or inferred limits.
    """
    result={}
    resolutions=list(dict.fromkeys(re.findall(r"\b(?:[0-9]{3,4}p|1(?:\.5)?K|2K|4K)\b",value)))
    if resolutions:
        result["resolutions"]=resolutions[:8]
    duration=re.search(r"(?<![\d.])(\d{1,3}(?:\s*(?:[–-]|/)\s*\d{1,3})*)\s*sec\b",value,re.I)
    if duration:
        result["durationSeconds"]=re.sub(r"\s+","",duration[1]).replace("–","-")
    omni=re.search(r"Omni Reference\s*\(([^)]{1,120})\)",value,re.I)
    if omni:
        limit=re.search(r"\bup to\s+(\d{1,3})\s*$|\b\d{1,3}\s*[–-]\s*(\d{1,3})\s*$",omni[1],re.I)
        if limit:
            result["omniReferenceMax"]=int(limit[1] or limit[2])
    images=re.search(r"\bup to\s+(\d{1,3})\s+(?:Reference\s+images?|images?)\b",value,re.I)
    if images:
        result["imageReferenceMax"]=int(images[1])
    references=re.search(r"\bup to\s+(\d{1,3})\s+references\b",value,re.I)
    if references:
        result["referenceMax"]=int(references[1])
    if re.search(r"(?:^|·)\s*Native audio\s*(?:·|$)",value,re.I):
        result["nativeAudio"]=True
    # Scope can qualify a mode rather than the entire model.
    restrictions=[label for phrase,label in (("Only new Projects","new-projects"),("Only old Projects","old-projects")) if phrase.casefold() in value.casefold()]
    if restrictions:
        result["projectRestrictions"]=restrictions
    return result


class DesktopManualHeadings(HTMLParser):
    """Read section headings, not navigation links or individual setup steps."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.heading=None
        self.headings=[]
        self.hidden=0

    def handle_starttag(self,tag,attrs):
        if tag in {"script","style","nav"}:
            self.hidden+=1
        if not self.hidden and tag in {"h2","h3","h4","h5"}:
            self.heading=[]

    def handle_endtag(self,tag):
        if tag in {"script","style","nav"}:
            self.hidden=max(0,self.hidden-1)
        if tag in {"h2","h3","h4","h5"} and self.heading is not None:
            self.headings.append(" ".join(" ".join(self.heading).split()))
            self.heading=None

    def handle_data(self,data):
        if self.heading is not None and not self.hidden:
            self.heading.append(data)


def jimeng_desktop_capabilities(page,add,source):
    parser=DesktopManualHeadings()
    parser.feed(page)
    parser.close()
    # Only numbered feature sections. Nested permission/setup examples are not releases.
    for heading in parser.headings:
        match=re.fullmatch(r"2\.\d+\s+(.{2,70})",heading)
        if not match:
            continue
        label=match[1].strip()
        if not re.search(r"Computer Use|Browser Use|应用连接器|\bCLI\b|MCP|技能|本地 Agent|操作电脑|操作浏览器",label,re.I):
            continue
        add("即梦桌面 · "+label,"桌面端 · 创作能力",source["url"],
            identity="jimeng-desktop-capability|"+label.casefold())


def parse_product_surface(page,source):
    """Observe named public product surfaces, not the authenticated editor or changelog."""
    if PRODUCT_SURFACES.get(source["id"])!=source["url"]:
        raise ValueError("Unapproved public product surface")
    if source["id"]=="oiioii-agent-home":
        # The announcement bar rotates: whichever slides are off turn at this
        # second are marked aria-hidden, though every visitor sees them.
        page=re.sub(r"<[^<>]*data-home-v3-promo-slide[^<>]*>",lambda m:m[0].replace('aria-hidden="true"',""),page)
    parser=ProductLinks()
    parser.feed(page)
    parser.close()
    text=" ".join(" ".join(parser.parts).split())
    rows={}
    def add(name,area,url,stage=None,identity=None):
        name=" ".join(name.split()).strip()
        if not 2<=len(name)<=100 or re.search(r"discount|coupon|pricing|black friday|% off|credits?|促销|折扣|积分|会员|低至|大赛|挑战赛",name,re.I):
            return
        if name in {"独家首发","模型上新","新增","上新","上线","升级","更新","优化","支持","New"}:
            return
        key=hashlib.sha256((identity or (area+"|"+name.casefold()+"|"+url)).encode()).hexdigest()
        rows[key]={"featureName":name,"productArea":area,"featureUrl":url,"category":"app",
                   "claimType":"first-party-product-surface","updateType":"surface-observation"}
        if stage:
            rows[key]["surfaceStage"]=stage
    if source["id"]=="jimeng-desktop-capabilities":
        jimeng_desktop_capabilities(page,add,source)
    elif source["id"]=="libtv-home":
        # The Dec 2026 home redesign dropped the brand word from visible body
        # text; the approved fixed URL identifies the publisher instead.
        if not all(x in text for x in ("版本更新记录","新建画布创作")):
            raise ValueError("LibTV public product surface not readable")
        # The home page names the current release beside its changelog entry.
        # A version label is an observation, not a dated release.
        version=re.search(r"版本更新记录\s+(v\d+(?:\.\d+){1,3})(?![\d.])",text)
        if version:
            add("LibTV "+version[1],"版本更新记录",source["url"],identity="libtv-version|"+version[1])
        if "代码成片" in text:
            add("代码成片","代码成片入口",source["url"])
        for name in ("LibTV 画布","LibTV Agent BETA","LibTV 3D-BOX","视频生成","图片生成","音频生成","剧本生成","智能剪辑"):
            if name in text:
                add(name,"公开功能入口",source["url"])
        # Project, asset and plugin are public navigation entries, not promises
        # of specific features inside a logged-in workspace.
        nav=text.split("创作",1)[0]
        if "首页" in nav and all(x in nav for x in ("项目","资产","插件")):
            for name in ("项目","资产","插件"):
                add(name,"公开导航入口",source["url"])
        # Redesigned home: model tiles sit between the create box and the
        # showcase. Keep explicit model names only; prices and slogans are dropped.
        labels=[" ".join(part.split()).strip() for part in parser.parts]
        labels=[x for x in labels if x]
        # Exact labels only: "画布创作" is also a fragment of the create-box prompt.
        for name in ("画布创作","对话创作","剪辑器"):
            if name in labels:
                add(name,"公开功能入口",source["url"])
        if "最近上新" not in text and "新建画布创作" in labels:
            start=labels.index("新建画布创作")+1
            end=next((i for i in range(start,len(labels)) if labels[i]=="创作精选"),start)
            for label in labels[start:end][:40]:
                tile=re.fullmatch(r"([A-Za-z][A-Za-z0-9-]*(?:\s+(?:V?\d+(?:\.\d+)*|Flash|Pro|Fast|Lite|Mini|Max|Turbo|Preview)){0,4})(?:\s*[·・]?\s*(独家首发|首发))?",label)
                if not tile or not (re.search(r"\d",tile[1]) or tile[2]):
                    continue
                add(tile[1]+(tile[2] or ""),"首页模型入口",source["url"])
        if "最近上新" in text and "创作精选" in text.split("最近上新",1)[1]:
            # Use positions, rather than substring membership in the concatenated
            # section: a repeated label outside the section is not new evidence.
            active=False
            model_parts=[]
            for part in parser.parts:
                label=" ".join(part.split()).strip()
                if label=="最近上新":
                    active=True
                    continue
                if active and label=="创作精选":
                    break
                if not active or not label or len(label)>100:
                    continue
                if re.fullmatch(r"(?:独家首发|模型上新)",label):
                    # Adjacent model-name fragments often occupy separate spans.
                    candidate=" ".join(model_parts[-3:])
                    match=re.search(r"([A-Za-z][A-Za-z0-9-]*(?:\s+\d+(?:\.\d+)*|-[0-9]+(?:\.[0-9]+)*)(?:\s+(?:Flash|Pro|Fast|Lite|Mini|Max|Turbo))?)$",candidate,re.I)
                    if match:
                        add(match[1]+label,"首页近期推荐",source["url"])
                    model_parts=[]
                    continue
                if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 .+-]{0,60}",label):
                    model_parts.append(label)
                    model_parts=model_parts[-3:]
                else:
                    model_parts=[]
                if len(label)<2:
                    continue
                if re.search(r"教程|课程|视频课|电影节|展评|比赛|挑战赛|活动|直播|获奖|作品精选|用户案例|tutorial|course|contest|festival|webinar",label,re.I):
                    continue
                # Explicit lifecycle notices are observations, not inferred withdrawals.
                if re.search(r"已下架|正式下架|即将下架|计划下架|停止服务|停止支持|不再提供|\b(?:will be retired|has been retired|is discontinued|will be discontinued|end of support)\b",label,re.I):
                    if not re.search(r"是否|会不会|可能|风险|如果|传闻|\?|？",label,re.I):
                        add(label,"首页官方通知",source["url"],stage="lifecycle-notice")
                    continue
                if (re.search(r"新增|上新|上线|接入|升级|更新|优化|支持|已开放|正式开放|全新|功能发布|独家首发|\bnew\b|(?<=[\u4e00-\u9fff])New$|\b(?:launch(?:ed)?|introducing|now supports|now available)\b",label,re.I)):
                    # Mixed promo and product headlines are retained only if the
                    # explicit feature/model clause can be separated cleanly.
                    label=re.split(r"[·|｜，,；;]",label,maxsplit=1)[0].strip()
                    if re.search(r"新增|上新|上线|接入|升级|更新|优化|支持|已开放|正式开放|全新|功能发布|独家首发|\bnew\b|(?<=[\u4e00-\u9fff])New$|\b(?:launch(?:ed)?|introducing|now supports|now available)\b",label,re.I):
                        add(label,"首页近期推荐",source["url"])
    elif source["id"]=="jimeng-tutorial-nav":
        # Public, server-rendered doc navigation: one entry per official manual (studios, CLI, plugins,
        # model guides). A new manual here is how new Jimeng studios/tools surface without login.
        if not all(x in text for x in ("教程中心","更新日志")):
            raise ValueError("Jimeng tutorial navigation not readable")
        skip=re.compile(r"^(?:更新日志|网页版|桌面客户端|即梦网页版产品手册|团队版本|即梦网页版更新日志)$|上一篇|下一篇|查看《|→|←")
        areas=((r"^/tutorials/drama-studio/","短剧工作室"),(r"-studio$","工作室"),(r"cli","CLI / Agent"),
               (r"plugin|skill|tool|whitebox","插件 / 技能"),(r"prompt-guide|seedream|seedance|video-|image-","模型手册"))
        for link in parser.links:
            href=link["href"].split("#")[0].rstrip("/")
            label=" ".join("".join(link["parts"]).split())
            if not re.fullmatch(r"/tutorials/[a-z0-9-]+(?:/[a-z0-9-]+)?",href) or not label or skip.search(label):
                continue
            area=next((name for pattern,name in areas if re.search(pattern,href)),"教程目录")
            add(label,"官方教程 · "+area,"https://jimeng.jianying.com"+href,identity="jimeng-tutorial|"+href)
    elif source["id"]=="tapnow-agent-docs":
        if not all(x in text for x in ("Use TapNow in other Agents","TapNow","MCP")):
            raise ValueError("TapNow official MCP guide not readable")
        if "TapNow runs its own MCP service" in text:
            add("TapNow MCP 外部 Agent 创作入口","公开开发生态",source["url"])
        if "Hand over the whole brief" in text and "TapNow Agent" in text:
            add("外部 Agent 委托完整创作任务","公开开发生态",source["url"])
        if "Connect an Agent from the canvas" in text:
            add("从画布连接外部 Agent","公开开发生态",source["url"])
    elif source["id"]=="flova-agent-docs":
        if not all(x in text for x in ("Flova MCP","Flova","Agent")):
            raise ValueError("Flova official MCP guide not readable")
        if "github.com/FlovaAI/flova-plugin" in text and "Skills" in text:
            add("Flova 官方 Agent 插件 / MCP / Skills","公开开发生态",source["url"])
        if "Flova CLI" in text and "cli.flova.ai" in text:
            add("Flova CLI","公开开发生态",source["url"])
    elif source["id"]=="tapnow-app-catalog":
        if "Latest arrivals" not in text or "Pick a scene" not in text:
            raise ValueError("TapNow official app catalog not readable")
        known={"animation-studio":"Animation Studio","astra-studio":"Astra Studio","seed-audio-1-5-lab":"Seed Audio 1.5 Studio"}
        for link in parser.links:
            try:
                target=urlsplit(urljoin(source["url"],link["href"]))
                q=parse_qs(target.query)
                if (target.scheme!="https" or target.hostname!="app.tapnow.media" or target.path!="/home/app-store"
                        or target.username or target.password or target.port not in (None,443)):
                    continue
            except ValueError:
                continue
            key=(q.get("name") or [""])[0]
            if key in known and q.get("detail")==["skill"] and known[key] in " ".join(link["parts"]):
                add(known[key],"应用市场",source["url"]+"?detail=skill&name="+key)
    elif source["id"]=="tapnow-seed-audio-1-5-model-cn":
        if not re.search(r"Seed\s*Audio\s*1\.5|SeedAudio\s*1\.5",text,re.I):
            raise ValueError("TapNow domestic Seed Audio 1.5 model page not readable")
        add("Seed Audio 1.5","音频模型目录",source["url"])
    elif source["id"]=="tapnow-seed-audio-1-5-model-global":
        if not re.search(r"Seed\s*Audio\s*1\.5|SeedAudio\s*1\.5",text,re.I):
            raise ValueError("TapNow global Seed Audio 1.5 model list not readable")
        add("Seed Audio 1.5","音频模型目录",source["url"])
    elif source["id"]=="tapnow-seed-audio-1-5-studio":
        if "Seed Audio 1.5 Studio" not in text:
            raise ValueError("TapNow Seed Audio 1.5 Studio detail page not readable")
        add("Seed Audio 1.5 Studio","应用市场",source["url"])
    elif source["id"]=="flova-public-home":
        if "Flova" not in text or not re.search(r"AI (?:Video |Creation )?(?:Agent|Generation)|Professional Video Agent",text,re.I):
            raise ValueError("Flova official homepage not readable")
        if re.search(r"PixVerse V7\s*[｜|]\s*Kling 4\.5 Preview",text,re.I):
            add("PixVerse V7","官网模型说明",source["url"])
        known_kling="https://www.flova.ai/en/video-models/kling-4-5-preview/"
        for link in parser.links:
            if urljoin(source["url"],link["href"])==known_kling and "Kling 4.5 Preview" in " ".join(link["parts"]):
                add("Kling 4.5 Preview","官网模型说明",known_kling)
    elif source["id"]=="renoise-cutting-room-guide":
        if not all(re.search(pattern,text,re.I) for pattern in (r"AI Video Editor",r"Cutting Room",r"timeline",r"Renoise")):
            raise ValueError("Renoise official editor guide not readable")
        add("Cutting Room","剪辑工作流",source["url"])
    elif source["id"]=="renoise-features":
        if "Renoise Features" not in text or "Core Features" not in text or "Video Tools" not in text:
            raise ValueError("Renoise feature directory not readable")
        # Bounded exact first-party functional entrypoints, not SEO/trending
        # pages or marketing templates; visibility is not launch evidence.
        known={"/features/renoise-agent":"Renoise Agent",
               "/features/ai-video-editor":"AI Video Editor",
               "/features/ai-product-video":"AI Product Video",
               "/features/ai-video":"AI Video Generation",
               "/features/ai-storyboard-generator":"AI Storyboard Generator",
               "/features/ai-image-upscaler":"AI Image Upscaler",
               "/features/ai-voice-generator":"AI Voice Generator",
               "/features/ai-song-generator":"AI Song Generator"}
        for link in parser.links:
            target=urlsplit(urljoin(source["url"],link["href"]))
            path=target.path.rstrip("/")
            if target.scheme=="https" and target.hostname=="renoise.ai" and path in known:
                add(known[path],"公开功能入口","https://renoise.ai"+path,"catalog-listed")
        if len(rows)<2:
            raise ValueError("Renoise feature directory links missing")
    elif source["id"]=="oiioii-agent-home":
        if "OiiOii" not in text or "Oii Studio" not in text:
            raise ValueError("OiiOii public product homepage not readable")
        for pattern,name in ((r"\bOii CLI is live!", "Oii CLI"),(r"\bOii Plugin is live!", "Oii Plugin"),(r"\bDownload Desktop\b","OiiOii 桌面端")):
            if re.search(pattern,text,re.I):
                add(name,"公开开发生态",source["url"])
        # Bounded creative-mode navigation, not arbitrary project titles containing Motion.
        # The entire ordered menu is visible on the public homepage.
        if re.search(r"\bSocial Media Short Drama MV E-commerce Advertising Games Motion\b",text):
            for mode in ("Social Media","Short Drama","MV","E-commerce","Advertising","Games","Motion"):
                add("OiiOii "+mode,"公开功能入口",source["url"],"catalog-listed")
    elif source["id"]=="flova-model-directory":
        if "Supported Models" not in text or "directly selected" not in text or "Last checked on this page:" not in text:
            raise ValueError("Flova supported-model documentation not readable")
        table=ModelTableRows()
        table.feed(page)
        table.close()
        header=["Model","Best for","Main Specification","Subscription"]
        if header not in table.rows:
            raise ValueError("Flova model table headers missing")
        for cells in table.rows:
            if len(cells)!=4 or cells==header:
                continue
            name=cells[0]
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 .+_-]{1,79}",name):
                continue
            if re.search(r"coming soon|discontinued|deprecated|offline|hidden model",name+" "+cells[1],re.I):
                continue
            identity="model-directory|"+re.sub(r"[\s_-]+","",name.casefold())
            add(name,"官方模型目录",source["url"],"catalog-listed",identity=identity)
            key=hashlib.sha256(identity.encode()).hexdigest()
            if key in rows:
                specs=flova_platform_specs(cells[2])
                if specs:
                    rows[key]["platformSpecs"]=specs
        if len(rows)<2 or len(rows)>60:
            raise ValueError("Unexpected Flova model directory size")
    elif source["id"]=="capcut-studio-nav":
        # Server-rendered site menu: named studios, plugins and selectable models, never a launch date.
        groups={"Features & Tools":"CapCut 工作室入口","Plugins":"CapCut 插件","Video models":"CapCut 模型目录","Image models":"CapCut 模型目录"}
        found=set()
        for title,body in re.findall(r"<h2[^>]*>([^<]{2,40})</h2>\s*<ul[^>]*>(.*?)</ul>",page,re.S):
            title=unescape(title).strip()
            if title not in groups:
                continue
            found.add(title)
            for href,inner in re.findall(r'<a\s[^>]*?href="([^"]+)"[^>]*>(.*?)</a>',body,re.S):
                try:
                    u=urlsplit(urljoin(source["url"],unescape(href)))
                except ValueError:
                    continue
                parts=[unescape(x).strip() for x in re.split(r"<[^>]+>",inner) if x.strip()]
                if (u.scheme!="https" or u.hostname not in {"www.capcut.com","tools.capcut.com"} or u.username or u.password or u.port not in (None,443)
                        or not parts or re.search(r"coming soon",inner,re.I) or parts[0] in {"Inspiration","Video editor"}):
                    continue
                add(parts[0],groups[title],"https://"+u.hostname+u.path,"catalog-listed",identity="capcut-nav|"+groups[title]+"|"+parts[0].casefold())
        if not {"Features & Tools","Video models"}<=found or not 6<=len(rows)<=80:
            raise ValueError("CapCut site menu not readable")
    elif source["id"]=="jianying-model-hub":
        # 剪映 Hub model plaza: a catalogue listing in the site menu, not a dated
        # launch. The publisher's 首发 badge is kept as a label, never as a date.
        menu=JianyingModelMenu()
        menu.feed(page)
        menu.close()
        name_pattern=re.compile(r"[A-Za-z\u4e00-\u9fff][\w .\-\u4e00-\u9fff]{1,40}")
        for item in menu.items:
            slug=item["slug"]
            try:
                u=urlsplit(urljoin(source["url"],item["href"]))
            except ValueError:
                continue
            if (u.scheme!="https" or u.hostname!="www.jianying.com" or u.username or u.password or u.port not in (None,443)
                    or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*",slug) or u.path.rstrip("/")!="/pc/models/"+slug):
                continue
            name=" ".join(item["parts"][0].split()) if item["parts"] else ""
            if not name_pattern.fullmatch(name) or not re.search(r"[A-Za-z]",name):
                continue
            if re.search(r"即将|预告|已下线|已停用|coming soon",item["badge"]+" "+" ".join(item["parts"][1:]),re.I):
                continue
            add(name,"剪映 Hub 模型广场","https://www.jianying.com/pc/models/"+slug+"/","catalog-listed",identity="jianying-model|"+slug)
            row=rows.get(hashlib.sha256(("jianying-model|"+slug).encode()).hexdigest())
            if row and item["badge"] in {"首发","独家首发"}:
                row["publisherBadge"]=item["badge"]
        if not rows:
            raise ValueError("Jianying model plaza items not readable")
    elif source["id"]=="oiioii-model-directory":
        # Public model directory only; this is a catalogue listing, not
        # proof of authenticated generation or a dated integration.
        if not ("OiiOii" in text and re.search(r"创作模型|模型介绍|AI Models",text,re.I)):
            raise ValueError("OiiOii model directory heading missing")
        label_pattern=re.compile(r"^(?:使用\s+)?((?:GPT[- ]Image|Seedance|Seedream|SeedAudio|MAGI|Kling|可灵|Vidu|Wan|HappyHorse|Veo|Gemini(?:\s+Omni)?|Grok Imagine|Midjourney|MiniMax(?:\s+H)?|Niji|Nano Banana|Sora)\s*[- ]?\s*V?\d+(?:\.\d+)*(?:\s+(?:Pro|Fast|Lite|Flash|Mini|Max|Turbo|Ultra|Preview|Plus))?)(?![A-Za-z0-9.]|[-_][A-Za-z0-9])",re.I)
        for link in parser.links:
            try:
                u=urlsplit(urljoin(source["url"],link["href"]))
                if u.scheme!="https" or u.hostname!="www.oiioii.ai" or u.username or u.password or u.port not in (None,443):
                    continue
            except ValueError:
                continue
            if not re.fullmatch(r"/zh/(?:[a-z0-9]+(?:[-_/][a-z0-9]+)*)/?",u.path):
                continue
            # Exclude tutorial/blog/navigation and non-model links.
            if re.search(r"/(?:blog|articles|features|campaigns|pricing|price|explore|changelog|faq)(?:/|$)",u.path):
                continue
            label=" ".join(" ".join(link["parts"]).split())
            if re.search(r"已停用|已下线|即将|预告|discontinued|coming soon|deprecated|tutorial|教程|价格",label,re.I):
                continue
            match=label_pattern.match(label)
            if match:
                name=" ".join(match[1].split())
                add(name,"官方模型目录","https://www.oiioii.ai"+u.path.rstrip("/"),"catalog-listed",identity="model-directory|"+re.sub(r"[\s_-]+","",name.casefold()))
        if len(rows)<2:
            raise ValueError("OiiOii model directory cards not readable")
    else:
        if not all(x in text for x in ("Higgsfield","New drops","Cinema Studio")):
            raise ValueError("Higgsfield public product surface not readable")
        # One identity per product route, not one per marketing CTA.
        known={"/short-drama":"Short Drama","/shorts-studio":"Shorts Studio","/gpu":"GPU",
               "/supercomputer":"Supercomputer","/editing-room":"Higgsfield Editing Room",
               "/miracle":"Miracle","/mcp":"MCP","/plugins/after-effects":"Plugins for Premiere Pro / After Effects",
               "/mangaka":"Mangaka"}
        candidates={}
        for link in parser.links:
            try:
                u=urlsplit(urljoin(source["url"],link["href"]))
                if u.scheme!="https" or u.hostname!="higgsfield.ai" or u.username or u.password or u.port not in (None,443):
                    continue
            except ValueError:
                continue
            path=u.path.rstrip("/")
            label=" ".join(" ".join(link["parts"]).split())
            aria=" ".join(link["label"].split())
            named=bool(re.fullmatch(r"/(?:[a-z0-9-]+-studio|editing-room|mangaka|canvas|supercomputer|playable|gpu|shorts|short-drama|miracle|mcp|plugins/after-effects)",path))
            explicit=bool(re.fullmatch(r"/[a-z0-9-]{3,60}",path) and aria.startswith("Open ") and
                          re.search(r"\b(?:studio|editor|editing|tool|agent|canvas|computer)\b",aria,re.I))
            genjutsu=path=="/ai/video" and parse_qs(u.query).get("model")==["genjutsu"]
            if not (named or explicit or genjutsu):
                continue
            raw=re.sub(r"^Open\s+","",aria or label,flags=re.I)
            stage="coming-soon" if re.search(r"\b(?:coming soon|soon)\s*$",raw,re.I) else None
            if re.search(r"^(?:view all|learn more|start generating|try now|see all|get started)\b",raw,re.I):
                continue
            name=known.get(path) or ("Genjutsu" if genjutsu else re.sub(r"\s+(?:New|Top|Soon)$","",raw,flags=re.I))
            if not name or len(name)>100 or re.search(r"^(?:view all|learn more|start generating|try now|see all|get started)\b",name,re.I):
                continue
            url="https://higgsfield.ai"+path+("?model=genjutsu" if genjutsu else "")
            old=candidates.get(url)
            # Prefer the explicit preview label if any link has it; otherwise
            # retain the concise observed product name, not a sentence.
            if not old or len(name)<len(old[0]):
                candidates[url]=(name,stage or (old[1] if old else None))
            elif stage:
                candidates[url]=(old[0],stage)
        for url,(name,stage) in candidates.items():
            add(name,"公开产品入口",url,stage,identity="product-route|"+url)
    # A competitor's named Arena route is a product surface, not a model or a dated launch.
    official_host=urlsplit(source["url"]).hostname
    hosts={official_host}
    if official_host=="www.oiioii.ai":
        hosts.add("www.oiioii.tv")
    for link in parser.links:
        try:
            target=urlsplit(urljoin(source["url"],link["href"]))
            if target.scheme!="https" or target.hostname not in hosts or target.username or target.password or target.port not in (None,443):
                continue
        except ValueError:
            continue
        route=target.path.rstrip("/")
        label=" ".join(" ".join([link["label"],*link["parts"]]).split())
        if (not re.fullmatch(r"/(?:(?:zh|en)/)?(?:arena|model-arena|leaderboard)",route,re.I)
                or not re.search(r"模型竞技场|模型(?:评测|盲测|对战|排行)榜?|(?:model|video|image) (?:arena|leaderboard)|\b(?:Arena|Model Leaderboards?)\b",label,re.I)
                or re.search(r"即将|预告|传闻|coming soon|rumou?r",label,re.I)):
            continue
        url="https://"+target.hostname+route
        add("模型竞技场入口","模型竞技场",url,identity="model-arena|"+url)
    if not rows:
        raise ValueError("No explicit named public product capabilities")
    return dict(list(rows.items())[:60 if source["id"]=="flova-model-directory" else 40])


class ChangelogText(VisibleText):
    def __init__(self):
        super().__init__()
        self.tokens=[]
        self.heading=None
    def handle_starttag(self,tag,attrs):
        super().handle_starttag(tag,attrs)
        if tag=="h2" and not any(v for _,v in self.stack):
            self.heading=[]
    def handle_endtag(self,tag):
        if tag=="h2" and self.heading is not None:
            self.tokens.append(("heading"," ".join(" ".join(self.heading).split())))
            self.heading=None
        super().handle_endtag(tag)
    def handle_data(self,data):
        if any(v for _,v in self.stack):
            return
        value=" ".join(data.split())
        if not value:
            return
        if self.heading is not None:
            self.heading.append(value)
        else:
            self.tokens.append(("text",value))

def summary_body_fields(parts):
    body=" ".join(" ".join(parts).split())
    # Skip rather than truncate: omitted context can change the meaning.
    return {"_summaryBody":body} if 12<=len(body)<=2200 else {}


def changelog_body_summary(title, body):
    """Conservative offline paraphrases of explicit, complete capability sentences.

    No new requests, raw article storage, branding inference or availability claims.
    Unknown wording, restrictions and negative/forward-looking statements abstain.
    """
    body=" ".join(" ".join(body).split())
    if not body or len(body)>2400:
        return {}
    context=title+" "+body
    if re.search(r"\b(?:not|never|cannot|can't|don't|doesn't|won't|no longer|coming soon|planned|planning|will|may|might|could|beta|preview only|only|except|limited|unless|if|when available|rolling out)\b|尚未|暂不|不支持|不可用|仅限|仅支持|即将|计划|未来|测试版|逐步开放|部分用户|如果|除外",context,re.I):
        return {}
    rules=(
        (r"(?:split|separate) vocals and background music into (?:independent|separate) tracks", "可将人声与背景音乐拆分为独立音轨。"),
        (r"save and reuse the same character across image and video references", "可保存角色，并在图片与视频参考素材中复用同一角色。"),
        (r"adjust the light(?:ing)? and export the image to (?:a |the )?canvas", "可调整图像光照，并将结果导出到画布。"),
        (r"extract audio from (?:a |your )?video(?: files?)?(?: with one click)?", "可从视频中提取音频。"),
        (r"upload (?:entire |whole )?folders? (?:while preserving|and preserve) (?:the |their )?(?:folder )?(?:hierarchy|structure)", "支持上传文件夹并保留原有层级结构。"),
        (r"(?:use|adjust|edit) fade-in (?:duration|timing) (?:for|on) (?:video and audio|audio and video) (?:timeline )?clips", "可调整时间线中视频和音频片段的淡入时长。"),
        (r"translate (?:the |a )?selected (?:audio )?track and retain editable project media", "可翻译选定音轨，并保留可编辑的项目媒体。"),
        (r"新增参考图生成角色[，,]支持镜头间的身份保持", "可通过参考图生成角色，并保持跨镜头的角色身份一致。"),
    )
    for sentence in re.split(r"(?<=[.!?])\s+|[。！？]",body):
        sentence=sentence.strip().rstrip(".!?").strip()
        sentence=re.sub(r"^(?:you can(?: now)?|users can(?: now)?|now you can)\s+","",sentence,flags=re.I)
        for pattern,summary in rules:
            if re.fullmatch(pattern,sentence,re.I):
                return {"summaryZh":summary,"summaryMethod":"official-body-rule-v1"}
    return {}


def parse_higgs_changelog(page,source):
    p=ChangelogText()
    p.feed(page)
    p.close()
    tokens=p.tokens
    if not any(kind=="text" and value in {"What's new","What’s new"} for kind,value in tokens):
        raise ValueError("Missing changelog heading")
    day=None
    rows=[]
    current=None
    for kind,value in tokens:
        if kind=="text":
            try:
                parsed=datetime.strptime(value,"%B %d, %Y").date().isoformat()
            except ValueError:
                parsed=None
            if parsed:
                day=parsed
                current=None
                continue
        if kind=="heading":
            current={"day":day,"title":value,"tags":[]} if day else None
            if current:
                rows.append(current)
            continue
        if current is not None and len(current["tags"])<8:
            current["tags"].append(value)
    # Require an actual dated changelog structure, not generic homepage navigation.
    valid=[r for r in rows if r["tags"] and r["tags"][0] in {"Release","Feature","Improvement","Fix","Announcement"}]
    if not valid:
        raise ValueError("No dated product changelog entries")
    output={}
    # Same bounded page already fetched for recent intelligence. Retain older
    # explicit publisher records too; only presentation applies recent windows.
    for row in sorted(valid,key=lambda r:r["day"],reverse=True):
        title=row["title"]
        stage=row["tags"][0]
        if not title or len(title)>180 or stage not in {"Release","Feature","Improvement"}:
            continue
        # Suppress price/credit-only announcements, not mixed technical updates.
        if re.search(r"black friday|(?:^|\b)(?:pricing|discount|sale|credits?|subscription|bonus|deal|unlimited)(?:\b|$)|refund|promo",title,re.I):
            continue
        product=row["tags"][1] if len(row["tags"])>1 and len(row["tags"][1])<=45 else ""
        # The Models area also contains improvements to already integrated
        # models. Publisher stage takes precedence over the area for these.
        body=" ".join(row["tags"][2:])
        # A model-area tag alone cannot turn an explicit version improvement
        # into a new integration. Audio/Supercomputer can also announce models.
        improvement=stage=="Improvement" or bool(re.search(r"\b(?:update|upgrades?|improvements?|now supports|now generates from reference images|new build)\b",title,re.I)) or bool(re.search(r"\breplaced the previous version\b",body,re.I))
        explicit_model=bool(re.search(r"\bmodel\b.{0,180}\bnow (?:available|on|in)\b",body,re.I))
        integration=stage=="Feature" and (product=="Models" or (product in {"Audio","Supercomputer","Video Tools","Image Tools"} and explicit_model))
        kind="product-improvement" if improvement else "model-integration" if integration else "product-feature" if stage=="Feature" else "product-release"
        key=hashlib.sha256((row["day"]+"|"+title).encode()).hexdigest()
        output[key]={"featureName":title,"publisherCalendarDay":row["day"],"updateType":kind,
                     "productArea":product,"publisherLabel":stage,"category":"app",
                     "claimType":"first-party-product-changelog",**changelog_body_summary(title,row["tags"][2:]),**summary_body_fields(row["tags"][2:])}
    if not output:
        raise ValueError("No relevant dated product changelog entries")
    return dict(list(output.items())[:MAX_CHANGELOG_ROWS])


def parse_runway_dev_feed(raw,source):
    """Publisher-dated API integrations and model upgrades, not original releases."""
    if source.get("id")!="runway-dev-official-log" or source.get("url")!=RUNWAY_DEV_FEED:
        raise ValueError("Unapproved Runway feed")
    if b"<!doctype" in raw.lower() or b"<!entity" in raw.lower():
        raise ValueError("Unexpected Runway feed declaration")
    try:
        root=ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError("Invalid Runway RSS") from exc
    channel=root.find("channel")
    if root.tag!="rss" or channel is None or channel.findtext("link","").strip()!=RUNWAY_DEV_LOG:
        raise ValueError("Unexpected Runway RSS channel")
    rows={}
    for entry in channel.findall("item")[:MAX_CHANGELOG_ROWS]:
        if entry.findtext("category","").strip()!="Models":
            continue
        title=" ".join(entry.findtext("title","").split())
        link=entry.findtext("link","").strip()
        anchor=re.fullmatch(re.escape(RUNWAY_DEV_LOG)+r"#(\d{4}-\d{2}-\d{2})-[a-z0-9-]+",link)
        if not anchor or not 4<=len(title)<=180:
            continue
        try:
            stamp=parsedate_to_datetime(entry.findtext("pubDate",""))
        except (ValueError,TypeError,OverflowError):
            continue
        day=anchor.group(1)
        if stamp.tzinfo is None or stamp.date().isoformat()!=day:
            continue
        key=hashlib.sha256(link.encode()).hexdigest()
        integration=bool(re.search(r"\bon Runway Dev$",title,re.I))
        note=VisibleText()
        note.feed(entry.findtext("description","")[:4000])
        rows[key]={"featureName":title,"publisherCalendarDay":day,
                   "updateType":"model-integration" if integration else "product-improvement",
                   "productArea":"API","publisherLabel":"Models","category":"app",
                   "claimType":"first-party-product-changelog","sourceUrl":link,
                   **summary_body_fields(note.parts)}
    if not rows:
        raise ValueError("No dated Runway model changes")
    return rows


def parse_month_changelog(page,source):
    """Official month-precision product versions; never invent a day or new model launch."""
    if source.get("id")!="oiioii-changelog-entry":
        raise ValueError("Unapproved month changelog")
    parser=ChangelogText()
    parser.feed(page)
    parser.close()
    if not any(v in {"更新日志","OiiOii 的新版本"} for _,v in parser.tokens):
        raise ValueError("Expected OiiOii changelog marker absent")
    rows=[]
    current=None
    for kind,value in parser.tokens:
        if kind=="heading":
            current=None
            match=re.fullmatch(r"(v\d+(?:\.\d+)+)\s*[—–-]\s*(.{2,120}?)\s*[（(](\d{4}-\d{2})[）)]",value)
            if match:
                version,title,month=match.groups()
                try:
                    datetime.strptime(month,"%Y-%m")
                except ValueError:
                    continue
                current={"version":version,"title":title,"month":month,"body":[]}
                rows.append(current)
        elif current is not None and len(current["body"])<8:
            current["body"].append(value)
    output={}
    for row in rows:
        if len(" ".join(row["body"]))<12 or re.search(r"优惠|价格|促销|积分|宣传片",row["title"]):
            continue
        key=hashlib.sha256((row["month"]+"|"+row["version"]+"|"+row["title"]).encode()).hexdigest()
        output[key]={"featureName":row["title"],"productVersion":row["version"],
                     "publisherCalendarMonth":row["month"],"datePrecision":"month",
                     "updateType":"product-release","productArea":"平台版本","publisherLabel":"Changelog",
                     "category":"app","claimType":"first-party-product-milestone",**changelog_body_summary(row["title"],row["body"]),**summary_body_fields(row["body"])}
        # Preserve individually named new render backends in this version's
        # explicitly dated paragraph. The month is not a precise launch date.
        for paragraph in row["body"]:
            match=re.fullmatch(r"新增[：:]\s*(.{3,100}?)\s*作为渲染后端[。.]?",paragraph)
            if not match:
                continue
            names=re.split(r"\s*(?:、|和|及|与|，|,)\s*",match[1])
            if not 1<=len(names)<=5 or not all(re.fullmatch(r"(?:Sora|Veo|Seedance|Kling|Vidu|Wan|MiniMax H|MAGI)[ -]?\d+(?:\.\d+)*(?:\s+(?:Pro|Fast|Flash|Mini|Max))?",n,re.I) for n in names):
                continue
            for name in names:
                ident=hashlib.sha256((row["month"]+"|"+row["version"]+"|render-backend|"+name.casefold()).encode()).hexdigest()
                output[ident]={"featureName":name,"productVersion":row["version"],
                               "publisherCalendarMonth":row["month"],"datePrecision":"month",
                               "updateType":"model-integration","productArea":"新增渲染后端",
                               "publisherLabel":"Changelog","category":"app","claimType":"first-party-product-milestone"}
    if not output:
        raise ValueError("No explicit monthly product versions")
    return dict(list(output.items())[:MAX_CHANGELOG_ROWS])


class JimengChangelogBlocks(VisibleText):
    """Collect visible article headings and feature paragraphs, not TOC links."""
    def __init__(self):
        super().__init__()
        self.blocks=[]
        self.block=None

    def handle_starttag(self,tag,attrs):
        super().handle_starttag(tag,attrs)
        if tag in {"h1","h2","p","li"} and self.block is None and not any(v for _,v in self.stack):
            self.block=(tag,dict(attrs).get("id"),len(self.stack),[])

    def handle_endtag(self,tag):
        if self.block and tag==self.block[0] and len(self.stack)==self.block[2]:
            kind,anchor,_,parts=self.block
            value=" ".join("".join(parts).split())
            if value:
                self.blocks.append((kind,anchor,value))
            self.block=None
        super().handle_endtag(tag)

    def handle_data(self,data):
        if self.block and not any(v for _,v in self.stack):
            self.block[3].append(data)


JIMENG_SKIP=r"优惠|促销|充值|限时折扣|体验价|招募|其他体验优化"


def jimeng_section_rows(day,area,blocks):
    """One dated section -> feature titles.

    Most sections number features ("#01 ..."). Studio sections (e.g. 2026.11.17 动效工作室) use
    a "产品名（去体验）" lead line, a description paragraph and bullets instead; read those
    only when the section has no numbered features, so numbered sections are unchanged.
    """
    numbered=[m[1].rstrip("：:。") for tag,value in blocks for m in [re.fullmatch(r"#\s*\d{1,2}\s+(.{4,115})",value)] if m]
    if numbered:
        return numbered
    titles=[]
    lead=None
    for i,(tag,value) in enumerate(blocks):
        head=re.fullmatch(r"(.{2,40}?)\s*[（(]\s*去体验\s*[)）]",value)
        if tag=="p" and head:
            lead=head[1].strip()
            nxt=blocks[i+1] if i+1<len(blocks) else None
            desc=nxt[1].rstrip("～~。") if nxt and nxt[0]=="p" and 12<=len(nxt[1])<=110 and not re.search(r"去体验",nxt[1]) else ""
            if desc or lead!=area:
                titles.append(lead+("：" + desc if desc else ""))
        elif tag=="li" and lead and 6<=len(value)<=110:
            # Prefix with the section's product area only; a later caption line may sit between bullets.
            titles.append((area+" · " if area!="网页版" else "")+value.rstrip("。"))
    return titles


def parse_jimeng_changelog(page):
    parser=JimengChangelogBlocks()
    parser.feed(page)
    parser.close()
    heading_seen=False
    output={}
    url=DATED_CHANGELOGS["jimeng-web-changelog"]
    sections=[]
    current=None
    for tag,anchor,value in parser.blocks:
        if tag=="h1":
            heading_seen=bool(re.fullmatch(r"即梦网页版\s*更新日志",value))
            current=None
        elif tag=="h2":
            current=None
            match=re.fullmatch(r"(\d{4}\.\d{1,2}\.\d{1,2})\s*更新日志(?:\s*[｜|]\s*(.{1,50}))?",value)
            if not heading_seen or not match:
                continue
            try:
                dated=datetime.strptime(match[1],"%Y.%m.%d").date().isoformat()
            except ValueError:
                continue
            if anchor==f"release-{dated}":
                current=(dated,(match[2] or "网页版").strip(),[])
                sections.append(current)
        elif current and tag in {"p","li"}:
            current[2].append((tag,value))
    for day,area,blocks in sections:
        for title in jimeng_section_rows(day,area,blocks):
            title=title[:115]
            if re.search(JIMENG_SKIP,title):
                continue
            key=hashlib.sha256((day+"|"+title).encode()).hexdigest()
            output[key]={"featureName":title,"publisherCalendarDay":day,"productArea":area,
                         "updateType":"product-update","category":"app","publisherLabel":"即梦网页版更新日志",
                         "claimType":"first-party-product-changelog","sourceUrl":f"{url}#release-{day}"}
    if not output:
        raise ValueError("No dated Jimeng product features")
    return dict(sorted(output.items(),key=lambda item:item[1]["publisherCalendarDay"],reverse=True)[:MAX_CHANGELOG_ROWS])


def _texts(html):
    return [t for t in (" ".join(unescape(x).split()) for x in re.split(r"<[^>]+>",html)) if t]


# Housekeeping inside a bundled release title; the reader wants what they can now do.
_CHORES=re.compile(r"\b(?:fix(?:es)?|billing|checkout|reliability|stability|credits? (?:protection|breakdown|ledger)|(?:plan|period) upgrades?|annual plans?)\b",re.I)


def bundle_title(title):
    """A release title that lists many things, without its fixes and version prefix."""
    parts=[re.sub(r"^(?:and|plus)\s+|^&\s*","",x.strip()) for x in re.split(r",\s+",title)]
    kept=[x for x in parts if x and not _CHORES.search(x)]
    text=", ".join(kept)
    text=re.sub(r"\bDesktop \d+(?:\.\d+)+(?:\s*\([^)]*\))?(?:\s*& Web updates)?:\s*","",text)
    return text.strip(" ,")


def _chatcut_rows(page):
    for path,day,inner in re.findall(r'<a\b[^>]*href="(/docs/changelog/(\d{4}-\d{2}-\d{2})-[^"?#]+)"[^>]*>(.*?)</a>',page,re.S):
        texts=_texts(inner)[1:]  # the first text is the printed date
        if texts:
            yield day,bundle_title(texts[0]),path,texts[1] if len(texts)>1 else ""


def _descript_rows(page):
    for block in re.split(r"(?=<time\b)",page)[1:]:
        stamp=re.search(r'<time\b[^>]*datetime="(\d{4}-\d{2}-\d{2})T',block,re.I)
        head=re.search(r'<a\b[^>]*href="(/announcements/[^"?#]+)"[^>]*>\s*<h2[^>]*>(.*?)</h2>',block,re.S)
        if not stamp or not head:
            continue
        title=" ".join(_texts(head[2]))
        body=[x for x in _texts(block[head.end():]) if x not in {"New","Improved","Fixed",title}]
        if "Fixed" in _texts(block[:head.start()]):
            continue
        stop=next((i for i,x in enumerate(body) if x.casefold()=="how to find it"),len(body))
        # A roundup covers dozens of items; only its opening paragraph describes the whole.
        yield stamp[1],title,head[1]," ".join(body[:1 if re.match(r"release round",title,re.I) else stop])


def _invideo_rows(page):
    for path,inner in re.findall(r'<a\b[^>]*href="(/news/[^"?#]+)"[^>]*>(.*?)</a>',page,re.S):
        texts=_texts(inner)
        if len(texts)<3 or texts[1]!="Product Updates":
            continue
        try:
            day=datetime.strptime(texts[0],"%b %d, %Y").date().isoformat()
        except ValueError:
            continue
        yield day,texts[2],path,""


def parse_editor_changelog(page,source):
    """Dated release lists of agent-first video editors: one row per release, linked to its own page."""
    rows={"chatcut-changelog":_chatcut_rows,"descript-changelog":_descript_rows,"invideo-news":_invideo_rows}[source["id"]]
    page=re.sub(r"<(script|style|svg|template)\b.*?</\1>","",page,flags=re.S|re.I)
    output,read={},0
    for day,title,path,body in rows(page):
        read+=1
        try:
            datetime.strptime(day,"%Y-%m-%d")
        except ValueError:
            continue
        if not 3<=len(title)<=180:
            continue  # nothing but fixes in this release
        # The page address outlives wording changes while a release rolls out.
        output[hashlib.sha256((day+"|"+path).encode()).hexdigest()]={
            "featureName":title,"updateType":"product-update","productArea":"","publisherLabel":"Changelog","category":"app",
            "publisherCalendarDay":day,"claimType":"first-party-product-changelog",
            "featureUrl":urljoin(DATED_CHANGELOGS[source["id"]],path),**summary_body_fields([body])}
    if not read:
        raise ValueError("Expected official changelog entries absent")
    return dict(sorted(output.items(),key=lambda kv:kv[1]["publisherCalendarDay"],reverse=True)[:MAX_CHANGELOG_ROWS])


def parse_dated_changelog(page,source):
    """Dated first-party feature headings; keep source dates, not release guesses."""
    if source["id"]=="jimeng-web-changelog":
        return parse_jimeng_changelog(page)
    if source["id"] in EDITOR_CHANGELOGS:
        return parse_editor_changelog(page,source)
    parser=ChangelogText()
    parser.feed(page)
    parser.close()
    tokens=parser.tokens
    marker={"flova-changelog":"Latest Updates","tapnow-changelog":"TapNow changelog"}[source["id"]]
    if not any(value.casefold()==marker.casefold() for _,value in tokens):
        raise ValueError("Expected official changelog heading absent")
    day=None
    month=None
    version=None
    rows=[]
    current=None
    for kind,value in tokens:
        if value.casefold()==marker.casefold():
            day=None
            month=None
            current=None
            continue
        if re.fullmatch(r"v\d+(?:\.\d+)+",value):
            version=value
            continue
        month_match=re.fullmatch(r"(\d{4}-\d{2})(?:\s*·\s*Flova\s+(\d+(?:\.\d+)+))?",value)
        if source["id"]=="flova-changelog" and month_match:
            try:
                datetime.strptime(month_match[1],"%Y-%m")
            except ValueError:
                day=None
                month=None
                current=None
                continue
            day=None
            month=month_match[1]
            version="v"+month_match[2] if month_match[2] else None
            current=None
            continue
        try:
            fmt="%Y-%m-%d" if re.fullmatch(r"\d{4}-\d{2}-\d{2}",value) else "%B %d, %Y"
            parsed=datetime.strptime(value,fmt).date().isoformat()
        except ValueError:
            parsed=None
        if parsed:
            day=parsed
            month=None
            current=None
            continue
        if kind=="heading":
            current={"day":day,"month":month,"title":value,"version":version,"body":[]} if day or month else None
            if current:
                rows.append(current)
        elif current is not None and len(current["body"])<8:
            current["body"].append(value)
    # A real entry must have explanatory text, not just a menu or date anchor.
    valid=[row for row in rows if row["body"] and len(" ".join(row["body"]))>=35 and
           row["title"].casefold() not in {"on this page","latest updates","changelog","tapnow changelog"}]
    if not valid:
        raise ValueError("No dated product feature records")
    output={}
    for row in sorted(valid,key=lambda r:r["day"] or r["month"],reverse=True):
        title=row["title"]
        if not 3<=len(title)<=180:
            continue
        if re.search(r"\b(?:pricing|discount|credit estimates?|refund|invoic\w*|billing|coupons?|promotions?|black friday|spending|payment|plan renewal)\b",title,re.I):
            continue
        # Only explicit generation-model integration wording; ambiguous titles
        # remain product updates. No model catalog mutations.
        kind="product-update"
        if re.search(r"\b(?:now supports|adds?|upgrades?|update|improvements?)\b",title,re.I):
            kind="product-improvement"
        if re.search(r"\b(?:generate (?:images?|videos?|audio|music) with|generate with\s+(?:seedance|seedream|seed audio|gpt image|kling|wan|nano banana|magi|vidu|gemini|minimax|veo|sora)\s+[\d]|(?:seedance|seedream|seed audio|gpt image|kling|wan|nano banana|magi|vidu|gemini|minimax|veo|sora)\s+[\w. -]+(?:is here|is live|is available))\b",title,re.I) and kind!="product-improvement":
            kind="model-integration"
        key=hashlib.sha256(((row["day"] or row["month"])+"|"+title).encode()).hexdigest()
        output[key]={"featureName":title,"updateType":kind,"productArea":"","publisherLabel":"Changelog","category":"app",
                     **({"publisherCalendarDay":row["day"],"claimType":"first-party-product-changelog"} if row["day"] else
                        {"publisherCalendarMonth":row["month"],"datePrecision":"month","claimType":"first-party-product-milestone"})}
        output[key].update(changelog_body_summary(title,row["body"]))
        output[key].update(summary_body_fields(row["body"]))
        if row["version"]:
            output[key]["productVersion"]=row["version"]
    if not output:
        raise ValueError("No relevant dated product updates")
    return dict(list(output.items())[:MAX_CHANGELOG_ROWS])


APPLE_LOOKUP="https://itunes.apple.com/lookup?id=6503676563&country=cn&entity=software"
# Fixed app identities and store regions; never accept arbitrary lookup URLs.
APPLE_STORES={
    "jimeng-ios-cn":(6503676563,"cn","即梦"),
    "gemini-ios-us":(6477489729,"us","Google Gemini"),
}

def approved_store_url(source):
    identity=APPLE_STORES.get(source.get("id"))
    if not identity:
        raise ValueError("Unapproved store lookup")
    track,country,name=identity
    url="https://itunes.apple.com/lookup?"+urlencode({"id":track,"country":country,"entity":"software"})
    if source.get("trackId")!=track or source.get("expectedName")!=name or source.get("lookupUrl")!=url or source.get("url")!=f"https://apps.apple.com/{country}/app/id{track}":
        raise ValueError("Unapproved store lookup")
    return url

def parse_store(payload,source):
    if not isinstance(payload,dict) or payload.get("resultCount")!=1 or not isinstance(payload.get("results"),list) or len(payload["results"])!=1:
        raise ValueError("Store lookup did not return exactly one result")
    row=payload["results"][0]
    if not isinstance(row,dict) or row.get("trackId")!=source["trackId"] or source["expectedName"] not in str(row.get("trackName") or ""):
        raise ValueError("Store app identity mismatch")
    version=row.get("version")
    stamp=parse_stamp(row.get("currentVersionReleaseDate"))
    if not isinstance(version,str) or not re.fullmatch(r"\d+(?:\.\d+){1,4}",version) or not stamp:
        raise ValueError("Store version/date missing or invalid")
    notes=row.get("releaseNotes")
    notes=notes if isinstance(notes,str) else ""
    # Do not republish version-note text. A changed hash signals review of
    # the official store page, not a model release or specific feature.
    digest=hashlib.sha256(notes.encode()).hexdigest() if notes else None
    key="ios-"+version+"-"+(digest or "no-notes")
    return {key:{"storeVersion":version,"storeVersionReleasedAt":stamp.isoformat(),
                 "notesSha256":digest,"hasReleaseNotes":bool(notes),"category":"app",
                 "claimType":"first-party-store-version"}}


def parse_libtv_plugin_releases(payload,source):
    """Read only explicit version-release commits on the official production plugin repo."""
    if source.get("id")!="libtv-codex-plugin" or source.get("url")!=LIBTV_PLUGIN_REPO or not isinstance(payload,list):
        raise ValueError("Unexpected LibTV plugin release source")
    rows={}
    for item in payload[:30]:
        if not isinstance(item,dict):
            continue
        sha=item.get("sha","")
        if not isinstance(sha,str) or not re.fullmatch(r"[0-9a-f]{40}",sha):
            continue
        commit=item.get("commit") or {}
        if not isinstance(commit,dict):
            continue
        lines=str(commit.get("message","")).splitlines()
        if not lines:
            continue
        # Merge announcements may carry the release subject as their second
        # paragraph. Prefer the main-branch merge record over its child commit.
        subject=lines[0]
        if re.fullmatch(r"Merge pull request #\d+ from liblib-ai/.+",subject) and len(item.get("parents",[]))>=2:
            subject=next((line for line in lines[1:] if line.strip()),"")
        match=re.fullmatch(r"feat\(plugin\):\s*发布 LibTV (\d+\.\d+\.\d+)(?:[，,]\s*(.{1,100}))?",subject)
        if not match:
            continue
        stamp=parse_stamp((commit.get("committer") or {}).get("date"))
        if stamp is None:
            continue
        version,detail=match.groups()
        key=hashlib.sha256(("libtv-codex-plugin|"+version).encode()).hexdigest()
        url=LIBTV_PLUGIN_REPO+"/commit/"+sha
        if item.get("html_url")!=url:
            continue
        if key in rows:
            continue
        rows[key]={"featureName":"LibTV Codex 插件 "+version+(" · "+detail if detail else ""),
                   "publisherCalendarDay":stamp.date().isoformat(),"publisherCommitAt":stamp.isoformat(),
                   "productVersion":version,"productArea":"Codex / MCP / Skills",
                   "publisherLabel":"官方插件发布提交","updateType":"product-release",
                   "category":"app","claimType":"first-party-plugin-release","sourceUrl":url,**summary_body_fields([detail or ""])}
    if not rows:
        raise ValueError("No explicit production plugin version release commits")
    return rows



def parse_renoise_plugin_releases(payload,source):
    """Published stable release tags, with explicitly user-facing feature notes."""
    if source.get("id")!="renoise-plugin-releases" or source.get("url")!=RENOISE_PLUGIN_REPO or not isinstance(payload,list):
        raise ValueError("Unexpected Renoise release source")
    rows={}
    for item in payload[:30]:
        if not isinstance(item,dict) or item.get("draft") is not False or item.get("prerelease") is not False:
            continue
        tag=item.get("tag_name","")
        match=re.fullmatch(r"renoise--v(\d+\.\d+\.\d+)",tag) if isinstance(tag,str) else None
        stamp=parse_stamp(item.get("published_at"))
        if not match or not stamp or item.get("html_url")!=RENOISE_PLUGIN_REPO+"/releases/tag/"+tag:
            continue
        version=match.group(1)
        features=[]
        for line in str(item.get("body") or "").splitlines():
            m=re.match(r"^\s*[-*]\s+feat(?:\([\w-]+\))?:\s*(.+)",line,re.I)
            if not m:
                continue
            detail=re.split(r"\s+by\s+@|\s+by\s+https?://|\s+in\s+https?://",m.group(1),maxsplit=1)[0]
            detail=re.sub(r"\s*\("+re.escape(version)+r"\)\s*$","",detail).strip()
            if 0<len(detail)<=160 and not re.search(r"pricing|discount|coupon|giveaway|subscription|credits",detail,re.I):
                features.append(detail)
        if not features:
            continue
        key=hashlib.sha256(("renoise-plugin-releases|"+version).encode()).hexdigest()
        rows[key]={"featureName":"Renoise Agent 插件 "+version+" · "+"；".join(dict.fromkeys(features[:3])),
                   "publisherCalendarDay":stamp.date().isoformat(),"publisherReleaseAt":stamp.isoformat(),
                   "productVersion":version,"productArea":"Agent / Skills / 模型路由",
                   "publisherLabel":"官方 GitHub Release","updateType":"product-release",
                   "category":"app","claimType":"first-party-plugin-release","sourceUrl":item["html_url"],**summary_body_fields(features[:3])}
    if not rows:
        raise ValueError("No explicit stable Renoise feature releases")
    return rows


def parse_higgs_skills_features(payload,source):
    """Only merged, explicitly user-facing Skills features; not website launches."""
    if source.get("id")!="higgsfield-skills-features" or source.get("url")!=HIGGS_SKILLS_REPO or not isinstance(payload,list):
        raise ValueError("Unexpected Higgsfield Skills source")
    rows={}
    for item in payload[:30]:
        if not isinstance(item,dict):
            continue
        number=item.get("number")
        stamp=parse_stamp(item.get("merged_at"))
        url=item.get("html_url")
        title=str(item.get("title") or "").strip()
        body=str(item.get("body") or "").strip()
        base=item.get("base") or {}
        if type(number) is not int or number<1 or not stamp or url!=HIGGS_SKILLS_REPO+"/pull/"+str(number):
            continue
        if base.get("ref")!="main" or (base.get("repo") or {}).get("full_name")!="higgsfield-ai/skills":
            continue
        if not body or len(title)>140 or not re.match(r"^(?:feat(?:\([\w-]+\))?:\s*|Add\s+)",title,re.I):
            continue
        if not re.search(r"\b(?:skill|workflow|generate|generation|model|image|video|audio|GIF|SVG|agent|routing)\b",title,re.I):
            continue
        if re.search(r"\b(?:pricing|discount|credit|docs?|test|install|typo|dependency|readme|fix)\b",title,re.I):
            continue
        name=re.sub(r"^feat(?:\([\w-]+\))?:\s*","",title,flags=re.I)
        key=hashlib.sha256(("higgsfield-skills-features|"+str(number)).encode()).hexdigest()
        rows[key]={"featureName":"Higgsfield Skills · "+name,"publisherCalendarDay":stamp.date().isoformat(),
                   "publisherCommitAt":stamp.isoformat(),"productArea":"Agent / Skills",
                   "publisherLabel":"官方功能合并记录","updateType":"product-feature","category":"app",
                   "claimType":"first-party-developer-change","sourceUrl":url,**summary_body_fields([body])}
    if not rows:
        raise ValueError("No explicit merged user-facing Skills features")
    return rows
