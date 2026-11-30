"""Reviewed summaries share one evidence source across Python and browser."""
import json
import tempfile
import unittest
from pathlib import Path

from scripts.build_reviewed_product_summaries import SOURCE, OUTPUT, render
from scripts.collect_semantic_summaries import reviewed_descriptions, reviewed_keys, useful_chinese

ROOT = Path(__file__).resolve().parents[1]


class ReviewedProductSummaryTests(unittest.TestCase):
    def test_generated_asset_exactly_matches_canonical_records(self):
        rows = json.loads(SOURCE.read_text(encoding="utf-8"))
        self.assertTrue(rows)
        self.assertEqual(OUTPUT.read_text(encoding="utf-8"), render(rows))
        expected = {(r[0], r[1], r[2], r[4]): r[3] for r in rows if useful_chinese(r[3])}
        self.assertEqual(reviewed_descriptions(), expected)
        self.assertEqual(reviewed_keys(), set(expected))
        html = (ROOT / "site/index.html").read_text(encoding="utf-8")
        self.assertLess(html.index('src="reviewed-product-summaries.js"'), html.index('src="creator-intel.js"'))

    def test_backend_needs_only_json_and_exact_key(self):
        row = ["fixture", "2026-11-27", "Fixture editor", "支持在画布上编辑参考图像并复用布局。", "https://example.org/proof"]
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "only.json"
            source.write_text(json.dumps([row]), encoding="utf-8")
            key = (row[0], row[1], row[2], row[4])
            self.assertEqual(reviewed_descriptions(source), {key: row[3]})
            self.assertNotIn((*key[:3], "https://example.org/wrong"), reviewed_keys(source))
            source.unlink()
            self.assertEqual(reviewed_keys(source), set())

    def test_duplicate_or_invalid_evidence_cannot_generate_asset(self):
        row = ["fixture", "2026-11-27", "Feature", "中文概述", "https://example.org/proof"]
        for rows in ([row, row], [row[:4]], {}):
            with self.assertRaises(ValueError):
                render(rows)
