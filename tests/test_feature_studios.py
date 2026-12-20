import json
import unittest
from pathlib import Path

from scripts.feature_studios import load, studios_for_model, studios_for_topics, validate

ROOT = Path(__file__).resolve().parents[1]


class FeatureStudiosTests(unittest.TestCase):
    def setUp(self):
        self.doc = load()
        self.models = {m["id"] for m in json.loads((ROOT / "site/data/models.json").read_text(encoding="utf-8"))}
        self.topics = {t["id"] for t in json.loads((ROOT / "config/focus-topics.json").read_text(encoding="utf-8"))["topics"]}

    def test_catalogue_is_valid(self):
        self.assertEqual(validate(self.doc, self.models, self.topics), [])
        ids = {s["id"] for s in self.doc["studios"]}
        self.assertTrue({"one-click-short-film", "anime-studio", "code-to-video", "short-drama-studio", "agent-editing-room"} <= ids)

    def test_new_model_maps_to_studios(self):
        ids = {s["id"] for s in studios_for_model(self.doc, "seedance")}
        self.assertIn("one-click-short-film", ids)
        self.assertEqual(studios_for_model(self.doc, "no-such-model"), [])
        self.assertIn("agent-editing-room", {s["id"] for s in studios_for_topics(self.doc, ["subtitle"])})

    def test_validation_catches_problems(self):
        bad = json.loads(json.dumps(self.doc))
        bad["studios"][0]["surfaces"] = ["web"]
        bad["studios"][1]["chain"][0]["modelFamilies"] = ["ghost-model"]
        bad["studios"][2]["competitorRefs"] = [{"brand": "X", "feature": "Y", "url": "http://x.example", "observedOn": "soon"}]
        bad["studios"].append(dict(bad["studios"][3]))
        problems = validate(bad, self.models, self.topics, {"director"})
        text = "\n".join(problems)
        for needle in ("surfaces", "ghost-model", "https url", "observedOn", "duplicate", "unknown Renoise skill"):
            self.assertIn(needle, text)


if __name__ == "__main__":
    unittest.main()
