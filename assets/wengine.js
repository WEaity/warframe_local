/**
 * 显赫武器计算内核（浏览器与 node 双用）
 * 依赖 engine.js 的 slotCost / modDrain / statValue（mod 形状相同：{d, r, p}）
 */
(function (root) {
  'use strict';

  var E = root.WFEngine;
  var BASE_CAPACITY = 30;
  var CATALYST_MULT = 2;
  /** 架势 mod 满级给 +5 容量，极性匹配翻倍到 +10（显赫近战的架势是固定且匹配的） */
  var STANCE_GAIN = 5;
  var STANCE_MATCH_MULT = 2;

  /** 面板里需要展示的「一次性词条」（非伤害）：键 → [中文名, 单位, 修正方式] */
  // [中文名, 单位, 计算方式, 武器数据里的字段名（缺省与键同名）]
  var EXTRA_STATS = {
    mag:       ['弹匣容量', '', 'mul'],
    reload:    ['装填速度', 's', 'div'],
    punch:     ['穿透', 'm', 'add'],
    range:     ['攻击范围', 'm', 'add', 'rng'],   // 伤害范围/攻击范围在 Misc 里叫 range，UI 字段是 rng
    combo:     ['连击时间', 's', 'mul'],
    projspeed: ['投射物速度', '', 'mul']
  };

  var ELEM_CN = {
    impact: '冲击', puncture: '穿刺', slash: '切割',
    heat: '火焰', cold: '冰冻', electricity: '电击', toxin: '毒素',
    blast: '爆炸', radiation: '辐射', gas: '毒气',
    magnetic: '磁力', corrosive: '腐蚀', viral: '病毒'
  };

  /** 两种单元素能合成的复合元素（游戏内规则） */
  var COMBO = {
    'heat+cold': 'blast', 'cold+heat': 'blast',
    'heat+electricity': 'radiation', 'electricity+heat': 'radiation',
    'heat+toxin': 'gas', 'toxin+heat': 'gas',
    'cold+electricity': 'magnetic', 'electricity+cold': 'magnetic',
    'cold+toxin': 'viral', 'toxin+cold': 'viral',
    'electricity+toxin': 'corrosive', 'toxin+electricity': 'corrosive'
  };

  var SINGLE = { heat: 1, cold: 1, electricity: 1, toxin: 1 };

  function round2(v) { return Math.round(v * 100) / 100; }

  /** 把 mod 词条按等级取出来：{dmg: 165, crit: 120, dmg_heat: 90}（mult = 套装倍率） */
  function statMap(mod, rank, mult) {
    var out = {};
    var m = mult || 1;
    (mod.s || []).forEach(function (st) {
      if (!st[0] || !st[3] || !st[3].length) return;
      var v = E.statValue(st, rank) * m;
      if (st[2] === 'x') v = (v - 1) * 100;   // x1.05 → +5%
      out[st[0]] = (out[st[0]] || 0) + v;
    });
    return out;
  }

  /** 同上，但保留每条词条的单位（'' = 平铺数值，'%' = 百分比），
   *  攻击范围/穿透这类词条是「+3 攻击范围」这种平铺值，弹匣这类有 +40 也有 +200% */
  function statEntries(mod, rank, mult) {
    var out = [];
    var m = mult || 1;
    (mod.s || []).forEach(function (st) {
      if (!st[0] || !st[3] || !st[3].length) return;
      var v = E.statValue(st, rank) * m;
      if (st[2] === 'x') v = (v - 1) * 100;
      out.push({ k: st[0], v: v, unit: st[2] === 'x' ? '%' : (st[2] || '') });
    });
    return out;
  }

  /** 已装 mod 里每个套装各有几件 */
  function setCounts(slots) {
    var c = {};
    (slots || []).forEach(function (s) {
      var m = s && s.mod && s.mod.mod;
      if (m && m.set) c[m.set] = (c[m.set] || 0) + 1;
    });
    return c;
  }

  /** 数值型套装（Sacrifice）对自身主数值的倍率，件数不足 2 时为 1 */
  function setMult(mod, counts) {
    if (!mod || !mod.set || !mod.sv || !mod.sv.length) return 1;
    var n = counts[mod.set] || 0;
    if (n < 2) return 1;
    return 1 + mod.sv[Math.min(n - 2, mod.sv.length - 1)];
  }

  /**
   * 容量 = 30 × 催化剂 + 架势容量。
   * 显赫近战的架势是「固定且与槽位极性匹配」的满级架势，所以恒为 +5 × 2 = +10。
   */
  function capacity(build) {
    var base = BASE_CAPACITY * (build && build.catalyst ? CATALYST_MULT : 1);
    // 只有近战显赫武器有固定架势槽（+5，极性匹配翻倍 → +10）；
    // 枪类显赫武器没有架势槽，不能加这 10 点
    var gain = 0;
    if (build && build.stanceGain != null) gain = build.stanceGain;
    else if (build && build.hasStance) gain = STANCE_GAIN * STANCE_MATCH_MULT;
    return { base: base, stanceGain: gain, auraGain: gain, total: base + gain };
  }

  function used(build) {
    var sum = 0, rows = [];
    var all = (build.slots || []).slice();
    if (build.exilus) all.push(build.exilus);
    all.forEach(function (slot, i) {
      if (!slot || !slot.mod || !slot.mod.mod) return;
      var c = E.slotCost(slot.mod.mod, slot.mod.rank, slot.polarity);
      sum += c;
      rows.push({
        index: i < (build.slots || []).length ? i : 'ex', name: slot.mod.mod.n, cost: c,
        drain: E.modDrain(slot.mod.mod, slot.mod.rank),
        relation: E.polRelation(slot.mod.mod, slot.polarity)
      });
    });
    return { used: sum, rows: rows };
  }

  /** 极化规划直接复用战甲那套（假造成一个没有光环的 build），并补上架势容量 */
  function formaPlan(build) {
    var gain = build && build.stanceGain != null ? build.stanceGain
      : ((build && build.hasStance) ? STANCE_GAIN * STANCE_MATCH_MULT : 0);
    return E.formaPlan({
      reactor: !!build.catalyst,
      slots: build.slots || [],
      exilus: build.exilus || null
    }, gain);
  }

  /**
   * @param weapon {dmg:{impact,puncture,slash,...}, total, cc, cd, sc, ms, fr}
   * @param slots  [{polarity, mod:{mod, rank}}]
   * @param opts   {str} 战甲技能强度（100 = 原值），显赫武器基础伤害按它缩放
   */
  /** 同伴 / 曲翼的「本体属性」：吃同类 MOD（强化活力、Calculated Redirection…），
   *  口径与战甲一致——百分比叠在基础值上。slots 里每项为 { mod, rank }。 */
  function computeBody(unit, slots) {
    var sums = { hp: 0, shield: 0, armor: 0, energy: 0 };
    var counts = setCounts(slots);
    (slots || []).forEach(function (slot) {
      if (!slot || !slot.mod) return;
      // 槽位里的 mod 有两种写法：{mod:{…},rank} 与 {…mod对象…}，这里都兼容
      var mm = slot.mod.mod ? slot.mod.mod : slot.mod;
      var rk = slot.mod.mod ? slot.mod.rank : slot.rank;
      statEntries(mm, rk, setMult(mm, counts)).forEach(function (ent) {
        if (sums[ent.k] == null) return;
        sums[ent.k] += ent.v;      // 本体属性都是百分比
      });
    });
    var out = {
      hp: Math.round((unit.hp || 0) * (1 + sums.hp / 100)),
      sh: Math.round((unit.sh || 0) * (1 + sums.shield / 100)),
      ar: Math.round((unit.ar || 0) * (1 + sums.armor / 100)),
      pw: Math.round((unit.pw || 0) * (1 + sums.energy / 100)),
      pct: { hp: sums.hp, shield: sums.shield, armor: sums.armor, energy: sums.energy }
    };
    out.dr = out.ar ? Math.round((out.ar / (out.ar + 300)) * 1000) / 10 : 0;
    return out;
  }

  function computePanel(weapon, slots, opts) {
    var strMult = ((opts && opts.str ? opts.str : 100) / 100);
    // 赋能等外部来源的无条件加成：[{key, unit, value}]（与 MOD 词条同构）
    var arcEntries = (opts && opts.arcStats) || [];
    var sums = { dmg: 0, crit: 0, critdmg: 0, status: 0, ms: 0, fr: 0 };
    var bonus = (opts && opts.bonus) || {};   // 源力石等「百分点」加成，直接加到对应 sum
    var bonusElem = {};                       // 源力石的元素伤害加成（如 +30% 电击）
    Object.keys(bonus).forEach(function (k) {
      if (sums[k] != null) sums[k] += bonus[k];
      else if (k.indexOf('dmg_') === 0) bonusElem[k.slice(4)] = (bonusElem[k.slice(4)] || 0) + bonus[k];
    });
    var counts = setCounts(slots);
    var extraPct = {};   // 百分比型（如 +60% 弹匣容量）
    var extraFlat = {};  // 平铺型（如 +3 攻击范围 / +0.8 穿透）
    var elements = [];       // [{key, val}] 按槽位顺序
    var rawDmg = weapon.dmg || {};
    var base = {};
    Object.keys(rawDmg).forEach(function (k) { base[k] = rawDmg[k] * strMult; });
    var baseTotal = (weapon.total || Object.keys(base).reduce(function (s, k) { return s + base[k]; }, 0)) * strMult;

    (slots || []).forEach(function (slot) {
      if (!slot || !slot.mod) return;
      var ents = statEntries(slot.mod.mod, slot.mod.rank, setMult(slot.mod.mod, counts));
      ents.forEach(function (ent) {
        var k = ent.k, v = ent.v;
        if (k === 'dmg' || k === 'crit' || k === 'critdmg' ||
            k === 'status' || k === 'ms' || k === 'fr' || k === 'atkspd') {
          if (k === 'fr' || k === 'atkspd') sums.fr += v;
          else sums[k] += v;
        } else if (EXTRA_STATS[k]) {
          if (ent.unit === '%') extraPct[k] = (extraPct[k] || 0) + v;
          else extraFlat[k] = (extraFlat[k] || 0) + v;
        } else if (k.indexOf('dmg_') === 0) {
          // 先存百分比，等 +伤害 汇总后再折算（元素伤害同样吃 +伤害 mod）
          elements.push({ key: k.slice(4), pct: v });
        }
      });
    });

    Object.keys(bonusElem).forEach(function (el) {
      elements.push({ key: el, pct: bonusElem[el] });
    });

    // 武器自带的元素伤害也算一条（放在 mod 之后，符合游戏内合成顺序的近似）
    var dmgMult = 1 + sums.dmg / 100;
    Object.keys(base).forEach(function (k) {
      if (k === 'impact' || k === 'puncture' || k === 'slash' || k === 'total') return;
      if (SINGLE[k] || ELEM_CN[k]) {
        elements.push({ key: k, val: base[k] * dmgMult, innate: true, combo: !SINGLE[k] });
      }
    });
    // mod 带来的元素：基数 = 武器基础总伤害 × (1 + Σ伤害%) × 元素百分比
    elements.forEach(function (e) {
      if (e.pct != null) e.val = round2(baseTotal * dmgMult * e.pct / 100);
    });

    // 合成：按出现顺序两两配对（前两个单元素优先）
    var singles = elements.filter(function (e) { return SINGLE[e.key]; });
    var fixed = elements.filter(function (e) { return !SINGLE[e.key]; });
    var merged = [];
    for (var i = 0; i < singles.length; i++) {
      var a = singles[i], b = singles[i + 1];
      if (b && COMBO[a.key + '+' + b.key]) {
        merged.push({ key: COMBO[a.key + '+' + b.key], val: a.val + b.val });
        i++;
      } else {
        merged.push(a);
      }
    }

    var dmg = {};
    Object.keys(base).forEach(function (k) {
      if (k === 'impact' || k === 'puncture' || k === 'slash' || k === 'total') return;
      if (SINGLE[k] || COMBO['x+' + k]) return;
      dmg[k] = round2(base[k] * (1 + sums.dmg / 100));
    });
    ['impact', 'puncture', 'slash'].forEach(function (k) {
      if (base[k]) dmg[k] = round2(base[k] * (1 + sums.dmg / 100));
    });
    merged.forEach(function (e) { dmg[e.key] = round2((dmg[e.key] || 0) + e.val); });
    fixed.forEach(function (e) {
      dmg[e.key] = round2((dmg[e.key] || 0) + e.val);
    });

    var total = Object.keys(dmg).reduce(function (s, k) { return s + dmg[k]; }, 0);

    var cc = weapon.cc * (1 + sums.crit / 100);
    var cd = weapon.cd * (1 + sums.critdmg / 100);
    var sc = weapon.sc * (1 + sums.status / 100);
    var ms = weapon.ms * (1 + sums.ms / 100);
    var fr = weapon.fr * (1 + sums.fr / 100);

    // 暴击期望：1 + cc*(cd-1)。官方口径下该式对 cc ≤ 100%（黄暴）与 100%~200%（橙暴）
    // 都成立——例如 cc 150% / cd 2x：50% 黄暴(2x) + 50% 橙暴(3x) 平均值正是 2.5。
    var critAvg = 1 + (cc / 100) * (cd - 1);

    var order = ['impact', 'puncture', 'slash'];
    Object.keys(ELEM_CN).forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
    var list = [];
    order.forEach(function (k) {
      if (dmg[k]) list.push({ key: k, cn: ELEM_CN[k] || k, val: dmg[k] });
    });
    Object.keys(dmg).forEach(function (k) {
      if (!ELEM_CN[k]) list.push({ key: k, cn: k, val: dmg[k] });
    });

    // 弹匣 / 装填 / 穿透 / 范围 / 连击 / 投射物速度
    // 赋能的静态词条并进同一套桶（百分比 / 平铺分开）
    arcEntries.forEach(function (e) {
      if (e.unit === '%') extraPct[e.key] = (extraPct[e.key] || 0) + e.value;
      else extraFlat[e.key] = (extraFlat[e.key] || 0) + e.value;
    });

    var extra = [];
    Object.keys(EXTRA_STATS).forEach(function (k) {
      var def = EXTRA_STATS[k];
      var baseVal = weapon[def[3] || k];
      var pct = extraPct[k] || 0;
      var flat = extraFlat[k] || 0;
      var out;
      if (def[2] === 'div') out = (baseVal || 0) / (1 + pct / 100);
      else out = (baseVal || 0) * (1 + pct / 100) + flat;   // 平铺值直接相加（攻击范围 +3 就是 +3 m）
      if (!baseVal && !pct && !flat) return;
      extra.push({ key: k, cn: def[0], unit: def[1], val: Math.round(out * 100) / 100, base: baseVal });
    });

    var baseDmg = {};
    Object.keys(dmg).forEach(function (k) { baseDmg[k] = round2((base[k] || 0)); });

    return {
      base: round2(baseTotal),
      baseDmg: baseDmg,
      extra: extra,
      setCounts: counts,
      dmg: dmg,
      dmgList: list,
      total: round2(total),
      cc: round2(cc),
      cd: round2(cd),
      sc: round2(sc),
      ms: round2(ms),
      fr: Math.round(fr * 100) / 100,
      critAvg: Math.round(critAvg * 100) / 100,
      str: opts && opts.str ? opts.str : 100
    };
  }

  var api = {
    BASE_CAPACITY: BASE_CAPACITY,
    ELEM_CN: ELEM_CN,
    COMBO: COMBO,
    statMap: statMap,
    statEntries: statEntries,
    STANCE_GAIN: STANCE_GAIN,
    STANCE_MATCH_MULT: STANCE_MATCH_MULT,
    setCounts: setCounts,
    setMult: setMult,
    capacity: capacity,
    used: used,
    formaPlan: formaPlan,
    computePanel: computePanel,
    computeBody: computeBody
  };

  root.WFWeaponEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
