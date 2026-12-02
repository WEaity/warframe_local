# Warframe 本地项目数据层审计（2026-12-02）

审计对象：`E:\warframe_local` 的 `data/*.js`、`assets/app.js`、`assets/engine.js`、`assets/wengine.js`、`tools/build_data.py`、`tools/build_gear.py`、`tests/audit_data.js`，并以 `raw/` 的 DE 官方导出做对照。

审计脚本（本次新增，只读，未改业务代码）：
- `tools/audit/audit_data_layer.js` → `tools/audit/data-audit-2026-12-02.json`
- `tools/audit/verify_raw_vs_built.py` → `tools/audit/raw-vs-built-2026-12-02.json`

---

## 0. 执行摘要

1. **这不是数据库项目**：没有 SQLite/SQL/CSV，数据层是 13 个 `data/*.js` 全局脚本 + 启动时构建的 JS 对象索引，全部常驻内存。当前 2.46 MB 源码 / 432 KB gzip / Node 解析约 33 ms，**不建议为此引入 SQLite**；真正的问题是“派生数据是否正确、目录是否唯一、构建是否有门禁”。
2. **raw → data 的数值管线是忠实的**：119 个战甲字段差异 0；607 个 mod 的等级数差异 0；571 把武器除 225 条 `ms: null → 1.0` 默认值外无差异；45 条未构建的是 Zaw 部件。未发现编造数值。
3. **但派生语义有系统性错误**：中文词条把“暴击伤害/处决伤害/异常状态伤害/伤害格挡”等 38 条错误映射成基础 `dmg`；6 条多词条行按 rank 取错值；4 条固定值（如 -6.2 血、-7.5 盾）被当百分比；19 张 mod 部分建模但不提示。面板会给出错误数字。
4. **最大结构问题是 G/W 双 mod 目录**：`gdata` 607 条中文 mod 与 `wdata` 531 条英文 mod 共享 528 个 `uniqueName`，270 KB 载荷重复，且字段/键集/数值不一致；常规武器走 G、显赫武器走 W，导致同一张 mod 在两条路径效果不同，显赫武器架势/功能槽候选为空。
5. **性能瓶颈不在计算**：`computePanel` 0.001 ms、`formaPlan` 0.004 ms；瓶颈是每次键入重建战甲 picker（最多 147 行）的 DOM、每次操作全量重绘全部板块（frame card/cfg、slots、panel、capacity、joint、arc、shard、abilities、exalted、gear、units、formaTop）并同步 `JSON.stringify + localStorage`。

优先级：先修 P0 正确性（映射/多行/固定值/双目录），再加 P1 构建断言与稳定 ID，最后做 P2 渲染与载荷优化。

---

## 1. 现状与证据

### 1.1 加载结构

`index.html:1057-1073` 顺序加载 13 个数据脚本，随后 `engine.js`、`wengine.js`、`cn-label.js`、`app.js`。没有按需加载、没有版本号、没有 schema 校验。

| 文件 | 字节 | gzip | Node eval |
|---|---:|---:|---:|
| `data/zh2.js` | 745,723 | 116,121 | 8.17 ms |
| `data/gdata.js` | 501,751 | 78,360 | 9.31 ms |
| `data/wdata.js` | 293,164 | 40,010 | 3.84 ms |
| `data/powers.js` | 225,426 | 44,420 | 2.02 ms |
| `data/powers-zh.js` | 198,398 | 51,505 | 1.59 ms |
| `data/cdata.js` | 190,585 | 30,213 | 3.13 ms |
| `data/data.js` | 148,217 | 28,195 | 2.54 ms |
| `data/adata.js` | 138,379 | 14,615 | 1.91 ms |
| `data/zh.js` | 48,546 | 19,828 | 0.98 ms |
| `data/passive-zh.js` | 16,128 | 4,563 | 0.55 ms |
| `data/powers-fill.js` | 5,409 | 2,432 | 0.40 ms |
| `data/sets.js` | 4,260 | 1,518 | 0.39 ms |
| `data/shard.js` | 3,017 | 973 | 0.45 ms |
| **合计** | **2,519,003** | **432,753** | **~33 ms** |

### 1.2 数据模型

