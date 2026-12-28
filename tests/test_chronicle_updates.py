import importlib.util
import json
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "collect_chronicle_updates.py"
SPEC = importlib.util.spec_from_file_location("collect_chronicle_updates", MODULE_PATH)
chronicles = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(chronicles)


class ChronicleUpdateTests(unittest.TestCase):
    def setUp(self):
        self.topics = [
            {
                "id": "openai",
                "group": "公司与模型",
                "name": "OpenAI / ChatGPT",
                "milestones": [
                    {"date": "2025-01-01", "title": "人工核验旧节点", "url": "https://openai.com/old"}
                ],
            },
            {"id": "video", "group": "技术方向", "name": "视频生成", "milestones": []},
        ]

    def test_vendor_history_config_adds_checked_nodes_once_and_sorted_stages(self):
        history = {"stages": {"openai": [{"from": "2026-01", "title": "后"}, {"from": "2025-01", "title": "前"}],
                              "missing": [{"from": "2025-01", "title": "x"}]},
                   "milestones": [{"topicId": "openai", "auditId": "a1", "date": "2026-02-01", "title": "新节点"},
                                  {"topicId": "missing", "auditId": "a2", "date": "2026-02-01", "title": "无此厂商"}]}
        for _ in range(2):
            chronicles.apply_vendor_history(self.topics, history)
        self.assertEqual([m["title"] for m in self.topics[0]["milestones"]], ["新节点", "人工核验旧节点"])
        self.assertEqual([s["title"] for s in self.topics[0]["stages"]], ["前", "后"])

    def test_vendor_history_config_is_complete(self):
        history = json.loads(chronicles.HISTORY_FILE.read_text(encoding="utf-8"))
        known = set(chronicles.vendor_topics().values())
        self.assertLessEqual(set(history["stages"]), known)
        for item in history["milestones"]:
            self.assertIn(item["topicId"], known)
            self.assertTrue(item["url"].startswith("https://") and item["verificationStatus"].startswith("已核实"))
            self.assertTrue(item["auditId"] and item["summary"] and chronicles.parse_date(item["date"]))

    def test_adds_official_model_release_with_source_and_review_label(self):
        updates = [
            {
                "id": "gpt-new-1",
                "official": True,
                "updateType": "release",
                "publishedAt": "2026-11-20T10:00:00Z",
                "vendor": "OpenAI",
                "title": "GPT 新版本发布",
                "summary": "官方发布说明。",
                "url": "https://openai.com/news/gpt-new",
                "sourceId": "openai-news",
                "sourceName": "OpenAI News",
                "lastSeenAt": "2026-11-24T00:00:00Z",
                "category": "llm",
            }
        ]
        merged, status = chronicles.merge_official_updates(self.topics, updates, "2026-11-24T00:00:00Z")
        event = merged[0]["milestones"][0]
        self.assertEqual(status["added"], 1)
        self.assertEqual(event["date"], "2026-11-20")
        self.assertEqual(event["sourceTier"], "official-primary")
        self.assertTrue(event["autoCollected"])
        self.assertIn("待复核", event["verificationStatus"])
        self.assertEqual(merged[1]["milestones"], [])

    def test_ignores_nonofficial_unmapped_and_duplicate_updates(self):
        updates = [
            {"id": "not-official", "official": False, "updateType": "release", "publishedAt": "2026-11-20", "vendor": "OpenAI", "title": "Mirror", "url": "https://mirror.example/a"},
            {"id": "unmapped", "official": True, "updateType": "release", "publishedAt": "2026-11-20", "vendor": "Unknown Co", "title": "New", "url": "https://unknown.example/a"},
            {"id": "openai-new", "official": True, "updateType": "release", "publishedAt": "2026-11-20", "vendor": "OpenAI", "title": "New", "url": "https://openai.com/new#announcement"},
            {"id": "openai-dup", "official": True, "updateType": "release", "publishedAt": "2026-11-20", "vendor": "OpenAI", "title": "Duplicate", "url": "https://openai.com/new"},
        ]
        merged, status = chronicles.merge_official_updates(self.topics, updates, "2026-11-24T00:00:00Z")
        self.assertEqual(status["added"], 1)
        self.assertEqual(status["unmatchedVendors"], ["Unknown Co"])
        self.assertEqual(len(merged[0]["milestones"]), 2)


    def test_reviewed_auto_event_and_excluded_vendors_are_not_overwritten(self):
        event = {"sourceUpdateId": "id1", "autoCollected": True, "auditId": "a1",
                 "verificationDate": "2026-11-20", "verificationStatus": "已确认：型号、日期与事件性质",
                 "date": "2026-11-20", "title": "Reviewed", "url": "https://openai.com/reviewed"}
        self.topics[0]["milestones"].append(event)
        original = dict(event)
        base = {"official": True, "publishedAt": "2026-11-21", "title": "Changed",
                "url": "https://openai.com/changed", "vendor": "OpenAI", "updateType": "model-release"}
        updates = [dict(base, id="id1"), dict(base, id="api", updateType="api"),
                   dict(base, id="pricing", updateType="pricing"), dict(base, id="pika", vendor="Pika"),
                   dict(base, id="future", publishedAt="2027-01-01")]
        merged, status = chronicles.merge_official_updates(self.topics, updates, "2026-11-24T00:00:00Z")
        self.assertEqual(event, original)
        self.assertEqual(status["added"], 0)
        self.assertEqual(status["updated"], 0)
        self.assertNotIn("pika", [x["id"] for x in merged])

    def test_distinct_families_on_same_official_page_preserve_candidate_identity(self):
        base = {"official": True, "publishedAt": "2026-11-21", "title": "Two models",
                "url": "https://openai.com/combined", "vendor": "OpenAI", "updateType": "model-release"}
        updates = [dict(base, id="a", modelId="gpt"), dict(base, id="b", modelId="gpt-image")]
        merged, status = chronicles.merge_official_updates(self.topics, updates, "2026-11-24T00:00:00Z")
        self.assertEqual(status["added"], 2)
        self.assertEqual({x.get("sourceModelId") for x in merged[0]["milestones"] if x.get("autoCollected")}, {"gpt", "gpt-image"})
        self.assertTrue(all(x.get("dateKind") == "source-date" for x in merged[0]["milestones"] if x.get("autoCollected")))

    def test_chronicle_scope_excludes_pika_and_retains_month_precision_gaga(self):
        root=MODULE_PATH.parent.parent
        topics=json.loads((root/"site/data/topics.json").read_text())
        self.assertNotIn("pika",{t["id"] for t in topics})
        self.assertNotIn("pika",chronicles.vendor_topics())
        sand=next(t for t in topics if t["id"]=="sandai")
        nodes=[n for n in sand["milestones"] if "GAGA-1" in n["title"]]
        self.assertEqual(len(nodes),1)
        self.assertEqual(nodes[0]["date"],"2025-10")
        self.assertEqual(nodes[0]["modelMentions"][0]["modelFamilyId"],"gaga-1")
        families=json.loads((root/"site/data/models.json").read_text())
        model=next(f for f in families if f["id"]=="gaga-1")
        self.assertIn("gaga-1",{v["id"] for v in model["versions"]})
        updates=[{"id":"pika-test","official":True,"updateType":"release","vendor":"Pika",
                  "title":"Pika 4 released","publishedAt":"2026-11-27","url":"https://pika.art/blog/test"}]
        merged,_=chronicles.merge_official_updates(topics,updates,"2026-11-27T04:00:00Z")
        self.assertNotIn("pika",{t["id"] for t in merged})
        self.assertEqual(len([n for n in next(t for t in merged if t["id"]=="sandai")["milestones"] if "GAGA-1" in n["title"]]),1)




