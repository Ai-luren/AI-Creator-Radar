from datetime import datetime, timezone
import json
from pathlib import Path
import unittest

from scripts.collect_cross_platform import article_url
from scripts.collect_source_search import parse_aihot_pointers, search, augment_discovery

ROOT = Path(__file__).resolve().parents[1]


class EarlySourceHandoffTests(unittest.TestCase):
    def test_unknown_named_lead_enters_bounded_search_without_becoming_a_release(self):
        url = 'https://official.example/blog/happywan'
        lead = {'id': 'today', 'sourceId': 'local-aipick-selected', 'title': '阿里发布 HappyWan：单次45秒',
                'reportedAt': '2026-12-15', 'firstSeenAt': '2026-12-16T02:00:00Z',
                'url': 'https://aipick.news/items/lead', 'officialArticleUrls': []}
        discovery = {'items': [lead,
                     dict(lead, id='guide', title='HappyWan 正式发布教程'),
                     dict(lead, id='stale', title='发布 OldExample 2', reportedAt='2026-12-01')]}
        calls = []
        def primary(target, allowed, families, etag):
            calls.append(target['query'])
            payload = {'items': [{'category': 'ai-models', 'title': 'Introducing HappyWan',
                        'links': {'original': url, 'aihot': 'https://aihot.news/items/happywan'}},
                        {'category': 'ai-models', 'title': 'Introducing HappyWan-Prime',
                        'links': {'original': 'https://official.example/blog/prime', 'aihot': 'https://aihot.news/items/prime'}}]}
            return parse_aihot_pointers(payload, target, allowed, families), '"new"'
        p = search([], discovery, {}, {}, {}, {'official.example': ['/blog/']},
                   datetime(2026, 12, 16, 4, tzinfo=timezone.utc),
                   lambda *a: self.fail('must try the primary aggregate first'), aihot_fetcher=primary)
        self.assertEqual(calls, ['HappyWan'])
        t = next(x for x in p['targets'] if x['query'] == 'HappyWan')
        self.assertIsNone(t['identity'])
        claim = [x for x in augment_discovery(discovery, p)['items'] if x.get('searchTargetId')][0]
        self.assertEqual(claim['officialArticleUrls'], [url])
        self.assertEqual(claim['verificationStatus'], 'unverified-lead')
        self.assertIsNone(claim['reportedAt'])
        self.assertNotIn('publishedAt', claim)

    def test_original_publishers_reachable_without_admitting_lookalikes(self):
        hosts = json.loads((ROOT / 'config/cross-platform-sources.json').read_text())['officialArticleHosts']
        positives = (
            'https://suno.com/blog/v6-1-and-v6-1-wild-crisper-vocals-more-control-and-bigger-exploration',
            'https://developer.nvidia.com/blog/nvidia-nemotron-3-5-decision-brings-fast-accurate-decisions-to-ai-agents/',
            'https://fish.audio/blog/fish-audio-realtime1-mini/',
            'https://ideogram.ai/models/4.6-dev',
        )
        for url in positives:
            self.assertTrue(article_url(url, hosts))
        for url in ('https://suno.com.evil.test/blog/v6-1',
                    'https://developer.nvidia.com/blog/nvidia-nemotron-../foo/../other/',
                    'https://ideogram.ai/app/generate',
                    'https://fish.audio/blog/'):
            self.assertFalse(article_url(url, hosts))
