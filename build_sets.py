# -*- coding: utf-8 -*-
"""生成 sets.js：套装（Set Mod）联动数据。

数据来源
--------
* `raw/sets.json`   —— 从 https://wiki.warframe.com/w/Set_Mods 抓下来的表格
                       （列名 + 件数→数值），由 fetch_sets.py 生成。
* `raw/dict.zh.json` —— DE 官方简中语言包，提供官方的套装描述文案
                       （`/Lotus/Language/Upgrades/Warframe*SetDesc` 等，
                        占位符 |STAT1| / |STAT2| … 由件数表格填充）。
* `zh.js`           —— mod 简中名，用于取套装的中文前缀（如 Augur → 预言）。

输出
----
`sets.js`：`window.WF_SETS = { 英文套装名: {cn, n, tpl, vals, cols, mult} }`
  * `n`    该套装在数据里最多几件
  * `tpl`  描述模板，`{v}` / `{v2}` … 按件数填充；`{n}` 是件数
  * `vals` 每件数对应的数值数组，下标 n-1
  * `mult` 数值型套装（Umbra / Sacrifice）的倍率数组，下标 n-2
用法见 app.js 的 renderSynergy()。
"""
import io
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')

# 语言包里的官方套装描述（英文套装名 → dict.zh 的 key）
ZH_KEYS = {
    'Umbra': 'WarframeUmbraModSetDesc',
    'Augur': 'WarframeAugurSetDesc',
    'Gladiator': 'WarframeGladiatorSetDesc',
    'Hunter': 'WarframeHunterSetDesc',
    'Vigilante': 'WarframeVigilanteSetDesc',
    'Boneblade': 'BonebladeSetDesc',
    'Amar': 'AmarSetBonus',
    'Boreal': 'BorealSetBonus',
    'Nira': 'NiraSetBonus',
    'Mecha': 'MechaModSetBonus',
    'Strain': 'StrainModSetBonus',
    'Synth': 'SynthModSetBonus',
    'Tek': 'TekModSetBonus',
    'Raptor': 'RaptorSetModPassiveDesc',
    'Spider': 'SpiderSetModPassiveDesc',
    'Sacrifice': 'WarframeUmbraModSetDesc',
}

# wiki 表格里的套装名 → 数据的套装名（build_data.py 里去掉 SetMod 后缀的写法）
WIKI_NAME = {
    "Amar's Set": 'Amar',
    "Boreal's Set": 'Boreal',
    "Nira's Set": 'Nira',
    'Augur Set': 'Augur',
    'Gladiator Set': 'Gladiator',
    'Hunter Set': 'Hunter',
    'Vigilante Set': 'Vigilante',
    'Mecha Set': 'Mecha',
    'Strain Set': 'Strain',
    'Synth Set': 'Synth',
    'Tek Set': 'Tek',
    'Sacrificial Set': 'Sacrifice',
    'Umbral Set': 'Umbra',
    'Aero Set': 'Aero',
    'Carnis Set': 'Carnis',
    'Jugulus Set': 'Jugulus',
    'Motus Set': 'Motus',
    'Proton Set': 'Proton',
    'Saxum Set': 'Saxum',
}

# 描述里的占位符 → 件数表格的列（v = 第 1 列，v2 = 第 2 列 …）
PLACEHOLDER = {
    'Amar': {'RANGE': 'v'},
    'Boreal': {'val': 'v'},
    'Nira': {'val': 'v'},
    'Synth': {'val': 'v'},
    'Mecha': {'COOLDOWN': 'v', 'DURATION': 'v2', 'RANGE': 'v3'},
    'Strain': {'COUNT': 'v', 'COOLDOWN': 'v2', 'DELAY': 'v2'},
    'Tek': {'RADIUS': 'v', 'COOLDOWN': 'v2', 'DAMAGE': 'v3'},
    'Boneblade': {'STAT1': 'v', 'STAT2': 'v2', 'STAT3': 'v3', 'STAT4': 'v4'},
}

# 数值型套装：用 mod 上的 sv（modSetValues）算倍率，描述文案自己写
MANUAL_TPL = {
    'Strain': '同伴每 {v2} 秒长出一颗包囊（最多 {v} 颗），包囊每 25 秒爆裂并生出一只蛆虫。',
    'Tek': '同伴每 {v2} 秒标记一个半径 {v} 米的区域，每秒造成 {v3} 点伤害。',
}

NUMERIC = {
    'Umbra': '组合内每张 mod 的主数值额外 +{p}%（{n} 件）',
    'Sacrifice': '组合内每张 mod 的主数值额外 +{p}%（{n} 件）',
}


