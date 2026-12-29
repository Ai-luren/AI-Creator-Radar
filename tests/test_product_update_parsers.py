"""Keep the product parser boundary and both legacy entry paths stable."""
import ast
import subprocess
import sys
import unittest
from pathlib import Path

from scripts import collect_app_updates as collector
from scripts import product_update_parsers as parsers
from scripts.ci_changed_scopes import scopes

ROOT = Path(__file__).resolve().parents[1]


class ProductUpdateParserBoundaryTests(unittest.TestCase):
    def test_legacy_parser_exports_are_same_objects(self):
        for name in (
            "parse_surface", "parse_product_surface", "parse_higgs_changelog",
            "parse_month_changelog", "parse_dated_changelog", "parse_store",
            "approved_store_url", "parse_libtv_plugin_releases",
            "parse_renoise_plugin_releases",
            "parse_higgs_skills_features", "summary_body_fields",
            "changelog_body_summary", "flova_platform_specs",
        ):
            with self.subTest(name=name):
                self.assertIs(getattr(collector, name), getattr(parsers, name))

    def test_parsers_have_no_direct_io_dependencies(self):
        tree = ast.parse(Path(parsers.__file__).read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    self.assertNotIn(alias.name, ("urllib.request", "os", "pathlib", "subprocess"))
            if isinstance(node, ast.ImportFrom):
                self.assertNotIn(node.module, ("urllib.request", "os", "pathlib", "subprocess"))
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                self.assertNotEqual(node.func.id, "open")

    def test_cli_imports_from_script_path(self):
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts/collect_app_updates.py"), "--help"],
            cwd=ROOT, capture_output=True, text=True, timeout=10,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--dry-run", result.stdout)

    def test_parser_changes_trigger_existing_validation_scope(self):
        self.assertTrue(scopes(["scripts/product_update_parsers.py"])["models"])
        workflow = (ROOT / ".github/workflows/update-site.yml").read_text(encoding="utf-8")
        self.assertIn("scripts/product_update_parsers.py", workflow)

    def test_arena_links_on_approved_product_surfaces_are_observations(self):
        src = {"id": "libtv-home", "url": parsers.PRODUCT_SURFACES["libtv-home"]}
        home = "<p>LibTV 版本更新记录 新建画布创作 画布创作 对话创作 代码成片 LibTV 画布</p>"
        links = (
            '<a href="/arena">模型竞技场<span>New</span></a>'
            '<a href="/arena?ref=nav" aria-label="Model Arena">Arena</a>'
            '<a href="/arena/preview">模型竞技场</a>'
            '<a href="https://unrelated.example/arena">模型竞技场</a>'
            '<a hidden href="/leaderboard">Model Leaderboard</a>'
            '<a href="/leaderboard">模型竞技场 即将上线</a>'
        )
        got = [r for r in parsers.parse_product_surface(home + links, src).values() if r["productArea"] == "模型竞技场"]
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0]["featureUrl"], "https://www.libtv.com/arena")
        self.assertEqual(got[0]["claimType"], "first-party-product-surface")
        self.assertNotIn("publisherCalendarDay", got[0])
        code_surface = [r for r in parsers.parse_product_surface(home, src).values() if r["featureName"] == "代码成片"]
        self.assertEqual(len(code_surface), 1)
        self.assertEqual(code_surface[0]["productArea"], "代码成片入口")
        self.assertNotIn("publisherCalendarDay", code_surface[0])

    def test_arena_launch_headline_is_not_model_adoption_or_rank_churn(self):
        from scripts.product_model_watch import product_query_lane
        for title, brand in [("OiiOii 上线模型竞技场", "OiiOii"), ("LibTV 模型竞技场开启公测", "LibTV"), ("Renoise launches Model Arena for short films", "Renoise")]:
            self.assertEqual(product_query_lane(title, brand), "productFeature")
        self.assertIsNone(product_query_lane("可灵登顶 LibTV 模型竞技场", "LibTV"))
        self.assertIsNone(product_query_lane("LibTV 模型竞技场上线传闻", "LibTV"))

    def test_cutting_room_official_guide_proves_visible_feature_not_launch_day(self):
        src={"id":"renoise-cutting-room-guide","url":"https://renoise.tv/features/ai-video-editor"}
        page="<main><h1>AI Video Editor</h1><h2>Cutting Room</h2><p>Renoise Agent works on the multitrack timeline.</p><p>Last reviewed December 14, 2026</p></main>"
        rows=list(parsers.parse_product_surface(page,src).values())
        self.assertEqual([r["featureName"] for r in rows],["Cutting Room"])
        self.assertNotIn("publisherCalendarDay",rows[0])
        with self.assertRaises(ValueError):
            parsers.parse_product_surface("<main>Cutting Room coming soon</main>",src)

    def test_competitor_product_pages_respect_first_party_visible_labels(self):
        tap={"id":"tapnow-app-catalog","url":"https://app.tapnow.media/home/app-store"}
        html='<h1>Pick a scene. Ship the video.</h1><h2>Latest arrivals</h2><a href="?detail=skill&name=animation-studio">Animation Studio</a><a href="?detail=skill&name=astra-studio">Astra Studio GPT 6.3 Astra</a><a href="?detail=skill&name=seed-audio-1-5-lab">Seed Audio 1.5 Studio</a><a href="https://bad.example/?detail=skill&name=external">Fake</a>'
        self.assertEqual({r["featureName"] for r in parsers.parse_product_surface(html,tap).values()},{"Animation Studio","Astra Studio","Seed Audio 1.5 Studio"})
        flova={"id":"flova-public-home","url":"https://www.flova.ai/en/"}
        html='<h1>Flova AI Video Agent</h1><p>PixVerse V7｜Kling 4.5 Preview</p><p>First on FlovaAI</p><a href="/en/video-models/kling-4-5-preview/">Kling 4.5 Preview</a>'
        got=list(parsers.parse_product_surface(html,flova).values())
        self.assertEqual({r["featureName"] for r in got},{"PixVerse V7","Kling 4.5 Preview"})
        self.assertEqual(got[0]["productArea"],"官网模型说明")
        self.assertNotIn("publisherCalendarDay",got[0])
        tap_cn={"id":"tapnow-seed-audio-1-5-model-cn","url":"https://app.tapnow.media/models/seed-audio-1-5"}
        cn=parsers.parse_product_surface('<h1>Seed Audio 1.5</h1><p>音频模型</p><a>试用 Seed Audio 1.5</a>',tap_cn)
        self.assertEqual(next(iter(cn.values()))["featureName"],"Seed Audio 1.5")
        self.assertEqual(next(iter(cn.values()))["productArea"],"音频模型目录")
        tap_global={"id":"tapnow-seed-audio-1-5-model-global","url":"https://app.tapnow.ai/tools"}
        glob=parsers.parse_product_surface('<h1>AI Video and Image Tools and Studios</h1><p>SeedAudio 1.5</p>',tap_global)
        self.assertEqual(next(iter(glob.values()))["featureName"],"Seed Audio 1.5")
        tap_studio={"id":"tapnow-seed-audio-1-5-studio","url":"https://app.tapnow.media/home/app-store?detail=skill&name=seed-audio-1-5-lab"}
        studio=parsers.parse_product_surface('<h1>Seed Audio 1.5 Studio</h1><p>Voice, podcast and audiobook workflows</p>',tap_studio)
        self.assertEqual(next(iter(studio.values()))["featureName"],"Seed Audio 1.5 Studio")

    def test_libtv_canonical_home_tracks_code_to_video_separately(self):
        source={"id":"libtv-home","url":"https://www.libtv.com/"}
        html='<h1>LibTV</h1><h2>版本更新记录</h2><p>新建画布创作</p><a>代码成片</a><p>SeedAudio 1.5</p>'
        rows=parsers.parse_product_surface(html,source)
        self.assertIn("代码成片",{r["featureName"] for r in rows.values()})

    def test_libtv_redesigned_home_reads_version_entries_and_model_tiles(self):
        # Dec 2026 layout: no brand word in body text and no "最近上新" section.
        source={"id":"libtv-home","url":"https://www.libtv.com/"}
        html=('<span>版本更新记录</span><span>v1.5.1</span><a>画布创作</a><a>对话创作</a><a>代码成片</a>'
              '<p>新建画布创作</p><p>描述想法，让 Agent 帮你开始画布创作</p><span>动漫SOTA</span>'
              '<span>Kling 4.5 Preview</span><span>仅18积分/秒</span><span>HappyWan 首发</span>'
              '<span>视频生成</span><span>NEW</span><span>剪辑器</span><span>低至12积分/秒</span>'
              '<span>MAGI-2·独家首发</span><h2>创作精选</h2><span>Sora 9 观后感</span>')
        rows=parsers.parse_product_surface(html,source)
        names={r["featureName"] for r in rows.values()}
        self.assertEqual(names,{"LibTV v1.5.1","画布创作","对话创作","代码成片","视频生成","剪辑器",
                                "Kling 4.5 Preview","HappyWan首发","MAGI-2独家首发"})
        self.assertTrue(all(r["claimType"]=="first-party-product-surface" for r in rows.values()))
        bumped=parsers.parse_product_surface(html.replace("v1.5.1","v1.6.0"),source)
        self.assertEqual(set(bumped)-set(rows),{k for k,r in bumped.items() if r["featureName"]=="LibTV v1.6.0"})
        with self.assertRaises(ValueError):
            parsers.parse_product_surface("<p>请登录</p>",source)

