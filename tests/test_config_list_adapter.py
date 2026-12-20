import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from scripts.collect_app_updates import collect, discovery_report_rows
from scripts.config_list_adapter import parse_day, parse_json_list, parse_web_list, validate_list_spec

ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
PAGE = """
<ul class="news-list">
 <li class="news-item"><a href="/posts/first"><h2>Introducing Studio X</h2><time datetime="2026-12-19T01:00:00Z">Dec 19</time></a></li>
 <li class="news-item"><a href="/posts/second"><span class="cat">Guides</span><span class="t">Seedance 2.6 is now available</span><time>December 18, 2026</time></a></li>
 <li class="news-item"><a href="https://evil.example/posts/x"><h2>Introducing Phish</h2><time datetime="2026-12-19">x</time></a></li>
 <li class="news-item"><a href="/posts/old"><h2>Introducing Old</h2><time datetime="2025-01-01">old</time></a></li>
 <li class="news-item"><a href="/posts/sale"><h2>Black Friday discount</h2><time datetime="2026-12-19">x</time></a></li>
 <li class="news-item"><a href="/posts/nodate"><h2>Introducing Undated</h2></a></li>
</ul><script>var t="<li class='news-item'><a href='/posts/js'><h2>From JS</h2></a></li>"</script>
"""


def spec(**cfg):
    base = {"parseMode": "html", "itemSelector": "li.news-item", "titleSelector": "h2, span.t",
            "allowUrlPrefixes": ["https://example.com/posts/"], "maxAgeDays": 60}
    base.update(cfg)
    return {"id": "s", "name": "S", "vendor": "V", "role": "competitor", "type": "config-list",
            "url": "https://example.com/news", "links": [], "minIntervalMinutes": 60, "listConfig": base}


class ConfigListAdapterTests(unittest.TestCase):
    def test_web_list_selectors_filters_and_dates(self):
        rows = parse_web_list(PAGE, spec(), NOW)
        got = sorted((v["publisherCalendarDay"], v["featureName"], v["featureUrl"]) for v in rows.values())
        self.assertEqual(got, [("2026-12-18", "Seedance 2.6 is now available", "https://example.com/posts/second"),
                               ("2026-12-19", "Introducing Studio X", "https://example.com/posts/first")])
        self.assertTrue(all(v["claimType"] == "first-party-product-changelog" for v in rows.values()))

    def test_title_patterns_and_model_integration(self):
        rows = parse_web_list(PAGE, spec(titleAllowPattern="^Introducing", modelIntegrationPattern="is now available"), NOW)
        self.assertEqual([v["featureName"] for v in rows.values()], ["Introducing Studio X"])
        rows = parse_web_list(PAGE, spec(modelIntegrationPattern="is now available"), NOW)
        kinds = {v["featureName"]: v["updateType"] for v in rows.values()}
        self.assertEqual(kinds["Seedance 2.6 is now available"], "model-integration")

    def test_no_match_raises(self):
        with self.assertRaises(ValueError):
            parse_web_list(PAGE, spec(itemSelector="article.card"), NOW)

    def test_json_list(self):
        payload = {"data": {"items": [
            {"title": "Introducing A", "url": "https://example.com/posts/a", "published_at": "2026-12-19T10:00:00+08:00", "summary": "s"},
            {"name": "Introducing B", "slug": "b", "ts": 1797645600},
            {"title": "", "url": "https://example.com/posts/c", "published_at": "2026-12-19"},
            {"title": "Elsewhere", "url": "https://other.example/x", "published_at": "2026-12-19"}]}}
        cfg = spec(parseMode="json", itemsPath="data.items", titlePaths=["title", "name"],
                   urlTemplate="{raw:url}", publishedAtPath="published_at")
        rows = parse_json_list(payload, cfg, NOW)
        self.assertEqual([v["featureName"] for v in rows.values()], ["Introducing A"])
        cfg2 = spec(parseMode="json", itemsPath="data.items", titlePaths=["name"],
                    urlTemplate="https://example.com/posts/{raw:slug}", publishedAtPath="ts", publishedAtUnit="epoch_s")
        rows = parse_json_list(payload, cfg2, NOW)
        self.assertEqual([(v["featureName"], v["publisherCalendarDay"]) for v in rows.values()], [("Introducing B", "2026-12-19")])
        with self.assertRaises(ValueError):
            parse_json_list(payload, spec(parseMode="json", itemsPath="data.rows"), NOW)

    def test_parse_day(self):
        self.assertEqual(parse_day("2026-12-19T20:00:00Z", 8), "2026-12-20")
        self.assertEqual(parse_day("2026-12-19T20:00:00Z", 0), "2026-12-19")
        self.assertEqual(parse_day("2026年12月3日"), "2026-12-03")
        self.assertEqual(parse_day("Dec. 3, 2026"), "2026-12-03")
        self.assertIsNone(parse_day("v2.6"))
        self.assertIsNone(parse_day("2026-02-30"))

    def test_validation(self):
        validate_list_spec(spec())
        for bad in ({"parseMode": "xml"}, {"itemSelector": "ul > li"}, {"allowUrlPrefixes": ["http://example.com/"]},
                    {"titleAllowPattern": "("}):
            with self.assertRaises(Exception):
                validate_list_spec(spec(**bad))
        with self.assertRaises(ValueError):
            validate_list_spec({**spec(), "url": "http://example.com/news"})

    def test_collector_records_config_list_events(self):
        s = spec()
        result = collect({"sources": [s]}, {"schema": "app-updates/v1", "sources": [], "events": []}, NOW,
                         lambda source: parse_web_list(PAGE, source, NOW))
        self.assertEqual(result["sources"][0]["status"], "observed")
        self.assertEqual(len(result["sources"][0]["entries"]), 2)

    def test_repository_config_list_sources_are_valid(self):
        sources = json.loads((ROOT / "config/app-update-sources.json").read_text(encoding="utf-8"))["sources"]
        lists = [s for s in sources if s.get("type") == "config-list"]
        self.assertIn("higgsfield-blog", {s["id"] for s in lists})
        for s in lists:
            validate_list_spec(s)
            host = s["url"].split("/")[2]
            if s.get("role") != "discovery":
                self.assertTrue(all(p.split("/")[2] == host for p in s["listConfig"]["allowUrlPrefixes"]), s["id"])
        self.assertTrue({"aibase-news", "aibase-daily", "ai-bot-daily-news"} <= {s["id"] for s in lists})