def load_zh_mods():
    """zh.js 里的 mod 简中名（同一文件里还有 WF_ZH_FRAMES，所以只解第一个对象）。"""
    text = io.open(os.path.join(HERE, 'zh.js'), encoding='utf-8').read()
    start = text.index('window.WF_ZH')
    start = text.index('{', start)
    obj, _ = json.JSONDecoder().raw_decode(text[start:])
    return obj


def clean(text):
    text = re.sub(r'<DT_[A-Z_]+_COLOR>', '', text or '')
    return text.strip()


def main():
    sets = json.load(io.open(os.path.join(RAW, 'sets.json'), encoding='utf-8'))
    dict_zh = json.load(io.open(os.path.join(RAW, 'dict.zh.json'), encoding='utf-8'))
    zh_mods = load_zh_mods()

    # 从 data.js / wdata.js 里统计每个套装有哪些 mod（用来定中文前缀与件数）
    members = {}
    for fn in ('data.js', 'wdata.js'):
        text = io.open(os.path.join(HERE, fn), encoding='utf-8').read()
        start = text.index('{', text.index('window.'))
        obj, _ = json.JSONDecoder().raw_decode(text[start:])
        for m in obj.get('mods', []):
            if m.get('set'):
                members.setdefault(m['set'], []).append(m['n'])

    out = {}
    for wiki_name, entry in sets.items():
        name = WIKI_NAME.get(wiki_name, wiki_name.replace(' Set', ''))
        mine = members.get(name, [])
        if not mine:
            continue
        # 中文前缀：取任一成员 mod 简中名的第一个词
        cn = None
        for mod_name in sorted(mine, key=len):
            z = zh_mods.get(mod_name)
            if z:
                cn = z.split(' ')[0]
                break
        rows = entry.get('rows') or []
        cols = [c.replace('\xa0', '').strip() for c in (entry.get('cols') or [])]
        vals = [r[1:] for r in rows]

        if name in NUMERIC:
            sv = None
            for fn in ('data.js', 'wdata.js'):
                text = io.open(os.path.join(HERE, fn), encoding='utf-8').read()
                start = text.index('{', text.index('window.'))
                obj, _ = json.JSONDecoder().raw_decode(text[start:])
                for m in obj.get('mods', []):
                    if m.get('set') == name and m.get('sv'):
                        sv = m['sv']
                        break
                if sv:
                    break
            out[name] = {
                'cn': cn or name,
                'n': len(mine),
                'tpl': NUMERIC[name],
                'mult': sv or [0.3, 0.8],
                'cols': [],
                'vals': [],
            }
            continue

        tpl = None
        key = ZH_KEYS.get(name)
        if key and dict_zh.get('/Lotus/Language/Upgrades/' + key):
            tpl = clean(dict_zh['/Lotus/Language/Upgrades/' + key])
        elif key and dict_zh.get('/Lotus/Language/Mods/' + key):
            tpl = clean(dict_zh['/Lotus/Language/Mods/' + key])
        elif row_desc := entry.get('desc'):
            tpl = clean(row_desc).replace('X%', '{v}').replace(' X ', ' {v} ').replace('Xm', '{v}m').replace('X ', '{v} ')
        if not tpl:
            tpl = entry.get('desc') or '（无描述）'
        tpl = re.sub(r'\|STAT(\d)\|', lambda m: '{' + ('v' if m.group(1) == '1' else 'v' + m.group(1)) + '}', tpl)
        for token, slot in PLACEHOLDER.get(name, {}).items():
            tpl = tpl.replace('|%s|' % token, '{%s}' % slot)
        tpl = re.sub(r'\|(?:val|VAL)\|', '{v}', tpl)
        # 官方描述的占位符顺序与 wiki 表格列不完全一致的两个套装，手工改写
        if name in MANUAL_TPL:
            tpl = MANUAL_TPL[name]
        # wiki 的数值自带 %，而官方描述里 {v} 后面又跟一个 %，会变成 10%%
        if '{v}%' in tpl:
            vals = [[v[:-1] if v.endswith('%') else v for v in row] for row in vals]
        out[name] = {
            'cn': cn or name,
            'n': len(mine),
            'tpl': tpl,
            'cols': cols,
            'vals': vals,
        }

    js = ('/* 套装联动数据（自动生成，勿手改）\n'
          '   来源：wiki.warframe.com/w/Set_Mods 的件数表格 + DE 官方简中语言包\n'
          '   重新生成：python build_sets.py */\n'
          'window.WF_SETS = ' + json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + ';\n')
    io.open(os.path.join(HERE, 'sets.js'), 'w', encoding='utf-8').write(js)
    print('sets:', len(out), '->', ', '.join('%s(%s件)' % (k, v['n']) for k, v in sorted(out.items())))


if __name__ == '__main__':
    main()
