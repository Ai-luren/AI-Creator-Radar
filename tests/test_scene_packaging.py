import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import collect_scene_packaging as m  # noqa: E402

GUIDE = """<html><head><script type="application/ld+json">{"@type":"Article","headline":"用 Meta Muse Video 2 和 Higgsfield 打造更多爆款广告",
"description":"找出有效的广告，批量制作，投放并放大。","datePublished":"2026-12-16"}</script></head>
<body><nav>首页 广告 动漫 音乐</nav><main><a href="/zh/guides/arena-zero">x</a>点击复刻，下周从新的优胜广告重新开始。meta-ads-loop.md 下载
Muse Video 2.0 与 Seedance 4K</main></body></html>"""
COURSE = """<script type="application/ld+json">{"@type":"Course","name":"用 AI 创建品牌视觉","description":"品牌素材"}</script><main>课程</main>"""


class ScenePackagingTest(unittest.TestCase):
    def test_models_drop_point_zero_and_resolution_suffix(self):
        self.assertEqual(m.models_in("Muse Video 2 and Muse Video 2.0 with Seedance 4K, Seedance 2.6"),
                         ["Muse Video 2", "Seedance 2.6"])

    def test_guide_scenes_and_traits_come_from_main_content(self):
        page = GUIDE
        item = m.describe("指南", "https://higgsfield.ai/zh/guides/meta-video-ads", "用 Meta Muse Video 2 和 Higgsfield 打造更多爆款广告",
                          "找出有效的广告", m.body_text(page), "2026-12-16", False)
        self.assertEqual(item["scenes"], ["广告营销"])
        self.assertTrue(item["oneClick"] and item["loop"] and item["files"])
        self.assertNotIn("音乐", m.body_text(page), "navigation words never count")

    def test_first_run_marks_courses_as_baseline_and_keeps_old_guides_on_failure(self):
        pages = {"https://higgsfield.ai/zh/guides/meta-video-ads": GUIDE,
                 m.ACADEMY_SITEMAP: "<loc>https://higgsfield.ai/academy/courses/brand-visuals-ai</loc>",
                 "https://higgsfield.ai/zh/academy/courses/brand-visuals-ai": COURSE}

        def fake(url):
            if url not in pages:
                raise OSError("404")
            return pages[url]
        m.fetch, saved = fake, m.fetch
        try:
            with tempfile.TemporaryDirectory() as tmp:
                m.OUTPUT = Path(tmp) / "scene-packaging.json"
                m.main()
                items = {x["id"]: x for x in json.loads(m.OUTPUT.read_text())["items"]}
                self.assertTrue(items["higgsfield:brand-visuals-ai"]["baseline"])
                self.assertEqual(items["higgsfield:meta-video-ads"]["day"], "2026-12-16")
                pages.pop("https://higgsfield.ai/zh/guides/meta-video-ads")
                m.main()
                items = {x["id"]: x for x in json.loads(m.OUTPUT.read_text())["items"]}
                self.assertIn("higgsfield:meta-video-ads", items, "a failed read keeps the previous guides")
        finally:
            m.fetch = saved

    def test_new_guides_are_found_from_home_and_dated_without_article_data(self):
        guide = """<title>我们如何制作 CGI 打斗戏 • Higgsfield</title><meta name="description" content="在 Houdini 中制作"/><main><time dateTime="2026-12-22">x</time>
        <h2>将 Higgsfield 连接到 Claude</h2><h2>材质和灯光</h2><h2>更多文章</h2><h2>已使用模型</h2><b>Seed Audio</b><b>/film-bible</b><p>prompt</p></main>"""
        pages = {m.HOME: '<a href="/zh/guides/east-reach?agent=chatgpt">x</a>', m.GUIDE_ROOT + "east-reach": guide}
        m.fetch, saved = lambda u: pages[u], m.fetch
        try:
            old = {"higgsfield:kept": {"id": "higgsfield:kept", "kind": "指南", "url": m.GUIDE_ROOT + "kept", "day": "2026-12-01"}}
            items = {x["id"]: x for x in m.collect_guides(old)}
        finally:
            m.fetch = saved
        self.assertIn("higgsfield:kept", items, "one unreadable guide never drops out")
        x = items["higgsfield:east-reach"]
        self.assertEqual((x["title"], x["day"], x["scenes"]), ("我们如何制作 CGI 打斗戏", "2026-12-22", ["代码 / CGI 制作"]))
        self.assertEqual((x["steps"], x["tools"], x["command"]), (["材质和灯光"], ["Seed Audio"], "/film-bible"))

    def test_between_daily_rereads_only_new_pages_are_downloaded(self):
        blog = "https://higgsfield.ai/@higgsfield.studio/blogs/"
        pages = {m.HOME: '<a href="/zh/guides/kept">x</a><a href="/zh/guides/fresh">x</a>', m.GUIDE_ROOT + "fresh": GUIDE,
                 m.BLOG_SITEMAP: "<loc>" + blog + "old</loc><loc>" + blog + "new</loc>", blog + "new": GUIDE}
        old = {"higgsfield:kept": {"id": "higgsfield:kept", "kind": "指南", "url": m.GUIDE_ROOT + "kept", "day": "2026-12-01"},
               "higgsfield:old": {"id": "higgsfield:old", "kind": "博客", "url": blog + "old", "day": "2026-12-01"}}
        asked = []

        def fake(url):
            asked.append(url)
            if url not in pages:
                raise OSError("404")
            return pages[url]
        m.fetch, saved = fake, m.fetch
        try:
            guides, posts = m.collect_guides(old, reread=False), m.collect_posts(old, reread=False)
        finally:
            m.fetch = saved
        self.assertNotIn(m.GUIDE_ROOT + "kept", asked)
        self.assertNotIn(blog + "old", asked)
        self.assertIn(blog + "new", asked)
        self.assertEqual({x["id"] for x in guides}, {"higgsfield:kept", "higgsfield:fresh"})
        self.assertIn("higgsfield:old", {x["id"] for x in posts})

    def test_studio_posts_get_a_chinese_title_and_beijing_day(self):
        url = "https://higgsfield.ai/@higgsfield.studio/blogs/kling"
        pages = {m.BLOG_SITEMAP: f"<loc>{url}</loc><loc>https://higgsfield.ai/@someone/blogs/x</loc>",
                 url: '<script type="application/ld+json">{"@type":"BlogPosting","headline":"Kling 4.5 For Animation","description":"d","datePublished":"2026-12-15T22:12:31.912Z"}</script>'}
        m.fetch, saved = lambda u: pages[u], m.fetch
        try:
            posts = m.collect_posts({})
        finally:
            m.fetch = saved
        self.assertEqual([(p["title"], p["day"], p["originalTitle"]) for p in posts], [("用 Kling 4.5 做动漫：官方拆解", "2026-12-16", "Kling 4.5 For Animation")])


if __name__ == "__main__":
    unittest.main()
