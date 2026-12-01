
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""Fill the 9 frames whose aura polarity is missing in the DE export, using the OFFICIAL wiki
(wiki.warframe.com) Module:Warframes/data, and validate the parser against DE ground truth."""
import json, os, re, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from cdp import Chrome
from fetch_powers import load_lua_tables_at  # 项目里现有的确定性 Lua 表解析器

RAW = _RAW
DUMP_PATH = os.path.join(RAW, "wiki_frames.lua")
FILL_PATH = os.path.join(RAW, "aura_fill.json")

DUMP_JS = r"""
(async function(){
  var url = '/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&titles=' +
            encodeURIComponent('Module:Warframes/data');
  for (var k = 0; k < 5; k++) {
    try {
      var j = await (await fetch(url)).json();
      var p = j.query.pages[0];
      var t = p.revisions[0].slots.main.content;
      if (t) return JSON.stringify({ len: t.length, text: t });
    } catch (e) { await new Promise(function (r) { setTimeout(r, 900); }); }
  }
  return JSON.stringify({ err: 'fetch failed' });
})()
"""


def dump():
    c = Chrome(11220, 1280, 900)
    try:
        c.goto("https://wiki.warframe.com/w/Ash", wait=5.0)
        time.sleep(1.0)
        d = json.loads(c.eval(DUMP_JS, True))
    finally:
        c.close()
    if d.get("err"):
        print("ERR", d["err"])
        sys.exit(1)
    with open(DUMP_PATH, "w", encoding="utf-8") as f:
        f.write(d["text"])
    print("dumped", d["len"], "chars ->", os.path.relpath(DUMP_PATH, HERE))


def de_truth():
    """官方 DE 导出里的光环极性（112 个有值的战甲）。"""
    with open(os.path.join(RAW, "Warframes.json"), encoding="utf-8") as f:
        raw = json.load(f)
    out = {}
    for w in raw:
        if w.get("type") != "Warframe":
            continue
        a = w.get("aura")
        pol = None
        if isinstance(a, list):
            pol = next((x for x in a if x not in ("aura",)), None)
        elif isinstance(a, str) and a not in ("aura",):
            pol = a
        out[w["name"]] = pol
    return out


def main():
    if not os.path.exists(DUMP_PATH) or os.path.getsize(DUMP_PATH) < 1000:
        dump()
    tables = load_lua_tables_at(DUMP_PATH, 2) or load_lua_tables_at(DUMP_PATH, 1)
    if not tables:
        print("ERR: lua parse returned nothing")
        sys.exit(1)
    print("lua entries", len(tables))

    truth = de_truth()
    agree = [0, 0, 0]  # match / mismatch / de-missing
    mism = []
    wiki = {}
    for name, row in tables.items():
        if not isinstance(row, dict):
            continue
        a = row.get("AuraPolarity")
        if isinstance(a, str):
            val = a
        elif isinstance(a, list):
            val = list(a)
        else:
            val = None
        wiki[name] = val
        if name not in truth:
            continue
        de = truth[name]
        de_v = (de or "").lower()
        w_v = (a.lower() if isinstance(a, str) else (",".join(x.lower() for x in a) if isinstance(a, list) else ""))
        if not de_v and not w_v:
            agree[0] += 1
        elif de_v and de_v in w_v.split(","):
            agree[0] += 1
        elif not de_v and w_v:
            agree[2] += 1
        else:
            agree[1] += 1
            mism.append((name, de, a))

    print("与 DE 官方对照: 一致 %d / 冲突 %d / DE 缺值但 wiki 有值 %d" % tuple(agree))
    for m in mism[:10]:
        print("  冲突", m)

    with open(FILL_PATH, "w", encoding="utf-8") as f:
        json.dump({"source": "wiki.warframe.com Module:Warframes/data", "frames": wiki},
                  f, ensure_ascii=False, indent=1, sort_keys=True)

    misses = ["Dante", "Excalibur", "Helminth", "Nekros", "Nekros Prime", "Protea",
              "Protea Prime", "Sevagoth", "Sevagoth Prime"]
    print("9 个待补:")
    for n in misses:
        print("  %-14s %s" % (n, wiki.get(n, "<不存在>")))


if __name__ == "__main__":
    main()