import json
import sys
import unittest
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import collect_launch_films as c  # noqa: E402

TODAY = date(2030, 5, 10)
NOW = datetime(2030, 5, 10, 4, tzinfo=timezone.utc)
LIBRARY = [{"id": "kling", "category": "video", "vendor": "快手", "versions": [{"id": "a", "name": "Kling 3.0"}, {"id": "b", "name": "Kling 4.5 Preview"}]},
           {"id": "seedance", "category": "video", "vendor": "字节跳动", "versions": [{"id": "c", "name": "Seedance 2.6"}]},
           {"id": "happywan", "category": "video", "vendor": "阿里巴巴", "versions": [{"id": "d", "name": "HappyWan"}]}]
MAKERS = {"kling": "可灵", "seedance": "即梦"}
CHANNEL = "UC" + "x" * 22


def feed(*rows):
    entry = "".join(f'<entry><yt:videoId>{v}</yt:videoId><yt:channelId>{CHANNEL}</yt:channelId><title>{t}</title>'
                    f'<link href="https://www.youtube.com/watch?v={v}"/><published>{d}T05:00:00+00:00</published>'
                    f'<media:group><media:description>{a}</media:description></media:group></entry>' for v, t, d, a in rows)
    return ('<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" '
            f'xmlns:media="http://search.yahoo.com/mrss/">{entry}</feed>').encode()


def names(rows):
    return [x["modelName"] for x in rows]


class Sightings(unittest.TestCase):
    def sight(self, *seen, previous=(), library=LIBRARY):
        return c.sight([(t, b, "https://e.com/" + b, "2030-05-09", listed) for t, b, listed in seen], library, MAKERS, list(previous), TODAY)

    def test_any_next_version_on_a_competitors_menu_is_news_at_once(self):
        rows = self.sight(("Kling 5.0", "Higgsfield", True), ("Seedance 3.0", "LibTV", True), ("HappyWan 2.0", "LibTV", True))
        self.assertEqual(sorted(names(rows)), ["HappyWan 2.0", "Kling 5.0", "Seedance 3.0"])

    def test_known_versions_lengths_and_years_are_not_new_versions(self):
        self.assertEqual(self.sight(("Kling 4.5", "Higgsfield", True), ("Seedance 2.6 Flash", "LibTV", True), ("Kling 5s clips", "LibTV", True),
                                    ("Kling 5 tips", "LibTV", True), ("Kling 2030 recap", "LibTV", True), ("Seedance 99", "LibTV", True)), [])

    def test_the_makers_own_account_counts_one_platforms_guess_does_not(self):
        self.assertEqual(names(self.sight(("Meet Kling 5.0", "可灵", False))), ["Kling 5.0"])
        self.assertEqual(self.sight(("Kling 5.0 is coming?", "Pollo AI", False)), [])
        self.assertEqual(names(self.sight(("Kling 5.0", "Pollo AI", False), ("Kling 5.0", "Pika", False))), ["Kling 5.0"])

    def test_a_sighting_keeps_its_first_day_and_ends_when_the_library_has_it(self):
        first = self.sight(("Kling 5.0", "Higgsfield", True))
        again = c.sight([("Kling 5.0", "Higgsfield", "https://e.com/2", "2030-05-10", True)], LIBRARY, MAKERS, first, TODAY)
        self.assertEqual(again[0]["day"], "2030-05-09")
        self.assertEqual(self.sight(previous=first), first)
        library = [{**LIBRARY[0], "versions": [{"id": "n", "name": "Kling 5.0"}]}]
        self.assertEqual(self.sight(("Kling 5.0", "Higgsfield", True), previous=first, library=library), [])


class Films(unittest.TestCase):
    CONFIG = {"channels": {CHANNEL: "可灵"}, "xHandles": {"higgsfield": "Higgsfield"}, "makers": MAKERS, "searches": ["Kling"]}

    def collect(self, raw, posts=(), previous=None, by_hand=()):
        def get(url, attempts=3):
            if isinstance(raw, Exception):
                raise raw
            return raw
        return c.collect(self.CONFIG, {}, LIBRARY, [("Kling 5.0", "Higgsfield", "https://e.com", "2030-05-08", True)], list(by_hand), previous or {}, NOW,
                         get=get, aihot=lambda url: {"items": list(posts)})

    def test_films_of_a_version_sighted_the_same_run(self):
        raw = feed(("aaaaaaaaaaa", "The City | Kling 5.0", "2030-05-09", ""), ("bbbbbbbbbbb", "Kling 5.0 tutorial", "2030-05-09", ""),
                   ("ccccccccccc", "One Last Mission", "2030-05-09", "Made with Kling 5.0."), ("ddddddddddd", "A cat", "2030-05-09", "#Kling5.0"))
        posts = [{"title": "Kling 5.0 上线 Higgsfield", "publishedAt": "2030-05-09T01:00:00Z", "links": {"original": f"https://x.com/{h}/status/1"}}
                 for h in ("higgsfield", "someone")]
        items, sightings, failed = self.collect(raw, posts)
        self.assertEqual(sorted(x["title"] for x in items), ["Kling 5.0 上线 Higgsfield", "One Last Mission", "The City | Kling 5.0"])
        self.assertEqual((names(sightings), failed), (["Kling 5.0"], []))

    def test_a_failed_read_keeps_films_and_a_hand_record_replaces_its_address(self):
        items, _, _ = self.collect(feed(("aaaaaaaaaaa", "The City | Kling 5.0", "2030-05-09", "")))
        kept, _, failed = self.collect(OSError("down"), previous={"items": items})
        self.assertEqual(kept, items)
        self.assertTrue(failed)
        hand = {**items[0], "title": "手工", "byHand": True}
        both, _, _ = self.collect(OSError("down"), previous={"items": items}, by_hand=[hand])
        self.assertEqual([x["title"] for x in both], ["手工"])

    def test_config_is_usable(self):
        config = json.loads(c.CONFIG.read_text(encoding="utf-8"))
        self.assertTrue(all(len(x) == 24 and x.startswith("UC") for x in config["channels"]))


if __name__ == "__main__":
    unittest.main()
