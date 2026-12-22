"""Pure official release evidence qualification and stored-proof validation."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import date, datetime, timedelta
from urllib.parse import urlsplit

try:
    from scripts.model_observation_normalization import normalize_url
except ModuleNotFoundError:
    from model_observation_normalization import normalize_url

METHOD = "automatic-dual-official"
DATE_KINDS = {"jsonld-datePublished", "feed-published", "article-published-metadata",
              "official-changelog-entry", "official-version-document"}
# New identities are intentionally limited to uncomplicated numeric versions
# of canonical families. Named variants and unfamiliar model families stay pending.
NEW_NAMES = {
    "seedance": r"Seedance \d+(?:\.\d+){0,2}",
    "seedream": r"Seedream \d+(?:\.\d+){0,2}",
    "glm": r"GLM-\d+(?:\.\d+){0,2}",
    "llama": r"Llama \d+(?:\.\d+){0,2}",
    "kling": r"Kling \d+(?:\.\d+){0,2}",
    "kling-image": r"Kling Image \d+(?:\.\d+){0,2}",
    "veo": r"Veo \d+(?:\.\d+){0,2}",
    "vidu": r"Vidu \d+(?:\.\d+){0,2}",
    "hunyuan-image": r"(?:Hy|Hunyuan) ?Image ?\d+(?:\.\d+){0,2}",
    "qwen-image": r"Qwen-Image \d+(?:\.\d+){0,2}",
    "midjourney": r"Midjourney V?\d+(?:\.\d+){0,2}",
    "suno": r"Suno V?\d+(?:\.\d+){0,2}",
    "eleven-lipsync": r"Eleven Lipsync(?: v?\d+(?:\.\d+)*)?",
    "gemini-live": r"Gemini (?:\d+(?:\.\d+)* )?Live(?: Duplex| Translate)?(?: \d+(?:\.\d+)*)?",
}
STAGE_WARNING = re.compile(
    r"\b(?:preview|alpha|beta|early access|waitlist|coming soon|api|rollout|"
    r"update|upgrade|weights|research|limited access|select users|not yet|will be)\b"
    r"|预览|内测|公测|预约|即将|接口|权重|灰度|更新|升级|部分用户", re.I)
# Words that mean "not released yet" even when a vendor headline has a reviewed launch form.
UNRELEASED = re.compile(
    r"\b(?:preview|alpha|beta|early access|waitlist|coming soon|limited access|select users|not yet|will be)\b"
    r"|预览|内测|公测|预约|即将|灰度|部分用户", re.I)
TITLE_FORMS = (
    r"(.+?)\s+(?:officially released|officially launched|has been released|is released|release[d]?)",
    r"(?:official release of|official launch of|releasing)\s+(.+?)",
    r"(.+?)\s*(?:正式发布|正式推出|正式版发布|正式版上线)",
    r"(?:正式发布|正式推出)\s*(.+?)",
)
SINGLE_METHOD = "automatic-single-official"
# Vendor launch headlines ("Introducing GPT-Live-1.2 with full-duplex video"). Used only by the
# automatic release gate; event-claim classification keeps "Introducing" as an announcement.
LAUNCH_FORM = r"(?:introducing|announcing|meet|say hello to)\s+(.+?)(?:\s+(?:with|and)\s+.+|\s*[:：,，—–].*)?"


def plain_hyphens(text):
    """OpenAI headlines use U+2011; one model must not become two names."""
    return re.sub("[\u2010\u2011]", "-", str(text or ""))


def release_name(title):
    title = plain_hyphens(title).strip().rstrip("!.！。").strip()
    for pattern in TITLE_FORMS:
        match = re.fullmatch(pattern, title, re.I)
        if match:
            name = match.group(1).strip()
            if len(name) <= 80 and re.search(r"\d", name) and not STAGE_WARNING.search(name):
                return name
    return None


def launch_name(title):
    """release_name, plus a vendor launch headline naming a numbered model."""
    name = release_name(title)
    if name:
        return name
    title = plain_hyphens(title).strip().rstrip("!.！。").strip()
    match = re.fullmatch(LAUNCH_FORM, title, re.I)
    if match:
        name = match.group(1).strip()
        if len(name) <= 80 and re.search(r"\d", name) and not STAGE_WARNING.search(name):
            return name
    return None


def body_launch_names(item):
    """Models the official article body names in an explicit first-release sentence."""
    statement = item.get("launchStatement")
    # Items stored before 2026-12-22 carry a single launchModelName.
    names = item.get("launchModelNames") or [item.get("launchModelName")]
    return [name for name in names if name and statement and key(name) in key(statement)
            and len(str(name)) <= 40 and not STAGE_WARNING.search(name)]


def launch_names(title):
    """launch_name, or both models of a paired launch ("Introducing Claude Opus 5.6 and Claude Sonnet 5.6")."""
    name = launch_name(title)
    if not name:
        return []
    text = plain_hyphens(title).strip().rstrip("!.！。").strip()
    match = re.fullmatch(r"(?:introducing|announcing|meet|say hello to)\s+(.+)", text, re.I)
    parts = [p.strip() for p in re.split(r"\s+and\s+|\s*&\s*", match.group(1), flags=re.I)] if match else []
    if len(parts) == 2 and key(parts[0]) == key(name):
        brand = parts[0].split()[0]
        second = parts[1] if parts[1].split()[0].casefold() == brand.casefold() else brand + " " + parts[1]
        if (re.search(r"\d", second) and len(second.split()) <= 4 and len(second) <= 80
                and not STAGE_WARNING.search(second) and not re.search(r"[:：,，—–]", second)):
            return [name, second]
    return [name]


def titled_names(title, source, family_id):
    """Models named by a headline form reviewed for this publisher (config launchTitles).

    Vendors such as PixVerse ("PixVerse 发布 V7：…") or Suno ("v6.1 and v6.1-wild, …") never
    write the full model name; the template restores it."""
    title = plain_hyphens(title).strip()
    for pattern, *templates in ((source or {}).get("launchTitles") or {}).get(family_id, []):
        match = re.search(pattern, title, re.I)
        if match:
            names = [re.sub(r"\{(\d)\}", lambda m: match.group(int(m.group(1))) or "", t) for t in templates
                     if all(match.group(int(g)) for g in re.findall(r"\{(\d)\}", t))]
            return [n for n in names if not STAGE_WARNING.search(n)]
    return []


def names_for(item, source):
    """Every model this official item announces, from its body, a reviewed headline form or a generic one."""
    return (body_launch_names(item) or titled_names(item.get("title"), source, item.get("modelId"))
            or launch_names(item.get("title")))


def stage_blocked(item, source):
    """The summary says the model is not simply released."""
    summary = str(item.get("summary") or "")
    if titled_names(item.get("title"), source, item.get("modelId")):
        return bool(UNRELEASED.search(summary))
    words = {m.group(0).casefold() for m in STAGE_WARNING.finditer(summary)}
    # A launch headline whose summary only names where it is available ("ChatGPT and the API")
    # is a first release; any other stage word still needs review.
    return bool(words) and not (words == {"api"} and re.match(
        r"(?:introducing|announcing|meet|say hello to)\b", str(item.get("title") or ""), re.I))


def key(name):
    return re.sub(r"[\s_\-\u2010\u2011]+", "", str(name or "").casefold())


def host_for(url):
    try:
        value = urlsplit(url)
        return value.hostname if value.scheme == "https" and not value.username and not value.password and value.port in (None, 443) else None
    except (ValueError, TypeError):
        return None


def independent_article_pair(a, b):
    """Different hostnames alone do not make mirrored articles independent."""
    first, second = urlsplit(a["sourceUrl"]), urlsplit(b["sourceUrl"])
    if first.hostname.removeprefix("www.") == second.hostname.removeprefix("www."):
        return False
    def path_identity(p):
        return re.sub(r"^/(?:en|zh|cn|ja|en-us|zh-cn)(?=/)", "", p.path.casefold()).rstrip("/")
    return (a["sourceId"] != b["sourceId"] and a["sourceUpdateId"] != b["sourceUpdateId"]
            and a["sourceUrl"] != b["sourceUrl"]
            and path_identity(first) != path_identity(second))


def evidence_rejection(item, source, status, today):
    if not source or not source.get("active") or source.get("official") is not True:
        return "source-not-approved"
    if item.get("official") is not True or item.get("updateType") not in {"release", "model-release"}:
        return "not-formal-release-classification"
    if item.get("modelId") not in source.get("modelMatches", {}):
        return "family-not-allowed-by-source"
    if item.get("publicationDateKind") not in DATE_KINDS:
        return "needs-structured-publication-date"
    if not status or status.get("error"):
        return "source-observation-unavailable"
    if not item.get("publicationObservedAt") or item["publicationObservedAt"] != status.get("checkedAt"):
        return "source-observation-not-current"
    if "publicationObservations" in status and not any(
            o.get("modelId") == item.get("modelId") and o.get("title") == item.get("title")
            and o.get("publishedAt") == item.get("publishedAt") and normalize_url(o.get("url") or "") == normalize_url(item.get("url") or "")
            for o in status["publicationObservations"]):
        return "publisher-observation-does-not-match"
    if stage_blocked(item, source):
        return "needs-release-stage-review"
    if not names_for(item, source) or not item.get("id"):
        return "needs-explicit-release-title"
    try:
        day = date.fromisoformat(str(item.get("publishedAt"))[:10])
    except ValueError:
        return "missing-publication-date"
    if not today - timedelta(days=29) <= day <= today:
        return "publication-outside-window"
    url = normalize_url(item.get("url") or "")
    host = host_for(url)
    # No URL guesses, arbitrary external links, listing pages or same-page translations.
    endpoints = [source["url"], *source.get("fallbackUrls", [])]
    allowed_hosts = {host_for(u) for u in endpoints} | set(source.get("announcementHosts", []))
    if not host or host not in allowed_hosts or url in {normalize_url(u) for u in endpoints}:
        return "not-original-official-article"
    if not urlsplit(url).path.strip("/"):
        return "not-original-official-article"
    return None


def evidence_item(item, source, status, today, name=None):
    if evidence_rejection(item, source, status, today):
        return None
    stated = body_launch_names(item)
    name = name or names_for(item, source)[0]
    day = date.fromisoformat(str(item["publishedAt"])[:10])
    url = normalize_url(item["url"])
    return {"sourceId": source["id"], "sourceUrl": url, "sourceName": source["name"],
            "sourceUpdateId": item["id"], "title": item["title"], "modelName": name,
            "publishedAt": day.isoformat(), "publicationDateKind": item["publicationDateKind"],
            "observedAt": item["publicationObservedAt"],
            **({"launchStatement": item["launchStatement"]} if name in stated else {})}


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()


def proof_key(proof):
    return fingerprint({k: v for k, v in proof.items() if k != "observedAt"})


def ledger_record(fid, proof, source):
    data = {"modelFamilyId": fid, "proof": proof, "sourceConfigHash": fingerprint(source)}
    return {"id": fingerprint(data), **data, "quarantineReason": None}


def same_publisher(family, source, vendor_group):
    """Same configured vendor group, or literally the same vendor name."""
    a, b = (str(x.get("vendor") or "").casefold() for x in (family, source))
    return bool(a and b) and vendor_group.get(a, a) == vendor_group.get(b, b)


def prior_eligible(entry, source, family, vendor_group, today):
    proof = entry["proof"]
    if (entry.get("quarantineReason") or not source or source.get("active") is not True
            or source.get("official") is not True or not family
            or entry["sourceConfigHash"] != fingerprint(source)
            or entry["modelFamilyId"] not in source.get("modelMatches", {})):
        return False
    if not same_publisher(family, source, vendor_group):
        return False
    try:
        published = date.fromisoformat(proof["publishedAt"])
        observed = datetime.fromisoformat(proof["observedAt"].replace("Z", "+00:00"))
    except (ValueError, TypeError, KeyError, AttributeError):
        return False
    endpoints = [source["url"], *source.get("fallbackUrls", [])]
    allowed = {host_for(u) for u in endpoints} | set(source.get("announcementHosts", []))
    return (today - timedelta(days=29) <= published <= today
            and observed.tzinfo is not None and published <= observed.date() <= today
            and proof.get("publicationDateKind") in DATE_KINDS
            and bool(proof.get("sourceUpdateId"))
            and key(proof.get("modelName")) in {key(n) for n in launch_names(proof["title"])
                                               + titled_names(proof["title"], source, entry["modelFamilyId"])
                                               + body_launch_names({"launchModelName": proof.get("modelName"),
                                                                    "launchStatement": proof.get("launchStatement")})}
            and host_for(proof.get("sourceUrl")) in allowed and bool(host_for(proof.get("sourceUrl")))
            and proof["sourceUrl"] not in {normalize_url(u) for u in endpoints})


def automatic_evidence_valid(family, version):
    """Validate stored automatic proof, without requiring the source to remain online."""
    evidence = version.get("releaseEvidence") or {}
    if evidence.get("verificationMethod") != METHOD:
        return evidence.get("evidenceType") != METHOD
    proofs = evidence.get("corroboratingSources")
    if not isinstance(proofs, list) or len(proofs) != 2 or not all(isinstance(p, dict) for p in proofs):
        return False
    a, b = proofs
    try:
        day = date.fromisoformat(evidence["publishedAt"])
        verified = date.fromisoformat(evidence["verifiedAt"])
        if not day <= verified:
            return False
    except (KeyError, TypeError, ValueError):
        return False
    if (evidence.get("evidenceType") != METHOD or version.get("releaseDate") != day.isoformat()
            or version.get("recordKind") or version.get("historicalMilestones")
            or evidence.get("modelName") != version.get("name")
            or evidence.get("category") != family.get("category")
            or evidence.get("sourceUrl") != a.get("sourceUrl")
            or evidence.get("sourceUpdateIds") != [a.get("sourceUpdateId"), b.get("sourceUpdateId")]
            or not evidence.get("eventId")):
        return False
    if (not a.get("sourceId") or not b.get("sourceId") or a["sourceId"] == b["sourceId"]
            or not a.get("sourceUpdateId") or not b.get("sourceUpdateId") or a["sourceUpdateId"] == b["sourceUpdateId"]
            or not host_for(a.get("sourceUrl")) or not host_for(b.get("sourceUrl"))
            or not independent_article_pair(a, b)):
        return False
    return all(p.get("publicationDateKind") in DATE_KINDS and p.get("observedAt")
               and p.get("publishedAt") == day.isoformat()
               and key(release_name(p.get("title"))) == key(version["name"])
               and key(p.get("modelName")) == key(version["name"]) for p in proofs)


