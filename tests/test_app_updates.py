import unittest
from datetime import datetime, timedelta, timezone
from scripts.collect_app_updates import parse_surface,collect

class AppUpdatesTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,11,27,tzinfo=timezone.utc)
        self.spec={"id":"app","name":"App","vendor":"Vendor","url":"https://jimeng.jianying.com/ai-tool/home",
                   "anchors":["创作","画布"],"modelPrefixes":["SeedAudio","Seedream","Seedance"],"links":[],"minIntervalMinutes":60}
        self.cfg={"sources":[self.spec],"reviewedObservations":[{"id":"manual"}]}
        self.page="<main>创作 画布 <span>SeedAudio 1.5</span></main>"
    def run_collect(self,old=None,hours=0,page=None):
        return collect(self.cfg,old or {},self.now+timedelta(hours=hours),
                       lambda _:parse_surface(self.page if page is None else page,self.spec))
    def test_only_visible_named_models(self):
        page=self.page+'<script>SeedAudio 2.0</script><div hidden>Seedream 8.0</div><span>Seedance 2.5 Pro</span>'
        self.assertEqual(list(parse_surface(page,self.spec)),["seedaudio1.5"])
    def test_baseline_and_new_label_are_not_release_dates(self):
        first=self.run_collect()
        self.assertEqual(first["events"][0]["kind"],"baseline-visible-label")
        later=self.run_collect(first,1,self.page+"<span>Seedream 5.5</span>")
        self.assertEqual(later["events"][0]["kind"],"new-visible-label")
        self.assertIsNone(later["events"][0]["releaseDate"])
        self.assertEqual(later["reviewedObservations"],self.cfg["reviewedObservations"])
    def test_missing_labels_and_login_do_not_invent_withdrawal(self):
        first=self.run_collect()
        failed=self.run_collect(first,1,"<html>登录</html>")
        self.assertEqual(failed["sources"][0]["lastSuccessAt"],first["sources"][0]["lastSuccessAt"])
        self.assertEqual(failed["events"],first["events"])
        later=self.run_collect(first,1,"创作 画布 Seedream 5.5")
        self.assertFalse(later["sources"][0]["entries"]["seedaudio1.5"]["visibleInLatestRead"])
        self.assertEqual(len(later["events"]),2)
    def test_manual_review_is_not_automatic_success(self):
        result=self.run_collect(page="登录")
        self.assertEqual(result["summary"]["successfulThisRun"],0)
        self.assertEqual(result["summary"]["reviewedObservations"],1)


    def test_retired_source_events_do_not_reappear_from_stale_snapshot(self):
        first=self.run_collect()
        old_event=first["events"][0]
        retired=[{**old_event,"id":"retired-"+source,"sourceId":source} for source in ("xiaoyunque-ios-cn","pippit-ios-sg")]
        stale={**first,"events":first["events"]+retired}
        result=self.run_collect(stale,1)
        self.assertEqual(result["events"],first["events"])

    def test_store_observation_is_not_model_release(self):
        from scripts.collect_app_updates import parse_store
        spec={"trackId":6503676563,"expectedName":"即梦"}
        payload={"resultCount":1,"results":[{"trackId":6503676563,"trackName":"即梦 AI","version":"3.2.1",
            "currentVersionReleaseDate":"2026-11-26T00:00:00Z","releaseNotes":"New model and feature"}]}
        records=parse_store(payload,spec)
        row=next(iter(records.values()))
        self.assertEqual(row["storeVersion"],"3.2.1")
        self.assertEqual(row["claimType"],"first-party-store-version")
        self.assertNotIn("modelName",row)
        self.assertNotIn("releaseNotes",row)
        payload["results"][0]["trackId"]=123
        with self.assertRaises(ValueError):
            parse_store(payload,spec)

    def test_renoise_releases_require_stable_tag_published_date_and_feature(self):
        from scripts.collect_app_updates import parse_renoise_plugin_releases, RENOISE_PLUGIN_REPO
        source={"id":"renoise-plugin-releases","url":RENOISE_PLUGIN_REPO}
        tag="renoise--v1.33.3"
        valid={"tag_name":tag,"html_url":RENOISE_PLUGIN_REPO+"/releases/tag/"+tag,"draft":False,"prerelease":False,"published_at":"2026-11-25T14:39:00Z","body":"* feat(model-routing): route MAGI-2 (1.33.3) by @author in https://github.com/example/pull/98"}
        row=next(iter(parse_renoise_plugin_releases([valid,valid],source).values()))
        self.assertEqual(row["publisherCalendarDay"],"2026-11-25")
        self.assertEqual(row["productVersion"],"1.33.3")
        self.assertIn("MAGI-2",row["featureName"])
        self.assertNotIn("@author",row["featureName"])
        self.assertEqual(row["claimType"],"first-party-plugin-release")
        self.assertEqual(row["updateType"],"product-release")
        for patch in ({"draft":True},{"prerelease":True},{"published_at":None},{"html_url":"https://github.com/other/repo/releases/tag/"+tag},{"body":"* fix: typo"},{"tag_name":"v1.33.3"}):
            with self.assertRaises(ValueError):
                parse_renoise_plugin_releases([{**valid,**patch}],source)

    def test_first_party_store_allowlist_matches_config_and_rejects_wrong_region_or_identity(self):
        import json
        from pathlib import Path
        from scripts.collect_app_updates import APPLE_STORES, approved_store_url, parse_store
        config=json.loads((Path(__file__).resolve().parents[1]/"config/app-update-sources.json").read_text(encoding="utf-8"))
        stores=[s for s in config["sources"] if s.get("type")=="apple-store-version"]
        self.assertEqual({s["id"] for s in stores},set(APPLE_STORES))
        self.assertEqual({s['id'] for s in stores},{'jimeng-ios-cn','dreamina-ios-sg','gemini-ios-us'})
        self.assertNotIn('xiaoyunque-ios-cn',APPLE_STORES)
        self.assertNotIn('pippit-ios-sg',APPLE_STORES)
        for spec in stores:
            self.assertEqual(approved_store_url(spec),spec["lookupUrl"])
            for changed in ({"trackId":1},{"lookupUrl":"https://example.org/lookup"},{"url":"https://apps.apple.com/us/app/id1"},{"expectedName":"other"}):
                with self.assertRaises(ValueError):
                    approved_store_url({**spec,**changed})
            payload={"resultCount":1,"results":[{"trackId":spec["trackId"],"trackName":spec["expectedName"],"version":"1.2.3",
                       "currentVersionReleaseDate":"2026-11-27T00:00:00Z","releaseNotes":"New features"}]}
            row=next(iter(parse_store(payload,spec).values()))
            self.assertEqual(row["claimType"],"first-party-store-version")
            self.assertNotIn("releaseNotes",row)
            self.assertNotIn("modelName",row)

    def test_creator_launch_signal_retains_nonleading_reviews_without_promotions(self):
        from scripts.collect_app_updates import creator_launch_signal
        self.assertTrue(creator_launch_signal("实测 LibTV 新功能", "LibTV"))
        self.assertTrue(creator_launch_signal("即梦短剧工作室用 DreamScript 与 DreamShot 制作仙侠 AI 短片","即梦"))
        self.assertTrue(creator_launch_signal("即梦短剧工作室上线，实测剧本模型 DreamScript 与分镜模型 DreamShot","即梦"))
        self.assertFalse(creator_launch_signal("LibTV 新功能发布","LibTV"))
        self.assertFalse(creator_launch_signal("实测 LibTV 折扣优惠功能","LibTV"))
        self.assertFalse(creator_launch_signal("实测 FakeLibTV 新功能","LibTV"))
        self.assertFalse(creator_launch_signal("实测 LibTV 视频","LibTV"))

    def test_targeted_query_keeps_counts_not_articles_and_respects_cooldown(self):
        from scripts.collect_app_updates import collect_targeted
        cfg={"intervalMinutes":360,"globalIntervalMinutes":60,"queries":[{"id":"a","term":"即梦","category":"ai-products"},{"id":"b","term":"Sand.ai","category":"ai-models"}]}
        calls=[]
        def fetch(spec,etag):
            calls.append(spec["id"])
            return {"items":11,"wechatOriginalLinks":7,"otherOriginalLinks":4,"missingOriginalLinks":0,"exactTitleMatches":11,"hasNextCursor":False},"tag"
        first=collect_targeted(cfg,{},self.now,fetch)
        blocked=collect_targeted(cfg,first,self.now+timedelta(minutes=30),fetch)
        second=collect_targeted(cfg,blocked,self.now+timedelta(hours=1),fetch)
        self.assertEqual(calls,["a","b"])
        self.assertEqual(second["queries"][0]["counts"]["wechatOriginalLinks"],7)
        later=collect_targeted(cfg,second,self.now+timedelta(hours=6),lambda spec,etag:(None,etag))
        self.assertEqual(later["queries"][0]["countsObservedAt"],first["queries"][0]["countsObservedAt"])
        self.assertEqual(later["queries"][0]["status"],"unchanged")

    def test_targeted_rate_limit_does_not_erase_last_good_counts(self):
        from scripts.collect_app_updates import collect_targeted
        from urllib.error import HTTPError
        cfg={"intervalMinutes":360,"globalIntervalMinutes":60,"queries":[{"id":"a","term":"即梦","category":"ai-products"}]}
        first=collect_targeted(cfg,{},self.now,lambda *_:({"items":0,"wechatOriginalLinks":0},"tag"))
        def fail(*args):
            raise HTTPError("https://aipick.news/",429,"limit",{"Retry-After":"28800"},None)
        second=collect_targeted(cfg,first,self.now+timedelta(hours=6),fail)
        self.assertEqual(second["queries"][0]["counts"],first["queries"][0]["counts"])
        self.assertEqual(second["queries"][0]["lastSuccessAt"],first["queries"][0]["lastSuccessAt"])
        self.assertEqual(second["service"]["nextAttemptAt"],(self.now+timedelta(hours=14)).isoformat())

    def test_official_body_rules_are_title_independent_and_abstain_on_restrictions(self):
        from scripts.collect_app_updates import changelog_body_summary,parse_higgs_changelog,parse_dated_changelog,parse_month_changelog
        body="Split vocals and background music into independent tracks."
        expected="可将人声与背景音乐拆分为独立音轨。"
        self.assertEqual(changelog_body_summary("Mystery Room",[body])["summaryZh"],expected)
        for text in ["You cannot split vocals and background music into independent tracks.",body+" Only beta users.",body+" This will launch next month.", "A new creative experience."]:
            self.assertEqual(changelog_body_summary("Mystery Room",[text]),{})
        higgs="<h1>What's new</h1><time>November 27, 2026</time><h2>Mystery Room</h2><p>Feature</p><p>Audio</p><p>"+body+"</p>"
        flova="<h1>Latest Updates</h1><p>2026-11-27</p><h2>Mystery Room</h2><p>"+body+"</p>"
        for rows in [parse_higgs_changelog(higgs,{}),parse_dated_changelog(flova,{"id":"flova-changelog"})]:
            event=next(iter(rows.values()))
            self.assertEqual(event["summaryZh"],expected)
            self.assertEqual(event["summaryMethod"],"official-body-rule-v1")
            self.assertNotIn("releaseDate",event)
        month="<h1>更新日志</h1><h2>v4.5 — 角色引擎（2026-04）</h2><p>新增参考图生成角色，支持镜头间的身份保持。</p>"
        event=next(iter(parse_month_changelog(month,{"id":"oiioii-changelog-entry"}).values()))
        self.assertIn("跨镜头",event["summaryZh"])
        self.assertNotIn("publisherCalendarDay",event)

    def test_body_summary_removed_when_official_reread_no_longer_supports_it(self):
        from scripts.collect_app_updates import parse_dated_changelog
        spec={**self.spec,"id":"flova-changelog","type":"dated-changelog","url":"https://www.flova.ai/en/docs/changelog/","minIntervalMinutes":60}
        prefix="<h1>Latest Updates</h1><p>2026-11-27</p><h2>Mystery Room</h2><p>"
        first=collect({"sources":[spec]}, {}, self.now, lambda _:parse_dated_changelog(prefix+"Split vocals and background music into independent tracks.</p>",spec))
        second=collect({"sources":[spec]},first,self.now+timedelta(hours=2),lambda _:parse_dated_changelog(prefix+"This capability is not available to users at this time.</p>",spec))
        self.assertEqual(first["events"][0]["id"],second["events"][0]["id"])
        self.assertIn("summaryZh",first["events"][0])
        self.assertNotIn("summaryZh",second["events"][0])

    def test_higgs_changelog_dates_stage_and_no_promotions(self):
        from scripts.collect_app_updates import parse_higgs_changelog
        page="""<h1>What's new</h1><time>November 26, 2026</time><h2>Seedream 5.5 now supports 4K</h2><ul><li>Improvement</li><li>Models</li></ul><p>Existing model resolution option.</p>
        <time>November 24, 2026</time><h2>MAGI-2</h2><ul><li>Feature</li><li>Models</li></ul><p>Video and sound</p>
        <time>November 21, 2026</time><h2>Editing Room</h2><ul><li>Release</li><li>Video Tools</li></ul>
        <time>November 2, 2026</time><h2>Higgsfield Mangaka</h2><ul><li>Release</li><li>Image Tools</li></ul>
        <time>November 1, 2026</time><h2>Black Friday discount</h2><ul><li>Feature</li><li>Billing</li></ul>
        <h2>Old models</h2><p>Footer</p><script>November 28, 2026</script>"""
        values=list(parse_higgs_changelog(page,{}).values())
        self.assertEqual([v["featureName"] for v in values],["Seedream 5.5 now supports 4K","MAGI-2","Editing Room","Higgsfield Mangaka"])
        self.assertEqual(values[0]["updateType"],"product-improvement")
        self.assertEqual(values[1]["updateType"],"model-integration")
        self.assertEqual(values[3]["publisherCalendarDay"],"2026-11-02")
        self.assertTrue(all(v["claimType"]=="first-party-product-changelog" for v in values))
        with self.assertRaises(ValueError):parse_higgs_changelog("<h2>Models</h2>",{})

    def test_correct_cached_model_improvement_during_cooldown_without_new_observation(self):
        spec={**self.spec,"id":"higgsfield-changelog","type":"higgs-changelog","url":"https://higgsfield.ai/creator-hub/changelog"}
        entry={"featureName":"Seedream 5.5 now supports 4K","publisherCalendarDay":"2026-11-26",
               "publisherLabel":"Improvement","productArea":"Models","updateType":"model-integration",
               "claimType":"first-party-product-changelog","firstObservedAt":"2026-11-27T00:00:00+00:00",
               "lastObservedAt":"2026-11-27T00:00:00+00:00"}
        integration={**entry,"featureName":"MAGI-2","publisherLabel":"Feature"}
        prior={"schema":"app-updates/v1","sources":[{**spec,"status":"observed","lastSuccessAt":entry["lastObservedAt"],
               "nextAttemptAt":(self.now+timedelta(hours=1)).isoformat(),"entries":{"feature":entry,"integration":integration}}],
               "events":[{**entry,"id":"feature","sourceId":spec["id"],"observedAt":entry["firstObservedAt"],"releaseDate":None},
                         {**integration,"id":"integration","sourceId":spec["id"],"observedAt":entry["firstObservedAt"],"releaseDate":None},
                         {**entry,"id":"other-source","sourceId":"other","observedAt":entry["firstObservedAt"],"releaseDate":None}]}
        result=collect({"sources":[spec]},prior,self.now,lambda *_:self.fail("cooldown must not fetch"))
        self.assertEqual(result["summary"]["successfulThisRun"],0)
        self.assertEqual(result["sources"][0]["entries"]["feature"],{**entry,"updateType":"product-improvement"})
        self.assertEqual(result["sources"][0]["entries"]["integration"],integration)
        byid={e["id"]:e for e in result["events"]}
        self.assertEqual(byid["feature"],{**prior["events"][0],"updateType":"product-improvement"})
        self.assertEqual(byid["integration"],prior["events"][1])
        self.assertEqual(byid["other-source"],prior["events"][2])
        self.assertEqual(prior["events"][0]["updateType"],"model-integration")

    def test_dated_changelog_adapter_keeps_real_dates_and_distinct_features(self):
        from scripts.collect_app_updates import parse_dated_changelog
        page="""<h1>Latest Updates</h1><p>2026-11-24</p><h2>Audio processing and track separation</h2><p>Split vocals and background music into independent tracks.</p><h2>Video and timeline audio translation</h2><p>Translate the selected track and retain editable project media.</p><p>2026-11-14</p><h2>Seedance 2.5 Flash is here</h2><p>Generate and extend videos within the creative application.</p><h2>Credit estimates for upscaling</h2><p>See the estimated credits before submitting a job.</p>"""
        rows=list(parse_dated_changelog(page,{"id":"flova-changelog"}).values())
        self.assertEqual(len(rows),3)
        self.assertEqual(rows[0]["publisherCalendarDay"],"2026-11-24")
        self.assertEqual(rows[2]["updateType"],"model-integration")
        self.assertNotIn("releaseDate",rows[2])
        self.assertEqual(rows[0]["updateType"],"product-update")
        tap='<h1>TapNow changelog</h1><p>v2.20.10</p><p>October 13, 2026</p><h2>Preview relighting live</h2><p>Adjust the light and export the image to a canvas.</p>'
        v=next(iter(parse_dated_changelog(tap,{"id":"tapnow-changelog"}).values()))
        self.assertEqual(v["publisherCalendarDay"],"2026-10-13")
        self.assertEqual(v["productVersion"],"v2.20.10")
        with self.assertRaises(ValueError):parse_dated_changelog("<h2>Login</h2>",{"id":"flova-changelog"})

    def test_navigation_only_never_fetches_or_claims_success(self):
        cfg={"sources":[{"id":"libtv","name":"LibTV","vendor":"LibTV","role":"competitor","url":"https://www.liblib.tv/show","type":"navigation-only","links":[]}]}
        result=collect(cfg,{},self.now,lambda *_:self.fail("navigation-only must not fetch"))
        self.assertEqual(result["sources"][0]["status"],"navigation-only")
        self.assertIsNone(result["sources"][0]["lastSuccessAt"])
        self.assertEqual(result["summary"]["successfulThisRun"],0)
        self.assertEqual(result["events"],[])

    def test_aggregate_first_coverage_defers_only_after_both_provider_queries(self):
        from scripts.collect_app_updates import aggregate_coverage
        spec={"aggregateQueryIds":["a","b"],"vendor":"Higgsfield"}
        snapshots=self.readable_fixture()
        def row(key,provider,features,models):
            return {"id":key,"provider":provider,"status":"observed","lastAttemptAt":self.now.isoformat(),"lastSuccessAt":self.now.isoformat(),"counts":{"selectedProductFeatures":features,"selectedModelIntegrations":models}}
        first=row("a","AIHOT",0,4)
        second=row("b","AIPick",3,0)
        self.assertEqual(aggregate_coverage(spec,{"queries":[first]},self.now)["status"],"awaiting-aggregate")
        self.assertEqual(aggregate_coverage(spec,{"queries":[first,second]},self.now)["status"],"aggregate-gap")
        self.assertEqual(aggregate_coverage(spec,{"queries":[first,second]},self.now,snapshots)["status"],"aggregate-covered-sample")
        second["counts"]["selectedProductFeatures"]=0
        result=aggregate_coverage(spec,{"queries":[first,second]},self.now,snapshots)
        self.assertEqual(result["status"],"aggregate-gap")
        self.assertEqual(result["missingLanes"],["selectedProductFeatures"])
        self.assertEqual(aggregate_coverage(spec,{"queries":[first,second]},self.now+timedelta(hours=13))["status"],"awaiting-aggregate")

    def readable_fixture(self):
        return {"AIHOT":{"fetchedAt":self.now.isoformat(),"items":[{"title":"Higgsfield 新功能","selected":True,"publishedAt":self.now.isoformat(),"links":{"original":"https://higgsfield.ai/blog/feature"}},{"title":"MAGI-2 模型接入 Higgsfield","selected":True,"publishedAt":self.now.isoformat(),"links":{"original":"https://higgsfield.ai/blog/model"}}]}}

    def test_aggregate_first_skips_direct_probe_and_preserves_existing_events(self):
        cfg={"sources":[{**self.spec,"vendor":"Higgsfield","aggregateQueryIds":["a","b"]}],"targetedDiscovery":{"intervalMinutes":480,"globalIntervalMinutes":25,"queries":[{"id":"a","term":"Higgsfield","provider":"AIHOT"},{"id":"b","term":"Higgsfield","provider":"AIPick"}]}}
        first=collect(cfg,{},self.now,lambda *_:self.fail("wait for both aggregate queries"),lambda *_:({"selectedProductFeatures":2,"selectedModelIntegrations":0},"a"))
        self.assertEqual(first["sources"][0]["skipReason"],"awaiting-aggregate")
        second=collect(cfg,first,self.now+timedelta(minutes=30),lambda *_:self.fail("no duplicate probe when both lanes covered"),lambda *_:({"selectedProductFeatures":0,"selectedModelIntegrations":2},"b"),snapshots=self.readable_fixture())
        self.assertEqual(second["sources"][0]["skipReason"],"aggregate-covered-sample")
        self.assertEqual(second["summary"]["successfulThisRun"],0)
        self.assertEqual(second["events"],[])

    def test_priority_bands_keep_existing_budget_and_lower_secondary_frequency(self):
        from scripts.collect_app_updates import collect_targeted
        cfg={"maxProvidersPerRun":2,"intervalMinutes":720,"globalIntervalMinutes":25,"queries":[
          {"id":"secondary","term":"Flova","provider":"AIHOT","priority":20,"intervalMinutes":1440},
          {"id":"primary","term":"TapNow","provider":"AIHOT","priority":0,"intervalMinutes":720}]}
        calls=[]
        def fetch(spec,etag):
            calls.append(spec["id"])
            return {"items":1},"e"
        first=collect_targeted(cfg,{},self.now,fetch)
        self.assertEqual(calls,["primary"])
        second=collect_targeted(cfg,first,self.now+timedelta(minutes=30),fetch)
        self.assertEqual(calls,["primary","secondary"])
        secondary=next(x for x in second["queries"] if x["id"]=="secondary")
        self.assertEqual(secondary["nextAttemptAt"],(self.now+timedelta(days=1,minutes=30)).isoformat())

    def test_dual_provider_round_robin_keeps_one_request_each_and_prioritizes_unseen(self):
        from scripts.collect_app_updates import collect_targeted
        cfg={"maxProvidersPerRun":2,"intervalMinutes":720,"globalIntervalMinutes":25,"queries":[
            {"id":"a","term":"Higgsfield","provider":"AIHOT","priority":0},
            {"id":"b","term":"Higgsfield","provider":"AIPick","priority":0},
            {"id":"c","term":"Flova","provider":"AIHOT","priority":10},
            {"id":"d","term":"Flova","provider":"AIPick","priority":10}]}
        calls=[]
        def fetch(spec,etag):
            calls.append(spec["id"])
            return {"items":1},"e"
        first=collect_targeted(cfg,{},self.now,fetch)
        self.assertEqual(calls,["a","b"])
        self.assertEqual(first["attemptedThisRun"],2)
        collect_targeted(cfg,first,self.now+timedelta(minutes=20),fetch)
        self.assertEqual(calls,["a","b"])
        second=collect_targeted(cfg,first,self.now+timedelta(minutes=30),fetch)
        self.assertEqual(calls,["a","b","c","d"])
        self.assertEqual(second["attemptedThisRun"],2)

    def test_platform_coverage_counts_originals_separately_from_hot_mentions(self):
        from scripts.collect_app_updates import snapshot_platform_coverage,platform_key
        platforms=[{"id":"x","label":"X","role":"social","domains":["x.com","twitter.com"]},
                   {"id":"wechat-article","label":"微信公众号","role":"social","domains":["mp.weixin.qq.com"]},
                   {"id":"instagram","label":"Instagram","role":"social","domains":["instagram.com"]}]
        def item(url,selected=True):
            return {"selected":selected,"publishedAt":self.now.isoformat(),"links":{"original":url}}
        snapshots={"AIHOT":{"fetchedAt":self.now.isoformat(),"items":[item("https://x.com/example/status/123?utm_source=a"),item("https://x.com.evil.test/status/123")]},
                   "AIPick":{"fetchedAt":self.now.isoformat(),"items":[item("https://twitter.com/example/status/123"),item("http://mp.weixin.qq.com/s?mid=123"),item("https://instagram.com/p/one",False)],"hotTopics":[{"latestAt":self.now.isoformat(),"sourceNames":["Instagram · creator","X · example"]}]}}
        result=snapshot_platform_coverage(platforms,snapshots,self.now)
        rows={x["id"]:x for x in result["platforms"]}
        self.assertEqual(rows["x"]["originalCount"],1)
        self.assertEqual(rows["x"]["providers"],["AIHOT","AIPick"])
        self.assertEqual(rows["wechat-article"]["originalCount"],1)
        self.assertEqual(rows["instagram"]["status"],"hot-mention-only")
        self.assertEqual(rows["instagram"]["originalCount"],0)
        self.assertIsNone(platform_key("https://x.com.evil.test/status/123",platforms))
        self.assertIsNone(platform_key("https://x.com:8000/status/123",platforms))
        self.assertIsNone(platform_key("https://user@x.com/status/123",platforms))

    def test_platform_coverage_rejects_non_content_urls_and_story_representatives(self):
        from scripts.collect_app_updates import platform_key,snapshot_platform_coverage
        platforms=[{"id":"x","label":"X","role":"social","domains":["x.com","twitter.com"]},
                   {"id":"wechat-article","label":"微信公众号","role":"social","domains":["mp.weixin.qq.com"]},
                   {"id":"douyin","label":"抖音","role":"social","domains":["douyin.com"]},
                   {"id":"youtube","label":"YouTube","role":"social","domains":["youtube.com","youtu.be"]},
                   {"id":"instagram","label":"Instagram","role":"social","domains":["instagram.com"]}]
        for url in ("https://x.com","https://x.com/Higgsfield","https://x.com/search?q=Higgsfield",
                    "https://mp.weixin.qq.com/","https://mp.weixin.qq.com/s",
                    "https://www.douyin.com/user/123","https://youtube.com/@creator",
                    "https://youtu.be/","https://instagram.com/creator/","https://x.com:80/a/status/123"):
            with self.subTest(url=url):
                self.assertIsNone(platform_key(url,platforms))
        for url,key in (("https://x.com/Higgsfield/status/123","x"),
                        ("https://www.douyin.com/video/123","douyin"),
                        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ","youtube"),
                        ("https://youtu.be/dQw4w9WgXcQ","youtube"),
                        ("https://instagram.com/reel/ABC123/","instagram"),
                        ("http://mp.weixin.qq.com/s?mid=123","wechat-article")):
            with self.subTest(url=url):
                self.assertEqual(platform_key(url,platforms),key)
        item={"selected":True,"publishedAt":self.now.isoformat(),"links":{"original":"https://x.com/a/status/123","story":"https://aipick.news/story/abc"}}
        coverage=snapshot_platform_coverage(platforms,{"AIPick":{"fetchedAt":self.now.isoformat(),"items":[item]}},self.now)
        self.assertEqual(coverage["platforms"][0]["originalCount"],0)

    def test_refresh_coverage_uses_final_snapshot_without_rewriting_probe_state(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from scripts.collect_app_updates import refresh_platform_coverage
        cfg={"monitoredPlatforms":[{"id":"x","label":"X","role":"social","domains":["x.com"]}]}
        previous={"schema":"app-updates/v1","checkedAt":self.now.isoformat(),
                  "sources":[{"id":"source","lastSuccessAt":self.now.isoformat()}],
                  "targetedDiscovery":{"attemptedThisRun":1},"events":[{"id":"event"}],
                  "platformCoverage":{"checkedAt":self.now.isoformat()}}
        later=self.now+timedelta(minutes=2)
        item={"selected":True,"publishedAt":later.isoformat(),"links":{"original":"https://x.com/a/status/123"}}
        with TemporaryDirectory() as tmp:
            directory=Path(tmp)
            (directory/"aihot-items.json").write_text(json.dumps({"fetchedAt":self.now.isoformat(),"items":[]}),encoding="utf-8")
            file=directory/"aipick-data.json"
            file.write_text(json.dumps({"fetchedAt":self.now.isoformat(),"items":[]}),encoding="utf-8")
            early=refresh_platform_coverage(cfg,previous,directory,self.now)
            file.write_text(json.dumps({"fetchedAt":later.isoformat(),"items":[item]}),encoding="utf-8")
            final=refresh_platform_coverage(cfg,early,directory,later)
        self.assertEqual(early["platformCoverage"]["platforms"][0]["originalCount"],0)
        self.assertEqual(final["platformCoverage"]["platforms"][0]["originalCount"],1)
        self.assertEqual(final["platformCoverage"]["sources"][1]["fetchedAt"],later.isoformat())
        derived={"platformCoverage","propagationSources","competitorGapDiagnostics","modelWatchSharedLeads"}
        self.assertEqual({k:v for k,v in final.items() if k not in derived},
                         {k:v for k,v in previous.items() if k not in derived})

    def test_p1_final_snapshot_learning_and_diagnostics(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from scripts.collect_app_updates import refresh_platform_coverage
        cfg={"monitoredPlatforms":[{"id":"x","label":"X","role":"social","domains":["x.com"]}]}
        now=self.now
        previous={"schema":"app-updates/v1","checkedAt":now.isoformat(),"sources":[],"events":[],"targetedDiscovery":{"queries":[]}}
        def item(title,handle,number):
            return {"title":title,"selected":True,"publishedAt":now.isoformat(),"links":{"original":f"https://x.com/{handle}/status/{number}"}}
        items=[item("Higgsfield 新功能 Magic 上线","a",1),item("Higgsfield 新功能 Magic 上线","b",2),item("LibTV 新功能 CanvasPro 上线","a",3)]
        with TemporaryDirectory() as tmp:
            directory=Path(tmp)
            (directory/"aipick-data.json").write_text(json.dumps({"fetchedAt":now.isoformat(),"items":items}),encoding="utf-8")
            result=refresh_platform_coverage(cfg,previous,directory,now)
            repeat=refresh_platform_coverage(cfg,result,directory,now)
        self.assertEqual(result,repeat)
        by={r["label"]:r for r in result["propagationSources"]["candidates"]}
        self.assertEqual(by["@a"]["distinctEvents"],2)
        self.assertEqual(by["@a"]["exclusiveObservedEvents"],1)
        self.assertEqual(by["@a"]["sharedObservedEvents"],1)
        self.assertEqual(by["@b"]["exclusiveObservedEvents"],0)
        self.assertEqual(by["@a"]["recentSevenDayEvents"],2)
        rows={r["brand"]:r for r in result["competitorGapDiagnostics"]["brands"]}
        self.assertIn("official-source-missing",rows["Updream"]["gaps"])
        self.assertIn("aggregate-query-missing",rows["ShotLab"]["gaps"])
        self.assertEqual(result["checkedAt"],previous["checkedAt"])

    def test_public_product_surfaces_are_scoped_and_not_release_facts(self):
        from scripts.collect_app_updates import parse_product_surface
        hf={**self.spec,"id":"higgsfield-home","url":"https://higgsfield.ai/","type":"product-surface"}
        page="""<main>Higgsfield New drops <a href="/cinema-studio">Cinema Studio</a>
        <a href="/property-studio">Property Studio New</a><a href="/editing-room" aria-label="Open Higgsfield Editing Room">Editing Room</a>
        <a href="https://higgsfield.ai.evil.test/fake-studio">Fake Studio</a>
        <div hidden><a href="/hidden-studio">Hidden Studio</a></div><a href="/pricing">Discount</a></main>"""
        rows=parse_product_surface(page,hf)
        self.assertEqual({v["featureName"] for v in rows.values()},{"Cinema Studio","Property Studio","Higgsfield Editing Room"})
        self.assertTrue(all(v["claimType"]=="first-party-product-surface" and "publisherCalendarDay" not in v for v in rows.values()))
        lib={**self.spec,"id":"libtv-home","url":"https://www.liblib.tv/","type":"product-surface"}
        html="<main>LibTV 版本更新记录 新建画布创作 <span>LibTV 画布</span><span>LibTV 3D-BOX</span><h2>最近上新</h2><div>元素替换New</div><div>大赛New</div><h2>创作精选</h2><div>其他功能New</div></main>"
        values=list(parse_product_surface(html,lib).values())
        self.assertEqual({v["featureName"] for v in values},{"LibTV 画布","LibTV 3D-BOX","元素替换New"})
        with self.assertRaises(ValueError):parse_product_surface("<main>登录</main>",lib)
        first=collect({"sources":[hf]}, {},self.now,lambda _:rows)
        second=collect({"sources":[hf]},first,self.now+timedelta(hours=1),lambda _:parse_product_surface(page.replace("</main>",'<a href="/comic-studio">Comic Studio</a></main>'),hf))
        self.assertTrue(all(e["kind"]=="baseline-product-surface" and e["releaseDate"] is None for e in first["events"]))
        changes=[e for e in second["events"] if e["kind"]=="new-product-surface"]
        self.assertEqual([e["featureName"] for e in changes],["Comic Studio"])
        self.assertIsNone(changes[0]["releaseDate"])

    def test_libtv_home_domain_migration_keeps_baseline_and_backoff(self):
        import json
        from pathlib import Path
        from scripts.collect_app_updates import PRODUCT_SURFACES, parse_product_surface
        config = json.loads((Path(__file__).resolve().parents[1] / "config/app-update-sources.json").read_text())
        configured = next(x for x in config["sources"] if x["id"] == "libtv-home")
        canonical = "https://www.liblib.tv/"
        self.assertEqual(configured["url"], canonical)
        self.assertEqual(PRODUCT_SURFACES["libtv-home"], canonical)
        spec = {**self.spec, **configured, "aggregateQueryIds": []}
        page = "<main>LibTV 版本更新记录 新建画布创作 <p>LibTV 画布</p></main>"
        old = {**spec, "url": "https://www.liblib.tv/", "surfaceParserVersion": 2,
               "lastSuccessAt": (self.now-timedelta(days=1)).isoformat(),
               "nextAttemptAt": (self.now+timedelta(hours=1)).isoformat(), "entries": {}}
        previous = {"schema":"app-updates/v1", "sources":[old], "events":[]}
        deferred = collect({"sources":[spec]}, previous, self.now, lambda _: self.fail("honor existing cooldown"))
        self.assertTrue(deferred["sources"][0]["deferred"])
        first = collect({"sources":[spec]}, deferred, self.now+timedelta(hours=1),
                        lambda _: parse_product_surface(page,spec))
        item, = first["events"]
        self.assertEqual(item["kind"], "baseline-product-surface")
        self.assertEqual(item["sourceUrl"], canonical)
        self.assertIsNone(item["releaseDate"])
        with self.assertRaises(ValueError):
            parse_product_surface(page, {**spec, "url": "https://www.libtv.com/"})

    def test_libtv_explicit_lifecycle_notices_are_observations_not_inferred_withdrawals(self):
        from scripts.collect_app_updates import parse_product_surface
        spec={**self.spec,"id":"libtv-home","url":"https://www.liblib.tv/","type":"product-surface"}
        page="<main>LibTV 版本更新记录 新建画布创作<h2>最近上新</h2><p>Seedance 2.0 模型即将下架</p><p>旧插件已下架</p><p>模型是否已下架？</p><p>下架风险提示</p><h2>创作精选</h2><p>其他模型正式下架</p></main>"
        records=parse_product_surface(page,spec)
        self.assertEqual({r["featureName"] for r in records.values()},{"Seedance 2.0 模型即将下架","旧插件已下架"})
        self.assertTrue(all(r["productArea"]=="首页官方通知" and r["claimType"]=="first-party-product-surface" and "publisherCalendarDay" not in r for r in records.values()))
        self.assertTrue(all(r.get("surfaceStage")=="lifecycle-notice" for r in records.values()))
        first=collect({"sources":[spec]}, {},self.now,lambda _:records)
        self.assertTrue(all(e["releaseDate"] is None for e in first["events"]))

    def test_libtv_whole_product_updates_and_non_feature_exclusions(self):
        from scripts.collect_app_updates import parse_product_surface
        spec={**self.spec,"id":"libtv-home","url":"https://www.liblib.tv/","type":"product-surface"}
        page="""<main><nav>首页项目资产插件</nav><span>LibTV 画布</span><span>版本更新记录</span><span>新建画布创作</span>
        <h2>最近上新</h2><p>新增资产共享功能</p><p>智能剪辑支持字幕导出</p><p>插件系统升级</p>
        <p>MAGI-2独家首发·低至12积分/秒</p><p>全新AI视频课程</p><p>电影节活动上线</p><p>会员优惠上线</p>
        <h2>创作精选</h2><p>角色资产新功能上线</p></main>"""
        labels={v["featureName"] for v in parse_product_surface(page,spec).values()}
        self.assertTrue({"项目","资产","插件","新增资产共享功能","智能剪辑支持字幕导出","插件系统升级","MAGI-2独家首发"}<=labels)
        self.assertFalse({"全新AI视频课程","电影节活动上线","会员优惠上线","角色资产新功能上线"}&labels)

    def test_real_surface_markup_identity_and_parser_upgrade(self):
        from scripts.collect_app_updates import parse_product_surface
        lib={**self.spec,"id":"libtv-home","url":"https://www.liblib.tv/","type":"product-surface"}
        html="""<main>LibTV 版本更新记录 新建画布创作<h2>最近上新</h2>
        <div><span>MAGI-2</span><span>独家首发</span></div>
        <div><span>Seedance</span><span>2.5 Flash</span><span>模型上新</span></div>
        <div><span>Seedream 5.5</span><span>模型上新</span></div>
        <div>模型上新</div><h2>创作精选</h2></main>"""
        names={e["featureName"] for e in parse_product_surface(html,lib).values()}
        self.assertEqual(names,{"MAGI-2独家首发","Seedance 2.5 Flash模型上新","Seedream 5.5模型上新"})
        hf={**self.spec,"id":"higgsfield-home","url":"https://higgsfield.ai/","type":"product-surface"}
        page="""<main>Higgsfield New drops <a href="/cinema-studio">Cinema Studio</a>
        <a href="/editing-room">Editing Room</a><a href="/editing-room">Higgsfield Editing Room Change the angle of any video</a>
        <a href="/miracle">Miracle Soon</a><a href="/ai/video?model=genjutsu">Genjutsu Top</a>
        <a href="/plugins/after-effects">Plugins</a><a href="/mcp?tab=claude">MCP for Claude</a>
        <a href="/supercomputer">Agentic</a><a href="/supercomputer">Supercomputer</a>
        <a href="/shorts-studio">View all presets</a></main>"""
        fresh=parse_product_surface(page,hf)
        self.assertEqual(len(fresh),7)
        self.assertEqual(len([x for x in fresh.values() if x["featureUrl"].endswith("/editing-room")]),1)
        self.assertEqual(next(x for x in fresh.values() if x["featureName"]=="Miracle")["surfaceStage"],"coming-soon")
        self.assertTrue(any(x["featureUrl"].endswith("?model=genjutsu") for x in fresh.values()))
        previous={"schema":"app-updates/v1","sources":[{**hf,"lastSuccessAt":(self.now-timedelta(hours=1)).isoformat(),"entries":{"old":{"featureName":"View all presets","claimType":"first-party-product-surface"}}}],"events":[]}
        migrated=collect({"sources":[hf]},previous,self.now,lambda _:fresh)
        self.assertTrue(all(e["kind"]=="baseline-product-surface" for e in migrated["events"]))
        self.assertFalse(migrated["sources"][0]["entries"]["old"]["visibleInLatestRead"])

    def test_model_watch_from_verified_recent_release_shares_existing_budget(self):
        from scripts.collect_app_updates import collect_targeted, model_watch_queries, model_watch_counts
        release={"modelName":"Seedance 3.5","modelFamilyId":"seedance","modelVersionId":"seedance-3-5","category":"video",
                 "publishedAt":self.now.date().isoformat(),"verifiedAt":self.now.date().isoformat(),
                 "evidenceType":"official-release","url":"https://example.org/official"}
        bad=[{**release,"modelName":"Seedance 9.9","verificationStatus":"pending"},
             {**release,"modelName":"Seedance 3.5?bad"},
             {**release,"publishedAt":"2026-01-01"}]
        queries=model_watch_queries([release,*bad],self.now)
        self.assertEqual(len(queries),2)
        self.assertEqual({q["provider"] for q in queries},{"AIHOT","AIPick"})
        calls=[]
        cfg={"maxProvidersPerRun":2,"intervalMinutes":720,"globalIntervalMinutes":25,"queries":[
            {"id":"hf","term":"Higgsfield","provider":"AIHOT","priority":0}]}
        def fetch(q,etag):
            calls.append(q["id"])
            return {"items":1},"e"
        first=collect_targeted(cfg,{},self.now,fetch,releases=[release])
        self.assertEqual(first["attemptedThisRun"],2)
        self.assertTrue(all(x.startswith("model-watch-") for x in calls))
        blocked=collect_targeted(cfg,first,self.now+timedelta(minutes=10),fetch,releases=[release])
        self.assertEqual(blocked["attemptedThisRun"],0)
        later=collect_targeted(cfg,blocked,self.now+timedelta(minutes=30),fetch,releases=[release])
        self.assertEqual(later["attemptedThisRun"],1)
        self.assertEqual(calls[-1],"hf")
        rows=[{"selected":True,"title":"Higgsfield 接入 Seedance 3.5","links":{"original":"https://example.org/1"}},
              {"selected":True,"title":"LibTV Seedance 3.50","links":{"original":"https://example.org/2"}}]
        result=model_watch_counts(rows,"Seedance 3.5")
        self.assertEqual(result["Higgsfield"],1)
        self.assertEqual(result["LibTV"],0)

    def test_model_watch_reads_explicit_adoption_in_summary_without_promoting_claims(self):
        from scripts.collect_app_updates import model_watch_counts
        title="字节 Seed 发布 Seed Audio 1.5，支持视频参考与音频分轨"
        def row(summary,url="https://example.org/news/audio",**extra):
            return {"selected":True,"title":title,"summary":summary,"links":{"original":url},**extra}
        # Minimal paraphrase of actual 2026-11-30 AIHOT/AIPick snapshots.
        actual=row("目前 Seed Audio 1.5 已上线即梦、剪映，API 将于本周上线火山引擎。")
        listed=row("Seed Audio 1.5 已接入 LibTV、TapNow、即梦。","https://example.org/news/other")
        first=model_watch_counts([actual,actual],"Seed Audio 1.5")
        self.assertEqual({k:v for k,v in first.items() if v},{"即梦":1})
        second=model_watch_counts([listed],"Seed Audio 1.5")
        self.assertEqual({k:v for k,v in second.items() if v},{"LibTV":1,"TapNow":1,"即梦":1})
        result=model_watch_counts([actual,actual,listed],"Seed Audio 1.5")
        self.assertEqual(result["即梦"],2)
        self.assertEqual(result["LibTV"],1)
        self.assertEqual(result["TapNow"],1)
        for summary in ("Seed Audio 1.5 即将上线 LibTV。","Seed Audio 1.5 尚未接入 TapNow。",
                        "Seed Audio 1.50 已上线即梦。","Seed Audio 1.5 已发布。LibTV 已上线另一功能。",
                        "Seed Audio 1.5 与 LibTV 对比。"):
            self.assertFalse(any(model_watch_counts([row(summary)],"Seed Audio 1.5").values()),summary)

    def test_propagation_source_learning_distinct_events_and_unverified_labels(self):
        from scripts.collect_app_updates import propagation_source_learning
        cfg={"monitoredPlatforms":[{"id":"x","domains":["x.com"]},{"id":"douyin","domains":["douyin.com"]},{"id":"wechat-article","domains":["mp.weixin.qq.com"]},{"id":"youtube","domains":["youtube.com"]}]}
        def item(title,url,label):
            return {"title":title,"selected":True,"publishedAt":self.now.isoformat(),"links":{"original":url},"source":{"name":label}}
        items=[item("实测 Higgsfield 新功能 Magic","https://x.com/artist/status/123","X · Artist"),
               item("Higgsfield 新功能 Magic 上线","https://x.com/ARTIST/status/456","X · Artist"),
               item("实测 LibTV 新功能 Magic","https://x.com/artist/status/789","X · Artist"),
               item("实测 LibTV 新功能 Magic","https://www.douyin.com/video/123","抖音 · 热点搜「Magic」"),
               item("实测 LibTV 新功能 Magic","https://mp.weixin.qq.com/s?__biz=abc&mid=1","公众号 · 媒体A"),
               item("实测 LibTV 新功能 Magic","https://www.youtube.com/watch?v=12345678901","Creator A"),
               item("LibTV 新功能 Magic 优惠体验","https://x.com/promo/status/123","X · Promo")]
        snapshots={"AIPick":{"fetchedAt":self.now.isoformat(),"items":items}}
        first=propagation_source_learning(cfg,{},snapshots,[],self.now)
        self.assertEqual(len(first["observations"]),4)
        by={r["label"]:r for r in first["candidates"]}
        self.assertEqual(by["@artist"]["distinctEvents"],2)
        self.assertEqual(by["@artist"]["brands"],["Higgsfield","LibTV"])
        self.assertEqual(by["媒体A"]["identity"],"publisher-id-in-post-url")
        self.assertEqual(by["Creator A"]["identity"],"upstream-attributed-label")
        self.assertNotIn("profileUrl",by["Creator A"])
        self.assertEqual(propagation_source_learning(cfg,first,snapshots,[],self.now),first)
        self.assertEqual(propagation_source_learning(cfg,first,{},[],self.now+timedelta(days=30))["observations"],[])

    def test_named_propagation_gap_reuses_official_probe_and_respects_existing_cooldown(self):
        from scripts.collect_app_updates import propagation_official_gap
        spec={"id":"hf","name":"Higgsfield","vendor":"Higgsfield","type":"higgs-changelog","url":"https://higgsfield.ai/creator-hub/changelog","links":[],"minIntervalMinutes":360,"aggregateQueryIds":["a","b"]}
        def item(title,url):
            return {"title":title,"selected":True,"publishedAt":self.now.isoformat(),"links":{"original":url}}
        first=item("实测 Higgsfield 新功能 Magic","https://example.org/one")
        second=item("Higgsfield 新功能 Magic 上线","https://mp.weixin.qq.com/s/exampletwo")
        duplicate=item("实测 Higgsfield 新功能 Magic","https://example.org/one?utm_source=duplicate")
        snapshots={"AIPick":{"fetchedAt":self.now.isoformat(),"items":[first,duplicate,second,item("Higgsfield 新功能 Magic 折扣体验","https://example.org/promo")]}}
        self.assertEqual(propagation_official_gap(spec,{},snapshots,self.now),["Magic"])
        single={"AIPick":{**snapshots["AIPick"],"items":[first,duplicate]}}
        self.assertEqual(propagation_official_gap(spec,{},single,self.now),[])
        prior={"schema":"app-updates/v1","sources":[{**spec,"lastSuccessAt":self.now.isoformat()}],"events":[]}
        self.assertEqual(propagation_official_gap(spec,prior,snapshots,self.now),[])
        prior={"schema":"app-updates/v1","sources":[{**spec,"nextAttemptAt":(self.now+timedelta(hours=1)).isoformat()}],"events":[]}
        cfg={"sources":[spec],"targetedDiscovery":{"intervalMinutes":720,"globalIntervalMinutes":25,"queries":[{"id":"a","term":"Higgsfield","provider":"AIHOT"},{"id":"b","term":"Higgsfield","provider":"AIPick"}]}}
        got=collect(cfg,prior,self.now,lambda _:self.fail("honor cooldown"),lambda *_:({"items":0},"e"),snapshots=snapshots)
        self.assertEqual(got["sources"][0]["propagationGap"],["Magic"])
        self.assertTrue(got["sources"][0]["deferred"])
        calls=[]
        got=collect(cfg,{},self.now,lambda source:(calls.append(source["id"]) or {}),lambda *_:({"items":0},"e"),snapshots=snapshots)
        self.assertEqual(calls,["hf"])
        self.assertEqual(got["sources"][0]["propagationGap"],["Magic"])
        self.assertEqual(got["events"],[])

    def test_model_watch_gap_enables_existing_official_probe_but_respects_cooldown(self):
        from scripts.collect_app_updates import model_watch_official_gap
        spec={"id":"hf","name":"Higgsfield","vendor":"Higgsfield","type":"higgs-changelog","url":"https://higgsfield.ai/creator-hub/changelog","links":[],"minIntervalMinutes":360}
        rows=[{"modelWatch":True,"modelFamilyId":"seedance","modelVersionId":"35","term":"Seedance 3.5",
               "provider":provider,"publisherCalendarDay":self.now.date().isoformat(),"lastAttemptAt":self.now.isoformat()} for provider in ("AIHOT","AIPick")]
        self.assertEqual(model_watch_official_gap(spec,{"queries":rows[:1]},{},self.now),[])
        self.assertEqual(model_watch_official_gap(spec,{"queries":rows},{},self.now),["Seedance 3.5"])
        prior={"sources":[spec],"events":[{"sourceId":"hf","claimType":"first-party-product-changelog","updateType":"model-integration",
               "featureName":"Seedance 3.5","publisherCalendarDay":self.now.date().isoformat()}]}
        self.assertEqual(model_watch_official_gap(spec,{"queries":rows},prior,self.now),[])
        self.assertEqual(model_watch_official_gap(spec,{"queries":rows},{},self.now+timedelta(hours=13)),[])
        release={"modelName":"Seedance 3.5","modelFamilyId":"seedance","modelVersionId":"35","category":"video",
                 "publishedAt":self.now.date().isoformat(),"verifiedAt":self.now.date().isoformat(),
                 "evidenceType":"official-release","url":"https://example.org/official"}
        cfg={"sources":[{**spec,"aggregateQueryIds":["a","b"]}],"targetedDiscovery":{"intervalMinutes":720,"globalIntervalMinutes":25,
             "maxProvidersPerRun":2,"queries":[{"id":"a","term":"Higgsfield","provider":"AIHOT"},{"id":"b","term":"Higgsfield","provider":"AIPick"}]}}
        previous={"schema":"app-updates/v1","sources":[{**spec,"nextAttemptAt":(self.now+timedelta(hours=1)).isoformat()}],"events":[]}
        got=collect(cfg,previous,self.now,lambda _:self.fail("must honor source cooldown"),lambda *_:({"items":0},"e"),releases=[release])
        self.assertEqual(got["sources"][0]["modelWatchGap"],["Seedance 3.5"])
        self.assertTrue(got["sources"][0]["deferred"])
        self.assertEqual(got["summary"]["successfulThisRun"],0)

    def test_single_fresh_model_mention_can_fill_provider_gap_without_confirming_adoption(self):
        from scripts.collect_app_updates import model_watch_official_gap, collect
        now=datetime(2026,11,30,6,tzinfo=timezone.utc)
        spec={"id":"libtv-home","name":"LibTV","vendor":"LibTV","type":"product-surface",
              "url":"https://www.liblib.tv/","links":[],"minIntervalMinutes":360}
        base={"modelWatch":True,"modelFamilyId":"magi-2","modelVersionId":"magi-2",
              "term":"MAGI-2","publisherCalendarDay":"2026-11-24"}
        stale={**base,"provider":"AIHOT","status":"unavailable",
               "lastAttemptAt":(now-timedelta(days=1)).isoformat()}
        fresh={**base,"provider":"AIPick","status":"unchanged","lastSuccessAt":now.isoformat(),
               "lastAttemptAt":now.isoformat(),"counts":{"modelWatchBrandMentions":{"LibTV":1}}}
        target={"queries":[stale,fresh]}
        self.assertEqual(model_watch_official_gap(spec,target,{},now),["MAGI-2"])
        self.assertEqual(model_watch_official_gap({**spec,"vendor":"Flova"},target,{},now),[])
        for patch in ({"status":"unavailable"},{"error":"HTTPError"},
                      {"lastSuccessAt":(now-timedelta(hours=13)).isoformat()},
                      {"lastSuccessAt":(now+timedelta(hours=1)).isoformat()},
                      {"counts":{"modelWatchBrandMentions":{"LibTV":0}}},
                      {"counts":{"modelWatchBrandMentions":{"LibTV":True}}}):
            self.assertEqual(model_watch_official_gap(spec,{"queries":[stale,{**fresh,**patch}]},{},now),[],patch)
        prior={"sources":[spec],"events":[{"sourceId":"libtv-home","claimType":"first-party-product-changelog",
               "updateType":"model-integration","featureName":"MAGI-2","publisherCalendarDay":"2026-11-24"}]}
        self.assertEqual(model_watch_official_gap(spec,target,prior,now),[])
        self.assertEqual(model_watch_official_gap(spec,target,{},now+timedelta(days=1)),[])
        self.assertEqual(model_watch_official_gap(spec,{"queries":[fresh]}, {},now),[])

    def test_verified_sensenova_image_model_fills_existing_third_watch_slot(self):
        from scripts.collect_app_updates import model_watch_queries, valid_watch_term, model_watch_pattern
        now=datetime(2026,11,30,6,tzinfo=timezone.utc)
        def row(name,category):
            return {"modelName":name,"modelFamilyId":name,"modelVersionId":name,
                    "category":category,"publishedAt":"2026-11-24","verifiedAt":"2026-11-24",
                    "evidenceType":"official-release","url":"https://example.org/release"}
        watches=model_watch_queries([row("MAGI-2","video"),row("Niji 8","image"),row("SenseNova U1.6","image")],now)
        self.assertEqual(len(watches),6)
        self.assertEqual({q["term"] for q in watches},{"MAGI-2","Niji 8","SenseNova U1.6"})
        self.assertTrue(valid_watch_term("SenseNova U1.6"))
        self.assertFalse(valid_watch_term("SenseNova U1.6?bad"))
        self.assertFalse(model_watch_pattern("SenseNova U1.6").search("SenseNova U1.60"))
        self.assertFalse(model_watch_queries([{**row("SenseNova U1.6","image"),"verificationStatus":"pending"}],now))

    def test_seed_audio_explicit_publisher_lead_starts_watch_without_release_promotion(self):
        from scripts.product_model_watch import official_watch_leads, model_watch_queries, valid_watch_term
        now=datetime(2026,11,30,12,30,tzinfo=timezone.utc)
        row={"id":"0adb7b98b07b1cdcf1","modelFamilyId":"seed-audio","category":"audio",
             "title":"从音频创作走向专业生产｜Seed Audio 1.5 正式发布",
             "url":"https://seed.bytedance.com/zh/blog/introducing-seed-audio-1-5-audio-creation-for-professional-production",
             "publishedAt":"2026-11-30T00:00:00Z","verificationStatus":"pending","updateType":"release"}
        self.assertTrue(valid_watch_term("Seed Audio 1.5"))
        self.assertTrue(valid_watch_term("SeedAudio 1.5"))
        leads=official_watch_leads([row],now)
        self.assertEqual(len(leads),1)
        self.assertEqual(leads[0]["verificationStatus"],"pending")
        watches=model_watch_queries(leads,now)
        self.assertEqual({q["provider"] for q in watches},{"AIHOT","AIPick"})
        self.assertTrue(all(q["watchLead"] and q["priority"]==-10 for q in watches))
        for patch in ({"url":"https://example.org/zh/blog/model"},{"title":"Seed Audio 1.5 即将正式发布"},{"title":"Seed Audio 1.5"},{"publishedAt":"2026-12-01"},{"publishedAt":"2026-11-20"},{"verificationStatus":"confirmed"},{"updateType":"announcement"}):
            self.assertEqual(official_watch_leads([{**row,**patch}],now),[])
        verified={**leads[0],"modelVersionId":"seed-audio-1-5","verificationStatus":"confirmed","verifiedAt":"2026-11-30","evidenceType":"official-release"}
        self.assertEqual(len(model_watch_queries([verified,*leads],now)),2)
        dual={**verified,"evidenceType":"automatic-dual-official","watchLead":False}
        self.assertEqual(len(model_watch_queries([dual],now)),2)
        self.assertTrue(all(not q.get("watchLead") for q in model_watch_queries([dual],now)))

    def test_intake_direct_proof_can_start_other_model_watch(self):
        from scripts.product_model_watch import official_watch_leads,model_watch_queries
        now=datetime(2026,11,30,12,tzinfo=timezone.utc)
        row={"id":"release-1","modelFamilyId":"seedance","category":"video","title":"Seedance 3.5 正式发布",
             "url":"https://seed.bytedance.com/zh/blog/seedance","publishedAt":"2026-11-30","verificationStatus":"pending","updateType":"release"}
        item={"modelFamilyId":"seedance","modelName":"Seedance 3.5","status":"needs-version-verification","articleDates":["2026-11-30"],
              "officialArticleUrls":[row["url"]],"proofIds":["direct-release-1"]}
        self.assertEqual(len(model_watch_queries(official_watch_leads([row],now,{"items":[item]}),now)),2)
        for patch in ({"proofIds":["other"]},{"status":"publication-date-conflict"},{"articleDates":["2026-11-29"]},{"officialArticleUrls":["https://example.org"]}):
            self.assertFalse(official_watch_leads([row],now,{"items":[{**item,**patch}]}))

    def test_shared_model_watch_recovers_later_reports_without_query(self):
        from scripts.product_source_coverage import shared_model_watch_leads
        now=datetime(2026,11,30,16,33,tzinfo=timezone.utc)
        q={"modelWatch":True,"term":"Seed Audio 1.5","modelFamilyId":"seed-audio","publisherCalendarDay":"2026-11-30"}
        row={"title":"Seed Audio 1.5 影像级音频模型上线 LibTV","selected":True,
             "publishedAt":"2026-11-30T11:32:46Z","links":{"original":"https://www.douyin.com/video/7713925986894548287"}}
        snap={"items":[row],"itemsValidatedAt":now.isoformat()}
        result=shared_model_watch_leads({"queries":[q,q]},{"AIHOT":snap,"AIPick":snap},now)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]["brand"],"LibTV")
        self.assertEqual(result[0]["providers"],["AIHOT","AIPick"])
        self.assertEqual(result[0]["claimType"],"aggregate-model-watch-lead")
        self.assertEqual(shared_model_watch_leads({"queries":[q]},{"AIHOT":{**snap,"itemsValidatedAt":"2026-11-29T00:00:00Z"}},now),[])
        self.assertEqual(shared_model_watch_leads({"queries":[q]},{"AIHOT":{**snap,"items":[{**row,"links":{**row["links"],"story":"https://example.org"}}]}},now),[])

    def test_model_watch_matches_spacing_without_collapsing_variants(self):
        from scripts.collect_app_updates import model_watch_pattern
        p=model_watch_pattern("MAGI-2")
        self.assertTrue(p.search("Higgsfield 接入 MAGI 2"))
        self.assertTrue(p.search("MAGI2模型上新"))
        self.assertFalse(p.search("MAGI-20"))
        self.assertFalse(p.search("MAGI-2.1"))
        self.assertFalse(p.search("MAGI-2-fast"))
        p=model_watch_pattern("Seedance 3.5")
        self.assertFalse(p.search("Seedance 3.5 Pro"))
        self.assertTrue(p.search("Seedance 3.5 视频模型"))

    def test_first_primary_model_watch_outranks_overdue_brand_and_older_model(self):
        from scripts.collect_app_updates import collect_targeted
        now=datetime(2026,11,28,8,tzinfo=timezone.utc)
        cfg={"maxProvidersPerRun":2,"intervalMinutes":720,"globalIntervalMinutes":25,
             "queries":[{"id":"routine","term":"Flova","provider":"AIHOT","priority":20}]}
        def model(name,day):
            return {"modelName":name,"modelFamilyId":name,"modelVersionId":name,
                    "category":"video","publishedAt":day,"verifiedAt":day,
                    "evidenceType":"official-release","url":"https://example.org/official"}
        releases=[model("MAGI-2","2026-11-26"),model("Seedance 3.5","2026-11-28")]
        old={"queries":[{**cfg["queries"][0],"queuedAt":(now-timedelta(hours=25)).isoformat()}]}
        calls=[]
        def fetch(q,etag):
            calls.append((q["provider"],q["term"]))
            return {"items":0},"tag"
        first=collect_targeted(cfg,old,now,fetch,releases=releases)
        self.assertEqual(first["attemptedThisRun"],2)
        self.assertEqual({provider for provider,term in calls},{"AIHOT","AIPick"})
        self.assertTrue(all(term=="Seedance 3.5" for provider,term in calls))
        calls.clear()
        second=collect_targeted(cfg,first,now+timedelta(minutes=30),fetch,releases=releases)
        self.assertEqual(second["attemptedThisRun"],2)
        self.assertTrue(all(term=="MAGI-2" for provider,term in calls))

    def test_old_ordinary_query_gets_slot_before_repeated_watch(self):
        from scripts.collect_app_updates import collect_targeted
        cfg={"maxProvidersPerRun":1,"intervalMinutes":720,"globalIntervalMinutes":25,
             "queries":[{"id":"secondary","term":"Flova","provider":"AIHOT","priority":20}]}
        row={"modelName":"MAGI-2","modelFamilyId":"magi","modelVersionId":"2","category":"video",
             "publishedAt":self.now.date().isoformat(),"verifiedAt":self.now.date().isoformat(),
             "evidenceType":"official-release","url":"https://example.org/official"}
        from scripts.collect_app_updates import model_watch_queries
        watches=model_watch_queries([row],self.now)
        old={"queries":[{**cfg["queries"][0],"queuedAt":(self.now-timedelta(hours=25)).isoformat()},
                        *[{**w,"lastAttemptAt":(self.now-timedelta(hours=7)).isoformat()} for w in watches]]}
        calls=[]
        def fetch(q,etag):
            calls.append(q["id"])
            return {"items":0},"tag"
        got=collect_targeted(cfg,old,self.now,fetch,releases=[row])
        self.assertEqual(calls,["secondary"])
        self.assertEqual(got["attemptedThisRun"],1)

    def test_readable_coverage_rejects_stale_snapshots_and_report_only_links(self):
        from scripts.collect_app_updates import readable_competitor_lanes
        snapshots=self.readable_fixture()
        self.assertEqual(len(readable_competitor_lanes(snapshots,"Higgsfield",self.now)),2)
        snapshots["AIHOT"]["items"][1]["links"]["story"]="https://aihot.news/story/test"
        self.assertEqual(readable_competitor_lanes(snapshots,"Higgsfield",self.now),{"selectedProductFeatures"})
        snapshots["AIHOT"]["fetchedAt"]=(self.now-timedelta(hours=13)).isoformat()
        snapshots["AIHOT"]["checkedAt"]=self.now.isoformat()
        self.assertEqual(readable_competitor_lanes(snapshots,"Higgsfield",self.now),set())

    def test_oiioii_public_directory_lists_models_not_launch_dates(self):
        from scripts.collect_app_updates import parse_product_surface
        spec={**self.spec,"id":"oiioii-model-directory","vendor":"OiiOii","type":"product-surface",
              "url":"https://www.oiioii.ai/zh/explore/models"}
        page="""<main><h1>AI 创作模型介绍 · OiiOii</h1>
        <a href="/zh/gpt-image-2-6">GPT Image 2.6 图像生成器</a>
        <a href="/zh/seedance-2-5">Seedance 2.5</a>
        <a href="/zh/seedance-2-0-fast">Seedance 2.0 Fast</a>
        <a href="/zh/sora-2">Sora 2 已停用</a>
        <a href="/zh/veo-4">Veo 4 即将上线</a>
        <a href="/zh/blog/seedance">Seedance 9.9 教程</a>
        <a href="https://example.org/zh/magi">MAGI-2</a>
        <a hidden href="/zh/magi">MAGI-2</a></main>"""
        rows=parse_product_surface(page,spec)
        self.assertEqual({x["featureName"] for x in rows.values()},{"GPT Image 2.6","Seedance 2.5","Seedance 2.0 Fast"})
        self.assertTrue(all(x["surfaceStage"]=="catalog-listed" for x in rows.values()))
        first=collect({"sources":[spec]}, {},self.now,lambda _:rows)
        self.assertTrue(all(e["kind"]=="baseline-product-surface" and e["releaseDate"] is None for e in first["events"]))
        with self.assertRaises(ValueError):parse_product_surface("<main>OiiOii AI 创作模型介绍</main>",spec)


