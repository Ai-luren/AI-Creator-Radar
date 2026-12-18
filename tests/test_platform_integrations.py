from datetime import date
import unittest

from scripts.build_model_release_digest import verified_platform_integrations


class PlatformIntegrationProjectionTests(unittest.TestCase):
    def test_platform_events_have_their_own_date_and_require_first_party_evidence(self):
        event = {"kind": "platform", "surface": "Higgsfield", "date": "2026-12-16",
                 "sourceUrl": "https://higgsfield.ai/blog/muse-2-0-on-higgsfield"}
        family = {"id": "muse-video", "versions": [
            {"id": "muse-video-2", "name": "Muse Video 2",
             "releaseEvidence": {"publishedAt": "2026-12-14", "verifiedAt": "2026-12-15"},
             "accessTimeline": [event, dict(event), dict(event, kind="observed"), dict(event, kind="api"),
                 dict(event, date="2026-12-17", sourceUrl="https://higgsfield.ai.example.org/blog/fake"),
                 dict(event, date="2026-12-17", sourceUrl="https://user@higgsfield.ai/blog/fake"),
                 dict(event, date="2026-12-29"), dict(event, date="2026-12-11")]},
            {"id": "uncorroborated", "name": "Uncorroborated model", "accessTimeline": [event]},
        ]}
        rows = verified_platform_integrations([family], date(2026, 12, 12), date(2026, 12, 18))
        self.assertEqual([(r["brand"], r["date"], r["modelName"]) for r in rows],
                         [("Higgsfield", "2026-12-16", "Muse Video 2")])
