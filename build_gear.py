# -*- coding: utf-8 -*-
"""生成 gdata.js —— 主手 / 副手 / 近战武器的配卡数据。

输入  raw/Primary.json raw/Secondary.json raw/Melee.json raw/Mods.json
      raw/ExportWeapons_zh.json（官方简中名）
输出  gdata.js
      window.WF_GDATA = { meta, weapons:[...], mods:[...] }

武器条目：
  { n 中文名, en 英文名, u uniqueName, s 槽 kind(primary|secondary|melee),
    cat 类别(Rifle/Shotgun/Bow/Sniper/Launcher/Pistol/Dual Pistols/Throwing/Melee),
    pol:[...], sp 架势极性(仅近战), dmg{}, total, cc, cd, sc, ms, fr, mag, reload, rng, combo }

MOD 条目：
  { n 中文名, en, u, p 极性, d 基础消耗, r 满级, c 'mod'|'stance'|'augment',
    f:[可装武器类别...]（'rifle','bow','sniper','shotgun','launcher','pistol','primary','melee'）,
    w 专属武器名（augment 时）, s:[[key,label,unit,[vals]]], t:[满级文本行] }
"""
import io
import json
import os
import re
import sys

RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gdata.js')

KIND_OF = {
    'Primary': 'primary',
    'Secondary': 'secondary',
    'Melee': 'melee',
}

# 武器 type -> 允许的 mod 家族
WEAPON_FAMILY = {
    'Rifle': ['rifle'],
    'Launcher': ['rifle'],
    'Shotgun': ['shotgun'],
    'Bow': ['bow', 'rifle'],
    'Sniper': ['sniper', 'rifle'],
    'Pistol': ['pistol'],
    'Dual Pistols': ['pistol'],
    'Throwing': ['pistol'],
    'Melee': ['melee'],
}

# mod compatName -> 家族
COMPAT_FAMILY = {
    'Rifle': ['rifle'],
    'Assault Rifle': ['rifle'],
    'Rifle (No Aoe)': ['rifle'],
    'Shotgun': ['shotgun'],
    'Bow': ['bow'],
    'Sniper': ['sniper'],
    'Pistol': ['pistol'],
    'Pistol (No Aoe)': ['pistol'],
    'Melee': ['melee'],
    'Thrown Melee': ['melee'],
    'PRIMARY': ['primary'],
    'Tome': ['pistol'],
}
SKIP_COMPAT = {'Archgun', 'Archmelee', 'Arch-Gun', 'Arch-Melee', 'Necramech', 'Railjack'}

STAT_KEYS = {
    'Damage': 'dmg',
    'Melee Damage': 'dmg',
    'Impact Damage': 'dmg_impact',
    'Puncture Damage': 'dmg_puncture',
    'Slash Damage': 'dmg_slash',
    'Heat Damage': 'dmg_heat',
    'Cold Damage': 'dmg_cold',
    'Electricity Damage': 'dmg_electricity',
    'Toxin Damage': 'dmg_toxin',
    'Blast Damage': 'dmg_blast',
    'Radiation Damage': 'dmg_radiation',
    'Gas Damage': 'dmg_gas',
    'Magnetic Damage': 'dmg_magnetic',
    'Viral Damage': 'dmg_viral',
    'Corrosive Damage': 'dmg_corrosive',
    'Critical Chance': 'crit',
    'Critical Damage': 'critdmg',
    'Status Chance': 'status',
    'Multishot': 'ms',
    'Fire Rate': 'firerate',
    'Attack Speed': 'atkspd',
    'Magazine Capacity': 'mag',
    'Reload Speed': 'reload',
    'Punch Through': 'punch',
    'Range': 'range',
    'Combo Duration': 'combo',
    'Projectile Speed': 'projspeed',
}

ELEMENTS = {
    'Impact': 'impact', 'Puncture': 'puncture', 'Slash': 'slash',
    'Heat': 'heat', 'Cold': 'cold', 'Electricity': 'electricity',
    'Toxin': 'toxin', 'Blast': 'blast', 'Radiation': 'radiation',
    'Gas': 'gas', 'Magnetic': 'magnetic', 'Viral': 'viral',
    'Corrosive': 'corrosive',
}

TAG_RE = re.compile(r'<[^<>]{1,48}>')
VALUE_RE = re.compile(r'^([+-]?\d+(?:\.\d+)?)\s*(%?)\s*(.*)$')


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
    data = load('ExportWeapons_zh.json')
    arr = data.get('ExportWeapons') or next(
        (v for v in data.values() if isinstance(v, list)), [])
    out = {}
    for e in arr:
        u = e.get('uniqueName')
        nm = clean(e.get('name'))
        if u and nm:
            out[u] = nm
    return out


def short_name(en):
    return en



