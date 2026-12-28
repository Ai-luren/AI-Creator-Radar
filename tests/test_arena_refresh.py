import sys
import types
import unittest
from pathlib import Path

stub = types.ModuleType("playwright.sync_api")
stub.sync_playwright = None
stub.Error = Exception
sys.modules.setdefault("playwright", types.ModuleType("playwright"))
sys.modules.setdefault("playwright.sync_api", stub)
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_arena_boards as m  # noqa: E402

COLS = ["#", "模型", "评分", "胜率", "投票"]
BOARD = {"cols": COLS, "rows": []}


class NormalizeTest(unittest.TestCase):
    def test_calibrating_models_keep_the_board(self):
        rows = m.normalize([COLS,
                            ["1", "Happy Wan", "1168\n±45\n上下浮动 45", "74.5%", "833"],
                            ["2", "Seedance 2.5", "1130\n±46", "68.4%", "783"],
                            ["", "Kling 4.5 Preview\n新", "", "", ""],
                            ["3", "MAGI-2", "974\n±40", "50.1%", "921"]], BOARD, "higgsfield")
        self.assertEqual([r[0] for r in rows], ["1", "2", "—", "3"])
        self.assertEqual(rows[2], ["—", "Kling 4.5 Preview", "校准中", "—", "—"])

    def test_fully_calibrating_board_is_kept(self):
        rows = m.normalize([COLS] + [["", n, "", "", ""] for n in ("A", "B", "C")], BOARD, "higgsfield")
        self.assertTrue(all(r[2] == "校准中" for r in rows))

    def test_blank_rows_stay_invalid_elsewhere(self):
        with self.assertRaises(ValueError):
            m.normalize([COLS, ["1", "A", "1000", "50%", "1"], ["", "B", "", "", ""],
                         ["2", "C", "990", "49%", "1"]], BOARD, "libtv")


class RankHistoryTest(unittest.TestCase):
    @staticmethod
    def rows(*names):
        return [[str(i), n, "1000", "50%", "1"] for i, n in enumerate(names, 1)]

    def test_only_changes_are_kept_and_a_week_back_stays_known(self):
        board = {}
        for day, names in (("2030-01-01", "AB"), ("2030-01-02", "AB"), ("2030-01-03", "BA"), ("2030-01-09", "BA")):
            m.record_ranks(board, day, self.rows(*names))
        self.assertEqual([h["date"] for h in board["history"]], ["2030-01-01", "2030-01-03"])
        m.record_ranks(board, "2030-01-10", self.rows(*"BAC"))
        self.assertEqual([h["date"] for h in board["history"]], ["2030-01-03", "2030-01-10"])

    def test_a_second_reading_on_one_day_replaces_the_first(self):
        board = {}
        m.record_ranks(board, "2030-01-01", self.rows(*"AB"))
        m.record_ranks(board, "2030-01-01", self.rows(*"BA"))
        self.assertEqual(board["history"], [{"date": "2030-01-01", "ranks": {"B": "1", "A": "2"}}])

    def test_marks_are_not_part_of_the_model_name(self):
        self.assertEqual({m.model_name(x) for x in ("K 1", "K 1\n仅 T2V", "新\nK 1", "K 1 · 仅文生视频")}, {"K 1"})

    def test_backfill_uses_saved_versions_once(self):
        saved = [{"x": [{"name": "总榜", "date": d, "rows": self.rows(*n)}]} for d, n in (("2030-01-01", "AB"), ("2030-01-02", "BA"))]
        kept = [{"date": "2030-01-02", "ranks": {"Z": "1"}}]
        data = {"x": [{"name": "总榜"}, {"name": "新榜"}], "y": [{"name": "总榜", "history": list(kept)}]}
        m.backfill_ranks(data, saved)
        self.assertEqual([h["date"] for h in data["x"][0]["history"]], ["2030-01-01", "2030-01-02"])
        self.assertNotIn("history", data["x"][1])
        self.assertEqual(data["y"][0]["history"], kept)


class TapNowTest(unittest.TestCase):
    BOARD = {"cols": ["#", "模型", "分数", "胜率", "票数"], "rows": []}

    def test_daily_change_is_not_part_of_the_score(self):
        rows = m.normalize_tapnow([["1", "HappyWan", "1106+1", "62.3%", "13,740"],
                                   ["2", "Kling 4.5 Preview", "987", "21.6%", "930"],
                                   ["3", "PixVerse V7", "907-2", "15.6%", "2,325"]], self.BOARD)
        self.assertEqual([r[2] for r in rows], ["1106", "987", "907"])

    def test_short_or_disordered_boards_are_rejected(self):
        good = [["1", "A", "1100", "60%", "9"], ["2", "B", "1000", "50%", "9"], ["3", "C", "900", "40%", "9"]]
        for bad in (good[:2], [good[0], good[2], good[1]], good[:2] + [["3", "C", "1050", "40%", "9"]]):
            with self.assertRaises(ValueError):
                m.normalize_tapnow(bad, self.BOARD)

    def test_a_category_may_hold_two_models(self):
        board = {**self.BOARD, "name": "电影"}
        rows = [["1", "A", "1054", "65.1%", "9"], ["2", "B", "946", "34.9%", "9"]]
        self.assertEqual(m.normalize_tapnow(rows, board), rows)
        with self.assertRaises(ValueError):
            m.normalize_tapnow(rows[:1], board)


