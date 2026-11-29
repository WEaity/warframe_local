# -*- coding: utf-8 -*-
"""Build data.js from WFCD raw JSON (Warframes.json / Mods.json).

输出结构（尽量紧凑）：
window.WF_DATA = {
  meta:{source,built,frames,mods},
  frames:[{n,h,s,a,e,sp,pol:[..],aura,prime,mr}],
  mods:[{n,p,d,r,c,o,ry,s:[[key,label,unit,[v0..vmax]]],t:[满级原文..]}]
}
key: hp/shield/armor/energy/str/dur/rng/eff/sprint/cast，null 表示只展示不参与计算
c  : normal / aura / augment
"""
import json, os, re

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, 'data.js')

POLS = ['madurai', 'vazarin', 'naramon', 'zenurik', 'umbra', 'unairu']
BAD_VARIANT = re.compile(r'/(Beginner|Intermediate|Expert)/')

# 光环（Aura）的官方面板效果：DE 的文本标签经常被拆碎，这里按官方 wiki 语义逐条指定
# 只有真正作用于「自己面板」的才写；作用于队友/敌人的一律留在展示层
AURA_PANEL = {
    'Physique': [('hp', 'maximum health', 1)],
    'Stand United': [('armor', 'armor', 1)],
    'Sprint Boost': [('sprint', 'sprint speed', 1)],
    'Power Donation': [('str', 'ability strength', -1)],   # 官方是 −30% 技能强度
}
# 这些光环影响的是敌人，代码里若被误映射成玩家属性要强制清掉
AURA_ENEMY = {'Corrosive Projection', 'Shield Disruption', 'Infested Impedance', 'EMP Aura'}

STAT_MAP = {
    'health': 'hp',
    'shield capacity': 'shield',
    'shield': 'shield',
    'shields': 'shield',
    'armor': 'armor',
    'energy max': 'energy',
    'max energy': 'energy',
    'energy capacity': 'energy',
    'ability strength': 'str',
    'ability duration': 'dur',
    'ability range': 'rng',
    'ability efficiency': 'eff',
    'sprint speed': 'sprint',
    'casting speed': 'cast',
}

NUM = re.compile(r'([+-]?\d+(?:\.\d+)?)\s*(%?)')
TAG = re.compile(r'<[^>]+>')


def clean(s):
    return re.sub(r'\s+', ' ', TAG.sub('', s).replace('\\n', ' ')).strip()


def num(v):
    f = float(v)
    return int(f) if f == int(f) else round(f, 2)


def parse_line(line):
    m = NUM.search(line)
    if not m:
        return None
    label = clean(line[m.end():])
    return {
        'v': num(m.group(1)),
        'u': m.group(2) or '',
        'l': label,
        'k': STAT_MAP.get(label.lower()),
    }


def parse_stats(mod):
    levels = mod.get('levelStats') or []
    if not levels:
        return [], []
    cols = [parse_line(s) for s in levels[0]['stats']]
    n = len(levels)
    out, texts = [], []
    for i in range(n):
        texts.append([clean(s) for s in levels[i]['stats']])
    for idx, first in enumerate(cols):
        if not first:
            # 无法解析的行：保留原文，保证与 texts 下标对齐
            out.append([None, clean(levels[-1]['stats'][idx]), '', []])
            continue
        vals = []
        for i in range(n):
            line = levels[i]['stats'][idx] if idx < len(levels[i]['stats']) else None
            p = parse_line(line) if line else None
            vals.append(p['v'] if p else first['v'])
        out.append([first['k'], first['l'], first['u'], vals])
    return out, texts[-1]


def load(name):
    with open(os.path.join(RAW, name), encoding='utf-8') as f:
        return json.load(f)


def dedupe(mods):
    """同名 mod 有多份（Beginner/Intermediate/Expert 变体），保留正式版本。"""
    best = {}
    for m in mods:
        bad = bool(BAD_VARIANT.search(m['uniqueName']))
        score = (0 if bad else 1, len(m.get('levelStats') or []))
        if m['name'] not in best or score > best[m['name']][0]:
            best[m['name']] = (score, m)
    return [v[1] for v in best.values()]


def dedupe_entries(entries):
    """(mod, kind, owner) 列表同名去重，优先非 Beginner/Intermediate/Expert 变体。"""
    best = {}
    for m, kind, owner in entries:
        bad = bool(BAD_VARIANT.search(m['uniqueName']))
        score = (0 if bad else 1, len(m.get('levelStats') or []))
        if m['name'] not in best or score > best[m['name']][0]:
            best[m['name']] = (score, (m, kind, owner))
    return [v[1] for v in best.values()]


