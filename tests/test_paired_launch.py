import json
import unittest
from unittest.mock import patch

from scripts import collect_models as collector
from scripts.model_release_evidence import launch_names
from scripts.model_source_parsers import (
    article_publication_date, hunyuan_research_items, jsonld_article, published_metadata_date)

PAGE = """<html><body><h1>Claude Opus 5.6 and Claude Sonnet 5.6</h1>
<nav><a>01Introduction</a></nav>
<dl><div><dt class="x">Published</dt><dd class="y"><time dateTime="2026-12-21">Dec 21, 2026</time></dd></div></dl>
<a><span>Other story</span><span>Dec 18, 2026</span></a></body></html>"""


class PairedLaunchTests(unittest.TestCase):
    def test_paired_launch_title_names_both_models(self):
        self.assertEqual(launch_names("Introducing Claude Opus 5.6 and Claude Sonnet 5.6"),
                         ["Claude Opus 5.6", "Claude Sonnet 5.6"])
        self.assertEqual(launch_names("Introducing Claude Fable 5.2 and Mythos 5.2"),
                         ["Claude Fable 5.2", "Claude Mythos 5.2"])

    def test_feature_tail_is_not_a_second_model(self):
        self.assertEqual(launch_names("Introducing GPT-Live-1.2 with full-duplex video"), ["GPT-Live-1.2"])
        self.assertEqual(launch_names("Introducing GPT-6.2 Cyber and cyber-critical models in Daybreak"), ["GPT-6.2 Cyber"])
        self.assertEqual(launch_names("How Hebbia uses GPT-6.3"), [])

    def test_labelled_published_field_dates_a_launch_page_without_intro_verb(self):
        self.assertEqual(published_metadata_date(PAGE), "2026-12-21")
        self.assertEqual(article_publication_date(PAGE, "Introducing Claude Opus 5.6 and Claude Sonnet 5.6")[:10],
                         "2026-12-21")
        self.assertIsNone(article_publication_date(PAGE, "Introducing Claude Opus 5.6"))
        self.assertIsNone(published_metadata_date(PAGE.replace("</dl>", "<dl><dt>Published</dt><dd><time datetime='2026-12-20'></time></dd></dl>", 1)))

    def test_article_date_applies_to_every_listing_card_of_that_article(self):
        source = {"url": "https://www.anthropic.com/news", "articleDateCheck": True,
                  "articleHosts": ["www.anthropic.com"]}
        url = "https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6"
        title = "Introducing Claude Opus 5.6 and Claude Sonnet 5.6"
        cards = [{"title": title, "url": url, "publishedAt": day}
                 for day in ("2026-12-17T00:00:00Z", "2026-12-21T00:00:00Z", "2026-12-18T00:00:00Z")]
        with patch.object(collector, "probe_article_date",
                          return_value=("2026-12-21T00:00:00Z", "article-published-metadata")) as probe:
            items = collector.enrich_article_dates(source, cards)
        self.assertEqual(probe.call_count, 1)
        self.assertEqual({i["publishedAt"] for i in items}, {"2026-12-21T00:00:00Z"})
        self.assertEqual({i["publicationDateKind"] for i in items}, {"article-published-metadata"})
        self.assertEqual(items[0]["listingPublishedAt"], "2026-12-17T00:00:00Z")


GPT = r"GPT[-‐‑ ]?(?:\d+(?:\.\d+)*(?:\s+[A-Z][a-z]+)?|[A-Z][a-z]{2,})"


