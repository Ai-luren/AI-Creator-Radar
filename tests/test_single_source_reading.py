import json
import unittest
from datetime import date
from pathlib import Path

from scripts.single_source_reading import READING_LABEL, day_one_rows, eligible

ROOT = Path(__file__).resolve().parents[1]


def row(**kw):
    base = {"id": "e1", "modelFamilyId": "demo", "verificationStatus": "pending", "updateType": "release",
            "title": "Introducing Demo 3", "url": "https://vendor.example/blog/demo-3", "publishedAt": "2026-12-19"}
    base.update(kw)
    return base


class SingleSourceReadingTests(unittest.TestCase):
    def test_eligible_cases(self):
        for kw in ({}, {"title": "v6.1 and v6.1-wild, based on your feedback"}, {"title": "正式发布 Demo 3 视频模型"},
                   {"updateType": "model-card", "title": "qwen4-35b-a3b"}, {"updateType": "model-card", "title": "MiniMax M4"}):
            self.assertTrue(eligible(row(**kw)), kw)

    def test_conservative_cases(self):
        for kw in ({"publishedAt": None}, {"verificationStatus": "verified"}, {"url": "http://vendor.example/x"},
                   {"title": "Demo 3 上线后，超 60 家企业接入"}, {"title": "Forge V2.0: systems behind Demo 3"},
                   {"updateType": "announcement"},
                   {"updateType": "model-card", "title": "Demo 3 Is Live in AutoClaw"},
                   {"updateType": "model-card", "title": "Gemini 4 Audio (Live, Live Translate)"}):
            self.assertFalse(eligible(row(**kw)), kw)

    def test_day_one_rows_window_dedupe_and_label(self):
        rows = [row(), row(id="e2", title="Introducing Demo 3 (translated)"), row(id="old", publishedAt="2026-12-01"),
                row(id="other", modelFamilyId="x", publishedAt="2026-12-18")]
        out = day_one_rows(rows, date(2026, 12, 20))
        self.assertEqual([r["id"] for r in out], ["e2", "other"])
        self.assertTrue(all(r["readingLabel"] == READING_LABEL and r["verificationStatus"] == "pending" for r in out))

    def test_current_snapshot_examples(self):
        data = json.loads((ROOT / "site/data/model-releases-30d.json").read_text(encoding="utf-8"))
        out = day_one_rows(data.get("pending", []), date.fromisoformat(data["windowEnd"][:10]), days=30)
        self.assertTrue(all(r["publishedAt"] for r in out))


if __name__ == "__main__":
    unittest.main()
