import json
import unittest
from datetime import datetime, timedelta, timezone

from scripts.aggregator_pages import week_items
from scripts.collect_semantic_summaries import daily_attempt
from scripts.model_release_evidence import NEW_NAMES, names_for
from pathlib import Path

NOW = datetime(2026, 12, 22, 9, tzinfo=timezone.utc)


def row(name, days=0):
    return {"id": name, "publishedAt": (NOW - timedelta(days=days)).isoformat()}


def page(names, cursor=None):
    return {"items": [row(n) for n in names], "page": {"nextCursor": cursor}}


class WeekItemsTests(unittest.TestCase):
    def test_first_run_reads_every_page_once(self):
        urls = []
        def fetch(url):
            urls.append(url)
            return page(["c", "b"], None)
        items, swept, error = week_items(page(["a", "b"], "x/y"), [], None, "https://e.test/?l=1", fetch, NOW)
        self.assertEqual([r["id"] for r in items], ["a", "b", "c"])
        self.assertEqual(urls, ["https://e.test/?l=1&cursor=x%2Fy"])
        self.assertEqual((swept, error), (NOW.isoformat(timespec="seconds"), None))

    def test_later_runs_stop_at_a_known_item_and_drop_expired_ones(self):
        last = (NOW - timedelta(hours=1)).isoformat()
        items, swept, _ = week_items(page(["new", "a"], "x"), [row("a"), row("b", 3), row("old", 8)], last, "u",
                                     lambda url: self.fail("must not page"), NOW)
        self.assertEqual([r["id"] for r in items], ["new", "a", "b"])
        self.assertEqual(swept, last)

    def test_daily_sweep_removes_withdrawn_items(self):
        last = (NOW - timedelta(hours=25)).isoformat()
        items, _, _ = week_items(page(["a"], "x"), [row("a"), row("withdrawn")], last, "u", lambda url: page(["b"]), NOW)
        self.assertEqual([r["id"] for r in items], ["a", "b"])

    def test_failed_later_page_keeps_stored_items_and_is_swept_again(self):
        def fail(url):
            raise OSError("offline")
        items, swept, error = week_items(page(["a"], "x"), [row("b")], None, "u", fail, NOW)
        self.assertEqual([r["id"] for r in items], ["a", "b"])
        self.assertIsNone(swept)
        self.assertIn("offline", error)


class DailyAttemptTests(unittest.TestCase):
    def test_only_an_outage_is_retried_after_two_hours_up_to_three_times(self):
        old = {"attemptDay": "2026-12-22", "attemptCount": 1, "attemptedAt": (NOW - timedelta(hours=2)).isoformat(),
               "status": "provider-unavailable", "errorCode": "http-server-error"}
        self.assertEqual(daily_attempt(old, "2026-12-22", NOW), 2)
        self.assertEqual(daily_attempt(old, "2026-12-23", NOW), 1)
        self.assertEqual(daily_attempt(old, "2026-12-22", NOW - timedelta(minutes=1)), 0)
        for change in ({"attemptCount": 3}, {"status": "no-valid-output"}, {"errorCode": "http-quota-or-rate-limit"}, {"attemptedAt": None}):
            self.assertEqual(daily_attempt({**old, **change}, "2026-12-22", NOW), 0)


class LipsyncTests(unittest.TestCase):
    def test_official_headline_names_the_unnumbered_model(self):
        sources = json.loads((Path(__file__).resolve().parents[1] / "config/model-sources.json").read_text(encoding="utf-8"))
        source = next(s for s in sources if s["id"] == "elevenlabs-official-rss")
        item = {"modelId": "eleven-lipsync", "title": "Introducing Eleven Lipsync, our first lip sync model"}
        self.assertEqual(names_for(item, source), ["Eleven Lipsync"])
        self.assertRegex("Eleven Lipsync", NEW_NAMES["eleven-lipsync"])
        self.assertEqual(names_for({**item, "title": "How Eleven Lipsync helps agencies"}, source), [])


if __name__ == "__main__":
    unittest.main()