# 近战武器子类（架势按子类筛选）：官方数据没有子类字段，
# 这里用 uniqueName 路径 + 英文名关键词推断，覆盖全部 28 种架势类别。
STANCE_HINTS = [
    ('Sword And Shield', ['swordshield', 'swordandshield', 'silva', 'ackbrant', 'cobra&crane', 'cobracrane']),
    ('Blade And Whip', ['bladeandwhip', 'mios', 'jatk', 'lacera']),
    ('Two-Handed Nikana', ['twohandednikana', 'tatsu', 'pennant', '2h nikana']),
    ('Dual Nikanas', ['dualnikana', 'nami solo', 'nami']),
    ('Nikanas', ['nikana']),
    ('Dual Swords', ['dualsword', 'dual sword', 'nami skyla', 'dark split-sword', 'twin basolk']),
    ('Dual Daggers', ['dualdagger', 'dual dagger', 'fangs', 'ceramic dagger']),
    ('Daggers', ['dagger', 'dark dagger', 'sheev', 'kullervo']),
    ('Claws', ['claws', 'claw']),
    ('Fists', ['fist', 'gauntlet']),
    ('Sparring', ['sparring', 'obex', 'kogake', 'hirudo']),
    ('Hammers', ['hammer', 'fragor', 'jat kittag', 'sibear', 'argh']),
    ('Heavy Blade', ['heavyblade', 'heavy blade', 'gram', 'galatine', 'war ']),
    ('Heavy Scythe', ['heavyscythe', 'heavy scythe', 'hate', 'caustacyst']),
    ('Scythes', ['scythe', 'reaper', 'ether reaper']),
    ('Polearms', ['polearm', 'orthos', 'glaive? pole']),
    ('Staves', ['staff', 'bo ', 'amphis', 'tonbo', 'tipedo']),
    ('Machetes', ['machete', 'prova', 'kama', 'cleaver']),
    ('Rapiers', ['rapier', 'destreza', 'endura']),
    ('Gunblade', ['gunblade', 'redeemer', 'sarpa', 'stropha']),
    ('Glaives', ['glaive', 'kestrel', 'halikar', 'cerata']),
    ('Nunchaku', ['nunchaku', 'shaku', 'ninkondi']),
    ('Tonfas', ['tonfa', 'kronen', 'ohma', 'boltace']),
    ('Warfans', ['warfan', 'gunsen', 'quassus']),
    ('Whips', ['whip', 'secura lecta', 'atarax', 'lecta']),
    ('Assault Saw', ['assaultsaw', 'assault saw', 'ghoulsaw']),
    ('Bayonet', ['bayonet']),
    ('Swords', ['sword', 'skana', 'prisma skana', 'dakra', 'pangolin', 'nami solo?']),
]


# 官方 wiki 武器页的 [[Category:X]] 补齐（fill_stance2.py 生成），比关键词法可靠
STANCE_FILL = {}
_stance_path = os.path.join(RAW, 'stance_fill.json')
if os.path.exists(_stance_path):
    import json as _json
    try:
        STANCE_FILL = {k: v for k, v in _json.load(open(_stance_path, encoding='utf-8')).items()
                       if isinstance(v, str)}
    except Exception:
        STANCE_FILL = {}


def stance_family(w):
    hay = ((w.get('uniqueName') or '') + ' ' + (w.get('name') or '')).lower()
    for fam, keys in STANCE_HINTS:
        for k in keys:
            if k in hay:
                return fam
    return None


def weapon_entry(w, kind, cnmap):
    typ = w.get('type') or ''
    fam = WEAPON_FAMILY.get(typ)
    if not fam:
        return None
    d = w.get('damage') or {}
    dmg = {}
    for k, v in d.items():
        if k in ('total', 'cinematic', 'shieldDrain', 'healthDrain',
                 'energyDrain', 'true'):
            continue
        if isinstance(v, (int, float)) and v:
            dmg[k] = round(float(v), 3)
    pol = [p for p in (w.get('polarities') or []) if p]
    entry = {
        'n': cnmap.get(w.get('uniqueName')) or w.get('name'),
        'en': w.get('name'),
        'u': w.get('uniqueName'),
        's': kind,
        'cat': typ,
        'pol': pol,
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
        'combo': w.get('comboDuration'),
        'mr': w.get('masteryReq') or 0,
        'f': fam,
    }
    if kind == 'melee':
        entry['sp'] = (w.get('stancePolarity') or '').lower() or None
        stf = STANCE_FILL.get(w.get('name') or '') or stance_family(w)
        if stf:
            entry['stf'] = stf
    return entry


def parse_line(line):
    """把 '+165% 近战伤害' 这类中文数值行拆成 [key, label, unit, [vals]]。"""
    t = clean(line)
    if not t:
        return None
    m = VALUE_RE.match(t)
    if not m:
        return None
    unit = m.group(2)
    label = m.group(3).strip()
    key = None
    # 中文标签 → key
    for cn, k in (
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
    ):
        if cn in label:
            key = k
            break
    return [key, label, unit, [float(m.group(1))]]


