import io
import json
import sys
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import collect_model_strengths as m  # noqa: E402

TODAY = date(2026, 12, 21)
PAGE = ("Introducing Kling 4.5 Preview. Generate anime shorts up to 45 seconds in one take, with native audio "
        "and smoother camera motion. Available to subscribers.")


def release(**kw):
    row = {"id": "kling-45", "modelName": "Kling 4.5 Preview", "category": "video", "url": "https://kling.ai/blog/k45",
           "publishedAt": "2026-12-14", "evidenceType": "official-release", "verifiedAt": "2026-12-14T00:00:00Z",
           "summary": "单次可生成最长 45 秒。第二个独立官方来源尚未出现，未自动推断许可。", "modelFamilyId": "kling"}
    row.update(kw)
    return row


class ModelStrengthTests(unittest.TestCase):
    def test_reviewed_readings_are_valid_and_win_without_a_call(self):
        rows = json.loads(m.REVIEWED.read_text(encoding="utf-8"))
        vocab = {t for tags in m.TAGS.values() for t in tags}
        self.assertEqual(len({x["modelVersionId"] for x in rows}), len(rows))
        for x in rows:
            self.assertTrue(x["tags"] and set(x["tags"]) <= vocab, x["modelVersionId"])
            self.assertTrue(x["evidenceUrl"].startswith("https://"))
            self.assertRegex(x["bestFor"], r"[\u4e00-\u9fff]")
            self.assertLessEqual(len(x["bestFor"]), 60)
        row = release(modelVersionId=rows[0]["modelVersionId"])
        doc = {"items": {row["id"]: {"source": row["url"], "failedOn": TODAY.isoformat()}}}
        self.assertTrue(m.apply_reviewed(doc, [row], rows))
        self.assertEqual(doc["items"][row["id"]]["bestFor"], rows[0]["bestFor"])
        self.assertFalse(m.apply_reviewed(doc, [row], rows))
        self.assertEqual(m.candidates([row], [], doc["items"], TODAY, lambda url: PAGE), [])

    def test_hy_article_text_skips_unpublished_comments_and_layout(self):
        content = '@@@coverCard\n[style]\nmargin = "1px"\n<!--内部草稿\n第二行-->\n今天，我们发布正式版。'
        body = json.dumps({"data": {"list": [{"customUrl": "hy-image35", "title": "Hy Image3.5 正式版发布", "content": content}]}}).encode()
        with patch.object(m.urllib.request, "urlopen", return_value=io.BytesIO(body)):
            self.assertEqual(m.page_text("https://hy.tencent.com/research/hy-image35"), "Hy Image3.5 正式版发布 今天，我们发布正式版。")

    def run_once(self, answer, page=PAGE, rows=None, doc=None):
        doc = doc if doc is not None else {}
        rows = rows or [release()]
        m.enrich(doc, rows, [], TODAY, lambda prompt: answer, fetch=lambda url: page)
        return doc

    def test_tags_must_be_backed_by_official_words(self):
        doc = self.run_once({"items": [{"id": "kling-45", "tags": ["动漫", "长镜头", "物理与动作", "文字渲染"],
                                         "bestFor": "适合做动漫短片和连续动作分镜"}]})
        item = doc["items"]["kling-45"]
        # "物理与动作" is backed by "camera motion"; "文字渲染" is not a video tag at all.
        self.assertEqual(item["tags"], ["动漫", "长镜头", "物理与动作"])
        self.assertEqual(item["bestFor"], "适合做动漫短片和连续动作分镜。")
        self.assertEqual(item["basis"], "official-page")

    def test_numbers_not_in_the_official_text_reject_the_line(self):
        doc = self.run_once({"items": [{"id": "kling-45", "tags": ["动漫"], "bestFor": "适合做 60 秒动漫短片"}]})
        self.assertNotIn("tags", doc["items"]["kling-45"])
        self.assertEqual(doc["items"]["kling-45"]["failedOn"], TODAY.isoformat())

    def test_advice_and_our_brand_are_rejected(self):
        doc = self.run_once({"items": [{"id": "kling-45", "tags": ["动漫"], "bestFor": "建议 Renoise 接入做动漫短片"}]})
        self.assertNotIn("tags", doc["items"]["kling-45"])

    def test_verification_remarks_never_reach_the_model(self):
        rows = m.candidates([release()], [], {}, TODAY, fetch=lambda url: "")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["basis"], "release-notes")
        self.assertIn("45 秒", rows[0]["evidence"])
        self.assertNotIn("官方来源", rows[0]["evidence"])

    def test_page_is_used_only_when_it_names_the_model(self):
        rows = m.candidates([release()], [], {}, TODAY, fetch=lambda url: "Another vendor launches Veo 9 with long takes.")
        self.assertEqual(rows[0]["basis"], "release-notes")

    def test_cached_reading_is_not_requested_again_and_failures_wait_a_day(self):
        calls = []
        doc = {"items": {"kling-45": {"source": "https://kling.ai/blog/k45", "tags": ["动漫"], "bestFor": "x。"}}}
        m.enrich(doc, [release()], [], TODAY, lambda p: calls.append(p), fetch=lambda url: PAGE)
        failed = {"items": {"kling-45": {"source": "https://kling.ai/blog/k45", "failedOn": TODAY.isoformat()}}}
        m.enrich(failed, [release()], [], TODAY, lambda p: calls.append(p), fetch=lambda url: PAGE)
        self.assertEqual(calls, [])

    def test_unverified_or_old_releases_are_skipped(self):
        rows = [release(verifiedAt=""), release(id="old", publishedAt="2026-10-01"), release(id="x", evidenceType="announcement")]
        self.assertEqual(m.candidates(rows, [], {}, TODAY, fetch=lambda url: PAGE), [])

    def test_all_four_categories_have_a_vocabulary(self):
        self.assertEqual(set(m.TAGS), {"video", "image", "audio", "llm"})
        doc = self.run_once({"items": [{"id": "gpt", "tags": ["编程", "智能体"], "bestFor": "适合写代码和做多步骤的智能体任务"}]},
                            page="Introducing GPT-6.3 Astra, our best model for coding and agentic tool use.",
                            rows=[release(id="gpt", modelName="GPT-6.3 Astra", category="llm", summary="")])
        self.assertEqual(doc["items"]["gpt"]["tags"], ["编程", "智能体"])

    def test_provider_outage_keeps_old_readings_and_marks_the_day(self):
        doc = {"items": {"other": {"source": "https://a", "tags": ["动漫"], "bestFor": "x。"}}}

        def boom(prompt):
            raise TimeoutError()
        m.enrich(doc, [release(), release(id="other", url="https://a")], [], TODAY, boom, fetch=lambda url: PAGE)
        self.assertEqual(doc["items"]["other"]["tags"], ["动漫"])
        self.assertEqual(doc["status"]["error"], "TimeoutError")


if __name__ == "__main__":
    unittest.main()