class SyncTest(unittest.TestCase):
    def test_tapnow_follows_the_current_categories(self):
        rows = [["1", "A", "1000", "50%", "1"]]
        data = {"tapnow": [{"name": "总榜", "url": m.TAPNOW_URL, "date": "2026-12-27", "cols": COLS, "rows": rows, "history": [1]},
                           {"name": "旧分类", "url": m.TAPNOW_URL, "date": "2026-12-27", "cols": COLS, "rows": rows}]}
        m.sync_tapnow(data)
        self.assertEqual([b["name"] for b in data["tapnow"]], [n for n, _ in m.TAPNOW])
        self.assertEqual((data["tapnow"][0]["rows"], data["tapnow"][0]["history"]), (rows, [1]))
        self.assertTrue(all(b["url"].startswith(m.TAPNOW_URL) and not b["rows"] for b in data["tapnow"][1:]))
        self.assertEqual(len({b["url"] for b in data["tapnow"]}), len(m.TAPNOW))

    def test_moved_board_keeps_data_and_new_board_is_seeded(self):
        data = {"higgsfield": [
            {"name": "数字人", "url": "https://higgsfield.ai/zh/arena?board=video&case=marketing&kind=talking+avatars", "gone": 2,
             "date": "2026-12-21", "cols": COLS, "rows": [["1", "A", "1000", "50%", "1"]]},
            {"name": "再创作", "url": "https://higgsfield.ai/zh/arena?board=video&case=remixing", "date": "2026-12-18",
             "cols": COLS, "rows": []}]}
        m.sync_higgsfield(data)
        names = [b["name"] for b in data["higgsfield"]]
        self.assertEqual(names[:len(m.HIGGSFIELD_VIDEO)], [n for n, _ in m.HIGGSFIELD_VIDEO])
        self.assertEqual(names[-1], "再创作", "unlisted boards wait for the retired check")
        moved = next(b for b in data["higgsfield"] if b["name"] == "数字人")
        self.assertTrue(moved["url"].endswith("board=video&case=talking+avatars"))
        self.assertNotIn("gone", moved)
        self.assertEqual(moved["rows"][0][1], "A")



class FakePage:
    """A page with one table; clicking the image tab swaps it."""
    def __init__(self, tab, video, image):
        self.tab, self.table, self.image, self.role = tab, video, image, None
        self.first = self

    def goto(self, *a, **k): pass
    def wait_for(self, **k): pass
    def wait_for_timeout(self, ms): pass
    def locator(self, name): return self
    def get_by_role(self, role): self.role = role; return self
    def filter(self, has_text): self.hit = self.role == "tab" and bool(has_text.search(self.tab)); return self
    def count(self): return int(self.hit)
    def nth(self, i): return self
    def is_visible(self): return True
    def is_enabled(self): return True
    def click(self): self.table = self.image
    def evaluate(self, script, **k): return self.table if script == m.TABLE else False


class ImageBoardTest(unittest.TestCase):
    HEAD = ["#", "模型", "总分", "胜率", "刊例价"]
    VIDEO = [HEAD, ["1", "V1", "1100", "60%", "1 元/秒"], ["2", "V2", "1000", "50%", "1 元/秒"], ["3", "V3", "900", "40%", "1 元/秒"]]
    IMAGE = [HEAD, ["1", "I1", "1100", "60%", "0.2 元/张"], ["2", "I2", "1000", "50%", "0.2 元/张"], ["3", "I3", "900", "40%", "0.2 元/张"]]

    def read(self, tab, image):
        return m.read_image_board(FakePage(tab, self.VIDEO, image), "libtv", [{"rows": self.VIDEO[1:]}])

    def test_an_image_board_is_read_once_it_opens(self):
        for closed in ("文生视频榜", "图片 即将上线", "图生视频榜"):
            self.assertIsNone(self.read(closed, self.IMAGE), closed)
        for tab in ("图片", "图片榜", "文生图榜"):
            self.assertEqual(self.read(tab, self.IMAGE)["rows"], self.IMAGE[1:], tab)

    def test_a_video_or_unknown_table_is_never_saved_as_the_image_board(self):
        for table in (self.VIDEO, [["模型", "价格"], ["I1", "1"]], []):
            with self.assertRaises(ValueError):
                self.read("图片榜", table)


if __name__ == "__main__":
    unittest.main()