class BodyLaunchTests(unittest.TestCase):
    def test_explicit_first_release_sentence_names_the_model(self):
        page = "<main><p>Quotes about GPT-6.3 and GPT-Ada.</p><p>The first model we&rsquo;re making available through Voyager is GPT-Ada.</p></main>"
        self.assertEqual(collector.body_launch_statement(page, GPT),
                         (["GPT-Ada"], "The first model we’re making available through Voyager is GPT-Ada."))

    def test_mentions_or_two_different_launch_names_do_not_count(self):
        self.assertIsNone(collector.body_launch_statement("<p>GPT-Ada helped physicists model the universe.</p>", GPT))
        self.assertIsNone(collector.body_launch_statement(
            "<p>Today we're releasing GPT-Ada. Today we're releasing GPT-Bea.</p>", GPT))

    def test_only_dated_official_launch_announcements_are_read(self):
        source = {"bodyLaunchNames": {"gpt": GPT}, "announcementHosts": ["openai.com"]}
        voyager = {"title": "Introducing OpenAI Voyager", "url": "https://openai.com/index/voyager",
                   "publishedAt": "2026-12-21T14:00:00Z", "publicationDateKind": "feed-published",
                   "updateType": "product-announcement"}
        story = dict(voyager, title="How a firm uses ChatGPT", url="https://openai.com/index/story")
        with patch.object(collector, "probe_body_launch",
                          return_value=(["GPT-Ada"], "The first model we’re making available through Voyager is GPT-Ada.")) as probe:
            items = collector.enrich_body_launches(source, [dict(voyager), story],
                                                   now=collector.datetime(2026, 12, 22, tzinfo=collector.timezone.utc))
        self.assertEqual(probe.call_count, 1)
        self.assertEqual((items[0]["modelId"], items[0]["launchModelNames"]), ("gpt", ["GPT-Ada"]))
        self.assertNotIn("updateType", items[0])
        self.assertEqual(items[1]["updateType"], "product-announcement")

    def test_one_sentence_may_launch_two_models(self):
        pattern = r"Gemini Live(?: Duplex)? \d+(?:\.\d+)*"
        page = "<p>Today, we’re announcing Gemini Live 1 and Gemini Live Duplex 1. You can try Gemini Live 1 today.</p>"
        self.assertEqual(collector.body_launch_statement(page, pattern)[0], ["Gemini Live 1", "Gemini Live Duplex 1"])
        self.assertEqual(collector.body_launch_statement(
            "<p>Today, ElevenLabs is launching Eleven Dubbing v2.5. It sings.</p>", r"Eleven Dubbing v?\d+(?:\.\d+)*")[0],
            ["Eleven Dubbing v2.5"])

    def test_feed_article_with_model_only_in_summary_needs_the_body_statement(self):
        source = {"id": "x", "url": "https://elevenlabs.io/blog/rss.xml", "titleModelOnly": True, "modelMatches": {},
                  "announcementHosts": ["elevenlabs.io"], "bodyLaunchNames": {"eleven-dubbing": r"Eleven Dubbing v?\d+(?:\.\d+)*"}}
        feed = ("<rss><channel><item><title>How a dub knows its length</title><link>https://elevenlabs.io/blog/a</link>"
                "<pubDate>Fri, 18 Dec 2026 12:00:00 GMT</pubDate><description>Eleven Dubbing v2.5 uses a translation model.</description>"
                "</item></channel></rss>").encode()
        items = collector.rss_items(feed, source)
        self.assertEqual(len(items), 1)
        with patch.object(collector, "probe_body_launch", return_value=None):
            self.assertEqual(collector.enrich_body_launches(
                source, items, now=collector.datetime(2026, 12, 22, tzinfo=collector.timezone.utc)), [])


class OfficialPageTests(unittest.TestCase):
    def test_hunyuan_list_uses_the_displayed_beijing_day(self):
        source = {"articleBase": "https://hy.tencent.com/research/", "modelMatches": {"hunyuan-image": [r"re:\bHy\s*Image\s*\d"]}}
        row = {"title": "Hy Image3.5 正式版发布", "displayPublishTime": 1797436800, "publicVisible": 1, "customUrl": "hy-image35"}
        page = json.dumps({"code": 0, "data": {"list": [row, dict(row, publicVisible=0)]}})
        items = hunyuan_research_items(page, source)
        self.assertEqual([(i["url"], i["publishedAt"][:10]) for i in items],
                         [("https://hy.tencent.com/research/hy-image35", "2026-12-17")])
        self.assertEqual(launch_names(items[0]["title"]), ["Hy Image3.5"])

    def test_jsonld_article_reads_headline_and_date(self):
        source = {"modelMatches": {"kimi": [r"re:\bKimi\s+K\d"]}}
        node = {"@graph": [{"@type": "Article", "headline": "Meet Kimi K3.2 Flash, Our First Flash Model", "datePublished": "2026-12-22"}]}
        page = '<script type="application/ld+json">' + json.dumps(node) + "</script>"
        item = jsonld_article(page, source)
        self.assertEqual((launch_names(item["title"]), item["publishedAt"][:10]), (["Kimi K3.2 Flash"], "2026-12-22"))
        self.assertIsNone(jsonld_article(page + page, source))


if __name__ == "__main__":
    unittest.main()
