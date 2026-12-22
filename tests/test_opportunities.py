import json
import sys
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_opportunities as b  # noqa: E402

TODAY = date(2026, 12, 20)
STUDIOS = {"schema": "feature-studios/v1", "studios": [
    {"id": "short", "name": "一键短片", "pitch": "一句话变成片。", "surfaces": ["canvas"], "focusTopics": ["ai-edit"],
     "chain": [{"modelCategories": ["video"], "modelFamilies": ["demo"]}], "competitorRefs": [{"brand": "X"}]},
    {"id": "voice", "name": "配音", "pitch": "自动配音。", "surfaces": ["mcp"], "focusTopics": [],
     "chain": [{"modelCategories": ["tts"], "modelFamilies": []}]}]}
TOPICS = {"schema": "focus-topics/v1", "topics": [{"id": "ai-edit", "label": "AI 剪辑", "keywords": ["剪辑"]}]}
MODELS = [{"id": "demo", "name": "Demo", "aliases": [], "category": "video"}, {"id": "other", "name": "Other", "aliases": [], "category": "video"}]


def releases(**extra):
    doc = {"windowEnd": "2026-12-20", "items": [
        {"publishedAt": "2026-12-19", "category": "video", "vendor": "DemoLab", "modelName": "Demo 3", "summary": "支持剪辑和 1080p。",
         "url": "https://demo.example/blog", "sourceName": "官方", "modelFamilyId": "demo", "modelVersionId": "demo-3"},
        {"publishedAt": "2026-12-01", "category": "video", "vendor": "Old", "modelName": "Old 1", "modelFamilyId": "demo"}],
        "verifiedStages": [], "pending": [], "platformIntegrations": [
            {"brand": "Renoise", "modelVersionId": "demo-3", "modelName": "Demo 3", "date": "2026-12-19", "sourceUrl": "https://renoise.example"},
            {"brand": "Higgsfield", "modelVersionId": "demo-3", "modelName": "Demo 3", "date": "2026-12-19", "sourceUrl": "https://h.example"}]}
    doc.update(extra)
    return doc


def cards(rel=None, events=()):
    return b.build_cards(rel or releases(), {"events": list(events)}, MODELS, STUDIOS, TOPICS, {"lib": "LibTV", "own": "DemoLab"}, TODAY)


