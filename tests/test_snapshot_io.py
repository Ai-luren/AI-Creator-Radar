"""Snapshot IO compatibility and rollback safety."""
import json
import tempfile
import unittest
from pathlib import Path

from scripts import snapshot_io, collect_models
from scripts.ci_changed_scopes import scopes


class SnapshotIOTests(unittest.TestCase):
    def test_legacy_exports_preserve_identity(self):
        self.assertIs(collect_models.load_json, snapshot_io.load_json)
        self.assertIs(collect_models.write_json, snapshot_io.write_json)

    def test_unicode_roundtrip_and_invalid_json_fallback(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "nested" / "data.json"
            self.assertEqual(snapshot_io.load_json(path, []), [])
            payload = {"items": [{"title": "模型发布"}]}
            snapshot_io.write_json(path, payload)
            self.assertEqual(snapshot_io.load_json(path, None), payload)
            self.assertEqual(path.read_text(encoding="utf-8"), json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
            path.write_text("{", encoding="utf-8")
            self.assertEqual(snapshot_io.load_json(path, {"fallback": True}), {"fallback": True})

    def test_failed_serialization_preserves_existing_snapshot(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "data.json"
            snapshot_io.write_json(path, {"items": []})
            before = path.read_bytes()
            with self.assertRaises(TypeError):
                snapshot_io.write_json(path, {"bad": object()})
            self.assertEqual(path.read_bytes(), before)

    def test_new_io_module_triggers_model_validation(self):
        self.assertTrue(scopes(["scripts/snapshot_io.py"])["models"])
        workflow = (Path(__file__).resolve().parents[1] / ".github/workflows/update-site.yml").read_text()
        self.assertIn("scripts/snapshot_io.py", workflow)
