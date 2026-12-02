/*!
 * audit_data_layer.js — 数据层结构 / 冗余 / 引用完整性 / 一致性 审计
 *
 * 只读：加载 data/*.js 与 raw/*.json，输出 JSON 报告到 stdout（可 --write 落盘）。
 * 运行：node tools/audit/audit_data_layer.js
 *
 * 注意：不修改任何数据文件，也不引入外部数值；所有数字均来自项目内文件。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'data');
const RAW = path.join(ROOT, 'raw');

const DATA_FILES = [
  'data.js', 'zh.js', 'zh2.js', 'sets.js', 'powers.js', 'powers-zh.js',
  'powers-fill.js', 'passive-zh.js', 'gdata.js', 'cdata.js', 'adata.js',
  'shard.js', 'wdata.js'
];

function kb(n) { return Math.round(n / 1024 * 10) / 10; }

/* ---------- 1. 载入 ---------- */
const ctx = { window: {}, console };
vm.createContext(ctx);
const inventory = [];
for (const f of DATA_FILES) {
  const p = path.join(DATA, f);
  const src = fs.readFileSync(p, 'utf8');
  const t0 = process.hrtime.bigint();
  vm.runInContext(src, ctx, { filename: f });
  const t1 = process.hrtime.bigint();
  inventory.push({
    file: 'data/' + f,
    bytes: Buffer.byteLength(src),
    kb: kb(Buffer.byteLength(src)),
    gzipKb: kb(zlib.gzipSync(src).length),
    evalMs: Number(t1 - t0) / 1e6
  });
}
const W = ctx.window;
const D = W.WF_DATA, G = W.WF_GDATA, WD = W.WF_WDATA, C = W.WF_CDATA;
const A = W.WF_ADATA, SH = W.WF_SHARD, SETS = W.WF_SETS || {};
const P = W.WF_POWERS || {}, PZ = W.WF_POWERS_ZH || {}, PA = W.WF_PASSIVE_ZH || {};
const ZH = W.WF_ZH || {}, ZH2 = W.WF_ZH2 || { mods: {}, weapons: {}, warframes: {} };

/* ---------- 工具 ---------- */
function dupBy(arr, keyFn) {
  const seen = new Map();
  const dups = [];
  for (const x of arr) {
    const k = keyFn(x);
    if (k == null) continue;
    if (seen.has(k)) dups.push(k); else seen.set(k, 1);
  }
  return { dupCount: dups.length, sample: dups.slice(0, 8), uniq: seen.size };
}
function deepEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function coreMod(m) {
  return { n: m.n, p: m.p, d: m.d, r: m.r, ry: m.ry, s: m.s, t: m.t, set: m.set, sv: m.sv };
}
function arrSum(a) { return a.reduce((s, v) => s + v, 0); }

/* ---------- 2. 清单与体积 ---------- */
const totals = inventory.reduce((s, x) => ({
  bytes: s.bytes + x.bytes, gzip: s.gzip + x.gzipKb * 1024, evalMs: s.evalMs + x.evalMs
}), { bytes: 0, gzip: 0, evalMs: 0 });

/* ---------- 3. 各数据集规模 / 重复 ---------- */
const sets = {
  'D.frames': { arr: D.frames, n: 'n', u: 'u' },
  'D.mods': { arr: D.mods, n: 'n', u: 'u' },
  'G.weapons': { arr: G.weapons, n: 'n', u: 'u' },
  'G.mods': { arr: G.mods, n: 'n', u: 'u' },
  'W.weapons': { arr: WD.weapons, n: 'n', u: 'u' },
  'W.mods': { arr: WD.mods, n: 'n', u: 'u' },
  'C.units': { arr: C.units, n: 'n', u: 'u' },
  'C.mods': { arr: C.mods, n: 'n', u: 'u' },
  'A.arcanes': { arr: A.arcanes, n: 'n', u: 'u' }
};
const setStats = {};
for (const [k, v] of Object.entries(sets)) {
  const dn = dupBy(v.arr, x => x[v.n]);
  const du = dupBy(v.arr, x => x[v.u]);
  const noKey = v.arr.filter(x => x[v.u] == null).length;
  setStats[k] = {
    count: v.arr.length,
    uniqueNames: dn.uniq, dupNames: dn.dupCount, dupNamesSample: dn.sample,
    uniqueUniqueNames: du.uniq, dupUniqueNames: du.dupCount, dupUniqueNamesSample: du.sample,
    missingUniqueName: noKey
  };
}
setStats['D.frames'].missingUniqueName = D.frames.filter(f => f.u == null).length;

