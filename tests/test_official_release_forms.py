"""Publisher-specific release evidence: headline forms, changelog entries, version documents."""
import json
import unittest
from datetime import date
from pathlib import Path

from scripts import collect_verify_model_releases as verify
from scripts.model_release_evidence import launch_names, names_for, stage_blocked, titled_names
from scripts.model_source_parsers import article_meta_date, html_page_items, markdown_release_entries

SOURCES = {s["id"]: s for s in json.loads(
    (Path(__file__).resolve().parents[1] / "config/model-sources.json").read_text(encoding="utf-8"))}
CHANGELOG = """# Release notes
## December 18, 2026 {#12-18-2026}
*   **Gemini Helium (`gemini-helium`) generally available (GA)**: Released
    [Gemini Helium](/docs/models/gemini-helium) (`gemini-helium`) on both tiers.
*   **Automatic (`AUTO`) video processing mode**: Added `"auto"` processing.
## December 15, 2026 {#12-15-2026}
*   **Gemini 4 Argon deprecation**: `gemini-4-argon` is deprecated.
*   **Gemini 5 Preview (`gemini-5-preview`)**: Released [Gemini 5 Preview](/docs/models/gemini-5-preview) today.
## December 8, 2026
*   **Gemini Nano Banana 3 (`gemini-nano-banana-3`) generally available (GA)**: Released [Gemini Nano Banana 3](/docs/models/gemini-nano-banana-3).
"""


class HeadlineForms(unittest.TestCase):
    def test_vendor_headlines_restore_the_full_model_name(self):
        cases = [("pixverse-zh-blog", "pixverse-v6", "PixVerse 发布 V7：更快、更精准", ["PixVerse V7"]),
                 ("pixverse-news", "pixverse-v6", "PixVerse Unveils V7: Frontier AI Video Model", ["PixVerse V7"]),
                 ("suno-release", "suno", "v6.1 and v6.1-wild, based on your feedback", ["Suno v6.1", "Suno v6.1-wild"]),
                 ("seed-official", "seedance", "更稳更快｜Seedance 2.6 正式发布", ["Seedance 2.6"]),
                 ("meta-research-blog", "muse-video", "Introducing Muse Video 2 and Muse Image 2", ["Muse Video 2"]),
                 ("meta-research-blog", "muse-image", "Introducing Muse Video 2 and Muse Image 2", ["Muse Image 2"]),
                 ("google-official-feed", "lyria", "Introducing Lyria 4 in Google Flow Music", ["Lyria 4"]),
                 ("kimi-official-blog", "kimi", "Kimi K3.2 Flash Tech Blog: Cost-Efficient", ["Kimi K3.2 Flash"])]
        for source, family, title, names in cases:
            self.assertEqual(titled_names(title, SOURCES[source], family), names, title)
        for source, family, title in [("pixverse-zh-blog", "pixverse-v6", "走进 PixVerse V7：背后的架构"),
                                      ("seed-official", "seedance", "Seedance 2.6 技术报告发布会预告"),
                                      ("suno-release", "suno", "Tips for v6 prompts")]:
            self.assertEqual(titled_names(title, SOURCES[source], family), [], title)

    def test_unreleased_summary_still_blocks_a_reviewed_headline(self):
        item = {"modelId": "pixverse-v6", "title": "PixVerse 发布 V7：更快", "summary": "即将开放内测"}
        self.assertTrue(stage_blocked(item, SOURCES["pixverse-zh-blog"]))
        self.assertFalse(stage_blocked({**item, "summary": "性能升级，支持 API"}, SOURCES["pixverse-zh-blog"]))

    def test_non_breaking_hyphen_is_the_same_model(self):
        self.assertEqual(launch_names("Introducing GPT\u20116.3 Astra"), ["GPT-6.3 Astra"])


