from datetime import date
import json
from pathlib import Path
import unittest

from scripts.build_model_release_digest import build
from scripts.collect_resolve_model_leads import source_families
from scripts.model_observation_normalization import match_model

ROOT = Path(__file__).resolve().parents[1]
URL = "https://seed.bytedance.com/zh/blog/introducing-seed3d-3-0-finer-detail-more-control"


class Seed3DReleaseTests(unittest.TestCase):
    def test_first_party_release_and_product_access_remain_distinct(self):
        result = build(date(2026, 12, 16))
        rows = [r for r in result["items"] if r["modelVersionId"] == "seed3d-3-0"]
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual((row["category"], row["publishedAt"], row["url"]), ("3d", "2026-12-14", URL))
        self.assertIn("即梦网页版", row["access"])
        self.assertIn("API 后续开放", row["access"])
        self.assertFalse([r for r in result["verifiedStages"] if r["modelVersionId"] == "seed3d-3-0"])
        self.assertFalse([r for r in result["pending"] if r.get("url")==URL])

    def test_numeric_model_identity_not_generic_3d_tool(self):
        sources = json.loads((ROOT / "config/model-sources.json").read_text())
        title = "细节更清晰，生成更可控｜Seed3D 3.0 正式发布"
        self.assertEqual(source_families(URL, title, sources), {"seed3d"})
        src = next(s for s in sources if s["id"] == "seed-official")
        self.assertIsNone(match_model("即梦 3D 导演台更新", src))
        self.assertIsNone(match_model("Seed3D Studio CLI 文档", src))
        self.assertEqual(match_model("Seedance 2.6", src), "seedance")
        self.assertFalse(source_families(URL.replace("seed.bytedance.com", "example.org"), title, sources))
