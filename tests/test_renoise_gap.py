import json
import sys
import unittest
import urllib.error
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_opportunities as b  # noqa: E402
import renoise_catalog as c  # noqa: E402

NOW = datetime(2026, 12, 22, 9, tzinfo=timezone(timedelta(hours=8)))
CATALOG = {"models": [{"name": n, "url": "https://renoise.ai/models/x", **extra} for n, extra in (
    ("Seedance 2.6", {}), ("Muse Video 2", {}), ("Lyria 3 Pro", {}), ("Midjourney", {"detail": "Midjourney V8.2 & V7"}),
    ("Happywan", {"detail": "HappyWan AI Video | HappyWan Prime"}), ("PixVerse V7", {"firstSeen": "2026-12-20"}))],
    "plugin": [{"name": "eleven-dubbing-v1", "url": "https://github.com/x"}],
    "features": [{"name": "AI Short Drama Generator", "url": "https://renoise.ai/features/ai-short-drama-generator"}]}


def page(kind, names):
    rows = [{"name": n, "url": "https://renoise.ai/%s/%d" % (kind, i)} for i, n in enumerate(names)]
    return '<script type="application/ld+json">' + json.dumps({"mainEntity": {"itemListElement": rows}}) + "</script>"


class NameMatching(unittest.TestCase):
    def test_versions_and_variants_are_not_mixed_up(self):
        yes = [("Seedance 2.6", "Seedance 2.6 and 2.6 Flash Are Live"), ("Seedance 2.6 Flash", "Seedance 2.6 and 2.6 Flash Are Live"),
               ("Midjourney V9", "Midjourney v9"), ("Muse Image 2", "Muse Video 2 & Muse Image 2"), ("Suno v6.1", "Suno V6.1 is here"),
               ("Kling 4.5 Preview", "Kling 4.5 on Runway Dev"), ("MAGI-2", "Magi 2"), ("HappyWan", "Meet HappyWan on Higgsfield")]
        no = [("Seedance 2.6", "Seedance 2.6 Flash is now live"), ("Muse Image 2", "Muse Video 2 on Runway Dev"),
              ("Suno v6.1", "suno-v6"), ("Seedance 2.6", "Seedance 2.5"), ("HappyWan Prime", "HappyWan on Runway Dev"),
              ("FLUX 3.1 Image", "FLUX 3.1 Video")]
        for name, text in yes:
            self.assertTrue(c.mentions(name, text), (name, text))
        for name, text in no:
            self.assertFalse(c.mentions(name, text), (name, text))

    def test_level_against_the_public_catalog(self):
        want = {"Seedance 2.6": "version", "Muse Video 2": "version", "Muse Image 2": "none", "Lyria 4": "family", "Midjourney V9": "family",
                "Niji 8": "family", "HappyWan Prime": "version", "Eleven Dubbing v2.5": "family", "Mirelo SFX 2.1": "none"}
        self.assertEqual({n: c.find_model(CATALOG, n)[0] for n in want}, want)


class CatalogRefresh(unittest.TestCase):
    def test_failed_page_keeps_last_copy_and_new_entries_are_dated(self):
        names = ["Model %d" % i for i in range(1, 20)]
        def get(extra=(), broken=False):
            def read(url):
                if broken:
                    raise OSError("timeout")
                if url.endswith("/models"):
                    return page("models", names + list(extra))
                if url.endswith("/features"):
                    return page("features", ["Feature %d" % i for i in range(40)])
                if "sitemap" in url:
                    return "".join("<url><loc>https://renoise.ai/guides/g-%d</loc><lastmod>2026-12-01</lastmod></url>" % i for i in range(70))
                if "code-built" in url:
                    raise urllib.error.HTTPError(url, 404, "gone", {}, None)
                return " ".join("`demo-%d.0`" % i for i in range(9))
            return read
        first = c.refresh({}, NOW, get())
        self.assertEqual((len(first["models"]), first["errors"], first["models"][0]["firstSeen"]), (19, [], None))
        self.assertNotIn("code-built", json.dumps(first["features"]))
        second = c.refresh(first, NOW, get(["Model 99"]))
        self.assertEqual([m["name"] for m in second["models"] if m["firstSeen"]], ["Model 99"])
        third = c.refresh(second, NOW, get(broken=True))
        self.assertEqual((third["models"], len(third["errors"])), (second["models"], 4))
        self.assertEqual(third["pages"], second["pages"])

    def test_pages_are_read_once_until_their_date_changes(self):
        reads, day = [], ["2026-12-01"]
        def read(url):
            if "sitemap" in url:
                return "<url><loc>https://renoise.ai/guides/ads</loc><lastmod>%s</lastmod></url><url><loc>https://renoise.ai/de/guides/ads</loc></url><url><loc>https://renoise.ai/blog/author/x</loc></url>" % day[0]
            reads.append(url)
            return '<title>Ads</title><nav><h2>Menu Kling 9</h2></nav><main><h1>Ads with <b>Muse Video 2</b></h1><p>Kling 9</p></main>'
        first = c.site_pages([], read, "2026-12-22")
        self.assertEqual([(p["kind"], p["text"]) for p in first], [("指南", "Ads | Ads with Muse Video 2")])
        self.assertEqual(c.site_pages(first, read, "2026-12-23"), first)
        self.assertEqual(len(reads), 1)
        day[0] = "2026-12-23"
        c.site_pages(first, read, "2026-12-23")
        self.assertEqual(len(reads), 2)