class OpportunityCardTests(unittest.TestCase):
    def test_card_scores_and_signals(self):
        out = cards()
        self.assertEqual(len(out), 1)
        card = out[0]
        self.assertEqual((card["modelName"], card["verification"], card["priority"]), ("Demo 3", "verified", True))
        self.assertEqual(card["scores"], {"relevance": 3, "readiness": 3, "competitor": 3, "total": 9})
        self.assertEqual([c["brand"] for c in card["signals"]["competitors"]], ["Higgsfield"])
        self.assertEqual(card["opportunity"], "Demo 3；已接入或上线：Higgsfield；Renoise 已接入此版本")
        self.assertNotIn("idea", card)
        self.assertEqual(card["suggestion"], "可考虑：一键短片")

    def test_category_fallback_single_source_and_vendor_not_competitor(self):
        rel = releases(items=[], platformIntegrations=[], pending=[
            {"id": "p", "vendor": "DemoLab", "modelFamilyId": "other", "verificationStatus": "pending", "updateType": "release", "category": "video",
             "title": "Introducing Other 2 with sound", "url": "https://o.example/a", "publishedAt": "2026-12-18"}])
        events = [{"sourceId": "own", "featureName": "Other 2 launch", "observedAt": "2026-12-18"},
                  {"sourceId": "lib", "featureName": "Other 2 上线", "observedAt": "2026-12-18"}]
        card = cards(rel, events)[0]
        self.assertEqual((card["modelName"], card["verification"]), ("Other 2", "single-source"))
        self.assertEqual(card["readingLabel"], "官方单源·待复核")
        self.assertEqual([s["id"] for s in card["studios"]], ["short"])
        self.assertEqual([c["brand"] for c in card["signals"]["competitors"]], ["LibTV"])
        self.assertEqual(card["scores"]["readiness"], 0)

    def test_valid_summary_rules(self):
        card = dict(cards()[0], summary="Generates 1080p clips with native audio.")
        ok = {"id": card["id"], "summaryZh": "生成带原生音频的 1080p 短片。"}
        self.assertTrue(b.valid_summary(ok, card))
        for bad in (dict(ok, summaryZh="生成带原生音频的 4K 短片。"), dict(ok, summaryZh="短"),
                    dict(ok, summaryZh="建议 Renoise 做一键短片功能，生成短片"), dict(ok, summaryZh="详见 https://x.example 生成短片"),
                    dict(ok, extra=1)):
            self.assertFalse(b.valid_summary(bad, card), bad)

    def test_apply_llm_only_translates_and_caps(self):
        out = [dict(cards()[0], summary="Generates clips with native audio.")]
        cid = out[0]["id"]
        prompts = []
        status = b.apply_llm(out, {}, STUDIOS, lambda p: prompts.append(p) or [{"id": cid, "summaryZh": "生成带原生音频的短片。"}], TODAY)
        self.assertEqual((status["attempts"], status["accepted"], out[0]["summaryZh"]), (1, 1, "生成带原生音频的短片。"))
        self.assertIn("never suggest products or features", prompts[0])
        again = [dict(cards()[0], summary="Generates clips with native audio.")]
        calls = []
        b.apply_llm(again, {"cards": out, "llmStatus": status}, STUDIOS, lambda p: calls.append(p) or [], TODAY)
        self.assertEqual((again[0]["summaryZh"], calls), ("生成带原生音频的短片。", []))
        chinese = cards()
        self.assertEqual(b.apply_llm(chinese, {}, STUDIOS, lambda p: 1 / 0, TODAY)["attempts"], 0)
        capped = b.apply_llm([dict(cards()[0], summary="English only.")], {"llmStatus": {"day": "2026-12-20", "attempts": 3, "accepted": 0}}, STUDIOS, lambda p: 1 / 0, TODAY)
        self.assertEqual(capped["attempts"], 3)
        failed = b.apply_llm([dict(cards()[0], summary="English only.")], {}, STUDIOS, lambda p: 1 / 0, TODAY)
        self.assertEqual(failed["errorCode"], "ZeroDivisionError")

    def test_short_name(self):
        self.assertEqual(b.short_name("Introducing GPT-Live-1.2 with full-duplex video"), "GPT-Live-1.2")
        self.assertEqual(b.short_name("v6.1 and v6.1-wild, based on your feedback"), "v6.1 and v6.1-wild")


if __name__ == "__main__":
    unittest.main()


