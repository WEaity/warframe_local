/*!
 * app.js — 界面与交互
 */
(function () {
  'use strict';
  var D = window.WF_DATA, E = window.WFEngine;
  var MOD = E.byName(D);
  var FRAMES = {};
  D.frames.forEach(function (f) { FRAMES[f.n] = f; });
  /* 显赫武器数据（wdata.js，可能没加载） */
  var WD = window.WF_WDATA || null;
  var WE = window.WFWeaponEngine || null;
  var WMAP = {}, WMOD = {};
  if (WD) {
    (WD.weapons || []).forEach(function (w) { WMAP[w.n] = w; });
    (WD.mods || []).forEach(function (m) { WMOD[m.n] = m; });
  }
  /* 官方简中名：优先 DE 官方简中导出（zh2.js，按 uniqueName），再退回 zh.js 的老对照 */
  var ZH = window.WF_ZH || {};
  var ZH2 = window.WF_ZH2 || { mods: {}, weapons: {} };
  var PZ = window.WF_POWERS_ZH || {};
  var CN_BY_EN = {};          // 英文名 -> 中文名（mod / 战甲 / 显赫武器 全走这张表）
  function buildCnIndex() {
    var tbl = ZH2.mods || {}, i, m, cn;
    (D.mods || []).forEach(function (mm) {
      cn = (tbl[mm.u] || {}).n;
      if (cn) CN_BY_EN[mm.n] = cn;
    });
    (WD.mods || []).forEach(function (mm) {
      cn = (tbl[mm.u] || {}).n;
      if (cn) CN_BY_EN[mm.n] = cn;
    });
    // gdata / cdata 的 MOD 与武器：n 已是官方简中，en 是英文名，双向补齐
    var gd = window.WF_GDATA, cd = window.WF_CDATA;
    (gd ? (gd.mods || []) : []).concat(cd ? (cd.mods || []) : []).forEach(function (mm) {
      if (!mm.en) return;
      cn = (tbl[mm.u] || {}).n || mm.n;
      if (cn && cn !== mm.en) CN_BY_EN[mm.en] = cn;
    });
    (gd ? (gd.weapons || []) : []).forEach(function (w) {
      if (w.en && w.n && w.n !== w.en) CN_BY_EN[w.en] = w.n;
    });
    for (i in ZH) { if (!CN_BY_EN[i]) CN_BY_EN[i] = ZH[i]; }   // 老对照兜底
    // 显赫武器官方中文名
    var wpl = ZH2.weapons || {};
    ALTW = {};
    (WD.weapons || []).forEach(function (w) {
      cn = (wpl[w.u] || {}).n || (typeof wpl[w.u] === 'string' ? wpl[w.u] : null);
      if (cn) { CN_BY_EN[w.n] = cn; ALTW[w.n] = cn; }
    });
    (D.frames || []).forEach(function (f) {
      var wz = (ZH2.warframes || {})[f.u];
      if (wz) CN_BY_EN[f.n] = wz;
    });
  }
  var ALTW = {};
  // 技能数据里的集团卡名大小写常和 mod 数据不一致（Wrath of Ukko vs Wrath Of Ukko），
  // 所以再做一份小写索引兜底
  var CN_LOWER = {};
  (function () {
    var k;
    for (k in CN_BY_EN) { if (!CN_LOWER[k.toLowerCase()]) CN_LOWER[k.toLowerCase()] = CN_BY_EN[k]; }
    for (k in ZH) { if (!CN_LOWER[k.toLowerCase()]) CN_LOWER[k.toLowerCase()] = ZH[k]; }
  })();
  function label(name) {
    if (name == null) return name;
    return CN_BY_EN[name] || ZH[name] || CN_LOWER[String(name).toLowerCase()] || name;
  }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); }
  function dual(name) { var c = label(name); return c === name ? name : c + ' / ' + name; }
  /** mod 的官方简中卡面（名称 / 描述 / 每级数值行），没有就返回 null */
  function zhCard(mod) {
    if (!mod || !mod.u) return null;
    var e = (ZH2.mods || {})[mod.u];
    return e && (e.n || (e.s && e.s.length) || e.d) ? e : null;
  }
  var STORE_KEY = 'wf-calc-build-v2';
  var STORE_VER = 3;
  var BAK_KEY = STORE_KEY + '-bak';
  var LOADED_VER = STORE_VER;      // 读档时的存档版本（<3 时首帧迁移折叠键）
  var NOTE_T = 0;
  /** 非致命提示：控制台 + 右下角 6 秒气泡（替代静默吞错） */
  function note(msg) {
    try { console.warn('[配卡台]', msg); } catch (e) {}
    try {
      var host = document.getElementById('statusNote');
      if (!host) {
        host = document.createElement('div'); host.id = 'statusNote'; host.className = 'status-note';
        document.body.appendChild(host);
      }
      host.textContent = msg; host.classList.add('on');
      clearTimeout(NOTE_T);
      NOTE_T = setTimeout(function () { host.classList.remove('on'); }, 6000);
    } catch (e2) {}
  }
  /* Exilus 资格来自数据（WFCD 的 isUtility 标记），不再手工维护名单 */
  function isExilus(m) { return !!(m && m.x); }
  /* ---------- mod 家族：同一张 mod 的各版本互斥（持久力 / 持久力 Prime / 执刑官 持久力） ---------- */
  var FAM_KNOWN = {};
  (function () {
    var all = D.mods.slice();
    if (WD) Array.prototype.push.apply(all, WD.mods || []);
    var gd = window.WF_GDATA, cd = window.WF_CDATA;
    if (gd) Array.prototype.push.apply(all, gd.mods || []);
    if (cd) Array.prototype.push.apply(all, cd.mods || []);
    all.forEach(function (m) {
      FAM_KNOWN[E.familyKey(m.n, ZH[m.n] || (m.en && m.n !== m.en ? m.n : ''))] = true;
    });
    (gd ? (gd.mods || []) : []).concat(cd ? (cd.mods || []) : []).forEach(function (m) {
      if (m.en) FAM_KNOWN[E.familyKey(m.en, m.n)] = true;
    });
  })();
  var EDITION_RE = /^(执刑官|牺牲|暗影|并合|镀层)\s+/;
  var EDITION_RE_EN = /^(Archon|Primed|Umbral|Sacrificial|Amalgam|Galvanized)\s+/i;
  function famOf(name) {
    if (!name) return '';
    var cn = ZH[name] || '';
    var key = E.familyKey(name, ZH[name]);
    if (FAM_KNOWN[key]) return key;
    /* 只有「带版本前缀」的 mod 才做进一步归并：并合系列会把武器名带进来（并合 弗拉克斯 杀伤计数）。
       武器专属 mod（天薙刀 压迫点）没有版本前缀，不能和压迫点算同一张。 */
    var edition = EDITION_RE.test(cn) || /\s*Prime$/i.test(cn) || EDITION_RE_EN.test(name);
    if (!edition) return key;
    var cut = key.indexOf(':');
    var parts = key.slice(cut + 1).split(/\s+/);
    if (parts.length > 1) {
      var alt = key.slice(0, cut + 1) + parts[parts.length - 1];
      if (FAM_KNOWN[alt]) return alt;
    }
    return key;
  }
  var S = {
    frame: 'Excalibur', reactor: true, exilus: true,
    slots: [], aura: null, aura2: null, ex: null,
    weap: {}, weapTab: null,
    weapons: { primary: null, secondary: null, melee: null, companion: null, compweapon: null, archwing: null, archgun: null, archmelee: null },
    gear: null,
    arc: {}, arcR: {}, shard: [null, null, null, null, null],
    cfg: {}, frameCfg: [null, null, null],
    fold: {}   // 板块展开/收缩状态（键 = 板块 id 或 "板块id/标题"）
  };
  var SET_COUNTS = {};
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }
  /* ---------- 稀有度 / 版本配色 ---------- */
  /* 游戏内的稀有度色：普通=铜、罕见=银、稀有=金、传说=铂金。
     Prime 系列本身就是传说稀有度（同一张铂金卡面），所以和「传说」合并为一档。 */
  var TIERS = {
    archon:   { color: '#e2603c', name: '执刑官', bg: 0.16 },
    legend:   { color: '#f4f9ff', name: '传说', bg: 0.22 },
    rare:     { color: '#d8b757', name: '稀有', bg: 0.15 },
    uncommon: { color: '#8b9bab', name: '罕见', bg: 0.12 },
    common:   { color: '#b07a45', name: '普通', bg: 0.15 }
  };
  var TIER_ORDER = { archon: 0, legend: 1, rare: 2, uncommon: 3, common: 4 };
  /** 极性顺序（选择器筛选用；乌奈鲁没有 mod，筛选条里也不列） */
  var POL_ORDER = ['madurai', 'vazarin', 'naramon', 'zenurik', 'umbra', 'omni'];
  /** 槽位极性循环 / 弹窗里可选的极性（含未极化，不含乌奈鲁） */
  var POL_CYCLE = [null, 'madurai', 'vazarin', 'naramon', 'zenurik', 'umbra', 'omni'];
  function tierOf(mod) {
    if (!mod) return 'common';
    if (/^Archon /.test(mod.n)) return 'archon';
    if (/^Primed /.test(mod.n)) return 'legend';
    var ry = String(mod.ry || '').toLowerCase();
    if (ry === 'legendary') return 'legend';
    if (ry === 'rare') return 'rare';
    if (ry === 'uncommon') return 'uncommon';
    return 'common';
  }
  function hexA(hex, alpha) {
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }
  /** 把 tier 配色写到节点的 CSS 变量上 */
  function applyTier(node, mod) {
    if (!node || !mod) return;
    var t = TIERS[tierOf(mod)];
    node.style.setProperty('--tier', t.color);
    node.style.setProperty('--tier-bg', hexA(t.color, t.bg == null ? 0.15 : t.bg));
    node.style.setProperty('--tier-line', hexA(t.color, 0.52));
  }
  /* ---------- 状态 ---------- */
  function defaultPolarities(name) {
    var f = FRAMES[name];
    var out = [];
    for (var i = 0; i < 8; i++) out.push(f.pol[i] || null);
    return out;
  }
  function freshBuild(name) {
    var f = FRAMES[name];
    S.frame = name;
    S.slots = defaultPolarities(name).map(function (p) { return { polarity: p, mod: null }; });
    S.aura = { polarity: f.aura, mod: null };
    S.ex = { polarity: null, mod: null };
  }
  /* 首次打开时的示例配卡（让面板与极化规划立刻可见） */
  var PRESET = {
    slots: ['Vitality', 'Steel Fiber', 'Flow', 'Intensify', 'Continuity', 'Streamline', 'Rush', 'Redirection'],
    aura: 'Steel Charge'
  };
  function presetBuild(name) {
    freshBuild(name);
    PRESET.slots.forEach(function (n, i) {
      var m = MOD[n];
      if (m && S.slots[i]) S.slots[i].mod = { n: m.n, rank: m.r };
    });
    var a = MOD[PRESET.aura];
    if (a) S.aura.mod = { n: a.n, rank: a.r };
  }
  /* 换战甲：保留同一批 mod（掉落的专属强化 mod 除外），槽位极性回到新战甲默认 */
  function switchFrame(name) {
    var keep = S.slots.map(function (s) { return s.mod; });
    var keepAura = S.aura.mod;
    freshBuild(name);
    keep.forEach(function (m, i) {
      if (!m || !MOD[m.n]) return;
      var def = MOD[m.n];
      if (def.c === 'augment' && !augOwner(def.o, name)) return;
      S.slots[i].mod = m;
    });
    if (keepAura && MOD[keepAura.n] && MOD[keepAura.n].c === 'aura') S.aura.mod = keepAura;
  }
  function save() {
    S.v = STORE_VER;
    try { if (typeof syncCfgs === 'function') syncCfgs(); } catch (e) { /* 忽略 */ }
    try {
      var raw = JSON.stringify(S);
      // 覆盖前把最后一份「能解析的」旧档留作备份，主档坏掉时可回退
      var old = null;
      try { old = localStorage.getItem(STORE_KEY); } catch (e2) { old = null; }
      if (old) {
        try { JSON.parse(old); localStorage.setItem(BAK_KEY, old); } catch (e3) { /* 坏档不备份 */ }
      }
      localStorage.setItem(STORE_KEY, raw);
    } catch (e) {
      note('存档写入失败：' + (e && e.message ? e.message : e));
    }
  }
  /** 槽位 mod 归一成 {n, rank}；查不到就丢（weapon=true 时查 WMOD） */
  function normSlotMod(m, weapon) {
    if (!m) return null;
    var name = (m.mod && m.mod.n) || m.n;
    if (!name) return null;
    var found = weapon ? (WMOD[name] || MOD[name]) : (MOD[name] || WMOD[name]);
    if (!found) return null;
    var rank = m.rank == null ? (found.r || 0) : m.rank;
    return { n: found.n, rank: Math.max(0, Math.min(found.r || 0, rank)) };
  }
  /** 配置快照归一：slots 数组里的每项过 normSlotMod */
  function normCfg(c, weapon) {
    if (!c || !Array.isArray(c.slots)) return;
    c.slots = c.slots.map(function (x) { return normSlotMod(x, weapon); });
    if (c.aura !== undefined) c.aura = normSlotMod(c.aura, weapon);
    if (c.aura2 !== undefined) c.aura2 = normSlotMod(c.aura2, weapon);
    if (c.ex !== undefined) c.ex = normSlotMod(c.ex, weapon);
    if (c.exu !== undefined) c.exu = normSlotMod(c.exu, weapon);
    if (c.stance !== undefined) c.stance = normSlotMod(c.stance, weapon);
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY), o = null, fromBak = false;
      if (raw) { try { o = JSON.parse(raw); } catch (e0) { o = null; } }
      if (!o) {
        try {
          raw = localStorage.getItem(BAK_KEY);
          o = raw ? JSON.parse(raw) : null;
          fromBak = !!o;
        } catch (e1) { o = null; }
      }
      if (!o) return false;
      LOADED_VER = o.v || 1;
      if (!FRAMES[o.frame] || !Array.isArray(o.slots) || o.slots.length !== 8) return false;
      S.frame = o.frame; S.reactor = !!o.reactor; S.exilus = !!o.exilus;
      S.slots = o.slots; S.aura = o.aura || { polarity: null, mod: null }; S.ex = o.ex || { polarity: null, mod: null };
      S.weap = o.weap && typeof o.weap === 'object' ? o.weap : {};
      S.weapTab = o.weapTab || null;
      S.aura2 = o.aura2 || { polarity: null, mod: null };
      S.weapons = o.weapons && typeof o.weapons === 'object' ? o.weapons : { primary: null, secondary: null, melee: null, companion: null, compweapon: null, archwing: null, archgun: null, archmelee: null };
      S.gear = o.gear || null;
      if (S.gear && !GWEAP[S.gear]) S.gear = null;
      S.arc = o.arc && typeof o.arc === 'object' ? o.arc : {};
      S.arcR = o.arcR && typeof o.arcR === 'object' ? o.arcR : {};
      S.shard = Array.isArray(o.shard) && o.shard.length === 5 ? o.shard : [null, null, null, null, null];
      S.cfg = o.cfg && typeof o.cfg === 'object' ? o.cfg : {};
      S.frameCfg = Array.isArray(o.frameCfg) && o.frameCfg.length === 3 ? o.frameCfg : [null, null, null];
      S.fold = o.fold && typeof o.fold === 'object' ? o.fold : {};
      // 武器存档里若引用了不存在的 mod，清掉；同时把旧形状的 mod 归一
      Object.keys(S.weap).forEach(function (wn) {
        var wst = S.weap[wn];
        if (!wst || !Array.isArray(wst.slots)) { delete S.weap[wn]; return; }
        wst.slots.forEach(function (sl) { if (sl) sl.mod = normSlotMod(sl.mod, true); });
        if (wst.stance) wst.stance.mod = normSlotMod(wst.stance.mod, true);
        if (wst.exu) wst.exu.mod = normSlotMod(wst.exu.mod, true);
        (wst.cfg || []).forEach(function (c) { normCfg(c, true); });
      });
      S.slots.forEach(function (sl) { if (sl) sl.mod = normSlotMod(sl.mod, false); });
      if (S.aura) S.aura.mod = normSlotMod(S.aura.mod, false);
      if (S.aura2) S.aura2.mod = normSlotMod(S.aura2.mod, false);
      if (S.ex) S.ex.mod = normSlotMod(S.ex.mod, false);
      normCfg(S.frameCfg[0], false); normCfg(S.frameCfg[1], false); normCfg(S.frameCfg[2], false);
      // 校验引用的 mod 是否存在
      var bad = false;
      var check = function (slot) { if (slot && slot.mod && !MOD[slot.mod.n]) bad = true; };
      S.slots.forEach(check); check(S.aura); check(S.ex);
      if (bad) return false;
      // Exilus 槽只留数据里标了 utility 的 mod（旧存档可能塞了普通 mod）
      if (S.ex && S.ex.mod && !isExilus(MOD[S.ex.mod.n])) S.ex.mod = null;
      // 同一张 mod 只能出现一次（旧存档可能装重了）
      var seen = {};
      ALL_REFS.forEach(function (ref) {
        var sl = slotOf(ref);
        if (!sl || !sl.mod) return;
        var key = famOf(sl.mod.n);
        if (seen[key]) sl.mod = null; else seen[key] = true;
      });
      if (fromBak) note('主存档损坏，已从最近一次备份恢复');
      S.v = STORE_VER;
      return true;
    } catch (e) { return false; }
  }
  /* ---------- 选择器引用 ---------- */
  function isWeapRef(ref) {
    return typeof ref === 'string' && ref.indexOf('w:') === 0;
  }
  /** 武器槽位引用：w:<武器名>:<序号> 或 w:<武器名>:stance */
  function slotOf(ref) {
    if (isWeapRef(ref)) {
      var parts = ref.split(':');
      var st = weapState(parts[1]);
      if (parts[2] === 'stance') return st.stance;
      if (parts[2] === 'ex') return st.exu || null;
      return st.slots[Number(parts[2])];
    }
    if (ref === 'aura') return S.aura;
    if (ref === 'aura2') return S.aura2;
    if (ref === 'ex') return S.ex;
    return S.slots[ref];
  }
  /** 每把显赫武器各自的配卡（默认极性来自数据） */
  function weapState(name) {
    var w = WMAP[name] || {};
    var pols = w.pol || [];
    var NSLOT = Math.max(8, w.slots || 8);
    if (!S.weap[name]) {
      S.weap[name] = {
        catalyst: true,
        slots: iota(NSLOT).map(function (i) {
          return { polarity: pols[i] || null, mod: null };
        }),
        stance: { polarity: w.stance || null, mod: null }
      };
    }
    // 旧存档 / 手写存档可能缺字段，补齐（否则渲染会抛错）
    var st = S.weap[name];
    if (typeof st.catalyst !== 'boolean') st.catalyst = true;
    if (!Array.isArray(st.slots)) st.slots = [];
    while (st.slots.length < NSLOT) st.slots.push({ polarity: pols[st.slots.length] || null, mod: null });
    if (st.slots.length > NSLOT) st.slots.length = NSLOT;
    iota(NSLOT).forEach(function (i) {
      if (!st.slots[i] || typeof st.slots[i] !== 'object') {
        st.slots[i] = { polarity: pols[i] || null, mod: null };
      } else if (st.slots[i].polarity === undefined) {
        st.slots[i].polarity = pols[i] || null;
      }
    });
    if (!st.stance || typeof st.stance !== 'object') {
      st.stance = { polarity: w.stance || null, mod: null };
    }
    // 功能槽（仅常规武器/同伴武器/曲翼有，显赫武器没有）
    if (w.gear && (!st.exu || typeof st.exu !== 'object')) {
      st.exu = { polarity: (w.pol || [])[NSLOT] || null, mod: null };
    }
    if (!Array.isArray(st.arc)) st.arc = [];
    if (!Array.isArray(st.arcR)) st.arcR = [];
    if (!Array.isArray(st.cfg) || st.cfg.length !== 3) {
      var oc = Array.isArray(st.cfg) ? st.cfg : [];
      st.cfg = [oc[0] || null, oc[1] || null, oc[2] || null];
    }
    return st;
  }
  /** 当前战甲可配卡的显赫武器列表 */
  function exaltNames() {
    return (WD && WD.frames && WD.frames[S.frame]) || [];
  }
  function engineBuild() {
    var pick = function (slot) {
      return slot && slot.mod && MOD[slot.mod.n]
        ? { mod: MOD[slot.mod.n], rank: slot.mod.rank }
        : null;
    };
    return {
      reactor: S.reactor,
      aura: { polarity: S.aura.polarity, mod: pick(S.aura) },
      aura2: S.aura2 ? { polarity: S.aura2.polarity, mod: pick(S.aura2) } : null,
      slots: S.slots.map(function (s) { return { polarity: s.polarity, mod: pick(s) }; }),
      exilus: S.exilus ? { polarity: S.ex.polarity, mod: pick(S.ex) } : null
    };
  }
  function activeMods(build) {
    var list = [];
    build.slots.forEach(function (s) { if (s.mod) list.push(s.mod); });
    if (build.exilus && build.exilus.mod) list.push(build.exilus.mod);
    if (build.aura && build.aura.mod) list.push(build.aura.mod);
    if (build.aura2 && build.aura2.mod) list.push(build.aura2.mod);
    return list;
  }
  /* ---------- 文本 ---------- */
  /* 面板属性键 -> 中文名（用于槽位与选择器里的效果行） */
  var SET_CN = { Umbra: '暗影' };
  var POWERS = window.WF_POWERS || {};
  var WFSETS = window.WF_SETS || {};
  function setCn(name) { return (WFSETS[name] && WFSETS[name].cn) || SET_CN[name] || name; }
  /** 套装在 n 件时的那句描述（数值从 sets.js 的件数表里取） */
  function setDesc(name, n) {
    var info = WFSETS[name];
    if (!info) return '';
    var txt = info.tpl || '';
    if (info.mult && info.mult.length) {
      var mult = 1 + info.mult[Math.min(Math.max(n, 2) - 2, info.mult.length - 1)];
      return txt.replace('{p}', String(Math.round((mult - 1) * 100))).replace('{n}', String(n));
    }
    var vals = (info.vals && info.vals[n - 1]) || [];
    return txt.replace(/\{v(\d*)\}/g, function (m, idx) {
      var v = vals[idx ? parseInt(idx, 10) - 1 : 0];
      return v === undefined ? '' : v;
    });
  }
  /** 已生效的套装列表 [{title, desc}] */
  function setNotes(counts) {
    var out = [];
    Object.keys(counts || {}).forEach(function (k) {
      var n = counts[k];
      var info = WFSETS[k];
      var max = info ? info.n : null;
      var title = setCn(k) + ' 套装 ' + n + (max ? '/' + max : '') + ' 件';
      var desc = setDesc(k, n);
      if (!desc) return;
      if (info && info.mult) {
        if (n < 2) {
          title = setCn(k) + ' 套装 1 件';
          desc = '集齐 2 件才生效。';
        } else {
          var mult = 1 + info.mult[Math.min(n - 2, info.mult.length - 1)];
          title += ' · ×' + (Math.round(mult * 100) / 100);
        }
      }
      out.push({ title: title, desc: desc, set: k });
    });
    return out;
  }
  var EXTRA_CN = { 'Tau Resistance': 'Tau 抗性' };
  var LABEL_CN = {
    hp: '生命上限', shield: '护盾容量', armor: '护甲', energy: '能量上限',
    str: '技能强度', dur: '技能持续', rng: '技能范围', eff: '技能效率',
    sprint: '冲刺速度', cast: '施法速度'
  };
  /** 把官方整句里的满级数值换成当前等级（并乘套装倍率） */
  function swapValue(line, st, rank, mult) {
    var vals = st[3] || [];
    if (!vals.length || !line) return line;
    var max = vals[vals.length - 1];
    var cur = Math.round(E.statValue(st, rank) * (mult || 1) * 100) / 100;
    var maxStr = String(Math.round(max * 100) / 100);
    if (cur === max) return line;
    var idx = line.indexOf(maxStr);
    if (idx < 0) return line;
    return line.slice(0, idx) + cur + line.slice(idx + maxStr.length);
  }
  /** 把一行文本里的数字乘以倍率（套装加成用），保留原来的小数位风格 */
  function scaleNums(text, mult) {
    if (!mult || mult === 1) return text;
    return String(text).replace(/-?\d+(?:\.\d+)?/g, function (num) {
      var v = parseFloat(num) * mult;
      var dec = (num.split('.')[1] || '').length;
      return String(Math.round(v * Math.pow(10, dec)) / Math.pow(10, dec));
    });
  }
  function describe(mod, rank, mult) {
    if (!mod) return [];
    var m = mult || 1;
    var out = [];
    // 1) 官方简中卡面：levelStats[rank] 就是该等级的中文数值行
    var card = zhCard(mod);
    if (card && card.s && card.s.length) {
      var idx = Math.min(Math.max(rank | 0, 0), card.s.length - 1);
      var lines = card.s[idx] || [];
      lines.forEach(function (line) { out.push(scaleNums(line, m)); });
      if (out.length) return out;
    }
    (mod.s || []).forEach(function (st, i) {
      if (st[0]) {
        var v = Math.round(E.statValue(st, rank) * m * 100) / 100;
        var sign = v > 0 ? '+' : '';
        out.push(sign + v + (st[2] || '') + ' ' + (LABEL_CN[st[0]] || st[1]));
      } else if (st[3] && st[3].length) {
        var lbl = (st[1] || '').trim();
        if (lbl.replace(/[^A-Za-z]/g, '').length < 4) {
          // 描述被数据源切成了碎片（如「+300%.」），改用官方整句并把数值换成当前等级
          out.push(swapValue((mod.t && mod.t[i]) || (mod.t && mod.t[0]) || lbl, st, rank, m));
        } else {
          // 有数值但不在面板统计里的效果（如 Tau 抗性）：同样吃套装倍率
          var raw = Math.round(E.statValue(st, rank) * m * 10) / 10;
          out.push((raw > 0 ? '+' : '') + raw + (st[2] || '') + ' ' +
            (LABEL_CN[st[0]] || EXTRA_CN[st[1]] || lbl));
        }
      } else if (mod.t && mod.t[i]) {
        out.push(mod.t[i]);
      }
    });
    if (!out.length && card && card.d) return String(card.d).split(/\n+/);
    if (!out.length && mod.t) out = mod.t.slice();
    return out;
  }
  /* 技能数值后面的英文括注（wiki 原文）→ 简中。词表按「长的先换」，
     换完还剩英文字母就整段丢掉，只留数值，完整原文仍在 tooltip 里 */
  var HINT_WORDS = [
    ['initial target range', '初始索敌范围'], ['chain range', '连锁范围'],
    ['initial dash velocity', '初始冲刺速度'], ['non-locked on dash time', '未锁定冲刺时间'],
    ['locked on dash speed', '锁定冲刺速度'], ['cast range', '施法范围'],
    ['explosion radius', '爆炸半径'], ['explosion range', '爆炸范围'],
    ['impact radius', '冲击半径'], ['blind radius', '致盲半径'],
    ['blind duration', '致盲时间'], ['stun duration', '眩晕时间'],
    ['freeze duration', '冰冻时间'], ['buff duration', '增益时间'],
    ['invulnerability duration', '无敌时间'], ['damage reduction cap', '伤害减免上限'],
    ['damage reduction', '伤害减免'], ['damage multiplier', '伤害倍率'],
    ['damage vulnerability', '易伤'], ['movement speed buff', '移动速度加成'],
    ['armor reduction', '护甲削减'], ['armor multiplier', '护甲倍率'],
    ['status chance', '异常状态几率'], ['number of charges', '充能层数'],
    ['combo window', '连击窗口'], ['targeting range', '索敌范围'],
    ['wave speed', '波速'], ['impact damage', '冲击伤害'], ['blast damage', '爆炸伤害'],
    ['slash damage', '切割伤害'], ['puncture damage', '穿刺伤害'], ['heat damage', '火焰伤害'],
    ['cold damage', '冰冻伤害'], ['toxin damage', '毒素伤害'], ['electricity damage', '电击伤害'],
    ['damage', '伤害'], ['duration', '持续时间'], ['radius', '半径'], ['range', '范围'],
    ['strength', '强度'], ['efficiency', '效率'], ['chance', '几率'], ['health', '生命'],
    ['shield', '护盾'], ['armor', '护甲'], ['energy', '能量'], ['speed', '速度'],
    ['slow', '减速'], ['buff', '增益'], ['boost', '加成'], ['ally', '队友'], ['allies', '队友'],
    ['enemy', '敌人'], ['enemies', '敌人'], ['initial', '初始'], ['max', '最大'],
    ['per second', '每秒'], ['per hit', '每次命中'], ['per enemy', '每个敌人'],
    ['on hit', '命中时'], ['of total', '总值的'], ['total', '总'], ['base', '基础'],
    ['per combo level', '每级连击'], ['per level', '每级'], ['increase', '提升'],
    ['decrease', '降低'], ['reduction', '减免'], ['multiplier', '倍率'], ['debuff', '减益']
  ];
  function cnHint(hint) {
    var raw = String(hint == null ? '' : hint).trim();
    if (!raw) return '';
    if (window.WFCN) {
      var hit = WFCN.label(raw);
      if (hit) return hit;
    }
    var t = ' ' + raw.toLowerCase() + ' ';
    HINT_WORDS.forEach(function (pair) {
      t = t.split(' ' + pair[0] + ' ').join(' ' + pair[1] + ' ');
      t = t.replace(new RegExp('(^|[^a-z])' + pair[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[^a-z]|$)', 'g'),
        function (all, pre) { return pre + pair[1]; });
    });
    t = t.replace(/\s+/g, ' ').trim();
    return /[A-Za-z]{2,}/.test(t) ? '' : t;
  }
  // 数值行里出现的英文伤害/属性词 → 中文（这些词只存在于 wiki 模板，官方简中没有）
  var VAL_WORDS = [
    [/Puncture/gi, '穿刺'], [/Slash/gi, '切割'], [/Impact/gi, '冲击'], [/Heat/gi, '火焰'],
    [/Cold/gi, '冰冻'], [/Electricity/gi, '电击'], [/Toxin/gi, '毒素'], [/Blast/gi, '爆炸'],
    [/Radiation/gi, '辐射'], [/Magnetic/gi, '磁力'], [/Viral/gi, '病毒'], [/Corrosive/gi, '腐蚀'],
    [/Gas/gi, '毒气'], [/Status/gi, '异常状态'], [/Damage/gi, '伤害'], [/Health/gi, '生命'],
    [/Shields/gi, '护盾'], [/Shield/gi, '护盾'], [/Armor/gi, '护甲'], [/Energy/gi, '能量'],
    [/Chance/gi, '几率'], [/Speed/gi, '速度'], [/Duration/gi, '持续时间'], [/Radius/gi, '范围'],
    [/Range/gi, '范围'], [/Enemies/gi, '敌人'], [/Enemy/gi, '敌人']
  ];
  /** 数值文本：&infin; → ∞，英文伤害/属性词换中文，剩下的零散英文（专有名词）去掉 */
  function cnValue(text) {
    var s = String(text == null ? '' : text).replace(/&infin;/g, '∞');
    VAL_WORDS.forEach(function (p) { s = s.replace(p[0], p[1]); });
    s = s.replace(/([A-Za-z][A-Za-z'\-]*)/g, function (w) {
      return /^(m|s|ms|kg|hp)$/i.test(w) ? w : '';
    });
    return s.replace(/\s{2,}/g, ' ').replace(/\s+([,;%])/g, '$1').trim();
  }
  /** 「20 m (initial target range)」→「20 m 初始索敌范围」；翻不出来就只留数值 */
  function noHint(text) {
    var raw = cnValue(text);
    return raw.replace(/([^()]*?)\s*\(([^()]*)\)/g, function (all, head, hint) {
      var cn = cnHint(hint);
      return (cnValue(head) + (cn ? ' ' + cn : '')).trim();
    }).trim();
  }
  /* ---------- 数值对比：高于原值=绿(up)，低于原值=红(down) ---------- */
  /** 取文本里第一个数值，用来算「和原属性」的差值 */
  function numOf(text) {
    var m = /-?\d+(?:\.\d+)?/.exec(String(text == null ? '' : text));
    return m ? parseFloat(m[0]) : null;
  }
  /** 百分比差值：+30% / -20%；没有可比数值时返回空串 */
  function pctDelta(baseText, nowText) {
    var b = numOf(baseText), n = numOf(nowText);
    if (b == null || n == null || !b) return '';
    var p = Math.round((n - b) / Math.abs(b) * 1000) / 10;
    return p ? (p > 0 ? '+' : '') + p + '%' : '';
  }
  function roundD(v) { return Math.round(v * 100) / 100; }
  /** 四舍五入噪声：变化小于原值的 0.2% 视为「没变」（避免 45.50 → 45.51 这种假差值） */
  function nearEq(now, base) {
    var d = Math.abs((Number(now) || 0) - (Number(base) || 0));
    return d <= Math.max(1e-6, Math.abs(Number(base) || 0) * 0.002);
  }
  /** 给数值节点加 up/down；返回差值（0 = 未变化） */
  function markUpDown(node, now, base) {
    if (nearEq(now, base)) return 0;
    var d = (Number(now) || 0) - (Number(base) || 0);
    node.classList.add(d > 0 ? 'up' : 'down');
    return d;
  }
  /** 「数值 + 绝对差值」节点；lowerIsBetter 用于装填速度这类越低越好的词条 */
  function numNode(cls, text, now, base, unit, lowerIsBetter) {
    var box = el('span', cls, String(text));
    if (base == null || now == null || !isFinite(now) || !isFinite(base)) return box;
    var d = roundD(now - base);
    if (!d || nearEq(now, base)) return box;
    var better = lowerIsBetter ? d < 0 : d > 0;
    box.classList.add(better ? 'up' : 'down');
    box.appendChild(el('i', 'num-d ' + (better ? 'up' : 'down'), (d > 0 ? '+' : '') + d + (unit || '')));
    return box;
  }
  function polGlyph(p) { return p ? E.POLARITY[p].glyph : '·'; }
  // 极性不再用颜色区分（用户要求），统一中性灰；未极化更暗一档
  var POL_NEUTRAL = '#8f9ba8';
  var POL_NONE = '#3a424b';
  function polColor(p) { return p ? POL_NEUTRAL : POL_NONE; }
  // 极性图标：用 pol.css 里的官方图标（CSS mask，颜色跟着 currentColor）
  function polIco(p, cls) {
    if (!p) return el('span', 'pico-txt' + (cls ? ' ' + cls : ''), '·');
    if (p === 'omni') {   // 万能极性按你的要求用「（）」表示
      var par = el('span', 'pico-omni' + (cls ? ' ' + cls : ''), '（）');
      par.style.color = polColor(p);
      return par;
    }
    var node = el('i', 'pico p-' + p + (cls ? ' ' + cls : ''));
    node.style.color = polColor(p);
    return node;
  }
  function polIcoRow(list) {
    var wrap = el('span', 'polrow');
    list.forEach(function (p) { wrap.appendChild(polIco(p)); });
    return wrap;
  }
  var LEGEND = [
    ['madurai', '攻击', '马杜莱 · 攻击倾向'],
    ['vazarin', '防御', '瓦兹林 · 防御倾向'],
    ['naramon', '战术', '纳拉蒙 · 战术倾向'],
    ['zenurik', '功能', '泽努里克 · 能量与功能'],
    ['unairu', '抗性', '乌奈鲁 · 抗性与减伤'],
    ['umbra', '暗影', '暗影极性 · 只装 Umbral 系列'],
    ['omni', '万能', '万能极性 · 任何 MOD 都算匹配，消耗一律减半'],
    [null, '未极化', '未极化槽位']
  ];
  function renderLegend() {
    var box = $('#legend');
    if (!box) return;
    box.innerHTML = '';
    LEGEND.forEach(function (it) {
      var sp = el('span');
      sp.title = it[2];
      sp.appendChild(polIco(it[0]));
      sp.appendChild(el('span', null, it[1]));
      box.appendChild(sp);
    });
  }
  /* ---------- 渲染：战甲 ---------- */
  function renderFrameCard() {
    var f = FRAMES[S.frame];
    var box = $('#frameCard');
    box.innerHTML = '';
    box.style.setProperty('--accent', f.prime ? '#d8b45a' : '#8fa7bd');
    var head = el('div', 'fc-head');
    var nameWrap = el('div');
    nameWrap.appendChild(el('div', 'fc-name', label(f.n)));
    nameWrap.appendChild(el('div', 'fc-sub',
      (ZH[f.n] ? f.n + ' · ' : '') +
      (f.prime ? 'Prime · ' : '') + (f.mr ? 'MR ' + f.mr + ' · ' : '') + '极性 ' +
      ''));
    nameWrap.lastChild.appendChild(f.pol.length ? polIcoRow(f.pol) : el('span', null, '无'));
    head.appendChild(nameWrap);
    box.appendChild(head);
    var stats = el('div', 'fc-stats');
    var base = [
      ['生命', f.h], ['护盾', f.s], ['护甲', f.a], ['能量', f.e], ['冲刺', f.sp]
    ];
    base.forEach(function (row) {
      var c = el('div', 'fc-stat');
      c.appendChild(el('span', 'k', row[0]));
      c.appendChild(el('span', 'v', row[1]));
      stats.appendChild(c);
    });
    box.appendChild(stats);
  }
  /* ---------- 渲染：mod 槽 ---------- */
  function makeSlot(ref, slot, kindLabel) {
    var node = el('div', 'slot' + (slot.mod ? ' filled' : ' empty'));
    node.dataset.ref = ref;
    node.tabIndex = 0;                     // 键盘可聚焦：Enter / Space 打开选择器或移除
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', kindLabel +
      (slot.mod ? '：' + label(slot.mod.n) + '，按 Enter 移除' : '，按 Enter 选择 MOD'));
    if (slot.mod) node.draggable = true;   // 已装的槽可以拖到别的槽（目标有 mod 则交换）
    var pol = slot.polarity;
    node.style.setProperty('--pol', polColor(pol));
    node.style.setProperty('--pol-soft', pol ? polColor(pol) : '#3a424b');
    var badge = el('button', 'slot-pol' + (pol ? '' : ' none'));
    badge.appendChild(polIco(pol));
    badge.title = (pol
      ? E.POLARITY[pol].name + '（' + E.POLARITY[pol].cn + '）' +
        (pol === 'omni' ? ' · 任何 MOD 都算匹配' : '')
      : '未极化') + ' · 点击切换极性（消耗 1 个 Forma）';
    badge.dataset.role = 'pol';
    node.appendChild(badge);
    if (slot.mod && MOD[slot.mod.n]) {
      var mod = MOD[slot.mod.n];
      var rank = Math.min(slot.mod.rank, mod.r);
      var rel = E.polRelation(mod, pol);
      if (rel === 'match') node.classList.add('match');
      if (rel === 'penalty') node.classList.add('penalty');
      applyTier(node, mod);
      var body = el('div', 'slot-body');
      body.appendChild(el('div', 'slot-name', label(mod.n)));
      // 中文名已在上面，英文原名不再重复显示
      var mult = E.setMult(mod, SET_COUNTS);
      var eff = el('div', 'slot-eff');
      describe(mod, rank, mult).slice(0, 3).forEach(function (line) {
        eff.appendChild(el('div', null, line));
      });
      body.appendChild(eff);
      if (mult > 1) {
        body.appendChild(el('div', 'set-badge',
          setCn(mod.set) + ' 套装 ×' + (Math.round(mult * 100) / 100) +
          '（' + (SET_COUNTS[mod.set] || 0) + ' 件）'));
      }
      node.appendChild(body);
      var foot = el('div', 'slot-foot');
      var drain = E.modDrain(mod, rank);
      if (ref === 'aura' || ref === 'aura2') {
        // 光环槽给出的是容量，不是消耗
        var gain = E.auraGain(mod, rank, pol);
        var g = el('span', 'cost gain', '+' + gain);
        if (gain > drain) g.classList.add('doubled');
        else if (gain < drain) g.classList.add('reduced');
        foot.appendChild(g);
      } else {
        var cost = E.slotCost(mod, rank, pol);
        var d = el('span', 'cost', String(cost));
        if (rel === 'match') d.classList.add('halved');
        if (rel === 'penalty') d.classList.add('penalized');
        if (rel === 'penalty') d.title = '极性不匹配：消耗 +25%（' + drain + ' → ' + cost + '）';
        if (rel === 'match') d.title = '极性匹配：消耗减半（' + drain + ' → ' + cost + '）';
        foot.appendChild(d);
      }
      var rankBox = el('span', 'rank');
      var minus = el('button', 'rk', '−'); minus.dataset.role = 'rank-';
      var rv = el('span', 'rv', 'r' + rank);
      var plus = el('button', 'rk', '+'); plus.dataset.role = 'rank+';
      if (rank <= 0) minus.disabled = true;
      if (rank >= mod.r) plus.disabled = true;
      rankBox.appendChild(minus); rankBox.appendChild(rv); rankBox.appendChild(plus);
      foot.appendChild(rankBox);
      node.appendChild(foot);
      if (mod.p === 'umbra' && pol !== 'umbra' && pol !== 'omni') {
        node.classList.add('bad-polarity');
        node.title = '暗影极性 MOD 只能装入 暗影极性槽（先用 Forma 把该槽改成 ✧）';
      } else {
        node.title = '点击移除 · 右上角图标切换极性 · 底部 +/− 调等级';
      }
    } else {
      var empty = el('div', 'slot-empty');
      empty.appendChild(el('div', 'plus', '+'));
      empty.appendChild(el('div', null, kindLabel));
      node.appendChild(empty);
    }
    return node;
  }
  function renderSlots() {
    var grid = $('#slotsGrid');
    if (!grid) return;
    grid.innerHTML = '';
    S.slots.forEach(function (slot, i) { grid.appendChild(makeSlot(i, slot, '配卡槽 ' + (i + 1))); });
    var auraRow = $('#auraRow');
    auraRow.innerHTML = '';
    auraRow.appendChild(makeSlot('aura', S.aura, '光环 MOD'));
    if (S.frame === 'Jade') auraRow.appendChild(makeSlot('aura2', S.aura2 || { polarity: null, mod: null }, '光环 MOD 2'));
    var exRow = $('#exilusRow');
    exRow.innerHTML = '';
    exRow.hidden = !S.exilus;
    if (S.exilus) exRow.appendChild(makeSlot('ex', S.ex, 'Exilus 槽'));
    // 首行只放光环 / Exilus：左侧留空一格，右侧留空一格（Jade 有两个光环槽，占满首行）
    var spacer = $('#mgSpacerL');
    if (spacer) spacer.hidden = S.frame === 'Jade';
    var top = $('#topRow');
    if (top) top.classList.toggle('solo', !S.exilus);
  }

  /* ---------- 渲染：面板 ---------- */
  function renderPanel() {
    var build = engineBuild();
    var f = FRAMES[S.frame];
    var panel = E.computePanel(f, activeMods(build));
    panel = applyArcane(panel, arcEntries('frame'), 'frame');
    panel = applyShardsFrame(panel);
    var box = $('#panelBox');
    box.innerHTML = '';
    var rows = [
      ['生命', panel.hp, f.h],
      ['护盾', panel.shield, f.s],
      ['护甲', panel.armor, f.a],
      ['能量', panel.energy, f.e]
    ];
    rows.forEach(function (r) {
      var row = el('div', 'prow');
      row.appendChild(el('span', 'pk', r[0]));
      var val = el('span', 'pv', String(r[1]));
      markUpDown(val, r[1], r[2]);
      row.title = r[0] + ' · 原值 ' + r[2] + '（30 级 + 满级 MOD）';
      row.appendChild(val);
      var diff = nearEq(r[1], r[2]) ? 0 : roundD(r[1] - r[2]);
      if (diff !== 0) {
        var d = el('span', 'pd' + (diff > 0 ? ' up' : ' down'), (diff > 0 ? '+' : '') + diff);
        row.appendChild(d);
      }
      box.appendChild(row);
    });
    var drRow = el('div', 'prow');
    drRow.appendChild(el('span', 'pk', '护甲减伤'));
    var drBase = Math.round((f.a / (f.a + 300)) * 1000) / 10;
    var drVal = el('span', 'pv', panel.dr + '%');
    var drDiff = markUpDown(drVal, panel.dr, drBase);
    drRow.appendChild(drVal);
    if (Math.abs(drDiff) >= 0.05) {
      drRow.appendChild(el('span', 'pd' + (drDiff > 0 ? ' up' : ' down'),
        (drDiff > 0 ? '+' : '') + (Math.round(drDiff * 10) / 10) + '%'));
    }
    box.appendChild(drRow);
    box.appendChild(el('div', 'psep'));
    var abil = [
      ['技能强度', panel.str, 100],
      ['技能持续', panel.dur, 100],
      ['技能范围', panel.rng, 100],
      ['技能效率', panel.eff, 100]
    ];
    abil.forEach(function (r) {
      var row = el('div', 'prow');
      row.appendChild(el('span', 'pk', r[0]));
      var v = el('span', 'pv', r[1] + '%');
      if (r[0] === '技能效率' && r[1] >= E.EFF_CAP) v.classList.add('capped');
      else markUpDown(v, r[1], r[2]);
      row.appendChild(v);
      var diff = nearEq(r[1], r[2]) ? 0 : Math.round((r[1] - r[2]) * 10) / 10;
      if (diff !== 0) {
        row.appendChild(el('span', 'pd' + (diff > 0 ? ' up' : ' down'), (diff > 0 ? '+' : '') + diff + '%'));
      }
      box.appendChild(row);
    });
    var costRow = el('div', 'prow');
    costRow.appendChild(el('span', 'pk', '技能耗能'));
    var costVal = el('span', 'pv', '×' + panel.costFactor);
    costRow.appendChild(costVal);
    if (panel.costFactor <= 0.25) costVal.classList.add('capped');
    else markUpDown(costVal, 1, panel.costFactor);   // 耗能倍率越低越好
    box.appendChild(costRow);
    var sprintRow = el('div', 'prow');
    sprintRow.appendChild(el('span', 'pk', '冲刺速度'));
    sprintRow.appendChild(el('span', 'pv', panel.sprint));
    box.appendChild(sprintRow);
    // 套装 / 联动提示
    var syn = setNotes(panel.setCounts || {});
    if (syn.length) {
      var sw = el('div', 'synergy');
      sw.appendChild(el('div', 'syn-h', '联动 · 套装'));
      syn.forEach(function (line) {
        var row = el('div', 'syn-row');
        row.appendChild(el('b', null, line.title));
        row.appendChild(el('span', null, line.desc));
        sw.appendChild(row);
      });
      box.appendChild(sw);
    }

    var an = arcaneNotes(panel);
    if (an.length) {
      var aw = el('div', 'synergy');
      aw.appendChild(el('div', 'syn-h', '联动 · 赋能'));
      an.forEach(function (line) {
        var row = el('div', 'syn-row');
        row.appendChild(el('b', null, line.name + (line.trig ? ' · ' + line.trig : '')));
        row.appendChild(el('span', 'syn-desc', line.text));
        if (line.to != null && line.from !== line.to) {
          row.appendChild(el('i', 'syn-pv', line.cn + ' ' + line.from + ' → ' + line.to));
        }
        aw.appendChild(row);
      });
      box.appendChild(aw);
    }

    return { build: build, panel: panel };
  }
  /* ---------- 渲染：容量与极化 ---------- */
  /* ---------- 三套联合极化的展示 ---------- */
  function formaNeedJoint(j) {
    var c = j.formaCounts || {}, out = [];
    if (c.normal) out.push(c.normal + ' 个 Forma');
    if (c.umbra) out.push(c.umbra + ' 个暗影 Forma');
    if (c.omni) out.push(c.omni + ' 个万能 Forma');
    return out.join(' + ') || '0 个 Forma';
  }
  function renderJoint(host, j) {
    if (!host) return;
    host.innerHTML = '';
    if (!j) { host.appendChild(el('div', 'hint', '未装备')); return; }
    var over = j.configs.filter(function (c) { return c.over > 0; });
    var allEmpty = j.configs.every(function (c) { return c.used === 0; });
    if (allEmpty) { host.appendChild(el('div', 'hint ok', '三套配置都还空着。')); return; }
    if (!j.plan.length && !over.length) {
      host.appendChild(el('div', 'hint ok',
        '三套配置都装得下 → 不需要极化（容量没超就允许极性不匹配）。'));
    } else if (j.fits) {
      host.appendChild(el('div', 'hint ok',
        '按下面改极性后三套都装得下：需要 ' + formaNeedJoint(j) + '。'));
    } else {
      var rest = over.reduce(function (a, c) { return a + c.over; }, 0);
      host.appendChild(el('div', 'hint bad',
        (j.plan.length ? '改完这 ' + j.plan.length + ' 个槽仍差 ' + rest + ' 容量' : '三套合计还差 ' + rest + ' 容量') +
        '，需要降低 MOD 等级或减少 MOD。'));
    }
    var ul = el('ul', 'plan-cfg');
    j.configs.forEach(function (c) {
      var li = el('li');
      li.appendChild(el('span', 'pl-slot', c.label));
      li.appendChild(el('span', 'pl-name', c.used + ' / ' + c.cap));
      if (c.over) li.appendChild(el('span', 'pl-save bad', '超 ' + c.over));
      ul.appendChild(li);
    });
    host.appendChild(ul);
    if (j.plan.length) {
      var ol = el('ol', 'plan-list');
      j.plan.forEach(function (p) {
        var li = el('li');
        li.appendChild(el('span', 'pl-slot', '槽 ' + (p.slot + 1)));
        var g = el('span', 'pl-pol');
        g.appendChild(polIco(p.to));
        li.appendChild(g);
        if (p.kind !== 'normal') {
          li.appendChild(el('span', 'pl-forma ' + p.kind, p.kind === 'umbra' ? '暗影 Forma' : '万能 Forma'));
        }
        li.appendChild(el('span', 'pl-save', '三套共用'));
        ol.appendChild(li);
      });
      host.appendChild(ol);
    }
  }

  /** 「最少再上 N 个 Forma」——Umbra / Omni Forma 是不同道具，单独计数 */
  function formaNeed(plan) {
    var c = plan.formaCounts || { normal: plan.plan.length, umbra: 0, omni: 0 };
    var out = [];
    if (c.normal) out.push(c.normal + ' 个 Forma');
    if (c.umbra) out.push(c.umbra + ' 个暗影 Forma');
    if (c.omni) out.push(c.omni + ' 个万能 Forma');
    return out.length ? out.join(' + ') : '0 个 Forma';
  }
  /** 单项的 Forma 标签（普通 Forma 不显示） */
  function formaTag(p) {
    if (p.forma === 'umbra') return { cls: 'umbra', text: '暗影 Forma' };
    if (p.forma === 'omni') return { cls: 'omni', text: '万能 Forma' };
    return null;
  }
  function renderCapacity(info) {
    var plan = E.formaPlan(info.build);
    var box = $('#capacityBox');
    box.innerHTML = '';
    var head = el('div', 'cap-head');
    var num = el('span', 'cap-num', plan.used + ' / ' + plan.capacity.total);
    if (!plan.fits) num.classList.add('over');
    head.appendChild(num);
    var state = el('span', 'cap-state ' + (plan.fits ? 'ok' : 'bad'),
      plan.fits ? '容量充足' : '超出 ' + plan.deficit);
    head.appendChild(state);
    box.appendChild(head);
    var bar = el('div', 'cap-bar');
    var fill = el('div', 'cap-fill');
    var pct = Math.min(100, plan.capacity.total ? (plan.used / plan.capacity.total) * 100 : 0);
    fill.style.width = pct + '%';
    fill.classList.add(plan.fits ? 'ok' : 'bad');
    bar.appendChild(fill);
    box.appendChild(bar);
    var meta = el('div', 'cap-meta');
    meta.textContent = '基础 ' + plan.capacity.base +
      (plan.capacity.auraGain ? ' + 光环 ' + plan.capacity.auraGain : '') +
      (S.reactor ? '（反应堆 ×2）' : '（无反应堆）');
    box.appendChild(meta);
    // 极性不匹配带来的额外消耗
    var rows = E.usedCapacity(info.build).rows;
    var bad = rows.filter(function (r) { return r.relation === 'penalty'; });
    if (bad.length) {
      var extra = bad.reduce(function (sum, r) { return sum + (r.cost - r.drain); }, 0);
      box.appendChild(el('div', 'cap-meta warn',
        bad.length + ' 个槽极性不匹配，多耗 ' + extra + ' 容量'));
    }
    var fbox = $('#formaBox');
    if (!fbox) return plan;
    fbox.innerHTML = '';
    var spent = formaSpent();
    var fh = el('div', 'fh');
    fh.appendChild(el('span', null, 'Forma 已用'));
    var fs = el('span', 'forma-count', String(spent.total));
    var detail = [];
    if (spent.normal) detail.push('普通 ' + spent.normal);
    if (spent.umbra) detail.push('暗影 ' + spent.umbra);
    if (spent.omni) detail.push('万能 ' + spent.omni);
    if (detail.length) fs.title = detail.join(' · ');
    fh.appendChild(fs);
    fbox.appendChild(fh);
    var jbox = el('div', 'joint-box');
    fbox.appendChild(jbox);
    renderJoint(jbox, jointFrame(plan));
    if (!plan.fits) {
      fbox.appendChild(el('div', 'hint bad',
        '还差 ' + plan.deficit + ' 容量，最少再上 ' + formaNeed(plan) + '：'));
      var list = el('ol', 'plan-list');
      plan.plan.forEach(function (p) {
        var li = el('li');
        li.appendChild(el('span', 'pl-slot', (p.kind === 'exilus' ? 'Exilus' : '槽 ' + (p.slot + 1))));
        li.appendChild(el('span', 'pl-name', label(p.name)));
        var g = el('span', 'pl-pol');
        g.appendChild(polIco(p.polarity));
        li.appendChild(g);
        var tg = formaTag(p);
        if (tg) li.appendChild(el('span', 'pl-forma ' + tg.cls, tg.text));
        li.appendChild(el('span', 'pl-save', '省 ' + p.saving));
        list.appendChild(li);
      });
      fbox.appendChild(list);
      fbox.appendChild(el('div', 'hint', '极化后剩余容量：' + plan.afterPlan + ' / ' + plan.capacity.total));
    }
    if (false && plan.wasted.length) {
      fbox.appendChild(el('div', 'hint warn',
        '有 ' + plan.wasted.length + ' 个空槽仍带极性（浪费 Forma），可点极性图标改回未极化。'));
    }
    return plan;
  }
  function formaSpent() {
    var base = defaultPolarities(S.frame), out = { normal: 0, umbra: 0, omni: 0, total: 0 };
    function add(p) {
      if (p === 'umbra') out.umbra += 1;
      else if (p === 'omni') out.omni += 1;
      else out.normal += 1;
      out.total += 1;
    }
    S.slots.forEach(function (s, i) { if (s.polarity !== base[i]) add(s.polarity); });
    if (S.ex && S.ex.polarity) add(S.ex.polarity);
    return out;
  }
  function formaCount() { return formaSpent().total; }
  /* ---------- 总渲染 ---------- */
  var lastInfo = null;
  function guard(name, fn) {
    try { fn(); } catch (e) {
      window.__errs = window.__errs || {};
      window.__errs[name] = e && (e.stack || e.message);
      if (note) note('模块 ' + name + ' 渲染失败：' + (e && (e.message || e)));
    }
  }

  /* ---------- 板块展开 / 收缩 ---------- */
  function foldKeyOf(card) {
    if (card.id) return '#' + card.id;
    var head = card.querySelector(':scope > .card-h');
    var first = head && head.firstElementChild;
    var name = first && first.tagName === 'SPAN' ? first.textContent.trim() : '';
    var host = card.closest('section[id]');
    return (host ? host.id : 'page') + '/' + (name || 'card');
  }
  /** 每个 .card 的标题栏右上角补一个箭头；按 S.fold 恢复收起状态（每次渲染后调用） */
  function applyFolds() {
    var seen = {}, cards = document.querySelectorAll('.card, .board-inner');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var head = card.querySelector(':scope > .card-h');
      if (!head) continue;
      card.classList.add('foldable');
      var key = foldKeyOf(card);
      if (seen[key]) { seen[key] += 1; key += '#' + seen[key]; } else { seen[key] = 1; }
      var btn = head.querySelector(':scope > .card-fold');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'card-fold';
        btn.appendChild(document.createElement('i'));
        head.appendChild(btn);
      }
      btn.dataset.foldKey = key;
      var closed = !!(S.fold && S.fold[key]);
      card.classList.toggle('collapsed', closed);
      btn.title = closed ? '展开' : '收起';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-expanded', closed ? 'false' : 'true');
    }
  }
  function foldHostOf(btn) { return btn.closest ? btn.closest('.foldable') : null; }
  function setFold(btn, closed) {
    var card = foldHostOf(btn);
    if (!card) return;
    var key = btn.dataset.foldKey || foldKeyOf(card);
    S.fold = S.fold || {};
    if (closed) S.fold[key] = 1; else delete S.fold[key];
    card.classList.toggle('collapsed', closed);
    btn.title = closed ? '展开' : '收起';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', closed ? 'false' : 'true');
  }
  function toggleFold(btn) {
    var card = foldHostOf(btn);
    if (!card) return;
    setFold(btn, !card.classList.contains('collapsed'));
    save();
  }
  /** 顶部导航跳转前先把目标板块展开，否则会滚到一个只剩标题的条上 */
  function expandBoard(id) {
    var b = document.getElementById(id);
    if (!b || !b.classList.contains('collapsed')) return;
    var btn = b.querySelector(':scope > .card-h > .card-fold');
    if (btn) { setFold(btn, false); save(); }
    else { b.classList.remove('collapsed'); }
  }

  function render() {
    renderFrameCard();
    SET_COUNTS = E.setCounts(activeMods(engineBuild()));
    renderFrameCfg();
    renderSlots();
    var info = renderPanel();
    lastInfo = info;
    renderCapacity(info);
    guard('formaFrame', function () { renderJoint($('#formaFrame'), jointFrame(E.formaPlan(engineBuild()))); });
    $('#frameName').textContent = label(S.frame);
    if (ZH[S.frame]) $('#frameName').title = S.frame;
    $('#reactorToggle').checked = S.reactor;
    $('#exilusToggle').checked = S.exilus;
    guard('arc', function () { renderArcRow($('#arcRowFrame'), 'frame', 'frame'); });
    guard('shard', function () { renderShard(info.panel); });
    guard('abilities', function () { renderAbilities(info.panel); });
    guard('exalted', function () { renderExalted(info.panel); });
    guard('gear', function () { renderGearBoards(); });
    guard('units', function () { renderUnitBoards(); });
    guard('formaTop', function () { renderFormaTop(); });
    guard('folds', applyFolds);
    document.body.classList.toggle('over-cap', !E.formaPlan(info.build).fits);
    scheduleSave();
  }
  /* 渲染只标记脏，写出延后到 250ms 合并，避免每次全量重绘都落盘 */
  var SAVE_T = null;
  function scheduleSave() {
    if (SAVE_T) return;
    SAVE_T = setTimeout(function () { SAVE_T = null; try { save(); } catch (e) { note('存档写入失败：' + (e && (e.message || e))); } }, 250);
  }
  function flushSave() {
    if (SAVE_T) { clearTimeout(SAVE_T); SAVE_T = null; }
    try { save(); } catch (e) {}
  }
  window.addEventListener('beforeunload', flushSave);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushSave(); });

