"""Keep the product parser boundary and both legacy entry paths stable."""
import ast
import subprocess
import sys
import unittest
from pathlib import Path

from scripts import collect_app_updates as collector
from scripts import product_update_parsers as parsers
from scripts.ci_changed_scopes import scopes

ROOT = Path(__file__).resolve().parents[1]


class ProductUpdateParserBoundaryTests(unittest.TestCase):
    def test_legacy_parser_exports_are_same_objects(self):
        for name in (
            "parse_surface", "parse_product_surface", "parse_higgs_changelog",
            "parse_month_changelog", "parse_dated_changelog", "parse_store",
            "approved_store_url", "parse_libtv_plugin_releases",
            "parse_renoise_plugin_releases", "parse_shotlab_cli_releases",
            "parse_higgs_skills_features", "summary_body_fields",
            "changelog_body_summary", "flova_platform_specs",
        ):
            with self.subTest(name=name):
                self.assertIs(getattr(collector, name), getattr(parsers, name))

    def test_parsers_have_no_direct_io_dependencies(self):
        tree = ast.parse(Path(parsers.__file__).read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    self.assertNotIn(alias.name, ("urllib.request", "os", "pathlib", "subprocess"))
            if isinstance(node, ast.ImportFrom):
                self.assertNotIn(node.module, ("urllib.request", "os", "pathlib", "subprocess"))
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                self.assertNotEqual(node.func.id, "open")

    def test_cli_imports_from_script_path(self):
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts/collect_app_updates.py"), "--help"],
            cwd=ROOT, capture_output=True, text=True, timeout=10,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--dry-run", result.stdout)

    def test_parser_changes_trigger_existing_validation_scope(self):
        self.assertTrue(scopes(["scripts/product_update_parsers.py"])["models"])
        workflow = (ROOT / ".github/workflows/update-site.yml").read_text(encoding="utf-8")
        self.assertIn("scripts/product_update_parsers.py", workflow)
