# -*- coding: utf-8 -*-
"""从 wiki 抓战甲技能数据：能力名/消耗/描述来自 Module:Ability/data，
属性（强度/范围/持续/杂项）来自每个技能页的 {{AbilityU10.3 ...}} 模板参数。

wiki 的 api.php 对 Python 直连返回 403（Cloudflare），但对浏览器同源 fetch 返回 200，
所以这里复用 cdp.py 在 Chrome 里发请求。

用法： python fetch_powers.py
产物： raw/powers/raw.json   原始模板参数（按技能名）
       powers.js            精简后的 window.WF_POWERS
"""
import io
import json
import os
import re
import sys
import time

from cdp import Chrome

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')
OUT_DIR = os.path.join(RAW, 'powers')
BATCH = 10

FETCH_JS = """(async function (titles) {
  const fd = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2',
    prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1',
    titles: titles.join('|')
  });
  const r = await fetch('/api.php', { method: 'POST', body: fd });
  const j = await r.json();
  const pages = j.query ? j.query.pages : [];
  return JSON.stringify(pages);
})"""


def load_lua_tables_at(path, target):
    """按「行首缩进层级」解析 Module:*.data（Lua 表），返回 {名字: {字段: 值}}。

    data 模块的形状是：return { <组> = { <条目> = { 字段... } } }，
    条目都在 depth=2 这一层，键可能是 ["X"] 也可能是裸标识符 X。
    """
    lines = io.open(path, encoding='utf-8').read().replace('\r', '').split('\n')
    tables = {}
    depth = 0
    current, body = None, []

    def flush(name, lines_):
        if name is None:
            return
        text = '\n'.join(lines_)
        fields = {}
        for f in re.finditer(r'(\w+)\s*=\s*("(?:[^"\\]|\\.)*"|true|false|-?[\d.]+)', text):
            key, val = f.group(1), f.group(2)
            if val.startswith('"'):
                val = val[1:-1].replace('\\"', '"')
            elif val in ('true', 'false'):
                val = (val == 'true')
            else:
                try:
                    num = float(val)
                    val = int(num) if num == int(num) else num
                except ValueError:
                    continue
            fields[key] = val
        aug = re.search(r'Augments\s*=\s*\{([^}]*)\}', text)
        if aug:
            fields['Augments'] = re.findall(r'"([^"]+)"', aug.group(1))
        ab = re.search(r'Abilities\s*=\s*\{([^}]*)\}', text)
        if ab:
            fields['Abilities'] = re.findall(r'"([^"]+)"', ab.group(1))
        tables[name] = fields

    for line in lines:
        stripped = line.strip()
        if stripped.startswith('--'):
            continue
        if depth == target and current is None:
            m = re.match(r'^(?:\["([^"]+)"\]|([A-Za-z][\w .\'\-]*))\s*=\s*\{\s*$', stripped)
            if m:
                current = m.group(1) or m.group(2).strip()
                body = []
        elif current is not None:
            body.append(line)
        opens = stripped.count('{')
        closes = stripped.count('}')
        depth_after = depth + opens - closes
        if current is not None and depth_after <= target:
            flush(current, body)
            current, body = None, []
        depth = depth_after
    return tables


def load_lua_tables(path):
    best = {}
    for depth in (1, 2, 3):
        t = load_lua_tables_at(path, depth)
        filled = sum(1 for v in t.values() if len(v) > 2)
        if filled > sum(1 for v in best.values() if len(v) > 2):
            best = t
    return best


def parse_template(wikitext):
    """取 {{AbilityU10.3 ...}} 的位置参数。"""
    m = re.search(r'\{\{\s*AbilityU10\.?\d*', wikitext)
    if not m:
        return None
    start = m.start()
    depth = 0
    i = start
    while i < len(wikitext) - 1:
        if wikitext[i:i + 2] == '{{':
            depth += 1
            i += 2
            continue
        if wikitext[i:i + 2] == '}}':
            depth -= 1
            i += 2
            if depth == 0:
                break
            continue
        i += 1
    body = wikitext[start + 2:i - 2]
    params = {}
    # 按顶层的 | 切分（忽略嵌套 {{ }} 与 [[ ]] 内的 |）
    parts, buf, d1, d2 = [], [], 0, 0
    for idx, ch in enumerate(body):
        if body[idx:idx + 2] == '{{':
            d1 += 1
        if body[idx:idx + 2] == '}}':
            d1 -= 1
        if body[idx:idx + 2] == '[[':
            d2 += 1
        if body[idx:idx + 2] == ']]':
            d2 -= 1
        if ch == '|' and d1 <= 0 and d2 <= 0:
            parts.append(''.join(buf))
            buf = []
            continue
        buf.append(ch)
    parts.append(''.join(buf))
    for p in parts[1:]:
        if '=' not in p:
            continue
        k, v = p.split('=', 1)
        params[k.strip().lower()] = v.strip()
    return params


