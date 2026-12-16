import json
from datetime import date
from pathlib import Path
import unittest

from scripts.build_model_release_digest import build
from scripts.collect_models import html_page_items

ROOT = Path(__file__).resolve().parents[1]


class HappyOysterReleaseTests(unittest.TestCase):
    def test_official_social_release_is_a_distinct_world_model(self):
        digest = build(date(2026, 12, 16))
        rows = [r for r in digest['items'] if r['modelFamilyId'] == 'happyoyster']
        self.assertEqual([(r['modelVersionId'], r['publishedAt']) for r in rows],
                         [('happyoyster-1-5', '2026-12-15')])

    def test_bailian_world_model_identifiers_do_not_match_other_alibaba_families(self):
        sources = json.loads((ROOT / 'config/model-sources.json').read_text())
        source = next(s for s in sources if s['id'] == 'alibaba-model-studio')
        page = ('<h3>2026-12-15</h3><h4>happyoyster-1.0-adventure</h4>'
                '<h4>happywan</h4><h4>happyhorse-1.0</h4>'
                '<h4>happyoyster-fan-remix</h4>')
        found = [(x['title'], x['modelId']) for x in html_page_items(page, source)]
        self.assertEqual(found, [('happyoyster-1.0-adventure', 'happyoyster'),
                                 ('happywan', 'happywan'), ('happyhorse-1.0', 'happyhorse')])
