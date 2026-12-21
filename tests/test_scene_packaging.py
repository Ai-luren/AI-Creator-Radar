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


if __name__ == "__main__":
    unittest.main()
