"""Regression guards for the pure model fact boundaries."""
import ast
from pathlib import Path
import subprocess
import sys
import unittest

from scripts import collect_models, collect_verify_model_releases
from scripts import model_observation_normalization as normalization
from scripts import model_release_evidence as evidence
from scripts.ci_changed_scopes import scopes

ROOT = Path(__file__).resolve().parents[1]


class ModelFactBoundaryTests(unittest.TestCase):
    def test_existing_imports_reexport_the_same_functions(self):
        for legacy, module, names in (
            (collect_models, normalization, ["PRE_RELEASE_TERMS","clean_text","normalize_url","parse_date","find_date","match_model","make_item","update_identity","merge_item"]),
            (collect_verify_model_releases, evidence, ["METHOD","DATE_KINDS","NEW_NAMES","STAGE_WARNING","TITLE_FORMS","release_name","key","host_for","independent_article_pair","evidence_item","fingerprint","proof_key","ledger_record","prior_eligible","automatic_evidence_valid"]),
        ):
            for name in names:
                self.assertIs(getattr(legacy, name), getattr(module, name), name)
        self.assertIs(evidence.normalize_url, normalization.normalize_url)

    def test_no_collector_or_direct_io_dependencies(self):
        for module in (normalization, evidence):
            tree = ast.parse(Path(module.__file__).read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    names = [a.name for a in node.names]
                elif isinstance(node, ast.ImportFrom):
                    names = [node.module or ""]
                else:
                    continue
                for name in names:
                    self.assertFalse(name.startswith(("urllib.request", "subprocess", "pathlib", "scripts.collect_", "collect_")), name)

    def test_direct_cli_still_imports(self):
        for name in ("collect_models.py", "collect_verify_model_releases.py"):
            result = subprocess.run([sys.executable, str(ROOT / "scripts" / name), "--help"],
                                    cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("--dry-run", result.stdout)

    def test_new_modules_trigger_existing_model_gate(self):
        workflow = (ROOT / ".github/workflows/update-site.yml").read_text()
        for name in ("model_observation_normalization", "model_release_evidence"):
            path = "scripts/" + name + ".py"
            self.assertTrue(scopes([path])["models"])
            self.assertIn(path, workflow)
