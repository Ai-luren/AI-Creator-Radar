"""Guard the product discovery/coverage boundary and existing call surface."""
import ast
import unittest
from pathlib import Path

from scripts import collect_app_updates as collector
from scripts import product_model_watch as watch
from scripts import product_source_coverage as coverage
from scripts.ci_changed_scopes import scopes

ROOT = Path(__file__).resolve().parents[1]


class ProductObservationBoundaryTests(unittest.TestCase):
    def test_existing_exports_point_to_domain_rules(self):
        for module, names in (
            (watch, ("china_calendar_day", "release_calendar_age", "valid_watch_term", "model_watch_queries", "model_watch_pattern", "model_watch_counts", "creator_launch_signal", "product_query_lane", "model_watch_official_gap")),
            (coverage, ("readable_competitor_lanes", "aggregate_coverage", "platform_key", "snapshot_platform_coverage", "propagation_feature_name", "propagation_official_gap", "propagation_source_identity", "propagation_source_learning", "official_freshness_fallback", "competitor_gap_diagnostics")),
        ):
            for name in names:
                with self.subTest(name=name):
                    self.assertIs(getattr(collector, name), getattr(module, name))

    def test_domain_rules_have_no_direct_io_or_collector_import(self):
        for module in (watch, coverage):
            tree = ast.parse(Path(module.__file__).read_text(encoding="utf-8"))
            forbidden = {"urllib.request", "os", "pathlib", "subprocess",
                         "scripts.collect_app_updates", "collect_app_updates"}
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        self.assertNotIn(alias.name, forbidden)
                if isinstance(node, ast.ImportFrom):
                    self.assertNotIn(node.module, forbidden)
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                    self.assertNotEqual(node.func.id, "open")

    def test_rule_changes_trigger_existing_validation_scope(self):
        workflow = (ROOT / ".github/workflows/update-site.yml").read_text(encoding="utf-8")
        for path in ("scripts/product_model_watch.py", "scripts/product_source_coverage.py"):
            self.assertTrue(scopes([path])["models"])
            self.assertIn(path, workflow)
