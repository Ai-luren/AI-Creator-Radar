"""Watch competitors' own menus and tabs, signed out, for entries that were not there before.

Reading fixed pages misses whatever a site adds elsewhere (TapNow's model arena appeared as a
new menu item). The first reading of a page is only a baseline. A new entry is published once two
runs in a row have seen it, and an entry marked "coming soon" is published when the mark goes away.
"""
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "site/data/site-entries-state.json"
OUT = ROOT / "site/data/site-entries.json"
# (page name used in titles, address); an empty name is the home page.
PAGES = {
    "TapNow": [("", "https://app.tapnow.ai/home/app-store"),
               ("模型竞技场", "https://app.tapnow.ai/home/challenge?section=models")],
    "LibTV": [("", "https://www.libtv.com/"), ("模型竞技场", "https://www.libtv.com/arena")],
    "OiiOii": [("", "https://www.oiioii.ai/zh/"), ("模型竞技场", "https://www.oiioii.ai/zh/arena")],
    "Higgsfield": [("", "https://higgsfield.ai/zh"), ("模型竞技场", "https://higgsfield.ai/zh/arena?board=video")],
    # flova.tv sends readers outside China (such as Actions) to flova.ai, and the other way round.
    "Flova": [("", "https://www.flova.ai/en/")],
    "CapCut": [("", "https://www.capcut.com/"), ("AI 工具", "https://www.capcut.com/magic-tools")],
    "剪映": [("", "https://www.jianying.com/")],
    "即梦": [("", "https://jimeng.jianying.com/ai-tool/home")],
}
# Flova sends its whole menu in the page itself; its scripts then take the closed menus out again.
WITHOUT_SCRIPTS = {"Flova"}
KEEP_DAYS = 45
BURST = 12  # this many new entries at once is a redesign or another language, not launches
LEAST = 5   # fewer entries than this means the page did not load properly
SOON = re.compile(r"即将上线|即将推出|敬请期待|coming soon", re.I)
BADGE = re.compile(r"^(?:new|hot|beta|pro|free|top|新|热门?|顶部|推荐|限免|免费|无限|unlimited|内测|公测|首发|收起|[\d\s.,+%#·|/\\→↗›>-]*)$", re.I)
# Account, legal, help, promotion and contest entries are not product launches.
SKIP_LABEL = re.compile(
    r"登录|注册|登出|账户|会员|订阅|定价|价格|下载|积分|优惠|立减|折扣|促销|[%％]|挑战赛|大赛|比赛|赛事|黑客松|黑客马拉松|隐私|条款|协议|准则|cookie|"
    r"联系|关于|招聘|帮助|客服|反馈|语言|简体|繁體|English|日本語|한국어|Français|Español|Deutsch|小红书|公众号|抖音|微博|discord|twitter|"
    r"log ?in|sign ?(?:in|up)|pricing|download|privacy|terms|contact|about|careers|help|support|contest|challenge|hackathon|% ?off|"
    r"（英文）|术语表|对比|\bvs\b", re.I)
SKIP_PATH = re.compile(r"/(?:blog|vs|compare|how-to[\w-]*|glossary|legal|terms|privacy|pricing|price|download|help|docs|auth[\w-]*|login|academy|contests?|events?)(?:/|$)", re.I)
MODEL = re.compile(
    r"^(?:(?:dreamina |openai |google )?(?:seedance|seedream|seed (?:audio|speech)|kling|可灵|muse (?:image|video)|happy ?wan|wan|veo|sora|nano ?banana|banana|gpt|"
    r"gemini|mirelo|pixverse|krea|hailuo|海螺|vidu|flux|midjourney|suno|magi|minimax|runway|eleven|fish audio|topaz|starlight|grok|hunyuan|混元|qwen|luma|ray|claude|kimi|glm|deepseek)"
    r"(?:[\s-]*(?:sfx|image|video|omni|imagine|speech|music|audio|v))*[\s-]*v?[\d.]+|happy ?wan$)", re.I)
READ = """() => {
  const texts = e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), r = []; let n;
    while ((n = w.nextNode())) { const p = n.parentElement;
      if (p && p.closest('script,style,noscript')) continue;
      const t = n.textContent.replace(/\\s+/g, ' ').trim(); if (t) r.push(t); } return r; };
  const area = 'nav,header,aside,[role=navigation],[role=tablist],[role=menu]', out = [];
  document.querySelectorAll('a,button,[role=tab],[role=menuitem],[role=link]').forEach(e => {
    if (e.closest('footer') || !(e.closest(area) || e.matches('[role=tab],[role=menuitem]'))) return;
    const a = e.closest('a'); out.push([texts(e).slice(0, 6), a ? a.getAttribute('href') || '' : '']); });
  // A tab that is not open yet is often plain text next to a "coming soon" mark.
  document.querySelectorAll('nav *,[role=tablist] *').forEach(e => {
    if (!e.children.length && /^(即将上线|即将推出|敬请期待|coming soon)$/i.test(e.textContent.trim()) && !e.closest('a,button,[role=tab]') && e.parentElement)
      out.push([texts(e.parentElement).slice(0, 6), '']); });
  return out; }"""


def norm(label):
    return re.sub(r"[^a-z0-9\u4e00-\u9fff]", "", label.lower())


def path_of(href, base):
    """Address without language and tracking, or '' when the entry has no page of its own."""
    if not href or href.startswith(("#", "javascript:", "mailto:")):
        return ""
    url = urlsplit(urljoin(base, href))
    if url.scheme not in ("http", "https"):
        return ""
    query = [(k, v) for k, v in parse_qsl(url.query)
             if not re.match(r"utm_|tn_|_?from|redirect|ref|enter|source|lang|locale|hl$", k, re.I)]
    path = re.sub(r"^/(?:zh|en|ja|ko|fr|es|de|pt)(?:-[a-z]{2,4})?(?=/|$)", "", url.path, flags=re.I).rstrip("/")
    host = url.netloc.lower().removeprefix("www.")
    return host + (path or "/") + ("?" + urlencode(query) if query else "")