class JimengOfficialChangelogTests(unittest.TestCase):
    def test_extracts_dated_product_features_not_navigation_or_model_launches(self):
        page = """
        <nav><a href="#release-2026-12-19">2026.12.19 更新日志｜假标题</a></nav>
        <h1>即梦网页版 更新日志</h1>
        <section><h2 id="release-2026-12-16">2026.12.16 更新日志｜3D 生成</h2>
        <p><strong>#01 Seed3D 3.0 支持单图和多视角建模</strong></p>
        <p>上传一张参考图可以建模，也可以补充更多视角增加细节。</p>
        <p><strong>#02 充值限时优惠</strong></p><p>充值赠送更多积分。</p>
        <p hidden>#03 尚未发布的模型</p>
        </section>
        <h2 id="release-2026-12-08">2026.12.08 更新日志｜画布</h2>
        <p><strong>#01 团队画布支持评论</strong></p>
        <p>对同事的画布内容留下意见并共同完善素材。</p>
        <h2>其他教程</h2><p>#02 不属于日志的内容</p>
        """
        source = {"id": "jimeng-web-changelog"}
        rows = list(parsers.parse_dated_changelog(page, source).values())
        self.assertEqual([(r["publisherCalendarDay"], r["updateType"], r["featureName"]) for r in rows], [
            ("2026-12-16", "product-update", "Seed3D 3.0 支持单图和多视角建模"),
            ("2026-12-08", "product-update", "团队画布支持评论"),
        ])
        self.assertTrue(rows[0]["sourceUrl"].endswith("#release-2026-12-16"))
        self.assertNotIn("modelName", rows[0])

    def test_jimeng_studio_sections_without_numbered_features(self):
        page = """
        <h1>即梦网页版 更新日志</h1>
        <h2 id="release-2026-11-24">2026.11.24 更新日志｜动效工作室</h2>
        <p><strong>动效工作室（</strong><strong>去体验</strong><strong>）</strong></p>
        <ul><li>支持用户上传风格视频>后台反解>保存至个人风格库并复用</li></ul>
        <p>新上高质量模板</p>
        <ul><li>充值限时优惠赠积分</li></ul>
        <h2 id="release-2026-11-17">2026.11.17 更新日志｜动效工作室</h2>
        <p>动效工作室（去体验）</p>
        <p>用文字描述创意，结合风格模板与素材，通过代码编译画面，生成有声有色的动效视频～</p>
        <ul><li>多场景创作：支持品牌营销、知识讲解、视觉特效、动态图表和叙事动画等创作。</li></ul>
        <h2 id="release-2026-11-16">2026.11.16 更新日志</h2>
        <p>音频音乐模型上新（去体验）</p>
        <ul><li>音乐生成模型：Minimax Music 3.0</li></ul>
        <h2 id="release-2026-11-13">2026.11.13 更新日志｜画布</h2>
        <p><strong>#01 画布支持多选</strong></p><ul><li>不应作为单独条目</li></ul>
        """
        rows = [(r["publisherCalendarDay"], r["featureName"]) for r in parsers.parse_dated_changelog(page, {"id": "jimeng-web-changelog"}).values()]
        self.assertEqual(rows, [
            ("2026-11-24", "动效工作室 · 支持用户上传风格视频>后台反解>保存至个人风格库并复用"),
            ("2026-11-17", "动效工作室：用文字描述创意，结合风格模板与素材，通过代码编译画面，生成有声有色的动效视频"),
            ("2026-11-17", "动效工作室 · 多场景创作：支持品牌营销、知识讲解、视觉特效、动态图表和叙事动画等创作"),
            ("2026-11-16", "音频音乐模型上新"),
            ("2026-11-16", "音乐生成模型：Minimax Music 3.0"),
            ("2026-11-13", "画布支持多选"),
        ])

    def test_jimeng_tutorial_navigation_lists_official_manuals(self):
        page = """<main><h1>即梦 AI 教程中心</h1><a href="#motion-studio">动效工作室</a>
        <a href="/tutorials/motion-studio">即梦动效工作室使用手册</a>
        <a href="/tutorials/comic-studio">即梦｜漫画工作室产品介绍</a>
        <a href="/tutorials/drama-studio/director">即梦短剧导演台使用手册</a>
        <a href="/tutorials/canvas-cli">即梦画布 CLI 使用指南</a>
        <a href="/tutorials/seedance-2-5-whitebox">即梦 Seedance 2.5 白模渲染插件使用手册</a>
        <a href="/tutorials/changelog">即梦网页版更新日志</a><a href="/tutorials/x">← 上一篇</a>
        <a href="https://evil.example/tutorials/a">外链</a><p>更新日志</p></main>"""
        source = {"id": "jimeng-tutorial-nav", "url": "https://jimeng.jianying.com/tutorials"}
        rows = {r["featureName"]: (r["productArea"], r["featureUrl"]) for r in parsers.parse_product_surface(page, source).values()}
        self.assertEqual(rows, {
            "即梦动效工作室使用手册": ("官方教程 · 工作室", "https://jimeng.jianying.com/tutorials/motion-studio"),
            "即梦｜漫画工作室产品介绍": ("官方教程 · 工作室", "https://jimeng.jianying.com/tutorials/comic-studio"),
            "即梦短剧导演台使用手册": ("官方教程 · 短剧工作室", "https://jimeng.jianying.com/tutorials/drama-studio/director"),
            "即梦画布 CLI 使用指南": ("官方教程 · CLI / Agent", "https://jimeng.jianying.com/tutorials/canvas-cli"),
            "即梦 Seedance 2.5 白模渲染插件使用手册": ("官方教程 · 插件 / 技能", "https://jimeng.jianying.com/tutorials/seedance-2-5-whitebox"),
        })
        with self.assertRaisesRegex(ValueError, "not readable"):
            parsers.parse_product_surface("<p>登录</p>", source)

    def test_editor_changelogs_give_one_dated_linked_row_per_release(self):
        chatcut = (
            '<ol><li><a class="x" href="/docs/changelog/2030-01-03-masks"><time datetime="2030-01-03">January 3, 2030</time>'
            '<div><span>Moving masks, billing fixes, plus Desktop 9.1 (rolling out): warp &amp; bend</span><span>Masks can now move with a face.</span></div></a></li>'
            '<li><a href="/docs/changelog/2030-01-02-fixes"><time datetime="2030-01-02">January 2, 2030</time><span>Reliability fixes</span></a></li>'
            '<li><a href="/docs/changelog/latest">Latest</a></li></ol>')
        descript = (
            '<div><time dateTime="2030-02-02T17:56:25.492Z">February 2</time><span>New</span>'
            '<a href="/announcements/voice-swap"><h2>Swap a voice</h2></a><p>Pick another voice for a line.</p><p>How to find it</p><p>Open the menu.</p></div>'
            '<div><time dateTime="2030-02-01T10:00:00.000Z">February 1</time><span>Fixed</span><a href="/announcements/crash"><h2>Crash on open</h2></a></div>')
        invideo = (
            '<a href="/news/scene-split/"><img><div><span>Mar 4, 2030</span><span></span><span>Product Updates</span></div><h2>Introducing Scene Split</h2></a>'
            '<a href="/news/audit/"><span>Mar 3, 2030</span><span></span><span>Trust &amp; Safety</span><h3>Annual audit</h3></a>')
        read = lambda page, sid: [(r["publisherCalendarDay"], r["featureName"], r["featureUrl"], r.get("_summaryBody", ""))
                                  for r in parsers.parse_dated_changelog(page, {"id": sid}).values()]
        self.assertEqual(read(chatcut, "chatcut-changelog"),
                         [("2030-01-03", "Moving masks, warp & bend", "https://chatcut.io/docs/changelog/2030-01-03-masks", "Masks can now move with a face.")])
        self.assertEqual(read(descript, "descript-changelog"),
                         [("2030-02-02", "Swap a voice", "https://feedback.descript.com/announcements/voice-swap", "Pick another voice for a line.")])
        self.assertEqual(read(invideo, "invideo-news"), [("2030-03-04", "Introducing Scene Split", "https://invideo.io/news/scene-split/", "")])
        for sid in parsers.EDITOR_CHANGELOGS:
            with self.subTest(sid), self.assertRaises(ValueError):
                parsers.parse_dated_changelog("<h1>Changelog</h1><p>Please sign in</p>", {"id": sid})

    def test_editor_release_keeps_its_identity_when_the_title_is_reworded(self):
        page = '<a href="/docs/changelog/2030-01-03-masks"><time datetime="2030-01-03">January 3, 2030</time><span>%s</span></a>'
        key = lambda title: list(parsers.parse_dated_changelog(page % title, {"id": "chatcut-changelog"}))
        self.assertEqual(key("Moving masks"), key("Moving masks and shapes"))

    def test_jimeng_source_is_configured_as_dated_changelog(self):
        import json
        cfg = json.loads((ROOT / "config/app-update-sources.json").read_text())
        s = next((r for r in cfg["sources"] if r["id"] == "jimeng-web-changelog"), {})
        self.assertEqual((s.get("type"), s.get("url")), (
            "dated-changelog", "https://jimeng.jianying.com/tutorials/changelog"))
        self.assertEqual(parsers.DATED_CHANGELOGS[s["id"]], s["url"])

    def test_menu_only_shell_is_not_a_success(self):
        with self.assertRaisesRegex(ValueError, "No dated Jimeng product features"):
            parsers.parse_dated_changelog(
                '<h1>即梦网页版 更新日志</h1><a href="#release-2026-12-16">2026.12.16 更新日志</a>',
                {"id": "jimeng-web-changelog"})