| 数据集 | 规模 | 关键字段 | 问题 |
|---|---:|---|---|
| `WF_DATA` (`data.js`) | frames 119 / mods 397 | frame: `n,h,s,a,e,sp,pol,aura,prime,mr`；mod: `n,u,p,d,r,c,o,ry,x,s,t` | frame **无 `u`**；`mr` 全 0；mod 大量 `s` 行 key=null |
| `WF_GDATA` (`gdata.js`) | weapons 571 / mods 607 | weapon 含 `en,u,f,sp,stf,rng` 等；mod `n` 全中文，含 `en,c,x` | 重名“魔典”；`ms` 默认 1.0；`rng` 浮点噪声 |
| `WF_WDATA` (`wdata.js`) | weapons 28 / mods 531 | mod 全英文，`f` 为字符串，**无 `c/x/w/en`** | 与 G 重复 528 条；显赫池过滤失效 |
| `WF_CDATA` (`cdata.js`) | units 94 / mods 237 | companion/compweapon/archwing/archgun/archmelee | 名字全中文，无跨目录冲突 |
| `WF_ADATA` (`adata.js`) | arcanes 124 | frame/melee/primary/secondary | 未做深度校验 |
| `WF_SETS` (`sets.js`) | 13 套 | `cn/cols/n/tpl/vals` | D 引用 6 套不存在 |

运行时索引全部按**显示名**构建：
- `assets/app.js:6` `MOD = E.byName(D)`；`engine.js:428-434` 用 `m.n` 建 map。
- `assets/app.js:16-18` `WMAP/WMOD` 用 `w.n` / `m.n`。
- `assets/app.js:7` `FRAMES[f.n]`；`app.js:1096/1106` 把 G/C mods 合入 `WMOD`，仍按显示名。
- `assets/app.js:1867` `modOf(n) = MOD[n] || WMOD[n]`：同一张卡两个语言名会产生两个 key，靠调用方猜。

### 1.3 数据真实性基线

- `verify_raw_vs_built.py`：frames 119/120（缺 `Orion & Sirius` 别名），字段差异 0，极性差异 1（raw 的占位 `aura` 被正确过滤）；weapons 571/616，225 条差异全部是 `ms: null → 1.0`，45 条缺失全是 Zaw 部件；mods 607，等级数差异 0。
- 结论：**没有发现编造数值**；差异都能归因于默认值、取整、别名合并、Zaw 过滤。该脚本应升级为 CI 门禁（当前只打印，不失败）。

---

## 2. 诊断

### P0-1 双 mod 目录：重复、异构、行为分叉

证据：
- `data/wdata.js` 531 条 mod 中 528 条与 `gdata` 共享 `u`；W 独有仅 `Acid Shells`、`Efficient Beams`、`Fomorian Accelerant`。W mods 载荷 271.6 KB，其中约 270 KB 是同一批 mod 的英文副本。
- 同一 `u` 的字段：`f` 在 G 是数组、W 是字符串（528/528 不能直接相等）；数值数组 381 条相同、147 条不同；有效 key 集 G 多 32、W 多 14、相等 482，其中 12 条 key 数量相同但键不同（如 `Amalgam Organ Shatter` G=`dmg`、W=`critdmg`）。
- `assets/app.js:3833-3850` `weaponPool`：`w.gear` 为真走 `GD.mods`，否则走 `WD.mods`；`app.js:3841` 用 `m.c==='stance'`、`app.js:3848` 用 `m.x` 过滤。`WD.mods` 没有 `c/x`，所以**显赫武器的架势槽、功能槽候选恒为空**（`app.js:3836-3837` 的注释已承认两边混用会重复）。
- 常规武器（G，中文名）与显赫武器（W，英文名）因此走不同实现；`MOD`/`WMOD` 的显示名键又让 `modOf` 只能按调用场景猜。

影响：正确性分叉 + 270 KB 冗余 + 显赫武器功能缺失。这是本次最值得先做的结构修复。

### P0-2 中文词条映射：条件/限定伤害被当成基础伤害

证据：`tools/build_gear.py:261-262` 的映射顺序把通用 `('伤害','dmg')` 放在 `('暴击伤害','critdmg')` 之前，且用子串匹配；`VALUE_RE`（`build_gear.py:110`）要求行首是数字，导致中文条件句整行解析失败。

