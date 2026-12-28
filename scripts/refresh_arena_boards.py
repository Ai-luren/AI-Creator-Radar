"""Refresh only visible, distinct public Arena tables. Keep last good per board."""
import json
import re
import subprocess
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, Error

DATA = Path(__file__).resolve().parents[1] / "site/data/arena-boards.json"
HOSTS = {"libtv":"www.libtv.com", "oiioii":"www.oiioii.tv", "higgsfield":"higgsfield.ai"}
# Image boards ride along under their own key; seeded here so data stays Action-written.
SEEDS = {"higgsfield_image": [{"name": "总榜", "url": "https://higgsfield.ai/zh/arena?board=image", "date": "",
                               "cols": ["#", "模型", "评分", "胜率", "投票"], "rows": []}]}
# How well language models write code that renders as a video.
SEEDS["higgsfield_llm"] = [{"name": name, "url": "https://higgsfield.ai/zh/arena?board=llm" + case, "date": "",
                            "cols": ["#", "模型", "评分", "胜率", "投票"], "rows": []}
                           for name, case in (("总榜", ""), ("代码动效", "&case=code+motion"), ("代码影片", "&case=code+films"),
                                              ("Blender 复刻", "&case=blender+recreation"))]
TAPNOW_URL = "https://app.tapnow.ai/home/challenge?section=models"
# TapNow replaced its category boards on 2026-12-28.
TAPNOW = [("总榜", ""), ("电影", "cinematic"), ("动画", "animation"), ("短剧", "short_drama"), ("数字人和 UGC", "talking_avatar"),
          ("营销广告", "marketing"), ("VFX 和动效", "vfx_motion")]
CALIBRATING = "校准中"
HISTORY_DAYS = 7  # rank changes on the page compare with a week ago
GONE_RUNS = 3  # delete a category only after this many runs in a row found it retired


class Gone(ValueError):
    """The official category no longer exists; the site redirects elsewhere."""


# Higgsfield regroups its categories from time to time; names stay, addresses move.
# Boards are matched by name: a moved board keeps its last data until it reads again.
HIGGSFIELD_VIDEO = [
    ("总榜", "board=video"), ("电影", "board=video&case=cinematic"),
    ("爆款 / 社交内容", "board=video&case=marketing&kind=viral+content"),
    ("商业广告", "board=video&case=marketing&kind=commercial"),
    ("数字人", "board=video&case=talking+avatars"),
    ("动画", "board=video&case=animation"),
    ("动作迁移", "board=video&case=vfx+motion&kind=motion+transfer"),
    ("短剧", "board=video&case=short+drama"),
]
TABLE = """el => Array.from(el.rows, row => Array.from(row.cells, c => c.innerText.trim()))"""


def normalize(table, board, provider):
    if not table or table[0] != board["cols"] or len(table) < 1 + max(3, len(board["rows"])-1):
        raise ValueError("unexpected columns or incomplete board")
    rows = []
    names = set()
    rank = 0
    for cells in table[1:]:
        if len(cells) != len(table[0]):
            raise ValueError("incomplete row")
        pos, name, score, *metrics = cells
        name = name.replace("\n新", "").replace("\nT2V", " · 仅文生视频")
        if provider == "higgsfield" and not pos and not score and not any(metrics):
            # Too few votes yet: Higgsfield lists the model without rank or score.
            if not name or name in names or len(name) > 100:
                raise ValueError("invalid model or score")
            names.add(name)
            rows.append(["—", name, CALIBRATING, *["—"] * len(metrics)])
            continue
        if pos != "—":
            rank += 1
            if pos != str(rank):
                raise ValueError("rank gap")
        elif provider != "higgsfield":
            raise ValueError("unexpected unranked entry")
        score = score.split("\n上下浮动")[0].replace("\n±", "±")
        if not name or name in names or len(name)>100 or not re.fullmatch(r"\d+(?:\.\d+)?(?:±\d+(?:\.\d+)?)?", score):
            raise ValueError("invalid model or score")
        names.add(name)
        for col, value in zip(table[0][3:], metrics):
            if col == "投票":
                valid = re.fullmatch(r"[\d,]+", value)
            elif col == "刊例价":
                valid = re.fullmatch(r"\d+(?:\.\d+)?\s*元/[秒张]", value)
            else:
                valid = re.fullmatch(r"\d+(?:\.\d+)?%", value) and float(value[:-1]) <= 100
            if not valid:
                raise ValueError("invalid metric")
        rows.append([pos, name, score, *metrics])
    if not rank and not all(r[2] == CALIBRATING for r in rows):
        raise ValueError("missing ranked models")
    return rows