class CoreCompetitorConfigTests(unittest.TestCase):
    def test_five_core_competitors_use_same_query_band_and_model_watch(self):
        from pathlib import Path
        import json
        from scripts.collect_app_updates import MODEL_WATCH_BRANDS
        config=json.loads((Path(__file__).resolve().parents[1]/"config/app-update-sources.json").read_text(encoding="utf-8"))
        core=["Higgsfield","LibTV","TapNow","OiiOii","Flova"]
        self.assertEqual(list(MODEL_WATCH_BRANDS[:5]),core)
        for brand in core:
            rows=[q for q in config["targetedDiscovery"]["queries"] if q["term"]==brand]
            self.assertEqual({q["provider"] for q in rows},{"AIHOT","AIPick"})
            self.assertTrue(all(q["priority"]<10 and q["intervalMinutes"]==720 for q in rows))


class MonthProductHistoryTests(unittest.TestCase):
    def test_oiioii_official_months_are_not_day_precision_or_recent_launches(self):
        from scripts.collect_app_updates import parse_month_changelog
        spec={"id":"oiioii-changelog-entry","name":"OiiOii","vendor":"OiiOii","role":"competitor","url":"https://www.oiioii.ai/zh/changelog","type":"dated-changelog","links":[],"minIntervalMinutes":1440}
        page="<h1>更新日志</h1><h2>v5.0 — 多 Agent 流水线正式版（2026-06）</h2><p>完整视频创作流程中的多个智能体正式可用。</p><h2>v4.5 — 角色一致性引擎（2026-04）</h2><p>新增参考图生成角色，支持镜头间的身份保持。</p><h2>v4.0 — 画布式镜头编辑器（2026-02）</h2><p>画布用于排布和重新生成镜头与时间线调整。</p><h2>v3.0 — 促销（2026-01）</h2><p>这不是产品能力的重大演进历史。</p>"
        rows=parse_month_changelog(page,spec)
        self.assertEqual([r["publisherCalendarMonth"] for r in rows.values()],["2026-06","2026-04","2026-02"])
        self.assertTrue(all("publisherCalendarDay" not in r and r["datePrecision"]=="month" for r in rows.values()))
        now=datetime(2026,11,28,tzinfo=timezone.utc)
        result=collect({"sources":[spec]}, {}, now, lambda _:rows)
        self.assertTrue(all(e["kind"]=="baseline-product-milestone" and e["releaseDate"] is None for e in result["events"]))
        self.assertEqual(collect({"sources":[spec]},result,now+timedelta(days=1),lambda _:rows)["events"],result["events"])
        with self.assertRaises(ValueError):parse_month_changelog("<h1>更新日志</h1><h2>v5.0 — 模型（2026-13）</h2><p>不可用的日期不应该进入历史。</p>",spec)


