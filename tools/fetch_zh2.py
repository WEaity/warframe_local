# -*- coding: utf-8 -*-

import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""下载 DE 官方简中导出（ExportUpgrades_zh / ExportWarframes_zh / ExportWeapons_zh），
生成 zh2.js：按 uniqueName 索引的中文 mod 卡面（名称 / 描述 / 每级数值行）。

官方清单 index_zh.txt.lzma 里每行是 `文件名!内容哈希`，实际文件在
https://content.warframe.com/PublicExport/Manifest/<文件名>!<哈希>
（少了 Manifest/ 这一段会 404）。

用法：python tools/fetch_zh2.py
"""
import io
import json
import lzma
import os
import re
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = _RAW
BASE = 'https://content.warframe.com/PublicExport/'
MANIFEST = 'https://content.warframe.com/PublicExport/Manifest/'
UA = {'User-Agent': 'wf-calc-panel/0.3 (personal build planner)'}
CHUNK = 1 << 18


def grab(url, tries=6):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        total = int(r.headers.get('Content-Length') or 0)
    buf, pos = bytearray(), 0
    while pos < total:
        end = min(pos + CHUNK - 1, total - 1)
        for attempt in range(tries):
            try:
                req = urllib.request.Request(url, headers=dict(UA, Range='bytes=%d-%d' % (pos, end)))
                with urllib.request.urlopen(req, timeout=90) as r:
                    piece = r.read()
                if len(piece) != end - pos + 1:
                    raise IOError('short chunk')
                buf += piece
                pos = end + 1
                break
            except Exception:
                if attempt == tries - 1:
                    raise
                time.sleep(0.6 * (attempt + 1))
    return bytes(buf)


def export_index(lang='zh'):
    url = BASE + 'index_%s.txt.lzma' % lang
    data = grab(url)
    text = lzma.decompress(data).decode('utf-8')
    files = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or '!' not in line:
            continue
        name, digest = line.split('!', 1)
        files[name] = line
    return files


def load_export(files, name):
    """取 ExportXxx_zh.json（懒下载到 raw/），返回 {uniqueName: entry}。"""
    local = os.path.join(RAW, name)
    if not os.path.exists(local):
        line = files.get(name)
        if not line:
            raise SystemExit('清单里没有 ' + name)
        data = grab(MANIFEST + line)
        io.open(local, 'wb').write(data)
        print('  下载', name, len(data), 'B')
    else:
        print('  复用', name, os.path.getsize(local), 'B')
    obj = json.loads(io.open(local, encoding='utf-8').read())
    # 文件形状：{"ExportUpgrades": [ {...}, ... ], "ExportModSet": [...]}
    if isinstance(obj, dict):
        base = name.split('_')[0]                      # ExportUpgrades
        obj = obj.get(base) or next(
            (v for v in obj.values() if isinstance(v, list)), obj)
    if isinstance(obj, list):
        obj = {e.get('uniqueName'): e for e in obj if isinstance(e, dict)}
    return obj


TAG_RE = re.compile(r'<[^<>]{1,48}>')


def clean(text):
    """去掉 DE 文本里的富文本标记（<DT_POISON_COLOR> 之类），压缩空白"""
    t = TAG_RE.sub('', str(text or ''))
    t = re.sub(r'\|[A-Za-z_]+\|', '', t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def rank_lines(entry):
    """每级的中文数值行：['+100% 生命值', ...]（按 fusionLimit 逐级）"""
    out = []
    for lv in entry.get('levelStats') or []:
        stats = [clean(s) for s in (lv.get('stats') or []) if isinstance(s, str)]
        out.append([s for s in stats if s])
    return out


def main():
    os.makedirs(RAW, exist_ok=True)
    print('取简中清单 ...')
    files = export_index('zh')
    print('  清单文件数', len(files))

    upgrades = load_export(files, 'ExportUpgrades_zh.json')
    mods = {}
    for un, e in upgrades.items():
        if not un or not isinstance(e, dict):
            continue
        mods[un] = {
            'n': clean(e.get('name')),
            'd': clean(' '.join(e.get('description') or []) if isinstance(e.get('description'), list) else (e.get('description') or '')),
            's': rank_lines(e),
        }

    out = {'mods': mods}
    for key, fname in (('warframes', 'ExportWarframes_zh.json'), ('weapons', 'ExportWeapons_zh.json')):
        try:
            exp = load_export(files, fname)
        except SystemExit as e:
            print(' ', e)
            continue
        tbl = {}
        for un, e in exp.items():
            if isinstance(e, dict) and e.get('name'):
                tbl[un] = e.get('name')
        out[key] = tbl
        print('  %s: %d 条中文名' % (key, len(tbl)))

    js = ('/* 由 fetch_zh2.py 从 DE 官方简中导出生成：uniqueName -> 中文卡面 */\n'
          'window.WF_ZH2 = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    io.open(os.path.join(_APP, 'zh2.js'), 'w', encoding='utf-8').write(js)
    filled = sum(1 for m in mods.values() if any(m['s']) or m['d'])
    print('mods %d 条（有中文卡面 %d），文件 zh2.js' % (len(mods), filled))


if __name__ == '__main__':
    main()