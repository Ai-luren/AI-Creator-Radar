import copy
import json
from datetime import date
from pathlib import Path
import unittest

from scripts.collect_verify_model_releases import add_seeds
from scripts.model_release_evidence import titled_names

ROOT = Path(__file__).resolve().parents[1]
SEEDS = json.loads((ROOT / "config/model-family-seeds.json").read_text(encoding="utf-8"))
SOURCE = next(s for s in json.loads((ROOT / "config/model-sources.json").read_text(encoding="utf-8")) if s["id"] == "topaz-youtube")


class TopazReleaseTests(unittest.TestCase):
    def test_reviewed_releases_enter_the_library_once(self):
        models = []
        self.assertTrue(add_seeds(models, copy.deepcopy(SEEDS)))
        names = [v["name"] for f in models for v in f["versions"] if f["vendor"] == "Topaz Labs"]
        self.assertEqual(names, ["Starlight 2.7", "Hyperion 3 HDR", "Hyperion 3 Bit-Depth"])
        self.assertFalse(add_seeds(models, copy.deepcopy(SEEDS)))
        self.assertEqual(names, [v["name"] for f in models for v in f["versions"] if f["vendor"] == "Topaz Labs"])

    def test_reviewed_release_joins_a_known_family_without_touching_its_versions(self):
        old = {"name": "Starlight 9", "releaseEvidence": {"publishedAt": "2027-01-01"}}
        family = {"id": "topaz-starlight", "versions": [copy.deepcopy(old)]}
        self.assertTrue(add_seeds([family], copy.deepcopy(SEEDS)))
        self.assertEqual(family["versions"][0], old)
        self.assertEqual(family["version"], "Starlight 9 / Starlight 2.7")

    def test_reviewed_releases_carry_an_official_page_and_day(self):
        for version in (v for f in SEEDS for v in f["versions"] if v.get("releaseEvidence")):
            proof = version["releaseEvidence"]
            self.assertTrue(proof["sourceUrl"].startswith("https://"))
            self.assertEqual(version["releaseDate"], proof["publishedAt"])
            self.assertLessEqual(date.fromisoformat(proof["publishedAt"]), date.fromisoformat(proof["verifiedAt"]))

    def test_only_launch_videos_name_a_model(self):
        def named(title):
            return [n for f in SOURCE["modelMatches"] for n in titled_names(title, SOURCE, f)]
        self.assertEqual(named("Introducing Astra 2: Next-Gen Creative Upscaler"), ["Astra 2"])
        self.assertEqual(named("Introducing Starlight Precise 2.5"), ["Starlight Precise 2.5"])
        self.assertEqual(named("Topaz Starlight Precise 2.5 Tutorial & Workflow"), [])
        self.assertEqual(named("Wonder 4: Fix Any Photo in One Click"), [])


if __name__ == "__main__":
    unittest.main()
