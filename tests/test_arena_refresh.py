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


class SyncTest(unittest.TestCase):
    def test_moved_board_keeps_data_and_new_board_is_seeded(self):
        data = {"higgsfield": [
            {"name": "数字人", "url": "https://higgsfield.ai/zh/arena?board=video&case=talking+avatars", "gone": 1,
             "date": "2026-12-21", "cols": COLS, "rows": [["1", "A", "1000", "50%", "1"]]},
            {"name": "再创作", "url": "https://higgsfield.ai/zh/arena?board=video&case=remixing", "date": "2026-12-18",
             "cols": COLS, "rows": []}]}
        m.sync_higgsfield(data)
        names = [b["name"] for b in data["higgsfield"]]
        self.assertEqual(names[:len(m.HIGGSFIELD_VIDEO)], [n for n, _ in m.HIGGSFIELD_VIDEO])
        self.assertEqual(names[-1], "再创作", "unlisted boards wait for the retired check")
        moved = next(b for b in data["higgsfield"] if b["name"] == "数字人")
        self.assertTrue(moved["url"].endswith("case=marketing&kind=talking+avatars"))
        self.assertNotIn("gone", moved)
        self.assertEqual(moved["rows"][0][1], "A")


if __name__ == "__main__":
    unittest.main()
