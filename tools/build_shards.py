
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 shard.js —— 执行官源力石（Archon Shard）

数据来源：https://wiki.warframe.com/w/Archon_Shard （Shard Buffs 表）
原文保存于 raw/archon_shard.txt。Tauforged 变体数值为普通版的 1.5 倍。

每条 buff 的字段：
  t    目标：frame（战甲面板） / primary / secondary / melee（对应武器面板） / none（不进面板）
  k    面板键：hp shield armor energy str dur sprint cast / crit critdmg status dmg
  u    单位：flat 平铺数字，pct 百分比
  b    普通版数值，tau Tauforged 数值
  max  可选上限（如黄玉的「最高 50%」）
"""
import io
import json

COLORS = [
    ("crimson", "深红源力石", "Tauforged 深红源力石"),
    ("amber", "琥珀源力石", "Tauforged 琥珀源力石"),
    ("azure", "蔚蓝源力石", "Tauforged 蔚蓝源力石"),
    ("topaz", "黄玉源力石", "Tauforged 黄玉源力石"),
    ("violet", "紫罗兰源力石", "Tauforged 紫罗兰源力石"),
    ("emerald", "翠绿源力石", "Tauforged 翠绿源力石"),
]

# 顺序：深红 5 / 琥珀 5 / 蔚蓝 5 / 黄玉 4 / 紫罗兰 4 / 翠绿 4
OPTS = {
    "crimson": [
        {"label": "近战暴击伤害", "t": "melee", "k": "critdmg", "u": "pct", "b": 25, "tau": 37.5},
        {"label": "主要武器触发几率", "t": "primary", "k": "status", "u": "pct", "b": 25, "tau": 37.5},
        {"label": "次要武器暴击几率", "t": "secondary", "k": "crit", "u": "pct", "b": 25, "tau": 37.5},
        {"label": "技能强度", "t": "frame", "k": "str", "u": "pct", "b": 10, "tau": 15},
        {"label": "技能持续", "t": "frame", "k": "dur", "u": "pct", "b": 10, "tau": 15},
    ],
    "amber": [
        {"label": "生成时能量充满", "t": "none", "k": "", "u": "pct", "b": 30, "tau": 45},
        {"label": "生命球效果", "t": "none", "k": "", "u": "pct", "b": 100, "tau": 150},
        {"label": "能量球效果", "t": "none", "k": "", "u": "pct", "b": 50, "tau": 75},
        {"label": "施法速度", "t": "none", "k": "cast", "u": "pct", "b": 25, "tau": 37.5},
        {"label": "跑酷速度", "t": "frame", "k": "sprint", "u": "pct", "b": 15, "tau": 22.5},
    ],
    "azure": [
        {"label": "最大生命", "t": "frame", "k": "hp", "u": "flat", "b": 150, "tau": 225},
        {"label": "护盾容量", "t": "frame", "k": "shield", "u": "flat", "b": 150, "tau": 225},
        {"label": "最大能量", "t": "frame", "k": "energy", "u": "flat", "b": 50, "tau": 75},
        {"label": "护甲", "t": "frame", "k": "armor", "u": "flat", "b": 150, "tau": 225},
        {"label": "生命恢复速度", "t": "none", "k": "", "u": "flat", "b": 5, "tau": 7.5},
    ],
    "topaz": [
        {"label": "爆破击杀累计最大生命", "t": "none", "k": "", "u": "flat", "b": 1, "tau": 2, "max": 300},
        {"label": "爆破击杀恢复护盾", "t": "none", "k": "", "u": "flat", "b": 5, "tau": 7.5},
        {"label": "击杀受热异常敌人叠加次要武器暴击几率", "t": "secondary", "k": "crit", "u": "pct",
         "b": 50, "tau": 75, "note": "每次击杀 +1%（+1.5%），上限 50%（75%）"},
        {"label": "辐射状态敌人受到技能伤害", "t": "none", "k": "", "u": "pct", "b": 10, "tau": 15},
    ],
    "violet": [
        {"label": "电击状态敌人受到技能伤害", "t": "none", "k": "", "u": "pct", "b": 10, "tau": 15},
        {"label": "主要武器电击伤害", "t": "primary", "k": "dmg_electricity", "u": "pct", "b": 30, "tau": 45,
         "note": "每多一枚深红/蔚蓝/紫罗兰源力石额外 +10%（+15%）"},
        {"label": "近战暴击伤害", "t": "melee", "k": "critdmg", "u": "pct", "b": 25, "tau": 37.5,
         "note": "最大能量高于 500 时翻倍"},
        {"label": "生命拾取效果", "t": "none", "k": "", "u": "pct", "b": 20, "tau": 30},
    ],
    "emerald": [
        {"label": "毒素异常状态伤害", "t": "none", "k": "", "u": "pct", "b": 30, "tau": 45},
        {"label": "毒素异常状态回血", "t": "none", "k": "", "u": "flat", "b": 2, "tau": 3},
        {"label": "腐蚀状态敌人受到技能伤害", "t": "none", "k": "", "u": "pct", "b": 10, "tau": 15},
        {"label": "腐蚀状态最大层数", "t": "none", "k": "", "u": "flat", "b": 2, "tau": 3},
    ],
}

SLOTS = 5


def main():
    out = {
        "meta": {"source": "wiki: Archon Shard", "slots": SLOTS},
        "colors": [{"id": c[0], "n": c[1], "tau": c[2]} for c in COLORS],
        "opts": OPTS,
    }
    body = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    io.open(os.path.join(_APP, 'shard.js'), "w", encoding="utf-8").write("window.WF_SHARD = " + body + ";\n")
    total = sum(len(v) for v in OPTS.values())
    print("colors", len(COLORS), "opts", total, "bytes", len(body.encode("utf-8")))


if __name__ == "__main__":
    main()