class DatedOfficialRecords(unittest.TestCase):
    def test_changelog_keeps_releases_only(self):
        items = markdown_release_entries(CHANGELOG, SOURCES["gemini-api-changelog"])
        self.assertEqual([(i["title"], i["publishedAt"][:10], i["modelId"]) for i in items],
                         [("Gemini Helium", "2026-12-18", "gemini"), ("Nano Banana 3", "2026-12-08", "nano-banana")])
        self.assertEqual(items[0]["url"], "https://aistudio.google.com/docs/models/gemini-helium")
        with self.assertRaises(ValueError):
            markdown_release_entries("# moved", SOURCES["gemini-api-changelog"])

    def test_midjourney_version_document_sentence_is_a_dated_release(self):
        source = SOURCES["midjourney-updates"]
        doc = {**source, **source["fallbackEndpoints"][0]}
        item, = html_page_items("<h2>V9</h2><p>V9 released as the default version on December 9, 2026. It is new.</p>", doc)
        self.assertEqual((item["updateType"], item["publicationDateKind"]), ("release", "official-version-document"))
        self.assertEqual(names_for(item, source), ["Midjourney V9"])

    def test_article_own_date(self):
        self.assertEqual(article_meta_date('<meta property="article:published_time" content="2026-12-09T00:00:00Z">'), "2026-12-09")
        seed = '"ArticleMeta":{"ID":1,"PublishDate":1797177600000,"X":1}'
        self.assertEqual(article_meta_date(seed, "seed.bytedance.com"), "2026-12-14")
        self.assertIsNone(article_meta_date(seed, "example.com"))

    def test_same_vendor_changelog_and_article_stay_a_valid_single_source_record(self):
        family = {"id": "gemini-live", "name": "Gemini Live", "vendor": "Google", "category": "audio", "versions": []}
        stamp = "2026-12-22T05:00:00Z"
        base = {"modelId": "gemini-live", "official": True, "updateType": "release", "publishedAt": "2026-12-16T00:00:00Z",
                "publicationObservedAt": stamp, "summary": "", "launchModelNames": ["Gemini Live 1"],
                "launchStatement": "Released Gemini Live 1."}
        updates = [{**base, "id": "a", "sourceId": "gemini-api-changelog", "title": "Gemini Live 1",
                    "publicationDateKind": "official-changelog-entry", "url": "https://aistudio.google.com/docs/models/gemini-live-1"},
                   {**base, "id": "b", "sourceId": "google-official-feed", "title": "Pushing the frontier",
                    "publicationDateKind": "feed-published", "url": "https://blog.google/gemini-live-duplex-1/"}]
        status = {"checkedAt": stamp, "sources": [{"id": i, "checkedAt": stamp} for i in ("gemini-api-changelog", "google-official-feed")]}
        result = verify.reconcile([family], updates, list(SOURCES.values()), status, {"google": ["Google"]}, date(2026, 12, 22))
        self.assertEqual(len(result["confirmed"]), 1)
        version, = family["versions"]
        self.assertEqual(version["releaseEvidence"]["verificationMethod"], "automatic-single-official")
        self.assertTrue(verify.automatic_evidence_valid(family, version))

    def test_one_article_for_two_families_is_not_a_conflict_on_the_next_read(self):
        source = SOURCES["meta-research-blog"]
        families = [{"id": i, "name": n, "vendor": source["vendor"], "category": c, "versions": []}
                    for i, n, c in (("muse-video", "Muse Video", "video"), ("muse-image", "Muse Image", "image"))]
        def run(stamp, previous):
            rows = [{"id": f["id"], "modelId": f["id"], "sourceId": source["id"], "official": True, "updateType": "release",
                     "title": "Introducing Muse Video 2 and Muse Image 2", "summary": "", "publishedAt": "2026-12-16T00:00:00Z",
                     "url": "https://research.meta.ai/blog/muse-video2-and-image2", "publicationDateKind": "jsonld-datePublished",
                     "publicationObservedAt": stamp} for f in families]
            status = {"checkedAt": stamp, "sources": [{"id": source["id"], "checkedAt": stamp, "publicationObservations": [
                {k: r[k] for k in ("modelId", "url", "title", "publishedAt")} for r in rows]}]}
            return verify.reconcile(families, rows, [source], status, {}, date(2026, 12, 22), previous)
        first = run("2026-12-22T05:00:00Z", {})
        self.assertEqual(len(first["confirmed"]), 2)
        second = run("2026-12-22T05:30:00Z", first)
        self.assertEqual(second["proofLedgerSummary"]["quarantined"], 0)


if __name__ == "__main__":
    unittest.main()