/* ---------- 4. 跨数据集重复（同一 uniqueName） ---------- */
const pools = { D: D.mods, G: G.mods, W: WD.mods, C: C.mods };
const poolPair = {};
const names = Object.keys(pools);
for (let i = 0; i < names.length; i++) {
  for (let j = i + 1; j < names.length; j++) {
    const a = names[i], b = names[j];
    const mapB = new Map(pools[b].map(m => [m.u, m]));
    const shared = pools[a].filter(m => mapB.has(m.u));
    const identical = shared.filter(m => deepEqual(coreMod(m), coreMod(mapB.get(m.u))));
    const divergent = shared.filter(m => !deepEqual(coreMod(m), coreMod(mapB.get(m.u))));
    poolPair[a + '~' + b] = {
      shared: shared.length,
      coreEqual: identical.length,
      coreDivergent: divergent.length,
      divergentSample: divergent.slice(0, 5).map(m => {
        const o = mapB.get(m.u);
        return {
          n: m.n, u: m.u,
          fields: ['n', 'p', 'd', 'r', 'ry'].filter(f => JSON.stringify(m[f]) !== JSON.stringify(o[f])),
          a: { p: m.p, d: m.d, r: m.r }, b: { p: o.p, d: o.d, r: o.r }
        };
      }),
      duplicatePayloadKb: kb(shared.filter(m => deepEqual(coreMod(m), coreMod(mapB.get(m.u))))
        .reduce((s, m) => s + JSON.stringify(m).length, 0))
    };
  }
}

/* ---------- 5. 中文数据覆盖 / 冗余 ---------- */
const refU = new Set();
[D.mods, G.mods, WD.mods, C.mods].forEach(list => list.forEach(m => m.u && refU.add(m.u)));
[A.arcanes, G.weapons, WD.weapons, C.units].forEach(list => list.forEach(m => m.u && refU.add(m.u)));
const zhModKeys = Object.keys(ZH2.mods || {});
const zhUsed = zhModKeys.filter(u => refU.has(u));
const zhUnused = zhModKeys.filter(u => !refU.has(u));
const zhUnusedBytes = zhUnused.reduce((s, u) => s + JSON.stringify(ZH2.mods[u]).length + u.length + 5, 0);
const zhOnlyName = zhModKeys.filter(u => {
  const e = ZH2.mods[u];
  return e && !e.d && (!e.s || !e.s.length);
}).length;
const refWithoutZh = [...refU].filter(u => !ZH2.mods[u]).length;

const zhOldKeys = Object.keys(ZH);
const allNames = new Set();
[D.mods, G.mods, WD.mods, C.mods, WD.weapons, A.arcanes].forEach(l => l.forEach(m => m.n && allNames.add(m.n)));
const zhOldStale = zhOldKeys.filter(k => !allNames.has(k));

/* 武器中文名覆盖 */
const gWeaponsNoZh = G.weapons.filter(w => !ZH2.weapons[w.u]).length;
const wWeaponsNoZh = WD.weapons.filter(w => !ZH2.weapons[w.u]).length;
const frameZh = ZH2.warframes || {};
const rawFrames = JSON.parse(fs.readFileSync(path.join(RAW, 'Warframes.json'), 'utf8'))
  .filter(f => f.type === 'Warframe');
