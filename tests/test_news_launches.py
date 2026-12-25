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
from collect_site_entries import PAGES, last_reads  # noqa: E402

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
        # One page of a brand that keeps failing is enough to name the brand.
        (_, front), (_, second) = PAGES["TapNow"]
        state = {"brands": {"TapNow": {"pages": {front: "2030-05-20", second: "2030-05-14", "https://example.com/left": "2030-01-01"}}}}
        self.assertEqual([x["name"] for x in apps.source_alerts({}, {}, {}, {}, now, others=last_reads(state))], ["TapNow 官网入口"])

    def test_two_hiccups_do_not_silence_a_source_that_worked_lately(self):
        now = datetime(2030, 5, 20, 12, tzinfo=timezone.utc)
        lately, long_ago = "2030-05-17T00:00:00+00:00", "2030-04-01T00:00:00+00:00"

        def hours(error, failures, last_success):
            return (datetime.fromisoformat(apps.app_probe_retry_at(error, now, failures, last_success)) - now) / timedelta(hours=1)
        self.assertEqual([hours(ValueError("x"), n, lately) for n in (1, 2, 3, 4, 9)], [1, 2, 4, 8, 8])
        # Long dead or never worked: once a week. Turned away: once a day at most.
        self.assertEqual([hours(ValueError("x"), 2, seen) for seen in (long_ago, None)], [168, 168])
        refused = apps.urllib.error.HTTPError("https://example.com", 403, "Forbidden", {}, None)
        self.assertEqual([hours(refused, n, lately) for n in (1, 2)], [24, 24])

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
