#!/usr/bin/env python3
"""What each newly verified model is good at, read from its official release page.

One optional Gemini call per run turns official text into a few fixed tags and one
plain-Chinese "good for" line. Every tag must be backed by a word in the official
text, and every number in the line must appear there too; anything else is dropped.
Readings written by hand from the official text (config/model-readings.json) win and need no call.
Output: site/data/model-strengths.json (cache keyed by release id + evidence hash).
"""
import hashlib
import html
import json
import os
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site/data"
OUTPUT = DATA / "model-strengths.json"
REVIEWED = ROOT / "config/model-readings.json"
MAX_PER_RUN = 8
EVIDENCE_CHARS = 3500
UA = "Mozilla/5.0 (compatible; AI-Creator-Radar/1.0; +https://github.com/Ai-luren/AI-Creator-Radar)"

# Fixed vocabulary per category; each tag needs one of its words in the official text.
TAGS = {
    "video": {
        "动漫": r"anime|animation|cartoon|动漫|动画|二次元",
        "长镜头": r"long[- ](?:take|shot|form|duration|video)|longer (?:video|clip)|\d+\s*(?:s|sec|secs|seconds)\b|\d+\s*秒|长镜头|一镜到底|长视频",
        "原生音频": r"native audio|audio|sound|dialogue|lip[- ]?sync|音频|声音|音效|对白|口型",
        "运镜": r"camera (?:move|motion|control)|cinematograph|运镜|镜头运动|镜头语言",
        "人物一致性": r"consisten|identity|一致性|一致",
        "多镜头叙事": r"multi[- ]?shot|storyboard|scene transition|多镜头|分镜|叙事",
        "视频编辑": r"\bedit|extend|extension|inpaint|编辑|延长|续写|修改",
        "物理与动作": r"physic|motion|action|fight|dynamic|物理|动作|打斗|高动态",
        "首尾帧控制": r"first[- ]?(?:and|&)?[- ]?last frame|start(?:ing)? (?:and|&) end(?:ing)? frame|keyframe|首尾帧|首帧|尾帧",
        "多参考": r"reference|参考",
        "写实质感": r"photoreal|realis|cinematic|写实|真实感|电影感|质感",
        "高清": r"\b4k\b|1080p|2k\b|high[- ]resolution|高清|分辨率",
        "快速低成本": r"\bfast|faster|flash|turbo|lite|cheap|lower cost|efficien|快速|更快|低成本|性价比|优速",
        "视频放大": r"upscal|放大|超分",
        "HDR": r"\bhdr\b",
        "口型同步": r"lip[- ]?sync|口型",
    },
    "image": {
        "文字渲染": r"text rendering|typograph|legible text|lettering|文字|字体|文本渲染",
        "写实质感": r"photoreal|realis|写实|真实感|质感",
        "图像编辑": r"\bedit|inpaint|outpaint|retouch|编辑|局部重绘|修图",
        "多图参考": r"reference|multi[- ]image|参考|多图",
        "风格美感": r"style|aesthetic|artistic|风格|美感|审美|艺术",
        "人物一致性": r"consisten|identity|一致性|一致",
        "高分辨率": r"\b4k\b|\b2k\b|high[- ]resolution|upscal|高分辨率|高清",
        "动漫": r"anime|niji|manga|illustration|动漫|二次元|插画",
        "设计排版": r"design|layout|poster|infographic|logo|设计|排版|海报",
        "快速低成本": r"\bfast|faster|turbo|lite|cheap|lower cost|efficien|快速|更快|低成本",
    },
    "audio": {
        "语音配音": r"speech|voice|\btts\b|text[- ]to[- ]speech|narrat|语音|配音|朗读",
        "音乐生成": r"music|song|vocal|instrumental|音乐|歌曲|人声|编曲",
        "音效": r"sound effect|\bsfx\b|foley|音效",
        "多语言": r"multilingual|languages|多语言|多语种",
        "声音克隆": r"clon|voice design|克隆|复刻",
        "实时低延迟": r"real[- ]?time|low[- ]latency|streaming|实时|低延迟",
        "情感表达": r"emotion|expressive|情感|情绪|表现力",
        "语音转文字": r"transcri|speech[- ]to[- ]text|转写|语音识别|语音转文字",
        "视频配乐": r"video[- ]to[- ](?:audio|music|sound)|for video|soundtrack|配乐|为视频",
    },
    "llm": {
        "编程": r"cod(?:e|ing)|software engineering|编程|代码",
        "推理": r"reason|math|thinking|推理|数学|思考",
        "智能体": r"agent|tool[- ]use|function call|computer use|智能体|工具调用",
        "长上下文": r"context window|long[- ]context|\d+[kKmM] (?:tokens|context)|上下文",
        "多模态理解": r"multimodal|vision|image (?:input|understanding)|video understanding|多模态|视觉|图像理解",
        "写作": r"writing|creative|写作|创作",
        "快速低成本": r"\bfast|faster|flash|mini|lite|cheap|lower cost|latency|efficien|快速|更快|低成本|性价比",
        "中文": r"chinese|中文",
    },
}
BANNED = re.compile(r"renoise|建议|可考虑|我们|你可以|未经|据传|传闻|可能会|预计", re.I)


