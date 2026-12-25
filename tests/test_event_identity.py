"""Naming one exact model from a title, and tying same-day leads together."""
import unittest
from copy import deepcopy

from scripts.event_identity import associate_leads, identify, model_index


class EventIdentityTests(unittest.TestCase):
    def setUp(self):
        self.families = [{"id": "demo", "versions": [{"id": "v3", "name": "Demo v3"}, {"id": "v3-live", "name": "Demo v3 Live"}]}]
        self.a = {"id": "a", "sourceId": "index", "title": "Demo v3", "reportedAt": "2026-11-22",
                  "dateKind": "external-dataset-event-date", "officialArticleUrls": ["https://official.example/release"]}
        self.b = {"id": "b", "sourceId": "feed", "title": "Demo v3 announced", "reportedAt": "2026-11-22",
                  "dateKind": "external-feed-date", "officialArticleUrls": []}

    def test_precise_identity_and_variant_boundary(self):
        index = model_index(self.families)
        for _ in range(2):  # the second round answers from what was already looked up
            self.assertEqual(identify(index, "Demo v3 Live"), ("demo", "v3-live"))
            self.assertIsNone(identify(index, "Demo v3 Live Medical"))
            self.assertIsNone(identify(index, "Demo v3.1"))
            self.assertIsNone(identify(index, "Demo v3", ["Demo v3 Live"]))
            self.assertEqual(identify(index, "Demo v3"), ("demo", "v3"))
            self.assertIsNone(identify(index, "Demo v3", family_id="other"))

    def test_same_model_day_association_does_not_copy_provenance(self):
        rows = associate_leads(deepcopy([self.a, self.b]), self.families)
        self.assertEqual(rows[1]["officialArticleUrls"], [])
        self.assertEqual(rows[1]["relatedArticleCandidates"], [
            {"url": "https://official.example/release", "supportingLeadIds": ["a"]}])
        other = dict(self.b, id="c", reportedAt="2026-11-23")
        upload = dict(self.b, id="d", dateKind="repository-created-at")
        rows = associate_leads(deepcopy([self.a, other, upload]), self.families)
        self.assertNotIn("relatedArticleCandidates", rows[1])
        self.assertNotIn("relatedArticleCandidates", rows[2])


if __name__ == "__main__":
    unittest.main()