实测：
- G 有 **29 行** `key=dmg` 但 label 不是“伤害/近战伤害”：暴击伤害（13）、处决伤害、异常状态伤害（5）、震地攻击伤害、导引伤害、爆头伤害、弱点伤害、隐身时伤害、伤害格挡、重击时的近战伤害等。例：`弱点专精`、`肢解`、`破灭`、`画龙点睛`、`致命匿杀`、`近战元素师`、`霰弹枪元素师`、`角斗士 威猛`、`重锤射击`。
- C 有 **9 行**同类：`Helminth 凶恶终结`、`中空子弹`、`免疫抵御`、`关键焦点`、`咬碎`、`磁性核心`、`致命诱惑`（整句 label）、`血色刃缘`、`辐能利爪`。
- W 有 **9 条**英文条件标签也落到 `dmg`：`Condition Overload`、`Heartseeker`、`Impenetrable Offense`、`Killing Blow`、`Charged Chamber`、`Lasting Purity`、`Primed Chamber`、`Primed Charged Chamber`、`Spectral Serration`。其中 `Damage Block` 根本不是伤害。
- D 为 0（英文走精确匹配），说明问题集中在中文/宽松匹配路径。

影响：把 +100% 暴击伤害当成 +100% 基础伤害，面板伤害会被显著高估；把“格挡伤害”当增伤则方向都错。共 47 行（38 中文 + 9 英文）需要修正。

### P0-3 多词条行：按 rank 取到别的行

证据：`assets/engine.js:40-44` 的 `statValue(stat, rank)` 直接 `vals[rank]`。当同一等级有多条不同词条都映射到同一个 key 时，`build_gear.py` 的 `stats` 字典按行追加，`vals` 长度不再是 `r+1`，按 rank 索引就会取错。

实测坏行：
- G 5 条：`易爆速返`（`dmg_blast`/爆炸半径，len 8，r 3）、`空尖弹`（`dmg`/暴击伤害，len 12，r 5）、`细心瞄准`（`dmg`/爆头伤害，len 12，r 5）、`绝壁强攻`（`dmg`/伤害格挡，len 8，r 3）、`诡文枭主之鄙`（`dmg`/近战伤害，len 12，r 5）。
- W 1 条：`Galvanized Acceleration`（`projspeed` 10 行，长度 1..10，r=10）。
- D 77 行、C 97 行均 0 坏行。

影响：这些 mod 在非满级/特定等级显示和计算的数值可能来自另一行；属于“看起来有数、其实错位”。

### P0-4 固定值被当百分比

证据：`assets/engine.js:170-183` 只按 key 求和，然后 `hp = round(h * (1 + sums.hp/100))`、`shield` 同理；没有 flat 通道。

实测 D 4 条（unit 为空、raw 官方文本是固定值）：
- `Adept Surge`：`-6.2 Health`
- `Quick Charge`：`-5 Shield Capacity`
- `Rising Skill`：`-7.5 Shield Capacity`
- `Tempered Bound`：`+7.5 Shield Capacity`

例：270 血的 Excalibur 装 `Adept Surge`，应 -6.2 血，当前 -6.2% ≈ -17 血；270 盾装 `Rising Skill`，应 -7.5 盾，当前 -20.25 盾。数值方向对、量级错。

注意：这 4 张的 `u` 都含 `/PvPMods/`，是 Conclave mod；它们本不该出现在 PvE 池（见 P0-6）。所以正确顺序是：先按 PvP 分流排除；如果以后做 PvP 模式，再给它们补 flat 通道。不要为了修这 4 条而给 PvE 池加一套 flat 语义。

补充：`Serrated Edges` 的官方中文文本是 `5％的伤害转换为穿刺`（全角 `％`），`unit` 为空，当前被当 flat 穿刺伤害；它同样是 PvP mod（`u` 含 `/PvPMods/`）。G/C 另有 24/2 条非 % 行；`punch/range` 在 `wengine.js` 里按 unit 区分 flat/percent（正确），不能一概而论。

### P0-5 部分建模静默