class FullProductHistoryTests(unittest.TestCase):
    def test_full_official_log_keeps_older_records_and_flova_month_precision(self):
        from scripts.collect_app_updates import parse_higgs_changelog,parse_dated_changelog
        higgs="<h1>What's new</h1><p>November 24, 2026</p><h2>MAGI-2</h2><p>Feature</p><p>Models</p><p>January 10, 2026</p><h2>Historic Studio</h2><p>Release</p><p>Video Tools</p>"
        self.assertEqual([x["publisherCalendarDay"] for x in parse_higgs_changelog(higgs,{}).values()],["2026-11-24","2026-01-10"])
        flova="<h1>Latest Updates</h1><p>2026-11-24</p><h2>Track separation</h2><p>Separate audio and preserve the editable timeline assets.</p><p>2026-05-13</p><h2>Skill sharing</h2><p>Reuse production rules by sharing a skill with collaborators.</p><p>2026-04 · Flova 1.0</p><h2>Four-panel workspace</h2><p>Separate storyboards, media, editing timeline and documents.</p>"
        rows=list(parse_dated_changelog(flova,{"id":"flova-changelog"}).values())
        self.assertEqual([r["featureName"] for r in rows],["Track separation","Skill sharing","Four-panel workspace"])
        self.assertEqual(rows[1]["publisherCalendarDay"],"2026-05-13")
        self.assertEqual(rows[2]["publisherCalendarMonth"],"2026-04")
        self.assertNotIn("publisherCalendarDay",rows[2])
        self.assertEqual(rows[2]["productVersion"],"v1.0")
    def test_historical_backfill_retains_publisher_day_and_is_not_new_entry(self):
        from scripts.collect_app_updates import parse_dated_changelog
        now=datetime(2026,11,28,tzinfo=timezone.utc)
        spec={"id":"tapnow-changelog","name":"TapNow","vendor":"TapNow","role":"competitor","url":"https://docs.tapnow.ai/en/docs/changelog","type":"dated-changelog","links":[],"minIntervalMinutes":360}
        page="<h1>TapNow changelog</h1><p>July 29, 2026</p><h2>Elements</h2><p>Save and reuse the same character across image and video references.</p>"
        first=collect({"sources":[spec]}, {},now,lambda _:parse_dated_changelog(page,spec))
        self.assertEqual(first["events"][0]["kind"],"historical-changelog-backfill")
        self.assertEqual(first["events"][0]["publisherCalendarDay"],"2026-07-29")
        self.assertIsNone(first["events"][0]["releaseDate"])
        self.assertEqual(collect({"sources":[spec]},first,now+timedelta(hours=6),lambda _:parse_dated_changelog(page,spec))["events"],first["events"])