def mod_entry(m, cnmap, zh):
    typ = m.get('type') or ''
    compat = m.get('compatName')
    if typ in ('Arch-Gun Mod', 'Arch-Melee Mod', 'Railjack Mod', 'Railjack Ability'):
        return None
    is_stance = typ == 'Stance Mod'
    if not is_stance and typ not in ('Primary Mod', 'Secondary Mod',
                                     'Melee Mod', 'Shotgun Mod'):
        return None
    # 家族
    if is_stance:
        fam = ['melee']
        cat = 'stance'
        owner = None
    elif compat in SKIP_COMPAT:
        return None
    elif compat in COMPAT_FAMILY:
        fam = COMPAT_FAMILY[compat]
        cat = 'mod'
        owner = None
    elif typ == 'Primary Mod':
        fam, cat = ['rifle'], 'augment'
        owner = compat
    elif typ == 'Secondary Mod':
        fam, cat = ['pistol'], 'augment'
        owner = compat
    elif typ == 'Melee Mod':
        fam, cat = ['melee'], 'augment'
        owner = compat
    else:
        return None

    src = zh.get(m.get('uniqueName')) or {}
    lv = src.get('levelStats') or []
    stats = {}
    lines = []
    for row in lv:
        for st in (row.get('stats') or []):
            parsed = parse_line(st)
            if not parsed:
                lines.append(clean(st))
                continue
            lines.append(clean(st))
            key, label, unit, vals = parsed
            if key is None:
                continue
            if key not in stats:
                stats[key] = [key, label, unit, []]
            stats[key][3].append(vals[0])
    for key, item in stats.items():
        vals = item[3]
        # 补齐到满级长度（缺级用上一级值）
        n = max(1, len(lv))
        while len(vals) < n:
            vals.append(vals[-1] if vals else 0)
    s = [stats[k] for k in stats]

    entry = {
        'n': (zh.get(m.get('uniqueName')) or {}).get('n') or m.get('name'),
        'en': m.get('name'),
        'u': m.get('uniqueName'),
        'p': (m.get('polarity') or '').lower() or None,
        'd': m.get('baseDrain') or 0,
        'r': m.get('fusionLimit') or 0,
        'c': cat,
        'f': fam,
        'x': 1 if m.get('isUtility') else 0,
        'ry': m.get('rarity'),
        'k': compat,
        's': s,
        't': lines,
    }
    if owner:
        entry['w'] = owner
    return entry


def mod_zh_index():
    """uniqueName -> 官方简中条目（名称、描述、每级数值行）。"""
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


BAD_VARIANT = ('/Beginner/', '/Intermediate/', '/Expert/')


def dedupe(mods):
    """同名 mod 去重：优先不带 Beginner/Intermediate/Expert 变体的，其次等级更多的。"""
    best = {}
    for m in mods:
        u = m.get('u') or ''
        key = (m['n'], tuple(m['f']))
        score = (0 if any(b in u for b in BAD_VARIANT) else 1, len(m.get('t') or []))
        cur = best.get(key)
        if cur is None or score > cur[0]:
            best[key] = (score, m)
    return [v[1] for v in best.values()]


def main():
    cnw = cn_weapon_map()
    weapons = []
    for fn, kind in (('Primary.json', 'primary'),
                     ('Secondary.json', 'secondary'),
                     ('Melee.json', 'melee')):
        for w in load(fn):
            if w.get('type') == 'Zaw Component':
                continue
            e = weapon_entry(w, kind, cnw)
            if e:
                weapons.append(e)
    weapons.sort(key=lambda x: (x['s'], x['cat'], x['n']))

    zh = mod_zh_index()
    mods = []
    for m in load('Mods.json'):
        e = mod_entry(m, {}, zh)
        if e:
            mods.append(e)
    mods = dedupe(mods)
    mods.sort(key=lambda x: x['n'])

    payload = {
        'meta': {
            'source': 'WFCD/warframe-items + DE PublicExport(zh)',
            'weapons': len(weapons),
            'mods': len(mods),
        },
        'weapons': weapons,
        'mods': mods,
    }
    with io.open(OUT, 'w', encoding='utf-8') as f:
        f.write('window.WF_GDATA = ')
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print('weapons', len(weapons), 'mods', len(mods), 'bytes', os.path.getsize(OUT))
    for k in ('primary', 'secondary', 'melee'):
        print(k, sum(1 for w in weapons if w['s'] == k))
    for c in ('mod', 'stance', 'augment'):
        print(c, sum(1 for m in mods if m['c'] == c))


if __name__ == '__main__':
    sys.exit(main())
