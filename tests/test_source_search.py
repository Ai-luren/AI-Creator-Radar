import unittest
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError
from scripts.collect_source_search import build_targets, parse_aihot_pointers, search, augment_discovery

class SourceSearchTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 27, tzinfo=timezone.utc)
        self.families = [{"id":"demo","versions":[{"id":"v3","name":"Demo v3"},{"id":"v3-live","name":"Demo v3 Live"}]}]
        self.discovery = {"items":[{"id":"lead","sourceId":"feed","title":"Demo v3 launched","officialArticleUrls":[],
                                    "firstSeenAt":"2026-11-26T00:00:00Z"}]}
        self.allowed = {"official.example":["/blog/"]}
        self.target = next(iter(build_targets(self.families,self.discovery).values()))

    def run_search(self, old=None, hours=0, fetcher=lambda *args: ([],"etag"), discovery=None):
        return search(self.families,discovery or self.discovery,old or {},self.allowed,
                      self.now+timedelta(hours=hours),aihot_fetcher=fetcher)

    def test_build_targets_does_not_guess_unknown_headlines(self):
        rows = {"items":self.discovery["items"]+[{"id":"ambiguous","sourceId":"feed","title":"Demo v3 vs Demo v3 Live","officialArticleUrls":[]},
                                                {"id":"upload","sourceId":"hf","title":"Demo v3 Live","dateKind":"repository-created-at"}]}
        self.assertEqual(len(build_targets(self.families,rows)),1)

    def test_new_model_name_from_exact_repository_and_independent_briefing(self):
        repo = {"id":"repo","sourceId":"hf-inclusionai","title":"inclusionAI/Ming-Image-0.2-Design",
                "url":"https://huggingface.co/inclusionAI/Ming-Image-0.2-Design","dateKind":"repository-created-at",
                "reportedAt":"2026-11-25T00:00:00Z","firstSeenAt":"2026-11-26T00:00:00Z"}
        lead = {"id":"new","sourceId":"local-aihot-daily","title":"蚂蚁开源 Ming-Image-0.2-Design 图像模型",
                "officialArticleUrls":[],"firstSeenAt":"2026-11-26T00:00:00Z"}
        calls=[]
        result=self.run_search(discovery={"items":[repo,lead]},fetcher=lambda target,*a:calls.append(target["query"]) or ([],"etag"))
        self.assertEqual(calls,["Ming-Image-0.2-Design"])
        target=result["targets"][0]
        self.assertIsNone(target["identity"])
        for rows in ([lead], [repo], [repo,dict(lead,title="Ming-Image-0.2-Design-Layer 发布")],
                     [dict(repo,url="https://huggingface.co/other/Ming-Image-0.2-Design"),lead]):
            self.assertEqual(build_targets(self.families,{"items":rows}),{})

    def test_repository_backed_unknown_name_is_asked_for(self):
        name = "Ming-Image-0.2-Design"
        repo = {"id":"repo","sourceId":"hf-inclusionai","title":"inclusionAI/"+name,
                "url":"https://huggingface.co/inclusionAI/"+name,"dateKind":"repository-created-at",
                "firstSeenAt":"2026-11-26T00:00:00Z"}
        lead = {"id":"lead","sourceId":"local-aihot-daily","title":name+" 发布",
                "firstSeenAt":"2026-11-26T00:00:00Z","officialArticleUrls":[]}
        discovery = {"items":[repo,lead]}
        calls = []
        def primary(target, allowed, families, etag):
            calls.append(target["query"])
            payload = {"items":[{"category":"ai-models","title":name+" 发布",
                       "links":{"original":"https://official.example/blog/design","aihot":"https://aihot.news/items/design"}},
                      {"category":"ai-models","title":name+"-Layer 发布",
                       "links":{"original":"https://official.example/blog/layer","aihot":"https://aihot.news/items/layer"}}]}
            return parse_aihot_pointers(payload,target,allowed,families), '"etag"'
        result = search(self.families,discovery,{},self.allowed,self.now,
                      aihot_fetcher=primary)
        self.assertEqual(calls,[name])
        self.assertEqual(result["summary"]["attemptedThisRun"],1)
        self.assertEqual(result["summary"]["aihotAttemptedThisRun"],1)
        target = result["targets"][0]
        self.assertTrue(target["repositoryBacked"])
        self.assertIsNone(target["identity"])
        self.assertEqual([r["officialCandidateUrl"] for r in target["results"]],["https://official.example/blog/design"])
        self.assertNotIn("publishedAt",target["results"][0])

    def test_curated_exact_original_repository_link_does_not_require_full_vendor_listing(self):
        name = "Nemotron-Labs-Image-30B-A3B"
        lead = {"id":"direct","sourceId":"local-juya-daily","title":"NVIDIA 开放 "+name,
                "url":"https://huggingface.co/nvidia/"+name,"officialArticleUrls":[],
                "reportedAt":"2026-11-26","firstSeenAt":"2026-11-26T02:00:00Z"}
        calls=[]
        result=search(self.families,{"items":[lead]},{},self.allowed,self.now,
                      aihot_fetcher=lambda t,*a:(calls.append(t["query"]) or [],"etag"))
        self.assertEqual(calls,[name])
        target=result["targets"][0]
        self.assertTrue(target["repositoryBacked"])
        self.assertIsNone(target["identity"])
        self.assertEqual(augment_discovery({"items":[lead]},result),{"items":[lead]})
        for wrong in (dict(lead,url=lead["url"]+"/tree/main"),
                      dict(lead,url="https://huggingface.co.evil.test/nvidia/"+name),
                      dict(lead,url="https://huggingface.co/nvidia/"+name+"-Other"),
                      dict(lead,title=lead["title"]+"-Other"),
                      dict(lead,sourceId="untrusted-feed")):
            self.assertEqual(build_targets(self.families,{"items":[wrong]}),{})
        competing = dict(lead,id="other",url="https://huggingface.co/other/"+name)
        self.assertEqual(build_targets(self.families,{"items":[lead,competing]}),{})

    def test_distinct_fresh_report_with_old_detection_respects_the_cooldown(self):
        lead = dict(self.discovery["items"][0],reportedAt="2026-11-27",
                    firstSeenAt="2026-10-01T00:00:00Z")
        previous={"schema":"source-search/v1","targets":[],
                  "aihotService":{"nextAttemptAt":(self.now+timedelta(minutes=10)).isoformat(),"error":None}}
        result=search(self.families,{"items":[lead]},previous,self.allowed,self.now,
                      aihot_fetcher=lambda *a:self.fail("aggregate cooldown"))
        self.assertEqual(result["summary"]["attemptedThisRun"],0)
        self.assertEqual(result["targets"][0]["priorityDay"],"2026-11-27")
        self.assertEqual(result["targets"][0]["firstDetectedAt"],lead["firstSeenAt"])

    def test_distinct_recent_report_reopens_priority_without_resetting_first_detection(self):
        old = dict(self.discovery["items"][0], reportedAt="2026-11-04", firstSeenAt="2026-11-04T00:00:00Z")
        fresh = dict(old,id="fresh",reportedAt="2026-11-27",firstSeenAt=self.now.isoformat())
        second = dict(old,id="week",title="Demo v3 Live launched",reportedAt="2026-11-22",firstSeenAt=self.now.isoformat())
        calls=[]
        result=search(self.families,{"items":[old,fresh,second]},{},self.allowed,self.now,
                      aihot_fetcher=lambda t,*a:(calls.append(t["query"]) or [],"etag"))
        self.assertEqual(calls,["Demo v3","Demo v3 Live"])
        target=next(t for t in result["targets"] if t["query"]=="Demo v3")
        self.assertEqual(target["priorityDay"],"2026-11-27")
        self.assertEqual(target["firstDetectedAt"],old["firstSeenAt"])
        self.assertEqual(result["summary"]["priorityTargetCounts"],{"latestThreeDays":1,"remainingSevenDays":1,"outsideHotWindowOrUnknown":0})

    def test_historical_target_kept_without_index_requests(self):
        old = {"items":[dict(self.discovery["items"][0], firstSeenAt="2026-09-01T00:00:00Z")]}
        result = self.run_search(discovery=old,fetcher=lambda *a:self.fail("historical query"))
        self.assertEqual(result["summary"]["attemptedThisRun"],0)
        self.assertEqual(len(result["targets"]),1)
        self.assertTrue(result["targets"][0]["active"])

    def test_newest_names_are_asked_first_and_eight_day_old_ones_never(self):
        lead = self.discovery["items"][0]
        leads = {"items":[lead,dict(lead,id="week",title="Demo v3 Live launched",firstSeenAt="2026-11-22T00:00:00Z")]}
        calls = []
        self.run_search(discovery=leads,fetcher=lambda target,*a:calls.append(target["query"]) or ([],"etag"))
        self.assertEqual(calls,["Demo v3","Demo v3 Live"])
        later = self.run_search(hours=8*24,fetcher=lambda *a:self.fail("old index request"))
        self.assertEqual(later["summary"]["attemptedThisRun"],0)

    def test_a_run_asks_for_a_few_names_and_stops_at_the_first_refusal(self):
        from scripts.collect_source_search import NAMES_PER_RUN
        self.families = [{"id":"demo","versions":[{"id":"v"+str(n),"name":"Demo v"+str(n)} for n in range(1,NAMES_PER_RUN+3)]}]
        leads = {"items":[{**self.discovery["items"][0],"id":str(n),"title":"Demo v"+str(n)+" launched"} for n in range(1,NAMES_PER_RUN+3)]}
        calls = []
        first = self.run_search(discovery=leads,fetcher=lambda target,*a:calls.append(target["query"]) or ([],"etag"))
        self.assertEqual((len(calls),first["summary"]["attemptedThisRun"]),(NAMES_PER_RUN,NAMES_PER_RUN))
        self.run_search(first,discovery=leads,fetcher=lambda *a:self.fail("the index rests between runs"))
        second = self.run_search(first,hours=1,discovery=leads,fetcher=lambda target,*a:calls.append(target["query"]) or ([],"etag"))
        self.assertEqual(len(set(calls)),NAMES_PER_RUN+2,"the rest of the queue goes next, nothing is asked twice")
        self.assertEqual(second["summary"]["targetStates"],{"no-matching-index-results":NAMES_PER_RUN+2})
        refused = []
        def deny(target,*args):
            refused.append(target["query"])
            raise HTTPError("https://aihot.news/",429,"limit",{},None)
        self.run_search(discovery=leads,fetcher=deny)
        self.assertEqual(len(refused),1)

    def test_found_pages_survive_an_outage_and_old_index_rows_are_not_passed_on(self):
        row = {"provider":"aihot-targeted","url":"https://official.example/blog/v3","title":"Demo v3","officialCandidateUrl":"https://official.example/blog/v3",
               "discoveryPointer":"https://aihot.news/items/demo"}
        first = self.run_search(fetcher=lambda *a:([row],"etag"))
        def fail(*args):
            raise OSError("503")
        second = self.run_search(first,hours=25,fetcher=fail)
        self.assertEqual(second["targets"][0]["results"],first["targets"][0]["results"])
        merged = augment_discovery(self.discovery,first)
        self.assertEqual(merged["items"][1]["dateKind"],"index-observed-only")
        self.assertIsNone(merged["items"][1]["reportedAt"])
        self.assertEqual(len(augment_discovery(merged,first)["items"]),2)
        first["targets"][0]["results"][0].pop("provider")
        self.assertEqual(augment_discovery(self.discovery,first)["items"],self.discovery["items"])


