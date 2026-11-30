"""Fixed input checks for stable product events and exact evidence identity."""
import hashlib
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from scripts import collect_app_updates as collector
from scripts import product_observation_state as state
from scripts.ci_changed_scopes import scopes

ROOT = Path(__file__).resolve().parents[1]


class ProductObservationStateTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 27, tzinfo=timezone.utc)
        self.stamp = self.now.isoformat(timespec="seconds")
        self.spec = {
            "id": "fixture-changelog", "name": "Fixture", "vendor": "Fixture",
            "url": "https://example.org/changelog", "links": [],
            "type": "dated-changelog", "minIntervalMinutes": 60,
        }
        self.body = "A complete feature statement for evidence binding."
        self.row = {
            "claimType": "first-party-product-changelog",
            "featureName": "Fixture editor", "publisherCalendarDay": "2026-11-27",
            "category": "app", "updateType": "product-feature",
        }
        self.key = "fixture-key"
        self.eid = hashlib.sha256(
            (self.spec["id"] + "|" + self.key + "|" + self.stamp).encode()
        ).hexdigest()
        self.digest = hashlib.sha256(self.body.encode()).hexdigest()

    def test_baseline_exact_event_entry_and_evidence(self):
        events = {}
        fresh = {self.key: {**self.row, "_summaryBody": self.body}}
        entries, version, candidates = state.merge_source_observations(
            self.spec, {}, {}, fresh, events, self.now
        )
        self.assertEqual(version, 2)
        self.assertEqual(entries, {self.key: {
            **self.row, "firstObservedAt": self.stamp, "lastObservedAt": self.stamp,
            "visibleInLatestRead": True,
        }})
        self.assertEqual(events, {self.eid: {
            "id": self.eid, "sourceId": self.spec["id"], "sourceUrl": self.spec["url"],
            "kind": "baseline-changelog-entry", "observedAt": self.stamp,
            "releaseDate": None, **self.row, "semanticEvidenceHash": self.digest,
        }})
        self.assertEqual(candidates, [{
            "id": self.eid, "day": "2026-11-27", "title": "Fixture editor",
            "sourceUrl": self.spec["url"], "hash": self.digest, "body": self.body,
        }])
        self.assertIn("_summaryBody", fresh[self.key])

    def test_reread_changed_evidence_invalidates_summary_but_not_identity(self):
        fresh = {self.key: {**self.row, "_summaryBody": self.body}}
        events = {}
        entries, _, _ = state.merge_source_observations(self.spec, {}, {}, fresh, events, self.now)
        events[self.eid].update(semanticSummaryZh="旧摘要", semanticSummaryModel="fixture")
        new_body = "An updated complete statement with different evidence."
        later = self.now + timedelta(hours=1)
        reread, _, candidates = state.merge_source_observations(
            self.spec, {"lastSuccessAt": self.stamp}, entries,
            {self.key: {**self.row, "_summaryBody": new_body}}, events, later,
        )
        self.assertEqual(list(events), [self.eid])
        self.assertEqual(events[self.eid]["observedAt"], self.stamp)
        self.assertEqual(events[self.eid]["kind"], "baseline-changelog-entry")
        self.assertNotIn("semanticSummaryZh", events[self.eid])
        self.assertNotIn("semanticSummaryModel", events[self.eid])
        self.assertEqual(events[self.eid]["semanticEvidenceHash"], hashlib.sha256(new_body.encode()).hexdigest())
        self.assertEqual(reread[self.key]["firstObservedAt"], self.stamp)
        self.assertEqual(reread[self.key]["lastObservedAt"], later.isoformat(timespec="seconds"))
        self.assertEqual(candidates[0]["id"], self.eid)

    def test_collector_calls_same_state_boundary_and_keeps_queue(self):
        fresh = {self.key: {**self.row, "_summaryBody": self.body}}
        queue = []
        result = collector.collect(
            {"sources": [self.spec]}, {}, self.now,
            fetcher=lambda spec: fresh, summary_queue=queue,
        )
        expected_events = {}
        entries, _, candidates = state.merge_source_observations(
            self.spec, {}, {}, fresh, expected_events, self.now
        )
        self.assertEqual(result["events"], list(expected_events.values()))
        self.assertEqual(result["sources"][0]["entries"], entries)
        self.assertEqual(queue, candidates)
        self.assertIs(collector.correct_model_improvement, state.correct_model_improvement)

    def test_new_state_file_is_in_existing_refresh_and_validation_scopes(self):
        path = "scripts/product_observation_state.py"
        self.assertTrue(scopes([path])["models"])
        self.assertIn(path, (ROOT / ".github/workflows/update-site.yml").read_text(encoding="utf-8"))
