import json
from pathlib import Path
import tempfile
import unittest
from datetime import date
from unittest.mock import patch

from scripts.preflight import sync_digest
from scripts.ci_changed_scopes import scopes


class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'digest.json'
        self.old = {'windowEnd': '2026-11-26', 'updatedAt': 'old', 'items': [1]}
        self.path.write_text(json.dumps(self.old))

    def test_equal_snapshot_preserves_bytes_and_window(self):
        raw = self.path.read_bytes()
        def build(day):
            self.assertEqual(day, date(2026, 11, 26))
            return {**self.old, 'updatedAt': 'new'}
        self.assertFalse(sync_digest(self.path, build, True))
        self.assertEqual(raw, self.path.read_bytes())

    def test_stale_snapshot_check_then_repair(self):
        def build(day):
            return {**self.old, 'items': [2]}
        with self.assertRaisesRegex(ValueError, 'stale'):
            sync_digest(self.path, build)
        self.assertEqual(json.loads(self.path.read_text()), self.old)
        self.assertTrue(sync_digest(self.path, build, True))
        self.assertEqual(json.loads(self.path.read_text())['items'], [2])
        self.assertFalse(sync_digest(self.path, build, True))

    def test_failed_build_or_replace_never_destroys_snapshot(self):
        raw = self.path.read_bytes()
        def broken(day):
            raise RuntimeError('bad canonical input')
        with self.assertRaises(RuntimeError):
            sync_digest(self.path, broken, True)
        with patch('scripts.preflight.os.replace', side_effect=OSError('disk error')):
            with self.assertRaises(OSError):
                sync_digest(self.path, lambda day: {**self.old, 'items': [2]}, True)
        self.assertEqual(raw, self.path.read_bytes())
        self.assertEqual(list(self.path.parent.iterdir()), [self.path])

    def test_probe_scope_does_not_depend_on_regex_or_shell(self):
        self.assertEqual(scopes(['README.md', 'archive/scripts/collect_models.py']), {'models': False, 'opportunities': False})
        self.assertEqual(scopes(['scripts/collect_model_intake.py', 'config/creator-opportunity-sources.json']), {'models': True, 'opportunities': True})
        self.assertEqual(scopes(['scripts/build_model_release_digest.py']), {'models': True, 'opportunities': False})

    def test_payload_budget_counts_utf8_bytes_and_rejects_both_overruns(self):
        import subprocess
        from scripts.preflight import ROOT
        fixture = Path(self.temp.name)
        site = fixture / 'site'
        data = site / 'data'
        data.mkdir(parents=True)
        files = ['model-releases-30d.json','model-monitor-status.json','aihot-items.json','aihot-daily.json','juya-daily.json']
        for name in files:
            (data / name).write_bytes(b'{}')
        page = site / 'index.html'
        links = b'<link rel="stylesheet" href="./radar.css"><script src="radar-core.js"></script><script src="radar-ui.js"></script>'
        css = site / 'radar.css'
        core = site / 'radar-core.js'
        ui = site / 'radar-ui.js'
        css.write_bytes(b'body{}')
        core.write_bytes(b'var x=1;')
        ui.write_bytes(b'var y=2;')
        page.write_bytes(links + b'x' * (320 * 1024 - 3 - len(links) - css.stat().st_size - core.stat().st_size - ui.stat().st_size) + '中'.encode('utf-8'))
        def check():
            return subprocess.run(['node', '--input-type=module', '-e',
                "import {checkPayloadBudget} from './tests/check_payload_budget.mjs'; checkPayloadBudget(process.argv[1]);",
                str(fixture)], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(check().returncode, 0)
        page.write_bytes(page.read_bytes() + b'x')
        result = check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('HTML + CSS + JS exceeds 320 KiB', result.stderr)
        page.write_bytes(page.read_bytes()[:-1])
        for asset in (css, core, ui):
            original = asset.read_bytes()
            asset.write_bytes(original + b'x')
            result = check()
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('HTML + CSS + JS exceeds 320 KiB', result.stderr)
            asset.write_bytes(original)
        page.write_bytes(links)
        creator = site / 'creator-intel.js'
        page.write_bytes(links + b'<script src="creator-intel.js"></script>')
        creator.write_bytes(b'x' * (260 * 1024))
        self.assertEqual(check().returncode, 0)
        creator.write_bytes(creator.read_bytes() + b'x')
        result = check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('creator scripts exceed 260 KiB', result.stderr)
        creator.write_bytes(b'x' * (260 * 1024))
        summaries = site / 'reviewed-product-summaries.js'
        summaries.write_bytes(b'x' * (64 * 1024))
        page.write_bytes(links + b'<script src="reviewed-product-summaries.js"></script><script src="creator-intel.js"></script>')
        self.assertEqual(check().returncode, 0, 'generated summaries never count toward the creator code budget')
        page.write_bytes(links)
        (data / files[0]).write_bytes(b'x' * (512 * 1024 - 8))
        self.assertEqual(check().returncode, 0)
        (data / files[0]).write_bytes(b'x' * (512 * 1024 - 7))
        result = check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('overview snapshots exceed 512 KiB', result.stderr)
