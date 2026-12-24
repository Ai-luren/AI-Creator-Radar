import json
from pathlib import Path
import unittest

from scripts.model_source_parsers import latest_release_items

ROOT = Path(__file__).resolve().parents[1]
SOURCE = next(s for s in json.loads((ROOT / "config/model-sources.json").read_text(encoding="utf-8"))
              if s["id"] == "topaz-docs-latest")
DOCS = "https://developer.topazlabs.com/"


def sitemap(**days):
    return "".join(f"<url><loc>{DOCS}{k.replace('_', '-')}</loc><priority>1</priority><lastmod>{v}T19:00:00Z</lastmod></url>"
                   for k, v in days.items())


def section(name, slug, about="is a new model.", prefix=""):
    return f"### {prefix}**{name}**\n\nVisit the [{name}]({DOCS}{slug}.md) page.\n\n**{name}** {about}\n\n"


class TopazReleaseTests(unittest.TestCase):
    def names(self, page, dates):
        return [(i["title"], i["modelId"], i["publishedAt"][:10], i["url"]) for i in latest_release_items(page, dates, SOURCE)]

    def test_latest_release_models_only_with_earliest_publisher_day(self):
        page = ("# What's New?\n\n" + section("Starlight 2.7", "sl") + "#### How to Choose\n\nStarlight Mini\n\n"
                + section("Hyperion 3 HDR", "hdr") + section("Wonder 4", "wonder")
                + section("Starlight Fast 3", "fast", prefix="Previous Release: "))
        dates = sitemap(whats_new="2026-12-10", sl="2026-12-10", hdr="2026-12-20", wonder="2026-12-10", fast="2026-10-20")
        self.assertEqual(self.names(page, dates), [
            ("Starlight 2.7", "topaz-starlight", "2026-12-10", DOCS + "sl"),
            ("Hyperion 3 HDR", "topaz-hyperion", "2026-12-10", DOCS + "hdr")])

    def test_preview_or_undated_model_page_is_not_a_release(self):
        dates = sitemap(whats_new="2026-12-10", sl="2026-12-10")
        self.assertEqual(self.names(section("Starlight 3", "sl", "is coming soon to the API."), dates), [])
        self.assertEqual(self.names(section("Starlight 3", "unknown"), dates), [])

    def test_changed_page_reports_an_error_instead_of_no_news(self):
        with self.assertRaises(ValueError):
            latest_release_items("<html>login</html>", sitemap(whats_new="2026-12-10"), SOURCE)
        with self.assertRaises(ValueError):
            latest_release_items(section("Starlight 3", "sl"), "", SOURCE)


if __name__ == "__main__":
    unittest.main()