const frameZhResolvable = rawFrames.filter(f => frameZh[f.uniqueName]).length;

/* ---------- 6. 引用完整性 ---------- */
const frameNames = new Set(D.frames.map(f => f.n));
const modNames = new Set(D.mods.map(m => m.n));
const gModNames = new Set(G.mods.map(m => m.n));
const wModNames = new Set(WD.mods.map(m => m.n));
const cModNames = new Set(C.mods.map(m => m.n));
const allWeaponNames = new Set([].concat(G.weapons, WD.weapons).map(w => w.n));
const stanceNames = new Set(G.mods.filter(m => m.c === 'stance').map(m => m.n));

const orphans = {
  augmentOwnerNotFrame: D.mods.filter(m => m.c === 'augment' && m.o && !frameNames.has(m.o))
    .map(m => ({ mod: m.n, owner: m.o })),
  dModSetNotInSets: [...new Set(D.mods.filter(m => m.set && !SETS[m.set]).map(m => m.set))],
  gWeaponStanceMissing: G.weapons.filter(w => w.stf && !stanceNames.has(w.stf))
    .map(w => ({ weapon: w.n, stf: w.stf })),
  wFrameKeyNotInFrames: Object.keys(WD.frames || {}).filter(k => !frameNames.has(k)),
  wFrameWeaponMissing: Object.entries(WD.frames || {}).flatMap(([k, list]) =>
    list.filter(n => !allWeaponNames.has(n)).map(n => ({ frame: k, weapon: n }))),
  cExaltCompKeyNotFrame: Object.keys(C.exaltComp || {}).filter(k => !frameNames.has(k)),
  cExaltCompWeaponMissing: Object.values(C.exaltComp || {}).filter(n => !allWeaponNames.has(n)),
  cExaltCompClawMissing: Object.values(C.exaltCompClaw || {}).filter(n => !allWeaponNames.has(n)),
  powersFrameNotInFrames: Object.keys(P).filter(k => !frameNames.has(k) &&
    !frameNames.has(String(k).replace(/ (Prime|Umbra)$/, ''))),
  powersZhFrameNotInFrames: Object.keys(PZ).filter(k => !frameNames.has(k) &&
    !frameNames.has(String(k).replace(/ (Prime|Umbra)$/, ''))),
  passiveFrameNotInFrames: Object.keys(PA).filter(k => !frameNames.has(k) &&
    !frameNames.has(String(k).replace(/ (Prime|Umbra)$/, ''))),
  frameWithoutPowers: D.frames.filter(f => !(P[f.n] || P[String(f.n).replace(/ (Prime|Umbra)$/, '')])).map(f => f.n),
  frameWithoutPassive: D.frames.filter(f => !(PA[f.n] || PA[String(f.n).replace(/ (Prime|Umbra)$/, '')])).map(f => f.n)
};
const orphanCounts = Object.fromEntries(Object.entries(orphans).map(([k, v]) => [k, v.length]));

/* ---------- 7. 数值质量 ---------- */
function statAudit(list) {
  let statRows = 0, nullKeyRows = 0, modsAllNull = 0, modsWithAnyNull = 0;
  const nonPctMapped = [];
  const MAPPED = new Set(['hp', 'shield', 'armor', 'energy', 'str', 'dur', 'rng', 'eff', 'sprint', 'cast']);
  for (const m of list) {
    const st = m.s || [];
    let allNull = st.length > 0, anyNull = false;
    for (const row of st) {
      statRows++;
      if (row[0] == null) { nullKeyRows++; anyNull = true; } else { allNull = false; }
      if (MAPPED.has(row[0]) && row[2] !== '%') nonPctMapped.push({ mod: m.n, stat: row });
    }
    if (allNull) modsAllNull++;
    if (anyNull) modsWithAnyNull++;
  }
  return { statRows, nullKeyRows, modsAllNull, modsWithAnyNull, nonPctMappedCount: nonPctMapped.length, nonPctMappedSample: nonPctMapped.slice(0, 8) };
}
const dStat = statAudit(D.mods);