def clean(text):
    if not text:
        return ''
    text = re.sub(r'\{\{\s*Stat\|[^|}]*\|icon=only\}\}', '', text)
    text = re.sub(r'\{\{\s*D\|([^}|]+)[^}]*\}\}', r'\1', text)
    text = re.sub(r'\{\{\s*Weapon\|([^}|]+)[^}]*\}\}', r'\1', text)
    text = re.sub(r'\[\[[^|\]]*\|([^\]]+)\]\]', r'\1', text)
    text = re.sub(r'\[\[([^\]]+)\]\]', r'\1', text)
    text = re.sub(r"'''?", '', text)
    text = re.sub(r'<br\s*/?>', '\n', text)
    text = re.sub(r'<[^>]+>', '', text)
    text = re.sub(r'\{\{[^}]*\}\}', '', text)
    return text.strip()


def main():
    frames_lua = load_lua_tables(os.path.join(HERE, 'raw/wfdata.lua'))
    ability_lua = load_lua_tables(os.path.join(HERE, 'raw/abdata.lua'))
    print('frames', len(frames_lua), 'abilities', len(ability_lua))

    # 战甲 -> 技能名（顺序按 Key）
    wanted = {}
    for fname, fdata in frames_lua.items():
        names = fdata.get('Abilities') or []
        if not names:
            continue
        wanted[fname] = names

    wanted_names = sorted({n for names in wanted.values() for n in names})
    todo = [n for n in wanted_names if n in ability_lua]
    print('need pages', len(todo))

    os.makedirs(OUT_DIR, exist_ok=True)
    cache_path = os.path.join(OUT_DIR, 'raw.json')
    cache = {}
    if os.path.exists(cache_path):
        cache = json.load(io.open(cache_path, encoding='utf-8'))
    todo = [n for n in todo if n not in cache]
    print('to fetch', len(todo))

    if todo:
        c = Chrome(9440, 1200, 900)
        try:
            c.goto('https://wiki.warframe.com/w/Slash_Dash', wait=2.5)
            for i in range(0, len(todo), BATCH):
                chunk = todo[i:i + BATCH]
                raw, pages = None, []
                for attempt in range(4):
                    try:
                        raw = c.eval('%s(%s)' % (FETCH_JS, json.dumps(chunk, ensure_ascii=False)), True)
                        pages = json.loads(raw) if isinstance(raw, str) else raw
                        break
                    except Exception as e:
                        print('  retry %d (%s)' % (attempt + 1, str(e)[:40]))
                        time.sleep(1.5 + attempt)
                        try:
                            c.goto('https://wiki.warframe.com/w/Slash_Dash', wait=1.5)
                        except Exception:
                            pass
                if raw is None:
                    print('  skip batch %d' % i)
                    continue
                got = 0
                for p in pages if isinstance(pages, list) else pages.values():
                    title = p.get('title')
                    if p.get('missing'):
                        continue
                    text = p['revisions'][0]['slots']['main']['content'] if p.get('revisions') else ''
                    params = parse_template(text)
                    if params:
                        cache[title] = params
                        got += 1
                print('  batch %d-%d -> %d' % (i, i + len(chunk), got))
                json.dump(cache, io.open(cache_path, 'w', encoding='utf-8'), ensure_ascii=False)
        finally:
            c.close()

    # 只保留 data.js 里有的战甲（剔除 Archwing / Necramech 等）
    src = io.open(os.path.join(HERE, 'data.js'), encoding='utf-8').read()
    m = re.search(r'window\.WF_DATA\s*=\s*(\{.*\});?\s*$', src, re.S)
    keep = {f['n'] for f in json.loads(m.group(1))['frames']}
    wanted = {k: v for k, v in wanted.items() if k in keep}

    # 组装 powers.js
    out = {}
    missing = []
    for fname, names in wanted.items():
        rows = []
        for n in names:
            meta = ability_lua.get(n) or {}
            params = cache.get(n) or cache.get(n + ' (Ability)') or {}
            if not params:
                missing.append(n)
            rows.append({
                'n': n,
                'k': meta.get('Key'),
                'c': meta.get('Cost'),
                'd': clean(params.get('description') or meta.get('Description') or ''),
                's': clean(params.get('strength') or ''),
                'r': clean(params.get('range') or ''),
                't': clean(params.get('duration') or ''),
                'm': clean(params.get('misc') or ''),
                'a': meta.get('Augments') or [],
            })
        rows.sort(key=lambda x: (x['k'] is None, x['k']))
        out[fname] = rows

    js = 'window.WF_POWERS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
    io.open(os.path.join(HERE, 'powers.js'), 'w', encoding='utf-8').write(js)
    total = sum(len(v) for v in out.values())
    nogain = sum(1 for v in out.values() for a in v if not (a['s'] or a['r'] or a['t']))
    print('frames %d abilities %d (无属性文本 %d) 缺页 %d 种' % (len(out), total, nogain, len(set(missing))))
    if missing:
        print('缺页示例:', sorted(set(missing))[:10])


if __name__ == '__main__':
    main()
