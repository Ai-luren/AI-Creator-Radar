"""Product intelligence yield and bounded official-gap recovery."""
import unittest
from datetime import datetime, timedelta, timezone

from scripts.collect_app_updates import collect
from scripts.product_source_coverage import core_official_gap_due, product_run_diagnostics


class ProductYieldTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 30, 6, tzinfo=timezone.utc)
        self.spec = {"id": "flova-changelog", "name": "Flova", "vendor": "Flova",
                     "url": "https://www.flova.ai/en/docs/changelog/", "links": [],
                     "type": "dated-changelog", "role": "competitor",
                     "minIntervalMinutes": 360, "aggregateQueryIds": ["a", "b"]}
        self.old = {**self.spec, "status": "observed", "entries": {},
                    "lastSuccessAt": (self.now - timedelta(hours=7)).isoformat(),
                    "nextAttemptAt": (self.now - timedelta(hours=1)).isoformat()}
        self.queries = [{"id": "a", "term": "Flova", "provider": "AIHOT"},
                        {"id": "b", "term": "Flova", "provider": "AIPick"}]
        self.target = {"queries": [self.queries[0], {**self.queries[1],
                    "status": "observed", "lastSuccessAt": self.now.isoformat(),
                    "lastAttemptAt": self.now.isoformat(),
                    "nextAttemptAt": (self.now + timedelta(hours=12)).isoformat(),
                    "counts": {"selectedProductFeatures": 0, "selectedModelIntegrations": 0}}],
                    "providerServices": {p: {"nextAttemptAt": (self.now + timedelta(hours=1)).isoformat()}
                                         for p in ("AIHOT", "AIPick")}}
        self.cfg = {"sources": [self.spec], "targetedDiscovery": {"queries": self.queries,
                    "intervalMinutes": 720, "globalIntervalMinutes": 25, "maxProvidersPerRun": 2}}

    def test_gap_recovery_preserves_cooldown_and_baseline(self):
        coverage = {"status": "awaiting-aggregate"}
        self.assertTrue(core_official_gap_due(self.spec, self.old, self.target, coverage, {}, self.now))
        self.assertFalse(core_official_gap_due(self.spec, {}, self.target, coverage, {}, self.now))
        self.assertFalse(core_official_gap_due(self.spec, self.old, self.target,
                         {"status": "aggregate-covered-sample"}, {}, self.now))
        calls = []
        def fetch(row):
            calls.append(row["id"])
            return {"feature": {"claimType": "first-party-product-changelog",
                      "featureName": "New Feature", "publisherCalendarDay": "2026-11-30",
                      "updateType": "product-feature", "sourceUrl": self.spec["url"]}}
        previous = {"schema": "app-updates/v1", "sources": [self.old],
                    "events": [], "targetedDiscovery": self.target}
        result = collect(self.cfg, previous, self.now, fetch, lambda *_: self.fail("provider cooldown"))
        self.assertEqual(calls, ["flova-changelog"])
        self.assertIn("coreOfficialGapFallback", result["sources"][0])
        self.assertEqual(result["runDiagnostics"]["newRecentDatedProductRecords"], 1)
        later = collect(self.cfg, result, self.now + timedelta(minutes=10), fetch,
                        lambda *_: self.fail("provider cooldown"))
        self.assertEqual(calls, ["flova-changelog"])
        self.assertEqual(later["runDiagnostics"]["attemptedDirectSources"], 0)
        self.assertEqual(later["runDiagnostics"]["newRecentDatedProductRecords"], 0)

    def test_diagnostics_exclude_baseline_backfill_undated_and_reports(self):
        sources = [{"type": "navigation-only", "deferred": True},
                   {"deferred": True, "skipReason": "source-circuit-open"},
                   {"deferred": True, "skipReason": "awaiting-aggregate"},
                   {"deferred": True}, {"status": "observed"}, {"status": "probe-unavailable"}]
        base = {"publisherCalendarDay": "2026-11-30", "updateType": "product-feature"}
        events = [{**base, "id": "new", "kind": "new-changelog-entry"},
                  {**base, "id": "existing", "kind": "new-changelog-entry"},
                  {**base, "id": "baseline", "kind": "baseline-changelog-entry"},
                  {**base, "id": "historical", "kind": "historical-changelog-backfill"},
                  {**base, "id": "old", "kind": "new-changelog-entry", "publisherCalendarDay": "2026-11-20"},
                  {**base, "id": "undated", "kind": "new-product-surface", "publisherCalendarDay": None},
                  {**base, "id": "report", "kind": "external-product-report"}]
        report = product_run_diagnostics(sources, {"events": [{"id": "existing"}]}, events, self.now)
        self.assertEqual(report["attemptedDirectSources"], 2)
        self.assertEqual(sum(report["sourceDispositions"].values()), 6)
        self.assertEqual(report["newRecentDatedProductRecordIds"], ["new"])
        self.assertEqual(report["newBaselineOrHistoricalRecords"], 2)
        self.assertEqual(report["newObservedRecords"], 6)
