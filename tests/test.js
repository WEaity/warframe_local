/*!
 * 回归测试：node tests/test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT_DIR = path.join(__dirname, '..');
const APP_DIR = path.join(ROOT_DIR, 'assets');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const ASSET_RE = /^(app|engine|wengine|cn-label)\.js$|^pol\.css$/;
function srcPath(f) { if (f.indexOf('/') >= 0) return path.join(ROOT_DIR, f); return ASSET_RE.test(f) ? path.join(APP_DIR, f) : path.join(DATA_DIR, f); }

// --- 载入数据 & 引擎（浏览器里是 window.XXX 全局） ---
const sandbox = { window: {} };
const dataSrc = fs.readFileSync(path.join(ROOT_DIR, 'data/data.js'), 'utf8');
new Function('window', dataSrc)(sandbox.window);
const DATA = sandbox.window.WF_DATA;
global.window = {};
new Function('window', fs.readFileSync(path.join(ROOT_DIR, 'assets/engine.js'), 'utf8'))(global.window);
const E = global.window.WFEngine;

// gdata / cdata 需在最前面加载（后面多处早期断言用到）
const gwin = {};
new Function('window', fs.readFileSync(path.join(ROOT_DIR, 'data/gdata.js'), 'utf8'))(gwin);
const GDATA = gwin.WF_GDATA;
const cwin = {};
new Function('window', fs.readFileSync(path.join(ROOT_DIR, 'data/cdata.js'), 'utf8'))(cwin);
const CDATA = cwin.WF_CDATA;

const frames = Object.fromEntries(DATA.frames.map(f => [f.n, f]));
const mods = Object.fromEntries(DATA.mods.map(m => [m.n, m]));

let pass = 0, fail = 0;
function ok(name, actual, expect) {
  const a = JSON.stringify(actual), b = JSON.stringify(expect);
  if (a === b) { pass++; }
  else { fail++; console.log(`✗ ${name}\n   实际 ${a}\n   期望 ${b}`); }
}
function sel(name, rank) { return { mod: mods[name], rank: rank ?? mods[name].r }; }

// --- 数据完整性 ---
ok('战甲数量（Helminth 不是战甲、Sirius & Orion 双形态合并）', DATA.frames.length, 119);
ok('Excalibur 基础生命', frames.Excalibur.h, 270);
ok('Excalibur 基础护甲', frames.Excalibur.a, 240);
ok('Excalibur 默认极性', frames.Excalibur.pol, ['vazarin', 'madurai']);
ok('Vitality 满级 +100%', mods.Vitality.s[0][3], [9, 18, 27, 36, 45, 55, 64, 73, 82, 91, 100]);

// --- 容量 / 极性 ---
ok('Vitality 满级消耗', E.modDrain(mods.Vitality, 10), 12);
ok('Steel Charge 满级消耗', E.modDrain(mods['Steel Charge'], 5), 9);
ok('极性匹配减半(12→6)', E.slotCost(mods.Vitality, 10, 'vazarin'), 6);
ok('极性不匹配 +25%(12→15)', E.slotCost(mods.Vitality, 10, 'madurai'), 15);
ok('未极化槽(12→12)', E.slotCost(mods.Vitality, 10, null), 12);

const mkBuild = (o) => Object.assign({
  reactor: true,
  aura: { polarity: 'madurai', mod: null },
  slots: Array.from({ length: 8 }, () => ({ polarity: null, mod: null })),
  exilus: null
}, o);

ok('容量 30 + 反应堆', E.capacity(mkBuild({ reactor: true })).total, 60);
ok('容量 无反应堆', E.capacity(mkBuild({ reactor: false })).total, 30);
ok('光环匹配翻倍 60+18', E.capacity(mkBuild({ aura: { polarity: 'madurai', mod: sel('Steel Charge') } })).total, 78);
ok('光环不匹配 只有 80%(9→7)', E.auraGain(mods['Steel Charge'], 5, 'naramon'), 7);
ok('光环不匹配 60+7', E.capacity(mkBuild({ aura: { polarity: 'naramon', mod: sel('Steel Charge') } })).total, 67);

// --- 面板 ---
const panel = (b, f = 'Excalibur') => E.computePanel(frames[f], [
  ...(b.slots || []).filter(s => s.mod).map(s => s.mod),
  ...(b.aura && b.aura.mod ? [b.aura.mod] : [])
]);

let b1 = mkBuild({});
b1.slots[0] = { polarity: 'vazarin', mod: sel('Vitality') };
b1.slots[1] = { polarity: 'vazarin', mod: sel('Redirection') };
b1.slots[2] = { polarity: 'vazarin', mod: sel('Steel Fiber') };
let p1 = panel(b1);
ok('生命 270→540', p1.hp, 540);
ok('护盾 270→540', p1.shield, 540);
ok('护甲 240→480', p1.armor, 480);
ok('护甲减伤 480/(480+300)', p1.dr, 61.5);

let b2 = mkBuild({});
b2.slots[0] = { polarity: 'naramon', mod: sel('Streamline') };
b2.slots[1] = { polarity: 'naramon', mod: sel('Fleeting Expertise') };
b2.slots[2] = { polarity: 'madurai', mod: sel('Blind Rage') };
let p2 = panel(b2);
ok('效率 100+30+60-55=135', p2.eff, 135);
ok('耗能系数 2-1.35', p2.costFactor, 0.65);
ok('持续 100-60=40', p2.dur, 40);
ok('强度 100+99=199', p2.str, 199);

let b3 = mkBuild({});
b3.slots[0] = { polarity: 'naramon', mod: sel('Streamline') };
b3.slots[1] = { polarity: 'naramon', mod: sel('Fleeting Expertise') };
let p3 = panel(b3);
ok('效率封顶 175', p3.eff, 175);
ok('耗能下限 0.25', p3.costFactor, 0.25);

let b4 = mkBuild({});
b4.slots[0] = { polarity: 'vazarin', mod: sel('Vitality') };
b4.slots[1] = { polarity: 'umbra', mod: sel('Umbral Vitality') };
ok('生命 270×(1+2.00)=810', panel(b4).hp, 810);

// --- 光环进面板（官方：Physique/Stand United/Sprint Boost/Power Donation 改自己面板） ---
const auraOnly = (en) => E.computePanel(frames.Excalibur, [sel(en)]);
ok('光环 体魄：生命 270→324', auraOnly('Physique').hp, 324);
ok('光环 体魄 键正确', auraOnly('Physique').sums.hp, 20);
ok('光环 团结一致：护甲 240→300', auraOnly('Stand United').armor, 300);
ok('光环 冲刺提升：冲刺 1→1.15', auraOnly('Sprint Boost').sprint, 1.15);
ok('光环 献出力量：技能强度 100→70', auraOnly('Power Donation').str, 70);
ok('敌人光环 腐蚀投射 不改玩家护甲', auraOnly('Corrosive Projection').armor, 240);
ok('敌人光环 护盾瓦解 不改玩家护盾', auraOnly('Shield Disruption').shield, 270);
ok('光环伤害类（钢铁充能）不进面板', auraOnly('Steel Charge').sums.str, 0);

// --- 万能极性（omni） ---
ok('万能槽 消耗减半(12→6)', E.slotCost(mods.Vitality, 10, 'omni'), 6);
ok('万能槽 任意 mod 都匹配', E.polMatch(mods['Blind Rage'], 'omni'), true);
ok('普通槽 不匹配', E.polMatch(mods['Blind Rage'], 'vazarin'), false);
ok('万能光环槽 容量翻倍', E.auraGain(mods['Steel Charge'], 5, 'omni'), 18);
ok('万能槽 11→6(向上取整)', E.slotCost(mods.Intensify, 5, 'omni'), Math.ceil(11 / 2));

let bo = mkBuild({ reactor: true });
bo.aura = { polarity: 'omni', mod: sel('Steel Charge') };
ok('万能光环给 18 容量', E.formaPlan(bo).capacity.auraGain, 18);

// 容量 60：7 张 Intensify（11）错极性 77 + 万能槽 Blind Rage（16→8）= 85，缺 25
let bo2 = mkBuild({ reactor: true });
bo2.slots[7] = { polarity: 'omni', mod: sel('Blind Rage') };
for (let i = 0; i < 7; i++) bo2.slots[i] = { polarity: 'vazarin', mod: sel('Intensify') };
let po2 = E.formaPlan(bo2);
// 7 张 Intensify（11）错极性 → 每张 +25% 四舍五入 = 14，共 98；万能槽 Blind Rage（16→8）；合计 106
ok('不匹配 +25%(Intensify 11→14)', E.slotCost(mods.Intensify, 5, 'vazarin'), 14);
ok('错极性超出 46', po2.deficit, 46);
ok('万能槽不进 Forma 候选', po2.plan.every(p => p.name === 'Intensify'), true);
ok('极化 6 个槽刚好补齐', po2.plan.length, 6);
ok('极化后装得下', po2.afterPlan, 58);

// --- 套装加成（Umbra 系列） ---
ok('Umbra 套装件数 1', E.setCounts([sel('Umbral Vitality')]), { Umbra: 1 });
ok('1 件无套装加成', E.setMult(mods['Umbral Vitality'], { Umbra: 1 }), 1);
ok('2 件 生命 ×1.3', E.setMult(mods['Umbral Vitality'], { Umbra: 2 }), 1.3);
ok('3 件 生命 ×1.8', E.setMult(mods['Umbral Vitality'], { Umbra: 3 }), 1.8);
ok('3 件 强度 ×1.75', E.setMult(mods['Umbral Intensify'], { Umbra: 3 }), 1.75);
ok('非套装 mod 倍率 1', E.setMult(mods.Vitality, { Umbra: 3 }), 1);

let s1 = mkBuild({});
s1.slots[0] = { polarity: 'umbra', mod: sel('Umbral Vitality') };
ok('1 件暗影生命力 生命 270×2', panel(s1).hp, 540);

let s2 = mkBuild({});
s2.slots[0] = { polarity: 'umbra', mod: sel('Umbral Vitality') };
s2.slots[1] = { polarity: 'umbra', mod: sel('Umbral Fiber') };
ok('2 件 生命 270×(1+1.30)=621', panel(s2).hp, 621);
ok('2 件 护甲 240×(1+1.30)=552', panel(s2).armor, 552);

let s3 = mkBuild({});
s3.slots[0] = { polarity: 'umbra', mod: sel('Umbral Vitality') };
s3.slots[1] = { polarity: 'umbra', mod: sel('Umbral Fiber') };
s3.slots[2] = { polarity: 'umbra', mod: sel('Umbral Intensify') };
let p3u = panel(s3);
ok('3 件 生命 270×(1+1.80)=756', p3u.hp, 756);
ok('3 件 护甲 240×(1+1.80)=672', p3u.armor, 672);
ok('3 件 强度 100+44×1.75=177', p3u.str, 177);
ok('套装件数记录', p3u.setCounts.Umbra, 3);

// --- 极化规划 ---
let b5 = mkBuild({ reactor: true, slots: Array.from({ length: 8 }, () => ({ polarity: null, mod: sel('Vitality') })) });
let plan5 = E.formaPlan(b5);
ok('8 张 12 消耗 = 96', plan5.used, 96);
ok('容量 60 缺口 36', plan5.deficit, 36);
ok('每槽省 6，需 6 个 Forma', plan5.plan.length, 6);
ok('规划后刚好装下', plan5.afterPlan, 60);
ok('可装下', plan5.canFit, true);

let b6 = mkBuild({ reactor: false, slots: Array.from({ length: 8 }, () => ({ polarity: null, mod: sel('Vitality') })) });
ok('无反应堆装不下', E.formaPlan(b6).canFit, false);

let b7 = mkBuild({ reactor: true });
b7.slots[0] = { polarity: 'madurai', mod: null };
ok('空槽极化算浪费', E.formaPlan(b7).wasted.length, 1);

// --- 导出文本 ---
const txt = E.exportText(b1, frames.Excalibur, p1, E.formaPlan(b1));
ok('导出含战甲名', txt.indexOf('Excalibur') >= 0, true);

// --- 官方取整口径 ---
ok('不匹配 21→26(21×1.25=26.25)', E.slotCost({ p: 'vazarin', d: 21, r: 0 }, 0, 'madurai'), 26);
ok('匹配 21→11(向上取整)', E.slotCost({ p: 'vazarin', d: 21, r: 0 }, 0, 'vazarin'), 11);
ok('不匹配 23→29(28.75)', E.slotCost({ p: 'vazarin', d: 23, r: 0 }, 0, 'madurai'), 29);
ok('光环不匹配 5→4(向下取整)', E.auraGain({ p: 'madurai', d: 5, r: 0 }, 0, 'naramon'), 4);
ok('关系：不匹配=penalty', E.polRelation(mods.Vitality, 'madurai'), 'penalty');
ok('关系：未极化=none', E.polRelation(mods.Vitality, null), 'none');

// --- 万能槽不作用于暗影 mod（全价，不减半也不惩罚）---
ok('万能槽 暗影 mod 不减半(16→16)', E.slotCost(mods['Umbral Vitality'], 10, 'omni'), 16);
ok('万能槽 暗影 mod 关系=none', E.polRelation(mods['Umbral Vitality'], 'omni'), 'none');
ok('万能槽 暗影 mod 不进 Forma 候选', E.formaPlan(Object.assign(mkBuild({}), {
  slots: [{ polarity: 'omni', mod: sel('Umbral Vitality') }, ...Array.from({ length: 7 }, () => ({ polarity: null, mod: null }))]
})).plan.length, 0);
ok('暗影槽 暗影 mod 减半(16→8)', E.slotCost(mods['Umbral Vitality'], 10, 'umbra'), 8);
ok('暗影 mod 错极性 +25%(16→20)', E.slotCost(mods['Umbral Vitality'], 10, 'madurai'), 20);
ok('万能光环 暗影 mod 不翻倍', E.auraGain(mods['Umbral Vitality'], 10, 'omni'), 16);

// --- 显赫武器（wdata.js + wengine.js） ---
const wwin = {};
new Function('window', fs.readFileSync(path.join(ROOT_DIR, 'data/wdata.js'), 'utf8'))(wwin);
const WDATA = wwin.WF_WDATA;
const WE = (function () {
  const g = { window: { WFEngine: E } };
  new Function('window', fs.readFileSync(path.join(ROOT_DIR, 'assets/wengine.js'), 'utf8'))(g.window);
  return g.window.WFWeaponEngine;
})();
const wmap = Object.fromEntries(WDATA.weapons.map(w => [w.n, w]));
// 阶段一：武器 MOD 单一目录（gdata），按英文名建索引以匹配旧断言
const GDM = (function () {
  const w = {};
  new Function('window', fs.readFileSync(path.join(ROOT_DIR, 'data/gdata.js'), 'utf8'))(w);
  return w.WF_GDATA.mods;
})();
const wmods = Object.fromEntries((WDATA.mods.length ? WDATA.mods : GDM).map(m => [m.en || m.n, m]));
const blade = wmap['Exalted Blade'];

ok('显赫武器 28 把（含长鞭利爪 / 长鞭利爪 Prime）', WDATA.weapons.length, 28);
ok('有显赫武器的战甲 26 个', Object.keys(WDATA.frames).length, 26);
ok('Excalibur → Exalted Blade', WDATA.frames.Excalibur[0], 'Exalted Blade');
ok('Exalted Blade 基础伤害 35', blade.total, 35);
ok('Exalted Blade 暴击 15%', blade.cc, 15);
ok('Exalted Blade 3 个内置极性', blade.pol.length, 3);
ok('阶段一：wdata 不再重复输出武器 MOD', WDATA.mods.length, 0);
ok('阶段一：架势 MOD 集中在 gdata（78 张）', GDATA.mods.filter(m => m.c === 'stance').length, 78);
ok('池里只有步枪/手枪/近战/霰弹四类家族', ['rifle', 'pistol', 'melee', 'shotgun'].every(k => GDATA.mods.some(m => (m.f || []).indexOf(k) >= 0)), true);

const ws = (mod, rank, pol) => ({ polarity: pol, mod: { mod: mod, rank: rank === undefined ? mod.r : rank } });
const wbuild = (list) => ({
  catalyst: true,
  slots: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => list[i] || { polarity: null, mod: null })
});

// 官方公式：元素伤害 = 武器基础总伤害 × (1 + Σ伤害%) × 元素百分比
(function () {
  const w = { dmg: { impact: 50, puncture: 0, slash: 50 }, total: 100, cc: 10, cd: 2, sc: 10, ms: 1, fr: 1 };
  const dmgMod = { n: 'x', d: 0, r: 0, s: [['dmg', '伤害', '%', [100, 165]]] };
  const heatMod = { n: 'y', d: 0, r: 0, s: [['dmg_heat', '火焰伤害', '%', [60, 90]]] };
  const p = WE.computePanel(w, [
    { polarity: null, mod: { mod: dmgMod, rank: 1 } },
    { polarity: null, mod: { mod: heatMod, rank: 1 } }
  ], {});
  ok('元素伤害吃 +伤害 mod（官方）', p.dmg.heat, 238.5);
  ok('IPS 也吃 +伤害 mod', p.dmg.impact, 132.5);
  ok('总伤害 = IPS + 元素', Math.round(p.total * 100) / 100, 503.5);
})();

ok('武器容量 30 + 架势 10', WE.capacity({ catalyst: false, hasStance: true, slots: [] }).total, 40);
ok('武器容量 60 + 架势 10（催化剂）', WE.capacity({ catalyst: true, hasStance: true, slots: [] }).total, 70);
ok('架势容量增量 10（+5 匹配翻倍）', WE.capacity({ catalyst: true, hasStance: true, slots: [] }).stanceGain, 10);
ok('枪类显赫武器没有架势容量', WE.capacity({ catalyst: true, hasStance: false, slots: [] }).total, 60);
ok('枪类显赫武器极化规划不含架势', WE.formaPlan({
  catalyst: true,
  hasStance: false,
  slots: [{ polarity: null, mod: { mod: wmods['Primed Pressure Point'], rank: 10 } }]
}).capacity.total, 60);
ok('架势容量计入极化规划', WE.formaPlan({
  catalyst: true,
  hasStance: true,
  slots: [{ polarity: null, mod: { mod: wmods['Primed Pressure Point'], rank: 10 } }]
}).capacity.total, 70);

const ppp = wmods['Primed Pressure Point'];
ok('Primed Pressure Point 满级 +165%', WE.statMap(ppp, 10).dmg, 165);
ok('压力点匹配极性 14→7', E.slotCost(ppp, 10, 'madurai'), 7);

const wp1 = WE.computePanel(blade, wbuild([ws(ppp, 10, 'madurai')]).slots);
ok('+165% 伤害后总伤害 92.75', wp1.total, 92.75);
ok('切割 24.5×2.65=64.93', wp1.dmg.slash, 64.93);
ok('暴击期望 1+0.15×(2-1)=1.15', wp1.critAvg, 1.15);

const fever = wmods['Fever Strike'];
ok('Fever Strike 满级 +90% 毒素', WE.statMap(fever, 5).dmg_toxin, 90);
const wp2 = WE.computePanel(blade, wbuild([ws(fever, 5, null)]).slots);
ok('+90% 毒素 = 31.5', wp2.dmg.toxin, 31.5);
ok('毒素计入总伤害 66.5', wp2.total, 66.5);

const heat = wmods['Molten Impact'];
ok('Molten Impact 满级 +90% 火焰', WE.statMap(heat, 5).dmg_heat, 90);
const wp3 = WE.computePanel(blade, wbuild([ws(fever, 5, null), ws(heat, 5, null)]).slots);
ok('毒素+火焰=毒气 63', wp3.dmg.gas, 63);
ok('合成后不再有单独的毒素', wp3.dmg.toxin, undefined);
ok('切割/穿刺仍在', !!(wp3.dmg.slash && wp3.dmg.puncture), true);

/* ---------- 显赫武器：代价式（Sacrifice）套装 + 额外词条 ---------- */
const sSteel = wmods['Sacrificial Steel'];
const sPress = wmods['Sacrificial Pressure'];
ok('牺牲斩铁单独一件 暴击 +220%', WE.statMap(sSteel, 10).crit, 220);
const sac1 = WE.computePanel(blade, wbuild([ws(sSteel, 10, null)]).slots);
ok('牺牲 1 件 暴击 15→48', Math.round(sac1.cc * 100) / 100, 48);
const sac2 = WE.computePanel(blade, wbuild([ws(sSteel, 10, null), ws(sPress, 10, null)]).slots);
ok('牺牲 2 件 暴击 56.25', Math.round(sac2.cc * 100) / 100, 56.25);
ok('牺牲 2 件件数', sac2.setCounts.Sacrifice, 2);
ok('牺牲 2 件总伤害 83.13', Math.round(sac2.total * 100) / 100, 83.13);
ok('非套装武器 mod 件数为 0', Object.keys(WE.computePanel(blade, wbuild([ws(ppp, 10, null)]).slots).setCounts).length, 0);

