# -*- coding: utf-8 -*-
"""从 DE 官方简中导出抽战甲被动技能描述 -> passive-zh.js"""
import io, json, re

TAG = re.compile(r'<[^<>]{1,48}>')
PH = re.compile(r'\|[A-Za-z_]+\|')

src = json.load(io.open('raw/ExportWarframes_zh.json', encoding='utf-8'))
arr = src['ExportWarframes']

out = {}
for e in arr:
    name = e.get('name')
    d = (e.get('passiveDescription') or '').strip()
    if not name or not d:
        continue
    d = TAG.sub('', d)
    d = PH.sub('X', d)
    d = re.sub(r'\s+', ' ', d).strip()
    out[name] = {'d': d}

body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
io.open('passive-zh.js', 'w', encoding='utf-8').write(
    '/* 战甲被动技能（DE 官方简中，|占位符| 以 X 表示） */\n'
    'window.WF_PASSIVE_ZH = ' + body + ';\n')
print('frames:', len(out))
