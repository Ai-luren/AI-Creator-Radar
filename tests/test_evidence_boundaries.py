"""Regression gates for separate proof and shadow-evidence projections."""
import unittest
from pathlib import Path
from scripts.ci_changed_scopes import scopes


class EvidenceBoundaryTests(unittest.TestCase):
    def test_new_modules_trigger_model_gate(self):
        workflow = (Path(__file__).resolve().parents[1] / ".github/workflows/update-site.yml").read_text()
        for name in ("model_release_ledger", "event_reconciliation_evidence"):
            path = "scripts/" + name + ".py"
            self.assertTrue(scopes([path])["models"])
            self.assertIn(path, workflow)