class LibTVPluginReleaseTests(unittest.TestCase):
    def test_explicit_official_plugin_versions_and_merge_duplicates(self):
        from scripts.collect_app_updates import parse_libtv_plugin_releases
        url="https://github.com/liblib-ai/marketplace"
        spec={"id":"libtv-codex-plugin","name":"LibTV plugin","vendor":"LibTV","role":"competitor","url":url,"type":"github-plugin-release","links":[],"minIntervalMinutes":720}
        def item(ch,subject,date="2026-11-27T09:29:09Z",parents=1):
            sha=ch*40
            return {"sha":sha,"html_url":url+"/commit/"+sha,"parents":[{}]*parents,"commit":{"message":subject,"committer":{"date":date}}}
        merged="Merge pull request #13 from liblib-ai/feat/libtv-1.1.0\n\nfeat(plugin): 发布 LibTV 1.1.0，新增 libtv-use 顶层通用创作与模型路由技能"
        rows=parse_libtv_plugin_releases([item("a",merged,parents=2),item("b","feat(plugin): 发布 LibTV 1.1.0"),item("c","fix: 更新文档"),item("d","feat(plugin): 发布 LibTV 1.0.0","2026-09-17T09:48:15Z"),{**item("e","feat(plugin): 发布 LibTV 9.0.0"),"html_url":"https://example.com/fake"}],spec)
        values=list(rows.values())
        self.assertEqual([v["productVersion"] for v in values],["1.1.0","1.0.0"])
        self.assertEqual(values[0]["sourceUrl"],url+"/commit/"+"a"*40)
        self.assertEqual(values[0]["publisherCalendarDay"],"2026-11-27")
        self.assertTrue(all(v["claimType"]=="first-party-plugin-release" and v["updateType"]=="product-release" for v in values))
        now=datetime(2026,11,28,tzinfo=timezone.utc)
        result=collect({"sources":[spec]}, {}, now, lambda _:rows)
        self.assertEqual(len(result["events"]),2)
        self.assertTrue(all(e["releaseDate"] is None and e["kind"]=="baseline-plugin-release" for e in result["events"]))
        self.assertEqual(collect({"sources":[spec]},result,now+timedelta(hours=12),lambda _:rows)["events"],result["events"])
        with self.assertRaises(ValueError):parse_libtv_plugin_releases([item("c","fix: 更新文档")],spec)
        with self.assertRaises(ValueError):parse_libtv_plugin_releases([item("a",merged,parents=2)],{**spec,"url":"https://github.com/other/repo"})


