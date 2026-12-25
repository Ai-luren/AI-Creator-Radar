"""What a collection round brought in: reads made, pages waiting, new product records."""
import unittest
from datetime import datetime, timedelta, timezone

from scripts.collect_app_updates import collect
from scripts.product_source_coverage import product_run_diagnostics


class ProductYieldTests(unittest.TestCase):
    now = datetime(2026, 11, 30, 6, tzinfo=timezone.utc)

    def test_a_round_counts_its_reads_and_new_dated_records(self):
        spec = {"id": "flova-changelog", "name": "Flova", "vendor": "Flova", "type": "dated-changelog", "role": "competitor",
                "url": "https://www.flova.ai/en/docs/changelog/", "links": [], "minIntervalMinutes": 20}
        old = {**spec, "status": "observed", "entries": {}, "lastSuccessAt": (self.now - timedelta(minutes=30)).isoformat()}
        fetch = lambda row: {"feature": {"claimType": "first-party-product-changelog", "featureName": "New Feature",
                                         "publisherCalendarDay": "2026-11-30", "updateType": "product-feature", "sourceUrl": row["url"]}}
        result = collect({"sources": [spec]}, {"schema": "app-updates/v1", "sources": [old], "events": []}, self.now, fetch)
        self.assertEqual(result["runDiagnostics"]["newRecentDatedProductRecords"], 1)
        later = collect({"sources": [spec]}, result, self.now + timedelta(minutes=10), lambda _: self.fail("read ten minutes ago"))
        self.assertEqual(later["runDiagnostics"]["attemptedDirectSources"], 0)
        self.assertEqual(later["runDiagnostics"]["newRecentDatedProductRecords"], 0)

    def test_diagnostics_exclude_baseline_backfill_undated_and_reports(self):
        sources = [{"type": "navigation-only", "deferred": True},
                   {"deferred": True, "skipReason": "source-circuit-open"},
                   {"deferred": True, "skipReason": "alternative-sources"},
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