/* ================= 现代子系统（2026-11-28 重建层） ================= */
  var GD = window.WF_GDATA || null;
  var CD = window.WF_CDATA || null;
  var GWEAP = {};
  var PASV = window.WF_PASSIVE_ZH || {};
  /* 把常规武器 / 同伴 / 空战的数据合进 WMAP / WMOD（显赫武器在上面已经合过） */
  (function mergeGear() {
    if (GD) {
      (GD.weapons || []).forEach(function (w) {
        var e = Object.assign({}, w);
        e.gear = true;
        if (e.stance == null && e.sp) e.stance = e.sp;
        if (e.slots == null) e.slots = 8;
        WMAP[e.n] = e; GWEAP[e.n] = e; if (w.en) WMAP[w.en] = e;
      });
      (GD.mods || []).forEach(function (m) { WMOD[m.n] = m; if (m.en) WMOD[m.en] = m; });
    }
    if (CD) {
      (CD.units || []).forEach(function (u) {
        var e = Object.assign({}, u);
        e.unit = true;
        e.slots = u.slots || 8;
        e.stance = u.sp || u.stance || null;
        WMAP[e.n] = e; GWEAP[e.n] = e;
      });
      (CD.mods || []).forEach(function (m) { WMOD[m.n] = m; if (m.en) WMOD[m.en] = m; });
    }
  })();
  function safePol(p) {
    return (p && E.POLARITY[p]) ? p : null;
  }
  function iota(n) {
    var out = [], i;
    for (i = 0; i < n; i++) out.push(i);
    return out;
  }
  /* ---------- 源力石（Archon Shard） ---------- */
  var SH = window.WF_SHARD || { colors: [], opts: {}, meta: { slots: 5 } };
  var SH_COLORS = {};
  (SH.colors || []).forEach(function (c) { SH_COLORS[c.id] = c; });
  var SH_COLOR = {
    crimson: '#e0605a', amber: '#e8a13c', azure: '#4d9fe0',
    topaz: '#d9c44a', violet: '#a877e0', emerald: '#4fbf8f'
  };
  var SH_SLOTS = 5;
  function shardAt(i) { return (S.shard && S.shard[i]) || null; }
  function shardOpt(sh) {
    if (!sh) return null;
    var list = (SH.opts || {})[sh.c] || [];
    return list[sh.o] || null;
  }
  function shardColorName(sh) {
    if (!sh) return '';
    var c = SH_COLORS[sh.c] || {};
    return sh.tau ? (c.tau || c.n || '') : (c.n || '');
  }
  function shardValue(sh) {
    var o = shardOpt(sh);
    if (!o) return 0;
    return sh.tau ? o.tau : o.b;
  }
  function shardKeyVal(sh) {
    var o = shardOpt(sh);
    return o ? o.k : null;
  }
  /** 同一颜色的石计数（紫罗兰的「每多一枚」用） */
  function shardColorCount(ids) {
    var n = 0;
    (S.shard || []).forEach(function (sh) {
      if (sh && ids.indexOf(sh.c) >= 0) n++;
    });
    return n;
  }
  /** 当前战甲的最大能量（紫罗兰「能量高于 500 翻倍」用） */
  function frameEnergyNow() {
    return (lastInfo && lastInfo.panel && lastInfo.panel.energy) || 0;
  }
  /**
   * 源力石的实际生效数值：在基础值（Tauforged ×1.5 之后）上叠加条件修正。
   * 目前只有紫罗兰两条带条件：
   *  - 近战暴击伤害「最大能量高于 500 时翻倍」
   *  - 主要武器电击伤害「每多一枚深红/蔚蓝/紫罗兰 +10%（Tauforged +15%）」
   */
  function shardEff(sh, ctx) {
    var o = shardOpt(sh);
    if (!o) return { value: 0, note: '', doubled: false, extra: 0 };
    var v = sh.tau ? o.tau : o.b;
    var note = o.note || '';
    var doubled = false, extra = 0;
    if (note.indexOf('最大能量高于 500 时翻倍') >= 0) {
      var en = (ctx && ctx.energy != null) ? ctx.energy : frameEnergyNow();
      if (en > 500) { v = v * 2; doubled = true; }
    }
    if (note.indexOf('每多一枚') >= 0) {
      var c = shardColorCount(['crimson', 'azure', 'violet']);
      var per = sh.tau ? 15 : 10;
      extra = per * Math.max(0, c - 1);
      if (extra) v += extra;
    }
    return { value: v, note: note, doubled: doubled, extra: extra };
  }
  function shardWeaponBonus(kind, ctx) {
    var out = {};
    (S.shard || []).forEach(function (sh) {
      var o = shardOpt(sh);
      if (!o || o.t !== kind || !o.k) return;
      out[o.k] = (out[o.k] || 0) + shardEff(sh, ctx).value;
    });
    return out;
  }
  var SH_FRAME_CN = { hp: '生命上限', shield: '护盾容量', armor: '护甲', energy: '能量上限', str: '技能强度', dur: '技能持续', sprint: '冲刺速度' };
  function applyShardsFrame(panel) {
    if (!panel) return panel;
    var notes = [];
    (S.shard || []).forEach(function (sh, i) {
      var o = shardOpt(sh);
      if (!o) return;
      var eff = shardEff(sh, { energy: panel.energy });
      var v = eff.value;
      var cond = '';
      if (eff.doubled) cond = '最大能量 ' + panel.energy + ' > 500，数值翻倍';
      else if (eff.extra) cond = '同色 ' + shardColorCount(['crimson', 'azure', 'violet']) + ' 枚，额外 +' + eff.extra + '%';
      var before = null, after = null;
      if (o.t === 'frame' && o.k && panel[o.k] != null) {
        before = panel[o.k];
        if (o.k === 'sprint') panel[o.k] = Math.round(panel[o.k] * (1 + v / 100) * 100) / 100;
        else panel[o.k] = Math.round((panel[o.k] + v) * 10) / 10;
        after = panel[o.k];
      }
      notes.push({
        i: i, name: shardColorName(sh), label: o.label, u: o.u, v: v,
        target: o.t, key: o.k, note: o.note || '', cond: cond,
        before: before, after: after
      });
    });
    if (panel.armor) panel.dr = Math.round((panel.armor / (panel.armor + 300)) * 1000) / 10;
    panel.shards = notes;
    return panel;
  }
  /* ---------- 赋能（Arcane） ---------- */
  var AD = window.WF_ADATA || { arcanes: [] };
  var ARC = {};
  (AD.arcanes || []).forEach(function (a) { ARC[a.n] = a; });
  var ARC_COUNT = { frame: 2, archgun: 2, archwing: 0, archmelee: 0, primary: 1, secondary: 1, melee: 1 };
  /** 板块 → 中文（武器的「主手 / 副手 / 近战 / 同伴 / 曲翼…」） */
  function slotName(s) {
    return ({ primary: '主手', secondary: '副手', melee: '近战',
      companion: '同伴', compweapon: '同伴武器',
      archwing: '曲翼', archgun: '曲翼枪械', archmelee: '曲翼近战' })[s] || '武器';
  }

  var ARC_LABEL = { frame: '战甲', primary: '主手', secondary: '副手', melee: '近战', archgun: '曲翼枪械' };
  var FRAME_KEYS = ['hp', 'shield', 'armor', 'energy', 'str', 'dur', 'rng', 'eff', 'sprint', 'cast'];
  var WEAPON_KEYS = ['dmg', 'crit', 'critdmg', 'status', 'ms', 'firerate', 'atkspd', 'mag', 'reload', 'punch', 'range', 'combo', 'projspeed'];
  var LABEL_CN = {
    hp: '生命上限', shield: '护盾容量', armor: '护甲', energy: '能量上限',
    str: '技能强度', dur: '技能持续', rng: '技能范围', eff: '技能效率',
    sprint: '冲刺速度', cast: '施法速度', dmg: '伤害', crit: '暴击几率',
    critdmg: '暴击伤害', status: '触发几率', ms: '多重射击', firerate: '射速',
    atkspd: '攻击速度', mag: '弹匣容量', reload: '装填速度', punch: '穿透',
    range: '攻击范围', combo: '连击时间', projspeed: '投射物速度'
  };
  function arcTierName(a) {
    var ry = (a && a.ry) || '';
    if (/Legendary/.test(ry)) return 'legend';
    if (/Rare/.test(ry)) return 'rare';
    if (/Uncommon/.test(ry)) return 'uncommon';
    return 'common';
  }
  function arcTier(a) { return TIERS[arcTierName(a)] || TIERS.common; }
  function arcCount(type) {
    var c = ARC_COUNT[type];
    return c == null ? 1 : c;
  }
  function arcTypeAt(type, idx) {
    if (type === 'archgun') return idx === 1 ? 'secondary' : 'primary';
    return type;
  }
  function arcanePool(type) {
    return (AD.arcanes || []).filter(function (a) { return a.t === type; });
  }
  function arcRank(key, i) {
    var names = (S.arc && S.arc[key]) || [];
    var name = names[i];
    if (!name) return 0;
    var arc = ARC[name];
    if (!arc) return 0;
    var list = (S.arcR && S.arcR[key]) || [];
    var r = list[i];
    if (r == null) r = arc.r || 0;
    return Math.max(0, Math.min(arc.r || 0, r));
  }
  function setArcRank(key, i, delta) {
    var names = (S.arc && S.arc[key]) || [];
    var arc = ARC[names[i]];
    if (!arc) return;
    S.arcR = S.arcR || {};
    var list = (S.arcR[key] || []).slice();
    var cur = arcRank(key, i);
    list[i] = Math.max(0, Math.min(arc.r || 0, cur + delta));
    S.arcR[key] = list;
  }
  function arcEntries(key) {
    var names = (S.arc && S.arc[key]) || [];
    var out = [];
    names.forEach(function (name, i) {
      var arc = ARC[name];
      if (arc) out.push({ arc: arc, rank: arcRank(key, i) });
    });
    return out;
  }
  function arcStatics(arc, rank) {
    if (!arc) return [];
    if (arc.stl && arc.stl[rank]) return arc.stl[rank];
    return arc.st || [];
  }
  function arcStatsFor(key) {
    var out = [];
    arcEntries(key).forEach(function (ent) {
      arcStatics(ent.arc, ent.rank).forEach(function (st) {
        out.push({ key: st[0], unit: st[2], value: st[3] });
      });
    });
    return out;
  }
  /** 赋能·坚韧（Arcane Persistence）：移除全部护盾 + 护甲达标后限制每秒受伤 */
  var ARC_SHIELD0_RE = /移除所有护盾/;
  var ARC_CAP_RE = /每秒受到的伤害不会超过\s*(\d+)/;
  var ARC_NEED_RE = /护甲值高于\s*(\d+)/;
  function applyPersistence(arc, rank, panel) {
    var lines = (arc.sl && arc.sl[rank]) || arc.s || [];
    var text = lines.join(' ');
    if (!ARC_SHIELD0_RE.test(text)) return null;
    var shieldFrom = panel.shield;
    panel.shield = 0;
    var capM = text.match(ARC_CAP_RE);
    var needM = text.match(ARC_NEED_RE);
    var out = {
      name: arc.n, shieldFrom: shieldFrom,
      cap: capM ? Number(capM[1]) : null,
      need: needM ? Number(needM[1]) : 0
    };
    out.ok = !out.need || (panel.armor || 0) >= out.need;
    panel.arcPersistence = out;
    return out;
  }
  function applyArcane(panel, entries, kind) {
    if (!panel) return panel;
    var list = entries || [];
    panel.arcanes = list;
    var isWeapon = panel.total != null || kind === 'weapon';
    if (isWeapon) return panel;   // 武器走 WE.computePanel 的 arcStats / bonus
    list.forEach(function (ent) {
      var arc = ent.arc || ent;
      var rank = ent.rank == null ? (arc.r || 0) : ent.rank;
      // 移除护盾型（赋能·坚韧）
      applyPersistence(arc, rank, panel);
      // 无条件常驻词条
      arcStatics(arc, rank).forEach(function (st) {
        var k = st[0], unit = st[2], v = st[3];
        if (!k || typeof v !== 'number') return;
        if (panel[k] == null) return;
        if (k === 'str' || k === 'dur' || k === 'rng' || k === 'eff' || k === 'sprint' || k === 'cast') {
          panel[k] = Math.round((panel[k] + v) * 100) / 100;
        } else {
          panel[k] = Math.round((panel[k] + v) * 10) / 10;
        }
      });
      // 换算型（赋能·电池：每点护甲 → 最大能量）
      var dyn = (arc.dynl && arc.dynl[rank]) || arc.dyn;
      if (dyn && dyn.rate) {
        var cap = dyn.cap || 1000;
        var gain = Math.min(Math.round(dyn.rate * (panel.armor || 0)), cap);
        if (gain) {
          var from = panel.energy;
          panel.energy += gain;
          panel.arcBattery = { rate: dyn.rate, cap: cap, gain: gain, name: arc.n, from: from, to: panel.energy };
        }
      }
    });
    if (panel.armor) panel.dr = Math.round((panel.armor / (panel.armor + 300)) * 1000) / 10;
    return panel;
  }
  function panelVal(panel, key) {
    if (!panel) return 0;
    if (key === 'dmg' && panel.total != null) return panel.total;
    if (typeof panel[key] === 'number') return panel[key];
    if (panel.extra && panel.extra[key] && panel.extra[key].val != null) return panel.extra[key].val;
    return 0;
  }
  /* ---------- 多套配卡 ---------- */
  var CFG_NAMES = ['配置一', '配置二', '配置三'];
  function cfgOf(kind) {
    var i = (S.cfg && S.cfg[kind]);
    if (i == null) i = kind === 'frame' ? (S.cfgIdx || 0) : 0;
    i = Number(i) || 0;
    return Math.max(0, Math.min(2, i));
  }
  function cfgholder(kind) {
    if (kind === 'frame') {
      if (!S.frameCfg) S.frameCfg = [null, null, null];
      return S.frameCfg;
    }
    var st = weapState(kind);
    if (!st.cfg) st.cfg = [null, null, null];
    return st.cfg;
  }
  function modRef(slot) {
    if (!slot || !slot.mod) return null;
    var m = slot.mod;
    // 兼容两种存档形状：{mod: {n, …}, rank} 与旧的 {n, rank}
    if (m.mod && m.mod.n) return { n: m.mod.n, rank: m.rank || 0 };
    if (m.n) return { n: m.n, rank: m.rank || 0 };
    return null;
  }
  function frameCapture() {
    var out = { slots: [], arc: [] };
    S.slots.forEach(function (s) { out.slots.push(modRef(s)); });
    out.aura = modRef(S.aura);
    out.aura2 = S.aura2 ? modRef(S.aura2) : null;
    out.ex = S.ex ? modRef(S.ex) : null;
    out.arc = ((S.arc && S.arc.frame) || []).slice();
    out.arcR = ((S.arcR && S.arcR.frame) || []).slice();
    return out;
  }
  function setSlotMod(slotNode, ref) {
    if (!slotNode) return;
    // 战甲 MOD 在 MOD（data.js 英文名）里，武器/同伴 MOD 在 WMOD（中文名）里
    var resolved = ref && (MOD[ref.n] || WMOD[ref.n]);
    if (!resolved) { slotNode.mod = null; return; }
    var mod = resolved;
    // 与 applyMod / 存档一致：槽位的 mod 是扁平 {n, rank}
    slotNode.mod = { n: mod.n, rank: Math.min(ref.rank || 0, mod.r || 0) };
  }
  function frameClear() {
    S.slots.forEach(function (s) { s.mod = null; });
    S.aura.mod = null;
    if (S.aura2) S.aura2.mod = null;
    if (S.ex) S.ex.mod = null;
    S.arc = S.arc || {}; S.arc.frame = [];
    S.arcR = S.arcR || {}; S.arcR.frame = [];
  }
  function frameRestore(c) {
    if (!c) {   // 空配置：整页清空（极化/槽位极性保留）
      S.slots.forEach(function (s) { s.mod = null; });
      S.aura.mod = null;
      if (S.aura2) S.aura2.mod = null;
      if (S.ex) S.ex.mod = null;
      S.arc = S.arc || {}; S.arc.frame = [];
      S.arcR = S.arcR || {}; S.arcR.frame = [];
      return;
    }
    for (var i = 0; i < S.slots.length; i++) setSlotMod(S.slots[i], c.slots[i]);
    setSlotMod(S.aura, c.aura);
    if (S.aura2) setSlotMod(S.aura2, c.aura2);
    setSlotMod(S.ex, c.ex);
    S.arc = S.arc || {};
    S.arc.frame = (c.arc || []).slice();
    S.arcR = S.arcR || {};
    S.arcR.frame = (c.arcR || []).slice();
  }
  function weapCapture(st) {
    var out = { slots: [], arc: [] };
    (st.slots || []).forEach(function (s) { out.slots.push(modRef(s)); });
    out.stance = st.stance ? modRef(st.stance) : null;
    out.exu = st.exu ? modRef(st.exu) : null;
    out.arc = (st.arc || []).slice();
    out.arcR = (st.arcR || []).slice();
    return out;
  }
  function weapRestore(st, c) {
    if (!c) {
      (st.slots || []).forEach(function (s) { s.mod = null; });
      if (st.stance) st.stance.mod = null;
      if (st.exu) st.exu.mod = null;
      st.arc = []; st.arcR = [];
      return;
    }
    (st.slots || []).forEach(function (s, i) { setSlotMod(s, c.slots[i]); });
    if (st.stance) setSlotMod(st.stance, c.stance);
    if (st.exu) setSlotMod(st.exu, c.exu);
    st.arc = (c.arc || []).slice();
    st.arcR = (c.arcR || []).slice();
  }

  /* ---------- 武器槽 / 赋能槽 / 源力石槽 的 DOM ---------- */
  function renderArcSlot(host, key, type, idx) {
    var real = arcTypeAt(type, idx);
    var pool = arcanePool(real || type);
    var names = (S.arc && S.arc[key]) || [];
    var name = names[idx];
    var arc = name ? ARC[name] : null;
    var b = el('button', 'arc-slot' + (arc ? ' on' : ''));
    b.dataset.arcHost = key;
    b.dataset.arcType = type;
    b.dataset.arcIdx = String(idx);
    b.title = '赋能槽 ' + (idx + 1) + ' · ' + (ARC_LABEL[real || type] || '') + '赋能（' + pool.length + ' 张）';
    if (arc) {
      var tier = arcTier(arc);
      b.style.setProperty('--tier', tier.color);
      b.appendChild(el('span', 'a-name', arc.n));
      var rank = arcRank(key, idx);
      var rk = el('span', 'a-rank');
      var minus = el('span', 'rk', '−');
      minus.dataset.sub = '1';
      var rv = el('span', 'rv', 'r' + rank);
      var plus = el('span', 'rk', '+');
      plus.dataset.add = '1';
      if (rank <= 0) minus.classList.add('off');
      if (rank >= (arc.r || 0)) plus.classList.add('off');
      minus.onclick = function (ev) {
        ev.stopPropagation();
        setArcRank(key, idx, -1); save(); render();
      };
      plus.onclick = function (ev) {
        ev.stopPropagation();
        setArcRank(key, idx, 1); save(); render();
      };
      rk.appendChild(minus); rk.appendChild(rv); rk.appendChild(plus);
      b.appendChild(rk);
      b.appendChild(el('span', 'a-tag', '赋能'));
      var lines = (arc.sl && arc.sl[rank]) || arc.s || [];
      var first = lines.filter(function (x) { return /\d/.test(x); })[0] || lines[0] || '';
      if (first) b.appendChild(el('span', 'arc-eff', first));
    } else {
      b.classList.add('empty');
      b.appendChild(el('span', 'a-tag', '赋能'));
      b.appendChild(el('span', 'a-name', '空 · 点击装备'));
    }
    b.onclick = function (ev) {
      ev.stopPropagation();
      openArcanePicker(key, type, idx);
    };
    host.appendChild(b);
  }
  function renderArcRow(host, key, type) {
    if (!host) return;
    host.innerHTML = '';
    var n = arcCount(type);
    if (!n) { host.hidden = true; return; }
    host.hidden = false;
    var i;
    for (i = 0; i < n; i++) renderArcSlot(host, key, type, i);
  }
  function openArcanePicker(key, type, idx) {
    var real = arcTypeAt(type, idx);
    var pool = arcanePool(real || type);
    var sortMode2 = 'color';
    openDialog('选择赋能 · ' + (ARC_LABEL[type] || '') +
      (arcCount(type) > 1 ? ' · 槽 ' + (idx + 1) : '') + ' · ' + (ARC_LABEL[real || type] || '') + '赋能',
      '搜索赋能名称或效果…', function (body) {
        body.innerHTML = '';
        var total = el('div', 'count', pool.length + ' 个');
        body.appendChild(total);
        var legend = el('div', 'tier-legend');
        [['legend', '传说'], ['rare', '稀有'], ['uncommon', '罕见'], ['common', '普通']].forEach(function (t) {
          var s = el('span', 'tl');
          var dot = el('i', 'dot');
          dot.style.background = TIERS[t[0]].color;
          s.appendChild(dot);
          s.appendChild(document.createTextNode(t[1]));
          legend.appendChild(s);
        });
        body.appendChild(legend);
        var none = el('div', 'mod-row' + (nameEmpty(key, idx) ? ' on' : ''));
        none.appendChild(el('div', 'mname', '不装备'));
        none.appendChild(el('div', 'meff', '清空这个赋能槽'));
        none.onclick = function () {
          var list = (S.arc[key] || []).slice();
          list[idx] = null;
          S.arc[key] = list;
          var rr = (S.arcR[key] || []).slice();
          rr[idx] = null;
          S.arcR[key] = rr;
          save(); closeDialog(); render();
        };
        body.appendChild(none);
        var list2 = pool.slice();
        if (sortMode2 === 'color') {
          list2.sort(function (a, b) {
            var x = TIER_ORDER[arcTierName(a)] == null ? 9 : TIER_ORDER[arcTierName(a)];
            var y = TIER_ORDER[arcTierName(b)] == null ? 9 : TIER_ORDER[arcTierName(b)];
            return x - y || a.n.localeCompare(b.n, 'zh');
          });
        } else {
          list2.sort(function (a, b) { return a.n.localeCompare(b.n, 'zh'); });
        }
        var q = $('#dlgSearch').value;
        var nq = norm(q);
        list2.forEach(function (a) {
          var blob = norm(a.n + ' ' + (a.en || '') + ' ' + (a.s || []).join(' '));
          if (nq && blob.indexOf(nq) < 0) return;
          var row = el('div', 'mod-row arc-item');
          var tier = arcTier(a);
          row.style.setProperty('--tier', tier.color);
          row.appendChild(el('div', 'mname', a.n));
          (a.s || []).forEach(function (line) { row.appendChild(el('div', 'meff', line)); });
          row.appendChild(el('div', 'mdrain', 'r' + (a.r || 0)));
          row.onclick = function () {
            var names = (S.arc[key] || []).slice();
            var rr = (S.arcR[key] || []).slice();
            names[idx] = a.n;
            rr[idx] = a.r || 0;
            S.arc[key] = names;
            S.arcR[key] = rr;
            save(); closeDialog(); render();
          };
          body.appendChild(row);
        });
      }, { mods: true, arcanes: true, wide: true });
  }
  /** 武器面板的「联动 · 源力石」：只列出作用在这件武器上的源力石 */
  function shardWeaponNotes(kind) {
    var stat = { dmg: '伤害', crit: '暴击几率', critdmg: '暴击伤害', status: '触发几率' };
    var out = [];
    (S.shard || []).forEach(function (sh) {
      var o = shardOpt(sh);
      if (!o || o.kind === 'never') return;
      if (o.t !== kind || !o.k) return;
      if (stat[o.k] == null) return;
      var eff = shardEff(sh, { energy: frameEnergyNow() });
      var extra = '';
      if (eff.doubled) extra = '（最大能量 ' + frameEnergyNow() + ' > 500，翻倍）';
      else if (eff.extra) extra = '（同色 3 枚以上，额外 +' + eff.extra + '%）';
      out.push({
        title: shardColorName(sh).replace('源力石', '') + (sh.tau ? '·TAU 强化' : '') + ' · ' + stat[o.k],
        desc: '+' + eff.value + '% ' + stat[o.k] + extra
      });
    });
    return out;
  }

  function nameEmpty(key, idx) {
    var names = (S.arc && S.arc[key]) || [];
    return !names[idx];
  }
  /* ---------- 赋能联动预览 ---------- */
  function arcaneNotes(panel) {
    var out = [];
    if (!panel || !panel.arcanes) return out;
    var per = panel.arcPersistence;
    if (per) {
      out.push({
        name: per.name, trig: '常驻',
        text: '移除所有护盾' + (per.cap ? '；护甲 ≥ ' + per.need + ' 时每秒受伤 ≤ ' + per.cap +
          (per.ok ? '（已生效）' : '（护甲 ' + ((panel.armor || 0)) + ' < ' + per.need + '，未生效）') : ''),
        cn: '护盾', from: per.shieldFrom, to: 0
      });
    }
    var bat = panel.arcBattery;
    if (bat) {
      out.push({
        name: bat.name, trig: '常驻',
        text: '每点护甲 +' + bat.rate + ' 最大能量（上限 ' + bat.cap + '）',
        cn: '能量上限', from: bat.from, to: bat.to
      });
    }
    var isWeapon = panel.total != null;
    var keys = isWeapon ? WEAPON_KEYS : FRAME_KEYS;
    panel.arcanes.forEach(function (ent) {
      var arc = ent.arc || ent;
      if (bat && bat.name === arc.n) return;   // 电池已单独列出
      if (per && per.name === arc.n) return;   // 坚韧已单独列出
      var rank = ent.rank == null ? (arc.r || 0) : ent.rank;
      var cond = (arc.csl && arc.csl[rank]) || arc.cs || [];
      var any = false;
      cond.forEach(function (st) {
        var k = st[0], label = st[1], unit = st[2], v = st[3], trig = st[4] || '', tail = st[5] || '';
        if (!k || keys.indexOf(k) < 0) return;
        var cur = panelVal(panel, k);
        var after = k === 'dmg' ? Math.round(cur * (1 + v / 100) * 100) / 100
          : Math.round((cur + v) * 100) / 100;
        var cn = k === 'dmg' ? '单次总伤害' : (LABEL_CN[k] || label || k);
        var text = (v > 0 ? '+' : '') + v + (unit === '%' || unit === 'pct' ? '%' : '') + ' ' + cn;
        out.push({
          name: arc.n, trig: trig, text: text + (tail ? '（' + tail + '）' : ''),
          from: cur, to: after, cn: cn
        });
        any = true;
      });
      if (!any) {
        var lines = ((arc.sl && arc.sl[rank]) || arc.s || []).filter(function (x) {
          return x.indexOf('复活次数') < 0;
        }).slice(0, 2);
        if (lines.length) {
          out.push({ name: arc.n, trig: '', text: lines.join(' / '), textOnly: true });
        }
      }
    });
    return out;
  }
  /* ---------- 源力石 UI ---------- */
  var SH_CN = { crimson: '深红', amber: '琥珀', azure: '蔚蓝', topaz: '黄玉', violet: '紫罗兰', emerald: '翠绿' };
  var SH_TARGET_CN = {
    primary: '主武器', secondary: '副武器', melee: '近战武器',
    companion: '同伴', compweapon: '同伴武器',
    archgun: '曲翼枪械', archwing: '曲翼', archmelee: '曲翼近战', none: '—'
  };
  function renderShard(panel) {
    var card = $('#shardCard');
    if (!card) return;
    var body = $('#shardSlots');
    if (!body) return;
    body.innerHTML = '';
    var i;
    for (i = 0; i < SH_SLOTS; i++) {
      (function (idx) {
        var sh = shardAt(idx);
        var b = el('button', 'sh-slot' + (sh ? ' on' : ''));
        b.title = '执行官源力石槽 ' + (idx + 1);
        if (sh) {
          var o = shardOpt(sh);
          var color = SH_COLOR[sh.c] || '#8f9ba8';
          b.style.setProperty('--sh', color);
          b.appendChild(el('span', 'sh-c', shardColorName(sh)));
          b.appendChild(el('span', 'sh-o', o ? o.label : ''));
          var eff = shardEff(sh, { energy: frameEnergyNow() });
          if (o) {
            b.appendChild(el('span', 'sh-v', '+' + eff.value + (o.u === 'flat' ? '' : '%') +
              (eff.doubled || eff.extra ? ' *' : '')));
          }
          if (sh.tau) b.appendChild(el('span', 'sh-tau', 'TAU 强化'));
        } else {
          b.appendChild(el('span', 'sh-c', '空槽'));
          b.appendChild(el('span', 'sh-o', '点击装备'));
        }
        b.onclick = function () { openShardPicker(idx); };
        body.appendChild(b);
      })(i);
    }
    var box = $('#shardNotes');
    if (!box) return;
    box.innerHTML = '';
    var notes = (panel && panel.shards) || [];
    if (!notes.length) { box.hidden = true; return; }
    box.hidden = false;
    box.appendChild(el('div', 'syn-h', '联动 · 源力石'));
    notes.forEach(function (n) {
      var row = el('div', 'syn-row');
      row.appendChild(el('b', null, n.name + ' · ' + n.label));
      var txt = '+' + n.v + (n.u === 'flat' ? '' : '%');
      if (n.target === 'frame' && n.after != null) {
        txt += '　' + (SH_FRAME_CN[n.key] || n.key) + ' ' + n.before + ' → ' + n.after;
      } else if (n.target !== 'frame' && n.target !== 'none') {
        txt += '　作用于' + (SH_TARGET_CN[n.target] || n.target);
      }
      if (n.cond) txt += '（' + n.cond + '）';
      else if (n.note) txt += '（' + n.note + '）';
      row.appendChild(el('span', 'syn-desc', txt));
      box.appendChild(row);
    });
  }
  function openShardPicker(idx) {
    openDialog('执行官源力石 · 槽 ' + (idx + 1), '搜索颜色或效果…', function (body) {
      body.innerHTML = '';
      var cur = shardAt(idx);
      var none = el('div', 'mod-row' + (cur ? '' : ' on'));
      none.appendChild(el('div', 'mname', '清空'));
      none.appendChild(el('div', 'meff', '移除这颗源力石'));
      none.onclick = function () {
        S.shard = S.shard || [];
        S.shard[idx] = null;
        save(); closeDialog(); render();
      };
      body.appendChild(none);
      var q = norm($('#dlgSearch').value);
      (SH.colors || []).forEach(function (c) {
        var opts = (SH.opts || {})[c.id] || [];
        var head = el('div', 'gear-group');
        head.appendChild(el('b', null, SH_CN[c.id] || c.n || c.id));
        head.appendChild(el('span', null, ' · ' + opts.length + ' 个效果'));
        body.appendChild(head);
        opts.forEach(function (o, oi) {
          var blob = norm((c.n || '') + ' ' + (c.tau || '') + ' ' + o.label + ' ' + (o.note || ''));
          if (q && blob.indexOf(q) < 0) return;
          [false, true].forEach(function (tau) {
            var v = tau ? o.tau : o.b;
            var row = el('div', 'mod-row sh-item' + (cur && cur.c === c.id && cur.o === oi && !!cur.tau === tau ? ' on' : ''));
            row.style.setProperty('--tier', SH_COLOR[c.id] || '#8f9ba8');
            row.appendChild(el('div', 'mname', (tau ? (c.tau || c.n || '') : (c.n || ''))));
            row.appendChild(el('div', 'meff', o.label + (o.note ? '（' + o.note + '）' : '')));
            row.appendChild(el('div', 'mdrain', '+' + v + (o.u === 'flat' ? '' : '%')));
            if (tau) row.appendChild(el('span', 'sh-tau', 'TAU ×1.5'));
            row.onclick = function () {
              S.shard = S.shard || [];
              S.shard[idx] = { c: c.id, o: oi, tau: tau };
              save(); closeDialog(); render();
            };
            body.appendChild(row);
          });
        });
      });
    }, { mods: true, wide: true });
  }
  /* ---------- 多套配卡 UI ---------- */
  function cfgTabs(kind, cls) {
    var wrap = el('div', 'cfgsel' + (cls ? ' ' + cls : ''));
    var cur = cfgOf(kind);
    CFG_NAMES.forEach(function (name, i) {
      var b = el('button', 'lo' + (i === cur ? ' on' : ''), name.slice(2));
      b.dataset.cfg = kind;
      b.dataset.cfgi = String(i);
      b.title = name + '（极化共用）';
      wrap.appendChild(b);
    });
    return wrap;
  }
  function switchCfg(kind, i) {
    try {
      switchCfgInner(kind, i);
    } catch (e) {
      // 陈旧存档可能带来形状不对的快照：报错也要让按钮可用
      window.__errs = window.__errs || {};
      window.__errs.cfg = e && e.message;
      try {
        if (kind === 'frame') { S.frameCfg = [null, null, null]; frameClear(); }
        else { var st0 = weapState(kind); st0.cfg = [null, null, null]; weapRestore(st0, null); }
        S.cfg = S.cfg || {};
        S.cfg[kind] = i;
        render();
      } catch (e2) { /* 最后兜底 */ }
    }
  }
  function switchCfgInner(kind, i) {
    if (cfgOf(kind) === i) return;
    var holder = cfgholder(kind);
    // 现配置写回
    if (kind === 'frame') holder[cfgOf('frame')] = frameCapture();
    else holder[cfgOf(kind)] = weapCapture(weapState(kind));
    // 切到目标配置
    if (kind === 'frame') frameRestore(holder[i] || null);
    else weapRestore(weapState(kind), holder[i] || null);
    S.cfg = S.cfg || {};
    S.cfg[kind] = i;
    save(); render();
  }
  function syncCfgs() {
    S.frameCfg = S.frameCfg || [null, null, null];
    S.frameCfg[cfgOf('frame')] = frameCapture();
    Object.keys(S.weapons || {}).forEach(function (g) {
      var name = S.weapons[g];
      if (!name || !WMAP[name]) return;
      var st = (S.weap && S.weap[name]);
      if (!st) return;
      st.cfg = st.cfg || [null, null, null];
      st.cfg[cfgOf(name)] = weapCapture(st);
    });
  }
  function renderFrameCfg() {
    var host = $('#cfgFrame');
    if (!host) return;
    host.innerHTML = '';
    host.appendChild(cfgTabs('frame', 'mini'));
  }
  /* ---------- 极化总览 ---------- */
  /** 极化总览里每个板块的中文名（顺序与页面一致） */
  var GEAR_CN = {
    primary: '主武器', secondary: '副武器', melee: '近战',
    companion: '同伴', compweapon: '同伴武器',
    archwing: '曲翼', archgun: '曲翼枪械', archmelee: '曲翼近战'
  };

  /* ---------- 三套配卡联合极化（E.formaPlan3） ---------- */
  function modOf(n) { return MOD[n] || WMOD[n] || null; }
  function capAura(m, pol) {
    if (!m) return null;
    var mod = modOf(m.n);
    return mod ? { polarity: pol == null ? null : pol, mod: { mod: mod, rank: m.rank } } : null;
  }
  function cfgMods(list, weapon) {
    var out = [];
    (list || []).forEach(function (m, idx) {
      if (!m) { out.push(null); return; }         /* 空槽占位，保证与槽位极性一一对齐 */
      var mod = modOf(m.n);
      if (!mod) { out.push(null); return; }
      var pin = -1;
      if (weapon && (mod.s || []).some(function (st) {
        return /^dmg_(heat|cold|electricity|toxin|blast|radiation|magnetic|viral|corrosive|gas)$/.test(st[0]);
      })) pin = idx;                       /* 元素 MOD 钉在原槽，保证复合元素顺序 */
      out.push({ name: mod.n, p: mod.p || null, d: E.modDrain(mod, m.rank), pin: pin });
    });
    return out;
  }
  function frameConfigs() {
    var cur = cfgOf('frame'), out = [];
    for (var i = 0; i < 3; i++) {
      var c = (i === cur) ? frameCapture() : S.frameCfg[i];
      if (!c) {
        out.push({ label: CFG_NAMES[i], cap: E.capacity({ reactor: S.reactor }).total, mods: [], ordered: true });
        continue;
      }
      var cap = E.capacity({
        reactor: S.reactor,
        // 极性三套共用：这里必须传当前光环槽极性，否则容量会少算「匹配翻倍」
        aura: capAura(c.aura, S.aura.polarity),
        aura2: capAura(c.aura2, S.aura2 ? S.aura2.polarity : null)
      }).total;
      out.push({ label: CFG_NAMES[i], cap: cap, mods: cfgMods(c.slots, false), ordered: true });
    }
    return out;
  }
  function weapConfigs(name) {
    var w = WMAP[name] || {}, st = weapState(name);
    var cur = cfgOf(name), out = [];
    var melee = isMeleeLike(w);
    var fixedStance = !!w.fx || (!(w.gear || w.unit) && melee);
    for (var i = 0; i < 3; i++) {
      var c = (i === cur) ? weapCapture(st) : (st.cfg && st.cfg[i]);
      if (!c) {
        out.push({ label: CFG_NAMES[i], cap: WE.capacity({ catalyst: st.catalyst, hasStance: false, stanceGain: 0 }).total, mods: [], ordered: true });
        continue;
      }
      var gain = 0;
      if (melee) {
        var sm = c.stance ? modOf(c.stance.n) : null;
        if (fixedStance) gain = WE.STANCE_GAIN * 2;
        else if (sm) gain = (sm.p && st.stance.polarity === sm.p) ? WE.STANCE_GAIN * 2 : WE.STANCE_GAIN;
      }
      var cap = WE.capacity({ catalyst: st.catalyst, hasStance: melee, stanceGain: gain }).total;
      out.push({ label: CFG_NAMES[i], cap: cap, mods: cfgMods(c.slots, true), ordered: true });
    }
    return out;
  }
  function jointFrame(livePlan) {
    try { syncCfgs(); } catch (e) {}
    var cfgs = frameConfigs(), cur = cfgOf('frame');
    var j = E.formaPlan3(cfgs, S.slots.map(function (s) { return s.polarity; }));
    if (livePlan && j.configs[cur]) {      /* 当前配置直接复用主容量卡的数字，杜绝同屏两口径 */
      j.configs[cur].used = livePlan.used;
      j.configs[cur].cap = livePlan.capacity.total;
      j.configs[cur].over = Math.max(0, livePlan.used - livePlan.capacity.total);
      j.fits = j.configs.every(function (c) { return !c.over; });
    }
    return j;
  }
  function jointWeap(name, live) {
    try { syncCfgs(); } catch (e) {}
    var st = weapState(name), cfgs = weapConfigs(name), cur = cfgOf(name);
    var j = E.formaPlan3(cfgs, (st.slots || []).map(function (s) { return s.polarity; }));
    if (live && j.configs[cur]) {
      j.configs[cur].used = live.used;
      j.configs[cur].cap = live.cap;
      j.configs[cur].over = Math.max(0, live.used - live.cap);
      j.fits = j.configs.every(function (c) { return !c.over; });
    }
    return j;
  }

  function boardPlans() {
    var rows = [{ name: '战甲', joint: jointFrame() }];
    Object.keys(GEAR_CN).forEach(function (g) {
      var n = S.weapons[g];
      rows.push({ name: GEAR_CN[g], joint: (n && WMAP[n]) ? jointWeap(n) : null });
    });
    (exaltNames() || []).forEach(function (n) {
      rows.push({ name: '显赫武器 · ' + n, joint: jointWeap(n) });
    });
    return rows;
  }
  function renderFormaTop() {
    try { return renderFormaTop2(); } catch (e) { window.__ftErr = e.message; }
  }
  function renderFormaTop2() {
    var host = $('#formaTopBody');
    if (!host) return;
    host.innerHTML = '';
    var rows = boardPlans();
    var tot = { normal: 0, umbra: 0, omni: 0 };
    var over = 0, pending = 0;
    rows.forEach(function (r) {
      var j = r.joint;
      var line = el('div', 'ft-row');
      line.appendChild(el('span', 'ft-name', r.name));
      var main = el('span', 'ft-main');
      var side = el('span', 'ft-side');
      if (!j) {
        main.appendChild(el('b', 'mut', '未装备'));
        side.textContent = '—';
        line.appendChild(main); line.appendChild(side); host.appendChild(line);
        return;
      }
      var overCfg = j.configs.filter(function (c) { return c.over > 0; });
      var allEmpty = j.configs.every(function (c) { return c.used === 0; });
      if (allEmpty) {
        main.appendChild(el('b', 'mut', '三套都空着'));
        side.textContent = '—';
      } else if (!j.plan.length && !overCfg.length) {
        main.appendChild(el('b', 'ok', '三套都装得下'));
        main.appendChild(document.createTextNode('　' + j.configs.map(function (c) {
          return c.label + ' ' + c.used + '/' + c.cap;
        }).join(' · ')));
        side.textContent = '无需极化';
      } else {
        main.appendChild(el('b', overCfg.length ? 'bad' : 'ok', '需要 ' + formaNeedJoint(j)));
        main.appendChild(document.createTextNode('　' + j.configs.map(function (c) {
          return c.label + ' ' + c.used + '/' + c.cap + (c.over ? '（超 ' + c.over + '）' : '');
        }).join(' · ')));
        side.textContent = j.plan.length ? j.plan.length + ' 个槽' : '—';
        overCfg.forEach(function (c) { over += c.over; });
        if (!j.fits) pending += 1;
      }
      var fc = j.formaCounts || {};
      tot.normal += fc.normal || 0;
      tot.umbra += fc.umbra || 0;
      tot.omni += fc.omni || 0;
      line.appendChild(main); line.appendChild(side); host.appendChild(line);
    });
    var total = el('div', 'ft-row ft-total');
    ['normal', 'umbra', 'omni'].forEach(function (k) {
      var sp = el('span');
      var n = tot[k];
      if (!n) sp.classList.add('zero');
      sp.appendChild(el('b', null, String(n)));
      sp.appendChild(document.createTextNode(' 个 ' + ({ normal: 'Forma', umbra: '暗影 Forma', omni: '万能 Forma' })[k]));
      total.appendChild(sp);
    });
    var anyForma = tot.normal + tot.umbra + tot.omni > 0;
    if (over) total.appendChild(el('span', 'ft-over', '合计还差 ' + over + ' 容量' + (pending ? '（' + pending + ' 个板块改完仍超）' : '')));
    else if (anyForma) total.appendChild(el('span', 'ft-ok', '按建议极化后，三套配置都够用'));
    else total.appendChild(el('span', 'ft-ok', '三套配置的容量都够用，无需极化'));
    host.appendChild(total);
  }

  /* ---------- 交互：槽位 ---------- */
  /** 把 DOM 上的 data-ref 还原成内部引用（数字槽 / aura / ex / w:武器:序号） */
  function refOf(node) {
    var ref = node.dataset.ref;
    if (!isWeapRef(ref)) ref = (ref === 'aura' || ref === 'aura2' || ref === 'ex') ? ref : Number(ref);
    return ref;
  }
  /** 这张 mod 能不能放进这个槽位（与选择器里的池同一个判定） */
  function legalIn(ref, modName) {
    if (isWeapRef(ref)) {
      var parts = String(ref).split(':');
      var w = WMAP[parts[1]], wm = WMOD[modName];
      if (!w || !wm) return false;
      if (parts[2] === 'stance') return wm.c === 'stance' && w.s === 'melee';
      if (!modFitsWeapon(wm, w)) return false;
      if (parts[2] === 'ex') return !!wm.x;
      return wm.c !== 'stance';
    }
    var m = MOD[modName];
    if (!m) return false;
    if (ref === 'aura' || ref === 'aura2') return m.c === 'aura';
    if (ref === 'ex') return isExilus(m) && (m.c !== 'augment' || augMatch(m));
    return m.c === 'normal' || augMatch(m);
  }
  function sameDomain(a, b) {
    var wa = isWeapRef(a), wb = isWeapRef(b);
    if (wa !== wb) return false;
    if (!wa) return true;
    return String(a).split(':')[1] === String(b).split(':')[1];
  }
  /** 拖拽是否允许：同域 + 目标位置空着或能装下源 mod + （交换时）源位置能装下对方 mod */
  function canDrop(fromRef, toRef) {
    if (String(fromRef) === String(toRef)) return false;
    if (!sameDomain(fromRef, toRef)) return false;
    if (toRef === 'ex' && !S.exilus) return false;
    var src = slotOf(fromRef), dst = slotOf(toRef);
    if (!src || !dst || !src.mod) return false;
    if (!legalIn(toRef, src.mod.n)) return false;
    if (dst.mod && !legalIn(fromRef, dst.mod.n)) return false;
    return true;
  }
  /** 拖拽落位：目标空着装进去，有 mod 则交换 */
  function dragSwap(fromRef, toRef) {
    var src = slotOf(fromRef), dst = slotOf(toRef);
    var a = src.mod, b = dst.mod;
    src.mod = b;
    dst.mod = a;
    render();
  }
  var dragSrc = null;
  function clearDropMarks() {
    Array.prototype.forEach.call(document.querySelectorAll('.slot.drop-ok, .slot.drop-bad, .slot.dragging'),
      function (n) { n.classList.remove('drop-ok', 'drop-bad', 'dragging'); });
  }
  document.addEventListener('dragstart', function (ev) {
    var node = ev.target.closest ? ev.target.closest('.slot') : null;
    if (!node || !node.classList.contains('filled') || node.classList.contains('locked')) return;
    dragSrc = refOf(node);
    node.classList.add('dragging');
    try {
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', String(node.dataset.ref));
    } catch (e) { /* 老浏览器忽略 */ }
  });
  document.addEventListener('dragover', function (ev) {
    if (dragSrc === null) return;
    var node = ev.target.closest ? ev.target.closest('.slot') : null;
    if (!node) return;
    var to = refOf(node);
    if (canDrop(dragSrc, to)) {
      ev.preventDefault();
      try { ev.dataTransfer.dropEffect = 'move'; } catch (e) {}
      node.classList.add('drop-ok');
      node.classList.remove('drop-bad');
    } else {
      node.classList.add('drop-bad');
      node.classList.remove('drop-ok');
    }
  });
  document.addEventListener('dragleave', function (ev) {
    var node = ev.target.closest ? ev.target.closest('.slot') : null;
    if (node) node.classList.remove('drop-ok', 'drop-bad');
  });
  document.addEventListener('drop', function (ev) {
    if (dragSrc === null) return;
    var node = ev.target.closest ? ev.target.closest('.slot') : null;
    if (!node) { clearDropMarks(); dragSrc = null; return; }
    var to = refOf(node);
    ev.preventDefault();
    var ok = canDrop(dragSrc, to);
    var from = dragSrc;
    dragSrc = null;
    clearDropMarks();
    if (ok) dragSwap(from, to);
  });
  document.addEventListener('dragend', function () {
    dragSrc = null;
    clearDropMarks();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
    var t = ev.target;
    if (!t || !t.classList || !t.classList.contains('slot')) return;   // 内层按钮自己处理
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    ev.preventDefault();
    t.click();
  });
  document.addEventListener('click', function (ev) {
    var slotNode = ev.target.closest('.slot');
    if (!slotNode) return;
    var ref = slotNode.dataset.ref;
    if (!isWeapRef(ref)) ref = ref === 'aura' || ref === 'aura2' || ref === 'ex' ? ref : Number(ref);
    var slot = slotOf(ref);
    if (!slot) return;
    // 极性徽章里还有 <i class="pico"> 图标，点击中心时 ev.target 是图标而不是按钮，
    // 所以要用 closest 往上找 data-role，且必须保证这个角色元素属于当前槽
    var roleEl = ev.target.closest ? ev.target.closest('[data-role]') : null;
    var role = roleEl && slotNode.contains(roleEl) ? roleEl.dataset.role : '';
    if (role === 'pol') {
      cyclePolarity(ref);
      return;
    }
    if (role === 'clear') {
      clearSlot(ref);
      return;
    }
    if (role === 'arcrank-' || role === 'arcrank+') {
      var ak = ev.target.dataset.arcKey;
      var ai = parseInt(ev.target.dataset.arcIdx, 10) || 0;
      setArcRank(ak, ai, role === 'arcrank+' ? 1 : -1);
      save();
      render();
      return;
    }
    if (role === 'rank-' || role === 'rank+') {
      var mod = isWeapRef(ref) ? WMOD[slot.mod.n] : MOD[slot.mod.n];
      var r = slot.mod.rank + (role === 'rank+' ? 1 : -1);
      slot.mod.rank = Math.max(0, Math.min(mod.r, r));
      render();
      return;
    }
    // 空槽 → 选 mod；已装的槽 → 移除
    if (slot && slot.mod) clearSlot(ref);
    else if (isWeapRef(ref)) openWeaponPicker(ref);
    else openModPicker(ref);
  });
  // 乌奈鲁（Unairu）没有可装的 mod（官方数据里只有架势与专精节点用它），
  // 所以切换循环里跳过，避免"切过去只会 +25% 惩罚"
  function cyclePolarity(ref) {
    var slot = slotOf(ref);
    var i = POL_CYCLE.indexOf(slot.polarity);
    slot.polarity = POL_CYCLE[(i + 1) % POL_CYCLE.length];
    render();
  }
  /** 在弹窗里直接改当前槽位的极性（同样跳过乌奈鲁） */
  function setSlotPolarity(ref, pol) {
    var slot = slotOf(ref);
    if (!slot) return;
    slot.polarity = pol;
    render();
    if (dlg) dlg.renderer($('#dlgBody'));
  }
  function clearSlot(ref) {
    var slot = slotOf(ref);
    slot.mod = null;
    render();
  }
  /* ---------- mod 选择器 ---------- */
  var pickerState = { ref: null, query: '', kind: 'normal', pol: '' };
  function openModPicker(ref) {
    pickerState.ref = ref;
    pickerState.query = '';
    pickerState.pol = '';
    pickerState.kind = (ref === 'aura' || ref === 'aura2') ? 'aura' : (ref === 'ex' ? 'ex' : 'normal');
    pickerState.mode = 'frame';
    var titles = { aura: '选择光环 Mod', ex: '选择 Exilus 槽 MOD', normal: '选择战甲 MOD' };
    openDialog(titles[pickerState.kind], '搜索名称或属性（强度 / 范围 / 效率 / 生命…）', renderModList, { wide: true, mods: true });
  }
  /**
   * 集团卡归属：X Prime / X Umbra 与 X 共享集团卡；
   * 但「变体专属」的集团卡（owner 本身带 Prime/Umbra，例如 Excalibur Umbra 的 Warrior's Rest）
   * 只出现在同名战甲上。
   */
  function augOwner(owner, frame) {
    if (!owner || !frame) return false;
    if (owner === frame) return true;
    if (/ (Prime|Umbra)$/.test(owner)) return false;
    return frame.replace(/ (Prime|Umbra)$/, '') === owner;
  }
  function augMatch(m, frame) {
    return !!m && m.c === 'augment' && augOwner(m.o, frame || S.frame);
  }
  function modPool(kind) {
    return D.mods.filter(function (m) {
      if (m.pvp) return false;
      if (kind === 'aura') return m.c === 'aura';
      if (kind === 'ex') return isExilus(m) && (m.c !== 'augment' || augMatch(m));
      if (m.c === 'normal') return true;
      return augMatch(m);
    });
  }
  var sortMode = 'color';   // 'color' 按稀有度配色分组 | 'augment' 集团卡优先
  function cmpMod(a, b) {
    if (sortMode === 'augment') {
      var aa = a.c === 'augment' ? 0 : 1, bb = b.c === 'augment' ? 0 : 1;
      if (aa !== bb) return aa - bb;
    }
    var ta = TIER_ORDER[tierOf(a)], tb = TIER_ORDER[tierOf(b)];
    if (ta !== tb) return ta - tb;
    return label(a.n).localeCompare(label(b.n), 'zh');
  }
  function syncSortButtons() {
    var box = $('#dlgSort');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('[data-sort]'), function (b) {
      b.classList.toggle('on', b.dataset.sort === sortMode);
    });
  }
  var SEARCH_BLOB = {};
  /** 一张 mod 的全部可搜文本（名称 + 中文卡面描述/每级数值 + 词条标签） */
  function searchBlob(m) {
    if (SEARCH_BLOB[m.n]) return SEARCH_BLOB[m.n];
    var card = zhCard(m);
    var parts = [m.n, ZH[m.n] || '', label(m.n)];
    if (m.t) parts.push(m.t.join(' '));
    if (card) {
      parts.push(card.n || '');
      if (card.d) parts.push(card.d);
      if (card.s) parts.push(card.s.join(' '));
    }
    (m.s || []).forEach(function (st) {
      parts.push(st[1] || '', LABEL_CN[st[0]] || '', EXTRA_CN[st[1]] || '');
    });
    var blob = norm(parts.join(' '));
    SEARCH_BLOB[m.n] = blob;
    return blob;
  }
  /** 空格分词，每个词都要命中（名称、卡面中文、词条标签任意一处） */
  function matchQuery(m, raw) {
    var q = String(raw || '').trim().toLowerCase();
    if (!q) return true;
    var tokens = q.split(/\s+/).map(norm).filter(Boolean);
    if (!tokens.length) return true;
    var blob = searchBlob(m);
    for (var i = 0; i < tokens.length; i++) {
      if (blob.indexOf(tokens[i]) < 0) return false;
    }
    return true;
  }
  /** 弹窗顶部的「槽位极性」切换条：选中的就是当前槽位极性 */
  function renderSlotPolarity(body) {
    var ref = pickerState.ref;
    var slot = ref == null ? null : slotOf(ref);
    if (!slot) return;
    // 架势槽的极性由武器决定，不给改
    if (String(ref).split(':')[2] === 'stance') return;
    var box = el('div', 'pol-filter slot-pol-bar');
    box.appendChild(el('span', 'spb-label', '卡槽极性'));
    POL_CYCLE.forEach(function (p) {
      var on = (slot.polarity || null) === p;
      var b = el('button', 'pol-chip' + (on ? ' on' : ''));
      if (p) {
        b.appendChild(polIco(p));
        b.appendChild(document.createTextNode(E.POLARITY[p].cn));
        b.title = E.POLARITY[p].name + '（' + E.POLARITY[p].cn + '）';
      } else {
        b.appendChild(document.createTextNode('未极化'));
        b.title = '未极化槽位：mod 按原价消耗';
      }
      if (on) b.title += ' · 当前';
      b.onclick = function () { setSlotPolarity(ref, p); };
      box.appendChild(b);
    });
    body.appendChild(box);
  }
  /** 极性筛选条 */
  function renderPolFilter(body) {
    var box = el('div', 'pol-filter');
    var items = [['', '全部极性']];
    POL_ORDER.forEach(function (p) {
      if (p === 'omni') return;
      items.push([p, E.POLARITY[p].cn]);
    });
    items.forEach(function (it) {
      var b = el('button', 'pol-chip' + (pickerState.pol === it[0] ? ' on' : ''));
      if (it[0]) {
        b.appendChild(polIco(it[0]));
        b.appendChild(document.createTextNode(it[1]));
      } else {
        b.appendChild(document.createTextNode(it[1]));
      }
      b.onclick = function () {
        pickerState.pol = it[0];
        if (dlg) dlg.renderer($('#dlgBody'));
      };
      box.appendChild(b);
    });
    body.appendChild(box);
  }
  function polFilter(m) {
    return !pickerState.pol || m.p === pickerState.pol;
  }
  /** 词条三态徽标：p 已计入面板 / d 已解析但不计入 / n 未建模 */
  function modeTag(m) {
    if (!m || !(m.s || []).length) return null;
    var p = 0, d = 0, n = 0;
    (m.s || []).forEach(function (st) {
      var mode = st[4] || (st[0] ? 'p' : 'n');
      if (mode === 'p') p++; else if (mode === 'd') d++; else n++;
    });
    if (!d && !n) return null;
    var sp, txt, tip;
    if (!p) {
      txt = n && d ? '未计入面板' : '无面板效果';
      tip = '这张 MOD 的词条不落进当前面板字段（多为位移、抗性、条件触发或对敌增伤），只展示数值文本';
    } else {
      txt = '部分未计入';
      tip = '面板计入 ' + p + ' 条；另有 ' + (d + n) + ' 条只展示：条件触发、对敌增伤或暂未建模的词条';
    }
    sp = el('span', 'mtag util', txt);
    sp.title = tip;
    return sp;
  }

  function renderModList(body) {
    body.innerHTML = '';
    var pool = modPool(pickerState.kind).filter(function (m) {
      return polFilter(m) && matchQuery(m, pickerState.query);
    });
    pool.sort(cmpMod);
    var count = el('div', 'count', pool.length + ' 张');
    body.appendChild(count);
    var lg = el('div', 'tier-legend');
    [['archon', '执刑官'], ['legend', '传说 / Prime'],
     ['rare', '稀有'], ['uncommon', '罕见'], ['common', '普通']].forEach(function (t) {
      var sp = el('span');
      var dot = el('i'); dot.style.background = TIERS[t[0]].color;
      sp.appendChild(dot);
      sp.appendChild(document.createTextNode(t[1]));
      lg.appendChild(sp);
    });
    body.appendChild(lg);
    renderSlotPolarity(body);
    renderPolFilter(body);
    var list = el('div', 'mod-list');
    var current = slotOf(pickerState.ref);
    pool.forEach(function (m) {
      var row = el('div', 'mod-row');
      row.style.setProperty('--pol', polColor(m.p));
      applyTier(row, m);
      var mpol = el('span', 'mpol');
      mpol.appendChild(polIco(m.p));
      row.appendChild(mpol);
      var main = el('div', 'mmain');
      var nameRow = el('div', 'mname');
      nameRow.appendChild(document.createTextNode(label(m.n)));
      var np = modeTag(m);
      if (np) nameRow.appendChild(np);
      if (m.c === 'augment') nameRow.appendChild(el('span', 'mtag', '集团卡'));
      var tier = tierOf(m);
      if (tier === 'archon' && label(m.n).indexOf('执刑官') < 0) {
        nameRow.appendChild(el('span', 'mtag archon', '执刑官'));
      }
      if (/^Primed /.test(m.n) && !/prime/i.test(label(m.n))) {
        nameRow.appendChild(el('span', 'mtag prime', 'Prime'));
      }
      main.appendChild(nameRow);
      var eff = el('div', 'meff');
      var lines = describe(m, m.r, 1).slice(0, 2);
      if (!lines.length) lines = (m.t || []).slice(0, 2);
      lines.forEach(function (line) { eff.appendChild(el('div', null, line)); });
      main.appendChild(eff);
      row.appendChild(main);
      var right = el('div', 'mright');
      var base = m.d + m.r;
      var pol = current.polarity;
      if (pickerState.ref === 'aura' || pickerState.ref === 'aura2') {
        // 光环槽显示的是能给出多少容量
        var gain = E.auraGain(m, m.r, pol);
        var g = el('div', 'mdrain gain', '+' + gain + ' 容量');
        if (gain > base) g.classList.add('ok');
        if (gain < base) g.classList.add('bad');
        right.appendChild(g);
      } else {
        var cost = E.slotCost(m, m.r, pol);
        var c = el('div', 'mdrain', '消耗 ' + cost);
        if (cost < base) { c.classList.add('ok'); c.textContent = '消耗 ' + cost + ' ↓'; }
        if (cost > base) { c.classList.add('bad'); c.textContent = '消耗 ' + cost + ' ↑'; }
        right.appendChild(c);
      }
      right.appendChild(el('div', 'mrank', '满级 r' + m.r));
      row.appendChild(right);
      if (current.mod && current.mod.n === m.n) row.classList.add('on');
      var holder = holderOf(m.n);
      if (holder !== null && String(holder.ref) !== String(pickerState.ref)) {
        row.classList.add('used');
        var where = (holder.ref === 'aura' || holder.ref === 'aura2') ? '光环槽' : (holder.ref === 'ex' ? 'Exilus 槽' : ('槽 ' + (Number(holder.ref) + 1)));
        var tag = el('span', 'mtag used', where + ' 冲突');
        tag.title = '「' + label(m.n) + '」与已装在' + where + '的「' + label(holder.name) + '」是同一张 MOD，不能同时装';
        nameRow.appendChild(tag);
      }
      row.onclick = function () { applyMod(pickerState.ref, m); };
      list.appendChild(row);
    });
    body.appendChild(list);
  }
  var ALL_REFS = [0, 1, 2, 3, 4, 5, 6, 7, 'aura', 'aura2', 'ex'];
  /** 找出这张 mod（含同家族版本）现在装在哪个槽；返回 { ref, name } */
  function holderOf(name) {
    var key = famOf(name);
    for (var i = 0; i < ALL_REFS.length; i++) {
      var sl = slotOf(ALL_REFS[i]);
      if (sl && sl.mod && famOf(sl.mod.n) === key) return { ref: ALL_REFS[i], name: sl.mod.n };
    }
    return null;
  }
  function applyMod(ref, mod) {
    var slot = slotOf(ref);
    var sameMod = slot.mod && slot.mod.n === mod.n;
    // 同一张 mod（含 Prime / 执刑官 / 暗影 / 牺牲 / 并合 / 镀层 版本）只能装一次：装到别处就移过来
    var holder = holderOf(mod.n);
    if (holder !== null && String(holder.ref) !== String(ref)) {
      var from = slotOf(holder.ref);
      var keepRank = from.mod.rank;
      from.mod = null;
      // 同名才保留等级；换成另一版本时用该版本自己的满级
      var rank = (holder.name === mod.n && keepRank !== undefined) ? keepRank : mod.r;
      slot.mod = { n: mod.n, rank: rank };
    } else {
      slot.mod = { n: mod.n, rank: sameMod ? slot.mod.rank : mod.r };
    }
    closeDialog();
    render();
  }
  /* ---------- 战甲选择器 ---------- */
  function openFramePicker() {
    openDialog('选择战甲', '搜索战甲名称…', renderFrameList, { wide: true, isFrame: true });
  }
  function renderFrameList(body) {
    body.innerHTML = '';
    var q = pickerState.query.toLowerCase();
    var list = el('div', 'frame-list');
    D.frames
      .filter(function (f) { return !q || f.n.toLowerCase().indexOf(q) >= 0; })
      .forEach(function (f) {
        var row = el('div', 'frame-row' + (f.n === S.frame ? ' on' : ''));
        row.appendChild(el('span', 'fname', label(f.n)));
        row.appendChild(el('span', 'fstat', '生命 ' + f.h + ' · 护甲 ' + f.a + ' · 能量 ' + f.e));
        var fpol = el('span', 'fpol');
        if (f.pol.length) f.pol.forEach(function (p) { fpol.appendChild(polIco(p)); });
        else fpol.appendChild(el('span', null, '—'));
        row.appendChild(fpol);
        row.onclick = function () { switchFrame(f.n); closeDialog(); render(); };
        list.appendChild(row);
      });
    body.appendChild(list);
  }
  /* ---------- 通用弹窗 ---------- */
  var dlg = null;
  function openDialog(title, placeholder, renderer, opts) {
    opts = opts || {};
    var overlay = $('#overlay');
    overlay.hidden = false;
    $('#dlgTitle').textContent = title;
    $('#dlgBody').style.padding = '';
    var input = $('#dlgSearch');
    input.style.display = '';
    input.value = '';
    input.placeholder = placeholder;
    var _qT = null;
    input.oninput = function () {
      pickerState.query = input.value;
      if (_qT) clearTimeout(_qT);
      _qT = setTimeout(function () { _qT = null; renderer($('#dlgBody')); }, 120);
    };
    $('.dialog').classList.toggle('wide', !!opts.wide);
    var sortBox = $('#dlgSort');
    if (sortBox) {
      sortBox.hidden = !opts.mods;
      var augBtn = sortBox.querySelector('[data-sort="augment"]');
      if (augBtn) {
        augBtn.textContent = opts.arcanes ? '按名称' : '集团卡优先';
        augBtn.title = opts.arcanes ? '按名称排序' : '集团卡优先，其余按颜色';
      }
      syncSortButtons();
    }
    dlg = { renderer: renderer };
    renderer($('#dlgBody'));
    setTimeout(function () { input.focus(); }, 30);
  }
  function closeDialog() {
    $('#overlay').hidden = true;
    dlg = null;
  }
  /* ---------- 导出 ---------- */
  function slotLines(build, counts) {
    var out = [];
    (build.slots || []).forEach(function (s, i) {
      if (!s || !s.mod) return;
      var mult2 = E.setMult(s.mod.mod, counts || {});
      out.push('  槽' + (i + 1) + ': ' + dual(s.mod.mod.n) + ' r' + s.mod.rank +
        ' → ' + describe(s.mod.mod, s.mod.rank, mult2).join(' / ') +
        (mult2 > 1 ? '（套装 ×' + (Math.round(mult2 * 100) / 100) + '）' : ''));
    });
    return out;
  }
  var DMG_CN = { impact: '冲击', puncture: '穿刺', slash: '切割' };
  var ELEM_CN = { heat: '火焰', cold: '冰冻', electricity: '电击', toxin: '毒素',
    blast: '爆炸', radiation: '辐射', magnetic: '磁力', viral: '病毒', corrosive: '腐蚀', gas: '毒气' };
  function weaponBlock(name, label2) {
    if (!name || !WMAP[name]) return '【' + label2 + '】无';
    var w = WMAP[name];
    var build = weapBuild(name);
    var panel = applyArcane(WE.computePanel(w, build.slots, { str: (lastInfo && lastInfo.panel ? lastInfo.panel.str : 100), arcStats: arcStatsFor(name), bonus: shardWeaponBonus((WMAP[name] || {}).s, { energy: frameEnergyNow() }) }), arcEntries(name), 'weapon');
    var cap = WE.capacity(build);
    var uRaw = WE.used(build);
    var used = (uRaw && uRaw.used != null) ? uRaw.used : uRaw;
    var plan = WE.formaPlan(build);
    var lines = [];
    var kind = CAT_CN[w.cat] || w.cat || slotName(w.s);
    lines.push('【' + label2 + '】' + label(name) + '（' + kind + '）');
    var dmg = [];
    ['impact', 'puncture', 'slash'].forEach(function (k) {
      if (panel.dmg && panel.dmg[k]) dmg.push(DMG_CN[k] + ' ' + (Math.round(panel.dmg[k] * 100) / 100));
    });
    Object.keys(panel.dmg || {}).forEach(function (k) {
      if (['impact', 'puncture', 'slash', 'total'].indexOf(k) >= 0) return;
      dmg.push((ELEM_CN[k] || k) + ' ' + (Math.round(panel.dmg[k] * 100) / 100));
    });
    lines.push('  面板：' + dmg.join(' / ') + '；总伤害 ' + (Math.round((panel.total || 0) * 100) / 100) +
      '；暴击 ' + (Math.round(panel.cc * 100) / 100) + '% ×' + panel.cd +
      '；触发 ' + (Math.round(panel.sc * 100) / 100) + '%；多重 ' + panel.ms +
      '；攻速 ' + panel.fr);
    lines.push('  容量：' + used + ' / ' + cap.total +
      (used > cap.total ? '（超出 ' + (used - cap.total) + '，需要 ' + formaNeedText(plan) + '）' : '（容量充足）'));
    lines = lines.concat(slotLines(build, panel.setCounts));
    if (build.stance && build.stance.mod) {
      lines.push('  架势: ' + dual(build.stance.mod.mod.n) + ' r' + build.stance.mod.rank);
    }
    if (build.exilus && build.exilus.mod) {
      lines.push('  功能槽: ' + dual(build.exilus.mod.mod.n) + ' r' + build.exilus.mod.rank);
    }
    if (panel.sets && panel.sets.length) {
      panel.sets.forEach(function (t) { lines.push('  联动: ' + t); });
    }
    return lines.join('\n');
  }
  function formaNeedText(plan) {
    if (!plan || !plan.plan) return '';
    var out = [];
    if (plan.formaCounts.normal) out.push(plan.formaCounts.normal + ' 个 Forma');
    if (plan.formaCounts.umbra) out.push(plan.formaCounts.umbra + ' 个暗影 Forma');
    if (plan.formaCounts.omni) out.push(plan.formaCounts.omni + ' 个万能 Forma');
    return out.join(' + ');
  }
  function openExport() {
    var info = lastInfo;
    var plan = E.formaPlan(info.build);
    var text = E.exportText(info.build, FRAMES[S.frame], info.panel, plan, label);
    var modLines = slotLines(info.build, info.panel.setCounts);
    if (info.build.aura.mod) {
      modLines.push('  光环: ' + dual(info.build.aura.mod.mod.n) + ' r' + info.build.aura.mod.rank +
        ' → ' + describe(info.build.aura.mod.mod, info.build.aura.mod.rank).join(' / '));
    }
    var parts = [];
    parts.push('战甲配置：' + (CFG_NAMES[cfgOf('frame')] || '配置一'));
    parts.push('');
    parts.push('=== 战甲 ===');
    parts.push(text.trim());
    if (modLines.length) parts.push('MOD 明细：\n' + modLines.join('\n'));
    var exNames = exaltNames();
    if (exNames.length) parts.push(weaponBlock(S.weapTab, '显赫武器'));
    parts.push(weaponBlock(S.weapons.primary, '主武器'));
    parts.push(weaponBlock(S.weapons.secondary, '副武器'));
    parts.push(weaponBlock(S.weapons.melee, '近战'));
    var full = parts.join('\n\n') +
      '\n\n（用这份文本让外部 AI 分析整套配卡、容量与极化是否合理）';
    $('#dlgTitle').textContent = '导出配卡';
    $('#dlgSearch').style.display = 'none';
    $('#dlgBody').innerHTML = '';
    var ta = el('textarea', 'export-box');
    ta.value = full;
    ta.readOnly = true;
    $('#dlgBody').appendChild(ta);
    var btns = el('div', 'export-btns');
    var copy = el('button', 'btn primary', '复制到剪贴板');
    copy.onclick = function () {
      ta.select();
      navigator.clipboard ? navigator.clipboard.writeText(full) : document.execCommand('copy');
      copy.textContent = '已复制 ✓';
      setTimeout(function () { copy.textContent = '复制到剪贴板'; }, 1500);
    };
    btns.appendChild(copy);
    var img = el('button', 'btn', '下载长图');
    img.onclick = function () {
      try { downloadLongImage(); } catch (e) { window.__imgErr = e && (e.stack || e.message); }
    };
    btns.appendChild(img);
    var link = el('button', 'btn ghost', '复制分享链接');
    link.title = '把整套配卡编码进链接，打开即可还原（含 MOD 等级、极性、赋能、源力石）';
    link.onclick = function () {
      var u;
      try {
        u = shareUrl();
      } catch (e) {
        window.__linkErr = e && (e.stack || e.message);
        link.textContent = '生成失败：' + (e && e.message);
        return;
      }
      if (navigator.clipboard) navigator.clipboard.writeText(u);
      ta.value = u;
      link.textContent = '链接已生成 ✓（已填入上方）';
    };
    btns.appendChild(link);
    $('#dlgBody').appendChild(btns);
    $('#overlay').hidden = false;
  }

  /* ---------- 导出增强：分享链接 / 长图 ---------- */

  // 紧凑序列化：只存「名字 + 等级」，其余从数据表还原
  function shareState() {
    var pair = function (m) { return m && m.n ? [m.n, m.rank] : 0; };
    var o = {
      v: 1,
      f: S.frame,
      r: S.reactor ? 1 : 0,
      x: S.exilus ? 1 : 0,
      c: cfgOf('frame'),
      s: S.slots.map(function (x) { return pair(x.mod); }),
      p: S.slots.map(function (x) { return x.polarity || 0; }),
      a: pair(S.aura.mod),
      a2: S.aura2 ? pair(S.aura2.mod) : 0,
      e: S.ex ? pair(S.ex.mod) : 0,
      ar: (S.arc.frame || []).map(function (n, i) {
        return [n, (S.arcR.frame || [])[i] || ((ARC[n] || {}).r || 5)];
      }),
      sh: (S.shard || []).map(function (x) { return x ? [x.c, x.o, x.tau ? 1 : 0] : 0; }),
      w: {},
      W: {}
    };
    ['primary', 'secondary', 'melee', 'companion', 'compweapon', 'archwing', 'archgun', 'archmelee'].forEach(function (k) {
      var name = S.weapons[k];
      if (!name) return;
      var st = weapState(name);
      o.w[k] = name;
      o.W[k] = {
        s: (st.slots || []).map(function (x) { return pair(x.mod); }),
        t: st.stance ? pair(st.stance.mod) : 0,
        e: st.exu ? pair(st.exu.mod) : 0,
        ar: (S.arc[name] || []).map(function (n, i) {
          return [n, (S.arcR[name] || [])[i] || ((ARC[n] || {}).r || 5)];
        })
      };
    });
    var json = JSON.stringify(o);
    return btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function shareUrl() {
    return location.href.split('#')[0] + '#b=' + shareState();
  }

  function decodeState(str) {
    var b = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    return JSON.parse(decodeURIComponent(escape(atob(b))));
  }

  function loadFromHash() {
    var m = /#b=([A-Za-z0-9_-]+)/.exec(location.hash || '');
    if (!m) return false;
    var o;
    try { o = decodeState(m[1]); } catch (e) { return false; }
    if (!o || o.v !== 1 || !FRAMES[o.f]) return false;
    var flat = function (pair) {
      if (!pair || !pair.length) return null;
      if (!MOD[pair[0]] && !WMOD[pair[0]]) return null;
      return { n: pair[0], rank: pair[1] | 0 };
    };
    var setArc = function (key, list) {
      S.arc[key] = [];
      S.arcR[key] = [];
      (list || []).forEach(function (pair) {
        if (!pair || !ARC[pair[0]]) return;
        S.arc[key].push(pair[0]);
        S.arcR[key].push(pair[1] || ARC[pair[0]].r || 5);
      });
    };

    freshBuild(o.f);
    S.reactor = !!o.r;
    S.exilus = !!o.x;
    S.aura2 = { polarity: (FRAMES[o.f] || {}).aura || null, mod: null };
    S.arc = {};
    S.arcR = {};
    S.shard = [null, null, null, null, null];
    S.weapons = {
      primary: null, secondary: null, melee: null, companion: null,
      compweapon: null, archwing: null, archgun: null, archmelee: null
    };
    S.weap = {};

    (o.p || []).forEach(function (pol, i) { if (S.slots[i]) S.slots[i].polarity = pol || null; });
    (o.s || []).forEach(function (pair, i) {
      var mm = flat(pair);
      if (mm && S.slots[i]) S.slots[i].mod = mm;
    });
    S.aura.mod = flat(o.a);
    if (S.aura2) S.aura2.mod = flat(o.a2);
    S.ex.mod = flat(o.e);
    setArc('frame', o.ar);
    (o.sh || []).forEach(function (x, i) {
      if (x) S.shard[i] = { c: x[0], o: x[1], tau: !!x[2] };
    });
    Object.keys(o.w || {}).forEach(function (k) {
      var name = o.w[k];
      if (!WMAP[name] || !(k in S.weapons)) return;
      S.weapons[k] = name;
      var src = (o.W || {})[k] || {};
      var st = weapState(name);
      (src.s || []).forEach(function (pair, i) {
        var mm = flat(pair);
        if (mm && st.slots[i]) st.slots[i].mod = mm;
      });
      if (st.stance) st.stance.mod = flat(src.t);
      if (st.exu) st.exu.mod = flat(src.e);
      setArc(name, src.ar);
    });
    S.cfg = { frame: o.c || 0 };
    S.frameCfg = [null, null, null];
    history.replaceState(null, '', location.pathname + location.search);
    save();
    render();
    return true;
  }

  // 长图：把整套配卡画到 canvas 再下载
  function downloadLongImage() {
    var W = 1240, pad = 44;
    var rows = [];
    var info = lastInfo;
    var fname = S.frame;
    var plan = E.formaPlan(engineBuild());
    var cap = { used: plan.used, total: plan.capacity.total };

    var date = new Date();
    var stamp = date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) + '-' +
      ('0' + date.getDate()).slice(-2) + ' ' + ('0' + date.getHours()).slice(-2) + ':' +
      ('0' + date.getMinutes()).slice(-2);

    var stats = [
      ['生命', info.panel.hp], ['护盾', info.panel.shield], ['护甲', info.panel.armor],
      ['能量', info.panel.energy], ['护甲减伤', info.panel.dr + '%'],
      ['技能强度', info.panel.str + '%'], ['技能持续', info.panel.dur + '%'],
      ['技能范围', info.panel.rng + '%'], ['技能效率', info.panel.eff + '%'],
      ['技能耗能', '×' + info.panel.costFactor], ['冲刺速度', info.panel.sprint]
    ];

    var cards = [];
    var pickPair = function (slotObj, label) {
      if (!slotObj || !slotObj.mod) return;
      var mm = MOD[slotObj.mod.n] || WMOD[slotObj.mod.n];
      if (mm) cards.push({ slot: label, mod: mm, rank: slotObj.mod.rank });
    };
    (S.slots || []).forEach(function (sl, i) { pickPair(sl, '槽 ' + (i + 1)); });
    pickPair(S.aura, '光环');
    pickPair(S.aura2, '光环 2');
    pickPair(S.ex, 'Exilus');

    var weapLines = [];
    var names = exaltNames();
    if (names.length) weapLines.push(['显赫武器 · ' + S.weapTab, S.weapTab]);
    ['primary', 'secondary', 'melee', 'companion', 'compweapon', 'archwing', 'archgun', 'archmelee'].forEach(function (k) {
      if (S.weapons[k]) weapLines.push([GEAR_CN[k] || k, S.weapons[k]]);
    });

    var cardH = 108, cardW = (W - pad * 2 - 24) / 2;
    var cardRows = Math.ceil(cards.length / 2);
    var size = 0;
    size += 150;                       // 头部
    size += 40 + Math.ceil(stats.length / 3) * 34;  // 面板
    size += 30 + Math.max(1, cardRows) * (cardH + 12);  // 卡牌
    size += 34 + weapLines.length * 96 + 40;       // 武器
    size += 70;                        // 页脚

    var cv = document.createElement('canvas');
    cv.width = W; cv.height = size;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#0b1118');
    g.addColorStop(1, '#070a0f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, size);
    ctx.strokeStyle = 'rgba(201,169,97,.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 14, W - 28, size - 28);

    var y = 56;
    ctx.fillStyle = '#c9a961';
    ctx.font = '600 30px "Microsoft YaHei", sans-serif';
    ctx.fillText('WARFRAME', pad, y);
    var brandW = ctx.measureText('WARFRAME').width;
    ctx.fillStyle = '#7d8a99';
    ctx.font = '400 17px "Microsoft YaHei", sans-serif';
    ctx.fillText('MOD 配置 · ' + (CFG_NAMES[cfgOf('frame')] || '配置一'), pad + brandW + 18, y - 2);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#5d6874';
    ctx.font = '400 15px "Microsoft YaHei", sans-serif';
    ctx.fillText(stamp, W - pad, y - 2);
    ctx.textAlign = 'left';

    y += 44;
    ctx.fillStyle = '#e9eef7';
    ctx.font = '600 40px "Microsoft YaHei", sans-serif';
    var nameW = ctx.measureText(fname).width;
    ctx.fillText(fname, pad, y + 20);
    ctx.fillStyle = '#98a4b2';
    ctx.font = '400 18px "Microsoft YaHei", sans-serif';
    var capTxt = '容量 ' + cap.used + ' / ' + cap.total + (cap.used > cap.total ? '（超出 ' + (cap.used - cap.total) + '）' : '');
    ctx.fillText(capTxt, pad + nameW + 26, y + 18);

    y += 46;
    ctx.strokeStyle = 'rgba(201,169,97,.22)';
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();

    y += 26;
    ctx.fillStyle = '#8d99a6';
    ctx.font = '400 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('战甲面板', pad, y);
    y += 14;
    var colW = (W - pad * 2 - 24) / 3;
    stats.forEach(function (it, i) {
      var cx = pad + (i % 3) * (colW + 12);
      var cy = y + Math.floor(i / 3) * 34 + 20;
      ctx.fillStyle = '#6f7b88';
      ctx.font = '400 15px "Microsoft YaHei", sans-serif';
      ctx.fillText(it[0], cx, cy);
      ctx.fillStyle = '#dbe3ec';
      ctx.font = '600 22px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(it[1]), cx + colW - 6, cy);
      ctx.textAlign = 'left';
    });
    y += Math.ceil(stats.length / 3) * 34 + 26;

    // MOD 卡
    cards.forEach(function (c, i) {
      var cx = pad + (i % 2) * (cardW + 24);
      var cy = y + Math.floor(i / 2) * (cardH + 12);
      var tier = TIERS[tierOf(c.mod)] || TIERS.common;
      ctx.fillStyle = 'rgba(20,26,34,.92)';
      ctx.strokeStyle = hexA(tier.color, 0.5);
      ctx.lineWidth = 1.5;
      if (ctx.roundRect) {
        ctx.beginPath(); ctx.roundRect(cx, cy, cardW, cardH, 8); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillRect(cx, cy, cardW, cardH); ctx.strokeRect(cx, cy, cardW, cardH);
      }
      ctx.fillStyle = tier.color;
      ctx.font = '600 19px "Microsoft YaHei", sans-serif';
      var nm = label(c.mod.n);
      ctx.fillText(nm.length > 16 ? nm.slice(0, 15) + '…' : nm, cx + 14, cy + 28);
      ctx.fillStyle = '#8d99a6';
      ctx.font = '400 13px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(c.slot + ' · r' + c.rank, cx + cardW - 14, cy + 27);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#c9d3de';
      ctx.font = '400 14px "Microsoft YaHei", sans-serif';
      describe(c.mod, c.rank, E.setMult(c.mod, info.panel.setCounts || {})).slice(0, 3).forEach(function (ln, k) {
        var t = noHint(ln);
        ctx.fillText(t.length > 34 ? t.slice(0, 33) + '…' : t, cx + 14, cy + 52 + k * 20);
      });
      var cost = E.slotCost(c.mod, c.rank, null);
      ctx.fillStyle = '#c9a961';
      ctx.font = '600 15px "Microsoft YaHei", sans-serif';
      ctx.fillText('消耗 ' + cost, cx + 14, cy + cardH - 12);
    });
    y += Math.max(1, cardRows) * (cardH + 12) + 12;

    // 武器
    ctx.fillStyle = '#8d99a6';
    ctx.font = '400 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('武器与同伴', pad, y + 6);
    y += 22;
    weapLines.forEach(function (it) {
      var nm = it[1];
      var w = WMAP[nm];
      if (!w) return;
      var b = weapBuild(nm);
      var wp = WE.formaPlan(b);
      var c2 = { used: wp.used, total: wp.capacity.total };
      ctx.fillStyle = '#e9eef7';
      ctx.font = '600 19px "Microsoft YaHei", sans-serif';
      ctx.fillText(it[0] + '：' + label(nm), pad, y + 24);
      ctx.fillStyle = '#98a4b2';
      ctx.font = '400 15px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(c2.used + ' / ' + c2.total, W - pad, y + 24);
      ctx.textAlign = 'left';
      var st = weapState(nm);
      var mods = [];
      (st.slots || []).forEach(function (sl) {
        if (sl.mod) mods.push(label(sl.mod.n) + (sl.mod.rank ? ' r' + sl.mod.rank : ''));
      });
      if (st.stance && st.stance.mod) mods.push('架势 ' + label(st.stance.mod.n));
      if (st.exu && st.exu.mod) mods.push('功能 ' + label(st.exu.mod.mod.n));
      mods.forEach(function (ln, k) {
        ctx.fillStyle = '#aeb9c6';
        ctx.font = '400 14px "Microsoft YaHei", sans-serif';
        ctx.fillText(ln, pad + 22, y + 50 + k * 19);
      });
      y += 40 + Math.max(1, mods.length) * 19 + 14;
    });

    y += 16;
    ctx.strokeStyle = 'rgba(201,169,97,.18)';
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    ctx.fillStyle = '#55606c';
    ctx.font = '400 13px "Microsoft YaHei", sans-serif';
    ctx.fillText('数据：DE 官方导出 + 官方 wiki · 计算规则见 RULES.md', pad, y + 26);

    var a = document.createElement('a');
    a.download = 'warframe-mod-' + S.frame.replace(/\s+/g, '') + '-' + stamp.replace(/[: ]/g, '') + '.png';
    a.href = cv.toDataURL('image/png');
    a.click();
  }

  /* ---------- 显赫武器 ---------- */

  var WLABEL_CN = {
    dmg: '伤害', crit: '暴击几率', critdmg: '暴击伤害', status: '触发几率',
    ms: '多重射击', firerate: '射速', atkspd: '攻击速度', mag: '弹匣容量',
    reload: '装填速度', punch: '穿透', range: '范围', combo: '连击时间',
    projspeed: '投射物速度',
    dmg_impact: '冲击', dmg_puncture: '穿刺', dmg_slash: '切割',
    dmg_heat: '火焰', dmg_cold: '冰冻', dmg_electricity: '电击', dmg_toxin: '毒素',
    dmg_blast: '爆炸', dmg_radiation: '辐射', dmg_gas: '毒气',
    dmg_magnetic: '磁力', dmg_corrosive: '腐蚀', dmg_viral: '病毒'
  };
  var WFAM_CN = { melee: '近战', primary: '主武器', secondary: '副武器' };
  var WSTORE_CAT = { melee: '近战', primary: '主武器', secondary: '副武器' };
  function describeWeapon(mod, rank, mult) {
    var m = mult || 1;
    var card = zhCard(mod);
    if (card && card.s && card.s.length) {
      var idx = Math.min(Math.max(rank | 0, 0), card.s.length - 1);
      var lines = (card.s[idx] || []).map(function (line) { return scaleNums(line, m); });
      if (lines.length) return lines;
    }
    var out = [];
    (mod.s || []).forEach(function (st) {
      if (!st[0] || !st[3] || !st[3].length) return;
      var v = Math.round(E.statValue(st, rank) * 10) / 10;
      out.push((v > 0 ? '+' : '') + v + (st[2] || '') + ' ' + (WLABEL_CN[st[0]] || st[1]));
    });
    if (!out.length) out = (mod.t || []).slice(0, 2);
    return out;
  }
  /** 近战型武器：真近战 / 兽类利爪 / 固定架势的显赫利爪（薇娜丽的利爪） */
  function isMeleeLike(w) { return !!w && (w.s === 'melee' || w.n === '利爪' || !!w.fx); }
  function weapBuild(name) {
    var st = weapState(name);
    var pick = function (slot) {
      return slot && slot.mod && WMOD[slot.mod.n]
        ? { mod: WMOD[slot.mod.n], rank: slot.mod.rank }
        : null;
    };
    var w = WMAP[name] || {};
    var melee = isMeleeLike(w);
    var gain = 0;
    if (melee) {
      if (w.fx) {
        gain = WE.STANCE_GAIN * 2;      // 固定架势（显赫近战 / 薇娜丽的利爪）：恒与槽位匹配 → +10
      } else if (w.gear || w.unit) {
        // 常规近战 / 兽类利爪：架势（姿态）MOD 满级 +5，极性匹配翻倍 → +10
        var sm = st.stance && st.stance.mod ? WMOD[st.stance.mod.n] : null;
        // 没装架势 MOD 就没有额外容量；装了且极性匹配才翻倍
        if (!sm) gain = 0;
        else gain = (sm.p && st.stance.polarity && st.stance.polarity === sm.p) ? WE.STANCE_GAIN * 2 : WE.STANCE_GAIN;
      } else {
        gain = WE.STANCE_GAIN * 2;      // 显赫武器的架势由官方数据固定，恒为匹配
      }
    }
    return {
      // 显赫武器自带奥罗金催化剂，恒为已装
      catalyst: w.gear ? !!st.catalyst : true,
      hasStance: melee,
      stanceGain: gain,
      exilus: st.exu ? { polarity: st.exu.polarity, mod: pick(st.exu) } : null,
      slots: st.slots.map(function (sl) { return { polarity: sl.polarity, mod: pick(sl) }; })
    };
  }
  /** 同一把武器里，同一张 mod（含各版本）只能装一次；返回 { index, name } */
  var WEAPON_KEYS = ['primary', 'secondary', 'melee', 'companion', 'compweapon', 'archwing', 'archgun', 'archmelee'];
  /** 武器名 → 装备栏位 key（用于「已装在哪）提示 */ 
  function weaponKeyOf(name) {
    for (var k = 0; k < WEAPON_KEYS.length; k++) {
      if (S.weapons[WEAPON_KEYS[k]] === name) return WEAPON_KEYS[k];
    }
    return null;
  }
  /**
   * 同一张 MOD 的持有者（官方规则：同一套配装里一张 MOD 只能装一次）。
   * 先查本武器各槽（含功能槽），再查其它已装备武器；返回 { index, name, weapon }，
   * weapon 存在且不等于当前武器即跨武器重复。
   */
  function weaponHolder(name, modName) {
    var key = famOf(modName);
    function inWeapon(wn) {
      var st = S.weap[wn];
      if (!st || !Array.isArray(st.slots)) return null;
      for (var i = 0; i < st.slots.length; i++) {
        if (st.slots[i].mod && famOf(st.slots[i].mod.n) === key) return { index: i, name: st.slots[i].mod.n, weapon: wn };
      }
      if (st.exu && st.exu.mod && famOf(st.exu.mod.n) === key) return { index: 'ex', name: st.exu.mod.n, weapon: wn };
      return null;
    }
    var hit = inWeapon(name);
    if (hit) return hit;
    for (var k = 0; k < WEAPON_KEYS.length; k++) {
      var other = S.weapons[WEAPON_KEYS[k]];
      if (!other || other === name) continue;
      hit = inWeapon(other);
      if (hit) return hit;
    }
    return null;
  }
  function makeWeaponSlot(ref, slot, kindLabel, locked, polLocked) {
    var node = el('div', 'slot' + (slot.mod ? ' filled' : ' empty') + (locked ? ' locked' : ''));
    node.dataset.ref = ref;
    if (slot.mod && !locked) node.draggable = true;
    var pol = slot.polarity;
    node.style.setProperty('--pol', polColor(pol));
    node.style.setProperty('--pol-soft', pol ? polColor(pol) : '#3a424b');
    var badge = el('button', 'slot-pol' + (pol ? '' : ' none'));
    badge.appendChild(polIco(pol));
    badge.title = (pol ? E.POLARITY[pol].name + '（' + E.POLARITY[pol].cn + '）' : '未极化') +
      (locked ? ' · 架势槽固定，不可极化'
        : (polLocked ? ' · 架势极性由武器决定，不可用 Forma 修改' : ' · 点击切换极性（消耗 1 个 Forma）'));
    if (locked || polLocked) badge.disabled = true;
    else badge.dataset.role = 'pol';
    node.appendChild(badge);
    if (locked) {
      var wname = String(ref).split(':')[1];
      var stnWeapon = WMAP[wname] || {};
      var stanceName = slot.stn ? (slot.stn === stnWeapon.n ? label(slot.stn) : slot.stn) : '固定架势';
      var lt = el('div', 'slot-body');
      lt.appendChild(el('div', 'slot-name', stanceName));
      var le = el('div', 'slot-eff');
      le.appendChild(el('div', null, '架势固定，不可更换'));
      lt.appendChild(le);
      node.appendChild(lt);
      var lf = el('div', 'slot-foot');
      var gain = el('span', 'cost gain', '+' + (WE.STANCE_GAIN * 2) + ' 容量');
      gain.title = '满级架势 +' + WE.STANCE_GAIN + ' 容量，极性匹配翻倍（+10）；固定架势（显赫武器 / 薇娜丽的利爪）由官方数据给出，恒为匹配';
      lf.appendChild(gain);
      node.appendChild(lf);
      node.title = '该武器的架势由官方数据固定（不可更换、不可用架势 Forma 改极性）';
      return node;
    }
    if (slot.mod && WMOD[slot.mod.n]) {
      var mod = WMOD[slot.mod.n];
      var rank = Math.min(slot.mod.rank, mod.r);
      var rel = E.polRelation(mod, pol);
      if (rel === 'match') node.classList.add('match');
      if (rel === 'penalty') node.classList.add('penalty');
      applyTier(node, mod);
      var body = el('div', 'slot-body');
      body.appendChild(el('div', 'slot-name', label(mod.n)));
      var eff = el('div', 'slot-eff');
      describeWeapon(mod, rank).slice(0, 3).forEach(function (line) {
        eff.appendChild(el('div', null, line));
      });
      body.appendChild(eff);
      node.appendChild(body);
      var foot = el('div', 'slot-foot');
      var drain = E.modDrain(mod, rank);
      var isStance = String(ref).split(':')[2] === 'stance';
      if (isStance) {
        var srel = E.polRelation(mod, pol);
        var sgain = srel === 'match' ? WE.STANCE_GAIN * 2 : WE.STANCE_GAIN;
        var sg = el('span', 'cost gain', '+' + sgain);
        if (srel === 'match') sg.classList.add('doubled');
        sg.title = srel === 'match'
          ? '架势极性匹配：容量 +' + WE.STANCE_GAIN + ' → 翻倍 +' + sgain
          : '架势极性不匹配：容量 +' + sgain + '（匹配可翻倍到 +' + WE.STANCE_GAIN * 2 + '）';
        foot.appendChild(sg);
        var stRank = el('span', 'rank');
        var stMinus = el('button', 'rk', '−'); stMinus.dataset.role = 'rank-';
        var stRv = el('span', 'rv', 'r' + rank);
        var stPlus = el('button', 'rk', '+'); stPlus.dataset.role = 'rank+';
        if (rank <= 0) stMinus.disabled = true;
        if (rank >= mod.r) stPlus.disabled = true;
        stRank.appendChild(stMinus); stRank.appendChild(stRv); stRank.appendChild(stPlus);
        foot.appendChild(stRank);
        node.appendChild(foot);
        node.title = '架势 MOD：给配卡加容量，不消耗容量 · 点击移除';
        return node;
      }
      var cost = E.slotCost(mod, rank, pol);
      var d = el('span', 'cost', String(cost));
      if (rel === 'match') d.classList.add('halved');
      if (rel === 'penalty') d.classList.add('penalized');
      d.title = rel === 'match' ? '极性匹配：消耗减半（' + drain + ' → ' + cost + '）'
        : (rel === 'penalty' ? '极性不匹配：消耗 +25%（' + drain + ' → ' + cost + '）' : '消耗 ' + cost);
      foot.appendChild(d);
      var rankBox = el('span', 'rank');
      var minus = el('button', 'rk', '−'); minus.dataset.role = 'rank-';
      var rv = el('span', 'rv', 'r' + rank);
      var plus = el('button', 'rk', '+'); plus.dataset.role = 'rank+';
      if (rank <= 0) minus.disabled = true;
      if (rank >= mod.r) plus.disabled = true;
      rankBox.appendChild(minus); rankBox.appendChild(rv); rankBox.appendChild(plus);
      foot.appendChild(rankBox);
      node.appendChild(foot);
      node.title = '点击移除 · 右上角图标切换极性 · 底部 +/− 调等级';
    } else {
      var empty = el('div', 'slot-empty');
      empty.appendChild(el('div', 'plus', '+'));
      empty.appendChild(el('div', null, kindLabel));
      node.appendChild(empty);
    }
    return node;
  }
  /* ---------- 技能面板 ---------- */
  function powerStats(ability, panel) {
    return E.computeAbilities([ability], panel)[0];
  }
  /* 技能：被动 + 1/2/3/4 五列 */
  function abilityCell(opts) {
    var cell = el('div', 'abcell');
    var h = el('div', 'abcell-h');
    if (opts.key != null) h.appendChild(el('span', 'ab-key', String(opts.key)));
    h.appendChild(el('b', null, opts.name));
    cell.appendChild(h);
    if (opts.cost != null) {
      var cost = el('div', 'ab-cost');
      cost.appendChild(document.createTextNode('能量 '));
      var cb = el('b', null, String(opts.cost));
      if (opts.costBase != null && opts.cost < opts.costBase) cb.classList.add('cut');
      if (opts.costBase != null) cost.title = '满级面板耗能 ' + opts.cost + '（基础 ' + opts.costBase + '）';
      cost.appendChild(cb);
      if (opts.drain != null) {
        var dr = el('span', 'ab-drain');
        dr.appendChild(document.createTextNode(' · '));
        var db = el('b', null, String(opts.drain));
        if (opts.drain < opts.drainBase) db.classList.add('cut');
        dr.appendChild(db);
        dr.appendChild(document.createTextNode('/秒'));
        dr.title = '持续型技能每秒消耗能量：基础 ' + opts.drainBase + ' × 效率系数 × (100 / 持续%)';
        cost.appendChild(dr);
      }
      cell.appendChild(cost);
    }
    if (opts.desc) cell.appendChild(el('div', 'ab-d', opts.desc));
    (opts.lines || []).forEach(function (line) {
      var row = el('div', 'abcell-row');
      row.appendChild(el('span', 'abcell-lb', line.label));
      var vs = el('span', 'abcell-vs');
      if (line.changed) {
        // 战甲/武器统一按 30 级 + 满级 MOD：只显示加成后的满级数值，原值放进悬停提示
        var nb = numOf(line.base), nn = numOf(line.now);
        var up = (nn == null || nb == null) ? true : nn >= nb;
        vs.appendChild(el('span', 'ab-gn ' + (up ? 'up' : 'down'), noHint(line.now)));
        var pd = pctDelta(line.base, line.now);
        if (pd) vs.appendChild(el('span', 'abcell-d ' + (up ? 'up' : 'down'), pd));
      } else {
        vs.appendChild(el('span', 'ab-gn', noHint(line.base)));
      }
      row.appendChild(vs);
      if (line.full) {
        row.title = (line.changed ? '原值 ' + noHint(line.base) + ' · 当前 ' + noHint(line.now) + '\n' : '') +
          line.full + (line.fullNow ? '  →  ' + line.fullNow : '');
      }
      cell.appendChild(row);
    });
    if (opts.augments && opts.augments.length) {
      cell.appendChild(el('div', 'ab-aug', '集团卡：' + opts.augments.map(label).join(' · ')));
    }
    return cell;
  }
  /* ---------- 技能：左侧图标 + 点击查看数值 ---------- */
  var AB_SEL = -1, AB_ENTRIES = [], LAST_PANEL = null;
  function abilityEntries(panel) {
    var baseFrame = String(S.frame).replace(/ (Prime|Umbra)$/, '');
    var list = POWERS[S.frame] || POWERS[baseFrame] || null;
    var pvFrame = PASV[S.frame] || PASV[baseFrame] || null;
    var pv = pvFrame || ((window.WF_PASSIVE_FILL || {})[S.frame] ? { d: window.WF_PASSIVE_FILL[S.frame] } : null);
    var out = [{
      key: null, icon: '◇', name: '被动',
      desc: pv ? pv.d : '这个战甲暂时没有被动技能数据。', lines: []
    }];
    if (!list) {
      for (var pi = 1; pi <= 4; pi++) {
        out.push({ key: pi, icon: String(pi), name: '技能 ' + pi, desc: '这个战甲的技能数据暂时缺失（wiki 还没有条目）。', lines: [] });
      }
      return out;
    }
    var zhList = PZ[S.frame] || PZ[baseFrame] || [];
    (list || []).forEach(function (raw, idx) {
      var a = powerStats(raw, panel);
      var z = zhList[idx];
      var lines = [];
      if (a.groups && a.groups.length) {
        a.groups.forEach(function (g) {
          g.rows.forEach(function (r) {
            lines.push({ label: cnHint(r.label || '') || g.label, base: r.base, now: r.now, changed: r.changed, full: r.full, fullNow: r.fullNow });
          });
        });
      }
      (a.misc || []).forEach(function (line) {
        var hh = E.splitHint(line);
        var val = noHint(hh.value);
        var lb = cnHint(hh.hint || '');
        if (!hh.hint && /[A-Za-z]{2,}/.test(val) && !/\d/.test(val)) {
          lb = cnHint(val);
          if (!lb) return;
          val = '';
        }
        if (!lb || !/\d/.test(val)) return;
        lines.push({ label: lb, base: val, now: val, changed: false, full: line });
      });
      // 双形态战甲（Sirius & Orion）：图标只留技能名，形态在详情标题里标出
      out.push({
        key: a.key || (idx + 1),
        icon: String(a.key || (idx + 1)),
        form: raw.form || '',
        name: (z && z.n) || label(a.name),
        cost: a.cost, costBase: a.costBase,
        drain: a.drain, drainBase: a.drainBase,
        desc: (z && z.d) || a.d,
        lines: lines.slice(0, 10),
        augments: a.augments
      });
    });
    return out;
  }
  function renderAbilities(panel) {
    if (panel) LAST_PANEL = panel;
    var host = $('#abilityIcons');
    if (!host) return;
    AB_ENTRIES = abilityEntries(LAST_PANEL);
    if (AB_SEL >= AB_ENTRIES.length) AB_SEL = 0;
    host.innerHTML = '';
    AB_ENTRIES.forEach(function (e, i) {
      var b = el('button', 'wf-skill' + (i === AB_SEL ? ' on' : ''));
      b.type = 'button';
      b.title = e.name + ' · 点击看数值';
      b.appendChild(el('span', 'g', e.icon));
      b.appendChild(el('span', 'n', e.name));
      b.onclick = function (ev) {
        ev.stopPropagation();
        AB_SEL = (i === AB_SEL && i !== 0) ? -1 : i;
        renderAbilities(LAST_PANEL);
      };
      host.appendChild(b);
    });
    var d = $('#abilityDetail');
    if (!d) return;
    d.innerHTML = '';
    if (AB_SEL < 0 || !AB_ENTRIES[AB_SEL]) { d.hidden = true; return; }
    var e2 = AB_ENTRIES[AB_SEL];
    d.hidden = false;
    var head = el('div', 'wf-detail-h');
    var x = el('button', 'rk', '×');
    x.title = '收起';
    x.onclick = function (ev) { ev.stopPropagation(); AB_SEL = -1; renderAbilities(LAST_PANEL); };
    head.appendChild(x);
    d.appendChild(head);
    d.appendChild(abilityCell({
      key: e2.key, name: e2.form ? e2.form + ' · ' + e2.name : e2.name,
      cost: e2.cost, costBase: e2.costBase,
      drain: e2.drain, drainBase: e2.drainBase,
      desc: e2.desc, lines: e2.lines, augments: e2.augments
    }));
  }

  function renderExalted(wpanel) {
    var card = $('#exaltedCard');
    if (!card) return;
    var names = exaltNames();
    var hasComp = !!(CD && CD.exaltComp && CD.exaltComp[S.frame] && WMAP[CD.exaltComp[S.frame]]);
    if (!WE || !names.length) {
      card.hidden = true;
      card.innerHTML = '';
      renderExaltCompanion(wpanel);
      return;
    }
    if (names.indexOf(S.weapTab) < 0) S.weapTab = names[0];
    card.hidden = false;
    renderWeaponCard(card, S.weapTab, {
      title: '显赫武器',
      tag: '架势固定 · 与战甲分开核算容量',
      tabs: names, tabKey: 'weapTab',
      str: (wpanel && wpanel.str) || 100,
      fixedStance: S.weapTab.indexOf('Garuda Talons') !== 0
    });
    renderExaltCompanion(wpanel);
  }
  /**
   * Khora 的显赫不止武器：还有显赫同伴（Venari）与它的显赫同伴武器（利爪）。
   * 战甲的 exalted 列表里给的是 KhoraKavatPowerSuit，不是武器，所以单独渲染。
   */
  function renderExaltCompanion(wpanel) {
    var box = $('#exaltedExtra');
    if (!box) return;
    box.innerHTML = '';
    var map = (CD && CD.exaltComp) || {};
    var unitName = map[S.frame];
    if (!unitName || !WMAP[unitName]) return;
    var c1 = document.createElement('div');
    c1.className = 'card inline';
    renderWeaponCard(c1, unitName, {
      title: '显赫同伴',
      tag: '跟随战甲 · 独立核算容量',
      gear: true, exaltComp: true, onSwap: null
    });
    box.appendChild(c1);
    // 薇娜丽自带的利爪：架势固定为「薇娜丽的利爪」，不可更换（与显赫近战同规则 → 恒定 +10 容量）
    var clawMap = (CD && CD.exaltCompClaw) || {};
    var clawName = clawMap[S.frame] || '利爪';
    if (WMAP[clawName]) {
      var c2 = document.createElement('div');
      c2.className = 'card inline';
      renderWeaponCard(c2, clawName, {
        title: '显赫同伴武器',
        tag: '显赫同伴自带的武器 · 架势固定 · 不可更换',
        fixedStance: true, exaltComp: true
      });
      box.appendChild(c2);
    }
  }
  /* ---------- 常规武器（主手 / 副手 / 近战） ---------- */
  var CAT_CN = {
    Rifle: '步枪', Shotgun: '霰弹枪', Bow: '弓', Sniper: '狙击枪',
    Launcher: '榴弹发射器', Pistol: '手枪', 'Dual Pistols': '双持手枪',
    Throwing: '投掷', Melee: '近战'
  };
  var GEAR_GROUPS = [
    ['primary', '主武器', ['Rifle', 'Shotgun', 'Bow', 'Sniper', 'Launcher']],
    ['secondary', '副武器', ['Pistol', 'Dual Pistols', 'Throwing']],
    ['melee', '近战', ['Melee']],
    ['companion', '同伴', ['Sentinel', 'Pets']],
    ['compweapon', '同伴武器', ['Primary', 'Melee']],
    ['archwing', '曲翼', ['Archwing']],
    ['archgun', '曲翼枪械', ['Arch-Gun']],
    ['archmelee', '曲翼近战', ['Arch-Melee']]
  ];
  var GEAR_SLOT = { primary: 'gearPrimary', secondary: 'gearSecondary', melee: 'gearMelee' };
  var UNIT_SLOT = {
    companion: 'gearCompanion', compweapon: 'gearCompweapon',
    archwing: 'gearArchwing', archgun: 'gearArchgun', archmelee: 'gearArchmelee'
  };
  var UNIT_NAME = {
    companion: '同伴', compweapon: '同伴武器', archwing: '曲翼',
    archgun: '曲翼枪械', archmelee: '曲翼近战'
  };
  var UNIT_TAG = {
    companion: '10 槽 · 同伴 MOD',
    compweapon: '8 槽 · 同伴武器 MOD',
    archwing: '8 槽 · 曲翼 MOD',
    archgun: '8 槽 · 曲翼枪械 MOD',
    archmelee: '8 槽 · 曲翼近战 MOD'
  };
  var GEAR_NAME = {
    primary: '主武器', secondary: '副武器', melee: '近战',
    companion: '同伴', compweapon: '同伴武器', archwing: '曲翼',
    archgun: '曲翼枪械', archmelee: '曲翼近战'
  };
  var GEAR_TAG = {
    primary: '9 槽（8 + 功能槽）· 与战甲分开核算容量',
    secondary: '9 槽（8 + 功能槽）· 与战甲分开核算容量',
    melee: '9 槽（8 + 功能槽 + 架势）· 与战甲分开核算容量'
  };
  function gearEmpty(card, group) {
    card.innerHTML = '';
    var box = el('div', 'wempty');
    box.appendChild(el('div', 'wname', '还没有选择' + GEAR_NAME[group]));
    var desc = {
      melee: '挑一把近战武器：8 个 MOD 槽 + 1 个功能槽 + 1 个架势槽',
      companion: '挑一个同伴：10 个 MOD 槽（守护 / 库娃 / 库狛 / MOA / 猎犬…）',
      compweapon: '挑一件同伴武器：8 个 MOD 槽',
      archwing: '挑一个曲翼：8 个 MOD 槽',
      archgun: '挑一把曲翼枪械：8 个 MOD 槽',
      archmelee: '挑一把曲翼近战：8 个 MOD 槽'
    };
    box.appendChild(el('div', 'wen', desc[group] || '挑一把武器：8 个 MOD 槽 + 1 个功能槽'));
    var pick = el('button', 'btn gold', '选择' + GEAR_NAME[group]);
    pick.onclick = function () { openGearPicker(group); };
    box.appendChild(pick);
    card.appendChild(box);
  }
  /** 当前同伴是不是动物（动物只能用默认的「利爪」，不能装备机器武器） */
  function animalCompanion() {
    var n = S.weapons.companion;
    var w = n ? WMAP[n] : null;
    return !!(w && w.kt === 'animal');
  }
  function renderUnitBoards() {
    // 动物同伴：武器固定为「利爪」，机器同伴不能拿利爪
    if (animalCompanion()) {
      if (S.weapons.compweapon !== '利爪') S.weapons.compweapon = '利爪';
    } else if (S.weapons.compweapon && (WMAP[S.weapons.compweapon] || {}).fixed) {
      S.weapons.compweapon = null;
    }
    Object.keys(UNIT_SLOT).forEach(function (g) {
      var card = document.getElementById(UNIT_SLOT[g]);
      if (!card) return;
      var name = S.weapons[g];
      if (!name || !WMAP[name]) { gearEmpty(card, g); return; }
      var locked = !!(WMAP[name] || {}).fixed;   // 利爪不可更换
      renderWeaponCard(card, name, {
        title: '', tag: UNIT_TAG[g], gear: true,
        onSwap: locked ? null : function () { openGearPicker(g); }
      });
    });
  }
  function renderGearBoards() {
    if (!GD || !WE) return;
    ['primary', 'secondary', 'melee'].forEach(function (g) {
      var card = $('#' + GEAR_SLOT[g]);
      if (!card) return;
      var name = S.weapons[g];
      if (!name || !WMAP[name]) { gearEmpty(card, g); return; }
      renderWeaponCard(card, name, {
        title: '',
        tag: GEAR_TAG[g],
        str: 100, gear: true,
        onSwap: function () { openGearPicker(g); }
      });
    });
  }
  /** 武器配卡卡的共用渲染（显赫武器 / 常规武器） */
  function renderWeaponCard(card, name, opts) {
    var w = WMAP[name];
    // 「利爪」的属性随动物不同（官方数据里每只动物的爪击数值不同）
    if (w && w.n === '利爪') {
      var host = WMAP[S.weapons.companion] || null;
      var per = host && w.per ? w.per[host.n] : null;
      if (per) {
        var o = Object.assign({}, per);
        if (o.ms == null) o.ms = 1;   // wiki 表只给伤害/暴击/触发，多重与攻速按 1 计
        if (o.fr == null) o.fr = 1;
        w = Object.assign({}, w, o);
      }
    }
    // 本体（同伴/曲翼）没有伤害数据时不画面板；武器即使 total 缺失（如野火充能官方 totalDamage=0）也画，只标缺数据
    var noPanel = !w || (w.unit && !w.total) || (!w.unit && !w.total && !w.cc && !w.sc);
    card.innerHTML = '';
    if (!w) { card.hidden = true; return; }
    /* 标题栏：板块名 + 说明 + 换武器 */
    var head = el('div', 'card-h');
    if (opts.title) head.appendChild(el('span', null, opts.title));
    head.appendChild(el('span', 'tag', opts.tag));
    if (opts.onSwap) {
      var swap = el('button', 'btn ghost swap', '更换武器');
      swap.onclick = opts.onSwap;
      head.appendChild(swap);
    }
    card.appendChild(head);
    if (opts.tabs && opts.tabs.length > 1) {
      var tabs = el('div', 'wtabs');
      opts.tabs.forEach(function (n) {
        var b = el('button', 'wtab' + (n === name ? ' on' : ''), label(n));
        b.onclick = function () { S[opts.tabKey] = n; render(); };
        tabs.appendChild(b);
      });
      card.appendChild(tabs);
    }
    var st = weapState(name);
    var build = weapBuild(name);
    var cap = WE.capacity(build);
    var use = WE.used(build);
    var allSlots = build.slots.concat(build.exilus ? [build.exilus] : []);
    var panel = applyArcane(WE.computePanel(w, allSlots, { str: opts.str || 100, arcStats: arcStatsFor(name), bonus: shardWeaponBonus((WMAP[name] || {}).s, { energy: frameEnergyNow() }) }), arcEntries(name), 'weapon');
    var plan = WE.formaPlan(build);
    // 赋能：主手 / 副手 / 近战 / 曲翼枪械（官方：武器 1 个，曲翼枪械 2 个）
    var ARC_T = { primary: 1, secondary: 1, melee: 1, archgun: 1 };
    var arcType = (w && ARC_T[w.s]) ? w.s : null;
    var isBody = !!(w.unit && (w.s === 'companion' || w.s === 'archwing'));
    var potato = isBody ? '反应堆' : '催化剂';

    /* 三栏：左 容量 + 属性 · 中 名称/配置 + 槽位 · 右 赋能 + 功能槽 */
    var hasExu = !!(opts.gear && st.exu);
    var screen = el('div', 'wf-screen wscreen' + ((arcType || hasExu) ? '' : ' no-arc'));
    card.appendChild(screen);

    /* ---------- 左栏 ---------- */
    var left = el('div', 'wf-left');
    var capBox = el('div', 'wf-cap' + (plan.fits ? '' : ' over'));
    var capRow = el('div', 'wcap' + (plan.fits ? '' : ' over'));
    capRow.appendChild(el('div', 'wcap-num', use.used + ' / ' + cap.total));
    capRow.appendChild(el('div', 'wcap-tip',
      '基础 30' + ((st.catalyst || opts.fixedStance) ? ' ×2 ' + potato : '（未装' + potato + '）') +
      ((w.s === 'melee' || w.n === '利爪') && cap.stanceGain ? ' + 架势 ' + cap.stanceGain : '')));
    capBox.appendChild(capRow);
    left.appendChild(capBox);
    /* 本体属性（同伴 / 曲翼）：和战甲面板同一套算法 */
    if (w.hp || w.sh || w.ar || w.pw) {
      var bodyStat = WE.computeBody ? WE.computeBody(w, build.slots) : { hp: w.hp, sh: w.sh, ar: w.ar, pw: w.pw, dr: 0 };
      var urow = el('div', 'urow');
      urow.appendChild(el('span', 'urow-t', '本体属性'));
      if (w.kt) urow.appendChild(el('span', 'urow-tag', w.kt === 'robot' ? '机器' : '动物'));
      if (bodyStat.ar) urow.appendChild(el('span', 'urow-tag', '护甲减伤 ' + bodyStat.dr + '%'));
      left.appendChild(urow);
      var ub = el('div', 'ustats');
      [['生命', bodyStat.hp, w.hp], ['护盾', bodyStat.sh, w.sh], ['护甲', bodyStat.ar, w.ar], ['能量', bodyStat.pw, w.pw]].forEach(function (r) {
        if (!r[1] && !r[2]) return;
        var cell = el('div', 'ustat');
        cell.appendChild(el('span', 'ustat-k', r[0]));
        var uval = el('span', 'ustat-v', String(r[1]));
        markUpDown(uval, r[1], r[2]);
        cell.title = r[0] + ' · 原值 ' + (r[2] || 0);
        cell.appendChild(uval);
        var diff = nearEq(r[1] || 0, r[2] || 0) ? 0 : roundD((r[1] || 0) - (r[2] || 0));
        if (diff) cell.appendChild(el('span', 'ustat-d ' + (diff > 0 ? 'up' : 'down'), (diff > 0 ? '+' : '') + diff));
        ub.appendChild(cell);
      });
      left.appendChild(ub);
    }
    /* 伤害 / 词条面板 + 联动 */
    if (!noPanel) {
      var pb = el('div', 'wpanel');
      /* 与游戏内一致：左栏先「主要」再「伤害」；数值行带加强绿 / 削弱红与差值 */
      var numRow = function (kv, host) {
        var row = el('div', 'wnum');
        row.appendChild(el('span', null, kv[0]));
        var bn = el('b', null, String(kv[1]) + (kv[3] || ''));
        markUpDown(bn, kv[1], kv[2]);
        row.title = kv[0] + ' · 原值 ' + kv[2] + (kv[3] || '');
        var pd = pctDelta(kv[2], kv[1]);
        if (pd) {
          var wrap = el('span', 'wv-wrap');
          wrap.appendChild(bn);
          wrap.appendChild(el('i', 'wnum-d ' + ((kv[1] || 0) >= (kv[2] || 0) ? 'up' : 'down'), pd));
          row.appendChild(wrap);
        } else {
          row.appendChild(bn);
        }
        host.appendChild(row);
      };
      /* 主要：射速 / 多重 / 弹匣 / 装填 / 穿透 / 攻击范围 / 连击时间 / 投射物速度 */
      var gMain = el('div', 'wgrp');
      gMain.appendChild(el('div', 'wgrp-h', '主要'));
      var nums = el('div', 'wnums');
      [
        [isMeleeLike(w) ? '攻击速度' : '射速', panel.fr, roundD(w.fr), ''],
        ['多重射击', panel.ms, roundD(w.ms), 'x']
      ].forEach(function (kv) { numRow(kv, nums); });
      (panel.extra || []).forEach(function (x) {
        var row = el('div', 'wnum extra');
        row.appendChild(el('span', null, x.cn));
        row.appendChild(numNode('wv', x.val + (x.unit || ''), x.val, x.base, x.unit || '', x.key === 'reload'));
        nums.appendChild(row);
      });
      gMain.appendChild(nums);
      pb.appendChild(gMain);
      /* 伤害：暴击 / 触发 / 各伤害类型 / 总计 */
      var gDmg = el('div', 'wgrp');
      gDmg.appendChild(el('div', 'wgrp-h', '伤害'));
      var crits = el('div', 'wnums');
      var critAvgBase = roundD(1 + (w.cc / 100) * (w.cd - 1));
      [
        ['暴击几率', panel.cc, roundD(w.cc), '%'],
        ['暴击倍率', panel.cd, roundD(w.cd), 'x'],
        ['暴击期望', panel.critAvg, critAvgBase, 'x'],
        ['触发几率', panel.sc, roundD(w.sc), '%']
      ].forEach(function (kv) { numRow(kv, crits); });
      gDmg.appendChild(crits);
      var dl = el('div', 'wdmg');
      panel.dmgList.forEach(function (d) {
        var row = el('div', 'wdmg-row');
        row.appendChild(el('span', 'wdmg-k', d.cn));
        var dv = el('span', 'wdmg-v', String(d.val));
        var dbase = (panel.baseDmg || {})[d.key] || 0;
        markUpDown(dv, d.val, dbase);
        row.title = d.cn + ' · 原值 ' + dbase;
        row.appendChild(dv);
        dl.appendChild(row);
      });
      var totalRow = el('div', 'wdmg-row total');
      totalRow.appendChild(el('span', 'wdmg-k', '总计（直伤）'));
      totalRow.appendChild(numNode('wdmg-v', panel.total ? panel.total : '—', panel.total || 0,
        panel.base == null ? null : panel.base));
      totalRow.title = '直伤总和：各伤害类型相加，不含暴击期望、多重与射速加成' +
        (panel.base != null ? ' · 原值 ' + panel.base + '（未装 MOD 时）' : '');
      dl.appendChild(totalRow);
      gDmg.appendChild(dl);
      pb.appendChild(gDmg);
      if (!w.total) {
        var miss = el('div', 'wmiss');
        miss.textContent = '该武器官方导出缺少基础伤害（totalDamage = 0），这里只显示暴击 / 触发等系数';
        pb.appendChild(miss);
      }
      var ws = setNotes(panel.setCounts || {});
      if (ws.length) {
        var wsBox = el('div', 'synergy wsyn');
        wsBox.appendChild(el('div', 'syn-h', '联动 · 套装'));
        ws.forEach(function (line) {
          var row = el('div', 'syn-row');
          row.appendChild(el('b', null, line.title));
          row.appendChild(el('span', null, line.desc));
          wsBox.appendChild(row);
        });
        pb.appendChild(wsBox);
      }
      var wArc = arcaneNotes(panel);
      if (wArc.length) {
        var wa = el('div', 'synergy wsyn');
        wa.appendChild(el('div', 'syn-h', '联动 · 赋能'));
        wArc.forEach(function (a) {
          var row = el('div', 'syn-row');
          row.appendChild(el('b', null, a.name + (a.trig ? ' · ' + a.trig + '：' : '：')));
          row.appendChild(el('span', 'syn-desc', a.text || ''));
          if (a.from != null && a.to != null && a.from !== a.to) {
            row.appendChild(el('i', 'syn-pv', (a.cn || '') + ' ' + a.from + ' → ' + a.to));
          }
          wa.appendChild(row);
        });
        pb.appendChild(wa);
      }
      var wSh = shardWeaponNotes(w.s);
      if (wSh.length) {
        var wsb = el('div', 'synergy wsyn');
        wsb.appendChild(el('div', 'syn-h', '联动 · 源力石'));
        wSh.forEach(function (ln) {
          var row = el('div', 'syn-row');
          row.appendChild(el('b', null, ln.title));
          row.appendChild(el('span', 'syn-desc', ln.desc));
          wsb.appendChild(row);
        });
        pb.appendChild(wsb);
      }
      left.appendChild(pb);
    }

    /* ---------- 中栏：完成扩容 + 名称 + 配置 + 架势 + 槽位 + 极化 ---------- */
    var center = el('div', 'wf-center');
    var cfgbar = el('div', 'wf-cfgbar');
    /* 完成扩容（奥罗金催化剂 / 反应堆）：与游戏内一致放在名称左侧；显赫武器自带 */
    if (!opts.fixedStance) {
      var pot = el('button', 'wpotato' + (st.catalyst ? ' on' : ''), st.catalyst ? '已扩容' : '完成扩容');
      pot.title = st.catalyst
        ? '已安装奥罗金' + potato + '（容量 ×2）· 点击卸下'
        : '安装奥罗金' + potato + '：容量 ×2';
      pot.onclick = function () { st.catalyst = !st.catalyst; render(); };
      cfgbar.appendChild(pot);
    }   // 显赫武器自带催化剂：不显示任何按钮 / 标签（卡片头已写明）
    var frameEl = el('div', 'wf-frame');
    var info = el('div', 'winfo');
    info.appendChild(el('div', 'wname', label(name)));
    info.appendChild(el('div', 'wen', [CAT_CN[w.cat] || w.cat || '', 'MR ' + (w.mr || 0), '等级 30'].filter(Boolean).join(' · ')));
    var stats = el('div', 'wstats');
    [
      ['基础伤害' + (panel.str !== 100 ? '（强度 ' + panel.str + '%）' : ''), panel.baseTotal ? panel.base : null],
      ['暴击', w.cc == null ? null : w.cc + '%'],
      ['暴击倍率', w.cd == null ? null : w.cd + 'x'],
      ['触发', w.sc == null ? null : w.sc + '%'],
      [isMeleeLike(w) ? '攻速' : '射速', w.fr == null ? null : w.fr]
    ].filter(function (kv) { return kv[1] != null && kv[1] !== '' && kv[1] !== 'undefined%'; })
    .forEach(function (kv) {
      var sp = el('span');
      sp.appendChild(document.createTextNode(kv[0] + ' '));
      sp.appendChild(el('b', null, String(kv[1])));
      stats.appendChild(sp);
    });
    info.appendChild(stats);
    frameEl.appendChild(info);
    cfgbar.appendChild(frameEl);
    if (opts.cfg !== false) cfgbar.appendChild(cfgTabs(name, 'mini'));
    center.appendChild(cfgbar);

    /* 架势（近战 / 兽类利爪）：占网格左上角那一格，与游戏内一致 */
    if (isMeleeLike(w)) {
      var srow = el('div', 'wstance-row');
      if (opts.fixedStance) {
        st.stance.stn = w.stn;
        srow.appendChild(makeWeaponSlot('w:' + name + ':stance', st.stance, '架势', true));
      } else {
        srow.appendChild(makeWeaponSlot('w:' + name + ':stance', st.stance, '架势', false, true));
      }
      center.appendChild(srow);
    }
    var grid = el('div', 'wslots modgrid' + (st.slots.length > 8 ? ' five' : ''));
    st.slots.forEach(function (sl, i) {
      grid.appendChild(makeWeaponSlot('w:' + name + ':' + i, sl, '武器槽 ' + (i + 1)));
    });
    center.appendChild(grid);
    /* 本板块的极化小结（总览在顶部） */
    var fb = el('div', 'wforma');
    renderJoint(fb, jointWeap(name, { used: use.used, cap: cap.total }));
    center.appendChild(fb);

    /* ---------- 右栏：赋能（上）+ 功能槽（下） ---------- */
    var right = null;
    var arcCol = null;
    if (arcType || hasExu) {
      right = el('div', 'wf-right');
      if (arcType) {
        right.appendChild(el('div', 'wf-arc-h', '赋能'));
        arcCol = el('div', 'arc-col');
        right.appendChild(arcCol);
      }
      if (hasExu) {
        var exBox = el('div', 'wex');
        exBox.appendChild(el('div', 'wf-arc-h', '功能槽'));
        exBox.appendChild(makeWeaponSlot('w:' + name + ':ex', st.exu, '功能槽'));
        right.appendChild(exBox);
      }
    }
    screen.appendChild(left);
    screen.appendChild(center);
    if (right) screen.appendChild(right);
    if (arcCol) renderArcRow(arcCol, name, arcType);
  }

  /* ---------- 常规武器：选武器 ---------- */
  var gearFilter = { group: '', cat: '' };
  function openGearPicker(group) {
    if (group === 'compweapon' && animalCompanion()) return;   // 动物的武器是固定的利爪
    gearFilter.group = group || '';
    gearFilter.cat = '';
    pickerState.mode = 'gear';
    pickerState.query = '';
    openDialog('选择' + (GEAR_NAME[gearFilter.group] || '武器'), '搜索武器名称…', renderGearList, { wide: true, gear: true });
  }
  function pickableUnits(group) {
    return ((CD && CD.units) || []).filter(function (u) {
      return u.s === group && !u.fixed;
    });
  }
  function renderGearList(body) {
    body.innerHTML = '';
    var pool = ((GD && GD.weapons) || []).concat((CD && CD.units) || []).filter(function (w) {
      if (w.fixed) return false;              // 「利爪」是动物的默认武器，不列出来
      if (gearFilter.group && w.s !== gearFilter.group) return false;
      if (gearFilter.cat && w.cat !== gearFilter.cat) return false;
      if (!pickerState.query) return true;
      var q = norm(pickerState.query);
      return norm(w.n).indexOf(q) >= 0 || norm(w.en).indexOf(q) >= 0;
    });
    pool.sort(function (a, b) {
      return label(a.n).localeCompare(label(b.n), 'zh');
    });
    var bar = el('div', 'pol-filter gear-group');
    var all = el('button', 'pol-chip' + (gearFilter.group ? '' : ' on'), '全部');
    all.onclick = function () { gearFilter.group = ''; gearFilter.cat = ''; renderGearList(body); };
    bar.appendChild(all);
    GEAR_GROUPS.forEach(function (g) {
      var b = el('button', 'pol-chip' + (gearFilter.group === g[0] ? ' on' : ''), g[1]);
      b.onclick = function () { gearFilter.group = g[0]; gearFilter.cat = ''; renderGearList(body); };
      bar.appendChild(b);
    });
    body.appendChild(bar);
    if (gearFilter.group) {
      var cats = GEAR_GROUPS.filter(function (g) { return g[0] === gearFilter.group; })[0][2];
      var bar2 = el('div', 'pol-filter gear-cat');
      var anyC = el('button', 'pol-chip' + (gearFilter.cat ? '' : ' on'), '全部类别');
      anyC.onclick = function () { gearFilter.cat = ''; renderGearList(body); };
      bar2.appendChild(anyC);
      cats.forEach(function (c) {
        var b = el('button', 'pol-chip' + (gearFilter.cat === c ? ' on' : ''), CAT_CN[c] || c);
        b.onclick = function () { gearFilter.cat = c; renderGearList(body); };
        bar2.appendChild(b);
      });
      body.appendChild(bar2);
    }
    body.appendChild(el('div', 'count', pool.length + ' 把'));
    var list = el('div', 'mod-list');
    var noneRow = el('div', 'mod-row' + (!S.weapons[gearFilter.group] ? ' on' : ''));
    var noneMain = el('div', 'mmain');
    noneMain.appendChild(el('div', 'mname', '不装备（无）'));
    noneMain.appendChild(el('div', 'meff', el('div', null, '清空这个板块的武器，配卡与容量一并清掉')));
    noneRow.appendChild(noneMain);
    noneRow.onclick = function () {
      var g = gearFilter.group;
      if (g) {
        S.weapons[g] = null;
        if (S.gear && GWEAP[S.gear] && GWEAP[S.gear].s === g) S.gear = null;
      }
      closeDialog();
      render();
      save();
    };
    list.appendChild(noneRow);
    pool.slice(0, 400).forEach(function (w) {
      var row = el('div', 'mod-row' + (S.gear === w.n ? ' on' : ''));
      var main = el('div', 'mmain');
      main.appendChild(el('div', 'mname', label(w.n)));
      var meta = el('div', 'meff');
      meta.appendChild(el('div', null,
        [CAT_CN[w.cat] || w.cat, slotName(w.s),
          (w.total != null ? '基础伤害 ' + w.total : null)].filter(Boolean).join(' · ')));
      main.appendChild(meta);
      row.appendChild(main);
      var right = el('div', 'mright');
      right.appendChild(el('div', 'mdrain', 'MR ' + (w.mr || 0)));
      row.appendChild(right);
      var pols = el('div', 'wpols');
      (w.pol || []).forEach(function (pp) {
        var i = el('span', 'pico-slot');
        i.appendChild(polIco(pp));
        pols.appendChild(i);
      });
      row.appendChild(pols);
      row.onclick = function () {
        S.gear = w.n;
        S.weapons[w.s] = w.n;
      // 动物的武器是默认的「利爪」，不用挑
      if (w.s === 'companion' && w.kt === 'animal') S.weapons.compweapon = '利爪';
        weapState(w.n);
        closeDialog();
        render();
      };
      list.appendChild(row);
    });
    body.appendChild(list);
  }
  /* ---------- 显赫武器 mod 选择器 ---------- */
  /** 武器的 MOD 家族（rifle / shotgun / bow / sniper / pistol / melee / primary） */
  function gearFam(w) {
    if (!w) return [];
    if (w.f && w.f.length) return w.f;
    return w.s === 'melee' ? ['melee']
      : (w.s === 'primary' ? ['rifle', 'bow', 'sniper', 'launcher', 'shotgun', 'primary']
        : ['pistol', 'secondary']);
  }
  /** 这张 MOD 能不能装到这把武器上 */
  function modFitsWeapon(m, w) {
    if (!m || !w) return false;
    if (m.c === 'stance') return w.s === 'melee';
    if (m.w) return m.w === (w.en || w.n);
    var fam = gearFam(w);
    var mf = m.fam || (typeof m.f === 'string' ? [m.f] : m.f) || [];
    for (var i = 0; i < mf.length; i++) {
      // 显赫武器的 MOD 池用的是大类（primary / secondary），常规武器用的是细分家族
      if (mf[i] === 'primary' || mf[i] === 'secondary') {
        if (w.s === mf[i]) return true;
        continue;
      }
      if (mf[i] === 'melee' && w.s === 'melee') return true;
      if (fam.indexOf(mf[i]) >= 0) return true;
    }
    return false;
  }
  function unitPool(w, ref) {
    var isStance = ref && String(ref).split(':')[2] === 'stance';
    if (isStance) return (CD ? CD.mods : []).filter(function (m) { return m.c === 'stance'; });
    // 同伴武器：动物的「利爪」用 Claws 家族；机器武器按主武器 / 近战 MOD 池
    if (w.s === 'compweapon') {
      if (w.fixed) return ((CD && CD.mods) || []).filter(function (m) { return (m.k || '') === 'Claws' && !m.pvp; });
      var fam = w.wf || 'primary';
      if (!GD) return [];
      // 机器武器：主武器类吃「步枪 / 霰弹 / 弓 / 狙击 / 榴弹」任一，近战类只吃近战 MOD
      var fams = fam === 'melee'
        ? ['melee']
        : ['rifle', 'shotgun', 'bow', 'sniper', 'launcher'];
      return GD.mods.filter(function (m) {
        return !m.pvp && (m.f || []).some(function (f) { return fams.indexOf(f) >= 0; });
      });
    }
    var all = (CD && CD.mods) || [];
    return all.filter(function (m) {
      if (m.pvp) return false;
      if (!(m.f || []).length || m.f[0] !== w.s) return false;
      if (w.s !== 'companion') return true;
      // 专属（集团卡 / 预置技能）：只有本体英文名匹配才显示
      if (m.c === 'augment' && m.w && m.w !== w.en) return false;
      // 机器 / 动物：通用 MOD 都能用，ROBOTIC 只给机器、BEAST 只给动物
      var k = (m.k || '').toUpperCase();
      if (k === 'COMPANION') return true;
      if (k === 'ROBOTIC') return w.kt === 'robot';
      if (k === 'BEAST') return w.kt === 'animal';
      if (k === 'CLAWS') return true;
      return true;
    });
  }
  function weaponPool(w, ref) {
    if (w && w.unit) return unitPool(w, ref);
    var isStance = ref && String(ref).split(':')[2] === 'stance';
    // 阶段一：武器 MOD 单一目录（gdata），显赫武器也读同一份，避免同名双份
    var all = (GD && GD.mods) || [];
    var isEx = ref && String(ref).split(':')[2] === 'ex';
    return all.filter(function (m) {
      if (m.pvp) return false;
      if (m.c === 'stance') {
        if (!isStance || w.s !== 'melee') return false;
        // 架势只列当前武器子类（空刃 → Swords）；子类没推断出来时全列
        return !w.stf || m.k === w.stf;
      }
      if (isStance) return false;
      if (!modFitsWeapon(m, w)) return false;
      if (isEx) return !!m.x;              // 功能槽只收功能类 MOD
      return true;
    });
  }
  function openWeaponPicker(ref) {
    pickerState.ref = ref;
    pickerState.query = '';
    pickerState.mode = 'weapon';
    var part = String(ref).split(':')[2];
    var title = part === 'stance' ? '选择架势 MOD' : (part === 'ex' ? '选择功能槽 MOD' : '选择武器 MOD');
    openDialog(title, '搜索名称或属性…', renderWeaponList, { wide: true, mods: true });
  }
  function applyWeaponMod(ref, mod) {
    var slot = slotOf(ref);
    var parts = ref.split(':');
    var wname = parts[1];
    var sameMod = slot.mod && slot.mod.n === mod.n;
    var holder = weaponHolder(wname, mod.n);
    /* 跨武器重复：另一件已装备的武器上有同一张 MOD，先卸下才能装（不自动搬，避免看不见的改动） */
    if (holder !== null && holder.weapon && holder.weapon !== wname) {
      var hk = weaponKeyOf(holder.weapon);
      note('「' + label(mod.n) + '」已装在' + (GEAR_NAME[hk] || '另一件武器') + '「' + label(holder.weapon) +
        '」，同一张 MOD 不能同时装备；请先在那里卸下');
      return;
    }
    if (holder !== null && String(holder.index) !== String(parts[2])) {
      var st = weapState(wname);
      var held = holder.index === 'ex' ? st.exu : st.slots[holder.index];
      var keepRank = held && held.mod ? held.mod.rank : undefined;
      if (held) held.mod = null;
      var rank = (holder.name === mod.n && keepRank !== undefined) ? keepRank : mod.r;
      slot.mod = { n: mod.n, rank: rank };
    } else {
      slot.mod = { n: mod.n, rank: sameMod ? slot.mod.rank : mod.r };
    }
    closeDialog();
    render();
  }
  function renderWeaponList(body) {
    body.innerHTML = '';
    var q = pickerState.query.toLowerCase();
    var parts = pickerState.ref.split(':');
    var wname = parts[1];
    var w = WMAP[wname];
    var pool = weaponPool(w, pickerState.ref).filter(function (m) {
      return polFilter(m) && matchQuery(m, pickerState.query);
    });
    pool.sort(cmpMod);
    body.appendChild(el('div', 'count', pool.length + ' 张'));
    var lg = el('div', 'tier-legend');
    [['legend', '传说 / Prime'], ['rare', '稀有'],
     ['uncommon', '罕见'], ['common', '普通']].forEach(function (t) {
      var sp = el('span');
      var dot = el('i'); dot.style.background = TIERS[t[0]].color;
      sp.appendChild(dot);
      sp.appendChild(document.createTextNode(t[1]));
      lg.appendChild(sp);
    });
    body.appendChild(lg);
    renderSlotPolarity(body);
    renderPolFilter(body);
    var list = el('div', 'mod-list');
    var current = slotOf(pickerState.ref);
    pool.forEach(function (m) {
      var row = el('div', 'mod-row');
      row.style.setProperty('--pol', polColor(m.p));
      applyTier(row, m);
      var mpol = el('span', 'mpol');
      mpol.appendChild(polIco(m.p));
      row.appendChild(mpol);
      var main = el('div', 'mmain');
      var nameRow = el('div', 'mname', label(m.n));
      var np = modeTag(m);
      if (np) nameRow.appendChild(np);
      main.appendChild(nameRow);
      var eff = el('div', 'meff');
      describeWeapon(m, m.r).slice(0, 2).forEach(function (line) {
        eff.appendChild(el('div', null, line));
      });
      main.appendChild(eff);
      row.appendChild(main);
      var right = el('div', 'mright');
      var base = m.d + m.r;
      var isStanceMod = m.c === 'stance';
      var c;
      if (isStanceMod) {
        // 架势 / 姿态 MOD 给的是容量，不是消耗（官方：满级 +5，极性匹配 ×2）
        var gainM = WE.STANCE_GAIN * (current.polarity && current.polarity === m.p ? WE.STANCE_MATCH_MULT : 1);
        c = el('div', 'mdrain gain', '+' + gainM + ' 容量' + (gainM > WE.STANCE_GAIN ? ' ×2' : ''));
      } else {
        var cost = E.slotCost(m, m.r, current.polarity);
        c = el('div', 'mdrain', '消耗 ' + cost);
        if (cost < base) { c.classList.add('ok'); c.textContent = '消耗 ' + cost + ' ↓'; }
        if (cost > base) { c.classList.add('bad'); c.textContent = '消耗 ' + cost + ' ↑'; }
      }
      right.appendChild(c);
      right.appendChild(el('div', 'mrank', '满级 r' + m.r));
      row.appendChild(right);
      if (current.mod && current.mod.n === m.n) row.classList.add('on');
      var holder = weaponHolder(wname, m.n);
      if (holder !== null && holder.weapon && holder.weapon !== wname) {
        row.classList.add('used');
        var wt = el('span', 'mtag used', '已装 ' + (GEAR_NAME[weaponKeyOf(holder.weapon)] || '其它武器'));
        wt.title = '「' + label(m.n) + '」已装在「' + label(holder.weapon) + '」上，同一张 MOD 不能同时装备';
        nameRow.appendChild(wt);
      } else if (holder !== null && String(holder.index) !== String(parts[2])) {
        row.classList.add('used');
        var wtag = el('span', 'mtag used', '槽 ' + (holder.index + 1) + ' 冲突');
        wtag.title = '「' + label(m.n) + '」与已装在槽 ' + (holder.index + 1) + '的「' + label(holder.name) + '」是同一张 MOD，不能同时装';
        nameRow.appendChild(wtag);
      }
      row.onclick = function () { applyWeaponMod(pickerState.ref, m); };
      list.appendChild(row);
    });
    body.appendChild(list);
  }
  /* ---------- 初始化 ---------- */
  function init() {
    buildCnIndex();
    if (!load()) presetBuild('Excalibur');
    // 分享链接：#b=… 优先于本地存档
    if (loadFromHash()) { /* 已还原并渲染 */ }
    $('#dlgSort').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-sort]');
      if (!b) return;
      sortMode = b.dataset.sort;
      syncSortButtons();
      if (dlg) dlg.renderer($('#dlgBody'));
    });
    $('#overlay').addEventListener('click', function (ev) {
      if (ev.target.id === 'overlay' || ev.target.dataset.role === 'close') closeDialog();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('#overlay').hidden) closeDialog();
    });
    $('#framePickBtn').onclick = openFramePicker;
    $('#reactorToggle').onchange = function (ev) { S.reactor = ev.target.checked; render(); };
    $('#exilusToggle').onchange = function (ev) { S.exilus = ev.target.checked; render(); };
    var tabNav = $('#tabNav');
  var navLockUntil = 0;
  if (tabNav) {
    tabNav.querySelectorAll('button').forEach(function (b) {
      b.onclick = function () {
        var el2 = document.getElementById(b.dataset.board);
        if (!el2) return;
        expandBoard(b.dataset.board);
        navLockUntil = Date.now() + 900;
        window.scrollTo({ top: el2.getBoundingClientRect().top + window.scrollY - 64, behavior: 'smooth' });
        tabNav.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      };
    });
    window.addEventListener('scroll', function () {
      if (Date.now() < navLockUntil) return;
      var y = window.scrollY + 90, cur = null;
      ['frameBoard', 'primaryBoard', 'secondaryBoard', 'meleeBoard', 'companionBoard', 'archwingBoard'].forEach(function (id) {
        var e = document.getElementById(id);
        if (e && e.getBoundingClientRect().top + window.scrollY <= y) cur = id;
      });
      if (!cur) return;
      tabNav.querySelectorAll('button').forEach(function (x) {
        x.classList.toggle('on', x.dataset.board === cur);
      });
    }, { passive: true });
  }
  /* 板块展开 / 收缩：箭头按钮（事件委托，重渲染后无需重绑） */
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.card-fold') : null;
      if (!b) return;
      ev.preventDefault();
      ev.stopPropagation();
      toggleFold(b);
    });
  $('#exportBtn').onclick = openExport;
    $('#resetBtn').onclick = function () { freshBuild(S.frame); render(); };
    renderLegend();
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-cfg]') : null;
      if (!b) return;
      ev.stopPropagation();
      switchCfg(b.dataset.cfg, Number(b.dataset.cfgi));
    }, true);
    render();
  }
  // 调试入口（CDP 自动化用）：state / 配置切换
  window.__S = function () { return S; };
  window.__cfg = function (kind, i) { return switchCfg(kind, i); };
  window.__cap = function (kind) { return kind === 'frame' ? frameCapture() : weapCapture(weapState(kind)); };
  document.addEventListener('DOMContentLoaded', init);
})();