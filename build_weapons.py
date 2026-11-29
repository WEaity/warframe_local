# -*- coding: utf-8 -*-
"""从 WFCD 的 Misc.json / Mods.json / Warframes.json 抽取「显赫武器」及其可装 mod。

输出 wdata.js：
    window.WF_WDATA = {meta, frames:{战甲名:[武器名…]}, weapons:[…], mods:[…]}

运行：python build_weapons.py
"""
import json
import os
import re

RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'wdata.js')

POLS = ('madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'umbra')

# 这些「显赫武器」是技能用的拳/鞭/枪，游戏里没有独立配卡界面，mod 通过战甲或近战卡生效
# 显赫近战的固定架势（游戏里那个「锁死」的架势 mod）。
# 来源：wiki「Stance」页组合表的 Stance 列 + Garuda Talons / Diwata 条目。
STANCE_NAME = {
    'Whipclaw': 'Whipclaw',
    'Whipclaw Prime': 'Whipclaw Prime',
    'Exalted Blade': 'Exalted Blade',
    'Exalted Prime Blade': 'Exalted Blade',
    'Exalted Umbra Blade': 'Exalted Blade',
    'Desert Wind': 'Serene Storm',
    'Desert Wind Prime': 'Serene Storm',
    'Iron Staff': 'Primal Fury',
    'Iron Staff Prime': 'Primal Fury',
    'Valkyr Talons': 'Hysteria',
    'Valkyr Prime Talons': 'Hysteria',
    'Shadow Claws': 'Ravenous Wraith',
    'Shadow Claws Prime': 'Ravenous Wraith',
    'Diwata': 'Razorwing',
    'Diwata Prime': 'Razorwing',
    'Garuda Talons': 'Vermillion Storm',
    'Garuda Prime Talons': 'Vermillion Storm',
}

# Khora 的「长鞭利爪 / Whipclaw」是真正的显赫武器（有独立数值、可配卡），
# 所以不在排除名单里；其余仍是技能棒（拳 / 刺 / 分身），没有配卡界面。
STAT_STICK = {
    'Landslide Fists', 'Landslide Fists Prime',
    'Shattered Lash', 'Shattered Lash Prime',
    'Shadow Clones', 'Shadow Clones Prime',
}

# 只保留玩家真的能配卡的槽位
SLOTS = ('Melee', 'Primary', 'Secondary')

ELEMENTS = {
    'Slash': 'slash', 'Puncture': 'puncture', 'Impact': 'impact',
    'Heat': 'heat', 'Cold': 'cold', 'Electricity': 'electricity', 'Toxin': 'toxin',
    'Blast': 'blast', 'Radiation': 'radiation', 'Gas': 'gas',
    'Magnetic': 'magnetic', 'Corrosive': 'corrosive', 'Viral': 'viral',
}

# mod 里的 stat 标签 → 引擎用的键；None 表示只展示不参与计算
WKEY = {
    'Melee Damage': 'dmg', 'Damage': 'dmg',
    'Critical Chance': 'crit', 'Critical Damage': 'critdmg',
    'Status Chance': 'status', 'Multishot': 'ms',
    'Fire Rate': 'firerate', 'Attack Speed': 'atkspd',
    'Magazine Capacity': 'mag', 'Reload Speed': 'reload',
    'Punch Through': 'punch', 'Range': 'range',
    'Combo Duration': 'combo', 'Projectile Speed': 'projspeed',
}

CN = {
    'dmg': '伤害', 'crit': '暴击几率', 'critdmg': '暴击伤害', 'status': '触发几率',
    'ms': '多重射击', 'firerate': '射速', 'atkspd': '攻击速度', 'mag': '弹匣容量',
    'reload': '装填速度', 'punch': '穿透', 'range': '范围', 'combo': '连击时间',
    'projspeed': '投射物速度',
}
CN.update({v: k for k, v in ELEMENTS.items()})

VALUE_RE = re.compile(r'^([+-]?\d+(?:\.\d+)?)\s*(%?)\s*(.*)$')
TAG_RE = re.compile(r'<DT_[A-Z_]+_COLOR>')
BAD_VARIANT = re.compile(r'/(Beginner|Intermediate|Expert)/')


def load(name):
    with open(os.path.join(RAW, name), encoding='utf-8') as f:
        return json.load(f)


def parse_line(line):
    """把「+60% <DT_FIRE_COLOR>Heat」变成 ('dmg_heat', 60, '%', 'Heat')。"""
    s = TAG_RE.sub('', line).strip()
    m = VALUE_RE.match(s)
    if not m:
        return None
    val = float(m.group(1))
    unit = m.group(2) or ''
    label = m.group(3).strip()
    if label in ELEMENTS:
        key = 'dmg_' + ELEMENTS[label]
    else:
        key = WKEY.get(label)
        if key is None:
            # 词条名可能带括号说明（如 Critical Chance (x2 for Heavy Attacks)）或前后缀
            bare = re.sub(r'\s*\(.*?\)', '', label).strip()
            key = WKEY.get(bare) or next(
                (k for k in WKEY if bare.startswith(k)), None) and \
                WKEY[next(k for k in WKEY if bare.startswith(k))]
    return (key, label, unit, val)


def parse_stats(mod):
    """逐级存数组，和 data.js 里的战甲 mod 同一套形状。"""
    levels = mod.get('levelStats') or []
    out = []
    order = {}
    for i, ls in enumerate(levels):
        for line in ls.get('stats') or []:
            p = parse_line(line)
            if not p:
                continue
            key, label, unit, val = p
            sig = (key, label)
            if sig not in order:
                order[sig] = len(out)
                out.append([key, label, unit, []])
            entry = out[order[sig]]
            # 等级可能跳级（数据缺失），用最近的已存值补齐
            while len(entry[3]) < i:
                entry[3].append(entry[3][-1] if entry[3] else 0)
            entry[3].append(round(val, 3))
    texts = []
    for ls in levels:
        texts.append(' / '.join(ls.get('stats') or []))
    return out, texts


def weapon_kind(slot):
    return {'Melee': 'melee', 'Primary': 'primary', 'Secondary': 'secondary'}.get(slot)


def main():
    frames_raw = [w for w in load('Warframes.json') if w.get('type') == 'Warframe']
    misc = load('Misc.json')
    mods_raw = load('Mods.json')

    exalted = {}
    for m in misc:
        if m.get('type') != 'Exalted Weapon':
            continue
        slot = m.get('exaltedSlot')
        if slot not in SLOTS:
            continue
        if m['name'] in STAT_STICK:
            continue
        exalted[m['uniqueName']] = m

    # 战甲 → 显赫武器
    frames = {}
    for w in frames_raw:
        picks = []
        for u in w.get('exalted') or []:
            if u in exalted:
                picks.append(exalted[u]['name'])
        if picks:
            frames[w['name']] = picks

    # DE 导出里野火充能（Hildryn 的显赫副手）damage 全空 / totalDamage = 0，
    # 数值取自用户提供的游戏内武器卡片（未蓄力 500 / 蓄力 1500，100% 电击）。
    BALEFIRE_FILL = {
        'Balefire Charger': {'total': 500, 'dmg': {'electricity': 500}, 'rng': 8, 'projspeed': 80},
        'Balefire Charger Prime': {'total': 500, 'dmg': {'electricity': 500}, 'rng': 8, 'projspeed': 80},
    }

    weapons = []
    for u, m in exalted.items():
        dmg = m.get('damage') or {}
        base = {k: round(v, 2) for k, v in dmg.items() if k != 'total' and v}
        weapons.append({
            'n': m['name'],
            'u': u,
            's': weapon_kind(m['exaltedSlot']),          # melee / primary / secondary
            'slot': m['exaltedSlot'],
            'pol': [p for p in (m.get('polarities') or []) if p in POLS],
            'stance': m.get('stancePolarity') if m.get('stancePolarity') in POLS else None,
            'dmg': base,
            'total': round(dmg.get('total') or 0, 2),
            'cc': round((m.get('criticalChance') or 0) * 100, 2),
            'cd': round(m.get('criticalMultiplier') or 1, 2),
            'sc': round((m.get('procChance') or 0) * 100, 2),
            'ms': round(m.get('multishot') or 1, 2),
            'fr': round(m.get('fireRate') or 1, 3),
            'mag': m.get('magazineSize'),
            'reload': m.get('reloadTime'),
            'rng': round(m.get('range') or 0, 2) or None,
            'combo': m.get('comboDuration'),
            'stn': STANCE_NAME.get(m['name']),
        })
        fill = BALEFIRE_FILL.get(m['name'])
        if fill and not weapons[-1]['total']:
            weapons[-1].update({
                'dmg': fill['dmg'], 'total': fill['total'],
                'rng': fill.get('rng'), 'projspeed': fill.get('projspeed'),
                'src': '用户提供：游戏内武器卡片',
            })
    weapons.sort(key=lambda x: (x['slot'], x['n']))

    fam_of_type = {
        'Melee Mod': 'melee', 'Stance Mod': 'stance',
        'Primary Mod': 'primary', 'Shotgun Mod': 'primary',
        'Secondary Mod': 'secondary',
    }
    best = {}
    for m in mods_raw:
        fam = fam_of_type.get(m.get('type'))
        if not fam:
            continue
        bad = bool(BAD_VARIANT.search(m.get('uniqueName', '')))
        score = (0 if bad else 1, len(m.get('levelStats') or []))
        if m['name'] not in best or score > best[m['name']][0]:
            best[m['name']] = (score, m, fam)

    wmods = []
    for name, (_, m, fam) in best.items():
        stats, texts = parse_stats(m)
        if not stats and not texts:
            continue
        wmods.append({
            'n': m['name'],
            'u': m.get('uniqueName'),
            'p': m.get('polarity') if m.get('polarity') in POLS else None,
            'd': abs(m.get('baseDrain') or 0),
            'r': m.get('fusionLimit', 0),
            'f': fam,
            'k': m.get('compatName'),
            'ry': m.get('rarity'),
            's': stats,
            't': texts,
        })
        if m.get('modSet'):
            wmods[-1]['set'] = m['modSet'].rstrip('/').split('/')[-1].replace('SetMod', '')
            sv = m.get('modSetValues')
            if sv:
                wmods[-1]['sv'] = [round(v, 3) for v in sv]
    wmods.sort(key=lambda x: (x['f'], x['n']))

    payload = {
        'meta': {
            'source': 'WFCD/warframe-items（Misc.json 显赫武器 + Mods.json 武器 mod）',
            'built': '2026-11-26',
            'weapons': len(weapons),
            'mods': len(wmods),
        },
        'frames': frames,
        'weapons': weapons,
        'mods': wmods,
    }

    js = 'window.WF_WDATA=' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n'
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(js)
    print('frames with exalted', len(frames), 'weapons', len(weapons), 'mods', len(wmods),
          'bytes', len(js.encode('utf-8')))


if __name__ == '__main__':
    main()
