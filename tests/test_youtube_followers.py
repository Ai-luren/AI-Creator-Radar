import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import collect_youtube_followers as y  # noqa: E402

URL = "https://www.youtube.com/@Kling_ai"


def page(header='776 thousand subscribers, 491 videos', own="775K", handle="Kling_ai"):
    return ('{"vanityChannelUrl":"http://www.youtube.com/@%s"} {"content":"\\u200e\\u2068@flo.motion\\u2069 • \\u2068137K subscribers\\u2069"}'
            ' {"content":"\\u200e\\u2068@Kling_ai\\u2069 • \\u2068%s subscribers\\u2069"} {"accessibilityLabel":"%s"}' % (handle, own, header))


class YoutubeFollowers(unittest.TestCase):
    def test_reads_the_channel_itself_not_a_recommended_one(self):
        self.assertEqual(y.subscribers(page(), URL), 776000)
        self.assertEqual(y.subscribers(page("34 subscribers, 60 videos", "34"), URL), 34)
        self.assertEqual(y.subscribers(page("1.77 million subscribers, 1,204 videos", "1.77M"), URL), 1770000)
        self.assertIsNone(y.subscribers(page("137 thousand subscribers, 4 videos"), URL), "disagrees with its own listing")
        self.assertIsNone(y.subscribers(page(handle="Someone"), URL), "another channel's page")
        self.assertIsNone(y.subscribers("<html>Before you continue</html>", URL))

    def test_once_a_day_and_failures_keep_the_last_count(self):
        def account(n, **extra):
            return {"platform": "YouTube", "status": "verified", "url": "https://www.youtube.com/@" + n, **extra}
        accounts = {"brands": [{"accounts": [account("Kling_ai"), account("b"), account("c"), account("d", status="review"), account("e", platform="X")]}]}
        old = {"followers": 5, "followersDisplay": "5", "day": "2026-12-21"}
        asked = []

        def get(url):
            asked.append(url)
            if url.endswith("@b"):
                raise y.Blocked("HTTP 429")
            return page()
        items, failed = y.collect(accounts, {accounts["brands"][0]["accounts"][1]["url"]: old}, "2026-12-22", get, 0)
        self.assertEqual(items[URL], {"followers": 776000, "followersDisplay": "77.6万", "day": "2026-12-22"})
        self.assertEqual(items["https://www.youtube.com/@b"], old)
        self.assertEqual((len(asked), len(failed)), (2, 1), "a block stops the run")
        y.collect(accounts, items, "2026-12-22", get, 0)
        self.assertEqual(asked.count(URL), 1)


if __name__ == "__main__":
    unittest.main()