class PluginApiRateLimitTests(unittest.TestCase):
    def test_token_is_used_only_for_fixed_api_and_redirects_rejected(self):
        from unittest.mock import patch
        from urllib.error import HTTPError
        from scripts.collect_app_updates import plugin_request,PluginNoRedirect,LIBTV_PLUGIN_API
        with patch.dict("os.environ",{"RADAR_GITHUB_API_TOKEN":"fixture-token"}):
            req=plugin_request()
        self.assertEqual(req.full_url,LIBTV_PLUGIN_API)
        self.assertEqual(req.get_header("Authorization"),"Bearer fixture-token")
        with self.assertRaises(HTTPError):
            PluginNoRedirect().redirect_request(req,None,302,"redirect",{},"https://api.github.com/other")
        with patch.dict("os.environ",{"RADAR_GITHUB_API_TOKEN":""}):
            self.assertIsNone(plugin_request().get_header("Authorization"))
    def test_rate_limit_resets_and_retained_snapshot(self):
        from scripts.collect_app_updates import app_probe_retry_at
        from urllib.error import HTTPError
        now=datetime(2026,11,28,tzinfo=timezone.utc)
        reset=int((now+timedelta(hours=9)).timestamp())
        error=HTTPError("https://api.github.com/",403,"rate limit",{"X-RateLimit-Remaining":"0","X-RateLimit-Reset":str(reset),"Retry-After":"3600"},None)
        self.assertEqual(app_probe_retry_at(error,now,1),(now+timedelta(hours=9,minutes=1)).isoformat())
        self.assertEqual(app_probe_retry_at(HTTPError("https://api.github.com/",429,"limit",{"Retry-After":"36000"},None),now,1),(now+timedelta(hours=10)).isoformat())