class AggregatorListTests(unittest.TestCase):
    PAGE = """<div class="news-list">
      <div class="news-date">12月18·周五</div>
      <div class="news-item"><h2><a href="https://mp.weixin.qq.com/s/abc">LibTV 推出「代码成片」</a></h2></div>
      <div class="news-item"><h2><a href="https://x.com.evil/s/1">LibTV 假链接</a></h2></div>
      <div class="news-item"><h2><a href="https://www.ithome.com/0/1.htm">某手机发布</a></h2></div>
      <div class="news-date">1月2·周五</div>
      <div class="news-item"><h2><a href="https://mp.weixin.qq.com/s/old">TapNow 旧闻</a></h2></div>
    </div>"""

    def aggregator(self):
        return {"id": "agg", "name": "Agg", "vendor": "Agg", "role": "discovery", "type": "config-list",
                "url": "https://agg.example/daily/", "links": [], "minIntervalMinutes": 60,
                "listConfig": {"parseMode": "html", "itemSelector": "div.news-item", "linkSelector": "a", "titleSelector": "h2",
                               "dateHeaderSelector": "div.news-date", "maxAgeDays": 7,
                               "allowUrlPrefixes": ["https://mp.weixin.qq.com/s", "https://www.ithome.com/", "https://x.com"]}}

    def test_date_headers_and_original_links(self):
        rows = parse_web_list(self.PAGE, self.aggregator(), NOW)
        got = sorted((v["publisherCalendarDay"], v["featureName"], v["sourceUrl"]) for v in rows.values())
        self.assertEqual(got, [("2026-12-18", "LibTV 推出「代码成片」", "https://mp.weixin.qq.com/s/abc"),
                               ("2026-12-18", "某手机发布", "https://www.ithome.com/0/1.htm")])

    def test_discovery_rows_are_brand_scoped_reports(self):
        rows = discovery_report_rows(parse_web_list(self.PAGE, self.aggregator(), NOW), self.aggregator())
        self.assertEqual([(v["reportedBrand"], v["claimType"], v["sourceUrl"]) for v in rows.values()],
                         [("LibTV", "external-product-report", "https://mp.weixin.qq.com/s/abc")])

    def test_first_party_cannot_claim_other_hosts(self):
        bad = spec(allowUrlPrefixes=["https://mp.weixin.qq.com/s"])
        with self.assertRaises(ValueError):
            validate_list_spec(bad)
        validate_list_spec(self.aggregator())


if __name__ == "__main__":
    unittest.main()
