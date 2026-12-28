"""A news entry must leave once, not come and go with every other round."""
import unittest
from datetime import datetime, timedelta, timezone

from scripts.config_list_adapter import keep
from scripts.product_observation_state import current_report, retained_events

SPEC = {"listConfig": {"maxAgeDays": 7}}
DAY = datetime(2026, 5, 10, tzinfo=timezone(timedelta(hours=8)))


class ReportExpiryTests(unittest.TestCase):
    def test_cleanup_keeps_an_entry_exactly_as_long_as_the_list_offers_it(self):
        row = {"claimType": "external-product-report", "reportPublishedAt": DAY.isoformat(), "id": "a", "sourceId": "s"}
        kept = []
        for hours in range(0, 24 * 10):
            now = (DAY + timedelta(hours=hours)).astimezone(timezone.utc)
            offered = keep("某模型正式上线", "2026-05-10", now, SPEC)
            self.assertEqual(current_report(row, now), offered, now)
            self.assertEqual(bool(retained_events({"events": [row]}, now)), offered, now)
            kept.append(offered)
        self.assertEqual(kept, sorted(kept, reverse=True))
        self.assertIn(False, kept)

    def test_cleanup_never_drops_what_an_exact_seven_day_reader_still_offers(self):
        now = datetime(2026, 5, 17, 3, tzinfo=timezone.utc)
        for minutes in range(0, 7 * 24 * 60 + 1, 30):
            self.assertTrue(current_report({"videoPublishedAt": (now - timedelta(minutes=minutes)).isoformat()}, now))

    def test_an_entry_without_a_date_is_not_kept(self):
        self.assertFalse(current_report({}, datetime(2026, 5, 17, tzinfo=timezone.utc)))


if __name__ == "__main__":
    unittest.main()
