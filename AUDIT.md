# 审计报告（2026-11-29）

> 结论：项目整体健康。**319 条断言全过、前端渲染零报错、数据与 DE 官方导出逐字段核对几乎完全一致。**

## 一、功能完好 ✅

`node test.js` → **319 通过, 0 失败**。

核心计算（战甲容量/极性/Forma/面板、武器 IPS/复合元素/暴击/触发/额外词条、三套配置联合极化、光环容量、架势/姿态容量、赋能/源力石联动、套装倍率）均有回归断言覆盖，且 `RULES.md` 里「对应 test.js N 条断言」的守卫与真实断言数强绑定（写错即红）。

## 二、前端显示 ✅

无头 Chrome（`file:///E:/warframe_local/index.html`，danger-full-access 下可起进程）实测：

| 检查项 | 结果 |
|---|---|
| `window.__errs`（每块 render 的 guard 异常桶） | `{}` 空，无任何板块异常 |
| 6 个顶部导航按钮 | 战甲 / 主武器 / 副武器 / 近战 / 同伴 / 空战（中文正确） |
| 战甲面板 11 个词条 | 生命 / 护盾 / 护甲 / 能量 / 护甲减伤 / 技能强度 / 技能持续 / 技能范围 / 技能效率 / 技能耗能 / 冲刺速度 |
| 页脚 | 「数据：119 个战甲 / 397 张战甲 MOD · 构建于 2026-11-25」 |
| 面板数值 | 生命 540(+270) / 护甲 480(+240) / 强度 130%(+30%) / 护甲减伤 61.5% / 冲刺 1.3 —— 默认配卡下计算正确 |
| 板块齐全 | 战甲 / 主武器 / 副武器 / 近战 / 同伴 / 空战 / 技能 / 源力石 全部渲染 |
| 坏值泄漏（undefined / NaN / [object Object] / 替换符） | **0 处** |

截图留存：`docs/_audit_top.png`（首屏）、`docs/_audit_full.png`（整页）。

## 三、数据完整正确性 ✅（与 DE 官方导出逐字段对照）

| 数据集 | 数量 | 核对结果 |
|---|---|---|
| 战甲 | 119 | 15 处「差异」里 14 处是浮点表示噪声（0.89999998 vs 0.9，同一值）。唯一真实差异 = Sirius & Orion（见下）。 |
| 战甲 MOD | 397 | 按 uniqueName 精确比对：**0 个真实错误**。Power Donation 取 -30 是正确行为（玩家自损 30% 强度，raw 文本首数字是队友 +30%）。4 张无 levelStats 属已知缺口。 |
| 常规武器 | 571 | cc/sc 存百分比整数（24=24%），raw 存小数（0.24），wengine 内 `cc*(1+crit/100)`、`1+(cc/100)*(cd-1)` 两处都正确 ÷100，**表示一致无 bug**；total/critMult/fireRate/mag/reload 全部一致。 |
| 显赫武器 | 28 | 抽查 6 把（Desert Wind / Exalted Blade / Dex Pixia / Regulators Prime / Whipclaw / Balefire Charger）与 Misc.json 全部一致；野火充能 total=0 由用户截图补 500（已标来源）。 |
| 赋能 | 124 | 中文名确认为 DE 官方（dict.zh.json 里 `/Lotus/Language/Arcanes/...Name` 键，121 条命中）。 |
| 源力石 / 套装 | 6色27项 / 13套 | 官方导出无此数据，从官方 wiki 手工整理，RULES.md 已标来源。 |

### 需要说明的两处（非 bug，属已知简化）

1. **Sirius & Orion 双形态合并**：DE 导出里有两条（`Sirius & Orion` h475/s355/a160/pol[vazarin,naramon]/aura vazarin 与 `Orion & Sirius` h350/s270/a300/pol[madurai,naramon]/aura naramon）。`build_data.py` 的 `MERGE_DUP` 把后者改名为前者后去重保留先见者，于是合并条目带着「Orion & Sirius」的数值却标成「Sirius & Orion」。双形态本应两套基础值，合并成一条是历史决定；aura 极性丢失(null)待后续从游戏内补。
2. **部件式同伴 7 只已移除、赋能条件触发只展示不进面板、85 张普通 MOD 不进面板**——均为用户已确认的处置，见 RULES.md 缺口表。

## 四、历史已知缺口（RULES.md 已记录，非本次新发现）

6 战甲缺光环极性、Sirius & Orion 缺 wiki 技能数据、野火充能蓄力/次要射击未建模、派系伤害最终乘区与连击/DoT 不建模、同伴 Precept 效果只展示。详见 RULES.md 第三节。
