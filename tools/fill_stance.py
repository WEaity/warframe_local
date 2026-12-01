
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""Fill melee stance family for weapons STANCE_HINTS could not classify, by reading
the weapon's official wiki page intro (e.g. "The Krohkur is a standalone Grineer sword ...")."""
import json, os, re, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from cdp import Chrome

RAW = _RAW
OUT = os.path.join(RAW, "stance_fill.json")

# 官方词 → Mods.json 里的 stance compatName
CLASS_MAP = [
    ("two-handed nikana", "Two-Handed Nikana"),
    ("sword and shield", "Sword And Shield"),
    ("blade and whip", "Blade And Whip"),
    ("dual nikana", "Dual Nikanas"),
    ("dual sword", "Dual Swords"),
    ("dual dagger", "Dual Daggers"),
    ("assault saw", "Assault Saw"),
    ("heavy scythe", "Heavy Scythe"),
    ("heavy blade", "Heavy Blade"),
    ("polearm", "Polearms"),
    ("sparring", "Sparring"),
    ("gunblade", "Gunblade"),
    ("nunchaku", "Nunchaku"),
    ("machete", "Machetes"),
    ("rapier", "Rapiers"),
    ("nikana", "Nikanas"),
    ("scythe", "Scythes"),
    ("hammer", "Hammers"),
    ("dagger", "Daggers"),
    ("glaive", "Glaives"),
    ("warfan", "Warfans"),
    ("bayonet", "Bayonet"),
    ("tonfa", "Tonfas"),
    ("claws", "Claws"),
    ("fists", "Fists"),
    ("sword", "Swords"),
    ("staff", "Staves"),
    ("whip", "Whips"),
    ("axe", "Heavy Blade"),
]

FETCH = r"""
(async function(names){
  var out = {};
  for (var i = 0; i < names.length; i++) {
    var t = names[i];
    var url = '/api.php?action=parse&page=' + encodeURIComponent(t) +
      '&prop=wikitext&format=json&formatversion=2&redirects=1';
    var txt = '';
    for (var k = 0; k < 3; k++) {
      try { var j = await (await fetch(url)).json();
            if (j.error) { txt = ''; break; }
            txt = j.parse.wikitext || ''; break; }
      catch (e) { await new Promise(function (r) { setTimeout(r, 700); }); }
    }
    var body = txt.replace(/\{\{[^{}]*\}\}/g, ' ');
    var i2 = body.indexOf("'''");
    out[t] = { len: txt.length, body: body.slice(i2 >= 0 ? i2 : 0, (i2 >= 0 ? i2 : 0) + 400) };
    await new Promise(function (r) { setTimeout(r, 110); });
  }
  return JSON.stringify(out);
})
"""


def classify(text):
    low = (text or "").lower()
    for word, fam in CLASS_MAP:
        if re.search(r"\b" + re.escape(word) + r"s?\b", low):
            return word, fam
    return "", ""


def main():
    src = open(os.path.join(_APP, 'gdata.js'), encoding="utf-8").read()
    g = json.loads(src[src.index("=") + 1:].strip().rstrip(";"))
    miss = [w for w in g["weapons"] if w.get("s") == "melee" and not w.get("stf") and w.get("en")]
    names = [w["en"] for w in miss]
    print("待查", len(names))

    c = Chrome(11440, 1280, 900)
    try:
        c.goto("https://wiki.warframe.com/w/Ash", wait=5.0)
        time.sleep(0.8)
        res = json.loads(c.eval("(" + FETCH + ")(" + json.dumps(names) + ")", True))
    finally:
        c.close()

    fill = {}
    for w in miss:
        r = res.get(w["en"], {})
        word, fam = classify(r.get("body"))
        if not fam:
            print("  ?? %-14s %-24s %s" % (w["n"], w["en"], (r.get("body") or "")[:80].replace("\n", " ")))
            continue
        fill[w["n"]] = {"en": w["en"], "word": word, "stf": fam,
                        "src": "wiki.warframe.com 武器页简介"}
        print("  %-14s %-24s %-12s -> %s" % (w["n"], w["en"], word, fam))
    json.dump(fill, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("写入", OUT, len(fill))


if __name__ == "__main__":
    main()