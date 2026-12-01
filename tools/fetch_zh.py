
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
"""生成 wf-calc 的官方简中名对照 zh.js。

数据源（均为国际服官方数据，非第三方译文）：
  1. calamity-inc/warframe-public-export-plus 的 ExportUpgrades.json / ExportWarframes.json
     给出 uniqueName -> /Lotus/Language/... 本地化键
  2. 同一仓库的 dict.zh.json（由官方简中语言包生成）给出 键 -> 简体中文
  3. 本地 raw/Mods.json（WFCD 版）给出 英文显示名 -> uniqueName

用法：python tools/fetch_zh.py
大文件走 Range 分块下载（代理下整取会 IncompleteRead）。
"""
import json, os, re, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = _RAW
BASE = "https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai/"
UA = {"User-Agent": "wf-calc-panel/0.3 (personal build planner)"}
CHUNK = 1 << 18


def fetch(path, local, tries=6):
    """分块下载到 raw/<local>，已存在则复用。"""
    dest = os.path.join(RAW, local)
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        print("  复用", local, os.path.getsize(dest), "B")
        return open(dest, "rb").read()
    url = BASE + path
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        total = int(r.headers.get("Content-Length") or 0)
    buf, pos = bytearray(), 0
    while pos < total:
        end = min(pos + CHUNK - 1, total - 1)
        for attempt in range(tries):
            try:
                req = urllib.request.Request(url, headers=dict(UA, Range=f"bytes={pos}-{end}"))
                with urllib.request.urlopen(req, timeout=90) as r:
                    piece = r.read()
                if len(piece) != end - pos + 1:
                    raise IOError("short chunk")
                buf += piece
                pos = end + 1
                break
            except Exception:
                if attempt == tries - 1:
                    raise
                time.sleep(0.6 * (attempt + 1))
    data = bytes(buf)
    with open(dest, "wb") as f:
        f.write(data)
    print("  下载", local, len(data), "B")
    return data


def name_paths(export_bytes):
    """uniqueName -> 本地化键。导出文件的顶层是 {uniqueName: {...}} 字典。"""
    data = json.loads(export_bytes)
    if isinstance(data, list):
        data = {e.get("uniqueName"): e for e in data if isinstance(e, dict)}
    out = {}
    for un, entry in data.items():
        if not un or not isinstance(entry, dict):
            continue
        name = entry.get("name")
        if isinstance(name, str) and name.startswith("/Lotus/"):
            out[un] = name
    return out


def main():
    os.makedirs(RAW, exist_ok=True)
    print("取简中词典 ...")
    zh = json.loads(fetch("dict.zh.json", "dict.zh.json"))
    print("  词典条目", len(zh))

    print("取 ExportUpgrades / ExportWarframes ...")
    up = name_paths(fetch("ExportUpgrades.json", "ExportUpgrades.json"))
    wf = name_paths(fetch("ExportWarframes.json", "ExportWarframes.json"))
    print("  mod 键", len(up), " 战甲键", len(wf))

    mods = json.load(open(os.path.join(RAW, "Mods.json"), encoding="utf-8"))

    mapping, miss = {}, []
    for m in mods:
        en, un = m.get("name"), m.get("uniqueName")
        path = up.get(un)
        zh_name = zh.get(path) if path else None
        if en and zh_name and zh_name != en:
            mapping[en] = zh_name
        elif en and m.get("type") in ("Warframe Mod", "Mod Set Mod"):
            miss.append(en)

    # 战甲名在官方简中语言包里仍是英文（Suits/*Name 未翻译），故不生成战甲译名
    frame_map = {}

    path_out = os.path.join(_APP, 'zh.js')
    with open(path_out, "w", encoding="utf-8") as f:
        f.write("/* 由 fetch_zh.py 生成：国际服官方简中名（DE 语言包），勿手改 */\n")
        f.write("window.WF_ZH = ")
        json.dump(dict(sorted(mapping.items())), f, ensure_ascii=False, indent=0)
        f.write(";\n")
        f.write("/* 战甲官方简中名 */\n")
        f.write("window.WF_ZH_FRAMES = ")
        json.dump(dict(sorted(frame_map.items())), f, ensure_ascii=False, indent=0)
        f.write(";\n")

    print("写入 zh.js：mod %d 条、战甲 %d 条" % (len(mapping), len(frame_map)))
    # 以 data.js 里实际存在的 mod 为准统计覆盖率
    src = open(os.path.join(_APP, 'data.js'), encoding="utf-8").read()
    used = set(re.findall(r'"n":"([^"]+)"', src))
    got = sorted(n for n in used if n in mapping)
    lack = sorted(n for n in used if n not in mapping)
    print("data.js 的 mod %d 张：有官方简中名 %d 张，缺 %d 张"
          % (len(used), len(got), len(lack)))
    if lack:
        print("缺译名（界面回退英文）：", "、".join(lack))


if __name__ == "__main__":
    main()