证据：`assets/app.js:2335-2336` 只在“所有 `s` 行 key 都为 null”时标“无面板效果”；部分行为 null 的部分不提示。

实测 D：397 张 mod、468 行词条、391 行 key=null、77 行有效；**60 张 mod 有至少 1 行有效（41 张全映射 + 19 张部分映射）**，333 张全 null，4 张无词条。按类别：normal 141 张中 56 张有效、85 张全空；aura 36 张中 4 张有效；augment 220 张全部 0 有效行。19 张 mixed 包括 `Archon Continuity`（dur + 未知）、`Archon Flow`（energy + 未知）、`Archon Intensify`、`Archon Stretch`、`Archon Vitality`、`Constitution`、`Cunning Drift`、`Endurance Drift`、`Power Drift`、`Umbral Fiber/Intensify/Vitality`、`Adept Surge`、`Adrenaline Boost`、`Amar's Anguish`、`Calculated Spring`、`Quick Charge`、`Rising Skill`、`Tempered Bound`。

影响：用户以为“这张卡只加这一项”，实际另一半没算；这是比“全空”更危险的静默错误。

### P0-6 Conclave mod 混入 PvE 池

证据：G/D/W 均未按 `u` 的 `/PvPMods/` 路径分流，也没有 `isPvp` 字段（raw 本身不带）。实测：
- D：397 张中 26 张 `u` 含 `/PvPMods/`（如 `Adept Surge`、`Adrenaline Boost`、`Air Thrusters`、`Anti-Flak Plating`、`Anticipation`）。
- G：607 张中 105 张（65 mod、19 augment、21 stance；如 `一剑在手`、`上升打击`、`埋伏射击`、`凶途恶径`）。
- W：531 张中 84 张（如 `Air Martial`、`Heartseeker`）。
- `assets/app.js:2193` `modPool`、`app.js:3833` `weaponPool` 都没有 PvP 过滤；`c` 字段也不区分。

影响：PvE 配卡里能选到 Conclave 专用 mod/架势；其中就包括 P0-4 的 4 条固定值错误。对用户是“能装但不能用/数值不对”的双重误导。

修复：构建时按 `u` 打 `pvp:true`，PvE 池排除；若未来做 PvP 模式再单独出池。成本约 0.5–1 人日，收益是直接去掉一类错误数据。



### P1-1 用显示名当主键

证据与后果：
- G 武器重名“魔典”2 条：`TnDoppelgangerGrimoire`（total 25，分身/召唤物）与 `TnGrimoire`（total 150）；`WMAP[w.n]` 后者覆盖前者，但前者仍进入武器选择列表。应按 `u` 去重并排除非玩家可获取条目。
- `augOwner`（`app.js` 约 2185）用 `owner` 字符串 + Prime 后缀正则匹配战甲；`G.mods` 有 9 个 `w` 不是任何武器 `en`（`Thrown`、`Unique`、`EFV-8 Mars`、`Dual Daggers`、`Whips`、`AX-52`、`Daggers`、`Polearms`、`EFV-5 Jupiter`），因为 `w` 存的是 `compatName`。
- `sets` 用英文套装名；D 引用 6 套不存在：`Hawk`、`Ashen`、`Boneblade`、`Raptor`、`Spider`、`Femur`（分别对应 `Aero Vantage`、`Carnis Carapace`、`Jugulus Carapace`、`Motus Signal`、`Proton Pulse`、`Saxum Carapace`，各 1 张；`sets.js` 没有这些套的件数/加成文本）。
- G 架势 `k` 仅 `Bayonet` 无对应 `stf`。

建议：`u` 作为主键，显示名只做别名；`ownerU`/`compatU`/`setU` 做外键。这样既不依赖语言，也不怕改名。

### P1-2 真实性与完整性缺口

