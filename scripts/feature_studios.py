"""Load and validate the sellable-feature (studio) catalogue.

`config/feature-studios.json` lists Renoise feature ideas that chain image,
video, audio and language models (one-click short film, anime studio,
code-to-video...). Pure helpers, standard library only.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config" / "feature-studios.json"
SURFACES = {"canvas", "cutting-room", "mcp"}


def load(path: Path = CONFIG) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def validate(doc: dict, model_ids: set[str], topic_ids: set[str], skill_ids: set[str] | None = None) -> list[str]:
    """Return a list of problems; empty means valid."""
    problems = []
    if doc.get("schema") != "feature-studios/v1":
        problems.append("schema")
    seen = set()
    for studio in doc.get("studios", []):
        sid = studio.get("id", "")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", sid) or sid in seen:
            problems.append("bad or duplicate id: " + sid)
        seen.add(sid)
        if not studio.get("name") or not studio.get("pitch"):
            problems.append(sid + ": name/pitch required")
        if not studio.get("surfaces") or set(studio["surfaces"]) - SURFACES:
            problems.append(sid + ": surfaces must be canvas/cutting-room/mcp")
        for topic in studio.get("focusTopics", []):
            if topic not in topic_ids:
                problems.append(sid + ": unknown focus topic " + topic)
        if not studio.get("chain"):
            problems.append(sid + ": chain required")
        for step in studio.get("chain", []):
            for family in step.get("modelFamilies", []):
                if family not in model_ids:
                    problems.append(sid + ": unknown model family " + family)
            if skill_ids is not None:
                for skill in step.get("renoiseSkills", []):
                    if skill not in skill_ids:
                        problems.append(sid + ": unknown Renoise skill " + skill)
        for hint in studio.get("modelHints", []):
            if hint.get("modelFamilyId") not in model_ids or not hint.get("note") or not hint.get("hook"):
                problems.append(sid + ": model hint needs known modelFamilyId, hook and note")
            for ev in hint.get("evidence", []):
                if not str(ev.get("url", "")).startswith("https://") or not ev.get("title"):
                    problems.append(sid + ": model hint evidence needs title and https url")
            try:
                re.compile(hint.get("versionPattern", ""))
            except re.error:
                problems.append(sid + ": bad versionPattern")
        presets = studio.get("presets") or {}
        if skill_ids is not None:
            for style in presets.get("styles", []):
                if style.get("skill") not in skill_ids:
                    problems.append(sid + ": unknown Renoise style skill " + str(style.get("skill")))
        for ref in studio.get("competitorRefs", []):
            parts = urlsplit(ref.get("url", ""))
            if parts.scheme != "https" or not parts.hostname or not ref.get("brand") or not ref.get("feature"):
                problems.append(sid + ": competitor ref needs brand, feature and https url")
            if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", ref.get("observedOn", "")):
                problems.append(sid + ": competitor ref needs observedOn date")
    return problems


def studios_for_model(doc: dict, family_id: str) -> list[dict]:
    """Studios whose chain could use a newly released model family."""
    return [s for s in doc.get("studios", []) if any(family_id in step.get("modelFamilies", []) for step in s.get("chain", []))]


def studios_for_topics(doc: dict, topics: list[str]) -> list[dict]:
    wanted = set(topics)
    return [s for s in doc.get("studios", []) if wanted & set(s.get("focusTopics", []))]