class GapTable(unittest.TestCase):
    def setUp(self):
        first = {"claimType": "first-party-product-changelog", "sourceUrl": "https://x.example/a"}
        self.app = {"events": [
            {**first, "sourceId": "h", "featureName": "Muse Video 2 & Muse Image 2", "publisherCalendarDay": "2026-12-16"},
            {**first, "sourceId": "p", "featureName": "PixVerse V7", "publisherCalendarDay": "2026-12-15"},
            {**first, "sourceId": "h", "featureName": "PixVerse V7", "publisherCalendarDay": "2026-12-15"},
            {"claimType": "external-product-report", "sourceId": "h", "sourceUrl": "https://n.example", "featureName": "Lyria 4", "observedAt": "2026-12-18"},
            {**first, "sourceId": "h", "featureName": "Short Drama", "observedAt": "2026-12-18T01:00:00Z"},
            {**first, "sourceId": "l", "featureName": "短剧工作室", "observedAt": "2026-12-18T01:00:00Z"}]}
        self.brands = {"h": "Higgsfield", "p": "PixVerse", "l": "LibTV"}
        self.releases = {"items": [{"modelName": n, "category": k, "vendor": v, "modelFamilyId": f, "publishedAt": "2026-12-15", "url": "https://v.example"}
                                   for n, k, v, f in (("Muse Image 2", "image", "Meta", "muse-image"), ("PixVerse V7", "video", "PixVerse", "pixverse"),
                                                      ("Lyria 4", "music", "Google", "lyria"), ("Gemini 4 Live", "audio", "Google", "gemini-live"),
                                                      ("GPT-Ada", "llm", "OpenAI", "gpt"))]}
        self.records = b.official_records(self.app, self.releases, self.brands)

    def test_rows(self):
        rows = {r["name"]: r for r in b.model_gaps(self.releases, CATALOG, self.records, date(2026, 12, 22))}
        self.assertEqual(set(rows), {"Muse Image 2", "PixVerse V7", "Lyria 4"})
        self.assertEqual((rows["Muse Image 2"]["renoise"]["level"], rows["Muse Image 2"]["behindDays"]), ("none", 6))
        self.assertEqual([x["brand"] for x in rows["PixVerse V7"]["competitors"]], ["Higgsfield"])
        self.assertEqual(rows["PixVerse V7"]["lagDays"], 5)
        self.assertEqual(rows["Lyria 4"]["competitors"], [])

    def test_plugin_note_proves_presence_but_not_a_date(self):
        note = {"brand": "Renoise", "title": "Agent 1.39 · Muse Image 2 is the default", "url": "https://github.com/x", "day": "2026-12-20", "observed": False}
        status = b.renoise_status(CATALOG, [note], "Muse Image 2")
        self.assertEqual((status["level"], "day" in status), ("version", False))
        gone = dict(note, title="Agent 1.40 · drop Muse Image 2")
        self.assertEqual(b.renoise_status(CATALOG, [gone], "Muse Image 2")["level"], "none")

    def test_feature_page(self):
        trends = {"trends": [{"id": "d", "name": "短剧", "pattern": "short drama|短剧", "renoisePattern": "short drama"}]}
        row, = b.feature_gaps(self.records, CATALOG, trends, date(2026, 12, 22))
        self.assertEqual((len(row["competitors"]), row["renoise"]["level"]), (2, "page"))
        self.assertEqual(b.feature_gaps(self.records, {}, trends, date(2026, 12, 22))[0]["renoise"]["level"], "none")

    def test_feature_cards_and_gap_table_list_the_same_brands(self):
        """Reported 2026-12-22: the arena trend card missed LibTV, known only from a reviewed observation."""
        event = {"claimType": "first-party-product-surface", "observedAt": "2026-12-18T01:00:00Z", "sourceUrl": "https://www.oiioii.ai/"}
        app = {"events": [{**event, "sourceId": "o", "featureName": "模型竞技场入口"}, {**event, "sourceId": "h", "featureName": "Higgsfield Arena"}],
               "reviewedObservations": [
                   {"brand": "LibTV", "title": "LibTV Arena 视频模型竞技场已开放", "sourceUrl": "https://www.libtv.com/arena", "observedOn": "2026-12-18"},
                   {"brand": "Flova", "title": "Flova 竞技场", "sourceUrl": "https://m.sohu.com/a/1", "observedOn": "2026-12-18"}]}
        records = b.official_records(app, {}, {"o": "OiiOii", "h": "Higgsfield"})
        doc = b.load_studios()
        gap = next(t for t in b.feature_gaps(records, CATALOG, doc, date(2026, 12, 22)) if t["id"] == "model-arena")
        card, = b.feature_cards([gap], doc, date(2026, 12, 22))
        brands = {"OiiOii", "Higgsfield", "LibTV"}
        self.assertEqual({x["brand"] for x in card["evidence"]}, brands)
        self.assertEqual({x["brand"] for x in gap["competitors"]}, brands)

    def test_desktop_trend_finds_every_wording_and_our_own_page(self):
        titles = {"LibTV": "LibTV 桌面端上线", "即梦": "即梦全新推出 PC 客户端", "Flova": "Koda for Desktop is here!", "Vidu": "桌面壁纸模板"}
        records = [{"brand": k, "title": v, "url": "https://x.example", "day": "2026-12-20", "observed": False} for k, v in titles.items()]
        catalog = {"features": [{"name": name, "url": "https://renoise.ai" + path} for name, path in c.SITE_FEATURES]}
        row = next(t for t in b.feature_gaps(records, catalog, b.load_studios(), date(2026, 12, 22)) if t["id"] == "desktop-app")
        self.assertEqual({x["brand"] for x in row["competitors"]}, {"LibTV", "即梦", "Flova"})
        self.assertEqual(row["renoise"]["level"], "page")


if __name__ == "__main__":
    unittest.main()
