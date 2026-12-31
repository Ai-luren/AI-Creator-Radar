"""Rewrite a COPY of site/data as if every rolling window had moved on.

News, releases of the last 30 days, posts, board leaders and ranks change by themselves. Running the tests
on the result shows which of them expect a particular item to be on the site today; those would
start to fail on some later day without any change to the code.

    python3 tests/age_data.py /tmp/copy/site/data
"""
import json
import sys
from pathlib import Path

ROLLING = {
    "aihot-daily.json": ["items"], "aipick-data.json": ["items", "hotTopics"],
    "juya-daily.json": ["items"], "juya-week.json": ["issues"], "feed-items.json": ["items"],
    "followed-posts.json": ["items"], "essays.json": ["items"], "social-accounts.json": ["posts"],
    "site-entries.json": ["items"], "opportunities.json": ["picks"],
    "model-releases-30d.json": ["items", "verifiedStages", "newsLaunches"],
    "app-updates.json": ["sourceAlerts"],
}


def main(data):
    if data.resolve() == (Path(__file__).resolve().parents[1] / "site/data"):
        sys.exit("refusing to rewrite the repository's own site/data; pass a copy")

    def edit(name, change):
        path = data / name
        value = json.loads(path.read_text(encoding="utf8"))
        change(value)
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf8")

    for name, keys in ROLLING.items():
        edit(name, lambda d: d.update({k: type(d[k])() for k in keys if k in d}))
    edit("aihot-items.json", lambda d: d["page"].update({k: [] for k, v in d["page"].items() if isinstance(v, list)}))

    def boards(d):
        for board in (b for group in d.values() for b in group):
            column = next((i for i, c in enumerate(board["cols"]) if "模型" in c), 1)
            for number, row in enumerate(board["rows"], 1):
                row[column] = f"测试模型 {number}"
    edit("arena-boards.json", boards)

    # Every ranking turned upside down: a model may gain or lose any place at any refresh.
    def upside_down(boards):
        for board in boards:
            ranks = [row["rank"] for row in board["rows"]]
            for row, rank in zip(board["rows"], reversed(ranks)):
                row["rank"] = rank
            board["rows"].reverse()
    edit("maomu-rankings.json", lambda d: [upside_down(c["boards"]) for c in d["categories"]])
    edit("reference-rankings.json", lambda d: upside_down(d["boards"]))

    def aliases(models):
        for model in models:
            for alias in model.get("leaderboardAliases", []):
                if int(alias.get("rank") or 0) > 0:
                    alias["rank"] = 101 - min(int(alias["rank"]), 100)
    edit("models.json", aliases)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