# 少数战甲在 DE 公开导出里 aura 字段是泛型 'aura'（等价于没给出具体极性），
# 官方 wiki（https://wiki.warframe.com/w/Module:Warframes/data）明确写了 AuraPolarity = "Aura"（= 万能极性）。
# 只补这三条，且必须能被 fill_aura.py 的交叉校验（111/112 与 DE 一致）背书。
WIKI_AURA_FILL = {
    'Dante': 'omni',
    'Protea': 'omni',
    'Protea Prime': 'omni',
}


def aura_of(w):
    filled = WIKI_AURA_FILL.get(w.get('name'))
    if filled:
        return filled
    a = w.get('aura')
    if isinstance(a, list):
        for p in reversed(a):
            if p in POLS:
                return p
        return None
    return a if a in POLS else None


def main():
    warframes = [w for w in load('Warframes.json') if w.get('type') == 'Warframe']
    # Helminth 不是可装备战甲，而是玩家飞船（轨道飞行器）上的技能移植模块
    warframes = [w for w in warframes if w['name'] != 'Helminth']
    # Sirius & Orion 是同一具双形态战甲，DE 导出里出现了两条（另有一条反向命名）
    MERGE_DUP = {'Orion & Sirius': 'Sirius & Orion'}
    for w in warframes:
        w['name'] = MERGE_DUP.get(w['name'], w['name'])
    _seen = set()
    warframes = [w for w in warframes if not (w['name'] in _seen or _seen.add(w['name']))]
    mods_raw = load('Mods.json')

    frames = []
    for w in sorted(warframes, key=lambda x: x['name']):
        frames.append({
            'n': w['name'],
            'h': w.get('health'),
            's': w.get('shield'),
            'a': w.get('armor'),
            'e': w.get('power'),
            'sp': w.get('sprintSpeed'),
            'pol': [p for p in (w.get('polarities') or []) if p in POLS],
            'aura': aura_of(w),
            'prime': bool(w.get('isPrime')),
            'mr': w.get('masteryReq', 0),
        })

    frame_names = {f['n'] for f in frames}

    # 先按类型/归属筛出「战甲能装的」，再去重。
    # 顺序不能反：同名 mod 可能是不同装备的（如 Surging Dash 既有战甲集团卡，
    # 又有 Focus Way 版本），先 dedupe 会把集团卡这条挤掉。
    relevant = []
    for m in mods_raw:
        if m.get('type') not in ('Warframe Mod', 'Mod Set Mod'):
            continue
        compat = m.get('compatName')
        if compat == 'WARFRAME':
            kind, owner = 'normal', None
        elif compat == 'AURA':
            kind, owner = 'aura', None
        elif compat in frame_names:
            kind, owner = 'augment', compat
        else:
            continue
        relevant.append((m, kind, owner))

    mods = []
    for m, kind, owner in dedupe_entries(relevant):
        stats, texts = parse_stats(m)
        if kind == 'aura':
            # 先把误映射的键清掉（如 Corrosive Projection 的「Armor」其实是敌方护甲）
            for st in stats:
                st[0] = None
            for key, word, sign in AURA_PANEL.get(m['name'], []):
                for st in stats:
                    if word in (st[1] or '').lower():
                        st[0] = key
                        st[3] = [round(v * sign, 3) for v in st[3]]
        entry = {
            'n': m['name'],
            'u': m.get('uniqueName'),
            'p': m.get('polarity') if m.get('polarity') in POLS else None,
            'd': abs(m.get('baseDrain') or 0),
            'r': m.get('fusionLimit', 0),
            'c': kind,
            'o': owner,
            'ry': m.get('rarity'),
            'x': 1 if m.get('isUtility') else 0,
            's': stats,
            't': texts,
        }
        # 套装：modSet 记归属（用于统计件数）；modSetValues 只有数值型套装才有
        # （Umbra / Sacrifice），是集齐 2/3 件时对自身数值的额外倍率
        if m.get('modSet'):
            entry['set'] = m['modSet'].rstrip('/').split('/')[-1].replace('SetMod', '')
            sv = m.get('modSetValues')
            if sv:
                entry['sv'] = [round(v, 3) for v in sv]
        mods.append(entry)

    order = {'normal': 0, 'aura': 1, 'augment': 2}
    mods.sort(key=lambda x: (order[x['c']], x['n']))

    payload = {
        'meta': {
            'source': 'WFCD/warframe-items data/json (Warframes.json + Mods.json)',
            'built': '2026-11-25',
            'frames': len(frames),
            'mods': len(mods),
        },
        'frames': frames,
        'mods': mods,
    }
    js = 'window.WF_DATA = ' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n'
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(js)

    print('frames', len(frames), 'mods', len(mods), 'bytes', len(js.encode('utf-8')))
    print('kinds', {k: sum(1 for x in mods if x['c'] == k) for k in order})
    print('aura 缺失:', [f['n'] for f in frames if not f['aura']])
    print('无结构化数值的 mod:', sum(1 for x in mods if not x['s']))


if __name__ == '__main__':
    main()