- **5 个战甲 `aura=null`**：`Excalibur`、`Nekros`、`Nekros Prime`、`Sevagoth`、`Sevagoth Prime`（raw `aura` 为 `None`；`Dante`/`Protea`/`Protea Prime` 的泛型 `aura` 已用 `WIKI_AURA_FILL=omni` 处理，这 5 个没补）。后果：`engine.js:52-57` 对 null 极性返回 `none`，`auraGain`（`engine.js:82-90`）只给原值；官方匹配时是 2 倍、不匹配时是 0.8 倍，所以这 5 个战甲的光环容量会偏离官方（通常低估，具体取决于装哪张光环）。
- **Sirius & Orion 名称与数值错位**：raw 是两个形态——`Orion & Sirius`（350/270/300，aura naramon）与 `Sirius & Orion`（475/355/160，aura vazarin）。`build_data.py:160-165` 把前者改名后去重，保留先出现的 350 组，于是 built `Sirius & Orion` 实际是 Orion 的数值。`docs/AUDIT.md` 有记录，但 UI 只显示一个名字的一组数值，容易误导。
- **data.js 的 meta 过期**：`data/data.js` 的 `meta.built` 是 `2026-11-25`，文件 mtime 是 2026-12-01；其他数据文件没有 `built`/来源/计数。无法判断某次面板结果对应哪版数据。
- **zh 对照冗余**：`zh.js` 1360 键，与 zh2 同时存在且译文一致的 922 条，仅 2 条冲突（`Gaseous Quake`：震地共鸣 vs 气体地震；`Sonic Siphon`：破碎声波 vs 音波虹吸）；`app.js:57` 让 zh2 永远优先，`zh.js` 实际只剩兜底价值。`zh2.mods` 1603 条中被 D/G/W/C 引用 1244 条，359 条未用（约 71 KB 原始字节），25 条仅有名字。
- **测试不是门禁**：`tests/audit_data.js` 只打印覆盖率；`verify_raw_vs_built.py` 只输出摘要。当前没有“数据一错就构建失败”的机制。

### P2-1 性能反模式

实测计算很便宜：`computePanel` 0.001 ms、`formaPlan` 0.004 ms、`weaponPanel` 0.002 ms。真正贵的是 DOM 和 I/O：
- `assets/app.js:1056-1078` `render()` 每次全量重绘所有板块（frame/slots/panel/arc/shard/abilities/exalted/gear/units/forma…）；`app.js:192-195` `save()` 每次 `JSON.stringify(S)` + 同步 `localStorage`。
- `assets/app.js:2302-2387` `renderModList` 每次键入 `body.innerHTML=''` 后重建全部行；`app.js:2451-2454` `input.oninput` 直接重渲染，无防抖。战甲 picker 实测上限 147 行（Atlas：141 张 normal + 6 张匹配 augment），约 1,700 节点/键。
- `assets/app.js:1467` 与 `app.js:2985` 重复声明 `makeWeaponSlot`（后者提升生效，前者是死代码）；`renderFormaTop2` 在 `app.js:1946` 的 try 里调用、`app.js:1948` 定义，属于防御式代码坏味道。
- 载荷重复见 P0-1；`powers.js` + `powers-zh.js` 共 423 KB 只在查看战甲技能时用，却随首屏加载。

---

## 3. 建议（按优先级）

