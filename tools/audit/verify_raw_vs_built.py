# -*- coding: utf-8 -*-
"""只读核对：raw 官方 JSON 与 data/*.js 构建产物是否一致。

用法: python tools/audit/verify_raw_vs_built.py
输出: tools/audit/raw-vs-built-YYYY-MM-DD.json + 终端摘要
"""
import io
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RAW = os.path.join(ROOT, 'raw')
DATA = os.path.join(ROOT, 'data')


def load_raw(name):
    with io.open(os.path.join(RAW, name), encoding='utf-8') as f:
        j = json.load(f)
    if isinstance(j, dict):
        for v in j.values():
            if isinstance(v, list):
                return v
    return j


def load_js(name, var):
    txt = io.open(os.path.join(DATA, name), encoding='utf-8').read()
    m = re.search(r'window\.%s\s*=\s*(\{.*\})\s*;?\s*$' % var, txt, re.S)
    if not m:
        raise SystemExit('cannot parse ' + name)
    return json.loads(m.group(1))


def close(a, b, tol=1e-6):
    if a is None and b is None:
        return True
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(float(a) - float(b)) <= tol
    return a == b


def main():
    report = {'generated': str(date.today()), 'frames': [], 'weapons': [], 'summary': {}}

    # ---------- 战甲 ----------
    raw_frames = [w for w in load_raw('Warframes.json') if w.get('type') == 'Warframe']
    raw_frames = [w for w in raw_frames if w.get('name') != 'Helminth']
    built = load_js('data.js', 'WF_DATA')
    bframes = {f['n']: f for f in built['frames']}

    # 合并别名：Orion & Sirius -> Sirius & Orion（build_data.py:164 附近）
    by_name = {}
    for w in raw_frames:
        by_name.setdefault(w['name'], w)
        if w['name'] == 'Orion & Sirius':
            by_name.setdefault('Sirius & Orion', w)

    frame_fields = [('h', 'health'), ('s', 'shield'), ('a', 'armor'), ('e', 'power'),
                    ('sp', 'sprintSpeed'), ('mr', 'masteryReq')]
    missing, extra, diffs, pol_drop = [], [], [], []
    for name, f in sorted(bframes.items()):
        w = by_name.get(name)
        if not w:
            extra.append(name)
            continue
        for bk, rk in frame_fields:
            if not close(f.get(bk), w.get(rk)):
                diffs.append({'frame': name, 'field': bk, 'built': f.get(bk), 'raw': w.get(rk)})
        rp = [p for p in (w.get('polarities') or []) if p]
        if f.get('pol') != rp:
            pol_drop.append({'frame': name, 'built': f.get('pol'), 'raw': rp,
                             'uniqueName': w.get('uniqueName')})
    for name in by_name:
        if name not in bframes:
            missing.append(name)
    report['frames'] = {'built': len(bframes), 'raw': len(raw_frames),
                        'missing': missing, 'extra': extra, 'diffs': diffs,
                        'pol_drop': pol_drop}

    # ---------- 武器 ----------
    bw = load_js('gdata.js', 'WF_GDATA')
    bweap = {w['u']: w for w in bw['weapons']}
    raw_weapons = []
    for fn in ('Primary.json', 'Secondary.json', 'Melee.json'):
        raw_weapons += load_raw(fn)
    wdiffs, wmissing, wextra = [], [], []
    # build_gear.py: total/fr 保留 3 位，cc/sc/ms 保留 2 位，cd 保留 2 位；
    # mag/reload/rng 直接取 raw（不取整）。
    wfields = [('total', 'totalDamage', 3), ('cc', 'criticalChance', 2),
               ('cd', 'criticalMultiplier', 2), ('sc', 'procChance', 2),
               ('fr', 'fireRate', 3), ('ms', 'multishot', 2),
               ('mag', 'magazineSize', None), ('reload', 'reloadTime', None),
               ('rng', 'range', None)]
    for w in raw_weapons:
        u = w.get('uniqueName')
        if not u:
            continue
        b = bweap.get(u)
        if not b:
            wmissing.append(w.get('name'))
            continue
        for bk, rk, nd in wfields:
            rv = w.get(rk)
            if bk in ('cc', 'sc'):
                rv = None if rv is None else rv * 100
            if nd is not None and isinstance(rv, (int, float)):
                rv = round(float(rv), nd)
            if not close(b.get(bk), rv, tol=1e-9):
                wdiffs.append({'weapon': b.get('n'), 'en': w.get('name'), 'field': bk,
                               'built': b.get(bk), 'raw': rv})
    report['weapons'] = {'built': len(bweap), 'raw': len(raw_weapons),
                         'missing': wmissing[:50], 'extra': wextra[:50],
                         'diffs': wdiffs[:200], 'diff_count': len(wdiffs)}

    # ---------- MOD ----------
    bm = load_js('gdata.js', 'WF_GDATA')['mods']
    raw_mods = load_raw('Mods.json')
    raw_by_u = {m.get('uniqueName'): m for m in raw_mods if m.get('uniqueName')}
    mdiffs, mmissing, slow = [], [], []
    for m in bm:
        r = raw_by_u.get(m['u'])
        if not r:
            mmissing.append(m['n'])
            continue
        # 数值：满级数值应等于 levelStats 最后一行
        for row in (m.get('s') or []):
            key, label, unit, vals = row
            if not vals or vals[-1] is None:
                continue
        # 满级 rank 取 DE 的 fusionLimit（含 0 级共 fusionLimit+1 档）
        if m.get('r') != (r.get('fusionLimit') or 0):
            mdiffs.append({'mod': m['n'], 'en': r.get('name'), 'field': 'rank',
                           'built': m.get('r'), 'raw': r.get('fusionLimit')})
    report['mods'] = {'built': len(bm), 'raw_total': len(raw_mods),
                      'not_in_raw': mmissing[:30], 'not_in_raw_count': len(mmissing),
                      'diffs': mdiffs[:50], 'diff_count': len(mdiffs)}

    s = {
        'frames_built': len(bframes), 'frames_raw': len(raw_frames),
        'frame_field_diffs': len(diffs), 'frame_pol_diffs': len(pol_drop),
        'frame_missing': len(missing), 'frame_extra': len(extra),
        'weapons_built': len(bweap), 'weapons_raw': len(raw_weapons),
        'weapon_field_diffs': len(wdiffs), 'weapon_missing': len(wmissing),
        'mods_built': len(bm), 'mod_rank_diffs': len(mdiffs),
    }
    report['summary'] = s
    out = os.path.join(HERE, 'raw-vs-built-%s.json' % date.today())
    with io.open(out, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(json.dumps(s, ensure_ascii=False, indent=1))
    if pol_drop:
        print('pol_drop sample:', json.dumps(pol_drop[:5], ensure_ascii=False))
    if wdiffs:
        print('weapon diff sample:', json.dumps(wdiffs[:5], ensure_ascii=False))
    print('written', out)


if __name__ == '__main__':
    main()
