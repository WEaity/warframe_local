
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""从官方 wiki 的 Category 补齐近战武器的架势子类（批量版）。

用法：python fill_stance2.py
产出：raw/stance_fill.json  {"<英文武器名>": "<架势 compatName>", ...}
用 action=query&prop=categories 一次查 10 把，比逐页拿 wikitext 快且不会被限流。
"""
import json
import os
import time

from cdp import Chrome

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = _RAW
OUT = os.path.join(RAW, 'stance_fill.json')

STANCE_FAMILIES = [
    'Swords', 'Nikanas', 'Two-Handed Nikana', 'Dual Nikanas', 'Dual Swords',
    'Dual Daggers', 'Daggers', 'Claws', 'Fists', 'Sparring', 'Hammers',
    'Heavy Blade', 'Heavy Scythe', 'Scythes', 'Polearms', 'Staves', 'Machetes',
    'Rapiers', 'Gunblade', 'Glaives', 'Nunchaku', 'Tonfas', 'Warfans', 'Whips',
    'Sword And Shield', 'Blade And Whip', 'Assault Saw', 'Bayonet',
]
FAMILY_SET = {f.lower(): f for f in STANCE_FAMILIES}
# wiki 的分类名多用单数（Sword / Dual Sword / Polearm / Hammer / Fist …），补一层别名
CAT_ALIAS = {
    'sword': 'Swords', 'dual sword': 'Dual Swords', 'dagger': 'Daggers',
    'dual dagger': 'Dual Daggers', 'fist': 'Fists', 'hammer': 'Hammers',
    'polearm': 'Polearms', 'staff': 'Staves', 'machete': 'Machetes',
    'rapier': 'Rapiers', 'glaive': 'Glaives', 'tonfa': 'Tonfas',
    'warfans': 'Warfans', 'whip': 'Whips', 'nikana': 'Nikanas',
    'dual nikana': 'Dual Nikanas', 'claw': 'Claws', 'scythe': 'Scythes',
    'heavy blade': 'Heavy Blade', 'heavy scythe': 'Heavy Scythe',
    'sword and shield': 'Sword And Shield', 'blade and whip': 'Blade And Whip',
    'gunblade': 'Gunblade', 'nunchaku': 'Nunchaku', 'sparring': 'Sparring',
    'bayonet': 'Bayonet', 'assault saw': 'Assault Saw',
}
FAMILY_SET.update(CAT_ALIAS)


def load_weapons():
    src = open(os.path.join(_APP, 'gdata.js'), encoding='utf-8').read()
    obj = json.loads(src[src.index('{', src.index('window.WF_GDATA')):].rstrip().rstrip(';'))
    return [w['en'] for w in obj['weapons']
            if w.get('s') == 'melee' and not w.get('stf') and w.get('en')]


def query(chrome, names):
    js = ("(async function(){const q='/api.php?action=query&format=json&formatversion=2"
          "&prop=categories&cllimit=max&titles='+encodeURIComponent(%s);"
          "const r=await fetch(q);const j=await r.json();return JSON.stringify(j)})()") % json.dumps('|'.join(names))
    raw = chrome.eval(js, True) or '{}'
    return json.loads(raw)


def main():
    todo = load_weapons()
    print('need fill:', len(todo))
    result = {}
    if os.path.exists(OUT):
        try:
            result = json.load(open(OUT, encoding='utf-8'))
        except Exception:
            result = {}
    c = Chrome(11121, 1280, 900)
    try:
        c.goto('https://wiki.warframe.com/w/Zoren', wait=2.2)
        for i in range(0, len(todo), 10):
            chunk = todo[i:i + 10]
            data = {}
            for attempt in range(4):
                try:
                    data = query(c, chunk)
                    break
                except Exception as e:
                    print('  retry batch', i, e)
                    time.sleep(1.5)
            pages = (data.get('query') or {}).get('pages') or []
            for p in pages:
                title = p.get('title') or ''
                cats = [x.get('title', '') for x in (p.get('categories') or [])]
                fam = None
                for cat in cats:
                    key = cat.replace('Category:', '').strip().lower()
                    if key in FAMILY_SET:
                        fam = FAMILY_SET[key]
                        break
                if fam and title:
                    result[title] = fam
                    print('  %s -> %s' % (title, fam))
                elif title:
                    print('  %s -> ?' % title)
            time.sleep(0.4)
    finally:
        c.close()
    # 归一：wiki 标题可能与武器英文名大小写/重定向不同，做一次模糊回填
    alias = {}
    for en in todo:
        for title, fam in result.items():
            if title.lower() == en.lower():
                alias[en] = fam
    for k, v in alias.items():
        result[k] = v
    json.dump(result, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('saved', len(result), '->', OUT)


if __name__ == '__main__':
    main()