class CoreMultichannelTests(unittest.TestCase):
    def test_explicit_merged_skills_features_only(self):
        from scripts.collect_app_updates import parse_higgs_skills_features,HIGGS_SKILLS_REPO,plugin_request,HIGGS_SKILLS_API
        spec={"id":"higgsfield-skills-features","url":HIGGS_SKILLS_REPO}
        def pr(n,title,merged="2026-11-05T01:43:23Z"):
            return {"number":n,"title":title,"body":"Specific user-facing skill behavior.","merged_at":merged,"html_url":HIGGS_SKILLS_REPO+"/pull/"+str(n),"base":{"ref":"main","repo":{"full_name":"higgsfield-ai/skills"}}}
        rows=parse_higgs_skills_features([pr(17,"feat(generate): default to GPT Image 2.6 with native GIF and SVG"),pr(15,"Add faceless video skill"),pr(16,"Add video skill",None),pr(14,"fix(video): refresh model examples"),pr(12,"Add docs for video skill"),{**pr(11,"Add image skill"),"html_url":"https://github.com/other/repo/pull/11"}],spec)
        self.assertEqual(len(rows),2)
        self.assertTrue(all(x["claimType"]=="first-party-developer-change" and x["updateType"]=="product-feature" for x in rows.values()))
        self.assertEqual(plugin_request("higgsfield-skills-features").full_url,HIGGS_SKILLS_API)
        with self.assertRaises(ValueError):
            plugin_request("arbitrary")
    def test_flova_model_catalog_observations_are_not_launches(self):
        from scripts.collect_app_updates import parse_product_surface,PRODUCT_SURFACES
        spec={"id":"flova-model-directory","url":PRODUCT_SURFACES["flova-model-directory"]}
        page=("<h1>Supported Models</h1><p>Models can be directly selected. Last checked on this page: 2026-11-26</p>"
              "<table><tr><th>Model</th><th>Best for</th><th>Main Specification</th><th>Subscription</th></tr>"
              "<tr><td>MiniMax H3 Image</td><td>Image</td><td>2K</td><td>No</td></tr>"
              "<tr><td>Seedance 2.5 Flash</td><td>Video</td><td>480p / 720p · 4–30 sec · Native audio · Omni Reference (Image/Video/Audio, up to 20) · Only new Projects</td><td>Required</td></tr>"
              "<tr hidden><td>Fake Model 9</td><td>Video</td><td>4K</td><td>No</td></tr></table>")
        rows=parse_product_surface(page,spec)
        self.assertEqual({r["featureName"] for r in rows.values()},{"MiniMax H3 Image","Seedance 2.5 Flash"})
        spec_row=next(r for r in rows.values() if r["featureName"]=="Seedance 2.5 Flash")
        self.assertEqual(spec_row["platformSpecs"],{"resolutions":["480p","720p"],"durationSeconds":"4-30","omniReferenceMax":20,"nativeAudio":True,"projectRestrictions":["new-projects"]})
        from scripts.collect_app_updates import flova_platform_specs
        self.assertEqual(flova_platform_specs("Text up to 2000 characters"),{})
        self.assertEqual(flova_platform_specs("720p · 4 / 6 / 8 sec · Omni Reference (up to 10 images + 1 video clip)") ,{"resolutions":["720p"],"durationSeconds":"4/6/8","imageReferenceMax":10})
        self.assertTrue(all(r["surfaceStage"]=="catalog-listed" and "publisherCalendarDay" not in r for r in rows.values()))
        with self.assertRaises(ValueError):
            parse_product_surface("<h1>Supported Models</h1>",spec)

    def test_bounded_official_agent_surfaces(self):
        from scripts.collect_app_updates import parse_product_surface,PRODUCT_SURFACES
        cases=[
            ("tapnow-agent-docs","<h1>Use TapNow in other Agents</h1><p>TapNow runs its own MCP service</p><p>Hand over the whole brief to TapNow Agent</p><h2>Connect an Agent from the canvas</h2>",3),
            ("flova-agent-docs","<h1>Flova MCP for your Agent</h1><p>github.com/FlovaAI/flova-plugin Skills</p><p>Flova CLI https://cli.flova.ai/flovaCLI-setup.md</p>",2),
            ("oiioii-agent-home","<h1>OiiOii</h1><nav>Oii Studio</nav><p>Oii Plugin is live!</p><p>Download Desktop</p><div hidden>Oii CLI is live!</div>",2)]
        for sid,html,count in cases:
            with self.subTest(source=sid):
                spec={"id":sid,"url":PRODUCT_SURFACES[sid]}
                rows=parse_product_surface(html,spec)
                self.assertEqual(len(rows),count)
                self.assertTrue(all(x["claimType"]=="first-party-product-surface" and "publisherCalendarDay" not in x for x in rows.values()))
                with self.assertRaises(ValueError):
                    parse_product_surface("<h1>Login</h1>",spec)


    def test_oiioii_creative_modes_require_bounded_visible_navigation(self):
        from scripts.collect_app_updates import parse_product_surface,PRODUCT_SURFACES
        spec={"id":"oiioii-agent-home","url":PRODUCT_SURFACES["oiioii-agent-home"]}
        base="<h1>OiiOii</h1><nav>Oii Studio</nav><p>Oii Plugin is live!</p>"
        modes=("Social Media","Short Drama","MV","E-commerce","Advertising","Games","Motion")
        menu="".join("<button>"+m+"</button>" for m in modes)
        rows=parse_product_surface(base+menu,spec)
        self.assertEqual({r["featureName"] for r in rows.values()},{"Oii Plugin",*("OiiOii "+m for m in modes)})
        motion=next(r for r in rows.values() if r["featureName"]=="OiiOii Motion")
        self.assertEqual(motion["surfaceStage"],"catalog-listed")
        self.assertNotIn("publisherCalendarDay",motion)
        self.assertNotIn("publisherCalendarMonth",motion)
        for page in (base+"<p>Motion</p>",base+"<div hidden>"+menu+"</div>",base+"<script>"+menu+"</script>"):
            self.assertEqual({r["featureName"] for r in parse_product_surface(page,spec).values()},{"Oii Plugin"})


class ProductChangelogRecallTests(unittest.TestCase):
    def test_model_integrations_and_existing_capability_improvements_are_distinct(self):
        from scripts.collect_app_updates import parse_higgs_changelog,parse_dated_changelog
        page="<h1>What's new</h1><time>September 27, 2026</time><h2>Eleven v4</h2><p>Feature</p><p>Audio</p><p>A new text-to-speech model is now available in Audio.</p><h2>Claude Sonnet 5.5</h2><p>Feature</p><p>Supercomputer</p><p>A new model is now available in Supercomputer.</p><h2>FLUX 3 Video Upscaler update</h2><p>Feature</p><p>Models</p><p>It replaced the previous version.</p><h2>Editing Room</h2><p>Release</p><p>Video Tools</p><p>A new editor.</p>"
        rows=list(parse_higgs_changelog(page,{}).values())
        self.assertEqual([r["updateType"] for r in rows],["model-integration","model-integration","product-improvement","product-release"])
        tap="<h1>TapNow changelog</h1><p>August 15, 2026</p><h2>Seedance 2.5 now supports 1080p</h2><p>Frames, references and editing can now use 1080p output.</p><p>August 7, 2026</p><h2>Generate with Seedance 2.5 on the canvas or in Agent</h2><p>Select the model and settings, then generate on the canvas.</p>"
        self.assertEqual([r["updateType"] for r in parse_dated_changelog(tap,{"id":"tapnow-changelog"}).values()],["product-improvement","model-integration"])
    def test_monthly_explicit_render_backends_are_separate_month_precision_records(self):
        from scripts.collect_app_updates import parse_month_changelog
        page="<h1>更新日志</h1><h2>v5.0 — 多 Agent 流水线正式版（2026-06）</h2><p>7 个 Agent 的创作流水线正式可用。</p><p>新增：Sora 2 和 Veo 3.1 作为渲染后端。</p><p>新增：英文、简体中文的原生界面。</p><p>即将支持 Seedance 3.5。</p>"
        spec={"id":"oiioii-changelog-entry"}
        rows=list(parse_month_changelog(page,spec).values())
        self.assertEqual([r["featureName"] for r in rows],["多 Agent 流水线正式版","Sora 2","Veo 3.1"])
        self.assertEqual([r["updateType"] for r in rows],["product-release","model-integration","model-integration"])
        self.assertTrue(all(r["publisherCalendarMonth"]=="2026-06" and "publisherCalendarDay" not in r for r in rows))
    def test_reclassification_keeps_existing_event_identity_and_observed_at(self):
        from scripts.collect_app_updates import collect,parse_higgs_changelog
        now=datetime(2026,11,28,tzinfo=timezone.utc)
        spec={"id":"higgsfield-changelog","name":"Higgsfield","vendor":"Higgsfield","role":"competitor","url":"https://higgsfield.ai/creator-hub/changelog","type":"higgs-changelog","links":[],"minIntervalMinutes":360}
        page="<h1>What's new</h1><time>November 27, 2026</time><h2>Model update</h2><p>Feature</p><p>Models</p><p>Existing capability improvement.</p>"
        fresh=parse_higgs_changelog(page,spec)
        old={k:{**v,"updateType":"model-integration"} for k,v in fresh.items()}
        first=collect({"sources":[spec]}, {}, now, lambda _:old)
        later=collect({"sources":[spec]},first,now+timedelta(hours=6),lambda _:fresh)
        self.assertEqual(len(later["events"]),1)
        self.assertEqual(later["events"][0]["id"],first["events"][0]["id"])
        self.assertEqual(later["events"][0]["observedAt"],first["events"][0]["observedAt"])
        self.assertEqual(later["events"][0]["updateType"],"product-improvement")

class RecentFirstPolicyTests(unittest.TestCase):
    def test_model_watch_calendar_priority_and_expiry(self):
        from scripts.collect_app_updates import model_watch_queries
        now=datetime(2026,11,27,16,30,tzinfo=timezone.utc)
        def row(name,day,category="video"):
            return {"modelName":name,"modelFamilyId":name,"modelVersionId":name,"category":category,"publishedAt":day,"verifiedAt":day,"evidenceType":"official-release","url":"https://example.org/release"}
        watches=model_watch_queries([row("Seedance 3.5","2026-11-28"),row("MAGI-2","2026-11-26"),row("Niji 8","2026-11-25","image"),row("Veo 4","2026-11-21"),row("Kling 5","2026-11-29")],now)
        self.assertEqual(len(watches),6)
        self.assertEqual([(q["term"],q["watchWindow"],q["intervalMinutes"]) for q in watches[::2]],[("Seedance 3.5","primary-3d",360),("MAGI-2","primary-3d",360),("Niji 8","followup-7d",720)])
    def test_followup_watch_does_not_displace_core_brand(self):
        from scripts.collect_app_updates import collect_targeted
        now=datetime(2026,11,28,tzinfo=timezone.utc)
        model={"modelName":"MAGI-2","modelFamilyId":"magi","modelVersionId":"2","category":"video","publishedAt":"2026-11-24","verifiedAt":"2026-11-24","evidenceType":"official-release","url":"https://example.org/release"}
        cfg={"maxProvidersPerRun":1,"intervalMinutes":720,"globalIntervalMinutes":25,"queries":[{"id":"core","term":"Higgsfield","provider":"AIHOT","priority":0}]}
        calls=[]
        result=collect_targeted(cfg,{},now,lambda q,e:(calls.append(q["id"]) or {"items":0},""),releases=[model])
        self.assertEqual(calls,["core"])
        self.assertEqual(result["recentPolicy"]["primaryCalendarDays"],3)

class AlternativeProductSourcesTests(unittest.TestCase):
    def test_feed_recent_exact_brand_and_report_only(self):
        from scripts.collect_app_updates import parse_product_discovery_feed
        now=datetime(2026,11,28,12,tzinfo=timezone.utc)
        source={"id":"aiguanchao-featured","url":"https://aiguanchao.com/feed/featured.xml"}
        def item(title,date,link):
            return f"<item><title>{title}</title><pubDate>{date}</pubDate><link>{link}</link></item>"
        body=("<rss><channel>"+item("Higgsfield launches new workflow","Fri, 27 Nov 2026 10:00:00 GMT","https://example.org/new")+item("Flova pricing update","Fri, 27 Nov 2026 10:00:00 GMT","https://example.org/price")+item("LibTV new feature","Fri, 20 Nov 2026 10:00:00 GMT","https://example.org/old")+"</channel></rss>").encode()
        rows=list(parse_product_discovery_feed(body,source,now).values())
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["reportedBrand"],"Higgsfield")
        self.assertEqual(rows[0]["claimType"],"external-product-report")
        self.assertNotIn("publisherCalendarDay",rows[0])
        self.assertEqual(parse_product_discovery_feed(b"<rss><channel/></rss>",source,now),{})
    def test_previously_omitted_competitors_are_discovered_without_new_queries(self):
        from scripts.collect_app_updates import parse_product_discovery_feed,model_watch_counts,MODEL_WATCH_BRANDS,DISCOVERY_BRANDS,propagation_source_learning
        now=datetime(2026,11,28,12,tzinfo=timezone.utc)
        brands=("Renoise","Updream","ShotLab")
        self.assertEqual(DISCOVERY_BRANDS,MODEL_WATCH_BRANDS)
        self.assertTrue(all(b in MODEL_WATCH_BRANDS for b in brands))
        self.assertFalse({"小云雀","Pippit"} & set(MODEL_WATCH_BRANDS))
        source={"id":"aiguanchao-featured","url":"https://aiguanchao.com/feed/featured.xml"}
        titles=[b+" launches new workflow" for b in brands]+["Updreamer launches new workflow","ShotLab pricing update","Pippit launches new workflow"]
        body=("<rss><channel>"+"".join(f"<item><title>{title}</title><pubDate>Fri, 27 Nov 2026 10:00:00 GMT</pubDate><link>https://example.org/{i}</link></item>" for i,title in enumerate(titles))+"</channel></rss>").encode()
        rows=list(parse_product_discovery_feed(body,source,now).values())
        self.assertEqual({r["reportedBrand"] for r in rows},set(brands))
        self.assertTrue(all(r["claimType"]=="external-product-report" and "publisherCalendarDay" not in r for r in rows))
        signals=[{"selected":True,"title":b+" 接入 Seedance 3.5","links":{"original":f"https://example.org/{i}"}} for i,b in enumerate(brands)]
        signals+= [{"selected":True,"title":"Updreamer Seedance 3.5","links":{"original":"https://example.org/no"}},{"selected":True,"title":"ShotLab Seedance 3.50","links":{"original":"https://example.org/no2"}},{"selected":True,"title":"Renoise Seedance 3.5 coupon","links":{"original":"https://example.org/no3"}}]
        counts=model_watch_counts(signals+signals,"Seedance 3.5")
        self.assertEqual({b:counts[b] for b in brands},{b:1 for b in brands})
        cfg={"monitoredPlatforms":[{"id":"x","domains":["x.com"]}]}
        items=[{"selected":True,"title":b+" 新功能 Magic 上线","publishedAt":now.isoformat(),"links":{"original":f"https://x.com/artist/status/{100+i}"},"source":{"name":"X · Artist"}} for i,b in enumerate(brands)]
        result=propagation_source_learning(cfg,{},{"AIPick":{"fetchedAt":now.isoformat(),"items":items}},[],now)
        self.assertEqual({r["brand"] for r in result["observations"]},set(brands))
        self.assertEqual(result["candidates"][0]["distinctEvents"],3)

    def test_tapnow_official_social_feeds_match_verified_accounts_and_keep_social_dates_separate(self):
        import json
        from pathlib import Path
        from scripts.collect_app_updates import parse_product_discovery_feed, PRODUCT_DISCOVERY_FEEDS
        now=datetime(2026,12,18,12,tzinfo=timezone.utc)
        root=Path(__file__).resolve().parents[1]
        config=json.loads((root/"config/app-update-sources.json").read_text(encoding="utf-8"))
        social=json.loads((root/"site/data/social-accounts.json").read_text(encoding="utf-8"))
        tapnow=next(x for x in social["brands"] if x["name"]=="TapNow")
        sources={x["id"]:x for x in config["sources"] if x["id"] in {"tapnow-youtube-official","tapnow-bilibili-official"}}
        self.assertEqual(set(sources),{"tapnow-youtube-official","tapnow-bilibili-official"})
        for source_id,platform in (("tapnow-youtube-official","YouTube"),("tapnow-bilibili-official","B站")):
            spec=sources[source_id]
            account=next(a for a in tapnow["accounts"] if a["platform"]==platform and a["status"]=="verified")
            self.assertEqual(spec["officialSocial"]["accountUrl"],account["url"])
            self.assertEqual(spec["url"],PRODUCT_DISCOVERY_FEEDS[source_id])
            self.assertEqual(spec["retentionDays"],30)
        youtube=sources["tapnow-youtube-official"]
        atom=b"""<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
          <title>TapNow</title><entry><id>yt:video:abcdefghijk</id><yt:videoId>abcdefghijk</yt:videoId>
          <yt:channelId>UCJseBI5X3K2D59uPGUMuJlg</yt:channelId>
          <title>It Starts with a Seed | Kling 4.5 Preview on TapNow</title>
          <link rel="alternate" href="https://www.youtube.com/watch?v=abcdefghijk"/>
          <published>2026-12-05T10:00:00Z</published>
          <author><name>TapNow</name><uri>https://www.youtube.com/channel/UCJseBI5X3K2D59uPGUMuJlg</uri></author>
        </entry></feed>"""
        yt_rows=parse_product_discovery_feed(atom,youtube,now)
        self.assertEqual(len(yt_rows),1)
        yt=next(iter(yt_rows.values()))
        self.assertEqual(yt["claimType"],"first-party-social-post")
        self.assertEqual(yt["socialPlatform"],"YouTube")
        self.assertEqual(yt["publisherCalendarDay"],"2026-12-05")
        self.assertEqual(yt["updateType"],"model-integration-preview")
        self.assertEqual(yt["sourceUrl"],"https://www.youtube.com/watch?v=abcdefghijk")
        self.assertIn("不代表正式开放",yt["summaryZh"])
        self.assertNotIn("description",yt)
        self.assertNotIn("transcript",yt)
        wrong_channel=atom.replace(b"UCJseBI5X3K2D59uPGUMuJlg",b"UC0000000000000000000000")
        self.assertEqual(parse_product_discovery_feed(wrong_channel,youtube,now),{})
        bilibili=sources["tapnow-bilibili-official"]
        rss="""<rss version="2.0"><channel><title>TapNow</title><item>
          <title>TapNow 全球首发上线 Kling 4.5 Preview！</title>
          <pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate>
          <link>https://www.bilibili.com/video/BV1uT1QzbEdZ/</link><author>TapNow</author>
        </item></channel></rss>""".encode("utf-8")
        bili_rows=parse_product_discovery_feed(rss,bilibili,now)
        self.assertEqual(len(bili_rows),1)
        bili=next(iter(bili_rows.values()))
        self.assertEqual(bili["socialPlatform"],"B站")
        self.assertEqual(bili["updateType"],"model-integration-preview")
        self.assertEqual(bili["sourceUrl"],"https://www.bilibili.com/video/BV1uT1QzbEdZ/")
        wrong_source={**bilibili,"officialSocial":{**bilibili["officialSocial"],"accountId":"999"}}
        with self.assertRaises(ValueError):
            parse_product_discovery_feed(rss,wrong_source,now)

    def test_tapnow_official_social_posts_deduplicate_and_never_become_release_dates(self):
        from scripts.collect_app_updates import collect
        now=datetime(2026,12,18,12,tzinfo=timezone.utc)
        spec={
            "id":"tapnow-youtube-official","name":"TapNow YouTube","vendor":"TapNow","role":"competitor",
            "url":"https://www.youtube.com/feeds/videos.xml?channel_id=UCJseBI5X3K2D59uPGUMuJlg",
            "type":"product-discovery-feed","minIntervalMinutes":360,"retentionDays":30,
            "officialSocial":{"platform":"YouTube","accountUrl":"https://www.youtube.com/@tapnow_global","accountId":"UCJseBI5X3K2D59uPGUMuJlg","handle":"@tapnow_global","adapter":"native-atom"},
            "links":[{"kind":"official","url":"https://www.youtube.com/@tapnow_global"}]
        }
        key="stable-social-post"
        post={"featureName":"MiniMax M4 on TapNow | CreativeOS 2.0","publisherCalendarDay":"2026-12-05",
              "publishedAt":"2026-12-05T10:00:00+00:00","reportPublishedAt":"2026-12-05T10:00:00+00:00",
              "sourceUrl":"https://www.youtube.com/watch?v=abcdefghijk","claimType":"first-party-social-post",
              "updateType":"model-integration","socialPlatform":"YouTube","summaryZh":"只确认官方宣发日期，不代表正式开放。"}
        fetcher=lambda _: {key:post}
        first=collect({"sources":[spec]}, {}, now, fetcher)
        self.assertEqual(len(first["events"]),1)
        self.assertEqual(first["events"][0]["kind"],"baseline-official-social-post")
        self.assertIsNone(first["events"][0]["releaseDate"])
        self.assertEqual(first["events"][0]["publisherCalendarDay"],"2026-12-05")
        second=collect({"sources":[spec]},first,now+timedelta(hours=7),fetcher)
        self.assertEqual(len(second["events"]),1)
        self.assertEqual(second["events"][0]["id"],first["events"][0]["id"])
        self.assertEqual(second["events"][0]["kind"],"baseline-official-social-post")
        self.assertIn(key,second["sources"][0]["entries"])

    def test_repeated_failures_pause_only_the_unavailable_source(self):
        from scripts.collect_app_updates import collect,app_probe_retry_at
        from urllib.error import HTTPError
        now=datetime(2026,11,28,12,tzinfo=timezone.utc)
        self.assertGreaterEqual(datetime.fromisoformat(app_probe_retry_at(HTTPError("https://example.org",403,"Forbidden",{},None),now,1)),now+timedelta(days=1))
        self.assertGreaterEqual(datetime.fromisoformat(app_probe_retry_at(ValueError("shell"),now,2)),now+timedelta(days=7))
        blocked={"id":"jimeng","name":"Jimeng","vendor":"字节跳动","url":"https://jimeng.jianying.com/ai-tool/home","type":"visible-model-labels","links":[],"minIntervalMinutes":360}
        fallback={"id":"aiguanchao-featured","name":"AI观潮","vendor":"AI观潮","url":"https://aiguanchao.com/feed/featured.xml","type":"product-discovery-feed","role":"discovery","links":[],"minIntervalMinutes":720}
        old={"schema":"app-updates/v1","sources":[{**blocked,"status":"probe-unavailable","consecutiveFailures":2,"checkedAt":(now-timedelta(hours=14)).isoformat(),"nextAttemptAt":(now-timedelta(hours=1)).isoformat(),"entries":{}}],"events":[]}
        calls=[]
        result=collect({"sources":[blocked,fallback]},old,now,lambda s:calls.append(s["id"]) or {})
        self.assertEqual(calls,["aiguanchao-featured"])
        self.assertEqual(result["sources"][0]["skipReason"],"source-circuit-open")
        self.assertEqual(result["sources"][1]["status"],"observed")

    def test_renoise_feature_directory_preserves_public_function_not_launch(self):
        from scripts.collect_app_updates import parse_product_surface
        spec={"id":"renoise-features","name":"Renoise","vendor":"Renoise","role":"competitor","type":"product-surface","url":"https://renoise.ai/features","minIntervalMinutes":720,"links":[]}
        page='<h1>Renoise Features</h1><h2>Core Features</h2><h2>Video Tools</h2><a href="/features/renoise-agent">Agent</a><a href="/features/ai-video-editor">Editor</a><a href="https://evil.example/features/ai-product-video">Fake</a><a href="/features/gta-filter">GTA</a>'
        rows=parse_product_surface(page,spec)
        self.assertEqual({r["featureName"] for r in rows.values()},{"Renoise Agent","AI Video Editor"})
        self.assertTrue(all(r["surfaceStage"]=="catalog-listed" for r in rows.values()))
        result=collect({"sources":[spec]}, {}, datetime(2026,11,29,12,tzinfo=timezone.utc), lambda _:rows)
        self.assertTrue(all(e["releaseDate"] is None and e["kind"]=="baseline-product-surface" for e in result["events"]))