function floatNoise(list, fields) {
  const out = [];
  for (const x of list) for (const f of fields) {
    const v = x[f];
    if (typeof v === 'number' && !Number.isInteger(v) && String(v).replace(/^-?\d+\./, '').length > 4) {
      out.push({ n: x.n, f, v });
    }
  }
  return out;
}
const frameFloatNoise = floatNoise(D.frames, ['h', 's', 'a', 'e', 'sp']);
const gFloatNoise = floatNoise(G.weapons, ['total', 'cc', 'cd', 'sc', 'ms', 'fr', 'rng']);
const wFloatNoise = floatNoise(WD.weapons, ['total', 'cc', 'cd', 'sc', 'ms', 'fr', 'rng']);

function weaponAudit(list, label) {
  const zeroTotal = list.filter(w => !w.total || w.total <= 0).map(w => w.n);
  const badCc = list.filter(w => typeof w.cc === 'number' && (w.cc < 0 || w.cc > 100)).map(w => ({ n: w.n, cc: w.cc }));
  const badSc = list.filter(w => typeof w.sc === 'number' && (w.sc < 0 || w.sc > 100)).map(w => ({ n: w.n, sc: w.sc }));
  const meleeNoStf = list.filter(w => w.s === 'melee' && !w.stf).map(w => w.n);
  const sumMismatch = [];
  for (const w of list) {
    if (!w.dmg) continue;
    const sum = Object.keys(w.dmg).reduce((s, k) => s + (w.dmg[k] || 0), 0);
    if (w.total && Math.abs(sum - w.total) > 0.51) sumMismatch.push({ n: w.n, total: w.total, sum: Math.round(sum * 100) / 100 });
  }
  return { label, zeroTotal, badCc, badSc, meleeNoStfCount: meleeNoStf.length, meleeNoStf, sumMismatchCount: sumMismatch.length, sumMismatchSample: sumMismatch.slice(0, 8) };
}
const gWeap = weaponAudit(G.weapons, 'G');
const wWeap = weaponAudit(WD.weapons, 'W');

const unitAudit = {
  count: C.units.length,
  bySlot: C.units.reduce((o, u) => (o[u.s] = (o[u.s] || 0) + 1, o), {}),
  noHp: C.units.filter(u => u.s === 'companion' && u.hp == null).map(u => u.n),
  noTotal: C.units.filter(u => u.total == null).map(u => u.n),
  mrNull: C.units.filter(u => u.mr == null).length
};

const arcaneAudit = {
  count: A.arcanes.length,
  byType: A.arcanes.reduce((o, a) => (o[a.t] = (o[a.t] || 0) + 1, o), {}),
  noRank: A.arcanes.filter(a => a.r == null).length,
  noText: A.arcanes.filter(a => !(a.s || []).length).length,
  duplicatedTextRows: (() => {
    let n = 0;
    A.arcanes.forEach(a => { const s = a.s || []; if (new Set(s).size !== s.length) n++; });
    return n;
  })()
};

/* ---------- 8. 元数据 / 构建新鲜度 ---------- */
const metas = {
  'data.js': D.meta, 'gdata.js': G.meta, 'wdata.js': WD.meta, 'cdata.js': C.meta,
  'adata.js': A.meta, 'shard.js': SH.meta
};
const buildDates = {};
for (const [f, m] of Object.entries(metas)) if (m) buildDates[f] = m.built || m.source || null;
const dataMtime = {};
for (const f of DATA_FILES) {
  const st = fs.statSync(path.join(DATA, f));
  dataMtime[f] = st.mtime.toISOString().slice(0, 10);
}