| 优先级 | 动作 | 预期收益 | 实施成本 | 主要风险 |
|---|---|---|---|---|
| P0 | 修中文/英文词条映射：精确匹配优先，拆出 `critdmg`、`faction`、`conditional`，`伤害` 只匹配整词 | 47 行错误增伤归零；暴击/处决/元素条件卡面板回到正确量级 | 1–2 人日 + 回归样例 | 会改变现有面板数字，需版本说明 |
| P0 | 修多词条行：按“行”保留 `[label, unit, vals]`，或按 key 合并成 per-rank 数组；禁止 `vals[rank]` 跨行取 | 6 条坏行归零；等级切换数值可信 | 0.5–1 人日 | 需要重跑全部 mod 的等级断言 |
| P0 | PvP 分流：按 `u` 含 `/PvPMods/` 打 `pvp` 标记，PvE 池排除（D 26 / G 105 / W 84 条，跨目录） | 去除 215 条目录条目（跨目录）；连带消除 4 条固定值误算 | 0.5–1 人日 | 若未来要做 PvP 模式需另建池 |
| P0 | 固定值/百分比分流：`unit` 为空且官方文本是固定值 → 新 `flat` 通道；`％` 归一化（在 PvP 分流之后处理） | 4 条 D + `Serrated Edges` 正确；血/盾量级不再错 | 1 人日 | 引擎/显示都要改，需快照 |
| P0 | 合并 G/W 为单一 mod 目录：按 `u` 去重，保留 `names:{en,zh}`、`c/x/f` 并集，构建一次；app 只用一个池 | 去掉 ~270 KB 重复；显赫武器架势/功能槽恢复；消除 528 条字段分叉 | 3–5 人日 | 显赫武器数值会变，需全武器快照 |
| P0 | 数据修正：魔典按 `u`/类型去重；Sirius & Orion 保留双形态或明确标注；5 个 aura 按官方 wiki 补齐并附来源 | 选择列表/容量/名称-数值一致 | 1–2 人日 | 不能猜极性；必须逐条引用 |
| P1 | 构建断言：计数、唯一 `u`、`r+1` 行、unit 白名单、owner/set/stance 外键、zh 覆盖；失败即退出非 0 | 防止上述问题回归；把审计变成门禁 | 1–2 人日 | 初期会有大量存量失败，需基线 |
| P1 | 稳定 ID：frames 补 `u`；`MOD/WMAP/FRAMES` 改 `byU`；augment `ownerU`、set `setU`；显示名做 alias | 改名/本地化/重名不再破坏查找；`augOwner` 正则可删 | 2–3 人日 | 存档/分享码若存名字需迁移 |
| P1 | 载荷裁剪：删除 `zh.js` 兜底（先证明无缺口）、裁剪 359 条未用 zh2、powers 按需加载 | 首屏 gzip 约 -70 KB；内存/解析下降 | 2–3 人日 | `file://` 下不能用 fetch；用动态 script |
| P2 | 渲染：picker 输入 120–200 ms 防抖；`DocumentFragment`；只重绘受影响板块 | 键入延迟明显下降，低端机受益 | 0.5–1 人日 | 需保证搜索即时感 |
| P2 | 持久化：`save()` 防抖 300–500 ms，避免每次 render 同步写 localStorage | 减少主线程阻塞/写放大 | 0.5 人日 | 崩溃时可能丢最后一次编辑 |
| P2 | 清理：删除重复 `makeWeaponSlot`、整理 `renderFormaTop2` try/catch | 可维护性 | 0.1 人日 | 低 |

### 建议的落地顺序

1. **先加断言，再改数据**：把 `audit_data_layer.js` 的关键检查改成 fail-fast，记录当前基线（允许存量失败清单），否则修完无法证明没引入新错。
2. **P0-2/3/4 一起做**：都在 `build_gear.py` + `engine.js` 的 stat 管线，统一成一个“stat row”模型，避免三次改同一处。
3. **再做 G/W 合并**：这是结构改动，放在正确性修复之后，用全量快照对比。
4. **最后做载荷/渲染**：收益可见但不动正确性，适合独立提交。

---

## 4. 数据真实性问题（单列）

**未发现编造源数据**。raw→built 的数值可逐项复核；`ms=1.0` 是“无多重射击”的合理默认，Zaw 部件被排除也合理，取整差异可解释。但以下属于“派生数据失真”，在修复前不应宣称面板数值准确：

1. 47 行限定伤害被当基础伤害（P0-2）。
2. 6 行多词条按 rank 取错（P0-3）。
3. 215 条 Conclave/PvP mod 混入 PvE 池（D 26 / G 105 / W 84），其中 4 条固定血/盾被当百分比、`Serrated Edges` 全角 `％` 被当 flat（P0-4、P0-6）。
4. 19 张 mod 部分建模但不提示（P0-5）。
5. `Sirius & Orion` 用 Orion 的数值挂在 Sirius 的名字下；官方两个形态都存在（P1-2）。
6. 5 个战甲 aura 缺失导致光环容量按“无极性”计算；这是缺口，不是假数据，但会影响结果（P1-2）。
7. 中文对照有 2 处冲突（`Gaseous Quake`、`Sonic Siphon`），当前 zh2 优先；若未来切回 zh.js 会改变显示名。

建议在 UI/README 标注：数据版本、模型覆盖范围（哪些词条未参与面板）、默认值假设（`ms=1`、Zaw 排除、Sirius 形态选择）。这样“官方数据”与“本工具的派生模型”边界清晰。

