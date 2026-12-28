import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import collect_site_entries as m  # noqa: E402

HOME = "https://app.tapnow.ai/home/challenge?section=models"
BASE = [(["画布"], "/canvas"), (["NEW", "Muse Image 2.0"], "/zh/models/muse-image-2-0"), (["图片", "即将上线"], ""),
        (["竞技场"], "/home/challenge")]


class CleanTest(unittest.TestCase):
    def test_badges_language_and_tracking_do_not_make_a_new_entry(self):
        a = m.clean([(["Muse Image 2.0", "NEW"], "/zh/models/muse-image-2-0?utm_source=x")], HOME)
        b = m.clean([(["Muse Image 2.0"], "/models/muse-image-2-0")], HOME)
        self.assertEqual(list(a), list(b))
        self.assertEqual(a[list(a)[0]]["label"], "Muse Image 2.0")

    def test_account_promotion_and_contest_entries_are_dropped(self):
        raw = [([t], "") for t in ("注册/登录", "获取至高 69% 立减", "代码成片创作挑战赛", "定价", "Download")]
        self.assertEqual(m.clean(raw + [(["新文章"], "/blog/x")], HOME), {})


class AbsorbTest(unittest.TestCase):
    def setUp(self):
        self.runs = 0

    def run_page(self, state, raw, day, run=None):
        self.runs += 1
        return m.absorb("TapNow", "模型竞技场", HOME, m.clean(raw, HOME), state, day, run or self.runs)

    def test_first_reading_is_only_a_baseline(self):
        state = {}
        self.assertEqual(self.run_page(state, BASE, "2026-12-20"), [])
        self.assertEqual(self.run_page(state, BASE, "2026-12-21"), [])

    def test_new_entry_needs_two_runs_and_keeps_its_first_day(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        new = BASE + [(["模型测评"], "/home/challenge?section=models")]
        self.assertEqual(self.run_page(state, new, "2026-12-21"), [])
        items = self.run_page(state, new, "2026-12-22")
        self.assertEqual([(x["title"], x["observedOn"]) for x in items], [("官网新入口：模型竞技场 · 模型测评", "2026-12-21")])
        self.assertEqual(self.run_page(state, new, "2026-12-23"), [])

    def test_two_pages_of_one_run_count_once(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        new = BASE + [(["模型测评"], "/arena")]
        self.assertEqual(self.run_page(state, new, "2026-12-21", "a"), [])
        self.assertEqual(self.run_page(state, new, "2026-12-21", "a"), [])
        self.assertEqual(len(self.run_page(state, new, "2026-12-21", "b")), 1)

    def test_an_entry_seen_once_is_forgotten(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        self.run_page(state, BASE + [(["闪现"], "/flash")], "2026-12-21")
        self.run_page(state, BASE, "2026-12-22")
        self.assertEqual(state["pending"], {})

    def test_coming_soon_that_opens_is_reported(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        opened = [r for r in BASE if r[0][0] != "图片"] + [(["图片"], "")]
        self.run_page(state, opened, "2026-12-21")
        self.assertEqual([x["title"] for x in self.run_page(state, opened, "2026-12-22")], ["模型竞技场上线图片榜"])

    def test_moves_and_redesigns_are_not_launches(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        self.run_page(state, BASE + [(["画布"], "/new-canvas")], "2026-12-21")
        self.assertEqual(state["pending"], {})
        redesign = BASE + [(["Entry %s" % chr(65 + i)], "/e%d" % i) for i in range(m.BURST + 1)]
        self.assertEqual(self.run_page(state, redesign, "2026-12-22"), [])
        self.assertEqual(self.run_page(state, redesign, "2026-12-23"), [])

    def twice(self, state, raw):
        return self.run_page(state, raw, "2026-12-21") + self.run_page(state, raw, "2026-12-22")

    def test_a_renamed_menu_and_its_category_headings_are_not_launches(self):
        state = {}
        self.run_page(state, BASE + [(["模型广场"], "")], "2026-12-20")
        menu = [(["功能与模型"], ""), (["功能与模型"], "/pc/features")]
        menu += [([t], "/pc/features?cat=%d" % i) for i, t in enumerate(("创作与成片", "剪辑与字幕", "音频与配音"))]
        self.assertEqual(self.twice(state, BASE + menu), [])

    def test_a_replacement_that_brings_a_product_is_still_reported(self):
        state = {}
        self.run_page(state, BASE + [(["短片"], ""), (["视频增强"], ""), (["Kling 4.5"], "")], "2026-12-20")
        items = self.twice(state, BASE + [(["短片工作室"], ""), (["视频翻译"], ""), (["Kling 5.0"], "")])
        self.assertEqual([x["title"].split(" · ")[-1] for x in items], ["短片工作室", "视频翻译", "Kling 5.0"])

    def test_plain_words_are_dropped_and_one_name_is_reported_once(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        items = self.twice(state, BASE + [(["项目"], ""), (["模型测评"], ""), (["模型测评"], "/evaluate")])
        self.assertEqual([x["title"] for x in items], ["官网新入口：模型竞技场 · 模型测评"])
        self.assertEqual(self.twice(state, BASE + [(["模型测评"], ""), (["模型测评"], "/evaluate")]), [])

    def test_records_published_by_mistake_are_withdrawn(self):
        rows = [{"brand": "剪映", "title": "官网新入口：功能与模型"}, {"brand": "OiiOii", "title": "官网新入口：项目"},
                {"brand": "OiiOii", "title": "官网新入口：模型测评"}, {"brand": "剪映", "title": "Kling 5.0"}]
        self.assertEqual([m.published(x) for x in rows], [False, False, True, True])

    def test_small_tools_of_one_day_become_one_item_and_stay_one(self):
        def new(label, brand="Flova", day="2026-12-25"):
            return {"brand": brand, "title": m.NEW + label, "observedOn": day, "kind": "产品 / 功能", "sourceUrl": "https://example.com/" + brand}
        rows = [new("Fight Generator"), new("Video to Anime"), new("Audio Remover"), new("模型竞技场"), new("风格实验室"),
                {**new("x"), "title": "Kling 5.0", "kind": "模型接入"}, new("动画梦"), new("Lyric Video", day="2026-12-26"), new("画面修复", "OiiOii")]
        once = m.together(rows)
        merged = [x for x in once if x.get("tools")]
        self.assertEqual([(x["title"], x["note"]) for x in merged],
                         [("官网新增 4 个小工具：Fight Generator 等", "Fight Generator、Video to Anime、Audio Remover、动画梦")])
        self.assertEqual({x["title"] for x in once} - {merged[0]["title"]},
                         {m.NEW + x for x in ("模型竞技场", "风格实验室", "Lyric Video", "画面修复")} | {"Kling 5.0"})
        self.assertEqual(m.together(once), once)
        later = [x for x in m.together(once + [new("Santa Video"), new("Audio Remover")]) if x.get("tools")]
        self.assertEqual([x["title"] for x in later], ["官网新增 5 个小工具：Fight Generator 等"])

    def test_an_image_board_in_an_arena_is_news_even_when_the_word_is_known(self):
        url, tabs = "https://a.example/arena", [(["总榜"], ""), (["文生视频榜"], "")]
        for label in ("图片", "图片榜", "文生图榜"):
            state = {}
            m.absorb("A", "", "https://a.example/", m.clean([([label], ""), (["项目"], "")], url), state, "2026-12-28", "a")
            m.absorb("A", "模型竞技场", url, m.clean(tabs, url), state, "2026-12-28", "a")
            now = m.clean(tabs + [([label], "")], url)
            self.assertEqual(m.absorb("A", "模型竞技场", url, now, state, "2026-12-29", "b"), [])
            items = m.absorb("A", "模型竞技场", url, now, state, "2026-12-29", "c")
            self.assertEqual([x["title"] for x in items], ["模型竞技场上线图片榜"], label)
            self.assertTrue(m.published(items[0]))
            self.assertEqual(m.absorb("A", "模型竞技场", url, now, state, "2026-12-30", "d"), [])

    def test_new_arena_categories_of_one_day_become_one_item(self):
        def new(label, day="2026-12-28"):
            return {"brand": "A", "title": m.ARENA + label, "observedOn": day, "kind": "产品 / 功能", "sourceUrl": "https://a.example/arena"}
        once = m.together([new("总榜"), new("电影"), new("动画"), new("某个新榜", "2026-12-20")])
        self.assertEqual([(x["title"], x.get("note")) for x in once],
                         [("模型竞技场新增 2 个分类：电影 等", "电影、动画"), (m.ARENA + "某个新榜", None)])
        self.assertEqual(m.together(once), once)
        later = [x for x in m.together(once + [new("短剧"), new("电影")]) if x.get("categories")]
        self.assertEqual([x["note"] for x in later], ["电影、动画、短剧"])
        self.assertFalse(m.published({"brand": "A", "title": m.NEW + "Valentine Photo Prompt"}))

    def test_desktop_downloads_are_read_and_existing_ones_are_a_baseline(self):
        menu = [(["下载桌面端"], "/download"), (["Get desktop app"], "/desktop"), (["下载"], "/download/app"), (["桌面端优惠"], "/x")]
        entries = m.clean(menu, "https://a.example/")
        self.assertEqual({v["label"] for v in entries.values()}, {"下载桌面端", "Get desktop app"})
        # The page was already watched before desktop entries were read: what is there now is not news.
        state = {"pages": {"https://a.example/": "2026-12-01"}}
        for run in "ab":
            self.assertEqual(m.absorb("A", "", "https://a.example/", entries, state, "2026-12-28", run), [])
        later = {**entries, **m.clean([(["PC 客户端"], "/pc")], "https://a.example/")}
        self.assertEqual(m.absorb("A", "", "https://a.example/", later, state, "2026-12-29", "c"), [])
        self.assertEqual([x["title"] for x in m.absorb("A", "", "https://a.example/", later, state, "2026-12-29", "d")], ["官网新入口：PC 客户端"])

    def test_models_read_as_model_integrations(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        new = BASE + [(["Kling 5.0"], "/models/kling-5")]
        self.run_page(state, new, "2026-12-21")
        item = self.run_page(state, new, "2026-12-21")[0]
        self.assertEqual((item["title"], item["kind"]), ("Kling 5.0", "模型接入"))


if __name__ == "__main__":
    unittest.main()