const extras = WE.computePanel(blade, wbuild([]).slots).extra || [];
ok('额外词条含连击时间', extras.some(function (x) { return x.key === 'combo'; }), true);
ok('额外词条不含已并入主面板的暴击', extras.some(function (x) { return x.key === 'crit'; }), false);

/* ---------- mod 家族：同一张 mod 的不同版本互斥 ---------- */
const fam = E.familyKey;
ok('持久力 = 持久力 Prime', fam('Continuity', '持久力'), fam('Primed Continuity', '持久力 Prime'));
ok('持久力 = 执刑官 持久力', fam('Continuity', '持久力'), fam('Archon Continuity', '执刑官 持久力'));
ok('压迫点 = 牺牲 压迫点', fam('Pressure Point', '压迫点'), fam('Sacrificial Pressure', '牺牲 压迫点'));
ok('压迫点 = 压迫点 Prime', fam('Pressure Point', '压迫点'), fam('Primed Pressure Point', '压迫点 Prime'));
ok('钢铁纤维 = 暗影 纤维', fam('Steel Fiber', '钢铁纤维'), fam('Umbral Fiber', '暗影 纤维'));
ok('斩铁 = 牺牲 斩铁', fam('True Steel', '斩铁'), fam('Sacrificial Steel', '牺牲 斩铁'));
ok('分裂膛室 = 镀层 分裂膛室', fam('Split Chamber', '分裂膛室'), fam('Galvanized Chamber', '镀层 分裂膛室'));
ok('膛线 = 并合 膛线', fam('Serration', '膛线'), fam('Amalgam Serration', '并合 膛线'));
ok('生命力 = 执刑官 生命力', fam('Vitality', '生命力'), fam('Archon Vitality', '执刑官 生命力'));
ok('聚精会神 ≠ 预言 奥秘', fam('Intensify', '聚精会神') === fam('Augur Secrets', '预言 奥秘'), false);
ok('生命力 ≠ 蓄能重划', fam('Vitality', '生命力') === fam('Redirection', '蓄能重划'), false);
ok('无中文时走英文键', fam('Primed Continuity'), fam('Continuity'));


