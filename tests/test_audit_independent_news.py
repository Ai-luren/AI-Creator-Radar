import unittest
from scripts.audit_independent_news import audit_independent


class IndependentNewsTests(unittest.TestCase):
    def test_no_stage_or_platform_substitution_and_unknown_is_not_zero(self):
        url = "https://example.com/canonical"
        cohort = {"cohort": "editorial", "items": [
            {"id": "release", "category": "video", "stage": "formal-release", "modelVersionId": "test",
             "publisherDay": "2026-12-14", "datePrecision": "day", "sourceUrl": url},
            {"id": "adoption", "category": "video", "stage": "platform-integration", "platform": "Other",
             "modelName": "Test", "publisherDay": "2026-12-14", "datePrecision": "day", "sourceUrl": url},
        ]}
        preview = {"id": "preview", "modelVersionId": "test", "stage": "preview", "stageDate": "2026-12-14",
                   "url": url, "verifiedAt": "2026-12-15"}
        event = {"id": "integrated", "claimType": "first-party-product-changelog", "updateType": "model-integration",
                 "sourceId": "platform", "featureName": "Test", "publisherCalendarDay": "2026-12-14", "sourceUrl": url}
        products = {"sources": [{"id": "platform", "vendor": "Actual"}], "events": [event]}
        monitor = {"sources": [{"id": "zero", "active": True, "resultStatus": "zero-match", "lastSuccessAt": "today"},
                               {"id": "blocked", "active": True, "error": "HTTP 429", "lastSuccessAt": "yesterday"},
                               {"id": "ok", "active": True, "resultStatus": "matched"}]}
        report = audit_independent(cohort, {"verifiedStages": [preview]}, products, {}, monitor)
        self.assertEqual(report["coverage"]["video"], {"matched": 0, "expected": 2})
        self.assertIsNone(report["samples"][0]["observedCalendarDayLag"])
        self.assertEqual([x["attemptState"] for x in report["sourceIssues"]], ["read", "failed"])
        self.assertEqual(report["sourceIssues"][1]["lastSuccessAt"], "yesterday")
        release = {**preview, "id": "release", "publishedAt": "2026-12-14"}
        products["sources"][0]["vendor"] = "Other"
        raw = {"items": [{"firstSeenAt": "2026-12-14T17:30:00Z", "officialArticleUrls": [url]}]}
        report = audit_independent(cohort, {"items": [release]}, products, raw, monitor)
        self.assertEqual(report["coverage"]["video"], {"matched": 2, "expected": 2})
        self.assertEqual(report["samples"][0]["observedCalendarDayLag"], 1)
        self.assertEqual(report["samples"][0]["liveRendering"], "not-measured")