---

## 5. 性能反模式（单列）

1. **全量重绘 + 同步持久化**：`render()` 每次重绘全部板块（frame card/cfg、slots、panel、capacity、joint、arc、shard、abilities、exalted、gear、units、formaTop），`save()` 同步写 localStorage；应拆分板块、防抖持久化。
2. **键入即重建列表**：`renderModList` 每次输入重建最多 147 行（战甲池）；应防抖 + `DocumentFragment`，或先隐藏不匹配行。
3. **重复载荷**：`wdata` 270 KB 与 `gdata` 重复；`zh.js` 基本被 zh2 覆盖；`powers*` 首屏加载但低频使用。
4. **无按需加载**：`index.html` 一次性加载 2.46 MB；静态 `file://` 场景可用动态 `<script>` 注入按需加载，避免 fetch 的 CORS 限制。
5. **不是 N+1**：`modPool` 过滤 397 条、`label()` 有 `CN_LOWER` 缓存，计算量很小；不要为“查询优化”引入 SQLite/虚拟列表，当前规模不需要。
6. **死代码/重复定义**：`makeWeaponSlot` 两份；`renderFormaTop2` 的 try/catch 会掩盖真实错误。

---

## 6. 风险与验证方式

### 6.1 回归快照（改任何 P0 前后必做）

- 战甲：119 个 frame × 固定 mod 组合（含光环、暗影、集中、持久、简化、川流、随机 3 张），导出 `computePanel` 全字段。
- 武器：571 G + 28 W × 固定 build（含紫卡关闭、固定元素/暴击/多重），导出 `weaponPanel` 的 total/crit/status/avg。
- 对比脚本按 `u` 对齐，输出“仅预期字段变化”的白名单；非白名单差异即失败。

### 6.2 解析器单测

用官方原始中文/英文行做表驱动：
- `+100% 暴击伤害` → `critdmg`，unit `%`，vals 正确；
- `目标身上的每种异常状态可增加 +13.3% 近战伤害` → `dmg` + `conditional`，不能静默当无条件；
- `-6.2 Health` → `flat:hp`，不是 `%`；
- 多行同 key → 每行独立 `vals`，rank 不跨行；
- `5％` → `%`，不是 flat。

### 6.3 构建门禁

- `verify_raw_vs_built.py` 对 225 条 `ms` 默认、45 条 Zaw、1 条 Sirius 别名建立显式白名单，其余差异退出 1。
- `audit_data_layer.js` 增加断言：`u` 唯一、`len(vals)==r+1`、unit ∈ {`%`,``}、owner/set/stance 外键、aura 非空（或显式豁免）、`c` 合法。
- `tests/audit_data.js` 从“打印”改为“断言 + 退出码”，接入 `npm test`/CI。

### 6.4 性能验证

- Chrome Performance：记录首屏 `DOMContentLoaded`、picker 键入 10 次的 long task、`render()` 单次耗时。
- 目标：键入 p95 < 50 ms；首屏 gzip < 350 KB；`save()` 不进入 long task。
- 注意 `file://` 约束：若改 JSON+fetch，必须同时提供本地 HTTP 启动方式；否则保留 `<script>`。

### 6.5 迁移风险

- 显示名改 `u` 会影响存档/分享码（若存的是名字）：加 alias 迁移表，旧名 → `u`，读入时自动转换。
- 合并 G/W 会改变显赫武器数值与候选列表：先发“数据模型 v2”说明，保留一版旧数据回滚。
- 补 aura 必须逐条引用官方 wiki/游戏内截图；禁止按“看起来应该”填写。

---

## 7. 附：复现命令

```bash
node tools/audit/audit_data_layer.js
python tools/audit/verify_raw_vs_built.py
# PvP/Conclave mod 条目数（u 含 /PvPMods/）
grep -o "/PvPMods/" data/data.js | wc -l    # 26
grep -o "/PvPMods/" data/gdata.js | wc -l   # 105
grep -o "/PvPMods/" data/wdata.js | wc -l   # 84
```

两份 JSON 输出在 `tools/audit/`，可直接作为修复前后 diff 的基线。
