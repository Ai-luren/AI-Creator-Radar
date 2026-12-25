"""Is there anything new for a reader since the last publication?

Every collection round saves when it read what. A round that brought nothing else is saved but
not published. Whatever is not listed here counts as new, and the site is published at least
about once an hour, so a wrong guess shows up at most that much later.
"""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import subprocess

try:
    from scripts.publication_guard import lookup, revision
except ModuleNotFoundError:
    from publication_guard import lookup, revision

ROOT = Path(__file__).resolve().parents[1]
# The pages call their data late after two hours, so the times they show must not get near that.
LONGEST = timedelta(minutes=55)
# How a reading went, not what it found.
NOTES = re.compile(r"-(?:status|state|health)\.json$")
READING = frozenset("""checkedAt fetchedAt generatedAt updatedAt calculatedAt queuedAt lastSuccessAt lastAttemptAt nextAttemptAt
    lastObservedAt lastSeenAt itemsValidatedAt hotTopicsValidatedAt catalogCheckedAt countsObservedAt publicationObservedAt
    visibleInLatestRead deferred skipReason status error errors failed consecutiveFailures etag""".split())
# Parts of a page's file that no reader sees.
UNSEEN = {"app-updates.json": frozenset(("targetedDiscovery", "runDiagnostics", "competitorGapDiagnostics", "platformCoverage",
                                         "propagationSources", "semanticPendingEvidence", "summary"))}
# Scores and places in these lists move at every reading; a story is new when its words or its address are.
STORIES = frozenset(("aihot-items.json", "aipick-data.json"))


def git(*args, root=ROOT):
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=True).stdout


def visible(name, value):
    """What a reader would notice in one data file."""
    if name in STORIES:
        return sorted({(str(row.get("title")), str(row.get("summary"))) for key in ("items", "hotTopics")
                       for row in value.get(key) or [] if isinstance(row, dict)})
    if name in UNSEEN:
        value = {key: part for key, part in value.items() if key not in UNSEEN[name]}
    return strip(value)


def strip(value):
    if isinstance(value, dict):
        return {key: strip(part) for key, part in value.items() if key not in READING}
    return [strip(part) for part in value] if isinstance(value, list) else value


def changed(base, root=ROOT):
    """Files under site/ with something new for a reader, compared with the commit `base`."""
    names = git("diff", "--name-only", base, "--", "site", root=root).split("\n")
    names += git("ls-files", "--others", "--exclude-standard", "--", "site", root=root).split("\n")
    pages = "".join(path.read_text(encoding="utf-8") for pattern in ("*.js", "*.html") for path in (root / "site").rglob(pattern))
    found = []
    for path in sorted(filter(None, names)):
        name = path.removeprefix("site/data/")
        if name != path and name.endswith(".json"):
            if NOTES.search(name) or name not in pages:
                continue
            try:
                before = json.loads(git("show", f"{base}:{path}", root=root))
                if visible(name, before) == visible(name, json.loads((root / path).read_text(encoding="utf-8"))):
                    continue
            except (subprocess.CalledProcessError, OSError, ValueError, AttributeError):
                pass  # added, removed or unreadable
        found.append(path)
    return found


def decide(base, now, root=ROOT):
    """("true" | "false" | "unknown", reason); unknown when the published site cannot be compared."""
    try:
        try:
            git("cat-file", "-e", f"{base}^{{commit}}", root=root)
        except subprocess.CalledProcessError:
            git("fetch", "--no-tags", "--depth=1", "origin", str(base), root=root)
        age = now - datetime.fromtimestamp(int(git("show", "-s", "--format=%ct", base, root=root)), timezone.utc)
        found = changed(base, root)
    except (subprocess.CalledProcessError, OSError, ValueError):
        return "unknown", "the published revision could not be compared"
    if found:
        return "true", ", ".join(found)
    if age >= LONGEST:
        return "true", f"nothing new, but what is online is {int(age.total_seconds() // 60)} minutes old"
    return "false", "only check times differ from what is online"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    base = lookup(revision()["siteTree"])[1]
    news, reason = decide(base, datetime.now(timezone.utc)) if base else ("unknown", "the published revision could not be read")
    print("Something new to publish:", news, "-", reason)
    with args.output.open("a", encoding="utf-8") as stream:
        stream.write(f"news={news}\n")


if __name__ == "__main__":
    main()
