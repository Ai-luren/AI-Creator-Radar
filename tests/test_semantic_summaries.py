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
