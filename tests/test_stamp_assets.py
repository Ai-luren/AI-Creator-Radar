from pathlib import Path
import re
import tempfile
import unittest

from scripts.stamp_assets import stamp

ROOT = Path(__file__).resolve().parents[1]


class StampAssetsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.site = Path(tmp.name)
        self.write('index.html', '<link rel="stylesheet" href="./a.css"><script src="shell.js"></script>'
                                 '<script src="other.js"></script><script src="https://x.example/z.js"></script>')
        self.write('a.css', 'a{}')
        self.write('shell.js', "script.src='late.js';")
        self.write('late.js', 'one')
        self.write('other.js', 'same')

    def write(self, name, text):
        (self.site / name).write_text(text, encoding='utf-8')

    def versions(self):
        out = stamp(self.site)
        text = ''.join(out[p] for p in sorted(out))
        return dict(re.findall(r'([\w-]+\.(?:js|css))\?v=([0-9a-f]{12})', text)), text

    def test_a_late_script_changes_itself_and_its_loader_only(self):
        before, text = self.versions()
        self.assertEqual(set(before), {'a.css', 'shell.js', 'late.js', 'other.js'})
        self.assertIn('"https://x.example/z.js"', text)
        self.write('late.js', 'two')
        after, _ = self.versions()
        self.assertEqual({n for n in before if before[n] != after[n]}, {'late.js', 'shell.js'})

    def test_missing_file_stops_before_writing(self):
        (self.site / 'late.js').unlink()
        with self.assertRaises(FileNotFoundError):
            stamp(self.site)

    def test_every_script_and_style_of_the_real_page_gets_a_version(self):
        out = stamp(ROOT / 'site')
        plain = re.compile(r"""(?:src|href)\s*=\s*['"](?:\./)?[\w-]+\.(?:js|css)['"]""")
        for path in [*(ROOT / 'site').glob('*.html'), *(ROOT / 'site').glob('*.js')]:
            self.assertEqual(plain.findall(out.get(path, path.read_text(encoding='utf-8'))), [], path.name)

    def test_publish_versions_assets_after_the_checks_and_before_the_upload(self):
        text = (ROOT / '.github/workflows/deploy-pages.yml').read_text(encoding='utf-8')
        step = text.index('python scripts/stamp_assets.py')
        self.assertLess(text.index('publication_guard.py --write-marker'), step)
        self.assertLess(step, text.index('upload-pages-artifact'))


if __name__ == '__main__':
    unittest.main()