class ShotlabReleaseTests(unittest.TestCase):
    def test_official_stable_cli_release_is_not_a_model_or_feature_launch(self):
        from scripts.collect_app_updates import parse_shotlab_cli_releases, SHOTLAB_CLI_REPO
        source={"id":"shotlab-cli-releases","url":SHOTLAB_CLI_REPO}
        valid={"tag_name":"v1.0.15","html_url":SHOTLAB_CLI_REPO+"/releases/tag/v1.0.15","draft":False,"prerelease":False,"published_at":"2026-11-11T10:28:53Z","body":"Shotlab CLI + Skill v1.0.15"}
        result=parse_shotlab_cli_releases([valid,valid],source)
        self.assertEqual(len(result),1)
        row=next(iter(result.values()))
        self.assertEqual(row["publisherCalendarDay"],"2026-11-11")
        self.assertEqual(row["claimType"],"first-party-plugin-release")
        self.assertEqual(row["summaryMethod"],"official-version-only")
        self.assertIn("未说明",row["summaryZh"])
        for patch in ({"draft":True},{"prerelease":True},{"published_at":None},{"tag_name":"installer-v1.6.1"},{"html_url":"https://example.org/release"},{"body":"generic release"}):
            with self.assertRaises(ValueError):
                parse_shotlab_cli_releases([{**valid,**patch}],source)
        with self.assertRaises(ValueError):
            parse_shotlab_cli_releases([valid],{**source,"url":"https://example.org/"})

    def test_version_only_release_cannot_trigger_product_hypothesis(self):
        from scripts.collect_semantic_summaries import analysis_candidates
        now=datetime(2026,11,29,tzinfo=timezone.utc)
        row={"id":"s1","sourceId":"shotlab-cli-releases","publisherCalendarDay":"2026-11-29","claimType":"first-party-plugin-release","updateType":"product-release","featureName":"Shotlab CLI / Skill 1.0.15","sourceUrl":"https://github.com/shotlab/shotlab-cli/releases/tag/v1.0.15","summaryZh":"Shotlab CLI 与 Skill 正式发行；日志未说明具体功能变化。","summaryMethod":"official-version-only"}
        doc={"sources":[{"id":"shotlab-cli-releases","vendor":"ShotLab"}],"events":[row]}
        self.assertEqual(analysis_candidates(doc,now,{}),{})


class OfficialFreshnessFallbackTests(unittest.TestCase):
    def test_stale_official_read_is_not_blocked_by_aggregate_and_cooldown_still_applies(self):
        from scripts.collect_app_updates import collect
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        spec={"id":"flova-changelog","name":"Flova","vendor":"Flova","type":"dated-changelog","url":"https://www.flova.ai/en/docs/changelog/","minIntervalMinutes":360,"links":[],"aggregateQueryIds":["a","b"]}
        cfg={"sources":[spec],"targetedDiscovery":{"intervalMinutes":720,"globalIntervalMinutes":25,"queries":[{"id":"a","term":"Flova","provider":"AIHOT"},{"id":"b","term":"Flova","provider":"AIPick"}]}}
        old={"schema":"app-updates/v1","sources":[{**spec,"lastSuccessAt":(now-timedelta(hours=25)).isoformat(),"status":"observed","entries":{},"nextAttemptAt":(now-timedelta(hours=1)).isoformat()}],"events":[]}
        calls=[]
        def fetch(source):
            calls.append(source["id"])
            return {"event":{"featureName":"New Feature","publisherCalendarDay":"2026-11-29","claimType":"first-party-product-changelog","updateType":"product-feature","sourceUrl":spec["url"]}}
        result=collect(cfg,old,now,fetch,lambda *_:({"selectedProductFeatures":0,"selectedModelIntegrations":0},""))
        self.assertEqual(calls,["flova-changelog"])
        self.assertIn("officialFreshnessFallback",result["sources"][0])
        self.assertEqual(result["sources"][0]["status"],"observed")
        # Provider failure must not override the source's own circuit breaker.
        old["sources"][0].update(status="probe-unavailable",consecutiveFailures=2,checkedAt=(now-timedelta(hours=1)).isoformat(),nextAttemptAt=(now+timedelta(days=7)).isoformat())
        blocked=collect(cfg,old,now,lambda *_:self.fail("source cooldown"),lambda *_:({"items":0},""))
        self.assertTrue(blocked["sources"][0]["deferred"])

    def test_new_official_bootstrap_waits_normally_but_not_on_failed_provider(self):
        from scripts.collect_app_updates import official_freshness_fallback
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        spec={"type":"product-surface","aggregateQueryIds":["a","b"]}
        target={"queries":[{"id":"a","provider":"AIHOT","queuedAt":now.isoformat()}],"providerServices":{}}
        self.assertFalse(official_freshness_fallback(spec,{},target,now))
        target["providerServices"]["AIHOT"]={"error":"HTTPError"}
        self.assertTrue(official_freshness_fallback(spec,{},target,now))
        self.assertFalse(official_freshness_fallback(spec,{"lastSuccessAt":(now-timedelta(hours=12)).isoformat()},target,now))


    def test_due_dated_log_bypasses_failed_aggregate_but_respects_own_cooldown(self):
        from scripts.collect_app_updates import collect, official_freshness_fallback
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        spec={"id":"flova-changelog","name":"Flova","vendor":"Flova","type":"dated-changelog","url":"https://www.flova.ai/en/docs/changelog/","minIntervalMinutes":360,"links":[],"aggregateQueryIds":["a","b"]}
        queries=[{"id":"a","term":"Flova","provider":"AIHOT"},{"id":"b","term":"Flova","provider":"AIPick"}]
        cfg={"sources":[spec],"targetedDiscovery":{"intervalMinutes":720,"globalIntervalMinutes":25,"queries":queries}}
        source={**spec,"lastSuccessAt":(now-timedelta(hours=7)).isoformat(),"status":"observed","entries":{},"nextAttemptAt":(now-timedelta(hours=1)).isoformat()}
        target={"queries":queries,"providerServices":{"AIHOT":{"error":"HTTPError","consecutiveFailures":4,"nextAttemptAt":(now+timedelta(hours=2)).isoformat()}}}
        self.assertTrue(official_freshness_fallback(spec,source,target,now))
        self.assertFalse(official_freshness_fallback(spec,source,{**target,"providerServices":{}},now))
        self.assertFalse(official_freshness_fallback({**spec,"type":"product-surface"},source,target,now))
        old={"schema":"app-updates/v1","sources":[source],"events":[],"targetedDiscovery":target}
        calls=[]
        def fetch(row):
            calls.append(row["id"])
            return {"event":{"featureName":"New Feature","publisherCalendarDay":"2026-11-29","claimType":"first-party-product-changelog","updateType":"product-feature","sourceUrl":spec["url"]}}
        def target_fetch(row,etag):
            self.assertNotEqual(row["provider"],"AIHOT")
            return {"items":0,"selectedProductFeatures":0,"selectedModelIntegrations":0},"tag"
        result=collect(cfg,old,now,fetch,target_fetch)
        self.assertEqual(calls,["flova-changelog"])
        self.assertIn("officialFreshnessFallback",result["sources"][0])
        self.assertEqual(result["events"][0]["publisherCalendarDay"],"2026-11-29")
        calls.clear()
        collect(cfg,result,now+timedelta(minutes=30),fetch,target_fetch)
        self.assertEqual(calls,[])
        old["sources"][0].update(status="probe-unavailable",consecutiveFailures=2,checkedAt=now.isoformat(),nextAttemptAt=(now+timedelta(days=7)).isoformat())
        collect(cfg,old,now,fetch,target_fetch)
        self.assertEqual(calls,[])




class CoreSurfaceOutageFallbackTests(unittest.TestCase):
    def test_existing_core_surfaces_follow_due_interval_during_provider_failure(self):
        from scripts.collect_app_updates import collect, official_freshness_fallback
        now=datetime(2026,11,29,16,30,tzinfo=timezone.utc)
        queries=[{"id":"a","term":"Higgsfield","provider":"AIHOT"},{"id":"b","term":"Higgsfield","provider":"AIPick"}]
        target={"queries":queries,"providerServices":{"AIHOT":{"error":"HTTPError","consecutiveFailures":5,"nextAttemptAt":(now+timedelta(hours=15)).isoformat()}}}
        spec={"id":"higgsfield-home","name":"Higgsfield","vendor":"Higgsfield","type":"product-surface","url":"https://higgsfield.ai/","links":[],"minIntervalMinutes":360,"aggregateQueryIds":["a","b"]}
        source={**spec,"status":"observed","entries":{},"lastSuccessAt":(now-timedelta(hours=8)).isoformat(),"nextAttemptAt":(now-timedelta(hours=2)).isoformat(),"surfaceParserVersion":2}
        for sid in ("higgsfield-home","libtv-home","oiioii-model-directory","flova-model-directory"):
            self.assertTrue(official_freshness_fallback({**spec,"id":sid},source,target,now))
        self.assertFalse(official_freshness_fallback({**spec,"id":"flova-agent-docs"},source,target,now))
        self.assertFalse(official_freshness_fallback(spec,source,{**target,"providerServices":{}},now))
        cfg={"sources":[spec],"targetedDiscovery":{"intervalMinutes":720,"globalIntervalMinutes":25,"queries":queries}}
        old={"schema":"app-updates/v1","sources":[source],"events":[],"targetedDiscovery":target}
        calls=[]
        def fetch(row):
            calls.append(row["id"])
            return {"feature":{"featureName":"Feature","claimType":"first-party-product-surface","productArea":"公开功能入口","updateType":"surface-observation","featureUrl":spec["url"]}}
        def target_fetch(row,etag):
            self.assertNotEqual(row["provider"],"AIHOT")
            return {"items":0,"selectedProductFeatures":0,"selectedModelIntegrations":0},"tag"
        result=collect(cfg,old,now,fetch,target_fetch)
        self.assertEqual(calls,["higgsfield-home"])
        self.assertEqual(result["sources"][0]["status"],"observed")
        self.assertEqual(result["events"][0]["kind"],"new-product-surface")
        self.assertNotIn("publisherCalendarDay",result["events"][0])
        calls.clear()
        collect(cfg,result,now+timedelta(minutes=30),fetch,target_fetch)
        self.assertEqual(calls,[])
        old["sources"][0].update(status="probe-unavailable",consecutiveFailures=2,checkedAt=now.isoformat(),nextAttemptAt=(now+timedelta(days=7)).isoformat())
        collect(cfg,old,now,fetch,target_fetch)
        self.assertEqual(calls,[])


