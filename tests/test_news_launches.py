import json
import sys
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import check_model_resources as links  # noqa: E402
import collect_app_updates as apps  # noqa: E402
import collect_news_launches as m  # noqa: E402

TODAY = date(2030, 5, 20)
PAGE = "<title>Meet Lumo 3 | Acme</title><h1>Lumo 3</h1><p>May 18, 2030</p><p>A voice model.</p>"
URL = "https://www.acme.com/blog/lumo-3"


def web(page=PAGE, robots=""):
    return lambda url: robots if url.endswith("/robots.txt") else page


class NewsLaunchTests(unittest.TestCase):
    def test_a_headline_counts_only_on_the_makers_own_site(self):
        self.assertEqual(m.lead("Acme 发布开源语音模型 Lumo 3，支持克隆", URL), {"modelName": "Lumo 3", "vendor": "Acme", "category": "audio"})
        self.assertEqual(m.lead("Acme Labs 发布 Lumo：3D 世界生成器", "https://acmelabs.ai/x")["category"], "3d")
        for title, url in (("Acme 发布语音模型 Lumo 3", "https://x.com/acme/status/1"),
                           ("Acme 发布语音模型 Lumo 3", "https://acme.github.io/lumo"),
                           ("Acme 发布语音模型 Lumo 3", "https://acme-news.com/lumo"),
                           ("Acme 发布语音插件 Lumo 3", URL), ("Acme 发布推理模型 Lumo 3", URL),
                           ("Acme 推出 Lumo Builds，用对话设计可 3D 打印的实物模型", URL),
                           ("某公司发布语音模型 Lumo 3", URL)):
            self.assertIsNone(m.lead(title, url), title + url)

    def test_the_makers_page_must_name_the_model_and_give_a_day(self):
        news = [("Acme 发布语音模型 Lumo 3", URL, "")]
        doc = m.update({}, news, set(), TODAY, web())
        self.assertEqual([(x["modelName"], x["publishedAt"], x["url"]) for x in doc["items"]], [("Lumo 3", "2030-05-18", URL)])
        self.assertEqual(m.update({}, news, {"lumo3preview"}, TODAY, web())["items"], [])
        for page, robots, reason in ((PAGE.replace("Lumo 3", "News"), "", "name-not-in-title"),
                                     (PAGE.replace("May 18, 2030", ""), "", "no-date"),
                                     (PAGE, "User-agent: *\nDisallow: /blog", "robots")):
            doc = m.update({}, news, set(), TODAY, web(page, robots))
            self.assertEqual((doc["items"], doc["tried"][URL]["reason"]), ([], reason))
        # One read a day, and it stops after a few days.
        self.assertEqual(m.update(doc, news, set(), TODAY, web())["items"], [])
        doc["tried"][URL] = {"times": m.MAX_TRIES, "day": "2030-05-19", "reason": "no-date"}
        self.assertEqual(m.update(doc, news, set(), TODAY, web())["items"], [])

    def test_a_model_leaves_the_list_once_the_library_has_it(self):
        doc = m.update({}, [("Acme 发布语音模型 Lumo 3", URL, "")], set(), TODAY, web())
        self.assertEqual(m.update(doc, [], {"lumo3"}, TODAY, web())["items"], [])
        self.assertEqual(m.update(doc, [], set(), date(2030, 7, 1), web())["items"], [])


class SourceSelfCheckTests(unittest.TestCase):
    def test_only_sources_that_used_to_work_and_went_quiet_are_named(self):
        now = datetime(2030, 5, 20, tzinfo=timezone.utc)
        app = lambda i, last, status="probe-unavailable": {"id": i, "name": i, "status": status, "lastSuccessAt": last}  # noqa: E731
        config = {"sources": [{"id": "retired", "retiredReason": "改读别处"}]}
        result = {"sources": [app("quiet", "2030-05-15T00:00:00+00:00"), app("retired", "2030-05-01T00:00:00+00:00"),
                              app("blip", "2030-05-19T00:00:00+00:00"), app("never", None), app("fine", "2030-05-10T00:00:00+00:00", "observed")]}
        health = {"sources": {"maintenance-batch": {"consecutiveFailures": 9, "lastSuccessAt": "2030-05-16T00:00:00+00:00"},
                              "models-batch": {"consecutiveFailures": 0, "lastSuccessAt": "2030-05-10T00:00:00+00:00"}}}
        monitor = {"sources": [{"name": "某厂官网", "active": True, "error": "HTTP 500", "lastSuccessAt": "2030-05-12T00:00:00Z"}]}
        self.assertEqual([x["name"] for x in apps.source_alerts(config, result, health, monitor, now)],
                         ["某厂官网", "quiet", "教程和资料的链接检查"])

    def test_a_source_that_worked_lately_is_tried_again_the_next_day(self):
        now = datetime(2030, 5, 20, 12, tzinfo=timezone.utc)
        spec = {"id": "feed", "name": "某资讯源", "vendor": "某资讯源", "url": "https://example.com/feed", "links": [],
                "type": "product-discovery-feed", "minIntervalMinutes": 120}

        def tried(last_success, failed_hours_ago, error="ValueError: Invalid RSS XML"):
            calls = []
            old = {"schema": "app-updates/v1", "events": [], "sources": [{
                "id": "feed", "status": "probe-unavailable", "consecutiveFailures": 2, "error": error, "lastSuccessAt": last_success,
                "checkedAt": (now - timedelta(hours=failed_hours_ago)).isoformat(), "nextAttemptAt": (now + timedelta(days=4)).isoformat()}]}
            apps.collect({"sources": [spec]}, old, now, fetcher=lambda s: calls.append(s["id"]) or {})
            return bool(calls)
        self.assertTrue(tried("2030-05-17T00:00:00+00:00", 30))
        self.assertFalse(tried("2030-05-17T00:00:00+00:00", 3))
        # Long dead, never worked, or told to wait by the server: the longer wait stands.
        self.assertFalse(tried("2030-04-01T00:00:00+00:00", 30))
        self.assertFalse(tried(None, 30))
        self.assertFalse(tried("2030-05-17T00:00:00+00:00", 30, "HTTPError: HTTP Error 429: Too Many Requests"))
        self.assertEqual(datetime.fromisoformat(apps.app_probe_retry_at(ValueError("x"), now, 2, "2030-05-17T00:00:00+00:00")) - now, timedelta(days=1))

    def test_one_odd_reply_does_not_stop_the_link_check(self):
        import http.client
        with patch.object(links.urllib.request, "urlopen", side_effect=http.client.HTTPException("got more than 100 headers")):
            self.assertEqual(links.probe("https://example.com/a")["status"], "unknown")

    def test_a_feed_cut_mid_character_is_still_read(self):
        source = next(s for s in json.loads((ROOT / "config/app-update-sources.json").read_text(encoding="utf-8"))["sources"] if s["id"] == "aiera-news")
        raw = "<rss><channel><item><title>某厂发布视频模型</title><link>https://aiera.com.cn/a</link><pubDate>Sat, 18 May 2030 02:00:00 +0000</pubDate><description>报错".encode() + b"\xe7\x9a\x01</description></item></channel></rss>"
        apps.parse_product_discovery_feed(raw, source, datetime(2030, 5, 20, tzinfo=timezone.utc))


if __name__ == "__main__":
    unittest.main()