/* ---------- 9. 性能微基准（纯数据/纯函数层） ---------- */
const E = require(path.join(ROOT, 'assets', 'engine.js'));
const WE = require(path.join(ROOT, 'assets', 'wengine.js'));
function bench(fn, iters) {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < iters; i++) fn(i);
  return Number(process.hrtime.bigint() - t0) / 1e6 / iters;
}
const sampleFrame = D.frames.find(f => f.n === 'Ash');
const sampleMods = D.mods.filter(m => m.c === 'normal').slice(0, 8)
  .map(m => ({ mod: m, rank: m.r }));
const sampleWeapon = G.weapons.find(w => w.s === 'primary') || G.weapons[0];
const sampleWMods = [];
const panelMs = bench(() => E.computePanel(sampleFrame, sampleMods), 2000);
const formaMs = bench(() => E.formaPlan({ reactor: true, slots: sampleMods.map((x, i) => ({ polarity: 'madurai', mod: x })) }, 0), 500);
const wpanelMs = bench(() => WE.computePanel(sampleWeapon, sampleWMods, { str: 130, arcStats: [] }), 2000);

/* 模拟选卡池：每次键入 = filter(pool) + 全量 describe 前置数据 */
const poolsByKind = {
  normal: D.mods.filter(m => m.c === 'normal').length,
  aura: D.mods.filter(m => m.c === 'aura').length,
  exilus: D.mods.filter(m => m.x && (m.c !== 'augment' || true)).length
};

/* ---------- 10. 输出 ---------- */
const report = {
  generatedAt: new Date().toISOString(),
  totals: {
    dataBytes: totals.bytes,
    dataKb: kb(totals.bytes),
    dataGzipKb: kb(totals.gzip),
    evalMsTotal: Math.round(totals.evalMs * 10) / 10,
    scriptTagCount: DATA_FILES.length,
    repoSizeNote: 'raw/ 22.6MB 不随页面加载；_backups/ 9.0MB 为历史 zip'
  },
  inventory,
  setStats,
  crossDataset: poolPair,
  zh: {
    zh2Mods: zhModKeys.length,
    referencedUniqueNames: refU.size,
    usedEntries: zhUsed.length,
    unusedEntries: zhUnused.length,
    unusedKb: kb(zhUnusedBytes),
    entriesWithNameOnly: zhOnlyName,
    referencedWithoutZhEntry: refWithoutZh,
    zhOldKeys: zhOldKeys.length,
    zhOldStaleKeys: zhOldStale.length,
    zhOldStaleSample: zhOldStale.slice(0, 10),
    frameZhResolvableInRaw: frameZhResolvable,
    rawFrameCount: rawFrames.length,
    dFramesWithUniqueName: D.frames.filter(f => f.u).length,
    gWeaponsNoZh,
    wWeaponsNoZh
  },
  orphans: Object.assign({ counts: orphanCounts }, orphans),
  modStats: dStat,
  floatNoise: {
    frames: { count: frameFloatNoise.length, sample: frameFloatNoise.slice(0, 5) },
    gWeapons: { count: gFloatNoise.length, sample: gFloatNoise.slice(0, 5) },
    wWeapons: { count: wFloatNoise.length, sample: wFloatNoise.slice(0, 5) }
  },
  weapons: { g: gWeap, w: wWeap },
  units: unitAudit,
  arcanes: arcaneAudit,
  meta: { buildDates, dataMtime },
  perf: {
    computePanelMs: Math.round(panelMs * 1000) / 1000,
    formaPlanMs: Math.round(formaMs * 1000) / 1000,
    weaponPanelMs: Math.round(wpanelMs * 1000) / 1000,
    modPoolSizes: poolsByKind
  }
};

if (process.argv.includes('--write')) {
  const out = path.join(ROOT, 'tools', 'audit', 'data-audit-2026-12-02.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.error('written', out);
}
console.log(JSON.stringify(report, null, 1));
