import copy
import hashlib
import unittest
from datetime import datetime, timezone, timedelta
from scripts.collect_semantic_summaries import enrich, MAX_ITEMS
from scripts.collect_app_updates import collect, parse_dated_changelog


class SemanticSummaryTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,11,29,tzinfo=timezone.utc)
        self.spec={"id":"flova-changelog","type":"dated-changelog","name":"Flova","vendor":"Flova","url":"https://www.flova.ai/en/docs/changelog/","links":[],"minIntervalMinutes":60}
        self.page="<h1>Latest Updates</h1><p>2026-11-29</p><h2>Orbit Room</h2><p>Arrange reference images on a spatial canvas and reuse camera layouts in later scenes.</p>"
        self.queue=[]
        self.doc=collect({"sources":[self.spec]}, {},self.now,lambda _:parse_dated_changelog(self.page,self.spec),summary_queue=self.queue)

    def answer(self,rows):
        return [{"id":r["id"],"summary":"可在空间画布中排列参考图，并在后续场景复用相机布局。","evidence":"reuse camera layouts in later scenes"} for r in rows]

    def test_unknown_name_uses_body_and_keeps_event_identity(self):
        self.assertEqual(len(self.queue),1)
        self.assertNotIn("_summaryBody",str(self.doc))
        original=self.doc["events"][0].copy()
        self.assertTrue(enrich(self.doc,self.queue,self.now,"gemini-test",self.answer))
        self.assertEqual(self.doc["events"][0]["id"],original["id"])
        self.assertEqual(self.doc["events"][0]["semanticSummaryZh"],self.answer(self.queue)[0]["summary"])
        self.assertFalse(enrich(self.doc,self.queue,self.now,"gemini-test",lambda _:self.fail("daily cap")))
        q=[]
        unchanged=collect({"sources":[self.spec]},self.doc,self.now+timedelta(hours=2),lambda _:parse_dated_changelog(self.page,self.spec),summary_queue=q)
        self.assertEqual(unchanged["events"][0]["semanticSummaryZh"],self.doc["events"][0]["semanticSummaryZh"])
        self.assertEqual(q,[])
        changed=collect({"sources":[self.spec]},unchanged,self.now+timedelta(hours=4),lambda _:parse_dated_changelog(self.page.replace("reuse camera layouts in later scenes","export reference images as editable assets"),self.spec),summary_queue=q)
        self.assertNotIn("semanticSummaryZh",changed["events"][0])
        self.assertNotEqual(changed["events"][0]["semanticEvidenceHash"],original["semanticEvidenceHash"])

    def test_reject_wrong_evidence_numbers_and_duplicate_ids(self):
        for patch in ({"evidence":"made up evidence span"},{"summary":"支持 999 秒视频并可直接输出成片。"},{"id":"wrong"}):
            doc=copy.deepcopy(self.doc)
            enrich(doc,self.queue,self.now,"gemini-test",lambda rows:[{**self.answer(rows)[0],**patch}])
            self.assertNotIn("semanticSummaryZh",doc["events"][0])
        doc=copy.deepcopy(self.doc)
        enrich(doc,self.queue,self.now,"gemini-test",lambda rows:self.answer(rows)*2)
        self.assertNotIn("semanticSummaryZh",doc["events"][0])

    def test_outage_is_bounded_and_rollback_evidence_does_not_match(self):
        self.assertFalse(enrich(self.doc,[{**self.queue[0],"hash":"wrong"}],self.now,"gemini-test",lambda _:self.fail("stale evidence")))
        def unavailable(_):
            raise OSError("unavailable")
        self.assertTrue(enrich(self.doc,self.queue,self.now,"gemini-test",unavailable))
        self.assertEqual(self.doc["semanticSummaryStatus"]["status"],"provider-unavailable")
        self.assertFalse(enrich(self.doc,self.queue,self.now,"gemini-test",lambda _:self.fail("retry loop")))