def clean(raw, base):
    """Entries as {key: {label, path, soon}}; the key is the address, or the label without one."""
    found = {}
    for texts, href in raw:
        words = [t for t in texts if not BADGE.match(t) and not SOON.search(t)]
        label = words[0] if words else ""
        path = path_of(href, base)
        if not 2 <= len(label) <= 28 or not norm(label) or SKIP_LABEL.search(label) or SKIP_PATH.search(path):
            continue
        key = path or "tab:" + norm(label)
        if key not in found:
            found[key] = {"label": label, "path": path, "soon": any(SOON.search(t) for t in texts)}
    return found


def title_of(entry, page):
    if MODEL.match(entry["label"]):
        return entry["label"]
    where = page + " · " if page else ""
    return where + entry["label"] + " 已开放" if entry.get("opened") else "官网新入口：" + where + entry["label"]


def absorb(brand, page, url, entries, state, today, run):
    """Compare one page with what is known; return the entries confirmed as new.

    Pages of one site share a menu, so a second sighting only counts from another run."""
    known = state.setdefault("known", {})
    pending = state.setdefault("pending", {})
    pages = state.setdefault("pages", {})
    baseline = url not in pages
    pages[url] = today
    labels = {norm(v["label"]) for v in known.values() if not v.get("soon")}
    fresh = {}
    for key, entry in entries.items():
        old = known.get(key)
        if old:
            if old.get("soon") and not entry["soon"]:
                fresh[key] = {**entry, "opened": True}
            continue
        # The same words at a new address is a move, not a launch.
        if baseline or entry["soon"] or norm(entry["label"]) in labels:
            known[key] = {"label": entry["label"], **({"soon": True} if entry["soon"] else {})}
            continue
        fresh[key] = entry
    for key in [k for k, v in pending.items() if v["page"] == url and k not in fresh]:
        del pending[key]
    if len(fresh) > BURST:
        print(brand, url, "redesign or language change, absorbed", len(fresh), "entries:",
              "、".join(v["label"] for v in fresh.values())[:400])
        for key, entry in fresh.items():
            known[key] = {"label": entry["label"]}
            pending.pop(key, None)
        return []
    items = []
    for key, entry in fresh.items():
        if key not in pending:
            pending[key] = {"page": url, "name": page, "first": today, "run": run}
            continue
        if pending[key]["run"] == run:
            continue
        seen = pending.pop(key)
        known[key] = {"label": entry["label"]}
        labels.add(norm(entry["label"]))
        model = bool(MODEL.match(entry["label"]))
        items.append({"brand": brand, "title": title_of(entry, seen["name"]), "observedOn": seen["first"],
                      "kind": "模型接入" if model else "产品 / 功能", "sourceUrl": seen["page"]})
    return items


def read_page(page, url):
    page.goto(url, wait_until="domcontentloaded", timeout=25000)
    before = None
    for _ in range(8):
        page.wait_for_timeout(1500)
        found = clean(page.evaluate(READ), page.url)
        if len(found) >= LEAST and before is not None and set(found) == before:
            break
        before = set(found)
    if len(found) < LEAST:
        raise ValueError(f"only {len(found)} entries")
    if urlsplit(page.url).netloc.removeprefix("www.") != urlsplit(url).netloc.removeprefix("www."):
        raise ValueError("redirected to another site")
    return found


def last_reads(state):
    """When each brand's pages were last all read, for the source alerts on the page."""
    for brand, urls in PAGES.items():
        read = state.get("brands", {}).get(brand, {}).get("pages", {})
        days = [read[url] for _, url in urls if url in read]
        if days:
            yield brand + " 官网入口", min(days) + "T23:59:59+08:00"


def load(path, default):
    return json.loads(path.read_text(encoding="utf8")) if path.exists() else default


def main():
    from playwright.sync_api import Error, sync_playwright
    now = datetime.now(timezone(timedelta(hours=8)))
    today = now.date().isoformat()
    state = load(STATE, {"schema": "site-entries-state/v1", "brands": {}})
    items = load(OUT, {"items": []})["items"]
    pages, failed = 0, {}
    with sync_playwright() as engine:
        browser = engine.chromium.launch()
        for brand, urls in PAGES.items():
            context = browser.new_context(locale="zh-CN", viewport={"width": 1600, "height": 1000},
                                          java_script_enabled=brand not in WITHOUT_SCRIPTS)
            for name, url in urls:
                page = context.new_page()
                try:
                    entries = read_page(page, url)
                    new = absorb(brand, name, url, entries, state["brands"].setdefault(brand, {}), today,
                                 now.isoformat())
                    items += new
                    pages += 1
                    print(brand, url, len(entries), "new:", "、".join(x["title"] for x in new) or "-")
                except (Error, ValueError) as error:
                    failed[url] = str(error)[:120]
                    print(brand, url, "retained", str(error)[:120])
                finally:
                    page.close()
            context.close()
        browser.close()
    if not pages:
        raise SystemExit("No page could be read; previous data preserved")
    oldest = (now.date() - timedelta(days=KEEP_DAYS)).isoformat()
    items = sorted((x for x in items if x["observedOn"] >= oldest), key=lambda x: x["observedOn"], reverse=True)
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    OUT.write_text(json.dumps({"schema": "site-entries/v1", "checkedAt": now.isoformat(timespec="seconds"),
                               "pages": pages, "failed": failed, "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
