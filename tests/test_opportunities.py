import json
import re
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_opportunities as b  # noqa: E402

TODAY = date(2026, 12, 22)
CATALOG = {"checkedAt": "2026-12-22", "models": [{"name": "Muse Video 2", "url": "https://renoise.ai/models/m"}, {"name": "Flux 3 Video", "url": "https://renoise.ai/models/f"}],
           "plugin": [], "features": [{"name": "AI Movie Maker", "url": "https://renoise.ai/features/movie"}]}
STUDIOS = {"studios": [], "trends": [{"id": "arena", "name": "模型竞技场", "pattern": "arena|竞技场", "renoisePattern": "arena", "suggestion": "可考虑：并排对比"}]}
BRANDS = {"h": "Higgsfield", "o": "OiiOii", "r": "Runway"}


def event(source, name, day="2026-12-16"):
    return {"sourceId": source, "featureName": name, "publisherCalendarDay": day, "claimType": "first-party-product-changelog", "sourceUrl": "https://x.example/" + source}


def release(name, category="image", day="2026-12-16", summary=""):
    return {"modelName": name, "category": category, "vendor": "V", "publishedAt": day, "url": "https://v.example", "summary": summary}


class OpportunityCards(unittest.TestCase):
    def build(self, events, releases, packs=(), previous=None, today=TODAY):
        return b.build({"items": releases}, {"events": events}, CATALOG, STUDIOS, BRANDS, {"items": list(packs)}, {}, previous or {}, today)[1]

    def pack(self, **extra):
        return {"brand": "Higgsfield", "title": "7 步做短片", "url": "https://higgsfield.ai/g", "day": "2026-12-16", "scenes": ["电影短片"], "models": ["Muse Video 2"], **extra}

    def test_gap_card_cites_top_three_arena_places_only(self):
        arena = {"higgsfield_image": [{"name": "总榜", "rows": [["1", "Muse Image 2"], ["4", "FLUX 3.1 Image"]]}]}
        cards = b.build({"items": [release("Muse Image 2"), release("FLUX 3.1 Image")]}, {"events": [event("h", "Muse Image 2"), event("h", "FLUX 3.1 Image")]},
                        CATALOG, STUDIOS, BRANDS, {}, {}, {}, TODAY, arena)[1]["cards"]
        facts = {c["title"]: c["fact"] for c in cards}
        self.assertTrue(facts["Muse Image 2"].endswith("；Higgsfield 图片榜第 1"), facts)
        self.assertNotIn("榜", facts["FLUX 3.1 Image"])

    def test_each_kind_states_the_fact_and_where_renoise_stands(self):
        doc = self.build([event("h", "Muse Image 2"), event("r", "Muse Image 2"), event("h", "FLUX 3.1 Video"), event("h", "Higgsfield Arena"), event("o", "模型竞技场")],
                         [release("Muse Image 2"), release("FLUX 3.1 Video", "video"), release("Muse Video 2", "video"), release("Hy Image3.5", day="2026-12-17"),
                          release("Old Image 1", day="2026-12-01"), release("GPT-Ada", "llm")], [self.pack()])
        cards = {c["title"]: c for c in doc["cards"]}
        self.assertEqual({t: (c["kind"], c["ours"]["level"]) for t, c in cards.items()}, {
            "Muse Image 2": ("gap", "none"), "FLUX 3.1 Video": ("gap", "family"), "把 Muse Video 2 做成场景方案": ("package", "version"),
            "Hy Image3.5": ("early", "none"), "模型竞技场": ("feature", "none")})
        self.assertIn("AI Movie Maker", cards["把 Muse Video 2 做成场景方案"]["ours"]["text"])
        self.assertTrue(all(c["fact"] and c["suggestion"].startswith("可考虑：") for c in doc["cards"]))
        self.assertEqual(len(doc["picks"]), 3)
        self.assertEqual(len({c["kind"] for c in doc["cards"] if c["id"] in doc["picks"]}), 3)

    def test_packaging_seen_on_the_first_read_or_too_old_is_not_a_move(self):
        for extra in ({"baseline": True}, {"day": "2026-12-01"}, {"scenes": []}, {"models": ["Muse Image 2"]}):
            self.assertEqual(self.build([], [release("Muse Video 2", "video")], [self.pack(**extra)])["cards"], [], extra)

    def test_reviewed_official_banner_counts_as_packaging(self):
        row = {"brand": "TapNow", "title": "Animation Studio × Muse Video 2", "observedOn": "2026-12-22", "packaging": {"models": ["Muse Video 2"], "scenes": ["动漫"]}}
        def cards(url):
            app = {"events": [], "reviewedObservations": [{**row, "sourceUrl": url}]}
            return b.build({"items": [release("Muse Video 2", "video")]}, app, CATALOG, STUDIOS, BRANDS, {}, {}, {}, TODAY)[1]["cards"]
        card, = cards("https://app.tapnow.media/home/app-store")
        self.assertEqual((card["kind"], card["fact"]), ("package", "TapNow 已用它做了动漫方案"))
        self.assertEqual(cards("https://news.example/a"), [])

    def test_one_place_per_model_line_and_no_filler(self):
        doc = self.build([event("h", "FLUX 3.1 Video"), event("h", "FLUX 3.1 Image")], [release("FLUX 3.1 Video", "video"), release("FLUX 3.1 Image")])
        self.assertEqual((len(doc["cards"]), len(doc["picks"])), (2, 1))
        self.assertEqual(self.build([], [])["picks"], [])

    def test_unchanged_card_steps_back_after_three_days_until_something_new(self):
        names = ["Alpha Image 1", "Beta Image 1", "Gamma Image 1", "Delta Image 1"]
        releases = [release(n) for n in names]
        events = [event("h", n) for n in names] + [event("r", n) for n in names[:3]]
        doc = self.build(events, releases)
        first = doc["picks"]
        self.assertNotIn("model:deltaimage1", first)
        for n in (1, 2):
            doc = self.build(events, releases, previous=doc, today=TODAY + timedelta(days=n))
            self.assertEqual(set(doc["picks"]), set(first))
        doc = self.build(events, releases, previous=doc, today=TODAY + timedelta(days=3))
        self.assertEqual(doc["picks"][0], "model:deltaimage1")
        doc = self.build(events + [event("o", names[0], "2026-12-25")], releases, previous=doc, today=TODAY + timedelta(days=3))
        self.assertEqual(doc["picks"][0], "model:alphaimage1")

    def test_internal_notes_never_become_a_description(self):
        self.assertEqual(b.one_line("厂商官方发布原文的明确发布标题与结构化发布日期；第二个独立官方来源尚未出现"), "")
        self.assertEqual(b.one_line("12 月 16 日火山引擎大会公布旗舰版。"), "")
        self.assertEqual(b.one_line("支持多参考图生成和精细编辑，官方工具可试用。"), "支持多参考图生成和精细编辑，官方工具可试用")

    def test_shipped_trends_config(self):
        for t in b.load_studios()["trends"]:
            re.compile(t["pattern"])
            self.assertTrue(t["suggestion"].startswith("可考虑："))


if __name__ == "__main__":
    unittest.main()
