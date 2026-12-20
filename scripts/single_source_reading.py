"""Day-one reading of single-source official model releases.

Automatic release confirmation needs two independent official publications
(`collect_verify_model_releases.reconcile`). A vendor's own dated release title
is still strong evidence, so the reader may show it on day one labelled
「官方单源·待复核」. This module only selects such rows from the existing
`pending` list of `model-releases-30d.json`; it never changes canonical facts,
never marks a row verified and never enters formal release counts.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

READING_LABEL = "官方单源·待复核"
RELEASE_TITLE = re.compile(
    r"^(?:(?:introducing|announcing|meet|launching|releasing|say hello to)\b|(?:正式)?(?:发布|推出|上线|开源)\s*[A-Za-z0-9])"
    r"|^v?\d+(?:\.\d+)+\b"
    r"|\b(?:is (?:now )?(?:live|here|available)|now available)\s*\W*$",
    re.I)
PROSE_WORD = re.compile(r"\b(?:is|in|with|for|the|and|of|to|on)\b", re.I)


def eligible(row: dict) -> bool:
    """Explicit official release wording plus a publisher date (not a discovery date)."""
    if row.get("verificationStatus") != "pending" or not row.get("publishedAt"):
        return False
    if not str(row.get("url", "")).startswith("https://"):
        return False
    title = " ".join(str(row.get("title") or "").replace("\u200b", "").split())
    if row.get("updateType") == "model-card":
        # Catalogue rows must be a bare model name, not prose about a model.
        return (bool(re.fullmatch(r"[A-Za-z][\w.+-]*(?: [\w.+-]+){0,3}", title))
                and bool(re.search(r"\d", title)) and not PROSE_WORD.search(title))
    if row.get("updateType") not in {"release", "model-release"}:
        return False
    return bool(RELEASE_TITLE.search(title))


def short_name(title: str) -> str:
    """'Introducing GPT-Live-1.2 with full-duplex video' -> 'GPT-Live-1.2'."""
    name = re.sub(r"^(?:introducing|announcing|meet|launching|releasing|say hello to|正式)?\s*(?:发布|推出|上线|开源)?\s*", "", " ".join(str(title).replace("\u200b", "").split()), flags=re.I)
    name = re.split(r"\s+(?:with|on|for|in|now|is|and)\s+|[:：,，]", name, maxsplit=1, flags=re.I)[0].strip()
    return name[:40] or str(title)[:40]


def confirmed_items(pending: list, today: date, days: int = 30) -> list:
    """Digest items for single-source official releases (evidenceType official-single-source)."""
    items = []
    for row in day_one_rows(pending, today, days):
        name = row.get("modelVersion") or short_name(row["title"])
        slug = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")
        items.append({
            "id": "single-" + str(row["id"]),
            "publishedAt": str(row["publishedAt"])[:10],
            "category": row.get("category"),
            "vendor": row.get("vendor"),
            "modelName": name,
            "summary": row.get("summary") or row.get("title"),
            "access": "官方单源：厂商官方发布原文已确认，第二个独立官方来源尚未出现。",
            "url": row["url"],
            "sourceName": row.get("sourceName"),
            "modelFamilyId": row.get("modelFamilyId"),
            "modelVersionId": slug,
            "evidenceType": "official-single-source",
            "verificationMethod": "automatic-single-official",
            "verifiedAt": str(row.get("discoveredAt") or row["publishedAt"])[:10],
            "sourceUpdateId": row["id"],
        })
    return items


def day_one_rows(pending: list, today: date, days: int = 7) -> list:
    """Eligible pending rows from the last `days` days, newest first, one per model+day."""
    start = today - timedelta(days=days - 1)
    seen, out = set(), []
    for row in sorted(pending, key=lambda r: (str(r.get("publishedAt")), r.get("id", "")), reverse=True):
        try:
            day = date.fromisoformat(str(row["publishedAt"])[:10])
        except (KeyError, ValueError):
            continue
        key = (row.get("modelFamilyId"), day)
        if not start <= day <= today or not eligible(row) or key in seen:
            continue
        seen.add(key)
        out.append({**row, "readingLabel": READING_LABEL})
    return out