def signature(rows):
    return tuple((r[1], r[2].split("±")[0]) for r in rows)


def normalize_tapnow(cells, board):
    rows = []
    for i, row in enumerate(cells, 1):
        if len(row) != len(board["cols"]) or row[0] != str(i):
            raise ValueError("incomplete row or rank gap")
        # The small number after the score is the 24-hour change, not part of the score.
        score = re.fullmatch(r"(\d+)(?:\s*[+\-−]\d+)?", row[2])
        if not row[1] or len(row[1]) > 100 or not score:
            raise ValueError("invalid model or score")
        if not re.fullmatch(r"\d+(?:\.\d+)?%", row[3]) or float(row[3][:-1]) > 100:
            raise ValueError("invalid win rate")
        if len(row) > 4 and not re.fullmatch(r"[\d,]+", row[4]):
            raise ValueError("invalid votes")
        rows.append([row[0], row[1], score[1], *row[3:]])
    # Some categories really hold two models so far; the overall board (with votes) needs three.
    least = 3 if board.get("name", "总榜") == "总榜" else 2
    if len(rows) < max(least, len(board["rows"]) - 1) or len({r[1] for r in rows}) != len(rows):
        raise ValueError("incomplete board")
    if any(int(a[2]) < int(b[2]) for a, b in zip(rows, rows[1:])):
        raise ValueError("scores out of order")
    return rows


def read_tapnow(page, board, seen):
    if not board["url"].startswith(TAPNOW_URL):
        raise ValueError("unexpected address")
    page.goto(board["url"], wait_until="domcontentloaded", timeout=25000)
    tab = page.get_by_role("navigation", name="应用场景", exact=True).get_by_role("button").filter(
        has_text=re.compile("^" + re.escape(board["name"]) + r"\s*(?:校准中)?$"))
    tab.wait_for(state="visible", timeout=20000)
    target = page.locator("table").first
    previous = None
    for _ in range(10):
        page.wait_for_timeout(750)
        if CALIBRATING in tab.inner_text():
            raise ValueError("official ranking still calibrating")
        try:
            if tab.get_attribute("aria-current") != "true":
                raise ValueError("category not selected")
            table = target.evaluate(TABLE, timeout=2000)
            if not table or table[0] != board["cols"]:
                raise ValueError("unexpected columns")
            rows = normalize_tapnow(table[1:], board)
        except (Error, ValueError):
            previous = None
            continue
        if previous == rows and signature(rows) not in seen:
            seen.add(signature(rows))
            return rows
        previous = rows
    raise ValueError("unchanged tab or incomplete data")


