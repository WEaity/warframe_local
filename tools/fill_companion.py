
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""Fill companion base stats (health / shield / armor / energy) from the OFFICIAL wiki
(Module:Companions/data), validating the parse against the DE-derived cdata.js first."""
import json, os, re, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from cdp import Chrome
from fetch_powers import load_lua_tables_at

RAW = _RAW
DUMP = os.path.join(RAW, "wiki_companions.lua")
OUT = os.path.join(RAW, "companion_fill.json")

DUMP_JS = r"""
(async function(){
  var url='/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&titles='+encodeURIComponent('Module:Companions/data');
  for (var k=0;k<5;k++){
    try{ var j=await (await fetch(url)).json(); var p=j.query.pages[0]; var t=p.revisions[0].slots.main.content; if(t) return JSON.stringify({len:t.length,text:t}); }
    catch(e){ await new Promise(function(r){setTimeout(r,800)}); }
  }
  return JSON.stringify({err:'fetch'});
})()
"""


def dump():
    c = Chrome(11410, 1280, 900)
    try:
        c.goto("https://wiki.warframe.com/w/Kavat", wait=5.0)
        time.sleep(1.0)
        d = json.loads(c.eval(DUMP_JS, True))
    finally:
        c.close()
    if d.get("err"):
        print("ERR", d["err"]); sys.exit(1)
    open(DUMP, "w", encoding="utf-8").write(d["text"])
    print("dumped", d["len"])


def load_cdata():
    """DE 派生的 cdata.js：{units:[{n,en,hp,sh,ar,pw,total}]}"""
    src = open(os.path.join(_APP, 'cdata.js'), encoding="utf-8").read()
    body = src[src.index("=") + 1:].strip().rstrip(";")
    return json.loads(body)


def norm(name):
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def num(v):
    try:
        return int(round(float(v)))
    except Exception:
        return None


def main():
    if not os.path.exists(DUMP) or os.path.getsize(DUMP) < 1000:
        dump()
    tables = load_lua_tables_at(DUMP, 2) or load_lua_tables_at(DUMP, 1)
    print("lua entries", len(tables) if tables else 0)
    idx = {}
    for k, row in (tables or {}).items():
        if isinstance(row, dict):
            idx[norm(k)] = row

    cd = load_cdata()
    agree = mism = 0
    samples = []
    for u in cd["units"]:
        if u.get("s") != "companion":
            continue
        row = idx.get(norm(u.get("en"))) or idx.get(norm(u.get("n")))
        if not row:
            continue
        wh = num(row.get("Health") or row.get("health"))
        if wh is None:
            continue
        if u.get("hp") is None:
            continue
        if wh == num(u["hp"]):
            agree += 1
        else:
            mism += 1
            samples.append((u.get("en"), u.get("hp"), wh))
    print("同伴生命值对照: 一致 %d / 冲突 %d" % (agree, mism))
    for s in samples[:6]:
        print("  冲突", s)

    # 缺属性的同伴
    miss = [u for u in cd["units"] if u.get("s") == "companion" and not (u.get("hp") or u.get("sh"))]
    print("缺本体属性的同伴:", [u.get("n") for u in miss])
    fill = {}
    for u in miss:
        row = idx.get(norm(u.get("en"))) or idx.get(norm(u.get("n")))
        if not row:
            print("  wiki 无条目:", u.get("n"), "/", u.get("en"))
            continue
        fill[u["n"]] = {
            "hp": num(row.get("Health")),
            "sh": num(row.get("Shield") if row.get("Shield") is not None else row.get("Shields")),
            "ar": num(row.get("Armor")),
            "pw": num(row.get("Energy") if row.get("Energy") is not None else row.get("Power")),
            "src": "wiki.warframe.com Module:Companions/data",
        }
        print("  补", u["n"], fill[u["n"]])
    # 与已有结果合并（重跑时不会丢掉上次补到的人）
    if os.path.exists(OUT):
        try:
            old = json.load(open(OUT, encoding="utf-8"))
        except Exception:
            old = {}
        for k, v in old.items():
            if v.get("hp") is not None and k not in fill:
                fill[k] = v
    json.dump(fill, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("补到", [k for k, v in fill.items() if v.get("hp") is not None])


if __name__ == "__main__":
    main()