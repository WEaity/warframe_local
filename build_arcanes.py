# -*- coding: utf-8 -*-
"""
生成 adata.js：赋能（Arcane）数据

- 英文/类型/等级文本来自 WFCD Arcanes.json
- 官方简中名与每级文本来自 raw/ExportRelicArcane_zh.json（DE 公开导出，按 uniqueName 对齐）
- 主体（slot）映射：
    Warframe Arcane  -> frame
    Primary Arcane   -> primary
    Secondary Arcane -> secondary
    Melee Arcane     -> melee
    Zaw Arcane       -> melee      （Zaw 是近战）
    Kitgun Arcane    -> secondary  （组合枪是副手）
    Operator / Amp   -> 不收录（本项目没有指挥官）
- 静态效果：末级文本里以 + 开头、且不含「时 / 几率 / 秒 / 层」的行，解析成面板词条
"""
import io
import json
import re

SRC_EN = 'raw/Arcanes.json'
SRC_ZH = 'raw/ExportRelicArcane_zh.json'
OUT = 'adata.js'

SLOT = {
    'Warframe Arcane': 'frame',
    'Primary Arcane': 'primary',
    'Secondary Arcane': 'secondary',
    'Melee Arcane': 'melee',
    'Zaw Arcane': 'melee',
    'Kitgun Arcane': 'secondary',
}

# 文本标签 -> 面板键（与 engine.js / wengine.js 的词条键保持一致）
_LABEL = [
    ('技能持续时间', 'dur'), ('技能持续时间', 'dur'), ('技能强度', 'str'), ('技能范围', 'rng'),
    ('技能效率', 'eff'), ('技能持续', 'dur'), ('连击持续时间', 'combo'), ('连击时间', 'combo'),
    ('护盾容量', 'shield'), ('最大能量', 'energy'), ('能量上限', 'energy'), ('能量恢复率', 'energy'),
    ('生命值', 'hp'), ('最大生命', 'hp'), ('护甲', 'armor'), ('护盾', 'shield'),
    ('冲刺速度', 'sprint'), ('跑酷速度', 'sprint'), ('施法速度', 'cast'),
    ('暴击几率', 'crit'), ('暴击倍率', 'critdmg'), ('触发几率', 'status'),
    ('多重射击', 'ms'), ('攻击速度', 'atkspd'), ('射速', 'firerate'), ('装填速度', 'reload'),
    ('弹匣容量', 'mag'), ('穿透', 'punch'), ('伤害', 'dmg'),
]
LABEL = sorted(_LABEL, key=lambda x: -len(x[0]))
COND = ('时：', '几率', '层', '每', '击杀', '命中', '受到', '时，')


def load_json(path):
    return json.load(io.open(path, encoding='utf-8'))


def zh_map():
    d = load_json(SRC_ZH)
    out = {}
    for v in d.values():
        if not isinstance(v, list):
            continue
        for e in v:
            u = e.get('uniqueName')
            if u and 'CosmeticEnhancers' in u:
                stats = []
                for lv in (e.get('levelStats') or []):
                    stats.append(lv.get('stats') or [])
                out[u] = (e.get('name'), stats)
    return out


def clean(t):
    t = re.sub(r'<[^<>]{1,48}>', '', t or '')
    return t.replace('\r\n', '\n').replace('\r', '\n').strip()


def statics(lines):
    """从末级文本里挑出「无条件的面板加成」"""
    out = []
    for line in lines:
        line = clean(line)
        if not line.startswith('+'):
            continue
        if any(k in line for k in COND):
            continue
        m = re.match(r'^\+([\d.]+)\s*(%?)\s*(.+)$', line)
        if not m:
            continue
        val = float(m.group(1))
        if m.group(2) == '%':
            pct = True
        else:
            pct = False
        label = m.group(3).strip()
        key = None
        for cn, k in LABEL:
            if cn in label:
                key = k
                break
        if not key:
            continue
        out.append([key, label, '%' if pct else '', [val, val]])
    return out




def flat(lines):
    out = []
    for x in (lines or []):
        for part in clean(x).split('\n'):
            part = part.strip()
            if part and part not in out:
                out.append(part)
    return out

def parse_num(t):
    return float(t.replace(',', ''))


