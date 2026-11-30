"""Classify changed paths without fragile shell regular expressions."""
import os
from pathlib import PurePosixPath
import subprocess

MODEL_FILES = {'model-sources', 'cross-platform-sources', 'release-recall-benchmark', 'chronicle-release-links', 'product-state-sources', 'independent-audit-sources', 'app-update-sources', 'publisher-statement-benchmark', 'same-stage-event-benchmark', 'independent-fact-reviews'}
MODEL_SCRIPTS = {'collect_models', 'collect_cross_platform', 'collect_resolve_model_leads', 'collect_release_recall', 'collect_verify_model_releases', 'collect_model_intake', 'collect_chronicle_updates', 'build_model_release_digest', 'collect_event_reconciliation', 'event_identity', 'collect_product_state', 'collect_source_search', 'collect_event_claims', 'collect_independent_audit', 'collect_historical_evidence', 'collect_app_updates', 'product_update_parsers', 'product_model_watch', 'product_source_coverage', 'product_observation_state', 'model_observation_normalization', 'model_release_evidence', 'model_source_parsers', 'model_source_policy', 'model_release_ledger', 'snapshot_io', 'event_reconciliation_evidence', 'publisher_statement_recovery', 'audit_publisher_statements', 'audit_radar_system', 'audit_p1_readiness', 'audit_same_stage_recall', 'report_acceptance'}


def scopes(paths):
    paths = set(map(PurePosixPath, paths))
    return {
        'models': any(p.parent == PurePosixPath('config') and p.suffix == '.json' and p.stem in MODEL_FILES or p.parent == PurePosixPath('scripts') and p.suffix == '.py' and p.stem in MODEL_SCRIPTS for p in paths),
        'opportunities': bool(paths & {PurePosixPath('config/creator-opportunity-sources.json'), PurePosixPath('scripts/collect_creator_opportunities.py')}),
    }


def main():
    changed = subprocess.check_output(['git', 'diff', '--name-only', '-z', 'HEAD^1', 'HEAD']).decode('utf-8', errors='surrogateescape').split('\0')
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
        for key, value in scopes(changed).items():
            print(f'{key}={str(value).lower()}', file=out)


if __name__ == '__main__':
    main()