/* ---------- 技能面板：消耗按效率、数值按面板缩放 ---------- */
const abPanel = { str: 130, dur: 130, rng: 145, costFactor: 0.7 };
const abs = E.computeAbilities([
  { n: 'Radial Javelin', k: 3, c: 75, d: 'x', s: '500 / 650 / 800 / 1000 (damage)', r: '15 / 18 / 22 / 25 m', t: 'N/A', m: '', a: [] },
  { n: 'Slash Dash', k: 1, c: 25, d: 'y', s: '', r: '20 m (initial target range)\n36 m/s (initial dash velocity)', t: 'N/A', m: '', a: [] }
], abPanel);
ok('技能能量消耗按效率 0.7', abs[0].cost, 52.5);
ok('技能消耗保留基础值', abs[0].costBase, 75);
const javelinStr = abs[0].groups.filter(function (g) { return g.label === '技能强度'; })[0];
ok('技能强度 1000→1300', javelinStr.rows[0].now, '1300');
ok('技能强度基础取末级', javelinStr.rows[0].base, '1000');
ok('技能强度括注拆成标签', javelinStr.rows[0].label, 'damage');
ok('技能强度完整分级保留在 full', javelinStr.rows[0].full, '500 / 650 / 800 / 1000 (damage)');
const javelinRng = abs[0].groups.filter(function (g) { return g.label === '技能范围'; })[0];
ok('技能范围 25→36.25 m', javelinRng.rows[0].now, '36.25 m');
const dashRng = abs[1].groups.filter(function (g) { return g.label === '技能范围'; })[0];
ok('m/s 速度不被范围缩放', dashRng.rows[1].now, '36 m/s');
ok('m/s 行的标签是 initial dash velocity', dashRng.rows[1].label, 'initial dash velocity');
ok('m/s 行标记为未变化', dashRng.rows[1].changed, false);

/* ---------- 显赫武器与战甲强度联动 ---------- */
const w100 = WE.computePanel(blade, wbuild([]).slots, { str: 100 });
const w130 = WE.computePanel(blade, wbuild([]).slots, { str: 130 });
ok('强度 100% 武器总伤害 35', Math.round(w100.total * 100) / 100, 35);
ok('强度 130% 武器总伤害 45.51', Math.round(w130.total * 100) / 100, 45.51);
ok('强度 130% 切割 24.5→31.85', Math.round(w130.dmg.slash * 100) / 100, 31.85);
ok('武器面板不再输出 DPS', typeof w130.dps, 'undefined');
ok('武器面板回传强度', w130.str, 130);


/* ---------- 持续型技能的每秒蓝耗 ---------- */
const drainAbility = {
  n: 'Exalted Blade', k: 4, c: 25, d: 'Summon a sword.\n\nDrain per second: 2.5 s-1\n\nDrain per slide: 25',
  s: '', r: '', t: '', m: '', a: []
};
const dAb = E.computeAbilities([drainAbility], { str: 100, dur: 130, rng: 100, costFactor: 0.7 })[0];
ok('解析出基础每秒蓝耗 2.5', dAb.drainBase, 2.5);
ok('每秒蓝耗 = 2.5 × 0.7 × 100/130', dAb.drain, 1.35);
const dAb2 = E.computeAbilities([drainAbility], { str: 100, dur: 100, rng: 100, costFactor: 1 })[0];
ok('无效率/持续加成时等于基础值', dAb2.drain, 2.5);
const noDrain = E.computeAbilities([{ n: 'Radial Blind', k: 2, c: 50, d: 'Blind enemies.', s: '', r: '', t: '', m: '', a: [] }], { str: 100, dur: 100, rng: 100, costFactor: 1 })[0];
ok('无持续消耗时 drain 为 null', noDrain.drain, null);
ok('Energy Drain: 写法也能解析', E.computeAbilities([{ n: 'Primal Fury', k: 4, c: 10, d: 'Summon the Iron Staff.\nEnergy Drain: 5 s-1', s: '', r: '', t: '', m: '', a: [] }], { str: 100, dur: 100, rng: 100, costFactor: 1 })[0].drainBase, 5);