def read_board(page, provider, board, index, seen):
    if provider == "tapnow":
        return read_tapnow(page, board, seen)
    provider = provider.split("_")[0]
    url = urlsplit(board["url"])
    if url.scheme != "https" or url.netloc != HOSTS[provider] or url.path not in ("/arena", "/zh/arena"):
        raise ValueError("unexpected address")
    if not index or provider == "higgsfield":
        page.goto(board["url"], wait_until="domcontentloaded", timeout=25000)
    want = {k: v for k, v in parse_qs(url.query).items() if k in ("board", "case", "kind")}

    def redirected():
        got = {k: v for k, v in parse_qs(urlsplit(page.url).query).items() if k in ("board", "case", "kind")}
        return provider == "higgsfield" and want != got

    def check_redirect():
        # Retired categories redirect client-side; the address can also change for a
        # moment while the page loads, so only a redirect that survives a fresh load counts.
        if not redirected():
            return
        page.wait_for_timeout(3000)
        if not redirected():
            return
        page.goto(board["url"], wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(6000)
        if redirected():
            raise Gone("category redirected to " + page.url)
    if index and provider == "libtv":
        page.get_by_text(board["name"], exact=True).click()
    if index and provider == "oiioii":
        page.get_by_role("tab", name=board["name"], exact=True).click()
    target = page.locator("table").nth(1 if provider == "oiioii" and index else 0)
    target.wait_for(state="visible")
    previous = None
    for _ in range(10):
        page.wait_for_timeout(750)
        check_redirect()
        try:
            rows = normalize(target.evaluate(TABLE), board, provider)
        except ValueError:
            previous = None
            continue
        key = signature(rows)
        if key not in seen and previous == rows:
            check_redirect()
            seen.add(key)
            return rows
        previous = rows
    page.wait_for_timeout(3000)
    check_redirect()
    raise ValueError("unchanged tab or incomplete data")


def read_dimensions(page, board, rows):
    region = page.get_by_role("region", name="分项榜", exact=True)
    expected = {r[1] for r in rows}
    dimensions = {}
    for name in board["dimensions"]:
        region.get_by_role("button", name=name, exact=True).click()
        target = region.get_by_role("table", name=name+"模型排名", exact=True)
        target.wait_for(state="visible")
        table = target.evaluate(TABLE)
        if not table or table[0] != ["#", "模型", name] or len(table) != len(rows)+1:
            raise ValueError("incomplete dimension")
        if any(len(r)!=3 or r[0]!=str(i) or not re.fullmatch(r"\d{1,4}(?:,\d{3})?(?:\.\d+)?",r[2])
               for i,r in enumerate(table[1:],1)) or {r[1] for r in table[1:]} != expected:
            raise ValueError("dimension does not match active board")
        dimensions[name] = table
    return dimensions


def model_name(value):
    """Plain model name without the "new" or "text only" marks; same rule as arenaName() on the page."""
    lines = [x for x in str(value).split("\n") if not re.match("新|仅", x)]
    return re.sub(r" · 仅.*$", "", lines[-1]) if lines else str(value)


def record_ranks(board, day=None, rows=None):
    """Remember who ranked where, one entry per change, reaching back HISTORY_DAYS."""
    day = day or board["date"]
    ranks = {model_name(r[1]): r[0] for r in (rows or board["rows"])}
    history = [h for h in board.get("history", []) if h["date"] < day]
    if not history or history[-1]["ranks"] != ranks:
        history.append({"date": day, "ranks": ranks})
    # The last entry at or before the cutoff still describes the order on that day.
    cutoff = (date.fromisoformat(day) - timedelta(days=HISTORY_DAYS)).isoformat()
    while len(history) > 1 and history[1]["date"] <= cutoff:
        history.pop(0)
    board["history"] = history


def past_snapshots():
    """Earlier versions of the data file kept by git, oldest first."""
    def git(*args):
        return subprocess.run(["git", *args], cwd=DATA.parent, check=True, capture_output=True, text=True, timeout=60).stdout
    try:
        commits = git("log", "--reverse", "--since=16 days ago", "--format=%H", "--", DATA.name).split()
        return [json.loads(git("show", f"{c}:./{DATA.name}")) for c in commits]
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        print("rank history not backfilled", str(error)[:100])
        return []


def backfill_ranks(data, snapshots):
    """Boards without history yet start from the versions already saved."""
    for provider, boards in data.items():
        for board in boards:
            if board.get("history"):
                continue
            for old in snapshots:
                for past in old.get(provider, []):
                    if past["name"] == board["name"] and past.get("date") and past.get("rows"):
                        record_ranks(board, past["date"], past["rows"])


def sync_higgsfield(data):
    boards = data.setdefault("higgsfield", [])
    by_name = {b["name"]: b for b in boards}
    cols = boards[0]["cols"] if boards else ["#", "模型", "评分", "胜率", "投票"]
    synced = []
    for name, query in HIGGSFIELD_VIDEO:
        url = "https://higgsfield.ai/zh/arena?" + query
        board = by_name.pop(name, None) or {"name": name, "date": "", "cols": cols, "rows": []}
        if board.get("url") != url:
            board.pop("gone", None)
        board["url"] = url
        synced.append(board)
    # Boards no longer listed stay until the retired check removes them.
    boards[:] = synced + list(by_name.values())


# These platforms rank only video models so far; an image tab is read as soon as one opens.
IMAGE_WATCH = {"libtv": "https://www.libtv.com/arena", "oiioii": "https://www.oiioii.tv/zh/arena", "tapnow": TAPNOW_URL}
IMAGE_TAB = re.compile(r"^\s*(?:AI\s*)?(?:图片|图像|生图|文生图|图生图)(?:模型)?(?:生成|编辑)?\s*(?:总?榜|排行榜|竞技场)?\s*(?:新)?\s*$")


def read_image_board(page, provider, videos):
    """The platform's image board, or None while it has none."""
    url = IMAGE_WATCH[provider]
    page.goto(url, wait_until="domcontentloaded", timeout=25000)
    page.locator("table").first.wait_for(state="visible", timeout=20000)
    tab = None
    for role in ("tab", "button"):
        found = page.get_by_role(role).filter(has_text=IMAGE_TAB)
        # A menu button of the same name may exist outside the page itself.
        for i in range(found.count()):
            item = found.nth(i)
            if item.is_visible() and item.is_enabled() and not item.evaluate("e => !!e.closest('header,aside,footer,[role=menu]')"):
                tab = item
                break
        if tab:
            break
    if not tab:
        return None
    tab.click()
    seen = {signature(b["rows"]) for b in videos if b["rows"]}
    previous = None
    for _ in range(12):
        page.wait_for_timeout(750)
        try:
            table = page.locator("table").first.evaluate(TABLE, timeout=2000)
            if not table or table[0][:2] != ["#", "模型"] or table[0][2:3] not in (["总分"], ["评分"], ["分数"]):
                raise ValueError("unexpected columns")
            board = {"name": "总榜", "url": url, "cols": table[0], "rows": []}
            rows = normalize_tapnow(table[1:], board) if provider == "tapnow" else normalize(table, board, provider)
        except (Error, ValueError):
            previous = None
            continue
        # The same table as a video board means the page has not switched.
        if rows == previous and signature(rows) not in seen:
            return {**board, "rows": rows}
        previous = rows
    raise ValueError("image tab found but its table could not be read")


def sync_tapnow(data):
    by_name = {b["name"]: b for b in data.get("tapnow", [])}
    cols = ["#", "模型", "分数", "胜率", "票数"]
    # Categories TapNow no longer has are dropped; earlier versions of the file keep their last reading.
    data["tapnow"] = [{**by_name.get(name, {"date": "", "rows": []}), "name": name, "cols": cols,
                       "url": TAPNOW_URL + ("&case=" + case if case else "")} for name, case in TAPNOW]


def main():
    data = json.loads(DATA.read_text(encoding="utf8"))
    for key, boards in SEEDS.items():
        data.setdefault(key, boards)
    sync_higgsfield(data)
    sync_tapnow(data)
    if any(not b.get("history") for boards in data.values() for b in boards):
        backfill_ranks(data, past_snapshots())
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    count = 0
    changed = False
    with sync_playwright() as engine:
        browser = engine.chromium.launch()
        for provider, boards in data.items():
            if provider.endswith("_image") and provider[:-6] in IMAGE_WATCH:
                continue  # read below
            page = browser.new_page(locale="zh-CN", viewport={"width":1600,"height":1000})
            page.set_default_timeout(8000)
            seen = set()
            for index, board in enumerate(list(boards)):
                try:
                    rows = read_board(page, provider, board, index, seen)
                    if provider == "libtv":
                        board["dimensions"] = read_dimensions(page, board, rows)
                except Gone as error:
                    if index:
                        board["gone"] = board.get("gone", 0) + 1
                        if board["gone"] >= GONE_RUNS:
                            boards.remove(board)
                            print(provider, board["name"], "removed", str(error)[:100])
                        else:
                            print(provider, board["name"], "gone", board["gone"], str(error)[:100])
                        changed = True
                        continue
                    print(provider, board["name"], "retained", board["date"], str(error)[:100])
                    break
                except (Error, ValueError) as error:
                    print(provider, board["name"], "retained", board["date"], str(error)[:100])
                    if index == 0:
                        break
                    continue
                board.pop("gone", None)
                board.update(rows=rows, date=today)
                record_ranks(board)
                count += 1
                print(provider, board["name"], len(rows))
            page.close()
        for provider in IMAGE_WATCH:
            page = browser.new_page(locale="zh-CN", viewport={"width":1600,"height":1000})
            page.set_default_timeout(8000)
            try:
                board = read_image_board(page, provider, data.get(provider, []))
                if board:
                    old = (data.get(provider + "_image") or [{}])[0]
                    board.update(date=today, history=old.get("history", []))
                    record_ranks(board)
                    data[provider + "_image"] = [board]
                    count += 1
                print(provider, "image board", len(board["rows"]) if board else "not open yet")
            except (Error, ValueError) as error:
                print("::warning::" + provider, "image board not read:", str(error)[:100])
            page.close()
        browser.close()
    if not count and not changed:
        raise SystemExit("No fresh tables; previous data preserved")
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    main()
