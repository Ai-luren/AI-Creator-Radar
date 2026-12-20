import json
import unittest
from pathlib import Path

from scripts.focus_topics import compile_topics, load_config, tag_event, tag_text, validate_config

ROOT = Path(__file__).resolve().parents[1]


class FocusTopicsTests(unittest.TestCase):
    def setUp(self):
        self.config = load_config()
        self.compiled = compile_topics(self.config)

    def test_config_references_live_sources(self):
        sources = json.loads((ROOT / "config/app-update-sources.json").read_text(encoding="utf-8"))["sources"]
        known = {s["id"] for s in sources}
        validate_config(self.config, known)
        retired = {s["id"] for s in sources if s.get("retiredFor")}
        self.assertFalse(retired & set(self.config["sourceSurfaces"]))
        self.assertEqual([t["id"] for t in self.config["topics"]],
                         ["subtitle", "ai-edit", "timeline-canvas", "packaging", "skill", "multiview", "style"])

    def test_tag_text_examples(self):
        self.assertEqual(tag_text("LibTV 推出 Coding to Video 创作模式「代码成片」", self.compiled), ["ai-edit"])
        self.assertEqual(tag_text("Auto captions with word-level timing", self.compiled), ["subtitle"])
        self.assertEqual(tag_text("Meet Higgsfield Anime Studio", self.compiled), ["style"])
        self.assertEqual(tag_text("How to Generate Multi-Shot Videos With Kling 4.5", self.compiled), ["timeline-canvas"])
        self.assertIn("multiview", tag_text("角色三视图一键生成", self.compiled))
        self.assertEqual(tag_text("Pricing update", self.compiled), [])

    def test_ascii_whole_words_only(self):
        self.assertEqual(tag_text("restyle the clip", self.compiled), [])
        self.assertEqual(tag_text("Skilled team", self.compiled), [])

    def test_surface_implies_topic(self):
        tags = tag_event({"sourceId": "higgsfield-skills-features", "featureName": "New marketing preset"}, self.config, self.compiled)
        self.assertEqual(tags, {"focusTopics": ["skill"], "sourceSurface": "skill-market"})
        tags = tag_event({"sourceId": "renoise-cutting-room-guide", "featureName": "字幕样式更新"}, self.config, self.compiled)
        self.assertEqual(tags["focusTopics"], ["subtitle", "ai-edit"])
        self.assertIsNone(tag_event({"sourceId": "unknown", "featureName": "x"}, self.config)["sourceSurface"])

    def test_validation_rejects_bad_config(self):
        with self.assertRaises(ValueError):
            validate_config({**self.config, "topics": self.config["topics"] + [self.config["topics"][0]]})
        with self.assertRaises(ValueError):
            validate_config({**self.config, "sourceSurfaces": {"x": "unknown"}})
        with self.assertRaises(ValueError):
            validate_config(self.config, {"only-this"})


if __name__ == "__main__":
    unittest.main()