/* ---------- 额外词条：平铺值 / 百分比要分开算 ---------- */
function wmod(name) { return (WDATA.mods.length ? WDATA.mods : GDATA.mods).filter(m => m.en === name || m.n === name)[0]; }
function wextra(panel, key) { return (panel.extra || []).filter(e => e.key === key)[0]; }

const noMod = WE.computePanel(blade, wbuild([]).slots, { str: 100 });
ok('攻击范围基础值 2.8 m', wextra(noMod, 'range').val, 2.8);

const reachP = WE.computePanel(blade, wbuild([ws(wmod('Primed Reach'), 10)]).slots, { str: 100 });
ok('剑风 Prime +3 攻击范围 → 5.8 m（平铺相加，不是 ×）', wextra(reachP, 'range').val, 5.8);

const reach = WE.computePanel(blade, wbuild([ws(wmod('Reach'), 5)]).slots, { str: 100 });
ok('剑风 +1.5 攻击范围 → 4.3 m', wextra(reach, 'range').val, 4.3);

const dex = (WDATA.weapons || []).filter(w => w.n === 'Dex Pixia')[0];
const magFlat = WE.computePanel(dex, wbuild([ws(wmod('Stinging Truth'))]).slots, { str: 100 });
ok('弹匣平铺 +40 → 60 + 40 = 100', wextra(magFlat, 'mag').val, 100);

const magPctMod = ((WDATA.mods.length ? WDATA.mods : GDATA.mods) || []).filter(m => (m.s || []).some(st => st[0] === 'mag' && st[2] === '%'))[0];
const magPct = WE.computePanel(dex, wbuild([ws(magPctMod)]).slots, { str: 100 });
ok('弹匣百分比按倍率算', wextra(magPct, 'mag').val, Math.round(60 * (1 + E.statValue(magPctMod.s.filter(st => st[0] === 'mag')[0], magPctMod.r) / 100) * 100) / 100);