class SharedModelSemanticTests(unittest.TestCase):
    def setUp(self):
        from scripts.collect_semantic_summaries import model_candidate
        self.now=datetime(2026,11,29,tzinfo=timezone.utc)
        self.row={"id":"release-x","modelName":"Orbit 2","publishedAt":"2026-11-29","modelFamilyId":"orbit","modelVersionId":"orbit-2","url":"https://example.org/orbit-2","evidenceType":"official-release","verifiedAt":"2026-11-29","summary":"Generate images from multiple reference inputs and edit selected regions without changing the remaining composition."}
        self.candidate=model_candidate(self.row,[])

    def test_model_shares_request_cap_and_preserves_canonical_facts(self):
        from scripts.collect_semantic_summaries import enrich_combined,cached_model_reading
        doc={"events":[]}
        original=copy.deepcopy(self.row)
        def provider(rows):
            self.assertEqual(len(rows),1)
            return [{"id":"model:release-x","summary":"支持多张参考图生成与局部图像编辑，并保持其余构图不变。","evidence":"edit selected regions without changing the remaining composition"}]
        self.assertTrue(enrich_combined(doc,[],[self.row],[],self.now,"gemini-test",provider))
        self.assertEqual(self.row,original)
        self.assertEqual(doc["events"],[])
        self.assertIn("局部图像编辑",cached_model_reading(self.row,[],doc["semanticModelSummaries"]))
        self.assertEqual(cached_model_reading({**self.row,"summary":"A completely changed source description with different supported inputs."},[],doc["semanticModelSummaries"]),"")
        self.assertFalse(enrich_combined(doc,[],[self.row],[],self.now,"gemini-test",lambda _:self.fail("quota")))

    def test_generic_model_needs_exact_official_source_and_chinese_existing_is_skipped(self):
        from scripts.collect_semantic_summaries import model_candidate
        row={**self.row,"summary":"两条不同官方站点的明确发布标题及结构化发布日期一致；未自动推断许可或可用性。"}
        u={"official":True,"modelId":"orbit","url":row["url"],"publishedAt":"2026-11-29","updateType":"model-release","title":"Introducing Orbit 2","summary":self.row["summary"]}
        self.assertIsNone(model_candidate(row,[]))
        self.assertIsNone(model_candidate(row,[{**u,"modelId":"wrong"}]))
        self.assertIsNone(model_candidate(row,[{**u,"publishedAt":"2026-11-28"}]))
        self.assertIsNone(model_candidate(row,[{**u,"title":"Introducing Orbit 3"}]))
        self.assertIsNotNone(model_candidate(row,[u]))
        self.assertIsNone(model_candidate({**row,"summary":"支持多张参考图生成以及局部图像编辑。"},[u]))

    def test_coverage_denominator_and_reviewed_rows_do_not_consume_quota(self):
        from scripts.collect_semantic_summaries import coverage_report,enrich_combined,product_key
        e={"id":"p","sourceId":"official","publisherCalendarDay":"2026-11-29","featureName":"Room","sourceUrl":"https://example.org","claimType":"first-party-product-changelog"}
        doc={"events":[e]}
        review={product_key(e)}
        report=coverage_report(doc,[self.row],[],self.now,review)
        self.assertEqual(report["product"]["reviewed"],1)
        self.assertEqual(report["model"]["pendingWithEvidence"],1)
        self.assertFalse(enrich_combined(doc,[],[],[],self.now,"gemini-test",lambda _:self.fail("no work"),review))


class ProductDesignAnalysisTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,11,29,tzinfo=timezone.utc)
        self.e={"id":"p","sourceId":"higgs","publisherCalendarDay":"2026-11-29","featureName":"Orbit Room","sourceUrl":"https://example.org/room","claimType":"first-party-product-changelog","updateType":"product-feature","summaryZh":"可在空间画布上布置参考图，并在不同场景复用相机布局。"}
        self.doc={"events":[self.e],"sources":[{"id":"higgs","vendor":"Higgsfield"}]}
        self.result={"id":"p","pain":"多镜头创作时可能需要反复调整空间中的机位。","idea":"可探索把场景布局保存为可复用的项目模板。","test":"用相同素材比较手动调整与模板复用的操作步骤。"}

    def test_transient_analysis_retry_is_delayed_smaller_and_once(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis
        self.doc["events"]=[{**self.e,"id":f"p{i}"} for i in range(6)]
        calls=[]
        def fail(rows):
            calls.append(len(rows))
            raise TimeoutError("private transport detail")
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},fail))
        status=self.doc["productAnalysisStatus"]
        self.assertEqual(status["attemptCount"],1)
        self.assertEqual(status["errorCode"],"network-timeout")
        self.assertEqual(status["retryAt"],(self.now+timedelta(hours=4)).isoformat())
        self.assertFalse(enrich_product_analysis(self.doc,self.now+timedelta(hours=3),{},lambda _:self.fail("too early")))
        self.assertTrue(enrich_product_analysis(self.doc,self.now+timedelta(hours=4),{},fail))
        self.assertEqual(calls,[6,2])
        self.assertEqual(self.doc["productAnalysisStatus"]["attemptCount"],2)
        self.assertNotIn("retryAt",self.doc["productAnalysisStatus"])
        self.assertFalse(enrich_product_analysis(self.doc,self.now+timedelta(hours=8),{},lambda _:self.fail("retry loop")))

    def test_quota_and_legacy_failure_do_not_trigger_recovery(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis
        from urllib.error import HTTPError
        def quota(_):
            raise HTTPError("https://example.org/",429,"quota",{},None)
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},quota))
        self.assertEqual(self.doc["productAnalysisStatus"]["errorCode"],"http-quota-or-rate-limit")
        self.assertNotIn("retryAt",self.doc["productAnalysisStatus"])
        self.assertFalse(enrich_product_analysis(self.doc,self.now+timedelta(hours=5),{},lambda _:self.fail("quota retry")))
        self.doc["productAnalysisStatus"]={"version":3,"attemptDay":"2026-11-29","accepted":0,
                                          "status":"provider-unavailable","errorCode":"network-timeout"}
        self.assertFalse(enrich_product_analysis(self.doc,self.now+timedelta(hours=5),{},lambda _:self.fail("legacy timestamp unknown")))

    def test_successful_recovery_preserves_grounding_and_closes_budget(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis
        def fail(_):
            raise TimeoutError()
        original=copy.deepcopy(self.e)
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},fail))
        self.assertTrue(enrich_product_analysis(self.doc,self.now+timedelta(hours=4),{},lambda rows:[self.result]))
        self.assertEqual(self.doc["productAnalysisStatus"]["status"],"generated")
        self.assertEqual(self.doc["productAnalysisStatus"]["attemptCount"],2)
        self.assertEqual(self.doc["productDesignAnalysis"]["p"]["analysis"],self.result)
        self.assertEqual(self.e,original)
        self.assertFalse(enrich_product_analysis(self.doc,self.now+timedelta(hours=8),{},lambda _:self.fail("duplicate")))

    def test_daily_cap_cache_invalidation_and_fact_separation(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis
        original=copy.deepcopy(self.e)
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},lambda rows:[self.result]))
        self.assertEqual(self.e,original)
        self.assertEqual(self.doc["productDesignAnalysis"]["p"]["analysis"],self.result)
        self.assertFalse(enrich_product_analysis(self.doc,self.now,{},lambda _:self.fail("duplicate request")))
        self.e["summaryZh"]="支持对视频指定片段的光照和色彩进行局部调整。"
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},lambda _:self.fail("daily cap")))
        self.assertEqual(self.doc["productDesignAnalysis"],{})

    def test_reject_false_fact_and_external_leads(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},lambda rows:[{**self.result,"idea":"Renoise 已上线此功能并保证所有用户能够使用。"}]))
        self.assertEqual(self.doc["productDesignAnalysis"],{})
        self.e["claimType"]="external-product-report"
        self.doc.pop("productAnalysisStatus")
        self.assertFalse(enrich_product_analysis(self.doc,self.now,{},lambda _:self.fail("unverified lead")))

    def test_reviewed_basis_has_priority_and_failure_is_nonblocking(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis,product_key
        reviewed={product_key(self.e):"支持多镜头共享相机布局，减少重复设置。"}
        def provider(rows):
            self.assertEqual(rows[0]["basis"],reviewed[product_key(self.e)])
            raise OSError("quota")
        self.assertTrue(enrich_product_analysis(self.doc,self.now,reviewed,provider))
        self.assertEqual(self.doc["productAnalysisStatus"]["status"],"provider-unavailable")


    def test_wrong_product_identity_invalidates_legacy_cache_and_allows_one_corrective_request(self):
        from scripts.collect_semantic_summaries import enrich_product_analysis,analysis_candidates,valid_analysis
        row=analysis_candidates(self.doc,self.now,{})["p"]
        bad={**self.result,"idea":"将生成的参考图通过音频采样器转换为可演奏采样乐器。"}
        self.assertFalse(valid_analysis(bad))
        self.doc["productDesignAnalysis"]={"p":{"input":row,"analysis":bad}}
        self.doc["productAnalysisStatus"]={"attemptDay":"2026-11-29","accepted":1}
        self.assertTrue(enrich_product_analysis(self.doc,self.now,{},lambda rows:[self.result]))
        self.assertEqual(self.doc["productDesignAnalysis"]["p"]["version"],3)
        self.assertFalse(enrich_product_analysis(self.doc,self.now,{},lambda _:self.fail("duplicate corrective request")))


class SemanticHotDigestTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        self.item={"id":"a","title":"Orbit 2 视频模型正式发布","summary":"厂商公告介绍参考图生成视频功能。","publishedAt":"2026-11-29T02:00:00Z","selected":True,"links":{"original":"https://example.org/a"}}
        self.snapshots={"AIHOT":{"items":[self.item]},"AIPick":{"items":[{**self.item,"id":"b","links":{"original":"https://example.org/b"}}]}}
        self.result={"title":"Orbit 2 视频模型发布报道","summary":"据上游摘要，两条聚合报道均关注该视频模型的参考图生成能力。","members":["AIHOT:a","AIPick:b"]}

    def test_group_preserves_sources_and_invalidates_changed_input(self):
        from scripts.collect_semantic_summaries import enrich_hot_digest
        doc={}
        self.assertTrue(enrich_hot_digest(doc,self.snapshots,self.now,lambda rows:[self.result]))
        self.assertEqual(len(doc["semanticHotDigest"]["groups"]),1)
        self.assertFalse(enrich_hot_digest(doc,self.snapshots,self.now,lambda _:self.fail("daily cap")))
        self.item["title"]="Orbit 2 视频模型内测预告"
        self.assertTrue(enrich_hot_digest(doc,self.snapshots,self.now,lambda _:self.fail("daily cap")))
        self.assertEqual(doc["semanticHotDigest"]["groups"],[])

    def test_reject_unknown_members_numbers_and_mixed_stages(self):
        from scripts.collect_semantic_summaries import hot_inputs,valid_hot_group
        rows={x["id"]:x for x in hot_inputs(self.snapshots,self.now)}
        self.assertTrue(valid_hot_group(self.result,rows))
        self.assertFalse(valid_hot_group({**self.result,"members":["unknown"]},rows))
        self.assertFalse(valid_hot_group({**self.result,"summary":"该模型支持高达999秒的原生视频输出。"},rows))
        rows["AIHOT:a"]["title"]="Orbit 2 创作者分享全新视频工作流"
        self.assertFalse(valid_hot_group(self.result,rows))
        rows["AIHOT:a"]["title"]="Orbit 2 视频模型内测预告"
        self.assertFalse(valid_hot_group(self.result,rows))


class ProviderDiagnosticsTests(unittest.TestCase):
    def test_analysis_has_longer_bounded_timeout_without_additional_requests(self):
        from unittest.mock import patch
        from scripts.collect_semantic_summaries import request_product_analysis, request_summaries, request_json
        from scripts.collect_semantic_summaries import PRODUCT_ANALYSIS_REQUEST_TIMEOUT, DEFAULT_REQUEST_TIMEOUT
        rows=[{"id":"a","brand":"Flova","title":"Feature","basis":"可编辑视频字幕。","body":"Editable subtitles"}]
        with patch("scripts.collect_semantic_summaries.request_json",return_value=[]) as request:
            self.assertEqual(request_product_analysis(rows,"gemini-test","key"),[])
            request.assert_called_once()
            self.assertEqual(request.call_args.kwargs["timeout"],PRODUCT_ANALYSIS_REQUEST_TIMEOUT)
        with patch("scripts.collect_semantic_summaries.request_json",return_value=[]) as request:
            self.assertEqual(request_summaries(rows,"gemini-test","key"),[])
            request.assert_called_once()
            self.assertNotIn("timeout",request.call_args.kwargs)
        self.assertEqual(DEFAULT_REQUEST_TIMEOUT,20)
        self.assertEqual(PRODUCT_ANALYSIS_REQUEST_TIMEOUT,45)
        with patch("scripts.collect_semantic_summaries.urllib.request.build_opener") as opener:
            opener.return_value.open.side_effect=TimeoutError("secret")
            with self.assertRaises(TimeoutError):
                request_json("prompt","gemini-test","key",timeout=PRODUCT_ANALYSIS_REQUEST_TIMEOUT)
            opener.return_value.open.assert_called_once()
            self.assertEqual(opener.return_value.open.call_args.kwargs["timeout"],45)

    def test_error_codes_are_sanitized_and_distinguish_quota(self):
        from scripts.collect_semantic_summaries import provider_error_code,ProviderResponseError
        import urllib.error
        for code,expected in [(429,"http-quota-or-rate-limit"),(403,"http-forbidden"),(404,"http-model-not-found"),(503,"http-server-error")]:
            self.assertEqual(provider_error_code(urllib.error.HTTPError("https://example.org/secret",code,"secret",{},None)),expected)
        self.assertEqual(provider_error_code(TimeoutError("secret")),"network-timeout")
        self.assertEqual(provider_error_code(ProviderResponseError("incomplete-max-tokens")),"incomplete-max-tokens")
        self.assertEqual(provider_error_code(ValueError("secret")),"invalid-response")

    def test_hot_error_keeps_daily_cap_and_safe_diagnostic(self):
        from scripts.collect_semantic_summaries import enrich_hot_digest
        import urllib.error
        now=datetime(2026,11,29,12,tzinfo=timezone.utc)
        snapshots={"AIHOT":{"items":[{"id":"a","title":"Orbit 2 视频模型正式发布","summary":"厂商公告介绍参考图生成视频功能。","publishedAt":"2026-11-29T02:00:00Z","selected":True,"links":{"original":"https://example.org/a"}}]}}
        doc={}
        def fail(_):
            raise urllib.error.HTTPError("https://example.org/secret",429,"secret",{},None)
        self.assertTrue(enrich_hot_digest(doc,snapshots,now,fail))
        self.assertEqual(doc["semanticHotDigest"]["errorCode"],"http-quota-or-rate-limit")
        self.assertNotIn("secret",str(doc))
        self.assertFalse(enrich_hot_digest(doc,snapshots,now,lambda _:self.fail("retry")))


class DailyResearchFocusTests(unittest.TestCase):
    def test_recent_competitor_focus_is_bounded_and_excludes_nonfacts(self):
        from scripts.build_model_release_digest import daily_research_focus
        from datetime import date
        app={"sources":[{"id":"h","vendor":"Higgsfield"},{"id":"l","vendor":"LibTV"}],"events":[]}
        for i in range(6):
            app["events"].append({"id":str(i),"sourceId":"h" if i<5 else "l","publisherCalendarDay":"2026-11-28","claimType":"first-party-product-changelog","updateType":"product-feature","featureName":"Feature "+str(i),"sourceUrl":"https://example.org/"+str(i),"summaryZh":"在创作画布中保存和复用相机布局。"})
        app["events"].append({**app["events"][0],"id":"bad","claimType":"external-product-report"})
        app["events"].append({**app["events"][0],"id":"old","publisherCalendarDay":"2026-11-01"})
        result=daily_research_focus(app,date(2026,11,29),{})
        self.assertEqual(result["asOf"],"2026-11-29")
        self.assertEqual(len(result["competitorUpdates"]),4)
        self.assertEqual({x["brand"] for x in result["competitorUpdates"]},{"Higgsfield","LibTV"})
        self.assertTrue(all(x["id"] not in {"bad","old"} for x in result["competitorUpdates"]))


class DurableEvidenceTests(unittest.TestCase):
    def test_retained_after_cooldown_and_provider_failure_then_removed_on_success(self):
        from scripts.collect_semantic_summaries import sync_pending_evidence
        fixture=SemanticSummaryTests()
        fixture.setUp()
        doc=fixture.doc
        self.assertEqual(len(doc["semanticPendingEvidence"]),1)
        def fail(_):
            raise OSError("unavailable")
        self.assertTrue(enrich(doc,doc["semanticPendingEvidence"],fixture.now,"gemini-test",fail))
        # Source is not due to be reread; the queue is no longer runner-local.
        later=collect({"sources":[fixture.spec]},doc,fixture.now+timedelta(minutes=10),lambda _:self.fail("cooldown"))
        self.assertEqual(later["semanticPendingEvidence"],doc["semanticPendingEvidence"])
        tomorrow=fixture.now+timedelta(days=1)
        self.assertTrue(enrich(later,later["semanticPendingEvidence"],tomorrow,"gemini-test",fixture.answer))
        self.assertTrue(sync_pending_evidence(later,[],tomorrow))
        self.assertNotIn("semanticPendingEvidence",later)

    def test_hash_changes_expiry_and_long_body_do_not_persist(self):
        from scripts.collect_semantic_summaries import pending_evidence
        fixture=SemanticSummaryTests()
        fixture.setUp()
        doc=copy.deepcopy(fixture.doc)
        self.assertEqual(pending_evidence(doc,[],fixture.now+timedelta(days=7)),[])
        doc["events"][0]["semanticEvidenceHash"]="changed"
        self.assertEqual(pending_evidence(doc,[],fixture.now),[])
        doc=copy.deepcopy(fixture.doc)
        row={**fixture.queue[0],"body":"x"*601}
        row["hash"]=hashlib.sha256(row["body"].encode()).hexdigest()
        doc["events"][0]["semanticEvidenceHash"]=row["hash"]
        self.assertEqual(pending_evidence(doc,[row],fixture.now),[])


class ProductCapabilityGroundingTests(unittest.TestCase):
    def test_resolution_is_not_upscaling_and_routing_needs_measurable_routing(self):
        from scripts.collect_semantic_summaries import analysis_rejection
        row={"basis":"图像分辨率选项扩展至4K。"}
        common={"id":"p","pain":"创作者可能需要更高分辨率的图像输出。","idea":"构建图像超分与细节增强工具，自动修复纹理。","test":"对比原始图像与增强图像，记录盲评效果。"}
        self.assertEqual(analysis_rejection(common,row),"resolution-substitution")
        good={**common,"idea":"探索提供明确的4K图像输出选项与交付预览。","test":"固定输入，对比两种分辨率的图像细节及耗时。"}
        self.assertEqual(analysis_rejection(good,row),"")
        route={"basis":"统一生图、生视频、音频，并按意图分流到不同模型路由。"}
        item={**common,"idea":"探索统一意图路由与模型选择的确认机制。","test":"记录两种方案的模型路由正确性和人工确认次数。"}
        self.assertEqual(analysis_rejection(item,route),"")
        self.assertEqual(analysis_rejection({**item,"test":"比较连续分镜之间的视觉风格一致性。"},route),"routing-test-missing")

    def test_real_production_phrasing_preserves_resolution_and_joint_generation(self):
        from scripts.collect_semantic_summaries import analysis_rejection
        fixture=ProductDesignAnalysisTests()
        fixture.setUp()
        base=fixture.result
        resolution={"basis":"Seedream 5.5 图像输出新增 4K 选项，与原 1K、1.5K、2K 并列；公告注明当时美国地区不可用。"}
        self.assertEqual(analysis_rejection({**base,"idea":"构建图像超分与细节增强工具，自动修复纹理。"},resolution),"resolution-substitution")
        self.assertEqual(analysis_rejection({**base,"idea":"探索明确的4K图像输出与交付预览。","test":"固定输入，对比两种分辨率的图像细节及耗时。"},resolution),"")
        joint={"basis":"Higgsfield 日志宣布接入 MAGI-2，支持音视频联合生成及局部编辑；公告列出 1080p、25 fps、4–30 秒，单次最多参考 10 图、5 视频、5 音频，并支持首尾帧。"}
        self.assertEqual(analysis_rejection(base,joint),"joint-generation-workflow-missing")
        good={**base,"idea":"探索音视频联合生成后的局部编辑流程。","test":"比较两种流程的音画同步与非编辑区域保留。"}
        self.assertEqual(analysis_rejection(good,joint),"")
        self.assertEqual(analysis_rejection({**good,"test":"比较两种方案的操作次数与生成耗时。"},joint),"joint-generation-test-missing")

    def test_translation_and_migration_do_not_retry_same_day(self):
        from scripts.collect_semantic_summaries import analysis_rejection,enrich_product_analysis
        row={"basis":"翻译视频对白，保留画面并生成可编辑副本。"}
        item={"id":"p","pain":"多语言视频制作可能需要反复调整对白时序。","idea":"探索翻译后的对白副本与可编辑时间轴。","test":"对比人工和候选流程的翻译准确性与对白时序。"}
        self.assertEqual(analysis_rejection(item,row),"")
        self.assertEqual(analysis_rejection({**item,"idea":"探索自动音频伸缩与节奏标记能力。"},row),"translation-workflow-missing")
        fixture=ProductDesignAnalysisTests()
        fixture.setUp()
        fixture.doc["productAnalysisStatus"]={"version":2,"attemptDay":"2026-11-29","accepted":0}
        self.assertFalse(enrich_product_analysis(fixture.doc,fixture.now,{},lambda _:self.fail("no extra migration call")))


class TitleTranslationTests(unittest.TestCase):
    def setUp(self):
        from scripts.collect_semantic_summaries import enrich_titles
        self.enrich=enrich_titles
        self.now=datetime(2026,12,18,tzinfo=timezone.utc)
        self.doc={"events":[
            {"id":"v1","claimType":"first-party-product-video","featureName":"Big-Screen Looks from $0.01/sec | Kling 4.5 on TapNow","videoPublishedAt":"2026-12-15T10:04:12+00:00"},
            {"id":"c1","claimType":"first-party-product-changelog","featureName":"Sign in with Apple","publisherCalendarDay":"2026-12-10"},
            {"id":"old","claimType":"first-party-product-changelog","featureName":"Ancient feature title","publisherCalendarDay":"2026-01-10"},
            {"id":"zh","claimType":"first-party-product-changelog","featureName":"支持中文","publisherCalendarDay":"2026-12-10"},
        ]}

    def test_translates_recent_titles_only_and_validates(self):
        seen=[]
        def provider(rows):
            seen.extend(r["id"] for r in rows)
            return [{"id":"v1","zh":"每秒 0.01 美元起的大屏质感 | TapNow 上的 Kling 4.5"},{"id":"c1","zh":"支持 99 种 Apple 登录"}]
        self.assertTrue(self.enrich(self.doc,self.now,(),provider))
        self.assertEqual(sorted(seen),["c1","v1"])
        ev={e["id"]:e for e in self.doc["events"]}
        self.assertIn("Kling 4.5",ev["v1"]["semanticTitleZh"])
        self.assertNotIn("semanticTitleZh",ev["c1"])  # invented number rejected
        self.assertEqual(self.doc["semanticTitleStatus"]["accepted"],1)

    def test_no_repeat_after_zero_accepted_and_failure_is_safe(self):
        self.enrich(self.doc,self.now,(),lambda rows:(_ for _ in ()).throw(OSError("x")))
        self.assertEqual(self.doc["semanticTitleStatus"]["status"],"provider-unavailable")
        self.assertFalse(self.enrich(self.doc,self.now,(),lambda rows:self.fail("retry after zero accepted")))

    def test_new_titles_after_a_failed_attempt_are_retried_same_day(self):
        self.enrich(self.doc,self.now,(),lambda rows:[])
        self.assertEqual(self.doc["semanticTitleStatus"]["status"],"no-valid-output")
        self.assertFalse(self.enrich(self.doc,self.now,(),lambda rows:self.fail("same batch retried")))
        self.doc["events"].append({"id":"b1","claimType":"first-party-product-changelog",
                                   "featureName":"Meet Higgsfield Anime Studio: Short Story to Anime Video","publisherCalendarDay":"2026-12-17"})
        self.assertTrue(self.enrich(self.doc,self.now,(),lambda rows:[{"id":"b1","zh":"推出 Higgsfield Anime Studio：把短故事变成动漫视频"}]))
        self.assertEqual((self.doc["semanticTitleStatus"]["attempts"],self.doc["semanticTitleStatus"]["accepted"]),(2,1))
        self.assertIn("动漫视频",{e["id"]:e for e in self.doc["events"]}["b1"]["semanticTitleZh"])
