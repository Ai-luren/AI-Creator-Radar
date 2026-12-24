import json
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import collect_followed_accounts as c  # noqa: E402

NOW = datetime(2026, 12, 24, 4, tzinfo=timezone.utc)
CONFIG = {"minScore": 45, "accounts": [{"name": "OpenAI Developers", "handle": "OpenAIDevs"}]}


def post(n, title, at, score, handle="OpenAIDevs"):
    return {"title": title, "summary": "s", "score": score, "selected": False, "publishedAt": at, "links": {"original": f"https://x.com/{handle}/status/{n}"}}


class Followed(unittest.TestCase):
    def test_unselected_posts_are_kept_and_threads_fold(self):
        doc = {"items": [post(1, "声音生成", "2026-12-24T00:21:15.000Z", 66), post(2, "付费套餐开放", "2026-12-24T00:21:20.000Z", 63),
                         post(3, "社区作品", "2026-12-22T19:30:00.000Z", 22), post(4, "Fast 模式提速", "2026-12-21T18:30:00.000Z", 50),
                         post(5, "别人的帖子", "2026-12-24T00:21:16.000Z", 90, "someone")], "page": {}}
        out = c.refresh({}, CONFIG, NOW, lambda url: doc)
        self.assertEqual([x["title"] for x in out["items"]], ["声音生成", "Fast 模式提速"])
        self.assertEqual([x["title"] for x in out["items"][0]["more"]], ["付费套餐开放"])

    def test_reads_every_page(self):
        pages = {True: {"items": [post(2, "二", "2026-12-22T01:00:00Z", 60)], "page": {}},
                 False: {"items": [post(1, "一", "2026-12-23T01:00:00Z", 60)], "page": {"nextCursor": "n"}}}
        self.assertEqual(len(c.refresh({}, CONFIG, NOW, lambda url: pages["cursor=" in url])["items"]), 2)

    def test_failed_read_keeps_previous_rows_and_time(self):
        def broken(url):
            raise OSError("down")
        old = {"checkedAt": "2026-12-24T03:00:00+00:00", "items": [
            {"title": "旧", "handle": "OpenAIDevs", "publishedAt": "2026-12-23T01:00:00Z", "url": "u"},
            {"title": "过期", "handle": "OpenAIDevs", "publishedAt": "2026-12-10T01:00:00Z", "url": "v"}]}
        out = c.refresh(old, CONFIG, NOW, broken)
        self.assertEqual([x["title"] for x in out["items"]], ["旧"])
        self.assertEqual(out["checkedAt"], old["checkedAt"])
        self.assertTrue(out["errors"])

    def test_shipped_config_follows_openai_developers(self):
        config = json.loads((ROOT / "config/followed-accounts.json").read_text(encoding="utf-8"))
        self.assertIn("OpenAIDevs", [a["handle"] for a in config["accounts"]])


if __name__ == "__main__":
    unittest.main()