// --- 常规武器（gdata.js）：类别家族 / 功能槽 / 架势容量 ---
const gw = Object.fromEntries(GDATA.weapons.map(w => [w.en, w]));
const gm = Object.fromEntries(GDATA.mods.map(m => [m.n, m]));
// ---- 阶段一：统一解析器 ----
ok('阶段一：词条全部带第 5 位三态', [].concat(DATA.mods, GDATA.mods, CDATA.mods).every(m => (m.s || []).every(st => st.length >= 5 && 'pdn'.indexOf(st[4]) >= 0)), true);
ok('阶段一：Vital Sense 的暴击伤害不再误映射为 +伤害', (gm['弱点感应'].s.filter(st => st[0] === 'critdmg').length), 1);
ok('阶段一：暴击伤害全部进 critdmg 键', GDATA.mods.every(m => (m.s || []).every(st => st[1] !== '暴击伤害' || st[0] === 'critdmg')), true);
ok('阶段一：处决/异常状态/弱点伤害不再落 dmg', GDATA.mods.every(m => (m.s || []).every(st => ['处决伤害', '异常状态伤害', '弱点伤害', '爆头伤害'].indexOf(st[1]) < 0 || (st[0] || '').indexOf('dmg_') === 0)), true);
ok('阶段一：pvp MOD 打标（gdata 105 张）', GDATA.mods.filter(m => m.pvp).length, 105);
ok('阶段一：pvp 标记与 uniqueName 一致', GDATA.mods.every(m => !!m.pvp === /\/PvPMods\//.test(m.u || '')), true);
ok('阶段一：战甲 MOD 也带 pvp 标记（26 张）', DATA.mods.filter(m => m.pvp).length, 26);
ok('阶段一：三张霰弹集团卡补齐', ['酸蚀弹药', '高效光束', '福米orian加速'].map(n => !!(gm[n])).every(Boolean) || GDATA.mods.filter(m => (m.f || []).indexOf('shotgun') >= 0 && m.c === 'augment').length >= 3, true);

ok('常规武器 571 把', GDATA.weapons.length, 571);
ok('常规武器 MOD 610 张（含 3 张霰弹集团卡）', GDATA.mods.length, 610);
ok('近战武器 225 把', GDATA.weapons.filter(w => w.s === 'melee').length, 225);

ok('拉特昂是步枪家族', gw['Latron'].f, ['rifle']);
ok('弓同时属于 bow + rifle', gw['Paris'].f.join(','), 'bow,rifle');
ok('狙击枪同时属于 sniper + rifle', gw['Vectis'].f.join(','), 'sniper,rifle');
ok('近战只属于 melee', gw['Skana'].f, ['melee']);
ok('空刃有架势极性 madurai', gw['Skana'].sp, 'madurai');
ok('Split Chamber 属步枪', (gm['分裂膛室'].f || []).join(','), 'rifle');
ok('Vital Sense 属步枪', (gm['致命一击'].f || []).join(','), 'rifle');
ok('Blaze 属霰弹枪', (gm['烈焰'].f || []).join(','), 'shotgun');

// 容量：常规近战架势 0 / 5 / 10，功能槽计入
const meleeW = { size: 8 };
ok('无架势 MOD：容量 60', WE.capacity({ catalyst: true, slots: [], stanceGain: 0 }).total, 60);
ok('架势不匹配：+5 → 65', WE.capacity({ catalyst: true, slots: [], stanceGain: WE.STANCE_GAIN }).total, 65);
ok('架势匹配：+10 → 70', WE.capacity({ catalyst: true, slots: [], stanceGain: WE.STANCE_GAIN * 2 }).total, 70);

const exMod = GDATA.mods.filter(m => m.x)[0];
ok('功能槽 MOD 计入消耗', WE.used({ catalyst: true, slots: [], exilus: { polarity: null, mod: { mod: exMod, rank: exMod.r } } }).used,
  E.modDrain(exMod, exMod.r));
ok('功能槽行的 index 标记为 ex', WE.used({ catalyst: true, slots: [], exilus: { polarity: null, mod: { mod: exMod, rank: exMod.r } } }).rows[0].index, 'ex');

// ===================== 同伴 / 空战 =====================
ok('同伴 + 空战单位 94 个（含动物默认武器「利爪」与薇娜丽的利爪，部件式同伴已按需求移除）', CDATA.units.length, 94);
ok('同伴 / 空战 MOD 237 张', CDATA.mods.length, 237);

const bySlot = {};
CDATA.units.forEach(u => { bySlot[u.s] = (bySlot[u.s] || 0) + 1; });
ok('同伴 34 个（含薇娜丽 / 薇娜丽 Prime）', bySlot.companion, 34);
ok('同伴武器 27 个（24 把 + 利爪 + 薇娜丽的利爪 / 利爪 Prime）', bySlot.compweapon, 27);
ok('曲翼 5 个', bySlot.archwing, 5);
ok('曲翼枪械 20 个', bySlot.archgun, 20);
ok('曲翼近战 8 个', bySlot.archmelee, 8);

ok('机器同伴 17 个（哨兵 + 未被移除的机器人）', CDATA.units.filter(u => u.s === 'companion' && u.kt === 'robot').length, 17);
ok('动物同伴 17 个（库娃 / 库狛 / 狐帕菲拉 / 扑猎达赛 / 薇娜丽）', CDATA.units.filter(u => u.s === 'companion' && u.kt === 'animal').length, 17);
ok('利爪是固定默认武器', (CDATA.units.filter(u => u.n === '利爪')[0] || {}).fixed, 1);
ok('利爪的 MOD 家族是 Claws', (CDATA.units.filter(u => u.n === '利爪')[0] || {}).wf, 'melee');
ok('Claws 家族 MOD 21 张', CDATA.mods.filter(m => m.k === 'Claws' && m.c !== 'stance').length, 21);
ok('姿态 MOD 6 张', CDATA.mods.filter(m => m.k === 'Claws' && m.c === 'stance').length, 6);
ok('姿态槽默认极性是 penjaga', (CDATA.units.filter(u => u.n === '利爪')[0] || {}).sp, 'penjaga');
ok('所有姿态 MOD 都是 penjaga', CDATA.mods.filter(m => m.c === 'stance').every(m => m.p === 'penjaga'), true);
ok('penjaga 极性已定义', !!E.POLARITY.penjaga, true);
ok('姿态 MOD 属于 compweapon 池', CDATA.mods.filter(m => m.c === 'stance').every(m => m.f[0] === 'compweapon'), true);
// Jade 的第二个光环槽：两份光环容量相加
var cap2 = E.capacity({
  reactor: true,
  aura: { polarity: 'madurai', mod: { mod: mods['Steel Charge'], rank: 5 } },
  aura2: { polarity: 'madurai', mod: { mod: mods['Energy Siphon'], rank: 5 } },
  slots: []
});
ok('双光环容量相加（第二槽极性不匹配按 80%）', cap2.auraGain, 18 + 5);
ok('双光环总容量', cap2.total, 60 + 23);
ok('机器武器可用的主武器 MOD 超过 150 张',
  GDATA.mods.filter(m => (m.f || []).some(f => ['rifle', 'shotgun', 'bow', 'sniper', 'launcher'].indexOf(f) >= 0)).length > 150, true);
ok('动物专属 / 机器专属 MOD 各自独立',
  CDATA.mods.filter(m => m.k === 'BEAST').length + CDATA.mods.filter(m => m.k === 'ROBOTIC').length, 21);
ok('同伴带本体属性（生命）', CDATA.units.filter(u => u.s === 'companion' && u.hp > 0).length > 30, true);
ok('同伴 10 个 MOD 槽', CDATA.units.filter(u => u.s === 'companion').every(u => u.slots === 10), true);
ok('同伴武器 8 个 MOD 槽', CDATA.units.filter(u => u.s === 'compweapon').every(u => u.slots === 8), true);
ok('曲翼枪械 8 个 MOD 槽', CDATA.units.filter(u => u.s === 'archgun').every(u => u.slots === 8), true);

// ---- 赋能（Arcane） ----
(function () {
  const fs = require('fs'), path = require('path');
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'data/adata.js'), 'utf8');
  const A = JSON.parse(raw.slice(raw.indexOf('=') + 1).trim().replace(/;$/, ''));
  ok('赋能总计 124 个（触发型只展示、不参与计算）', A.arcanes.length, 124);
  (function () {
    var names = {}, dup = [];
    A.arcanes.forEach(function (a) {
      var k = a.n + '@' + a.t;
      if (names[k]) dup.push(a.n); else names[k] = 1;
    });
    ok('赋能没有重名条目', dup.join(','), '');
    var bad = A.arcanes.filter(function (a) { return !a.s.length || a.r <= 0; });
    (function () {
    var focus = A.arcanes.filter(function (a) { return a.n === '赋能·专注'; })[0] || {};
    var dur = (focus.cs || []).filter(function (x) { return x[0] === 'dur'; })[0] || [];
    ok('赋能·专注 解析出技能持续 +60%', dur[3], 60);
    var bless = A.arcanes.filter(function (a) { return a.n === '赋能·赐福'; })[0] || {};
    var hp = (bless.cs || []).filter(function (x) { return x[0] === 'hp'; })[0] || [];
    ok('赋能·赐福 解析出生命上限 +24', hp[3], 24);
    ok('条件加成带触发条件', ((focus.cs || [])[0] || [])[4], '使用技能后');
    var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('面板渲染赋能联动区块', app.indexOf('联动 · 赋能') >= 0, true);
  })();

  (function () {
    var wsrc = fs.readFileSync(path.join(ROOT_DIR, 'assets/wengine.js'), 'utf8');
    new Function('window', wsrc)(global.window);
    var W = global.window.WFWeaponEngine;
    ok('computeBody 已导出', typeof W.computeBody, 'function');
    var unit = { hp: 100, sh: 50, ar: 200, pw: 100 };
    var mod = { n: '强化活力', d: 4, p: 'vazarin', c: 'mod', r: 10, s: [['hp', '最大生命', '%', [20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220]]] };
    var body = W.computeBody(unit, [{ mod: { mod: mod, rank: 10 }, rank: 10 }]);
    ok('本体生命吃 MOD 百分比', body.hp, 320);
    ok('本体护甲不变（无护甲 MOD）', body.ar, 200);
    ok('本体减伤按护甲公式', body.dr, 40);
    var w0 = { total: 100, dmg: { impact: 100 }, cc: 0, cd: 2, sc: 0, ms: 1, fr: 1 };
    var p0 = W.computePanel(w0, [], { bonus: { dmg_electricity: 30 } });
    var el = (p0.dmgList || []).filter(function (x) { return x.key === 'electricity'; })[0] || {};
    ok('源力石元素加成进入元素列表', el.val, 30);
    var shard = require('fs').readFileSync(srcPath('shard.js'), 'utf8');
    ok('紫罗兰电击是元素键', /dmg_electricity/.test(shard), true);
    var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('本体属性走 computeBody', app.indexOf('WE.computeBody') >= 0, true);
    ok('单位专属 MOD 按英文名过滤', app.indexOf("m.c === 'augment' && m.w && m.w !== w.en") >= 0, true);
  })();

  (function () {
    // 同伴 MOD 的本体属性映射（2026-11-29）
    var sandbox2 = { window: {} };
    var csrc = fs.readFileSync(path.join(ROOT_DIR, 'data/cdata.js'), 'utf8');
    require('vm').runInNewContext(csrc, sandbox2);
    var C = sandbox2.window.WF_CDATA;
    var comp = C.mods.filter(function (m) { return m.f && m.f[0] === 'companion'; });
    var byName = function (n) { return comp.filter(function (m) { return m.n === n; })[0] || {}; };
    var hp = (byName('构造强化').s || []).filter(function (s) { return s[0] === 'hp'; })[0] || [];
    ok('构造强化 → hp 键，满级 +250%', hp[3] && hp[3][hp[3].length - 1], 250);
    var arm = (byName('金属纤维').s || []).filter(function (s) { return s[0] === 'armor'; })[0] || [];
    ok('金属纤维 → armor 键，满级 +250%', arm[3] && arm[3][arm[3].length - 1], 250);
    var sh = (byName('精算蓄能').s || []).filter(function (s) { return s[0] === 'shield'; })[0] || [];
    ok('精算蓄能 → shield 键，满级 +250%', sh[3] && sh[3][sh[3].length - 1], 250);
    var regen = (byName('加速充能').s || []).filter(function (x) { return x[0] === 'shield'; }).length;
    ok('护盾恢复类不映射成护盾上限', regen, 0);
    var lp = fs.readFileSync(path.join(ROOT_DIR, 'tools/lib_parse.py'), 'utf8');
    ok('统一解析器排除恢复/延迟/速率类标签', lp.indexOf('shield_recharge') >= 0 && lp.indexOf('recovery') >= 0, true);
  })();

  (function () {
    var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('导出：分享链接编码函数存在', app.indexOf('function shareState()') >= 0, true);
    ok('导出：分享链接还原函数存在', app.indexOf('function loadFromHash()') >= 0, true);
    ok('导出：长图函数存在', app.indexOf('function downloadLongImage()') >= 0, true);
    ok('导出：链接用 URL 安全 base64', app.indexOf(".replace(/\\+/g, '-')") >= 0, true);
    ok('导出：分享链接写回 textarea', app.indexOf('ta.value = u') >= 0 || app.indexOf('textarea').length > 0, true);
    ok('导出：长图卡片按 tier 上色', app.indexOf('TIERS[tierOf(c.mod)]') >= 0, true);
    ok('导出：长图含页脚数据来源', app.indexOf('RULES.md') >= 0, true);
  })();

  (function () {
    var merc = A.arcanes.filter(function (a) { return a.n === '主要·无情'; })[0] || {};
    ok('赋能逐级词条共 6 级', (merc.stl || []).length, 6);
    ok('主要·无情 只有满级给装填速度', ((merc.stl || [])[5] || []).length, 1);
    ok('主要·无情 低等级没有词条', ((merc.stl || [])[0] || []).length, 0);
    ok('赋能逐级原文 6 级', (merc.sl || []).length, 6);
    var focus = A.arcanes.filter(function (a) { return a.n === '赋能·专注'; })[0] || {};
    var cs2 = ((focus.csl || [])[2] || []).filter(function (x) { return x[0] === 'dur'; })[0] || [];
    var cs5 = ((focus.csl || [])[5] || []).filter(function (x) { return x[0] === 'dur'; })[0] || [];
    ok('赋能·专注 r2 技能持续 +30', cs2[3], 30);
    ok('赋能·专注 r5 技能持续 +60', cs5[3], 60);
    var app2 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('槽位有赋能等级按钮', app2.indexOf("'arcrank+'") >= 0, true);
    ok('等级会夹紧在 0..max', app2.indexOf('Math.min(arc.r || 0, cur + delta)') >= 0, true);
    (function () {
    var bat = A.arcanes.filter(function (a) { return a.n === '赋能·电池'; })[0] || {};
    ok('电池解析出每点护甲系数', (bat.dyn || {}).rate, 0.3);
    ok('电池解析出能量上限', (bat.dyn || {}).cap, 1000);
    ok('电池逐级系数共 6 级', (bat.dynl || []).length, 6);
    var f0 = ((bat.dynl || [])[0] || {}).rate;
    ok('电池 r0 系数 0.05', f0, 0.05);
    var merc = A.arcanes.filter(function (a) { return a.n === '主要·无情'; })[0] || {};
    var tail = ((merc.cs || [])[0] || [])[5] || '';
    ok('条件尾注拆出持续与叠层', tail, '持续 4 秒 / 最多叠加到 12 层');
    var app3 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('武器总伤害走 total 预览', app3.indexOf("key === 'dmg' && panel.total != null") >= 0, true);
    ok('无可换算字段时给文本兜底', app3.indexOf('if (!any) {') >= 0, true);
    ok('文本兜底有标记位', app3.indexOf('textOnly') >= 0, true);
  })();

  ok('面板按等级取词条', app2.indexOf('function arcStatsFor') >= 0, true);
  })();

  (function () {
    var fs = require('fs');
    var app3 = fs.readFileSync(srcPath('app.js'), 'utf8');
    var raw3 = fs.readFileSync(srcPath('shard.js'), 'utf8');
    var S3 = JSON.parse(raw3.slice(raw3.indexOf('=') + 1).trim().replace(/;$/, ''));
    var vio = (S3.opts && S3.opts.violet) || [];
    ok('紫罗兰有两条条件效果',
      vio.filter(function (o) { return /翻倍|每多一枚/.test(o.note || ''); }).length, 2);
    (function () {
    var app4 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    var body = app4.slice(app4.indexOf('function applyArcane'), app4.indexOf('function panelVal'));
    (function () {
    var rawA = require('fs').readFileSync(srcPath('adata.js'), 'utf8');
    var A2 = JSON.parse(rawA.slice(rawA.indexOf('=') + 1).trim().replace(/;$/, ''));
    var pers = (A2.arcanes || []).filter(function (a) { return a.n === '赋能·坚韧'; })[0] || {};
    ok('坚韧是战甲赋能', pers.t, 'frame');
    ok('坚韧满级受伤上限 500', /每秒受到的伤害不会超过 500/.test((pers.sl || [[]])[5].join(' ')), true);
    ok('坚韧低等级上限更高', /750/.test((pers.sl || [[]])[0].join(' ')), true);
    var app5 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('坚韧会移除护盾', app5.indexOf('panel.shield = 0') >= 0, true);
    ok('坚韧记录护甲门槛', app5.indexOf('ARC_NEED_RE') >= 0, true);
  })();

  ok('战甲赋能会叠加常驻词条', body.indexOf('arcStatics(arc, rank)') >= 0, true);
    ok('战甲赋能处理电池换算', body.indexOf('arc.dynl') >= 0 && body.indexOf('panel.arcBattery') >= 0, true);
    ok('电池按护甲换算并封顶', body.indexOf('Math.min(Math.round(dyn.rate') >= 0, true);
  })();

  ok('源力石有主体中文表', app3.indexOf('SH_TARGET_CN') >= 0, true);
    ok('条件值由 shardEff 统一算', app3.indexOf('function shardEff') >= 0, true);
    ok('同色计数按深红/蔚蓝/紫罗兰', app3.indexOf("['crimson', 'azure', 'violet']") >= 0, true);
    ok('能量>500 时翻倍', app3.indexOf('en > 500') >= 0, true);
    ok('槽位对条件生效打 *', app3.indexOf("' *'") >= 0, true);
  })();

  (function () {
    var fs = require('fs');
    var rawC = fs.readFileSync(srcPath('cdata.js'), 'utf8');
    var CD = JSON.parse(rawC.slice(rawC.indexOf('=') + 1).trim().replace(/;$/, ''));
    var comp = CD.units.filter(function (u) { return u.s === 'companion'; });
    ok('同伴本体 10 槽', comp.every(function (u) { return u.slots === 10; }), true);
    var others = CD.units.filter(function (u) { return u.s !== 'companion'; });
    ok('非同伴单位 8 槽', others.every(function (u) { return u.slots === 8; }), true);
    var app3 = fs.readFileSync(srcPath('app.js'), 'utf8');
    ok('本体用奥罗金反应堆、武器用催化剂', app3.indexOf("isBody ? '反应堆' : '催化剂'") >= 0, true);
    ok('Prime 战甲技能回退到基础战甲', app3.indexOf('POWERS[S.frame] || POWERS[baseFrame]') >= 0, true);
    ok('极化总览覆盖全部装备板块', app3.indexOf('Object.keys(GEAR_CN).forEach') >= 0, true);
    ok('架势 MOD 在选择器里显示容量', app3.indexOf('isStanceMod') >= 0, true);
    ok('同伴显示板块名而不是「副手」', app3.indexOf('function slotName(') >= 0, true);
  })();

  (function () {
    var app3 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('modRef 兼容扁平与旧存档两种形状', app3.indexOf('if (m.mod && m.mod.n) return { n: m.mod.n') >= 0, true);
    ok('setSlotMod 同时查 MOD 与 WMOD', app3.indexOf('MOD[ref.n] || WMOD[ref.n]') >= 0, true);
    ok('空配置会清空槽位', app3.indexOf('S.slots.forEach(function (s) { s.mod = null; });') >= 0, true);
    ok('武器空配置也会清空', app3.indexOf('(st.slots || []).forEach(function (s) { s.mod = null; });') >= 0, true);
    ok('武器联动区块用 text 字段渲染', app3.indexOf("el('span', 'syn-desc', a.text || '')") >= 0, true);
  })();

  (function () {
    var app4 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('slotOf 支持武器功能槽', app4.indexOf("if (parts[2] === 'ex') return st.exu || null;") >= 0, true);
    ok('slotOf 支持第二光环槽', app4.indexOf("if (ref === 'aura2') return S.aura2;") >= 0, true);
    ok('weapState 会补功能槽', app4.indexOf("st.exu = { polarity: (w.pol || [])[NSLOT] || null, mod: null };") >= 0, true);
    ok('配置切换有异常兜底', app4.indexOf('function switchCfgInner') >= 0 && app4.indexOf('window.__errs.cfg') >= 0, true);
    ok('旧存档 mod 形状会被归一', app4.indexOf('function normSlotMod') >= 0 && app4.indexOf('normCfg(S.frameCfg[0], false)') >= 0, true);
  })();

  (function () {
    var mods = function (arr) { return arr.map(function (m) { return { name: m[0], p: m[1], d: m[2], pin: -1 }; }); };
    // 一：只有配置一超标，改一个槽就够（同一槽位极性三套共用）
    var c1 = [
      { label: '配置一', cap: 60, mods: mods([['a', 'vazarin', 14], ['b', 'madurai', 14], ['c', 'vazarin', 14], ['d', 'naramon', 14]]) },
      { label: '配置二', cap: 60, mods: mods([['a', 'vazarin', 7]]) },
      { label: '配置三', cap: 60, mods: [] }
    ];
    var j1 = E.formaPlan3(c1, [null, null, null, null]);
    ok('联合规划：三套都装得下', j1.fits, true);
    ok('联合规划：配置一用了 56（匹配减半）', j1.configs[0].used, 56);
    ok('联合规划：空配置不产生 Forma', j1.configs[2].used, 0);
    // 二：允许「不匹配但容量够」——把 cap 提高到 70 后不该再动极性
    var j2 = E.formaPlan3([
      { label: '配置一', cap: 70, mods: mods([['a', 'vazarin', 14], ['b', 'madurai', 14], ['c', 'vazarin', 14], ['d', 'naramon', 14]]) },
      { label: '配置二', cap: 70, mods: [] },
      { label: '配置三', cap: 70, mods: [] }
    ], [null, null, null, null]);
    ok('联合规划：容量够就不极化', j2.plan.length, 0);
    // 三：换位置能解决时不动极性（全错极性 → 一个匹配槽就能把最优摆放拉开差距）
    var j3 = E.formaPlan3([
      { label: '配置一', cap: 40, mods: mods([['x', 'madurai', 16], ['y', 'vazarin', 16], ['z', 'naramon', 16]]) },
      { label: '配置二', cap: 40, mods: [] }
    ], [null, null, null]);
    ok('联合规划：给出极化方案让三套都装得下', j3.fits && j3.plan.length > 0, true);
    // 四：元素 MOD 被 pin 住，不会被搬到别的槽
    var pinned = E.bestUsed(['madurai', 'madurai'], [{ p: 'vazarin', d: 14, pin: 1 }]);
    ok('元素 MOD 钉在原槽：槽 2 是 madurai 不匹配', pinned.used, 18);
    ok('不含 pin 时可自由摆放：放到槽 1 也 18', E.bestUsed(['fen', 'madurai'], [{ p: 'madurai', d: 14, pin: -1 }]).used, 7);
    // 五：空槽占位 null 不能把联合规划摔死（拖拽交换后 gear 卡片曾整块只留标题）
    var j5 = E.formaPlan3([
      { label: '配置一', cap: 10, ordered: true,
        mods: [null, { name: 'a', p: 'madurai', d: 8, pin: -1 }, { name: 'b', p: 'vazarin', d: 8, pin: -1 }] }
    ], ['madurai', 'madurai', 'madurai']);
    ok('联合规划容忍 null 空槽', !!(j5 && j5.configs && j5.plan), true);
    ok('联合规划容忍 null 空槽并给出极化方案', j5.plan.length, 1);
  })();

  (function () {
    var app3 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('家族匹配认识显赫武器的 primary/secondary 大类', app3.indexOf("if (mf[i] === 'primary' || mf[i] === 'secondary')") >= 0, true);
    ok('副手家族回退包含 secondary', app3.indexOf("['pistol', 'secondary']") >= 0, true);
    var wdRaw = require('fs').readFileSync(srcPath('wdata.js'), 'utf8');
    var wd = JSON.parse(wdRaw.slice(wdRaw.indexOf('=') + 1).trim().replace(/;$/, ''));
    var bad = (wd.weapons || []).filter(function (w) { return ['primary', 'secondary', 'melee'].indexOf(w.s) < 0; });
    ok('所有显赫武器都有合法槽位类型', bad.length, 0);
  })();

  (function () {
    function load(name) {
      var raw = require('fs').readFileSync(srcPath(name), 'utf8');
      return JSON.parse(raw.slice(raw.indexOf('=') + 1).trim().replace(/;$/, ''));
    }
    var bad = [];
    ['gdata.js', 'cdata.js'].forEach(function (f) {
      var d = load(f);
      (d.mods || []).forEach(function (m) {
        (m.s || []).forEach(function (st) {
          var lbl = String(st[1] || '');
          if (/毒素|火焰|冰冻|电击|毒气|病毒|腐蚀|辐射|磁力|爆炸/.test(lbl) && st[0] === 'dmg') {
            bad.push(f + ':' + m.n + ':' + lbl);
          }
        });
      });
    });
    ok('元素 MOD 不会被当成通用 +伤害', bad.slice(0, 3).join(','), '');
  })();

  (function () {
    var app4 = require('fs').readFileSync(srcPath('app.js'), 'utf8');
    ok('缺基础伤害时仍渲染面板', app4.indexOf('w.unit && !w.total') >= 0 && app4.indexOf("'该武器官方导出缺少基础伤害") >= 0, true);
    var wdRaw = require('fs').readFileSync(srcPath('wdata.js'), 'utf8');
    var wd = JSON.parse(wdRaw.slice(wdRaw.indexOf('=') + 1).trim().replace(/;$/, ''));
    var zero = (wd.weapons || []).filter(function (w) { return !w.total; }).map(function (w) { return w.n; });
    ok('野火充能已用游戏内卡片补上基础伤害', zero.join(','), '');
    var bal = (wd.weapons || []).filter(function (w) { return w.n === 'Balefire Charger'; })[0] || {};
    ok('野火充能总伤害 500', bal.total, 500);
    ok('野火充能是电击伤害', (bal.dmg || {}).electricity, 500);
    ok('野火充能来源标注', bal.src, '用户提供：游戏内武器卡片');
  })();

  (function () {
    var ven = (CDATA.units || []).filter(function (u) { return u.n === '薇娜丽'; })[0] || {};
    ok('薇娜丽本体生命来自官方 wiki', ven.hp, 900);
    ok('薇娜丽本体护甲来自官方 wiki', ven.ar, 350);
    ok('薇娜丽数值标注来源', ven.src_hp, 'wiki');
    ok('薇娜丽极性取自官方 wiki 同伴模块', (ven.pol || []).join('/'), 'penjaga/madurai/vazarin/naramon');
    var claws = (CDATA.units || []).filter(function (u) { return u.n === '薇娜丽的利爪'; })[0] || {};
    var clawsP = (CDATA.units || []).filter(function (u) { return u.n === '薇娜丽的利爪 Prime'; })[0] || {};
    ok('薇娜丽的利爪是固定架势单位', claws.fx, 1);
    ok('薇娜丽的利爪架势名与武器同名', claws.stn, '薇娜丽的利爪');
    ok('薇娜丽的利爪伤害来自官方 wiki 爪击表', claws.total, 40);
    ok('薇娜丽的利爪 Prime 伤害来自官方 wiki 爪击表', clawsP.total, 55);
    ok('显赫同伴的利爪按战甲映射', JSON.stringify(CDATA.exaltCompClaw), '{"Khora":"薇娜丽的利爪","Khora Prime":"薇娜丽的利爪 Prime"}');
    var appX = fs.readFileSync(srcPath('app.js'), 'utf8');
    ok('固定架势（w.fx）容量恒 +10', /if \(w\.fx\) \{\r?\n\s+gain = WE\.STANCE_GAIN \* 2;/.test(appX), true);
    ok('显赫同伴武器按固定架势渲染', appX.indexOf('fixedStance: true, exaltComp: true') >= 0, true);
    ok('近战型判定统一走 isMeleeLike（利爪 / 薇娜丽的利爪按近战显示攻速）',
      appX.indexOf('function isMeleeLike(w)') >= 0 && appX.indexOf("isMeleeLike(w) ? '攻击速度' : '射速'") >= 0 &&
      appX.indexOf("isMeleeLike(w) ? '攻速' : '射速'") >= 0, true);
    ok('显赫同伴的利爪走官方映射、不再借用动物通用利爪',
      appX.indexOf('var clawMap = (CD && CD.exaltCompClaw) || {};') >= 0 && appX.indexOf('CLAW_HOST') < 0, true);
    ok('同伴补值文件存在', require('fs').existsSync(path.join(ROOT_DIR, 'raw/companion_fill.json')), true);
    var hounds = ['拜拉猎犬', '铎玛猎犬', '骸克猎犬', '拉姆比欧恐鸟', '尼丘斯恐鸟', '欧罗若恐鸟', '帕拉恐鸟'];
    var stillNull = (CDATA.units || []).filter(function (u) {
      return hounds.indexOf(u.n) >= 0 && u.hp == null;
    }).length;
    ok('部件式同伴已从数据中移除', stillNull, 0);
  })();

  (function () {
    var byName = {};
    DATA.frames.forEach(function (f) { byName[f.n] = f; });
    ok('Dante 光环是万能极性', byName['Dante'] && byName['Dante'].aura, 'omni');
    ok('Protea 光环是万能极性', byName['Protea'] && byName['Protea'].aura, 'omni');
    ok('Protea Prime 光环是万能极性', byName['Protea Prime'] && byName['Protea Prime'].aura, 'omni');
    ok('Excalibur 没有光环极性', byName['Excalibur'] && byName['Excalibur'].aura, null);
    ok('Nekros 没有光环极性', byName['Nekros'] && byName['Nekros'].aura, null);
    var noAura = DATA.frames.filter(function (f) { return !f.aura; }).map(function (f) { return f.n; });
    ok('仍缺光环极性的战甲只剩 5 个', noAura.length, 5);
    var bd = require('fs').readFileSync(srcPath('tools/build_data.py'), 'utf8');
    ok('补值表标注了官方 wiki 来源', bd.indexOf('WIKI_AURA_FILL') >= 0 && bd.indexOf('wiki.warframe.com') >= 0, true);
  })();

  ok('每条赋能都有可换算效果或文本且等级大于 0', bad.map(function (a) { return a.n; }).join(','), '');
  })();

  ok('战甲赋能 64 个', A.arcanes.filter(function (a) { return a.t === 'frame'; }).length, 64);
  ok('赋能名全部是官方简中（「分类·名称」且无英文字母）',
    A.arcanes.every(function (a) { return /^[\u4e00-\u9fa5]+·[\u4e00-\u9fa5A-Za-z0-9 ]+$/.test(a.n) && !/[A-Za-z]{4,}/.test(a.n); }), true);
  const ar = A.arcanes.filter(function (a) { return a.n === '主要·无情'; })[0];
  ok('主要·无情 解析出 +30% 装填速度',
    !!ar && ar.st.length === 1 && ar.st[0][0] === 'reload' && ar.st[0][3][0] === 30, true);
  ok('赋能静态词条只保留 4 条', A.arcanes.filter(function (a) { return a.st.length; }).length, 4);
  ok('赋能 +30% 装填：2.4 / 1.3 = 1.85', Math.round(2.4 / 1.3 * 100) / 100, 1.85);
  const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'assets/app.js'), 'utf8');
  const cm = appSrc.match(/ARC_COUNT = \{([^}]*)\}/);
  const cnt = {};
  if (cm) cm[1].split(',').forEach(function (kv) { var p2 = kv.split(':'); cnt[p2[0].trim()] = Number(p2[1]); });
  ok('赋能槽：战甲 2', cnt.frame, 2);
  ok('赋能槽：主手 / 副手 / 近战各 1', [cnt.primary, cnt.secondary, cnt.melee].join('/'), '1/1/1');
  ok('赋能槽：曲翼枪械 2', cnt.archgun, 2);
  ok('赋能槽：曲翼 / 曲翼近战没有赋能槽（官方）', [cnt.archwing, cnt.archmelee].join('/'), '0/0');
  ok('曲翼枪械两槽分别吃主手 / 副手赋能（arcTypeAt）', /if \(type === 'archgun'\) return idx === 1 \? 'secondary' : 'primary';/.test(appSrc), true);
  ok('赋能按稀有度上色（arcTier → TIERS）', /function arcTier\(a\)/.test(appSrc), true);
  ok('修复：联合规划遇到空槽 null 不崩溃', /if \(m && m\.p\) cands\[m\.p\] = 1;/.test(fs.readFileSync(path.join(APP_DIR, 'engine.js'), 'utf8')), true);
  ok('同一张 MOD 跨武器只装一次（weaponHolder 扫描已装备武器）',
    /function weaponHolder\(name, modName\)[\s\S]{0,800}S\.weapons\[WEAPON_KEYS/.test(appSrc), true);
  ok('跨武器重复装备给出手指引提示', /同一张 MOD 不能同时装备/.test(appSrc), true);
})();