class ProductCalendarLatencyTests(unittest.TestCase):
    def test_observed_new_and_baseline_records_are_separate_and_not_sla(self):
        from scripts.audit_p1_readiness import product_calendar_latency
        now=datetime(2026,11,29,16,30,tzinfo=timezone.utc)
        base={"sourceId":"a","claimType":"first-party-product-changelog","kind":"new-changelog-entry",
              "publisherCalendarDay":"2026-11-29","observedAt":"2026-11-29T16:00:00+00:00"}
        events=[{**base,"id":"new"},
                {**base,"id":"old","kind":"baseline-changelog-entry","publisherCalendarDay":"2026-11-25"},
                {**base,"id":"month","publisherCalendarDay":None},
                {**base,"id":"future","observedAt":"2026-11-29T17:00:00+00:00"},
                {**base,"id":"negative","publisherCalendarDay":"2026-11-30","observedAt":"2026-11-29T15:00:00+00:00"},
                {**base,"id":"dup"},{**base,"id":"dup"},
                {**base,"id":"external","claimType":"external-product-report"},
                {**base,"id":"other","sourceId":"b"}]
        data={"app_updates":{"sources":[{"id":"a","vendor":"Flova","role":"competitor"},{"id":"b","role":"discovery"}],"events":events}}
        result=product_calendar_latency(data,now)
        self.assertEqual(result["windowStart"],"2026-11-24")
        self.assertEqual(result["windowEnd"],"2026-11-30")
        self.assertEqual(result["newRecords"]["observedRecords"],1)
        self.assertEqual(result["newRecords"]["medianCalendarDays"],1)
        self.assertEqual(result["baselineOrBackfill"]["medianCalendarDays"],5)
        self.assertEqual(result["baselineOrBackfill"]["sameOrNextCalendarDay"],0)
        self.assertEqual(result["excluded"],{"missing-day-precision":1,"invalid-observation-chronology":2,"missing-or-duplicate-id":2})
        self.assertEqual(result["status"],"observed-only")
        self.assertEqual(product_calendar_latency({},now)["status"],"no-eligible-observations")



class ProductQueryLaneTests(unittest.TestCase):
    def test_explicit_destination_and_product_change_are_recognized(self):
        from scripts.collect_app_updates import product_query_lane
        for headline,brand,expected in (
            ("MAGI-2 模型接入 Higgsfield","Higgsfield","modelIntegration"),
            ("Seedance 2.5 now available on LibTV","LibTV","modelIntegration"),
            ("Higgsfield 新功能","Higgsfield","productFeature"),
            ("刚刚，OiiOii 推出 Motion 代码动画编辑器","OiiOii","productFeature"),
            ("Flova 新增视频对白翻译功能","Flova","productFeature"),
            ("Higgsfield 接入 Seedream 5.5","Higgsfield","modelIntegration"),
            ("实测 Higgsfield 新功能","Higgsfield",None),
            ("Higgsfield AI短片作品上线","Higgsfield",None),
            ("Higgsfield 黑五优惠活动上线","Higgsfield",None),
            ("FakeHiggsfield 新增功能","Higgsfield",None),
            ("LibTV 新增功能，Higgsfield 被提及","Higgsfield",None),
            ("MAGI-2 模型接入 LibTV，Higgsfield 尚未接入","Higgsfield",None),
            ("Higgsfield 融资公告发布","Higgsfield",None)):
            with self.subTest(headline=headline):
                self.assertEqual(product_query_lane(headline,brand),expected)

    def test_targeted_and_shared_samples_use_same_lanes(self):
        import io
        import json
        from unittest.mock import patch
        from scripts.collect_app_updates import fetch_target,readable_competitor_lanes
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        items=[{"title":title,"selected":True,"publishedAt":now.isoformat(),"links":{"original":"https://example.org/"+str(i)}} for i,title in enumerate(("MAGI-2 模型接入 Higgsfield","刚刚，Higgsfield 推出新功能","Higgsfield AI短片作品上线","实测 Higgsfield 新功能","FakeHiggsfield 新功能"))]
        class Response(io.BytesIO):
            headers={"ETag":"new"}
        with patch("scripts.collect_app_updates.urllib.request.build_opener") as opener:
            opener.return_value.open.return_value=Response(json.dumps({"items":items}).encode())
            counts,_=fetch_target({"term":"Higgsfield","provider":"AIPick"},"")
        self.assertEqual(counts["selectedProductFeatures"],1)
        self.assertEqual(counts["selectedModelIntegrations"],1)
        self.assertEqual(counts["selectedCreatorSignals"],1)
        self.assertEqual(readable_competitor_lanes({"AIPick":{"fetchedAt":now.isoformat(),"items":items}},"Higgsfield",now),{"selectedProductFeatures","selectedModelIntegrations"})

    def test_old_counter_etag_is_not_reused(self):
        from scripts.collect_app_updates import collect_targeted
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        spec={"id":"h","term":"Higgsfield","provider":"AIPick","intervalMinutes":720}
        cfg={"queries":[spec],"intervalMinutes":720,"globalIntervalMinutes":25}
        prior={"queries":[{**spec,"etag":"old","counts":{"items":30},"status":"observed","lastAttemptAt":(now-timedelta(hours=12)).isoformat()}]}
        def fetch(row,etag):
            self.assertEqual(etag,"")
            return {"items":30,"selectedProductFeatures":2},"new"
        result=collect_targeted(cfg,prior,now,fetch)
        self.assertEqual(result["queries"][0]["queryLaneVersion"],2)
        self.assertEqual(result["queries"][0]["etag"],"new")
        self.assertEqual(result["queries"][0]["counts"]["selectedProductFeatures"],2)


class TargetCompressionTests(unittest.TestCase):
    def test_both_providers_request_gzip_and_decode_plain_or_compressed_json(self):
        import gzip
        import io
        import json
        from unittest.mock import patch
        from scripts.collect_app_updates import fetch_target
        payload={"items":[],"page":{"hasMore":False,"nextCursor":None}}
        class Response(io.BytesIO):
            def __init__(self,body,headers):
                super().__init__(body)
                self.headers=headers
        for provider,compressed in (("AIHOT",True),("AIPick",True),("AIHOT",False),("AIPick",False)):
            with self.subTest(provider=provider,compressed=compressed):
                body=json.dumps(payload).encode()
                headers={"ETag":"new"}
                if compressed:
                    body=gzip.compress(body)
                    headers["Content-Encoding"]="gzip"
                with patch("scripts.collect_app_updates.urllib.request.build_opener") as opener:
                    opener.return_value.open.return_value=Response(body,headers)
                    counts,etag=fetch_target({"term":"Higgsfield","provider":provider},"old")
                    req=opener.return_value.open.call_args.args[0]
                    self.assertEqual(req.get_header("Accept-encoding"),"gzip")
                    self.assertEqual(req.get_header("If-none-match"),"old")
                    self.assertEqual(counts["items"],0)
                    self.assertEqual(etag,"new")

    def test_gzip_corruption_and_decompressed_size_are_rejected(self):
        import gzip
        import io
        from unittest.mock import patch
        from scripts.collect_app_updates import fetch_target
        class Response(io.BytesIO):
            headers={"Content-Encoding":"gzip"}
        for body in (b"invalid gzip",gzip.compress(b"x"*4096)):
            with patch("scripts.collect_app_updates.MAX_BYTES",1024), patch("scripts.collect_app_updates.urllib.request.build_opener") as opener:
                opener.return_value.open.return_value=Response(body)
                with self.assertRaises(ValueError):
                    fetch_target({"term":"Higgsfield","provider":"AIHOT"},"")

class SharedSelectedSnapshotTests(unittest.TestCase):
    def test_aihot_window_change_does_not_reuse_old_etag(self):
        import io
        import json
        from unittest.mock import patch
        from scripts import collect_aihot
        class Response(io.BytesIO):
            headers={"ETag":"new"}
        old={"window":"24h","etag":"old","items":[]}
        with patch.object(collect_aihot,"read_existing",return_value=old), patch.object(collect_aihot,"atomic_write") as write, patch.object(collect_aihot.urllib.request,"urlopen",return_value=Response(json.dumps({"items":[]}).encode())) as request:
            self.assertEqual(collect_aihot.collect(),(0,False))
            req=request.call_args.args[0]
            self.assertIn("window=7d",req.full_url)
            self.assertIsNone(req.get_header("If-none-match"))
            self.assertEqual(write.call_args.args[0]["requestUrl"],collect_aihot.API_URL)
            self.assertEqual(write.call_args.args[0]["window"],"7d")

    def test_positive_shared_sample_defers_once_without_faking_query_success(self):
        from scripts.collect_app_updates import collect_targeted
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        spec={"id":"h","term":"Higgsfield","provider":"AIHOT","intervalMinutes":720}
        cfg={"queries":[spec],"intervalMinutes":720,"globalIntervalMinutes":25}
        old_stamp=(now-timedelta(hours=12)).isoformat()
        prior={"queries":[{**spec,"status":"observed","lastAttemptAt":old_stamp,"lastSuccessAt":old_stamp,"counts":{"items":1},"nextAttemptAt":now.isoformat()}]}
        items=[{"title":"Higgsfield 新功能","selected":True,"publishedAt":now.isoformat(),"links":{"original":"https://higgsfield.ai/blog/feature"}},{"title":"MAGI-2 模型接入 Higgsfield","selected":True,"publishedAt":now.isoformat(),"links":{"original":"https://higgsfield.ai/blog/model"}}]
        snapshots={"AIHOT":{"window":"7d","fetchedAt":now.isoformat(),"items":items}}
        first=collect_targeted(cfg,prior,now,lambda *_:self.fail("shared positive sample should defer once"),snapshots=snapshots)
        self.assertEqual(first["attemptedThisRun"],0)
        self.assertEqual(first["sharedSamplesReusedThisRun"],1)
        self.assertEqual(first["queries"][0]["lastSuccessAt"],old_stamp)
        self.assertEqual(first["queries"][0]["counts"],{"items":1})
        second=collect_targeted(cfg,first,now+timedelta(minutes=25),lambda *_:({"items":2},"new"),snapshots=snapshots)
        self.assertEqual(second["attemptedThisRun"],1)
        self.assertEqual(second["queries"][0]["counts"],{"items":2})
        for invalid in ({"AIHOT":{**snapshots["AIHOT"],"items":items[:1]}},{"AIHOT":{**snapshots["AIHOT"],"errors":["partial failure"]}},{"AIPick":snapshots["AIHOT"]}):
            result=collect_targeted(cfg,prior,now,lambda *_:({"items":2},"new"),snapshots=invalid)
            self.assertEqual(result["attemptedThisRun"],1)
        # Explicit selected validation permits only a known hot-only error;
        # neither a legacy partial failure nor a selected failure qualifies.
        for errors,validated,expected in [
                (["hotTopics: offline"],now.isoformat(),0),
                (["hotTopics: offline"],None,1),
                (["hotTopics: offline"],(now-timedelta(hours=13)).isoformat(),1),
                (["items: offline"],now.isoformat(),1),
                (["hotTopics: offline","unknown failure"],now.isoformat(),1)]:
            partial={"AIHOT":{**snapshots["AIHOT"],"errors":errors,"itemsValidatedAt":validated}}
            result=collect_targeted(cfg,prior,now,lambda *_:({"items":2},"new"),snapshots=partial)
            self.assertEqual(result["attemptedThisRun"],expected,(errors,validated))
        failed={**prior,"providerServices":{"AIHOT":{"error":"HTTPError"}}}
        result=collect_targeted(cfg,failed,now,lambda *_:({"items":2},"new"),snapshots=snapshots)
        self.assertEqual(result["attemptedThisRun"],1)


class TargetProviderFailurePolicyTests(unittest.TestCase):
    def test_repeated_forbidden_opens_circuit_but_rate_limit_respects_reset(self):
        from scripts.collect_app_updates import targeted_failure_policy
        from urllib.error import HTTPError
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        denied=HTTPError("https://example.org/private",403,"secret",{},None)
        self.assertEqual(targeted_failure_policy(denied,2,now),("forbidden",(now+timedelta(days=7)).isoformat()))
        limited=HTTPError("https://example.org/",403,"limit",{"X-RateLimit-Remaining":"0","X-RateLimit-Reset":str(int((now+timedelta(hours=10)).timestamp()))},None)
        self.assertEqual(targeted_failure_policy(limited,2,now),("rate-limited",(now+timedelta(hours=10,minutes=1)).isoformat()))
        transient=HTTPError("https://example.org/",503,"error",{},None)
        self.assertEqual(targeted_failure_policy(transient,2,now),("server-error",(now+timedelta(hours=6)).isoformat()))
        for status,code in ((400,"bad-request"),(406,"compression-required"),(566,"edge-protection"),(567,"edge-protection")):
            err=HTTPError("https://example.org/",status,"error",{},None)
            self.assertEqual(targeted_failure_policy(err,2,now)[0],code)


    def test_provider_circuit_does_not_block_other_provider_or_erase_counts(self):
        from scripts.collect_app_updates import collect_targeted
        from urllib.error import HTTPError
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        cfg={"maxProvidersPerRun":2,"intervalMinutes":360,"globalIntervalMinutes":25,"queries":[{"id":"a","term":"Higgsfield","provider":"AIHOT"},{"id":"b","term":"Higgsfield","provider":"AIPick"}]}
        prev={"providerServices":{"AIHOT":{"consecutiveFailures":1}},"queries":[{**cfg["queries"][0],"counts":{"items":3}}]}
        def fetch(spec,etag):
            if spec["provider"]=="AIHOT":
                raise HTTPError("https://example.org/",403,"denied",{},None)
            return {"items":2},"tag"
        first=collect_targeted(cfg,prev,now,fetch)
        self.assertEqual(first["providerServices"]["AIHOT"]["errorCode"],"forbidden")
        self.assertEqual(first["providerServices"]["AIHOT"]["httpStatus"],403)
        self.assertEqual(first["queries"][0]["httpStatus"],403)
        self.assertEqual(first["queries"][0]["counts"],{"items":3})
        self.assertEqual(first["providerServices"]["AIPick"]["consecutiveFailures"],0)
        calls=[]
        second=collect_targeted(cfg,first,now+timedelta(hours=6),lambda spec,etag:(calls.append(spec["provider"]) or {"items":4},"tag"))
        self.assertEqual(calls,["AIPick"])
        self.assertEqual(second["providerServices"]["AIHOT"]["nextAttemptAt"],(now+timedelta(days=7)).isoformat())