class CapabilityHookTests(unittest.TestCase):
    def setUp(self):
        self.doc = b.load_studios()

    def test_long_duration_audio_and_timing(self):
        row = {"modelName": "PixVerse V7", "category": "video", "modelFamilyId": "pixverse-v6",
               "summary": "长镜头可原生生成音频。60 秒连续生成仍为测试模式；支持按 0.1 秒时间戳安排镜头。"}
        hooks = b.capability_hooks(row, self.doc)
        self.assertEqual([h["id"] for h in hooks], ["long-duration", "native-audio", "shot-timing"])
        self.assertIn("测试中", hooks[0]["label"])
        self.assertEqual(b.suggestion_line(row, hooks, {"name": "一键短片"}), "可考虑：一键出一分钟视频（相关方向：一键短片）")

    def test_anime_hint_leads_with_duration(self):
        row = {"modelName": "Kling 4.5 Preview", "category": "video", "modelFamilyId": "kling", "summary": "单次可生成最长 45 秒。"}
        hooks = b.capability_hooks(row, self.doc)
        self.assertEqual((hooks[0]["id"], hooks[0]["studioId"]), ("anime", "anime-studio"))
        self.assertNotIn("sell", hooks[0])
        self.assertEqual(b.suggestion_line(row, hooks, {"name": "Anime 工作室"}), "可考虑：一键出 45 秒有声动漫（相关方向：Anime 工作室）")
        self.assertIn("Arena", hooks[0]["label"])
        self.assertTrue(hooks[0]["evidence"] and all(e["url"].startswith("https://") for e in hooks[0]["evidence"]))
        self.assertNotIn("anime", [h["id"] for h in b.capability_hooks(dict(row, modelName="Kling 3.0"), self.doc)])

    def test_feature_trend_needs_two_first_party_brands(self):
        doc = {"studios": [{"id": "agent-editing-room", "name": "Agent 剪辑台"}],
               "trends": [{"id": "code-to-video", "name": "代码成片", "pattern": "code.?to.?video|代码成片", "suggestion": "可考虑：代码成片", "studioId": "agent-editing-room"}]}
        brand_of = {"libtv-home": "LibTV", "tapnow-youtube": "TapNow", "renoise-plugin": "Renoise"}
        ev = lambda sid, name, day, claim="first-party-product-surface": {"sourceId": sid, "featureName": name, "observedAt": day + "T00:00:00Z",
                                                                         "claimType": claim, "sourceUrl": "https://x.example/" + sid}
        one = [ev("libtv-home", "代码成片", "2026-12-18"), ev("tapnow-youtube", "From Code to Video", "2026-12-15", "external-product-report")]
        self.assertEqual(b.feature_trends(b.official_records({"events": one}, {}, brand_of), doc, TODAY), [])
        two = one + [ev("tapnow-youtube", "From Code to Video", "2026-12-15", "first-party-product-video"), ev("libtv-home", "代码成片", "2026-10-01")]
        trend = b.feature_trends(b.official_records({"events": two}, {}, brand_of), doc, TODAY)[0]
        self.assertEqual((trend["brandCount"], trend["lastDay"], trend["renoiseLevel"], trend["studio"]), (2, "2026-12-18", "none", "Agent 剪辑台"))
        self.assertEqual([c["brand"] for c in trend["competitors"]], ["LibTV", "TapNow"])
        jimeng = two + [{"sourceId": "jimeng-web-changelog", "featureName": "动效工作室 · 风格模板", "claimType": "first-party-product-changelog",
                         "publisherCalendarDay": "2026-12-16", "observedAt": "2026-12-20T00:00:00Z", "sourceUrl": "https://jimeng.jianying.com/tutorials/changelog#release-2026-12-16"}]
        doc["trends"][0]["pattern"] += "|动效工作室"
        trend = b.feature_trends(b.official_records({"events": jimeng}, {}, dict(brand_of, **{"jimeng-web-changelog": "即梦"})), doc, TODAY)[0]
        self.assertEqual({c["brand"]: c["day"] for c in trend["competitors"]}["即梦"], "2026-12-16")
        with_renoise = two + [ev("renoise-plugin", "Code to video skill", "2026-12-19", "first-party-plugin-release")]
        trend = b.feature_trends(b.official_records({"events": with_renoise}, {}, brand_of), doc, TODAY)[0]
        self.assertEqual((trend["brandCount"], trend["renoiseLevel"]), (2, "feature"))

    def test_shipped_trends_config_compiles(self):
        import re as _re
        for t in b.load_studios()["trends"]:
            _re.compile(t["pattern"])
            self.assertTrue(t["suggestion"].startswith("可考虑："))

    def test_realtime_model_is_not_treated_as_sound_effects(self):
        row = {"modelName": "GPT-Live-1.2", "category": "audio", "summary": "brings full-duplex video to ChatGPT"}
        hooks = b.capability_hooks(row, self.doc)
        self.assertEqual(hooks[0]["id"], "realtime")
        self.assertIn("实时互动数字人", b.suggestion_line(row, hooks, {"name": "数字人口播"}))

    def test_short_platform_duration_and_category_fallback(self):
        self.assertEqual(b.capability_hooks({"modelName": "M", "category": "video", "summary": "平台提供 4–30 秒。"}, self.doc), [])
        music = b.capability_hooks({"modelName": "Lyria 4", "category": "music", "summary": ""}, self.doc)
        self.assertEqual((music[0]["basis"], music[0]["studioId"], music[0]["label"]), ("category", "agent-editing-room", ""))
