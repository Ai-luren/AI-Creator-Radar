"""Add a content version to the page's scripts and styles in the copy being published.

GitHub Pages lets browsers keep files for ten minutes, so a page could run old scripts after an
update. With ?v=<content hash> a changed file has a new address and an unchanged one stays cached.
Runs on the publish checkout only; the committed files keep plain names.
"""
import hashlib
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
HTML_REF = re.compile(r'(<(?:script|link)\b[^>]*?\b(?:src|href)=")((?:\./)?[\w-]+\.(?:js|css))(")')
JS_REF = re.compile(r"""(\.src\s*=\s*(['"]))((?:\./)?[\w-]+\.js)(\2)""")


def stamp(site):
    """Return {path: new text} for every file whose references change."""
    texts, versions = {}, {}

    def script_text(path):
        text = path.read_bytes().decode('utf-8')
        return JS_REF.sub(lambda m: m[1] + versioned(m[3]) + m[4], text) if path.suffix == '.js' else text

    def versioned(name):
        path = site / name
        if path not in versions:
            versions[path] = None  # a loop between scripts has no stable version
            texts[path] = script_text(path)
            versions[path] = hashlib.sha256(texts[path].encode('utf-8')).hexdigest()[:12]
        if versions[path] is None:
            raise ValueError('Scripts load each other in a loop: ' + name)
        return name + '?v=' + versions[path]

    for page in sorted(site.glob('*.html')):
        texts[page] = HTML_REF.sub(lambda m: m[1] + versioned(m[2]) + m[3], page.read_bytes().decode('utf-8'))
    return {path: text for path, text in texts.items() if text.encode('utf-8') != path.read_bytes()}


def main():
    site = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'site'
    changed = stamp(site)  # everything is computed before anything is written
    for path, text in changed.items():
        path.write_bytes(text.encode('utf-8'))
    print('Versioned references in:', ', '.join(sorted(p.name for p in changed)) or 'nothing')


if __name__ == '__main__':
    main()