HY_PAGE = "https://hy.tencent.com/research/"


def hy_article_text(url, timeout=15):
    """hy.tencent.com renders in the browser; read the article from its public list API."""
    try:
        req = urllib.request.Request("https://api.hunyuan.tencent.com/api/blog/publicList",
                                     data=json.dumps({"page": 1, "pageSize": 10, "pageNum": 1, "lang": "zh"}).encode(),
                                     headers={"User-Agent": UA, "Content-Type": "application/json", "Accept-Language": "zh"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            rows = json.loads(r.read(6_000_000))["data"]["list"]
        slug = url[len(HY_PAGE):].strip("/")
        row = next(x for x in rows if slug in (str(x.get("customUrl")), str(x.get("id"))))
    except Exception:
        return ""
    # HTML comments hold unpublished drafts; layout blocks ("[style]", "key = value", "@@@card") are not prose.
    lines = [x.strip() for x in re.sub(r"(?s)<!--.*?(?:-->|$)", " ", str(row.get("content") or "")).splitlines()]
    prose = [x for x in lines if x and not re.match(r"@@@|\[+\w|[\w.]+\s*=", x)]
    return " ".join([str(row.get("title") or ""), *prose])


def page_text(url, timeout=15):
    if not re.match(r"https://", url or ""):
        return ""
    if url.startswith(HY_PAGE):
        return hy_article_text(url, timeout)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            if "html" not in (r.headers.get("Content-Type") or "html"):
                return ""
            raw = r.read(600_000).decode(r.headers.get_content_charset() or "utf-8", "replace")
    except Exception:
        return ""
    raw = re.sub(r"(?is)<(script|style|noscript|svg|nav|footer|header)\b.*?</\1>", " ", raw)
    return " ".join(html.unescape(re.sub(r"(?s)<[^>]+>", " ", raw)).split())


def name_tokens(name):
    return [t for t in re.split(r"[\s/·:()（）-]+", name.lower()) if len(t) >= 2]


def focus(text, name):
    """Keep the part of the page around the model name; empty when it never appears."""
    low, tokens = text.lower(), name_tokens(name)
    key = name.lower() if name.lower() in low else next((t for t in tokens if re.search(r"\d", t) and t in low), "")
    if not key:
        return ""
    i = max(0, low.find(key) - 150)  # little context before: directory pages list other models there
    return text[i:i + EVIDENCE_CHARS]


VERIFY_NOTE = re.compile(r"官方来源|独立来源|自动(?:确认|推断|核验)|发布标题|结构化发布日期|首发|核验|核实|未经|发布或开放阶段|待复核|可用性目录")


def clean_note(note):
    """Drop our own verification remarks; keep what the vendor said."""
    return "".join(p for p in re.split(r"(?<=[。；;])", note or "") if p.strip() and not VERIFY_NOTE.search(p)).strip()


def evidence_for(row, updates, fetch=page_text):
    notes = [clean_note(row.get("summary")), clean_note(row.get("readingSummaryZh"))]
    notes += [clean_note(u.get("summary")) for u in updates if u.get("official") is True
              and u.get("modelId") == row.get("modelFamilyId") and row["modelName"].lower() in str(u.get("title") or "").lower()]
    page = focus(fetch(row["url"]), row["modelName"])
    text = " ".join(x for x in [page] + notes if x).strip()[:EVIDENCE_CHARS + 1500]
    return (text, "official-page" if page else "release-notes") if len(text) >= 12 else ("", "")


def candidates(releases, updates, cache, today, fetch=page_text):
    start = (today - timedelta(days=29)).isoformat()
    out = []
    for row in releases:
        if row.get("evidenceType") != "official-release" or not row.get("verifiedAt") or row.get("category") not in TAGS:
            continue
        if not row.get("modelName") or not str(row.get("url", "")).startswith("https://") or str(row.get("publishedAt", ""))[:10] < start:
            continue
        prior = cache.get(row["id"]) or {}
        if prior.get("source") == row["url"] and (prior.get("tags") or prior.get("failedOn") == today.isoformat()):
            continue
        text, basis = evidence_for(row, updates, fetch)
        if not text:
            continue
        out.append({"id": row["id"], "modelName": row["modelName"], "category": row["category"], "url": row["url"],
                    "basis": basis, "evidence": text, "hash": hashlib.sha256(text.encode()).hexdigest()[:16]})
        if len(out) == MAX_PER_RUN:
            break
    return out


def prompt_for(rows):
    spec = [{"id": r["id"], "model": r["modelName"], "allowedTags": list(TAGS[r["category"]]), "officialText": r["evidence"]} for r in rows]
    return ("You read official AI model release text and say what each model is good at, for a Chinese video-creation team.\n"
            "For every item return: tags = 1 to 4 entries copied exactly from allowedTags, only for strengths the official text itself "
            "claims; bestFor = one short plain everyday Chinese sentence (12-50 characters) naming what kind of work it suits, "
            "e.g. 适合做动漫短片和连续动作分镜. Use only facts in officialText; no numbers unless they appear there; no advice, no brand of ours, "
            "no hedging. If the text says nothing about strengths, return tags [] and bestFor \"\".\n"
            'Return JSON only: {"items":[{"id":"...","tags":["..."],"bestFor":"..."}]}\n\n' + json.dumps(spec, ensure_ascii=False))


def valid(row, item):
    tags = item.get("tags") if isinstance(item, dict) else None
    best = str((item or {}).get("bestFor") or "").strip()
    if not isinstance(tags, list) or not best:
        return None
    vocab, text = TAGS[row["category"]], row["evidence"]
    tags = [t for t in dict.fromkeys(tags) if t in vocab and re.search(vocab[t], text, re.I)][:4]
    if not tags or not 8 <= len(best) <= 60 or not re.search(r"[\u4e00-\u9fff]", best) or BANNED.search(best):
        return None
    if any(n not in text for n in re.findall(r"\d+(?:\.\d+)?", best)):
        return None
    return {"tags": tags, "bestFor": best.rstrip("。") + "。"}


def apply_reviewed(doc, releases, reviewed):
    """Put hand-written readings in the cache; return whether anything changed."""
    cache, changed = doc.setdefault("items", {}), False
    by_version = {x["modelVersionId"]: x for x in reviewed}
    for row in releases:
        x = by_version.get(row.get("modelVersionId"))
        if not x:
            continue
        entry = {"modelName": row["modelName"], "category": row["category"], "source": row["url"], "basis": "reviewed",
                 "evidenceUrl": x["evidenceUrl"], "tags": x["tags"], "bestFor": x["bestFor"], "generatedOn": x["reviewedOn"]}
        if cache.get(row["id"]) != entry:
            cache[row["id"]], changed = entry, True
    return changed


def enrich(doc, releases, updates, today, provider, fetch=page_text):
    cache = doc.setdefault("items", {})
    rows = candidates(releases, updates, cache, today, fetch)
    if not rows:
        return False
    try:
        answer = provider(prompt_for(rows))
        got = {str(x.get("id")): x for x in (answer or {}).get("items", []) if isinstance(x, dict)}
    except Exception as exc:  # provider outage: mark today's attempt, keep old readings
        doc["status"] = {"day": today.isoformat(), "error": type(exc).__name__}
        got = {}
    for r in rows:
        ok = valid(r, got.get(r["id"]))
        if ok:
            cache[r["id"]] = {"modelName": r["modelName"], "category": r["category"], "source": r["url"], "basis": r["basis"],
                              "evidenceHash": r["hash"], **ok, "generatedOn": today.isoformat()}
        else:
            cache[r["id"]] = {"modelName": r["modelName"], "category": r["category"], "source": r["url"], "failedOn": today.isoformat()}
    keep = {r["id"] for r in releases}
    doc["items"] = {k: v for k, v in cache.items() if k in keep}
    return True


def main():
    releases = json.loads((DATA / "model-releases-30d.json").read_text(encoding="utf-8")).get("items", [])
    doc = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    doc.setdefault("schema", "model-strengths/v1")
    changed = apply_reviewed(doc, releases, json.loads(REVIEWED.read_text(encoding="utf-8")))
    if os.environ.get("RADAR_SUMMARY_ENABLED") == "true" and os.environ.get("RADAR_SUMMARY_API_KEY") and os.environ.get("RADAR_SUMMARY_MODEL"):
        from collect_semantic_summaries import request_json
        model, key = os.environ["RADAR_SUMMARY_MODEL"], os.environ["RADAR_SUMMARY_API_KEY"]
        path = DATA / "model-updates.json"
        updates = json.loads(path.read_text(encoding="utf-8")).get("items", []) if path.exists() else []
        today = datetime.now(timezone(timedelta(hours=8))).date()
        changed = enrich(doc, releases, updates, today, lambda p: request_json(p, model, key, timeout=45)) or changed
    else:
        print("model strengths: provider disabled")
    if changed:
        doc["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        OUTPUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"model strengths: {sum(1 for v in doc.get('items', {}).values() if v.get('tags'))} readings")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
