"""Successful selected-representation freshness is distinct from download and report dates."""
import unittest
from datetime import datetime, timezone, timedelta

from scripts.product_source_coverage import selected_validation_stamp, readable_competitor_lanes


class SelectedEvidenceFreshnessTests(unittest.TestCase):
    def test_legacy_aihot_304_revalidates_but_does_not_change_publication(self):
        now=datetime(2026,11,30,6,tzinfo=timezone.utc)
        old=(now-timedelta(hours=13)).isoformat()
        recent=(now-timedelta(hours=1)).isoformat()
        payload={"source":"AIHOT","window":"7d","requestUrl":"https://aihot.news/api/v1/items?mode=selected&window=7d&limit=30",
                 "etag":"valid","fetchedAt":old,"checkedAt":recent,
                 "items":[{"title":"Higgsfield 新增画布功能","selected":True,"publishedAt":old,
                           "links":{"original":"https://example.org/feature"}}]}
        self.assertEqual(selected_validation_stamp(payload).isoformat(),recent)
        self.assertEqual(readable_competitor_lanes({"AIHOT":payload},"Higgsfield",now),{"selectedProductFeatures"})
        self.assertEqual(payload["items"][0]["publishedAt"],old)
        self.assertEqual(readable_competitor_lanes({"AIHOT":{**payload,"requestUrl":"https://example.org/old"}},"Higgsfield",now),set())

    def test_partial_aipick_success_only_certifies_its_endpoint(self):
        now=datetime(2026,11,30,6,tzinfo=timezone.utc)
        old=(now-timedelta(hours=13)).isoformat()
        payload={"source":"AIPick","fetchedAt":old,"checkedAt":now.isoformat(),
                 "items":[],"hotTopics":[],"errors":["hotTopics: offline"]}
        self.assertEqual(selected_validation_stamp(payload).isoformat(),old)
        payload["itemsValidatedAt"]=now.isoformat()
        payload["hotTopicsValidatedAt"]=old
        self.assertEqual(selected_validation_stamp(payload),now)
        self.assertEqual(selected_validation_stamp(payload,"hotTopics").isoformat(),old)
