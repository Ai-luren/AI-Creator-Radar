"""Regression guards for the pure model fact boundaries."""
import ast
from pathlib import Path
import subprocess
import tempfile
import sys
import unittest

from scripts import collect_models, collect_verify_model_releases
from scripts import model_observation_normalization as normalization
from scripts import model_release_evidence as evidence
from scripts import model_source_parsers as parsers
from scripts import model_source_policy as policy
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
        for module in (normalization, evidence, parsers, policy):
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
        for name in ("model_observation_normalization", "model_release_evidence", "model_source_parsers", "model_source_policy"):
            path = "scripts/" + name + ".py"
            self.assertTrue(scopes([path])["models"])
            self.assertIn(path, workflow)


    def test_parser_and_policy_keep_legacy_exports(self):
        for module, names in (
            (parsers, ["MAX_ITEMS_PER_SOURCE","RELEASE_TERMS","VERSION_RE","local_name","child_text","entry_link","BlockParser","walk_jsonld","jsonld_items","non_release_title","title_identity","compact_heading","exact_article_heading","ArticleMetaParser","article_publication_date","is_release_candidate","find_date_near_title","valid_article_url","find_related_url","dedupe_candidates","model_card_items","dated_heading_items","markdown_dated_model_items","version_document_items","markdown_dated_release_headings","version_document_json_items","html_page_items","zhipu_research_items","niji_release_items","precise_feed_timestamp","rss_items","markdown_news_items"]),
            (policy, ["FEED_CACHE_MAX_AGE","feed_cache_key","valid_feed_validator","feed_items_hash","reusable_feed_cache","access_fault_domain","access_fault_code","access_retry_at","retryable_source_error"]),
        ):
            for name in names:
                self.assertIs(getattr(collect_models, name), getattr(module, name), name)

    def test_cache_revision_covers_every_parser_dependency(self):
        names = ("collect_models.py", "model_source_parsers.py",
                 "model_observation_normalization.py", "model_source_policy.py")
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in names:
                (root / name).write_text(name, encoding="utf-8")
            original = collect_models.parser_cache_revision(root)
            self.assertEqual(original, collect_models.parser_cache_revision(root))
            for name in names:
                path = root / name
                path.write_text(name + " changed", encoding="utf-8")
                self.assertNotEqual(original, collect_models.parser_cache_revision(root), name)
                path.write_text(name, encoding="utf-8")
                self.assertEqual(original, collect_models.parser_cache_revision(root), name)
