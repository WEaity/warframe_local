# -*- coding: utf-8 -*-

import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""生成 cdata.js —— 同伴 / 同伴武器 / 曲翼 / 曲翼枪械 / 曲翼近战 的配卡数据。

输入  raw/Sentinels.json raw/Pets.json raw/SentinelWeapons.json
      raw/Archwing.json raw/Arch-Gun.json raw/Arch-Melee.json
      raw/Mods.json raw/ExportWeapons_zh.json raw/ExportUpgrades_zh.json
输出  cdata.js    window.WF_CDATA = { meta, units:[...], mods:[...] }

units 条目：
  { n 中文名, en, u, s 板块(companion|compweapon|archwing|archgun|archmelee),
    cat 类别, pol:[...], slots 槽位数, dmg{}, total, cc, cd, sc, ms, fr, mr }
mods 条目与 gdata 一致，额外 f 字段为可用板块：
  ['companion'] / ['compweapon'] / ['archwing'] / ['archgun'] / ['archmelee']
"""
import io
import json
import os
import re
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_parse as LP

RAW = _RAW
OUT = os.path.join(_APP, 'cdata.js')

TAG_RE = re.compile(r'<[^<>]{1,48}>')
VALUE_RE = re.compile(r'^([+-]?\d+(?:\.\d+)?)\s*(%?)\s*(.*)$')

STAT_KEYS = [
    # 本体属性（同伴 / 曲翼）：必须排在「伤害」之前，也不能被「每秒恢复生命」误命中
    ('最大生命', 'hp'), ('生命值', 'hp'), ('生命上限', 'hp'), ('生命', 'hp'),
    ('护盾容量', 'shield'), ('最大护盾', 'shield'), ('护盾', 'shield'),
    ('护甲', 'armor'),
    ('最大能量', 'energy'), ('能量上限', 'energy'), ('能量', 'energy'),
    # 元素与 IPS 必须排在「伤害」之前，否则「毒素伤害」会被当成通用 +伤害
    ('冲击', 'dmg_impact'), ('穿刺', 'dmg_puncture'), ('切割', 'dmg_slash'),
    ('火焰', 'dmg_heat'), ('冰冻', 'dmg_cold'), ('电击', 'dmg_electricity'),
    ('毒素', 'dmg_toxin'), ('爆炸', 'dmg_blast'), ('辐射', 'dmg_radiation'),
    ('毒气', 'dmg_gas'), ('磁力', 'dmg_magnetic'), ('病毒', 'dmg_viral'),
    ('腐蚀', 'dmg_corrosive'),
    ('近战伤害', 'dmg'), ('伤害', 'dmg'), ('触发几率', 'status'),
    ('暴击几率', 'crit'), ('暴击伤害', 'critdmg'), ('多重射击', 'ms'),
    ('攻击速度', 'atkspd'), ('射速', 'firerate'), ('弹匣容量', 'mag'),
    ('装填速度', 'reload'), ('穿透', 'punch'), ('攻击范围', 'range'),
    ('连击时间', 'combo'), ('投射物速度', 'projspeed'),
]

# 同伴类型（用于筛 mod）
COMPANION_KIND = ('Kavat', 'Kubrow', 'Predasite', 'Vulpaphyla', 'Moa', 'Hound',
                  'Charger', 'Sentinel')


def load(name):
    with io.open(os.path.join(RAW, name), encoding='utf-8') as f:
        return json.load(f)


def clean(text):
    if not text:
        return ''
    t = TAG_RE.sub('', str(text))
    t = t.replace('&infin;', '∞')
    return re.sub(r'\|[A-Za-z_]+\|', '', t).strip()


def cn_weapon_map():
    """单位简中名：把 DE 的简中导出全部合并成 uniqueName -> 中文名。
    同伴（Pets/Sentinels）在 ExportSentinels，曲翼等在 ExportGear，
    少数武器类在 ExportWeapons；战甲语言包兜底。"""
    out = {}
    for fn in ('ExportWeapons_zh.json', 'ExportSentinels_zh.json',
               'ExportGear_zh.json', 'ExportWarframes_zh.json'):
        try:
            data = load(fn)
        except IOError:
            continue
        for val in data.values():
            if not isinstance(val, list):
                continue
            for e in val:
                if not isinstance(e, dict):
                    continue
                u, n = e.get('uniqueName'), clean(e.get('name'))
                if u and n:
                    out[u] = n
    return out


def mod_zh_index():
    data = load('ExportUpgrades_zh.json')
    arr = data.get('ExportUpgrades') or next(
        (v for v in data.values() if isinstance(v, list)), [])
    out = {}
    for e in arr:
        u = e.get('uniqueName')
        if not u:
            continue
        out[u] = {
            'n': clean(e.get('name')),
            'd': clean(' '.join(e.get('description') or [])),
            'levelStats': e.get('levelStats') or [],
        }
    return out


def parse_line(line):
    t = clean(line)
    if not t:
        return None
    m = VALUE_RE.match(t)
    if not m:
        return None
    label = m.group(3).strip()
    key = None
    for cn, k in STAT_KEYS:
        if cn in label:
            key = k
            break
    # 「护盾恢复 / 能量恢复速率 / 生命恢复延迟」这类不是上限值，不能当本体属性
    if key in ('hp', 'shield', 'energy') and any(w in label for w in ('恢复', '延迟', '速率', '再生')):
        key = None
    return [key, label, m.group(2), [float(m.group(1))]]



# 动物爪击（Beast Claws）数值：取自 wiki「Claws (Beast)」页的表格
# https://wiki.warframe.com/w/Claws_(Beast)
# 结构：英文同伴名 -> (伤害构成, 总伤害, 暴击%, 暴击倍率, 触发%)
CLAW_WIKI = {
    'Chesa Kubrow':      ({'impact': 275}, 275, 15, 1.5, 15),
    'Huras Kubrow':      ({'slash': 350}, 350, 20, 3.5, 5),
    'Raksa Kubrow':      ({'puncture': 250}, 250, 7.5, 2.5, 20),
    'Sahasa Kubrow':     ({'impact': 300}, 300, 10, 3, 5),
    'Sunika Kubrow':     ({'slash': 550}, 550, 7.5, 3.5, 7.5),
    'Helminth Charger':  ({'slash': 200, 'toxin': 50}, 250, 7.5, 2.5, 25),
    'Vizier Predasite':  ({'impact': 150, 'corrosive': 150}, 300, 5, 3, 30),
    'Pharaoh Predasite': ({'puncture': 162, 'gas': 162}, 324, 7.5, 2.5, 25),
    'Medjay Predasite':  ({'slash': 175, 'viral': 175}, 350, 10, 3, 20),
    'Adarza Kavat':      ({'puncture': 45, 'slash': 45}, 90, 30, 2.5, 5),
    'Smeeta Kavat':      ({'slash': 80}, 80, 20, 2, 7.5),
    'Vasca Kavat':       ({'slash': 110}, 110, 15, 2, 25),
    'Sly Vulpaphyla':    ({'impact': 40, 'magnetic': 40}, 80, 20, 2, 20),
    'Crescent Vulpaphyla': ({'puncture': 50, 'electricity': 50}, 100, 22.5, 2, 17.5),
    'Panzer Vulpaphyla': ({'slash': 45, 'toxin': 45}, 90, 25, 2, 12.5),
    'Venari':            ({'slash': 40}, 40, 20, 2, 20),
    'Venari Prime':      ({'slash': 55}, 55, 20, 2, 20),
}

ROBOT_WORDS = ('Moa', 'Hound', 'Sentinel')


def kt_of(name, typ):
    """机器（哨兵 / MOA / 猎犬）还是动物（库娃 / 库狛 / 感染猎犬 / 恐鸟除外）"""
    if typ == 'Sentinel' or any(w.lower() in (name or '').lower() for w in ('Moa', 'Hound')):
        return 'robot'
    return 'animal'


def wf_of(w):
    """机器同伴武器的 MOD 家族：主武器 / 近战"""
    cat = (w.get('category') or '').lower()
    if cat in ('melee', 'claws'):
        return 'melee'
    return 'primary'


def kind_of(name, typ):
    for k in COMPANION_KIND:
        if k.lower() in (name or '').lower():
            return k
    if typ == 'Sentinel':
        return 'Sentinel'
    return 'Companion'


def unit_entry(w, group, slots, cnmap, kind=None):
    d = w.get('damage') or {}
    dmg = {}
    for k, v in d.items():
        if k in ('total', 'cinematic', 'shieldDrain', 'healthDrain',
                 'energyDrain', 'true'):
            continue
        if isinstance(v, (int, float)) and v:
            dmg[k] = round(float(v), 3)
    pol = [p for p in (w.get('polarities') or []) if p]
    e = {
        'n': cnmap.get(w.get('uniqueName')) or w.get('name'),
        'en': w.get('name'),
        'u': w.get('uniqueName'),
        's': group,
        'cat': w.get('category') or w.get('type'),
        'pol': pol,
        'slots': slots,
        'mr': w.get('masteryReq') or 0,
    }
    if kind:
        e['kind'] = kind
    # 本体属性（同伴 / 曲翼的属性面板用）
    for src, dst in (('health', 'hp'), ('shield', 'sh'), ('armor', 'ar'), ('power', 'pw')):
        v = w.get(src)
        if isinstance(v, (int, float)) and v:
            e[dst] = round(float(v), 1)
    # DE 导出缺值的同伴，用官方 wiki 补（见 wiki_companion_fill 注释）
    wf = COMPANION_FILL.get(e['n']) or {}
    for dst in ('hp', 'sh', 'ar', 'pw'):
        if dst not in e and wf.get(dst) is not None:
            e[dst] = wf[dst]
            e['src_' + dst] = 'wiki'
    if dmg:
        e.update({
            'dmg': dmg,
            'total': round(float(w.get('totalDamage') or d.get('total') or 0), 3),
            'cc': round(float(w.get('criticalChance') or 0) * 100, 2),
            'cd': round(float(w.get('criticalMultiplier') or 0), 2),
            'sc': round(float(w.get('procChance') or 0) * 100, 2),
            'ms': round(float(w.get('multishot') or 1), 2),
            'fr': round(float(w.get('fireRate') or 0), 3),
            'mag': w.get('magazineSize'),
            'reload': w.get('reloadTime'),
            'rng': w.get('range'),
        })
    return e


def mod_group(m):
    typ = m.get('type') or ''
    compat = (m.get('compatName') or '').strip()
    if typ == 'Companion Mod':
        if compat == 'Claws':
            return 'compweapon'
        return 'companion'
    if typ == 'Posture Mod':
        # 兽类爪击的姿态 MOD：和近战架势一样，满级给配卡加容量
        return 'compweapon'
    if typ == 'Archwing Mod':
        return 'archwing'
    if typ == 'Arch-Gun Mod':
        return 'archgun'
    if typ == 'Arch-Melee Mod':
        return 'archmelee'
    return None


def mod_entry(m, zh):
    group = mod_group(m)
    if not group:
        return None
    src = zh.get(m.get('uniqueName')) or {}
    typ = (m.get('type') or '').strip()
    lv = src.get('levelStats') or []
    if not lv:
        lv = m.get('levelStats') or []
    stats = LP.parse_rows(lv, 'companion')
    lines = [clean(x) for x in ((lv[-1] or {}).get('stats') or [])] if lv else []
    return {
        'n': src.get('n') or m.get('name'),
        'en': m.get('name'),
        'u': m.get('uniqueName'),
        'pvp': 1 if '/PvPMods/' in (m.get('uniqueName') or '') else 0,
        'p': (m.get('polarity') or '').lower() or None,
        'd': m.get('baseDrain') or 0,
        'r': m.get('fusionLimit') or 0,
        'c': 'stance' if typ == 'Posture Mod' else 'mod',
        'f': [group],
        'x': 0,
        'ry': m.get('rarity'),
        'k': (m.get('compatName') or ''),
        's': stats,
        't': lines,
    }


BAD_VARIANT = ('/Beginner/', '/Intermediate/', '/Expert/')


def dedupe(mods):
    best = {}
    for m in mods:
        key = (m['n'], tuple(m['f']))
        score = (0 if any(b in (m.get('u') or '') for b in BAD_VARIANT) else 1,
                 len(m.get('t') or []))
        cur = best.get(key)
        if cur is None or score > cur[0]:
            best[key] = (score, m)
    return [v[1] for v in best.values()]


# 官方 wiki 补充的同伴本体属性（DE 导出缺这几只的 health/shield/armor/power）。
# 来源：https://wiki.warframe.com/w/Module:Companions/data
# 与 DE 派生数据交叉校验：31 只同伴的生命值完全一致（0 冲突）后才采用。
def wiki_companion_fill():
    import json as _json, os as _os
    p = os.path.join(_RAW, 'companion_fill.json')
    if not _os.path.exists(p):
        return {}
    try:
        data = _json.load(open(p, encoding='utf-8'))
    except Exception:
        return {}
    out = {}
    for name, row in data.items():
        if row.get('hp') is None:
            continue
        out[name] = row
    return out


COMPANION_FILL = wiki_companion_fill()


def main():
    cn = cn_weapon_map()
    zh = mod_zh_index()
    units = []

    for w in load('Sentinels.json'):
        e = unit_entry(w, 'companion', 10, cn, kind_of(w.get('name'), 'Sentinel'))
        e['kt'] = 'robot'
        units.append(e)
    for w in load('Pets.json'):
        if w.get('type') != 'Pets':
            continue
        e = unit_entry(w, 'companion', 10, cn, kind_of(w.get('name'), w.get('type')))
        e['kt'] = kt_of(w.get('name'), w.get('type'))
        units.append(e)
    # 动物的爪击数值：优先用 wiki「Claws (Beast)」表里的值，其次退回 Pets.json
    claw_per = {}
    for en_name, (dmg, total, cc, cd, sc) in CLAW_WIKI.items():
        cn_name = cn.get('/Lotus/Types/Friendly/Pets/' + en_name.replace(' ', '')) or None
        claw_per[en_name] = {
            'dmg': dmg, 'total': total, 'cc': cc, 'cd': cd, 'sc': sc,
            'src': 'wiki:Claws (Beast)',
        }
    for w in load('Pets.json'):
        if w.get('type') != 'Pets':
            continue
        nm = cn.get(w.get('uniqueName')) or w.get('name')
        d = w.get('damage') or {}
        dmg = {}
        for k, v in d.items():
            if k in ('total', 'cinematic') or not isinstance(v, (int, float)) or not v:
                continue
            dmg[k] = round(float(v), 3)
        if dmg:
            claw_per[nm] = {
                'dmg': dmg,
                'total': round(float(w.get('totalDamage') or d.get('total') or 0), 3),
                'cc': round(float(w.get('criticalChance') or 0) * 100, 2),
                'cd': round(float(w.get('criticalMultiplier') or 0), 2),
                'sc': round(float(w.get('procChance') or 0) * 100, 2),
                'fr': round(float(w.get('fireRate') or 0), 3),
            }

    # 爪击表转成「中文同伴名」为键，方便 app.js 直接查
    by_en = {}
    for w in load('Pets.json'):
        if w.get('type') == 'Pets':
            by_en[w.get('name')] = cn.get(w.get('uniqueName')) or w.get('name')
    by_en['Venari'] = '薇娜丽'
    by_en['Venari Prime'] = '薇娜丽 Prime'
    claw_cn = {}
    for en_name, per in claw_per.items():
        nm = by_en.get(en_name)
        if nm:
            claw_cn[nm] = per

    # Khora 的显赫同伴：Venari / Venari Prime（DE 导出里没有同伴条目，按战甲显赫逻辑补两个单位）
    # 极性取自官方 wiki 同伴模块 raw/wiki_companions.lua：Penjaga / Madurai / Vazarin / Naramon
    VENARI_POL = ['penjaga', 'madurai', 'vazarin', 'naramon']
    for nm, en in (('薇娜丽', 'Venari'), ('薇娜丽 Prime', 'Venari Prime')):
        u = {
            'n': nm, 'en': en, 'u': 'codex://' + en, 's': 'companion',
            'cat': 'Kavat', 'pol': list(VENARI_POL),
            'slots': 10, 'mr': 0, 'kt': 'animal', 'fixed': 1,
        }
        wf = COMPANION_FILL.get(nm) or {}
        for dst in ('hp', 'sh', 'ar', 'pw'):
            if wf.get(dst) is not None:
                u[dst] = wf[dst]
                u['src_' + dst] = 'wiki'
        units.append(u)

    # 动物的「默认武器」：利爪（用 Claws 家族的 MOD，不可更换）
    units.append({
        'n': '利爪', 'en': 'Claws', 'u': 'codex://claws', 's': 'compweapon',
        'cat': 'Melee', 'pol': [], 'slots': 8, 'mr': 0, 'wf': 'melee', 'fixed': 1,
        # 姿态槽默认极性：所有 Posture Mod 都是 penjaga，与槽位匹配 → 容量加成翻倍
        'sp': 'penjaga',
        'per': claw_cn,
    })

    # 薇娜丽的显赫利爪：架势固定为「薇娜丽的利爪」（游戏内卡面与武器同名），不可更换。
    # 固定架势恒与槽位极性匹配 → 容量 +5 × 2 = +10，与显赫近战同规则。
    for nm, en, host_en in (
        ('薇娜丽的利爪', 'Venari Claws', 'Venari'),
        ('薇娜丽的利爪 Prime', 'Venari Prime Claws', 'Venari Prime'),
    ):
        per = claw_per.get(host_en) or {}
        u = {
            'n': nm, 'en': en, 'u': 'codex://' + en.lower().replace(' ', ''), 's': 'compweapon',
            'cat': 'Melee', 'pol': [], 'slots': 8, 'mr': 0, 'wf': 'melee', 'fixed': 1,
            'fx': 1,            # 架势固定，不可更换
            'stn': nm,          # 固定架势名：与武器同名
            'stance': 'penjaga',
            'src': 'wiki:Claws (Beast)',
        }
        for k in ('dmg', 'total', 'cc', 'cd', 'sc'):
            if per.get(k) is not None:
                u[k] = per[k]
        u.setdefault('ms', 1)   # wiki 爪击表不给多重 / 攻速，按 1 计（与「利爪」同口径）
        u.setdefault('fr', 1)
        units.append(u)
    for w in load('SentinelWeapons.json'):
        e = unit_entry(w, 'compweapon', 8, cn)
        e['wf'] = wf_of(w)
        units.append(e)
    for w in load('Archwing.json'):
        units.append(unit_entry(w, 'archwing', 8, cn))
    for w in load('Arch-Gun.json'):
        units.append(unit_entry(w, 'archgun', 8, cn))
    for w in load('Arch-Melee.json'):
        units.append(unit_entry(w, 'archmelee', 8, cn))

    mods = []
    for m in load('Mods.json'):
        e = mod_entry(m, zh)
        if e:
            mods.append(e)
    mods = dedupe(mods)
    mods.sort(key=lambda x: x['n'])

    # 2026-11-29 用户决定：部件式同伴（猎犬 / 恐鸟）官方没有发布本体属性，
    # 数据里也不该以「无属性的空壳」存在，直接从 units 中移除。
    DROP_UNITS = {
        '拜拉猎犬', '铎玛猎犬', '骸克猎犬',
        '拉姆比欧恐鸟', '尼丘斯恐鸟', '欧罗若恐鸟', '帕拉恐鸟',
    }
    units = [u for u in units if u['n'] not in DROP_UNITS]

    payload = {
        'meta': {
            'source': 'WFCD/warframe-items + DE PublicExport(zh)',
            'units': len(units),
            'mods': len(mods),
        },
        'units': units,
        'mods': mods,
        # 战甲的「显赫同伴」：Khora 的 Venari（含 Prime）
        'exaltComp': {'Khora': '薇娜丽', 'Khora Prime': '薇娜丽 Prime'},
        # 显赫同伴自带的利爪（英文名取自官方 wiki 同伴模块的 AttackName）
        'exaltCompClaw': {'Khora': '薇娜丽的利爪', 'Khora Prime': '薇娜丽的利爪 Prime'},
    }
    with io.open(OUT, 'w', encoding='utf-8') as f:
        f.write('window.WF_CDATA = ')
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')

    from collections import Counter
    print('units', len(units), Counter(u['s'] for u in units).most_common())
    print('mods', len(mods), Counter(m['f'][0] for m in mods).most_common())
    print('bytes', os.path.getsize(OUT))


if __name__ == '__main__':
    main()