def cond_stats(lines):
    """解析条件/常驻加成：返回 [key, label, unit, value, trigger, tail]

    key 为面板字段名（找不到时 None，只作文本展示）；label 是干净的中文名；
    trigger 是触发条件（常驻为空）；tail 是「持续 N 秒 / 叠加到 N 层」这类附注。
    """
    out = []
    trig = ''
    for raw in lines:
        line = clean(raw).strip()
        if not line:
            continue
        if not line.startswith('+'):
            if line.endswith(':') or line.endswith('：'):
                trig = line.rstrip(':：').strip()
            continue
        m = re.match(r'^\+([\d,]+(?:\.\d+)?)\s*(%?)\s*(.+)$', line)
        if not m:
            continue
        val = parse_num(m.group(1))
        unit = '%' if m.group(2) else ''
        rest = m.group(3).strip()

        tails = re.findall(r'(持续\s*[\d.]+\s*秒|最多叠加到\s*[\d.]+\s*(?:层|%))', rest)
        tail = ' / '.join(tails)
        for t in tails:
            rest = rest.replace(t, '')

        key = None
        label = ''
        for cn, k in LABEL:
            if cn in rest:
                key = k
                label = cn
                rest = rest.replace(cn, '')
                break

        rest = rest.split('和')[0]
        note = rest.strip(' ，,。、/()（）。')
        if len(note) <= 2:
            note = ''
        if key is None:
            text = (clean(raw).strip().lstrip('+'))
            text = re.sub(r'^[\d,.]+\s*%?\s*', '', text).strip()
            out.append([None, text, unit, val, trig, tail])
        else:
            full = label + (('·' + note) if note else '')
            out.append([key, full, unit, val, trig, tail])
    return out


BATTERY_RE = re.compile(r'每点护甲可获得\s*([\d.]+)\s*最大能量')
CAP_RE = re.compile(r'最高可达\s*(\d+)\s*能量')


def battery(lines):
    """赋能·电池这类「按护甲换算」的常驻加成：返回 {rate, cap} 或 None"""
    for line in lines or []:
        t = clean(line)
        m = BATTERY_RE.search(t)
        if m:
            cap = CAP_RE.search(t)
            return {'rate': float(m.group(1)), 'cap': int(cap.group(1)) if cap else 1000}
    return None


def main():
    en = load_json(SRC_EN)
    zh = zh_map()
    arcanes = []
    for a in en:
        t = a.get('type')
        slot = SLOT.get(t)
        if not slot:
            continue
        u = a.get('uniqueName')
        cn = zh.get(u)
        name = cn[0] if cn and cn[0] else a.get('name')
        stats = cn[1] if cn and cn[1] else [lv.get('stats') or [] for lv in (a.get('levelStats') or [])]
        lines = flat(stats[-1] if stats else [])
        sl = [flat(x) for x in stats]
        stl = [statics(x) for x in stats]
        csl = [cond_stats(flat(x)) for x in stats]
        entry = {
            'n': name,
            'en': a.get('name'),
            'u': u,
            't': slot,
            'ry': a.get('rarity'),
            'r': max(0, len(stats) - 1),
            's': lines,
            'st': statics(stats[-1] if stats else []),
            'sl': sl,
            'dyn': battery(sl[-1] if sl else []),
            'dynl': [battery(x) for x in sl],
            'stl': stl,
            'cs': cond_stats(lines),
            'csl': csl,
        }
        arcanes.append(entry)
    # 去重：同一「中文名 + 主体类型」只保留最完整的一条
    # （Arcane Steadfast 这类在导出里会有 NoCostCastChanceAbilityNListener 变体，
    #   它们的 levelStats 为空、rank 为 0，属于重复条目）
    def score(e):
        return (1 if e['s'] else 0, e['r'], 0 if 'Listener' in (e['u'] or '') else 1,
                -len(e['u'] or ''))

    best = {}
    for e in arcanes:
        k = (e['n'], e['t'])
        if k not in best or score(e) > score(best[k]):
            best[k] = e
    dropped = len(arcanes) - len(best)
    arcanes = list(best.values())

    # 2026-11-29 用户决定：带触发条件的赋能「本就只显示效果、不做计算」，
    # 因此全部保留在数据里，仅由面板按「可换算」与否决定是否参与计算。
    # （如需只保留可换算的 31 条，把 DROP_TEXT_ONLY 设为 True 重跑）
    DROP_TEXT_ONLY = False
    if DROP_TEXT_ONLY:
        kept = []
        for e in arcanes:
            has_static = bool(e['st'])
            has_cond = bool(e['cs'])
            has_dyn = bool((e['dyn'] or {}).get('rate'))
            # 「赋能·坚韧」这类由 app.js 的 applyPersistence() 按文本特判计算，保留
            special = any('移除所有护盾' in x for x in (e['s'] or []))
            if has_static or has_cond or has_dyn or special:
                kept.append(e)
        print('drop text-only arcanes:', len(arcanes) - len(kept))
        arcanes = kept

    arcanes.sort(key=lambda x: (x['t'], x['n']))
    payload = {
        'meta': {
            'source': 'WFCD/warframe-items Arcanes.json + DE PublicExport(zh) ExportRelicArcane_zh.json',
            'count': len(arcanes),
        },
        'arcanes': arcanes,
    }
    with io.open(OUT, 'w', encoding='utf-8') as f:
        f.write('window.WF_ADATA = ')
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    from collections import Counter
    print('arcanes', len(arcanes), Counter(a['t'] for a in arcanes).most_common())
    print('dropped duplicates', dropped)
    print('static', sum(1 for a in arcanes if a['st']), 'bytes', len(io.open(OUT, encoding='utf-8').read()))


if __name__ == '__main__':
    main()
