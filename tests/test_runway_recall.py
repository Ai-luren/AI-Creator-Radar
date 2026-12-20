"""Regression for the official Runway feed, not a manual-news baseline."""
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from scripts import collect_app_updates as app

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://docs.dev.runwayml.com/changelog/"
FEED = BASE.rstrip("/") + ".xml"

def item(title, slug, label="Models", url=None, date="Fri, 18 Dec 2026 00:00:00 GMT"):
    link = url or BASE + "#2026-12-18-" + slug
    return f"<item><title>{title}</title><category>{label}</category><link>{link}</link><pubDate>{date}</pubDate></item>"

SAMPLE = ("<rss><channel><link>"+BASE+"</link>"
          +item("Seedance 2.6 on Runway Dev","seedance-2-6-on-runway-dev")
          +item("HappyWan Prime 4K SDR and HDR output","happywan-prime-4k-sdr-and-hdr-output")
          +item("Unrelated outside source","outside",url="https://elsewhere.test/changelog/#2026-12-18-outside")
          +item("Inconsistent date","bad-date",date="Thu, 17 Dec 2026 00:00:00 GMT")
          +item("API key last used","api-key-last-used",label="Features")
          +"</channel></rss>").encode()

class RunwayRecallTests(unittest.TestCase):
    def test_real_sample_reaches_collected_product_events(self):
        cfg=json.loads((ROOT / "config/app-update-sources.json").read_text())
        spec=next(x for x in cfg["sources"] if x["id"]=="runway-dev-official-log")
        self.assertEqual((spec["type"],spec["url"]),("dated-changelog",FEED))
        from scripts.product_update_parsers import parse_runway_dev_feed
        now=datetime(2026,12,20,tzinfo=timezone.utc)
        result=app.collect({"sources":[spec]},{},now,lambda source:parse_runway_dev_feed(SAMPLE,source))
        self.assertEqual(result["sources"][0]["status"],"observed")
        rows={r["featureName"]:r for r in result["events"]}
        self.assertEqual(set(rows),{"Seedance 2.6 on Runway Dev","HappyWan Prime 4K SDR and HDR output"})
        self.assertEqual(rows["Seedance 2.6 on Runway Dev"]["updateType"],"model-integration")
        self.assertEqual(rows["HappyWan Prime 4K SDR and HDR output"]["updateType"],"product-improvement")
        for row in rows.values():
            self.assertEqual(row["publisherCalendarDay"],"2026-12-18")
            self.assertEqual(row["claimType"],"first-party-product-changelog")
            self.assertIsNone(row["releaseDate"])
            self.assertNotIn("publisherReleaseAt",row)
            self.assertTrue(row["sourceUrl"].startswith(BASE + "#2026-12-18-"))

    def test_rejects_unexpected_feed_document(self):
        from scripts.product_update_parsers import parse_runway_dev_feed
        spec={"id":"runway-dev-official-log","url":FEED}
        for bad in [b"<html></html>",b"<!DOCTYPE rss><rss></rss>",SAMPLE.replace(BASE.encode(),b"https://elsewhere.test/")]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    parse_runway_dev_feed(bad,spec)
