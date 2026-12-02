# 配卡规则（官方 → 本项目实现对照）

> 这份文件是**唯一权威**的规则说明。任何涉及「容量 / 极性 / Forma / 槽位数量 / MOD 归属 / 面板公式 / 套装联动」的改动，
> **必须先改本文件，再改代码，再补 `test.js` 断言**。只改代码不改这里 = 后续必然反复返工。

版本：2026-12-01 · 对应 `test.js` 359 条断言

---

## 一、官方配卡逻辑（依据）

| 规则 | 官方事实 | 来源 |
| --- | --- | --- |
| 战甲槽位 | 8 个普通槽 + 1 光环槽 + 1 Exilus 槽（**Jade 有第二个光环槽**） | [Warframe wiki · Mod](https://wiki.warframe.com/w/Mod) |
| 武器槽位 | 8 个普通槽 + 1 功能（Exilus）槽；**近战额外 1 个架势槽** | 同上 |
| 显赫武器 | 近战显赫 = 8 槽 + 固定架势槽（不可换架势、不能上架势 Forma）；枪类显赫无架势槽 | [Exalted Weapon](https://wiki.warframe.com/w/Exalted_Weapon) |
| 同伴 | 10 个 MOD 槽；同伴武器 8 槽 | [Companion](https://wiki.warframe.com/w/Companion) |
| 曲翼 / 曲翼枪械 / 曲翼近战 | 各 8 槽 | [Archwing](https://wiki.warframe.com/w/Archwing) |
| 基础容量 | 30；装奥罗金反应堆（战甲）/ 催化剂（武器）后 ×2 = 60 | wiki · Mod |
| 光环槽 | **不消耗**容量，反而**增加**容量：极性匹配 +100%（即消耗 ×2），不匹配 −20%（向下取整） | [Aura](https://wiki.warframe.com/w/Aura) / [Polarization](https://wiki.warframe.com/w/Polarization) |
| 架势槽 | 也**增加**容量：满级 +5，极性匹配 ×2 = +10 | 同上 |
| 极性匹配 | 消耗 **−50%，向上取整**：`ceil(drain / 2)` | wiki · Polarization |
| 极性不匹配 | 消耗 **+25%，四舍五入**：`round(drain × 1.25)` | wiki · Mod（分档：0-1 +0、2-5 +1、6-9 +2、10-13 +3、14-16 +4…） |
| 未极化槽 | 原价，无加成也无惩罚 | wiki · Polarization |
| 万能极性（Omni / Any） | 由全能 Forma（原光环 Forma，Update 38.5 改名）施加；**匹配一切，但 Umbra 极性除外** | [Omni Forma](https://wiki.warframe.com/w/Omni_Forma) |
| Forma 类型 | 普通 Forma / 暗影 Forma（Umbra）/ 全能 Forma（Omni）互不通用 | 同上 |
| 同族互斥 | 同一张 MOD 只能装一张；**本体与其 Prime / 执刑官 / 暗影 / 牺牲 / 并合 / 镀层版本互斥** | [Primed Mods](https://wiki.warframe.com/w/Primed_Mods)、[Galvanized Mods](https://wiki.warframe.com/w/Galvanized_Mods) |
| MOD 归属 | 光环 MOD 只进光环槽；功能类（Exilus）MOD 只进功能槽；武器 MOD 按 compat（步枪 / 霰弹 / 弓 / 狙击 / 手枪 / ��战）且**弓与狙击吃步枪 MOD**；近战各类共用近战 MOD | 游戏内 compat 字段 |
| 架势归属 | 架势只给对应武器子类（单手剑 / 双手剑 / 长柄 / 鞭 / 爪…），共 28 类 | [Stance](https://wiki.warframe.com/w/Stance) |
| 面板：生命 / 护盾 / 护甲 / 能量 | `基础 × (1 + Σ%)`，四舍五入 | 游戏内面板 |
| 护甲减伤 | `DR = armor / (armor + 300)` | wiki · Armor |
| 技能效率 | 上限 **175%**；耗能系数 `clamp(2 − eff, 0.25, 2)`（Efficiency 上限对应 0.25） | wiki · Ability Efficiency |
| 持续技能蓝耗 / 秒 | `基础 × (2 − 效率) × (1 / 持续倍率)` | wiki · Ability Duration |
| 战甲强度 → 显赫武器 | 显赫武器基础伤害 × (强度 / 100) | 游戏内 |
| 赋能（Arcane） | **战甲 2 个；主手 / 副手 / 近战各 1 个；曲翼枪械 2 个（一主手、一副手）；曲翼与曲翼近战没有赋能槽**；**不占容量**；赋能分主体类型（Warframe / Primary / Secondary / Melee Arcane），满级 r5；绝大多数效果是**条件触发** | [Arcane](https://wiki.warframe.com/w/Arcane) |
| 套装联动 | Umbral / Sacrificial 有 `modSetValues`（2 件 / 3 件按件数放大自身数值）；其余套装（Augur / Gladiator / Vigilante…）是**条件效果**，面板不参与计算，只做展示 | [Set Mods](https://wiki.warframe.com/w/Set_Mods) |

---

| 元素伤害公式 | 元素伤害 = 武器基础总伤害 × (1 + Σ伤害%) × 元素百分比（元素 mod 的加成也吃 +伤害 mod，官方规则） |

## 二、本项目实现对照

| 规则 | 实现位置 | 状态 | 断言 |
| --- | --- | --- | --- |
| 槽位结构（战甲 8 + 光环 + Exilus） | `app.js` `makeSlot` / `renderSlots`；`engine.js` `BASE_CAPACITY` | ✅ | 容量相关多条 |
| 武器 8 + 功能槽；近战 + 架势 | `wengine.js` `capacity/used`；`app.js` `renderWeaponCard` | ✅ | `武器容量 40/70`、功能槽计入 `used` |
| 显赫武器（近战 + 固定架势 / 枪类无架势） | `wengine.js` `capacity`（`hasStance` / `stanceGain`） | ✅ | `枪类显赫武器没有架势容量` |
| 同伴 10 槽 / 同伴武器 8 槽 / 曲翼 8 槽 | `build_comp.py` 的 `slots`；`app.js` `weapState` 用 `Math.max(8, w.slots||8)` | ✅ | `10 槽`、`8 槽` |
| 容量 30 / ×2 | `engine.js` / `wengine.js` | ✅ | `基础容量`、`武器容量 60（催化剂）` |
| 光环：匹配 ×2、不匹配 ×0.8 向下取整 | `engine.js` `auraGain` | ✅ | `光环 9 → 18`、`光环不匹配 9 → 7` |
| Jade 双光环槽（两份容量相加） | `app.js` `aura2` 槽位（`S.aura2`、`slotOf('aura2')`）；`engine.js` `capacity()` 同时累加 `aura` 与 `aura2` | ✅ | `双光环容量相加` / `双光环总容量` |
| 兽类爪击的 Posture 槽（8 + 1；姿态 MOD 满级 +5，**槽位默认极性 = penjaga，与所有姿态 MOD 匹配 → +10**） | `build_comp.py` 收 `Posture Mod`（`c:'stance'`）；`app.js` `unitPool(w, ref)` 姿态分支、`renderWeaponCard` 对「利爪」渲染 `.wstance` | ✅ | `姿态 MOD 6 张` / `姿态 MOD 属于 compweapon 池` |
| 显赫近战架势固定（**Garuda Talons 除外，可换**） | `app.js` `renderExalted` 的 `fixedStance: S.weapTab.indexOf('Garuda Talons') !== 0` | ✅ | — |
| 架势：匹配 +10、不匹配 +5 | `wengine.js` `STANCE_GAIN=5`、`STANCE_MATCH_MULT=2`；`app.js` `weapBuild()` | ✅ | `架势 0/5/10` |
| 匹配 `ceil(d/2)` | `engine.js` `slotCost` | ✅ | 多条 |
| 不匹配 `round(d*1.25)` | `engine.js` `polRelation` + `slotCost` | ✅ | `21→26`、`23→29`、`12→15` |
| 未极化原价 | 同上（`relation === 'none'`） | ✅ | `未极化槽原价` |
| 万能槽：匹配一切、Umbra 除外 | `engine.js` `polRelation`（omni + umbra → `none`） | ✅ | `万能槽暗影 MOD 全价`、`万能槽不进 Forma 候选` |
| Forma 三类分开计数 | `engine.js` `formaPlan().formaCounts`、`app.js` `formaNeed/formaTag` | ✅ | — |
| 同族互斥（Prime / 执刑官 / 暗影 / 牺牲 / 并合 / 镀层） | `engine.js` `familyKey`；`app.js` `famOf/holderOf/weaponHolder` | ✅ | 12 条家族断言 |
| 光环槽只收光环 / 功能槽只收功能类 | `app.js` `modPool`（`c==='aura'` / `m.x`） | ✅ | — |
| 武器 MOD compat + 弓/狙吃步枪 | `build_gear.py` `WEAPON_FAMILY` / `COMPAT_FAMILY`；`app.js` `modFitsWeapon` | ✅ | `Latron/Paris/Vectis` 家族断言 |
| 架势按子类筛选 | `build_gear.py` `STANCE_HINTS` + `stf` 字段；`app.js` `weaponPool` | △ 194/225 把能定位，其余全列 | — |
| 面板 `基础×(1+Σ%)` | `engine.js` `computePanel` | ✅ | — |
| 护甲减伤 `a/(a+300)` | `engine.js` | ✅ | — |
| 效率上限 175% | `engine.js` `EFF_CAP` | ✅ | `效率 175% 截断` |
| 持续技能蓝耗 / 秒 | `engine.js` `computeAbilities`（`drain`） | ✅ | 5 条 |
| 显赫武器 × 技能强度 | `wengine.js` `computePanel(weapon, slots, {str})` | ✅ | `强度 100%/130%` |
| 套装：Umbral / Sacrificial 倍率 | `wengine.js` `setCounts/setMult`；`console` 同 | ✅ | 13 条 |
| 赋能槽（战甲 2 / 曲翼枪械 2 / 主副近战各 1 / 曲翼与曲翼近战 0；不占容量；**按稀有度上色，同 MOD**） | `adata.js` + `app.js` `arcOf/renderArcRow/openArcanePicker`；每张主体卡头部一行 `.arc-row` | ✅ | 赋能 128 / 战甲 68 条 |
| 赋能静态效果进面板 | `wengine.computePanel(opts.arcStats)`（装填 / 连击 / 弹匣 / 穿透）；战甲侧 `applyArcane` | △ 仅 4 个赋能是纯静态（主要/次要·无情 +30% 装填、主要/次要·熟练 +7.5s 连击），其余为条件触发只展示 | `主要·无情 2.4 → 1.85` |
| 套装：其余套装的条件效果 | `sets.js` + `app.js` `setNotes` → 面板底部「联动 · 套装」，只展示不计算 | ✅（展示） | — |

---

### 执行官源力石（Archon Shard）

- **条件效果**（紫罗兰两颗）：由 `shardEff(sh, ctx)` 计算，「最大能量高于 500 时翻倍」在面板能量 > 500 时 ×2；「每多一枚深红/蔚蓝/紫罗兰额外 +10%（Tauforged +15%）」按同色石计数叠加。槽位数值带 `*` 表示条件生效，联动行写明原因。

- 官方：每件战甲 **5 个槽**；6 种颜色（深红 / 琥珀 / 蔚蓝 / 黄玉 / 紫罗兰 / 翠绿）；每颗石从自身颜色的固定选项里选 1 条；**Tauforged 数值 = 普通 × 1.5**；3 颗同色可在 HELMINTH 合成 Tauforged（本项目直接提供 Tauforged 选项）。
- 数据：DE 公开导出**没有**源力石，只有 wiki `Archon_Shard` 页面有完整表 → `build_shards.py` 手工维护 27 条，生成 `shard.js`。
- 实现：`applyShardsFrame(panel)` 只吃 `t === 'frame'` 的选项（生命/护盾/护甲/能量为平铺加值，强度/持续/冲刺为百分比）；武器侧 `shardWeaponBonus(kind)` → `WE.computePanel(..., { bonus })`，与 MOD 同口径「基础 × (1 + Σ%)」（例：拉特昂触发 12% + 深红 25% → 15%）。
- 面板「联动 · 源力石」只列作用在当前主体上的石；武器卡也有同名区块。

## 二之三、2026-11-28 全项目排查修正

| 问题 | 官方口径 | 修正 |
| --- | --- | --- |
| 架势 / 姿态 MOD 在武器选择器里显示成「消耗 N」 | 架势 MOD 给容量，不消耗容量 | `renderWeaponList` 对 `m.c === 'stance'` 显示 `+N 容量`（匹配 `×2`）；`wengine.js` 补齐导出 `STANCE_MATCH_MULT` |
| 同伴 / 曲翼被标成「副手」，同伴卡片显示「基础伤害 undefined」 | 板块名应与装备类型一致 | 新增 `slotName(s)` 统一映射 8 种板块；无 `total` 的装备不再拼接伤害字段 |
| 极化总览漏掉 同伴武器 / 曲翼枪械 / 曲翼近战 | 每个板块都应参与容量核算 | `boardPlans()` 遍历 `GEAR_CN` 全部 8 个板块，未装备显示「未装备 —」 |
| 同伴本体只有 8 个槽 | 同伴 10 个槽 | `weapState()` 按 `max(8, w.slots)` 建槽（旧代码末尾有一句 `st.slots.length = 8` 会截断，已删） |
| 同伴本体 / 曲翼写着「奥罗金催化剂」 | Warframes/Companions/Archwings 用 **Reactor**，武器用 **Catalyst** | 本体板块 `isBody` 判断后显示「奥罗金反应堆」 |
| 部分 Prime 战甲技能行只剩「被动技能」一格 | — | `POWERS[frame]` / `PZ[frame]` 缺失时回退到基础战甲；两者都没有时渲染 4 个占位格 |
| 界面出现英文 `TAUFORGED` | 官方简中为「TAU 强化」 | 文案与样式统一改成 `TAU 强化` |

## 二之二、官方公式核对表（2026-11-28 逐条对照）

| # | 项目 | 官方口径 | 实现位置 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | 战甲容量 | 基础 30，奥罗金反应堆 ×2 | `engine.capacity` | ✅ |
| 2 | 光环容量 | 等于光环 drain；极性匹配 ×2；不匹配取 80% 向下取整 | `engine.auraGain` | ✅ |
| 3 | MOD 消耗 | drain = 基础 + 等级；匹配 `ceil(d/2)`；不匹配 `round(d×1.25)`；未极化原价 | `engine.slotCost` / `polRelation` | ✅ |
| 4 | 万能（Omni）极性 | 对任意 MOD 匹配，但**不作用于暗影 MOD** | `engine.polRelation` | ✅ |
| 5 | 生命 / 护盾 / 护甲 / 能量 | 基础 × (1 + Σ%) | `engine.computePanel` | ✅ |
| 6 | 护甲减伤 | `armor / (armor + 300)` | 同上 | ✅ |
| 7 | 技能强度 / 持续 / 范围 | 100 + Σ% | 同上 | ✅ |
| 8 | 技能效率 | 上限 175%；耗能系数 = `clamp(2 − 效率, 0.25, 2)` | 同上 | ✅ |
| 9 | 持续技能每秒消耗 | 基础 × (2 − 效率) ÷ 持续倍率 | `engine.computeAbilities` | ✅ |
| 10 | 武器容量 | 基础 30，奥罗金催化剂 ×2；近战架势 +5（匹配 +10） | `wengine.capacity` | ✅ |
| 11 | IPS 伤害 | 基础值 × (1 + Σ伤害%) | `wengine.computePanel` | ✅ |
| 12 | **元素伤害** | **武器基础总伤害 × (1 + Σ伤害%) × 元素%**（元素 MOD 的加成同样吃压迫点这类 +伤害 MOD） | `wengine.computePanel` | ✅ **本次修正** |
| 13 | 元素合成 | 按槽位顺序两两配对（热+冷=爆炸 …） | 同上 | ✅（自带元素统一排在 MOD 之后，顺序近似） |
| 14 | 暴击 / 触发 / 多重 | 基础 × (1 + Σ%) | 同上 | ✅ |
| 15 | 暴击期望 | `1 + cc × (cd − 1)`（黄暴、橙暴同一式） | 同上 | ✅ 本次确认 |
| 16 | 额外词条 | 平铺（+3 攻击范围）与百分比（+60% 弹匣）分开算 | 同上 | ✅ |
| 17 | 派系伤害 | 对 Corpus / Grineer / Infested / 奥罗金 的伤害是**最终乘区** | 未建模 | ⛔ 面板不显示（已在缺口表） |
| 18 | 赋能 | 静态词条进面板；条件效果只做「触发时」预览 | `applyArcane` / `apex` `arcStats` | ✅ |
| 19 | 源力石 | Tauforged = 普通 ×1.5；紫罗兰「能量 > 500 翻倍」「同色每多一枚 +10%」条件实时生效 | `shardEff` / `applyShardsFrame` | ✅ |
| 20 | 连击倍率 / 重击 / DoT | 需要连击计时与多次命中模型 | 未建模 | ⛔ |

## 二之五、2026-11-28 第三轮修复（光环属性进面板）

| 问题 | 官方口径 | 修法 |
| --- | --- | --- |
| 光环给的属性不进面板 | 官方 Aura 中 **Physique（+最大生命）**、**Stand United（+护甲）**、**Sprint Boost（+冲刺速度）**、**Power Donation（−30% 技能强度）** 直接改自己面板；`Corrosive Projection` / `Shield Disruption` / `Infested Impedance` / `EMP Aura` 改的是敌人 | `engine.computePanel` 去掉「光环一律跳过」；`build_data.py` 用 `AURA_PANEL` 白名单把光环的展示文本映射成 `hp/armor/sprint/str`（`Power Donation` 取负），`AURA_ENEMY` 的光环强制清空键 |
| Jade 第二光环不计入面板 | 双光环都应生效 | `app.js` 的 `activeMods()` 补 `aura2` |
| 冲刺速度显示 1 位小数（1.15 → 1.2） | 游戏显示两位 | `sprint` 改两位小数取整 |

> 校验：体魄 270→324、团结一致 240→300、冲刺提升 1→1.15、献出力量 100%→70%；腐蚀投射 / 护盾瓦解 **不改**玩家护甲与护盾。

### 显赫武器的 MOD 池家族

- 显赫武器（`wdata.js`）的 MOD 用**大类**标记：`f` ∈ `primary` / `secondary` / `melee` / `stance`；常规武器（`gdata.js`）用**细分家族**：`rifle` / `shotgun` / `bow` / `sniper` / `launcher` / `pistol` / `melee`。
- 判定统一在 `modFitsWeapon(m, w)`：MOD 的家族含 `primary` / `secondary` / `melee` 时直接比武器槽位类型；否则走细分家族交集。
- **曾出过的 bug**：`gearFam(w)` 对没有 `f` 的武器回退成 `['pistol']`，导致所有**副手显赫武器**（女枪的调节者、Hildryn 的烈焰充能器、Jade 的荣耀、Titania 的 Dex Pixia）MOD 池为空、点槽位没反应。现在回退集合是 `['pistol','secondary']` / `['rifle','bow','sniper','launcher','shotgun','primary']`。

### 元素 MOD 的词条解析顺序

- 中文本地化的词条是「毒素伤害」「火焰伤害」「冰冻伤害」这类，**同时含「伤害」两字**；解析时如果先匹配通用的「伤害」，元素 MOD 会被当成普通 +伤害，元素面板就永远不出现。
- 规则：解析表里**元素与 IPS 必须排在「伤害」「近战伤害」之前**（`build_gear.py` / `build_comp.py` 的映射表都是这个顺序），`test.js` 有一条守卫扫描 `gdata.js` / `cdata.js` 防回归。

### 显赫武器缺基础伤害

- `Misc.json` 里 Hildryn 的 **Balefire Charger / Balefire Charger Prime** 是 `damage: null, totalDamage: 0`（DE 公开导出没有数值），其它字段（暴击 5% / 1.5x、触发 10%、射速 0.833）都在。
- 处理：面板照常渲染，伤害行留空、单次总伤害显示 `—`，并加一行「该武器官方导出缺少基础伤害」的说明；不再整块隐藏。
- 只有本体（同伴 / 曲翼）没有伤害数据时才隐藏面板。

### 双形态战甲 Sirius & Orion

- 官方口径（wiki 附注）：**尽管呈现为两具独立的战甲，Sirius & Orion 只占据一个战甲槽位**；两具拥有独立的升级菜单（各自的 MOD / 光环 MOD / 赋能），但共享主副近战武器与指挥官装备；战斗中只有一具是「主要战甲」（由 Jade 之影 结局选定，可在 Jade 之影：众星 中更改），另一具是无敌的 AI 盟友；只有主要战甲能感染 Helminth 囊肿。
- 数据现状：DE 导出里它出现了两条（`Sirius & Orion` 与反向命名的 `Orion & Sirius`）。`build_data.py` 用 `MERGE_DUP = {'Orion & Sirius': 'Sirius & Orion'}` 合并成一条，避免选择器里出现两个同名战甲。
- 技能：官方 wiki 还没有这两套技能的数值页（`Module:Ability/data` 无条目），所以 8 个技能的数值是**手工补录**在 `powers-fill.js` 里，来源标注「用户提供的游戏内技能页面截图」，并在界面上按 `Sirius` / `Orion` 两行分组显示（第 4 技能「天体冲突」两形态共用，数值只差伤害类型）。
- `Helminth` 不是战甲，而是轨道飞行器上的技能移植模块，`build_data.py` 已把它从战甲列表剔除（121 → 119）。

## 三、已知缺口（不做 ≠ 忘了）

| 缺口 | 原因 | 处理 |
| --- | --- | --- |
| 同伴**本体**属性（薇娜丽等） | DE 公开导出里没有对应条目 | 只显示槽位与武器面板 |
| MOA / 捕猎达赛**部件**数值 | 公开导出无部件数据 | 未实现（不编数字） |
| 动物爪击的攻速 / 多重 | wiki `Claws (Beast)` 表没这两项 | 按 1 计，`src` 标注来源 |
| 光环 MOD 的池 | 已用 compat `AURA` 过滤（36 张） | ✅ |
| 敌方伤害 / TTK / DPS | 需求明确不做 | 不实现 |
| 28 种架势里 31 把近战定位不到子类 | 数据缺 `uniqueName` 语义 | 退回「全列」 |
| 赋能的**条件触发**效果（受伤时 / 暴击时 / 击杀时…） | 项目只算静态面板 | 只在槽位与选择器里展示原文，不进面板 |

---

### 极化建议：三套配置联合评定

- 官方口径：Forma 改的是**槽位极性**，是装备级的，三套配置共用一套极性；槽位之间可以互换 MOD 位置（元素 MOD 除外，元素顺序决定复合元素）。
- 因此「要不要极化」不能只看当前配置，要看三套：某一套不匹配但容量没超 → **不必极化**；三套里有一套超容量 → 先看**换槽位顺序**能否解决，再决定改哪个槽的极性。
- 实现：`engine.js` 的 `formaPlan3(configs, pols)`
  - 每套配置求「最优摆放」：槽位 × MOD 的消耗矩阵，用**状压 DP**（`bestUsed`，n ≤ 10，`2^n` 状态）求最小总消耗；元素 MOD 用 `pin` 钉在原槽（`costOf` 里按极性算 `ceil(d/2)` / `round(d*1.25)` / 原价）。
  - 逐轮贪心：候选 = 把某个槽改成三套里出现过的某种极性；选「总超容量下降最多」的一步，直到三套都不超或没有改进（最多 `n` 轮）。
  - 返回 `{fits, formaCount, formaCounts, plan:[{slot, from, to, kind}], configs:[{label, cap, used, over}]}`。
- UI：顶部「极化建议」每行显示「需要 N 个 Forma ＋ 三套各自的 用/总（超 X）」；战甲卡与武器卡里展开成「配置一 / 二 / 三」逐套清单 + 要改的槽位。
- 判定顺序（重要）：**有方案就一定是必要的**；「三套都装得下」只在没有任何槽位改动时出现。

### 多套配卡

- 官方：每件装备各有 Config A / B / C；Forma 与槽位极性是**装备级**的，对三套共用。
- 实现：`S.cfg = { frame: 0, 主武器名: 0, … }` 记每件装备当前配置；`S.frameCfg[3]` 存战甲三套，每把武器的 `st.cfg[3]` 存它自己的三套。
- `frameCapture()/frameRestore()` 与 `weapCapture()/weapRestore()` 只搬「MOD 引用 + 等级 + 赋能」，**不碰 polarity**，所以极性天然共用。
- `syncCfgs()` 在每次 `save()` 前把当前状态写回对应的配置槽，避免只存在内存里。
- 换战甲时清空 `S.frameCfg` 与 `S.cfg`（极性随战甲变），武器各自的 `st.cfg` 保留。

## 二之四、2026-11-28 配置切换 / 武器赋能面板修复

| 问题 | 根因 | 修法 |
| --- | --- | --- |
| 战甲 / 武器「配置一/二/三」点了没反应 | `frameCapture()` 存的是扁平 `{n, rank}`，而 `setSlotMod()` 写成了嵌套 `{mod, rank}`，恢复后 `engineBuild()` 的 `slot.mod.n` 取不到 → 面板与容量全变 0 | `setSlotMod()` 统一写扁平 `{n, rank}`；`modRef()` 两种形状都认 |
| 切到空配置时旧 MOD 不消失 | `frameRestore(null)` / `weapRestore(st, null)` 直接 return | 空配置时显式清空全部槽位、光环、赋能（保留槽位极性，即 Forma 共用） |
| 武器装赋能后面板丢失 | 武器卡的「联动 · 赋能」块按旧结构读 `a.lines`，而 `arcaneNotes()` 返回的是 `{name, trig, text, from, to, cn}` → `TypeError` 被 `guard` 捕获，整块面板没渲染 | 改成单行渲染，用 `a.text` / `a.cn + from → to` |
| 卸下武器 MOD 后容量显示 `NaN` | `makeWeaponSlot()` 用 `MOD[slot.mod.n]` 查武器 MOD，而武器 MOD 在 `WMOD` 里 | 两处都改成 `WMOD[x] || MOD[x]` |

### 同伴 / 显赫武器的官方补值（2026-11-28）

- **薇娜丽 / 薇娜丽 Prime 的本体属性**：DE 导出里没有这两条同伴条目（它们挂在 Khora 的显赫同伴上），官方 wiki `Module:Companions/data` 有：生命 900 / 护甲 350 / 能量 100（Prime 1050 / 450 / 100），护盾都是 0。`fill_companion.py` 先与 **DE 派生的 31 只同伴生命值**逐条对照（31 一致、0 冲突），确认解析可信后才写入 `raw/companion_fill.json`，由 `build_comp.py` 的 `COMPANION_FILL` 覆盖进 `cdata.js` 并标 `src_hp: 'wiki'`。
- **野火充能（Hildryn 显赫副手）的基础伤害**：DE 导出 `damage` 全空、`totalDamage = 0`，官方 wiki 页也没有伤害表（只有改动日志）。数值取自**用户提供的游戏内武器卡片**：未蓄力 500 / 蓄力 1500，100% 电击，射程 8 m，投射物速度 80 m/s，暴击 5% / 1.5x，触发 10%，射速 0.833。`build_weapons.py` 的 `BALEFIRE_FILL` 写入，条目标 `src: '用户提供：游戏内武器卡片'`。卡片上还有本项目**不建模**的字段：蓄力时间 2 秒、次要射击（8 连发 / 点延迟 0 秒 / 双持扳机，总伤害 2000）、弹匣消耗 100 弹药、伤害衰减（8 米内 100%）、弹匣容量 0（该武器靠护盾射击）。
- **补不了的 7 只（拜拉/铎玛/骸克猎犬、拉姆比欧/尼丘斯/欧罗若/帕拉恐鸟）**：官方模块里它们的字段只有 `TotalDamage / CritChance / CritMultiplier / StatusChance / FireRate …`，**没有 Health / Shield / Armor**。这类是「部件式同伴」（玩家自己组装），本体属性随部件变化，wiki 只在 Core / Bracket / Gyro 组件页给出**百分比修正**，没有成品数值。因此在 RULES 里记为「官方未发布」，界面保持不显示本体属性，不猜。
- **近战架势子类 31 把**：wiki 武器页的 `type` 字段统一是 `Weapon`（真正分类在 `{{WeaponInfoboxAutomatic}}` 里，由模块渲染，抓不到），简介文字里的分类词又有多义（`axe` 可能是 Heavy Blade 也可能是 Dual Swords）。用关键词猜过一次，`佐伦双斧` 被判成 Heavy Blade（实际是 Dual Swords），**结论是这条路不可靠，已放弃**，宁可让这 31 把列出全部架势。

### 2026-11-28 第二轮修复（功能槽 / 配置切换）

| 问题 | 根因 | 修法 |
| --- | --- | --- |
| 武器「功能槽」点了没反应 | `slotOf()` 只处理 `w:<武器>:<数字>` 和 `:stance`，`:ex` 落到 `st.slots[NaN]` → `undefined`，点击直接 return | `slotOf()` 补 `if (parts[2] === 'ex') return st.exu \|\| null;`；`weapState()` 为常规武器补 `st.exu`、`st.arc/arcR/cfg` 默认值 |
| Jade 第二光环槽点不动 | 同类问题：`slotOf()` 缺 `aura2` 分支 | 补 `if (ref === 'aura2') return S.aura2;` |
| 战甲配置仍切不过去 | 旧存档里 `frameCfg`/`weap.cfg` 是**嵌套 `{mod:{n}}`** 形状，`frameRestore()` 拿到后算不出容量（或被判无效） | `normSlotMod()` / `normCfg()` 在 `load()` 里把三种来源（当前槽位、武器槽位与各套配置）全部归一成扁平 `{n, rank}` |
| 配置切换报错就卡死 | `switchCfg()` 内任何异常都会中断，按钮从此没反应 | 拆成 `switchCfg()`（try/catch + 兜底清空并切换）与 `switchCfgInner()`，异常写 `window.__errs.cfg` |

### 光环极性的补全（2026-11-28）

- 数据来源：**官方 wiki `wiki.warframe.com`** 的 `Module:Warframes/data`（170,256 字符，`AuraPolarity` 字段）。
- 校验方式：把 wiki 解析结果与本项目已经用了很久的 **DE 官方导出**（`raw/Warframes.json` 的 `aura` 字段）逐条对照 —— **111 个一致 / 1 个冲突（Jade，DE 写 vazarin，wiki 写 `{ "Aura", "Vazarin" }`，即双光环）/ 3 个 DE 缺值但 wiki 有值**。一致率足够高，才允许用它补缺。
- 只补了 DE 导出漏填、且 wiki 明确写 `AuraPolarity = "Aura"`（= 万能极性）的三个：**Dante / Protea / Protea Prime** → 项目里记作 `omni`。
- 其余 6 个（Excalibur、Helminth、Nekros、Nekros Prime、Sevagoth、Sevagoth Prime）在官方 wiki 模块里**没有 `AuraPolarity` 字段**，保持「未极化、可在界面手动点选」，不猜。
- 复现脚本：`fill_aura.py`（CDP 拉模块原文 → `raw/wiki_frames.lua` → 复用 `fetch_powers.py` 的 `load_lua_tables_at()` 确定性解析 → 与 DE 对照 → 输出 `raw/aura_fill.json`）。

### 2026-11-29 MOD / 赋能 / 同伴 三项处置

- **普通 MOD 的词条映射（81~85 张全 null 键）**：逐张核对后的结论是——这批 MOD 全是 **Exilus / 位移 / 抗性 / 触发 / 资源** 类，效果**不落在**面板的 10 个字段（生命/护盾/护甲/能量/技能强度/持续/范围/效率/冲刺/施法）上：
  - 抗性 16（毒抗 / 钻石皮肤 / 隔热 / 火焰防护…）
  - 位移机动 20（磁浮 / 全面驱动 / 空飞俯瞰 / 机动冲撞…）
  - 资源 13（均衡点 / 猎人肾上腺素 / 狂暴化 / 生命转换…，都是**触发时**回复或加成）
  - 控制抵抗 4（顶天立地 / 翻滚防护…）、侦测 4（敌人感应 / 盗贼天赋…）、护盾恢复 4（快速充能…）、其他 24（适应 / 电流长矛 / 保温服…）
  - 因此**不做数值映射**（硬映射会把「子弹跳时减伤」算成护甲），改为在选择器里给这些 MOD 打标「无面板效果」+ 悬停说明，效果文本照旧展示。这是按「带触发条件只显示效果、不计算」的同一原则处理。
- **赋能**：`DROP_TEXT_ONLY = False` —— 124 条全部保留；带触发条件的（29 条有 `cs`）按「当前 → 触发后」预览，其余（94 条只有层数/概率/资源类描述）只在「联动 · 赋能」里显示文本，不进基础面板。`applyArcane` 与 `arcStats` 只吃静态词条与换算型（电池）。
- **部件式同伴**：按用户决定从数据中移除 7 只（拜拉/铎玛/骸克猎犬、拉姆比欧/尼丘斯/欧罗若恐鸟）——官方 wiki 只有它们的武器伤害与暴击，没有 `health/shield/armor/power`，留着只能是空壳。`build_comp.py` 里 `DROP_UNITS` 常量控制，重建后 **units 99 → 92**（同伴 41 → 34，机器 24 → 17）。

### 2026-11-29 两次数据清理（按用户决定）

- **近战架势子类全部补齐**：31 把此前 `stf` 为空（装架势时不筛选）的近战，现在全部有家族。取法是官方 wiki 武器页的分类：`action=query&prop=categories&titles=…`（**分类名是单数**：`Sword` / `Dual Sword` / `Polearm` / `Hammer` / `Fist` …，需要一张单数→`Mods.json` compatName 的别名表）。生成物 `raw/stance_fill.json`（31 条，键为英文武器名），`build_gear.py` 里 `STANCE_FILL` 优先于关键词法，重建后 **225/225 把近战都有 `stf`**。
- **赋能从 125 条收敛到 31 条**：按「无法换算到面板」的标准，去掉 94 条（只剩触发层数/概率、面板无对应字段的那批）；`build_arcanes.py` 里 `DROP_TEXT_ONLY = True` 控制，需要恢复改成 `False` 重跑即可。保留的是：静态词条 4 条、条件词条 25 条、换算型（电池）1 条、以及 `赋能·坚韧`（`app.js` 的 `applyPersistence()` 按文本特判）。分布：战甲 15 / 主手 6 / 副手 7 / 近战 3。
- **MOD 结构化词条**：按用户决定「带触发条件的本来就只显示效果、不做计算」，所以 **337 张 null 键保持现状**，不做批量映射（补的是显示的文本，不是数值）。

### 四类"看着缺、其实缺的东西不一样"的缺口（2026-11-29 盘点）

| 缺口 | 具体缺什么 | 影响 | 能否补 / 怎么补 |
|---|---|---|---|
| **部件式同伴本体属性 7 只**（拜拉/铎玛/骸克猎犬、拉姆比欧/尼丘斯/欧罗若/帕拉恐鸟） | 缺 `health / shield / armor / power` 四个字段本身（官方 wiki 的同伴模块里这几条只有 `TotalDamage / CritChance / StatusChance / FireRate`，没有本体属性） | 同伴卡只显示武器面板，不显示生命/护甲 | 需**逐部件页**取基础值再按组装公式合成；官方没有成品数值与公式页，只能人工整理并标注来源 |
| **近战架势子类 31 把** | 缺「这把武器属于哪个架势家族」（Swords / Dual Swords / Heavy Blade / Polearms…），`stf` 为空时列出全部架势 | 这 31 把近战装架势时不筛选，可能选到装不上的 | **可补**：逐把抓官方 wiki 武器页的「类型」字段（如 佐伦双斧 = 双剑，不是重刃），写成 `STANCE_FILL` 表；关键词法已验证会判错，必须逐条核对 |
| **MOD 结构化词条 337 张** | 缺的是「中文标签 → 面板键」的映射，不是缺数据：`s[i][0]` 全是 `null`（分布：普通 85 / 光环 32 / 集团卡 220） | 这些 MOD 只能显示中文效果文本，不能按属性搜索、不进面板计算 | 光环 32 张多为「队友/敌人向」本就不该进面板；集团卡 220 张多为机制型（时序/层数），难数值化；**真正可补的是普通 MOD 的 85 张**——扩展 `build_data.py` 的标签→键表（hp/shield/armor/energy/str/dur/rng/eff/sprint/cast）即可 |
| **赋能联动 94 条** | 缺的不是数据，是**建模规则**：这些效果是「触发时给层数/概率」（赋能·优雅「9% 几率每秒回血」、定理·感染…），面板没有对应字段 | 只能在「联动 · 赋能」里显示文本，不参与计算 | 需为每条单独写公式（如「触发后每秒回 X% 最大生命」可映射到 hp 回复字段），属功能扩展而非补数据 |

### 导出（文本 / 长图 / 分享链接）

- 官方没有导出功能，三种导出都是本项目的便利功能：
  - **文本**：按板块罗列，供贴给外部 AI 分析（`exportText`）。
  - **长图**（`downloadLongImage`）：canvas 1240 宽，包含配置名、时间戳、战甲名与容量、11 项面板、逐张 MOD 卡（按稀有度上色，含等级与消耗）、武器清单与容量、页脚数据来源；文件名 `warframe-mod-<战甲>-<时间>.png`。
  - **分享链接**（`shareState` / `shareUrl` / `loadFromHash`）：整套配卡序列化成紧凑 JSON（`v/f/r/x/c/s/p/a/a2/e/ar/sh/w/W`），URL-safe base64 放进 `#b=`；打开链接即还原战甲、反应堆/Exilus 开关、8 槽 + 光环 + Exilus 的 MOD 与等级、槽位极性、赋能（名字+等级）、源力石（颜色/选项/是否 Tauforged）、8 个装备板块的武器及其槽位、架势/功能槽。链接不含 `localStorage` 依赖，换机器也能开。
- 序列化必须用**扁平结构**：`S.slots[i].mod` 是 `{n, rank}`（不是 `{mod:{n}}`），`S.arc[key]` 是名称数组、`S.arcR[key]` 是等级数组，`S.shard[i]` 是 `{c, o, tau}`。曾因写成嵌套导致 `Cannot read properties of undefined (reading 'n')`。

### 2026-11-29 同伴 MOD 本体属性映射

- 官方口径：同伴（守护 / 库娃 / 库狛 / 扑猎达赛 / 狐帕菲拉 / 疾冲者）与曲翼的**本体**只有生命 / 护盾 / 护甲 / 能量四项可被 MOD 改变，武器面板另算。
- 之前的状态：`computeBody(unit, slots)` 算法已接，但同伴 MOD 的词条键几乎全是 `null`（`build_comp.py` 的 `STAT_KEYS` 只覆盖武器词条），所以强化活力 / 金属纤维 / 精算蓄能这类 MOD 装了不涨。
- 修法（`wf-calc/build_comp.py`）：`STAT_KEYS` 顶部加入本体属性段 `最大生命 / 生命值 / 生命上限 / 生命 → hp`、`护盾容量 / 最大护盾 / 护盾 → shield`、`护甲 → armor`、`最大能量 / 能量上限 / 能量 → energy`；并在 `parse_line()` 末尾加排除规则——标签含 `恢复 / 延迟 / 速率 / 再生` 时不判为上限值（否则「护盾恢复 +90%」会被当成最大护盾 +90%）。
- 结果（`cdata.js` 189,854B，mods 237）：`构造强化`（Enhanced Vitality）→ `hp` 满级 **+250%**、`金属纤维`（Metal Fiber）→ `armor` **+250%**、`精算蓄能`（Calculated Redirection）→ `shield` **+250%**；`加速充能`（护盾恢复）不再误映射。
- 验证：搬运者（生命 560）装 `构造强化` 满级 → **1960**（+1400），面板数值旁显示绿色 `+1400`。

### 2026-11-29 面板联动补全（武器 / 同伴 / 源力石）

排查方法：把 `data.js` / `wdata.js` / `gdata.js` / `cdata.js` 里所有 MOD 词条键做全量统计（33 种键），再逐板块核对「属性 × 来源（MOD / 赋能 / 源力石 / 套装）」是否都进面板。

**之前遗漏、本轮补上的三项：**

| # | 遗漏 | 表现 | 修法 |
| --- | --- | --- | --- |
| 1 | 同伴 / 曲翼的**本体属性不吃 MOD** | 搬运者装「强化活力」后生命仍是基础值；战甲能吃到 MOD，同伴不能 | `wengine.js` 新增 `computeBody(unit, slots)`（按 `statEntries` 累加 hp/shield/armor/energy 百分比，并重算 `dr`），`app.js` 改用它，数值旁显示绿色增量 |
| 2 | 紫罗兰源力石「主要武器电击伤害」被当成**通用伤害** | 面板总伤涨、元素不涨 | `shard.js` 该选项 `k` 改为 `dmg_electricity`；`computePanel` 的 `opts.bonus` 支持元素键（`dmg_*` 进 `bonusElem`，并入元素合成） |
| 3 | `shardWeaponBonus` 白名单过窄 | 只会传 `dmg/crit/critdmg/status`，元素键被丢弃 | 改成 `var out = {}` 收集任意键 |

**顺带修的操作性问题：** 同伴 MOD 池里混入其它同伴的专属 MOD（如给搬运者出现库狛的「保护」）→ `unitPool` 增加 `if (m.c === 'augment' && m.w && m.w !== w.en) return false;`。

**核对结论（属性矩阵）：** 武器侧 16 类面板数值全部有来源通路（IPS/元素/暴击几率/暴击倍率/暴击期望/触发/多重/射速与攻速/弹匣/装填/穿透/攻击范围/连击时间/投射物速度/单次总伤害），其中派系伤害（Bane 系列）官方为独立最终乘区，本项目不建模，其 MOD 词条为空、不影响面板。

### 板块展开 / 收缩（2026-12-01）

- 官方游戏内没有这个概念，属于**纯界面**功能：每个卡片标题栏右上角有一个箭头（`▾`），点一下把该卡的内容收起，箭头转成 `▸`；再点展开。
- 作用范围是**所有卡片**：6 个板块（战甲 / 主武器 / 副武器 / 近战 / 同伴 / 空战）、顶部「极化建议 / 福马消耗」，以及板块内部的每张卡（战甲属性面板、战甲 MOD 配置、执行官源力石、技能、显赫武器 / 显赫同伴、每把武器卡、每张同伴与曲翼卡）。
- 实现：`assets/app.js` 的 `applyFolds()` 在**每次渲染后**遍历 `.card` 补按钮并恢复状态（卡片内容会被重渲染，DOM 上的 class 会丢，所以状态必须存在 `S.fold` 里，随存档持久化）；点击走 `document` 上的事件委托（`toggleFold`），重渲染后无需重绑。
- 折叠键：板块用 `#<section id>`，板块内的卡片用 `<板块 id>/<标题首段文字>`（例 `frameBoard/战甲属性面板`、`primaryBoard/拉特昂`）；同键冲突时追加 `#n`。
- CSS：`.foldable.collapsed > *:not(.card-h) { display: none }`——只隐藏标题栏以外的子节点，所以板块的 `.wf-screen` / `.board-shard` 会一起收起；箭头旋转 `.card-fold i`。折叠宿主是 `.card` **和** `.board-inner`（武器 / 同伴 / 曲翼卡的根节点是后者）。
- 顺带：顶部导航点「主武器」这类按钮时，若目标板块处于收起状态会**先展开再滚动**（否则会滚到一个只剩标题的细条）；滚动高亮补上了同伴 / 空战两个板块。

### 数值一律按满级显示 + 联动配色（2026-12-01）

用户要求：**默认战甲 / 武器都是 30 级，所有数值按满级 MOD 计算**，界面上不再出现「没升级的数值」。落地成两条规则：

1. **只显示当前（满级）值** —— 技能数值行原来是「基础 → 当前」双值，现在只渲染加成后的单个值；原值移到 `title` 悬停提示（`原值 250 · 当前 325`）。技能耗能同理（`满级面板耗能 17.5（基础 25）`）。面板 / 武器词条本来就是满级值，保持不变。
2. **联动配色**：比较对象是「未装 MOD 的原值」（战甲取 `data.js` 的 30 级基础值，武器取基础面板 / `weapon.cc` 等，显赫武器的基础伤害已含技能强度）。
   - 高于原值 → 绿色 `#6fbf73`（`up`）；低于原值 → 红色 `#e0574c`（`down`）；相等 → 中性色。
   - 旁边保留差值：战甲面板是绝对值（`540 +270`），技能是百分比（`1300 +30%`），武器词条是百分比（`触发几率 15% +25%`）。
   - **例外**：装填速度（`reload`）越低越好，差值取负时判为 `up`（绿）。
   - 实现：`assets/app.js` 的 `numOf / pctDelta / markUpDown / numNode`；战甲面板 `renderPanel`、技能 `abilityCell`、本体属性 `ustat`、武器 `wdmg / wnum / extra` 全部走同一套。`assets/wengine.js` 的 `computePanel` 额外返回 `baseDmg`（每个伤害类型的原值）用于伤害行对比。
   - 守卫：tests/test.js 新增 5 条（helper 存在、技能不再输出双值、绿/红 CSS、`baseDmg` + 装填速度反转、原值 tooltip）。

### 游戏内同款三栏布局（2026-12-01）

对照游戏内 MOD 界面（用户提供的参考截图）重排，**纯界面**改动，不动任何计算：

- **三栏**：左 = 容量 + 属性面板（战甲再加技能图标）｜中 = 名称 + 配置一/二/三 + 槽位｜右 = 赋能竖排。
- **三行四列**：#modGrid 自身是 4 列网格，#topRow / #auraRow / #exilusRow / #slotsGrid 全部 `display: contents`，让**首行与 8 个槽成为同一个网格的子项** —— 于是首行第 2 格是光环、第 3 格是 Exilus，左右上角自然空出（对应游戏里光环在左上、Exilus 在右上）。Jade 有两个光环槽时隐藏 #mgSpacerL，两个光环占满首行。
- **技能**：左栏底部是图标（被动 ◇ + 1~4），**点击才显示数值**（浮层 #abilityDetail），默认 AB_SEL = -1 不展开；双形态战甲（Sirius & Orion）是 9 个图标，形态名只出现在详情标题，不挤图标标签。
- **武器类复用同一套**：renderWeaponCard 生成 `.wf-screen.wscreen`（左容量 + 伤害/本体属性 + 联动；中名称 + 配置 + 8 槽 + 架势/功能槽 + 极化小结；右赋能）；没有赋能槽的板块（同伴、同伴武器、曲翼、曲翼近战）用 `.wscreen.no-arc` 走两栏。
- **赋能数量沿用官方**：战甲 2、武器（主/副/近战）各 1、曲翼枪械 2（一主一副）、其余 0 —— 右栏按 ARC_COUNT 自动渲染，不写死。
- **断点**：≤1180px 右栏转横排，≤720px 整屏单列、槽位降两列。
- 守卫：tests/test.js 新增 6 条（三栏栅格、display: contents 规则、四个新容器 id、`.wf-screen wscreen`、技能图标 + 点击看数值、左栏单列化）。

### 武器卡按游戏内 MOD 界面重排（2026-12-01）

按用户提供的游戏内截图（手枪 / 近战 MOD 界面）重排武器卡，**纯界面**改动，不动计算：

| 区域 | 现在的样子 |
| --- | --- |
| 左栏 | 顶部容量数字（`0 / 60`）+ 容量构成说明；面板拆成**两段**——「主要」（射速/攻速 → 多重射击 → 弹匣容量 / 装填速度 / 攻击范围 / 连击时间等额外词条）与「伤害」（暴击几率 / 暴击倍率 / 暴击期望 / 触发几率 → IPS 与复合元素 → 总计） |
| 卡片头 | 「完成扩容」按钮（点击切换奥罗金催化剂，`已扩容` 表示已装）；**显赫武器不渲染该按钮**（自带催化剂） |
| 中栏 | 名称行（类别 · MR · 等级 30）+ 配置一/二/三；近战/利爪的**架势槽单独一行、排在网格左上角**，其下 8 个普通槽 2 行 × 4 |
| 右栏 | 上「赋能」（按 ARC_COUNT，武器 1 个）、下「功能槽」（Exilus）；同伴 / 同伴武器 / 曲翼没有右栏 → `.wscreen.no-arc` 两栏 |

- 10 槽单位（同伴本体）用 `.wslots.five` 排成 **2 行 × 5 列**，与游戏一致。
- 武器卡栅格是 `300px / 1fr / 220px`（右栏比战甲的 108px 宽，因为要同时放赋能与功能槽）；≤1180px 右栏转横排并收窄左栏，≤720px 单列。
- 死规则已清：`.wspecial`、`.wstance`、`.wf-cap .wcat`、`.wscreen.no-arc`（后者并入 `.wf-screen.wscreen.no-arc`）。
- 守卫：tests/test.js 新增 6 条（右栏 220px + no-arc 两栏、主要/伤害两段、完成扩容按钮 + 显赫武器不显示、架势独立一行 + 10 槽五列、右栏 wex 功能槽、cfgbar 顶对齐）。

### 显赫同伴的利爪（薇娜丽的利爪，2026-12-01）

- Khora / Khora Prime 的显赫同伴武器不再借用动物通用的「利爪」，独立成 `薇娜丽的利爪` / `薇娜丽的利爪 Prime` 两个单位（`tools/build_comp.py` 生成 `data/cdata.js`）。这样卡面名字就是游戏内名字，且与动物同伴的「利爪」配卡互不干扰。
- 名字与架势：英文名 `Venari Claws` / `Venari Prime Claws` 取自官方 wiki 同伴模块 `raw/wiki_companions.lua` 的 AttackName；中文名与固定架势名都是「薇娜丽的利爪（Prime）」。数据字段 `fx: 1`（架势固定）+ `stn`（固定架势名）。
- 数值：伤害 / 暴击 / 触发取自 `raw/wiki_companions.lua` 的 Attacks（薇娜丽 切割 40、Prime 切割 55；暴击 20% ×2、触发 20%）。wiki 爪击表不给多重与攻速，按 1 计（与「利爪」同口径，`src: wiki:Claws (Beast)`）。
- 架势槽：不可更换、不可用 Forma 改极性（与显赫近战同规则）。固定架势恒与槽位极性匹配 → 容量 +5 × 2 = +10，即 30 × 2（自带催化剂）+ 10 = 70。
- 薇娜丽 / 薇娜丽 Prime 的极性改为官方 wiki 给出的 `Penjaga / Madurai / Vazarin / Naramon`（原先是 `build_comp.py` 里手写的 `vazarin / vazarin / naramon`）。
- 近战型判定统一走 `isMeleeLike(w)`（`w.s === 'melee' || w.n === '利爪' || !!w.fx`）：`assets/app.js` 的 `weapConfigs` / `weapBuild` / 架势行 / 左栏「攻击速度」标签 / 卡头「攻速」标签共用一处，避免固定架势单位被当成枪械显示「射速」。
- 守卫：`tests/test.js` 断言固定架势单位与架势名、两把利爪的伤害、`exaltCompClaw` 映射、`if (w.fx)` 的容量分支、`fixedStance: true, exaltComp: true` 的渲染调用、`isMeleeLike` 统一判定、`CLAW_HOST` 已移除。
## 四、改动规程（避免重复返工）

1. **先改本文件**的对照表（状态列写清 ✅ / △ / ❌ 与原因）。
2. 改 `assets/engine.js`（战甲）/ `assets/wengine.js`（武器）——计算只放这两个文件，`assets/app.js` 只做数据搬运与渲染。
3. `tests/test.js` 补断言，并同步更新本文件顶部的「对应 `test.js` N 条断言」——`tests/test.js` 末尾有守卫断言会核对这个数字，写错会直接失败。
4. 数据侧改动（`tools/build_*.py`）必须能重跑且**生成结果字节一致**：`python tools/build_data.py && python tools/build_weapons.py && python tools/build_gear.py && python tools/build_comp.py`。
5. 任何「官方说 vs 我们写」的冲突，**以 wiki 原文为准并在此文件记录引文**，不要凭印象改。

### 常用命令

```bash
node tests/test.js               # 计算内核回归（359 条，含规则文件守卫）
node tests/audit_data.js         # 数据覆盖自查（缺口清单）
python tools/build_data.py       # 战甲 + 战甲 MOD → data/data.js
python tools/build_weapons.py    # 显赫武器 → data/wdata.js
python tools/build_gear.py       # 主/副/近战 + 武器 MOD → data/gdata.js
python tools/build_comp.py       # 同伴 / 曲翼 → data/cdata.js
python tools/fetch_zh2.py        # DE 官方简中导出 → data/zh2.js
python tools/build_powers_zh.py  # 技能简中 → data/powers-zh.js
```

### 目录约定

| 目录 / 文件 | 内容 | 规则 |
|---|---|---|
| `index.html` | 唯一入口 | 只引 `assets/*.js` 与 `data/*.js`（普通 `<script>`，不用 module / fetch，保证 `file://` 可用） |
| `assets/` | 运行时代码：`app.js`、`engine.js`、`wengine.js`、`cn-label.js`、`pol.css` | 唯一可手改的运行时代码；计算只改 engine / wengine |
| `data/` | 13 个生成的 `*.js` 数据文件 | **只由 `tools/build_*.py` / `fetch_*.py` 生成，禁止手改**，改完必须重跑测试 |
| `tools/` | 构建、抓取、补数据、CDP 驱动 | 一律用 `os.path.dirname(os.path.abspath(__file__))` 定位，输出写 `../data` / `../assets` |
| `tests/` | `test.js`（回归 + 文档守卫）、`audit_data.js`（数据自查） | 改规则必跑 `node tests/test.js` |
| `raw/` | DE 导出与 wiki 原文缓存（约 24 MB） | 不进 git；缺失时先跑 `tools/fetch_mods.py` 等抓取脚本 |
| `docs/` / `dist/` / `_backups/` | 截图、打包产物、历史备份 | 不参与运行 |## 数据层：统一解析器与单一目录（2026-12-02，阶段一）

- **词条解析只有一个入口**：`tools/lib_parse.py`。四个构建脚本（`build_data` / `build_gear` / `build_comp` / `build_weapons`）一律调用 `parse_rows(levels, domain)`，禁止再在脚本里写标签→键的子串匹配。旧实现「`暴击伤害` 先命中 `伤害`」的错映射由此根除。
- **数值以英文 `levelStats` 为主**（DE 全量导出、每级完整），展示文本优先官方简中 `levelStats`；标签统一输出规范中文名（`KEY_CN`）。
- **词条行固定 5 位**：`[key, label, unit, [每级数值], mode]`。`mode` 三态：`p` 已计入面板计算；`d` 已解析但默认不计入（条件触发 / 对敌增伤 / 抗性等，只展示）；`n` 未建模（原文展示、不参与计算）。界面用 `app.js modeTag()` 显示「未计入面板 / 部分未计入 / 无面板效果」徽标，不再只看 key 是否为空。
- **武器 MOD 单一目录**：`gdata.js` 是唯一来源（含普通 / 集团 / 架势 / pvp）。`wdata.js` 的 `mods` 固定为空数组，显赫武器也从 `gdata` 取 MOD；`app.js` 的 `WMOD` 同时按中文名与英文名建索引，兼容旧存档。
- **pvp 过滤**：所有 MOD 条目带 `pvp` 标记（`uniqueName` 含 `/PvPMods/`）；战甲 / 武器 / 同伴三个池默认过滤 `pvp`。约定与存档无关，仅影响选择器。
- **霰弹集团卡**：`build_gear.py` 的 `mod_entry` 补齐 `Shotgun Mod` 的 augment 分支（酸蚀弹药 / 高效光束 / 福米orian 加速）。
- **套装字段**：`gdata` 的 MOD 也输出 `set` / `sv`（Umbra / Sacrifice 数值型套装生效所必需）。
- 守卫：`test.js` 断言词条第 5 位合法、暴击伤害只进 `critdmg`、pvp 标记与 uniqueName 一致、`WDATA.mods.length === 0`、架势 MOD 集中在 `gdata`（78 张）。


