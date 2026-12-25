"""Tag product/model events with the user's current focus topics.

Pure, standard-library helpers. Tags express relevance to ongoing Renoise work
(subtitles, AI editing, timeline/canvas, packaging, skills, multi-view, style);
they never assert that a capability exists or was verified.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config" / "focus-topics.json"
SURFACES = {"skill-market", "editor", "tool-page"}
SURFACE_TOPICS = {"skill-market": "skill", "editor": "ai-edit"}
TEXT_FIELDS = ("featureName", "title", "modelName", "summary", "summaryZh", "note", "productArea", "publisherLabel")


def load_config(path: Path = CONFIG) -> dict:
    config = json.loads(Path(path).read_text(encoding="utf-8"))
    validate_config(config)
    return config


def validate_config(config: dict, known_sources: set[str] | None = None) -> None:
    if config.get("schema") != "focus-topics/v1":
        raise ValueError("Unexpected focus topics schema")
    ids = [t.get("id") for t in config.get("topics", [])]
    if len(ids) != len(set(ids)) or not ids:
        raise ValueError("Focus topic ids must be unique and non-empty")
    for topic in config["topics"]:
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", topic["id"] or "") or not topic.get("label") or not topic.get("keywords"):
            raise ValueError("Invalid focus topic: " + str(topic.get("id")))
    for source_id, surface in config.get("sourceSurfaces", {}).items():
        if surface not in SURFACES:
            raise ValueError("Unknown surface for " + source_id)
        if known_sources is not None and source_id not in known_sources:
            raise ValueError("Surface references unknown source " + source_id)


def _pattern(keyword: str) -> re.Pattern:
    # ASCII keywords match whole words; CJK keywords match as substrings.
    if re.fullmatch(r"[A-Za-z0-9 .+-]+", keyword):
        return re.compile(r"(?<![A-Za-z0-9])" + re.escape(keyword) + r"(?![A-Za-z0-9])", re.I)
    return re.compile(re.escape(keyword), re.I)


def compile_topics(config: dict) -> list[tuple[str, list[re.Pattern]]]:
    return [(t["id"], [_pattern(k) for k in t["keywords"]]) for t in config["topics"]]


def tag_text(text: str, compiled) -> list[str]:
    text = text or ""
    return [topic for topic, patterns in compiled if any(p.search(text) for p in patterns)]


def event_text(event: dict) -> str:
    return " ".join(str(event.get(field) or "") for field in TEXT_FIELDS)


def surface_for(source_id: str, config: dict) -> str | None:
    return config.get("sourceSurfaces", {}).get(source_id)


def tag_event(event: dict, config: dict, compiled=None) -> dict:
    """Return {"focusTopics": [...], "sourceSurface": ...}; does not mutate the event."""
    compiled = compiled or compile_topics(config)
    topics = tag_text(event_text(event), compiled)
    surface = surface_for(event.get("sourceId", ""), config)
    implied = SURFACE_TOPICS.get(surface)
    if implied and implied not in topics:
        topics.append(implied)
    order = [t["id"] for t in config["topics"]]
    return {"focusTopics": sorted(set(topics), key=order.index), "sourceSurface": surface}
