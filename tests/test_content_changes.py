"""A round that only brought new check times is saved, not published."""
import json
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from scripts import content_changes as m


class ContentChangesTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "site/data").mkdir(parents=True)
        (self.root / "site/page.js").write_text("load('app-updates.json','aihot-items.json','essays.json','read-status.json')", encoding="utf-8")
        self.put("app-updates.json", {"checkedAt": "1", "events": [{"id": "a", "lastObservedAt": "1"}], "runDiagnostics": {"new": 1}})
        self.put("aihot-items.json", {"items": [{"title": "甲", "summary": "一", "score": 3}, {"title": "乙", "summary": "二", "score": 2}]})
        self.put("essays.json", {"items": ["一篇"]})
        self.put("read-status.json", {"count": 1})
        self.put("notes.json", {"count": 1})
        self.git("init", "-q")
        self.base = self.commit()
        self.now = datetime.now(timezone.utc)

    def git(self, *args):
        return m.git("-c", "user.name=t", "-c", "user.email=t@example.com", *args, root=self.root).strip()

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "x")
        return self.git("rev-parse", "HEAD")

    def put(self, name, value):
        (self.root / "site/data" / name).write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

    def news(self, after=timedelta()):
        return m.decide(self.base, self.now + after, self.root)[0]

    def test_check_times_places_and_notes_are_not_news(self):
        self.put("app-updates.json", {"checkedAt": "2", "events": [{"id": "a", "lastObservedAt": "2"}], "runDiagnostics": {"new": 0}})
        self.put("aihot-items.json", {"items": [{"title": "乙", "summary": "二", "score": 9}, {"title": "甲", "summary": "一", "score": 1}]})
        self.put("read-status.json", {"count": 2})
        self.put("notes.json", {"count": 2})
        self.assertEqual(self.news(), "false")
        # Saving the round does not make it news either: the comparison is with what is online.
        self.commit()
        self.assertEqual(self.news(), "false")
        self.assertEqual(self.news(timedelta(hours=1)), "true", "the times on the page must not fall behind")

    def test_everything_else_is_news(self):
        changes = {"app-updates.json": {"checkedAt": "1", "events": [{"id": "a"}, {"id": "b"}]},
                   "aihot-items.json": {"items": [{"title": "甲", "summary": "改写"}, {"title": "乙", "summary": "二"}]},
                   "essays.json": {"items": ["一篇"], "a field nobody has listed": 1}}
        for name, value in changes.items():
            with self.subTest(name):
                self.put(name, value)
                self.assertEqual(m.changed(self.base, self.root), ["site/data/" + name])
                self.git("checkout", "-q", "--", "site")
        (self.root / "site/data/essays.json").write_text("{cut", encoding="utf-8")
        (self.root / "site/page.js").write_text("load('app-updates.json','essays.json','fresh.json')", encoding="utf-8")
        self.put("fresh.json", {})
        self.assertEqual(m.changed(self.base, self.root), ["site/data/essays.json", "site/data/fresh.json", "site/page.js"])

    def test_an_unknown_published_revision_is_never_called_quiet(self):
        self.base = "0" * 40
        self.assertEqual(self.news(), "unknown")

    def test_quiet_rounds_skip_the_checks_and_the_publication_but_are_saved(self):
        text = (Path(__file__).resolve().parents[1] / ".github/workflows/update-site.yml").read_text(encoding="utf-8")
        condition = {}
        for step in text.split("      - name: ")[1:]:
            condition[step.split("run: ")[-1].split("\n")[0]] = next((line for line in step.split("\n") if line.strip().startswith("if:")), "")
        self.assertIn("steps.news.outputs.news != 'false'", condition["python scripts/validate_snapshot.py"])
        for saved in ("python scripts/audit_radar_system.py", "python scripts/scheduler_manifest.py", "bash scripts/persist_data.sh"):
            self.assertNotIn("news", condition[saved])
        self.assertIn("needs.collect.outputs.news != 'false'", text.split("\n  publish:")[1].split("uses:")[0])


if __name__ == "__main__":
    unittest.main()
