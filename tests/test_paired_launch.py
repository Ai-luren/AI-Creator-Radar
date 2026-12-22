import unittest
from unittest.mock import patch

from scripts import collect_models as collector
from scripts.model_release_evidence import launch_names
from scripts.model_source_parsers import article_publication_date, published_metadata_date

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


if __name__ == "__main__":
    unittest.main()