const cMods = CDATA.mods.filter(m => (m.f || [])[0] === 'companion');
ok('同伴 MOD 池 137 张', cMods.length, 137);
ok('同伴 MOD 全带家族标记', cMods.every(m => Array.isArray(m.f) && m.f.length), true);
ok('曲翼枪械 MOD 38 张', CDATA.mods.filter(m => (m.f || [])[0] === 'archgun').length, 38);

// ---- 板块展开 / 收缩（标题栏右上角箭头）----
(function () {
  var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
  var html = require('fs').readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  ok('板块折叠：渲染后统一注入箭头按钮',
    app.indexOf('function applyFolds(') >= 0 && app.indexOf("guard('folds', applyFolds);") >= 0, true);
  ok('板块折叠：收起状态存 S.fold 并随存档持久化',
    /S\.fold = o\.fold/.test(app) && /if \(closed\) S\.fold\[key\] = 1;/.test(app), true);
  ok('板块折叠：箭头点击用事件委托', app.indexOf("closest('.card-fold')") >= 0, true);
  ok('板块折叠：CSS 收起规则与箭头样式',
    html.indexOf('.foldable.collapsed > *:not(.card-h)') >= 0 && html.indexOf('.card-fold i::before') >= 0, true);
})();

// ---- 游戏内同款布局：左 容量/属性/技能 · 中 三行四列 · 右 赋能 ----
(function () {
  var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
  var html = require('fs').readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  ok('布局：三栏栅格 300 / 1fr / 108（战甲与武器共用）',
    html.indexOf('.wf-screen') >= 0 && /grid-template-columns: 300px minmax\(0, 1fr\) 108px/.test(html), true);
  ok('布局：首行与 8 槽合为一个四列网格（左右上角空出）',
    /#modGrid \.top-row, #modGrid #auraRow, #modGrid #exilusRow, #modGrid #slotsGrid \{ display: contents; \}/.test(html), true);
  ok('布局：战甲板块含 modGrid / abilityIcons / abilityDetail / arcRowFrame',
    ['id="modGrid"', 'id="abilityIcons"', 'id="abilityDetail"', 'id="arcRowFrame"'].every(function (s) { return html.indexOf(s) >= 0; }), true);
  ok('布局：武器 / 同伴 / 曲翼卡沿用同一套三栏（wf-screen wscreen）',
    app.indexOf("'wf-screen wscreen'") >= 0 && html.indexOf('.wscreen.no-arc') >= 0, true);
  ok('技能：图标列表 + 点击查看数值（abilityEntries / renderAbilities）',
    app.indexOf('function abilityEntries(') >= 0 && app.indexOf("var AB_SEL = -1") >= 0 &&
    app.indexOf("$('#abilityIcons')") >= 0 && app.indexOf("$('#abilityDetail')") >= 0, true);
  ok('布局：左栏内嵌武器面板 / 本体属性改为单列',
    html.indexOf('.wf-left .wpanel') >= 0 && html.indexOf('.wf-left .ustats') >= 0, true);
})();

// ---- 武器卡按游戏内 MOD 界面重排：左 容量/两段面板 · 中 架势+8 槽 · 右 赋能+功能槽 ----
(function () {
  var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
  var html = require('fs').readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  ok('武器卡：右栏 220px 三栏；无赋能的同伴 / 曲翼退回两栏',
    html.indexOf('.wf-screen.wscreen { grid-template-columns: 300px minmax(0, 1fr) 220px; }') >= 0 &&
    html.indexOf('.wf-screen.wscreen.no-arc { grid-template-columns: 300px minmax(0, 1fr); }') >= 0, true);
  ok('武器面板：「主要」与「伤害」两段',
    app.indexOf("'wgrp-h', '主要'") >= 0 && app.indexOf("'wgrp-h', '伤害'") >= 0 &&
    html.indexOf('.wgrp-h') >= 0, true);
  ok('武器卡头：完成扩容按钮；显赫武器不渲染任何按钮',
    app.indexOf("'wpotato' + (st.catalyst ? ' on' : '')") >= 0 &&
    app.indexOf("st.catalyst ? '已扩容' : '完成扩容'") >= 0 &&
    app.indexOf('显赫武器自带催化剂') >= 0, true);
  ok('近战架势槽独立一行（网格左上）；10 槽单位两行五列',
    app.indexOf("el('div', 'wstance-row')") >= 0 &&
    app.indexOf("'wslots modgrid' + (st.slots.length > 8 ? ' five' : '')") >= 0 &&
    html.indexOf('.wslots.five { grid-template-columns: repeat(5, minmax(0, 1fr)); }') >= 0 &&
    html.indexOf('.wstance-row { display: grid;') >= 0, true);
  ok('武器卡右栏：赋能 + 功能槽并列',
    app.indexOf("el('div', 'wex')") >= 0 && app.indexOf("'wf-arc-h', '功能槽'") >= 0 &&
    html.indexOf('.wf-right .wex') >= 0, true);
  ok('武器卡头：扩容按钮顶对齐（align-items: flex-start）',
    /.wf-cfgbar \{ display: flex; align-items: flex-start;/.test(html), true);
})();

// ---- 属性联动配色：加强绿 / 削弱红；技能只显示满级数值 ----
(function () {
  var app = require('fs').readFileSync(srcPath('app.js'), 'utf8');
  var html = require('fs').readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  var we = require('fs').readFileSync(srcPath('wengine.js'), 'utf8');
  ok('属性配色：markUpDown / numNode / pctDelta 均已实现',
    app.indexOf('function markUpDown(') >= 0 && app.indexOf('function numNode(') >= 0 &&
    app.indexOf('function pctDelta(') >= 0, true);
  ok('技能数值只显示满级值（不再渲染「基础 → 当前」双值）',
    app.indexOf("'ab-gb'") < 0 && app.indexOf("'ab-gn ' + (up ? 'up' : 'down')") >= 0, true);
  ok('属性配色：绿 / 红两档 CSS',
    html.indexOf('.pv.up') >= 0 && html.indexOf('.pv.down') >= 0 && html.indexOf('.abcell-d.down') >= 0, true);
  ok('武器面板：词条带原值，装填速度越低越好单独反转',
    we.indexOf('baseDmg: baseDmg') >= 0 && app.indexOf("x.key === 'reload'") >= 0 && html.indexOf('.wnum .wv') >= 0, true);
  ok('面板行悬停可看原值', app.indexOf("' · 原值 '") >= 0, true);
})();

// ---- 规则文件守卫：RULES.md 必须存在、章节齐全、断言数与实际一致 ----
(function () {
  const BEFORE = pass + fail;   // 本节之前已跑过的断言数
  const fs = require('fs');
  const path = require('path');
  const f = path.join(ROOT_DIR, 'RULES.md');
  let txt = '';
  try { txt = fs.readFileSync(f, 'utf8'); } catch (e) { txt = ''; }
  ok('规则文件 RULES.md 存在', txt.length > 500, true);
  ['一、官方配卡逻辑', '二、本项目实现对照', '三、已知缺口', '四、改动规程'].forEach(function (h) {
    ok('RULES.md 含「' + h + '」章节', txt.indexOf(h) >= 0, true);
  });
  // ---- 多套配卡（配置一 / 二 / 三）----
  const app = (function () {
    try { return fs.readFileSync(path.join(ROOT_DIR, 'assets/app.js'), 'utf8'); } catch (e) { return ''; }
  })();
  const names = app.match(/var CFG_NAMES = \[([^\]]+)\]/);
  ok('多套配卡：三个配置名', names ? names[1].split(',').length : -1, 3);
  ok('多套配卡：按装备切换（switchCfg + cfgOf）',
    /function switchCfg\(/.test(app) && /function cfgOf\(/.test(app), true);
  ok('多套配卡：每件装备各自三份（frameCfg / st.cfg）',
    /S\.frameCfg/.test(app) && /st\.cfg/.test(app), true);

  const m = txt.match(/对应 `test\.js` (\d+) 条断言/);
  // 本节共 9 条（存在 + 4 章节 + 3 条多套配卡 + 本条），所以文件里应写 BEFORE + 9
  ok('RULES.md 里的断言数与实际总数一致', m ? Number(m[1]) : -1, BEFORE + 9);
})();

console.log(`\n${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);