class ReviewedHistoryDuplicateTests(unittest.TestCase):
    def test_only_exact_reviewed_duplicate_is_removed(self):
        for uid,(topic_id,day,family,title,url,audit_id,audit_url) in chronicles.REVIEWED_HISTORY_DUPLICATES.items():
            event={"sourceUpdateId":uid,"sourceModelId":family,"date":day,"title":title,"url":url,
                   "autoCollected":True,"sourceTier":"official-primary","verificationStatus":chronicles.PENDING_STATUS}
            audit={"auditId":audit_id,"date":day,"url":audit_url,"verificationStatus":"已确认：型号、日期与事件性质"}
            topic={"id":topic_id,"group":"公司与模型","milestones":[event,audit]}
            self.assertTrue(chronicles.redundant_review_node(topic,event))
            self.assertFalse(chronicles.redundant_review_node({**topic,"milestones":[event]},event))
            self.assertFalse(chronicles.redundant_review_node(topic,{**event,"date":"2026-11-29"}))
            self.assertFalse(chronicles.redundant_review_node(topic,{**event,"auditId":"protected"}))
            result,status=chronicles.merge_official_updates([topic],[], "2026-11-28T12:00:00Z")
            self.assertEqual(result[0]["milestones"],[audit])
            self.assertEqual(status["reconciledReviewedOrNonModel"],1)


if __name__ == "__main__":
    unittest.main()
