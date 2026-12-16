import json
from datetime import date
from pathlib import Path
import unittest

from scripts.build_model_release_digest import build
from scripts.collect_models import html_page_items

ROOT = Path(__file__).resolve().parents[1]


class HappyWanReleaseTests(unittest.TestCase):
    def test_bailian_catalog_reads_exact_happywan_model_names_and_dates(self):
        sources = json.loads((ROOT / 'config/model-sources.json').read_text())
        source = next(x for x in sources if x['id'] == 'alibaba-model-studio')
        page = """
            <h3>2026-12-08</h3><h4>happywan-prime-us</h4>
            <h3>2026-12-07</h3><h4>happywan</h4><h4>happywan-prime</h4>
            <h3>2026-12-01</h3><h4>happyhorse-1.0</h4>
        """
        items = [(x['title'], x['publishedAt'][:10]) for x in html_page_items(page, source)
                 if x['modelId'] == 'happywan']
        self.assertEqual(items, [('happywan', '2026-12-07'), ('happywan-prime', '2026-12-07')])

    def test_happywan_is_verified_with_original_day_and_separate_versions(self):
        digest = build(date(2026, 12, 16))
        records = [x for x in digest['items'] if x['modelFamilyId'] == 'happywan']
        self.assertEqual({x['modelVersionId'] for x in records}, {'happywan', 'happywan-prime'})
        self.assertEqual({x['publishedAt'] for x in records}, {'2026-12-07'})
