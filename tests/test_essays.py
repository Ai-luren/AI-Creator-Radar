import json
import re
import sys
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import collect_essays as c  # noqa: E402

NOW = datetime(2026, 12, 23, 4, tzinfo=timezone.utc)
CONFIG = {"sources": [{"brand": "OpenAI", "feed": "https://openai.com/rss.xml", "zh": ["https://openai.com/index/", "https://openai.com/zh-Hans-CN/index/"]}],
          "openSource": {"Higgsfield": "higgsfield-ai"}, "reviewed": []}


def item(slug, title, desc="", day="Fri, 18 Dec 2026 08:00:00 GMT"):
    return "<item><title>%s</title><link>https://openai.com/index/%s</link><description>%s</description><pubDate>%s</pubDate></item>" % (title, slug, desc, day)


FEED = "<rss><channel>" + item("ui", "How we built Intelligent UI", "An interface made by the model") + item("git", "Scaling Git at OpenAI", "Backend") \
    + item("old", "How we built an old interface", day="Fri, 18 Sep 2026 08:00:00 GMT") + "</channel></rss>"
REPOS = json.dumps([{"name": n, "full_name": "higgsfield-ai/" + n, "html_url": "https://github.com/higgsfield-ai/" + n, "description": d, "created_at": "2026-12-01T00:00:00Z",
                     "stargazers_count": s, "fork": False, "archived": False} for n, d, s in
                    (("films", "Films drawn by code, video renderer", 34), ("tap", "Homebrew tap for video tools", 90), ("new", "Video thing", 1))])


def get(url):
    if url.endswith("robots.txt"):
        return "User-agent: *\nAllow: /"
    if url.endswith("rss.xml"):
        return FEED
    if "api.github.com" in url:
        return REPOS
    return "<nav>menu</nav><main>" + "The team chose components with good defaults. " * 40 + "</main>"


def provider(prompt):
    rows = json.loads(prompt[prompt.index("\n\n") + 2:])
    return {"items": [{"id": r["id"], "keep": True, "title": "怎么构建模型自己拼的界面", "takeaway": "团队先做好组件和默认样式，再由模型决定怎么拼。"} for r in rows]}


class Essays(unittest.TestCase):
    def test_robots_longest_rule_wins(self):
        robots = "User-agent: Bad\nDisallow: /\n\nUser-agent: A\nUser-agent: *\nAllow: /blog/$\nAllow: /blog/one/$\nDisallow: /"
        self.assertEqual([c.robots_allow(robots, p) for p in ("/blog/", "/blog/one/", "/blog/two/", "/feed")], [True, True, False, False])
        self.assertTrue(c.robots_allow("User-agent: Bad\nDisallow: /", "/x"))

    def test_picks_how_we_built_and_opened_tools(self):
        doc = c.refresh({}, CONFIG, {}, {}, NOW, get, provider)
        self.assertEqual([(x["kind"], x["url"]) for x in doc["items"]],
                         [("思路", "https://openai.com/zh-Hans-CN/index/ui"), ("开源", "https://github.com/higgsfield-ai/films")])
        self.assertEqual(doc["errors"], [])
        again = c.refresh(doc, CONFIG, {}, {}, NOW + timedelta(hours=1), lambda url: self.fail("checked again too early"), provider)
        self.assertEqual(again["items"], doc["items"])

    def test_without_a_chinese_summary_it_waits_instead_of_showing(self):
        doc = c.refresh({}, CONFIG, {}, {}, NOW, get, None)
        self.assertEqual(doc["items"], [])
        later = c.refresh(doc, CONFIG, {}, {}, NOW + timedelta(hours=7), get, provider)
        self.assertEqual(len(later["items"]), 2)

    def test_summary_must_match_the_article(self):
        row = {"originalTitle": "How we built it", "text": "It took 3 weeks."}
        good = {"title": "怎么做出这个界面", "takeaway": "团队用 3 周做完，先定组件再定样式。"}
        self.assertTrue(c.valid(row, good))
        self.assertIsNone(c.valid(row, {**good, "takeaway": "团队用 9 周做完，先定组件再定样式。"}))
        self.assertIsNone(c.valid(row, {**good, "title": "How we built it"}))
        self.assertIsNone(c.valid(row, {**good, "takeaway": "建议大家都学习这个做法，非常有用。"}))

    def test_studio_breakdowns_come_from_collected_guides(self):
        base = {"brand": "Higgsfield", "kind": "指南", "day": "2026-12-22", "url": "https://higgsfield.ai/zh/guides/a"}
        guides = {"items": [{**base, "title": "我们如何制作 CGI 打斗戏", "summary": "1 位导演，4 天。素材是参考视频。第三句。"},
                            {**base, "url": "https://higgsfield.ai/b", "title": "Muse Video 2 评测", "summary": "实测 30 个场景。"},
                            {**base, "url": "https://higgsfield.ai/c", "kind": "博客", "title": "动漫制作：官方教程", "originalTitle": "The 21 Prompts That Made Our Anime", "summary": ""}]}
        ready, waiting = c.from_guides(guides, {})
        self.assertEqual([(x["kind"], x["takeaway"]) for x in ready], [("作品拆解", "1 位导演，4 天。素材是参考视频。")])
        self.assertEqual([x["originalTitle"] for x in waiting], ["The 21 Prompts That Made Our Anime"])

    def test_same_article_in_another_language_is_listed_once(self):
        a = {"url": "https://openai.com/zh-Hans-CN/index/ui/", "day": "2026-12-18"}
        self.assertEqual(c.merge([a], [{"url": "https://openai.com/index/ui", "day": "2026-12-18"}]), [a])

    def test_long_articles_keep_their_later_steps(self):
        page = "<article><h2>Setup</h2><p>" + "word " * 3000 + "</p><h3>Pass 5. The <b>ending</b></h3></article>"
        self.assertIn("Setup / Pass 5. The ending", c.article_text(page))

    def test_shipped_config(self):
        config = json.loads(c.CONFIG.read_text(encoding="utf-8"))
        for s in config["sources"]:
            re.compile(s.get("link", ""))
            self.assertTrue(s.get("feed") or s.get("page"))
        for x in config["reviewed"]:
            self.assertRegex(x["url"], r"^https://")
            self.assertIn(x.get("kind", "思路"), ("思路", "作品拆解", "开源"))
            self.assertRegex(x["title"] + x["takeaway"], r"[\u4e00-\u9fff]{4}")
            self.assertIsNone(c.BANNED.search(x["takeaway"]))


if __name__ == "__main__":
    unittest.main()
