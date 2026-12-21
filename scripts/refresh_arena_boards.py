"""Refresh only visible, distinct public Arena tables. Keep last good per board."""
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, Error

DATA = Path(__file__).resolve().parents[1] / "site/data/arena-boards.json"
HOSTS = {"libtv":"www.libtv.com", "oiioii":"www.oiioii.tv", "higgsfield":"higgsfield.ai"}
# Image boards ride along under their own key; seeded here so data stays Action-written.
SEEDS = {"higgsfield_image": [{"name": "总榜", "url": "https://higgsfield.ai/zh/arena?board=image", "date": "",
                               "cols": ["#", "模型", "评分", "胜率", "投票"], "rows": []}]}
CALIBRATING = "校准中"
GONE_RUNS = 3  # delete a category only after this many runs in a row found it retired


class Gone(ValueError):
    """The official category no longer exists; the site redirects elsewhere."""


# Higgsfield regroups its categories from time to time; names stay, addresses move.
# Boards are matched by name: a moved board keeps its last data until it reads again.
HIGGSFIELD_VIDEO = [
    ("总榜", "board=video"), ("电影", "board=video&case=cinematic"),
    ("爆款 / 社交内容", "board=video&case=marketing&kind=viral+content"),
    ("商业广告", "board=video&case=marketing&kind=commercial"),
    ("数字人", "board=video&case=marketing&kind=talking+avatars"),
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
                valid = re.fullmatch(r"\d+(?:\.\d+)?\s*元/秒", value)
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


def read_board(page, provider, board, index, seen):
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


def main():
    data = json.loads(DATA.read_text(encoding="utf8"))
    for key, boards in SEEDS.items():
        data.setdefault(key, boards)
    sync_higgsfield(data)
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    count = 0
    changed = False
    with sync_playwright() as engine:
        browser = engine.chromium.launch()
        for provider, boards in data.items():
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
                count += 1
                print(provider, board["name"], len(rows))
            page.close()
        browser.close()
    if not count and not changed:
        raise SystemExit("No fresh tables; previous data preserved")
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    main()
