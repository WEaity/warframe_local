const fs = require('fs');
const vm = require('vm');
const ctx = { window: {}, console };
vm.createContext(ctx);
const files = ['data.js', 'wdata.js', 'gdata.js', 'cdata.js', 'adata.js', 'shard.js',
  'powers.js', 'powers-zh.js', 'passive-zh.js', 'zh2.js', 'sets.js', 'zh.js'];
for (const f of files) {
  if (!fs.existsSync(f)) continue;
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}
const W = ctx.window;
const D = W.WF_DATA, WD = W.WF_WDATA, GD = W.WF_GDATA, CD = W.WF_CDATA;
const AD = W.WF_ADATA, SH = W.WF_SHARD, PZ = W.WF_POWERS_ZH || {}, PA = W.WF_PASSIVE_ZH || {};
const P = W.WF_POWERS || {};
const out = {};

// 战甲
const frames = (D.frames || []);
out.frames = {
  total: frames.length,
  noAura: frames.filter(f => !f.aura).map(f => f.n),
  noSkills: frames.filter(f => !(P[f.n] || P[String(f.n).replace(/ (Prime|Umbra)$/, '')])).map(f => f.n),
  noPassive: frames.filter(f => !(PA[f.n] || PA[String(f.n).replace(/ (Prime|Umbra)$/, '')])).map(f => f.n),
};

// 战甲 MOD
const mods = (D.mods || []);
const nullAll = mods.filter(m => (m.s || []).every(s => s[0] == null));
const noNum = mods.filter(m => (m.s || []).length === 0 && (m.t || []).length === 0);
out.mods = {
  total: mods.length,
  hasUniqueName: mods.filter(m => m.u).length,
  hasZhCard: mods.filter(m => (W.WF_ZH2 && W.WF_ZH2.mods[m.u])).length,
  allKeysNull: nullAll.length,
  noNumericLine: noNum.map(m => m.n),
};

// 常规武器
const gw = (GD.weapons || []);
out.gear = {
  total: gw.length,
  noTotal: gw.filter(w => !w.total).map(w => w.n),
  meleeNoStf: gw.filter(w => w.s === 'melee' && !w.stf).length,
  noZhw: gw.filter(w => !(W.WF_ZH2 && W.WF_ZH2.weapons[w.u])).length,
};

// 显赫武器
const ew = (WD.weapons || []);
out.exalted = {
  total: ew.length,
  noTotal: ew.filter(w => !w.total).map(w => w.n),
  noStance: ew.filter(w => w.s === 'melee' && !w.stn).length,
};

// 同伴 / 空战
const un = (CD.units || []);
const by = {};
un.forEach(u => { by[u.s] = (by[u.s] || 0) + 1; });
out.units = {
  total: un.length,
  byBoard: by,
  noBodyStats: un.filter(u => u.s === 'companion' && u.hp == null).map(u => u.n),
  noTotal: un.filter(u => u.total == null).length,
};

// 赋能
const ar = (AD.arcanes || []);
out.arcanes = {
  total: ar.length,
  withCond: ar.filter(a => (a.cs || []).length).length,
  withStatic: ar.filter(a => (a.st || []).length).length,
  withBattery: ar.filter(a => a.dyn).length,
  textOnly: ar.filter(a => !(a.cs || []).length && !(a.st || []).length && !a.dyn).length,
};

out.shard = { colors: (SH.colors || []).length, options: Object.keys(SH.opts || {}).reduce((n, k) => n + SH.opts[k].length, 0) };
out.sets = (W.WF_SETS ? Object.keys(W.WF_SETS).length : 0);
out.powers = { frames: Object.keys(P).length, abilities: Object.values(P).reduce((n, a) => n + a.length, 0) };
out.powersZh = { frames: Object.keys(PZ).length };
out.passive = { frames: Object.keys(PA).length };
out.zh = {
  mods: W.WF_ZH2 ? Object.keys(W.WF_ZH2.mods).length : 0,
  weapons: W.WF_ZH2 ? Object.keys(W.WF_ZH2.weapons).length : 0,
  warframes: W.WF_ZH2 ? Object.keys(W.WF_ZH2.warframes).length : 0,
};
console.log(JSON.stringify(out, null, 1));
