import json
from datetime import datetime, timezone
from pathlib import Path
import unittest

from scripts.collect_model_intake import stage
from scripts.collect_models import rss_items

ROOT = Path(__file__).resolve().parents[1]


class NewLabelIntakeTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 16, tzinfo=timezone.utc)

    def test_new_vendor_model_goes_to_source_review_without_existing_registry(self):
        names = [
            ('阿里发布 HappyWan：单次45秒', 'HappyWan'),
            ('Sand.ai 发布 MAGI-2', 'MAGI-2'),
            ('Introducing NorthArc 2.1 Video', 'NorthArc 2.1 Video'),
        ]
        rows = [
            {'id': str(i), 'sourceId': 'local-aihot-daily', 'title': title,
             'reportedAt': '2026-12-15', 'firstSeenAt': '2026-12-16', 'url': 'https://example.com/news/' + str(i)}
            for i, (title, _) in enumerate(names)
        ]
        rows.extend([
            dict(rows[0], id='bare-version', title='正式发布 V9'),
            dict(rows[0], id='tutorial', title='HappyWan 正式发布教程'),
            dict(rows[0], id='coming', title='HappyWan 即将正式发布'),
            dict(rows[0], id='old', title='发布 OldExample 2', reportedAt='2026-12-07'),
        ])
        found = stage([], {}, {'items': rows}, self.now)['items']
        self.assertEqual({r['modelName'] for r in found}, {name for _, name in names})
        self.assertEqual({r['status'] for r in found}, {'needs-official-source'})
        self.assertTrue(all(not r['officialArticleUrls'] and not r['articleDates'] for r in found))

    def test_confirmed_replay_upgrades_one_candidate_without_using_digest_dates(self):
        p = 'https://publisher.example/blog/happywan'
        item = {'id': 'recent', 'sourceId': 'local-juya-daily', 'title': '阿里发布 HappyWan',
                'reportedAt': '2026-12-16', 'url': p}
        proof = {'id': 'proof', 'title': 'Introducing HappyWan', 'url': p, 'status': 'family-unresolved',
                 'articlePublishedAt': '2026-12-15'}
        found = stage([], {'items': [proof]}, {'items': [item]}, self.now)['items']
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]['status'], 'needs-family-classification')
        self.assertEqual(found[0]['articleDates'], ['2026-12-15'])
        self.assertEqual(found[0]['reportedDates'], ['2026-12-16'])

    def test_google_source_uses_models_feed_not_general_ai_updates(self):
        sources = json.loads((ROOT / 'config/model-sources.json').read_text())
        source = next(s for s in sources if s['id'] == 'google-official-feed')
        self.assertEqual(source['url'], 'https://blog.google/innovation-and-ai/models-and-research/rss/')
        feed = b"""<rss><channel>
        <item><title>Introducing Lyria 4 in Google Flow Music</title><link>https://blog.google/innovation-and-ai/models-and-research/google-labs/introducing-lyria-4/</link><pubDate>Tue, 15 Dec 2026 16:00:00 GMT</pubDate></item>
        <item><title>Introducing Nano Banana 3 and a fresh new image experience in Gemini</title><link>https://blog.google/innovation-and-ai/products/gemini-app/nano-banana-3-gemini-app/</link><pubDate>Tue, 08 Dec 2026 16:00:00 GMT</pubDate></item>
        </channel></rss>"""
        self.assertEqual({x['modelId'] for x in rss_items(feed, source)}, {'lyria', 'nano-banana'})

    def test_confirmed_google_announcements_are_in_release_digest_not_pending(self):
        from datetime import date
        from scripts.build_model_release_digest import build
        data = build(date(2026, 12, 16))
        days = {x['modelName']: x['publishedAt'] for x in data['items']}
        self.assertEqual(days.get('Lyria 4'), '2026-12-15')
        self.assertEqual(days.get('Nano Banana 3'), '2026-12-08')
        self.assertFalse({'40c7939a1c11cf6ef8', '9fccf412d3d725eece'} &
                         {x['id'] for x in data['pending']})