class AIHOTTargetedTests(unittest.TestCase):
    setUp=SourceSearchTests.setUp
    run_search=SourceSearchTests.run_search
    def payload(self):
        return {"items":[
            {"category":"ai-models","title":"Demo v3 released","summary":"Never retain this summary",
             "links":{"original":"https://official.example/blog/v3","aihot":"https://aihot.news/items/demo"}},
            {"category":"ai-models","title":"Demo v3 Live released","links":{"original":"https://official.example/blog/live","aihot":"https://aihot.news/items/live"}},
            {"category":"tip","title":"Demo v3 tutorial","links":{"original":"https://official.example/blog/tutorial","aihot":"https://aihot.news/items/tutorial"}},
            {"category":"ai-models","title":"Demo v3 released","links":{"original":"https://official.example.evil.test/blog/v3","aihot":"https://aihot.news/items/fake"}},
            {"category":"ai-models","title":"Demo v3 released","links":{"original":"https://official.example/blog/another","aihot":"https://evil.example/items/fake"}}]}

    def test_targeted_fallback_is_bounded_and_does_not_copy_aihot_text(self):
        old={}
        calls=[]
        def aihot(target,allowed,families,etag):
            calls.append(target["query"])
            return parse_aihot_pointers(self.payload(),target,allowed,families),'"etag"'
        result=search(self.families,self.discovery,old,self.allowed,self.now+timedelta(minutes=5),
                      aihot_fetcher=aihot)
        self.assertEqual(calls,["Demo v3"])
        self.assertEqual(result["summary"]["attemptedThisRun"],1)
        self.assertEqual(result["summary"]["aihotAttemptedThisRun"],1)
        self.assertEqual(result["summary"]["aihotPointers"],1)
        row=result["targets"][0]["results"][0]
        self.assertEqual(row["title"],"Demo v3")
        self.assertNotIn("summary",row)
        self.assertIsNone(row["indexSeenAt"])
        candidate=augment_discovery(self.discovery,result)["items"][-1]
        self.assertEqual(candidate["sourceId"],"aihot-targeted")
        self.assertIsNone(candidate["reportedAt"])
        self.assertEqual(candidate["discoveryPointer"],"https://aihot.news/items/demo")
        second=search(self.families,self.discovery,result,self.allowed,self.now+timedelta(minutes=10),
                      aihot_fetcher=lambda *args:self.fail("AIHOT cooldown"))
        self.assertEqual(second["summary"]["attemptedThisRun"],0)

    def test_short_display_label_uses_exact_full_registered_name(self):
        families=[{"id":"demo","versions":[{"id":"v3","name":"3","releaseEvidence":{"modelName":"Demo v3"}}]}]
        self.assertEqual(next(iter(build_targets(families,self.discovery).values()))["query"],"Demo v3")

    def test_aihot_retry_after_and_no_new_pointers_on_failure(self):
        old={}
        def deny(*args):
            raise HTTPError("https://aihot.news/",429,"limit",{"Retry-After":"86400"},None)
        result=search(self.families,self.discovery,old,self.allowed,self.now+timedelta(minutes=5),
                      aihot_fetcher=deny)
        self.assertEqual(result["summary"]["aihotPointers"],0)
        self.assertEqual(result["aihotService"]["nextAttemptAt"],(self.now+timedelta(days=1,minutes=5)).isoformat())
        self.assertIsNone(result["summary"]["aihotLastSuccessAt"])


    def test_second_index_fills_what_the_first_did_not_have(self):
        calls=[]
        def primary(target,allowed,families,etag):
            calls.append("aihot")
            return [],"primary"
        def secondary(target,allowed,families,etag):
            calls.append("aipick")
            payload=self.payload()
            for item in payload["items"]:
                item["links"]["aihot"]=item["links"]["aihot"].replace("aihot.news","aipick.news")
            return parse_aihot_pointers(payload,target,allowed,families,"aipick-targeted"),"secondary"
        first=search(self.families,self.discovery,{},self.allowed,self.now,
                      aihot_fetcher=primary,aipick_fetcher=secondary)
        self.assertEqual(calls,["aihot"])
        self.assertEqual(first["summary"]["aihotPointers"],0)
        second=search(self.families,self.discovery,first,self.allowed,self.now+timedelta(minutes=35),
                      aihot_fetcher=primary,aipick_fetcher=secondary)
        self.assertEqual(calls,["aihot","aipick"])
        self.assertEqual(second["summary"]["aipickPointers"],1)
        candidate=augment_discovery(self.discovery,second)["items"][-1]
        self.assertEqual(candidate["sourceId"],"aipick-targeted")
        self.assertEqual(candidate["attribution"]["name"],"AIPick")
        self.assertIsNone(candidate["reportedAt"])

    def test_aipick_cannot_relabel_aihot_pointer_as_independent(self):
        self.assertEqual(parse_aihot_pointers(self.payload(),next(iter(build_targets(self.families,self.discovery).values())),self.allowed,self.families,"aipick-targeted"),[])
