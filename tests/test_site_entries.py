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
        self.assertEqual([x["title"] for x in self.run_page(state, opened, "2026-12-22")], ["模型竞技场 · 图片 已开放"])

    def test_moves_and_redesigns_are_not_launches(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        self.run_page(state, BASE + [(["画布"], "/new-canvas")], "2026-12-21")
        self.assertEqual(state["pending"], {})
        redesign = BASE + [(["Entry %s" % chr(65 + i)], "/e%d" % i) for i in range(m.BURST + 1)]
        self.assertEqual(self.run_page(state, redesign, "2026-12-22"), [])
        self.assertEqual(self.run_page(state, redesign, "2026-12-23"), [])

    def test_models_read_as_model_integrations(self):
        state = {}
        self.run_page(state, BASE, "2026-12-20")
        new = BASE + [(["Kling 5.0"], "/models/kling-5")]
        self.run_page(state, new, "2026-12-21")
        item = self.run_page(state, new, "2026-12-21")[0]
        self.assertEqual((item["title"], item["kind"]), ("Kling 5.0", "模型接入"))


if __name__ == "__main__":
    unittest.main()
