"""Keep reviewed service launches separate from first-release records."""
from datetime import date
import json
import unittest
from pathlib import Path

from scripts.build_model_release_digest import build, collect_verified_stages, reviewed_pending_disposition, REVIEWED_PENDING_DISPOSITIONS

ROOT = Path(__file__).resolve().parents[1]


class AudioStageTests(unittest.TestCase):
    def test_known_stages_are_distinct_from_releases(self):
        result = build(date(2026, 11, 26))
        ids = {r["modelVersionId"] for r in result["verifiedStages"]}
        self.assertIn("qwen-audio-3-1-live", ids)
        self.assertIn("mureka-remix-v9-5", ids)
        self.assertIn("gpt-live-1-1", ids)
        self.assertTrue(any(r["modelVersionId"] == "scribe-v3-live-medical" for r in result["items"]))
        self.assertFalse(any(r["modelFamilyId"] == "suno" and r["title"] == "Introducing the v6 family of music models." for r in result["pending"]))
        self.assertFalse(ids.intersection(r["modelVersionId"] for r in result["items"]))
        self.assertTrue(all("publishedAt" not in r for r in result["verifiedStages"]))
        expected = {
            "qwen-audio-3-1-live": ("api-availability", "2026-11-23"),
            "mureka-remix-v9-5": ("api-availability", "2026-11-12"),
            "gpt-live-1-1": ("api-availability", "2026-11-20"),
            "mai-image-2-7": ("preview", "2026-11-17"),
            "mai-image-2-7-flash": ("preview", "2026-11-17"),
        }
        self.assertEqual(len(result["verifiedStages"]), len(expected))
        self.assertEqual(
            {r["modelVersionId"]: (r["stage"], r["stageDate"]) for r in result["verifiedStages"]},
            expected,
        )
        for row in result["verifiedStages"]:
            if row["stage"] == "preview":
                self.assertEqual(row["url"], "https://microsoft.ai/news/introducing-mai-image-2-7/")

    def test_reviewed_stages_and_non_model_updates_not_pending(self):
        result=build(date(2026,11,28))
        self.assertFalse(set(REVIEWED_PENDING_DISPOSITIONS).intersection(r["id"] for r in result["pending"]))
        for uid,(family,day,url,title,stage_id) in REVIEWED_PENDING_DISPOSITIONS.items():
            row={"id":uid,"modelId":family,"publishedAt":day,"url":url,"title":title,"official":True}
            self.assertIsNotNone(reviewed_pending_disposition(row,result["verifiedStages"]))
            self.assertIsNone(reviewed_pending_disposition({**row,"title":title+" changed"},result["verifiedStages"]))
            self.assertIsNone(reviewed_pending_disposition({**row,"publishedAt":"2026-11-29"},result["verifiedStages"]))
            if stage_id!="non-model":
                self.assertIsNone(reviewed_pending_disposition(row,[]))

    def test_window_and_unknown_stages(self):
        families = json.loads((ROOT / "site/data/models.json").read_text(encoding="utf-8"))
        self.assertEqual(collect_verified_stages(families, date(2026, 10, 27)), [])
        self.assertEqual(collect_verified_stages(families, date(2027, 1, 1)), [])
        self.assertEqual(collect_verified_stages([{"id": "mureka", "versions": [{"id": "mureka-remix-v9-5", "historicalMilestones": [{"chronicleAuditId": "unreviewed", "datePrecision": "day", "date": "2026-11-12", "stage": "api-availability", "verifiedAt": "2026-11-26", "sourceUrl": "https://example.com"}]}]}], date(2026, 11, 26)), [])

    def test_only_exact_reviewed_announcement_is_projected(self):
        milestone = {
            "chronicleAuditId": "decision-x-teaser", "date": "2026-12-16",
            "datePrecision": "day", "stage": "announcement", "verifiedAt": "2026-12-16",
            "sourceUrl": "https://example.com/decision-x", "sourceName": "官方公告",
            "summary": "官方公布型号，尚未披露开放时间。",
            "access": "开放范围未确认",
        }
        entry = {**milestone, "modelFamilyId": "candidate", "modelVersionId": "candidate-x", "showInRecent": True}
        families = [{"id": "candidate", "category": "llm", "vendor": "Candidate",
                     "versions": [{"id": "candidate-x", "name": "Candidate X", "historicalMilestones": [milestone]}]}]
        today = date(2026, 12, 16)
        rows = collect_verified_stages(families, today, [entry])
        self.assertEqual([(r["stage"], r["stageDate"], r["url"]) for r in rows], [
            ("announcement", "2026-12-16", milestone["sourceUrl"]),
        ])
        self.assertNotIn("publishedAt", rows[0])
        for override in ({}, {"showInRecent": False}, {"stage": "preview"},
                         {"date": "2026-12-15"}, {"sourceUrl": "https://example.com/another"}):
            reviewed = [{**entry, **override}] if override else []
            self.assertEqual(collect_verified_stages(families, today, reviewed), [])
        self.assertEqual(collect_verified_stages(families, date(2027, 1, 16), [entry]), [])

    def test_p0_sampled_models_project_from_canonical_sources(self):
        data = build(date(2026, 12, 16))
        expected = {
            "suno-v6-1": ("music", "2026-12-14"),
            "suno-v6-1-wild": ("music", "2026-12-14"),
            "fish-audio-realtime1-mini": ("audio", "2026-12-14"),
            "nemotron-3-5-decision-8b": ("llm", "2026-12-15"),
        }
        actual = {r["modelVersionId"]: (r["category"], r["publishedAt"][:10]) for r in data["items"]}
        self.assertEqual({k:actual.get(k) for k in expected}, expected)
        self.assertNotIn("gemini-decision-2", actual)
        decision = next(r for r in data["verifiedStages"] if r["modelVersionId"] == "gemini-decision-2")
        self.assertEqual((decision["stage"], decision["stageDate"]), ("preview", "2026-12-15"))
        self.assertIn("公测", decision["access"])

    def test_december_official_cases_exit_pending_with_correct_stage(self):
        data=build(date(2026,12,16))
        releases={x["modelVersionId"] for x in data["items"]}
        self.assertTrue({"pixverse-v7","midjourney-v9"} <= releases)
        self.assertNotIn("kling-4-5-preview", releases)
        kling=next(x for x in data["verifiedStages"] if x["modelVersionId"]=="kling-4-5-preview")
        self.assertEqual(kling["stage"],"preview")
        self.assertEqual(kling["access"],"订阅用户抢先预览")
        self.assertFalse({"00e3df16ab3b162965","c61001e43ffc21888b","cc8f6b1eca4a2689ab"}
                         & {x["id"] for x in data["pending"]})
        self.assertFalse({"seedance-2-6","seedance-2-6-flash"} & releases)
        rows=build(date(2026,12,18))["verifiedStages"]
        stages={(x["modelVersionId"],x["stage"],x["stageDate"]):x for x in rows
                if x["modelFamilyId"]=="seedance"}
        self.assertEqual(set(stages),{
            ("seedance-2-6","announcement","2026-12-16"),
            ("seedance-2-6-flash","announcement","2026-12-16"),
            ("seedance-2-6","api-availability","2026-12-18"),
        })
        self.assertIn("doubao-seedance-2-6-261215",
                      stages[("seedance-2-6","api-availability","2026-12-18")]["access"])

    def test_digest_matches_canonical_snapshot(self):
        actual = json.loads((ROOT / "site/data/model-releases-30d.json").read_text(encoding="utf-8"))
        expected = build(date.fromisoformat(actual["windowEnd"]))
        actual.pop("updatedAt", None)
        expected.pop("updatedAt", None)
        self.assertEqual(actual, expected)


if __name__ == "__main__":
    unittest.main()
