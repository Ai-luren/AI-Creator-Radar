import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from scripts.collect_app_updates import PRODUCT_DISCOVERY_FEEDS, collect
from scripts.model_source_parsers import markdown_dated_card_items

ROOT = Path(__file__).resolve().parents[1]


class SourceRetirementTests(unittest.TestCase):
    def setUp(self):
        self.app = json.loads((ROOT / "config/app-update-sources.json").read_text(encoding="utf-8"))
        self.models = json.loads((ROOT / "config/model-sources.json").read_text(encoding="utf-8"))

    def test_retired_alternatives_exist_and_are_live(self):
        specs = {s["id"]: s for s in self.app["sources"]}
        retired = [s for s in self.app["sources"] if s.get("retiredFor")]
        self.assertTrue({"jimeng", "higgsfield-home", "flova-agent-docs", "tapnow-bilibili"} <= {s["id"] for s in retired})
        for spec in retired:
            self.assertTrue(spec.get("retiredReason"), spec["id"])
            for alt in spec["retiredFor"]:
                self.assertIn(alt, specs, spec["id"])
                self.assertFalse(specs[alt].get("retiredFor"), alt)

    def test_retired_source_is_never_fetched_even_with_history(self):
        now = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
        dead = {"id": "dead", "name": "Dead", "vendor": "V", "url": "https://dead.example/", "type": "product-surface",
                "links": [], "minIntervalMinutes": 60, "retiredFor": ["alive"], "retiredReason": "403"}
        alive = {"id": "alive", "name": "Alive", "vendor": "V", "url": "https://alive.example/feed", "type": "product-discovery-feed",
                 "role": "discovery", "links": [], "minIntervalMinutes": 60}
        old = {"schema": "app-updates/v1", "events": [], "sources": [
            {**dead, "status": "observed", "entries": {"k": {"featureName": "kept"}}, "lastSuccessAt": "2026-12-04T00:00:00+00:00"}]}
        calls = []
        result = collect({"sources": [dead, alive]}, old, now, lambda s: calls.append(s["id"]) or {})
        self.assertEqual(calls, ["alive"])
        row = result["sources"][0]
        self.assertEqual(row["skipReason"], "alternative-sources")
        self.assertEqual(row["alternativeSourceIds"], ["alive"])
        self.assertIn("k", row["entries"])

    def test_discovery_feeds_match_allowlist(self):
        for spec in self.app["sources"]:
            if spec.get("type") == "product-discovery-feed" and not spec.get("retiredFor"):
                self.assertEqual(PRODUCT_DISCOVERY_FEEDS.get(spec["id"]), spec["url"], spec["id"])
        for fid in ("testingcatalog-news", "the-decoder-news", "qbitai-news"):
            self.assertIn(fid, PRODUCT_DISCOVERY_FEEDS)

    def test_blocked_model_sources_inactive(self):
        specs = {s["id"]: s for s in self.models}
        for sid in ("kuaishou-company-news", "openai-developer-announcements"):
            self.assertFalse(specs[sid]["active"])
            self.assertTrue(specs[sid].get("inactiveReason"))
        self.assertTrue(specs["minimax-release-notes"]["active"])

    def test_markdown_dated_cards(self):
        source = {"url": "https://platform.minimax.io/docs/release-notes/models.md", "articleHosts": ["www.minimax.io"],
                  "modelMatches": {"hailuo": ["re:\\bHailuo[- ]?\\d+(?:\\.\\d+)*\\b"], "minimax-llm": ["re:\\bMiniMax[- ]M\\d+(?:\\.\\d+)*\\b"]}}
        page = "\n".join([
            "# Models", "#### Dec. 3, 2026", "> [card] [MiniMax M4](https://www.minimax.io/blog/m4)", "> New flagship.",
            "#### Oct. 28, 2025", "> [card] [MiniMax-Hailuo-2.3](https://evil.example/x)",
            "## Other", "> [card] [MiniMax M9](https://www.minimax.io/blog/m9)",
        ])
        items = markdown_dated_card_items(page, source)
        self.assertEqual([(i["title"], i["publishedAt"][:10], i["modelId"]) for i in items],
                         [("MiniMax M4", "2026-12-03", "minimax-llm"), ("MiniMax-Hailuo-2.3", "2025-10-28", "hailuo")])
        self.assertEqual(items[0]["url"], "https://www.minimax.io/blog/m4")
        self.assertEqual(items[1]["url"], source["url"])


if __name__ == "__main__":
    unittest.main()
