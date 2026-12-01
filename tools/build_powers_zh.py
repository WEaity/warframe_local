# -*- coding: utf-8 -*-

import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""生成 powers-zh.js：战甲 -> 4 个技能的官方简中名与描述。

数据源：DE 官方简中导出 raw/ExportWarframes_zh.json（每条战甲带
`abilities: [{abilityUniqueName, abilityName, description}]`）。

用法：python tools/build_powers_zh.py
"""
import io
import json
import re
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = _RAW

# 官方描述里的颜色标签，页面上用不到
TAGS = ('<DT_SLASH_COLOR>', '<DT_IMPACT_COLOR>', '<DT_PUNCTURE_COLOR>',
        '<DT_HEAT_COLOR>', '<DT_COLD_COLOR>', '<DT_ELEC_COLOR>', '<DT_TOXIN_COLOR>',
        '<DT_TAU_COLOR>', '<DT_MAGNETIC_COLOR>', '<DT_RADIATION_COLOR>',
        '<DT_GAS_COLOR>', '<DT_BLAST_COLOR>', '<DT_VIRAL_COLOR>', '<DT_CORROSIVE_COLOR>',
        '<DT_FIRE_COLOR>', '<DT_ICE_COLOR>', '<DT_SHOCK_COLOR>', '<DT_POISON_COLOR>',
        '<DT_TRUE_COLOR>', '<DT_NEUTRAL_COLOR>')


TAG_RE = re.compile(r'<[^<>]{1,48}>')
PH_RE = re.compile(r'\|[A-Za-z_]+\|')


def clean(text):
    """去 DE 富文本标记（<DT_*_COLOR>、<OVERGUARD_GAIN>…）与 |PLACEHOLDER| 占位符"""
    if not text:
        return ''
    t = TAG_RE.sub('', str(text))
    t = PH_RE.sub('', t)
    t = t.replace('\r\n', ' ').replace('\n', ' ')
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def main():
    data = json.load(io.open(os.path.join(RAW, 'ExportWarframes_zh.json'), encoding='utf-8'))
    lst = data.get('ExportWarframes') or next(v for v in data.values() if isinstance(v, list))

    out, by_ability = {}, {}
    for e in lst:
        name = e.get('name')
        abil = e.get('abilities') or []
        if not name or not abil:
            continue
        out[name] = [{'n': clean(a.get('abilityName')), 'd': clean(a.get('description')),
                      'u': a.get('abilityUniqueName')} for a in abil]
        for a in abil:
            u = a.get('abilityUniqueName')
            if u:
                by_ability[u] = {'n': clean(a.get('abilityName')), 'd': clean(a.get('description'))}

    print('战甲 %d，技能条目 %d' % (len(out), sum(len(v) for v in out.values())))
    js = ('/* 由 build_powers_zh.py 生成：战甲 -> 官方简中技能名/描述（DE ExportWarframes_zh） */\n'
          'window.WF_POWERS_ZH = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
          'window.WF_ABILITY_ZH = ' + json.dumps(by_ability, ensure_ascii=False, separators=(',', ':')) + ';\n')
    io.open(os.path.join(_APP, 'powers-zh.js'), 'w', encoding='utf-8').write(js)
    print('写出 powers-zh.js', len(js), 'B')


if __name__ == '__main__':
    main()