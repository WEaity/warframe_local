/*!
 * WFEngine — Warframe 战甲配卡 / 面板 / 极化计算内核
 * 纯函数，不依赖 DOM，可在浏览器和 Node 中运行。
 */
(function (root) {
  'use strict';

  var POLARITY = {
    madurai: { glyph: 'V', name: 'Madurai', cn: '玛达莱', color: '#e0574c' },
    vazarin: { glyph: 'D', name: 'Vazarin', cn: '瓦扎林', color: '#4d9be6' },
    naramon: { glyph: '—', name: 'Naramon', cn: '纳拉蒙', color: '#e0b84c' },
    zenurik: { glyph: '=', name: 'Zenurik', cn: '泽努里克', color: '#4fc6c0' },
    umbra:   { glyph: '✧', name: 'Umbra',   cn: '暗影',   color: '#a06fe0' },
    unairu:  { glyph: '◆', name: 'Unairu',  cn: '乌奈鲁', color: '#c98c5e' },
    // 兽类爪击姿态槽的默认极性（所有 Posture Mod 都是这个极性）
    penjaga: { glyph: '爪', name: 'Penjaga', cn: '兽格',  color: '#8fbf7a' },
    // 万能极性（Omni）：任何 mod 都算匹配，消耗一律减半
    omni:    { glyph: '（）', name: 'Omni',  cn: '万能',   color: '#b9c6d2', any: true }
  };

  var BASE_CAPACITY = 30;   // 30 级战甲的基础容量
  var REACTOR_MULT = 2;     // Orokin 反应堆
  var EFF_CAP = 175;        // 技能效率上限
  var EFF_FLOOR_ENERGY = 0.25;

  /* ---------- 基础工具 ---------- */

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function round1(v) { return Math.round(v * 10) / 10; }

  /** mod 在指定等级下的消耗 */
  function modDrain(mod, rank) {
    if (!mod) return 0;
    var r = clamp(rank | 0, 0, mod.r);
    return mod.d + r;
  }

  /** 取某个词条在指定等级下的数值 */
  function statValue(stat, rank) {
    var vals = stat[3];
    var r = clamp(rank | 0, 0, vals.length - 1);
    return vals[r];
  }

  /** 槽位极性与 mod 极性是否匹配（万能槽位对所有 mod 都匹配） */
  /**
   * 极性关系：match（匹配）/ penalty（不匹配）/ none（无极性或万能+暗影）
   * 万能槽对所有 mod 都算匹配，但「万能极性不能作用于 Umbra 极性」，
   * 所以暗影 mod 放进万能槽 = 不减半也不惩罚，按原价。
   */
  function polRelation(mod, slotPolarity) {
    if (!mod || !mod.p || !slotPolarity) return 'none';
    if (slotPolarity === 'omni') return mod.p === 'umbra' ? 'none' : 'match';
    return mod.p === slotPolarity ? 'match' : 'penalty';
  }

  function polMatch(mod, slotPolarity) {
    return polRelation(mod, slotPolarity) === 'match';
  }

  /**
   * 上阵消耗：
   *  - 极性匹配：减半，向上取整（官方：reduce by 50%, rounded up）
   *  - 极性不匹配：+25%，四舍五入（官方：increase by 25%, rounded to the nearest integer）
   *  - 无极性 / 万能槽里的暗影 mod：原价
   */
  function slotCost(mod, rank, slotPolarity) {
    var d = modDrain(mod, rank);
    var rel = polRelation(mod, slotPolarity);
    if (rel === 'match') return Math.ceil(d / 2);
    if (rel === 'penalty') return Math.round(d * 1.25);
    return d;
  }

  /**
   * 光环提供的容量（官方）：
   *  - 匹配：翻倍
   *  - 不匹配：只有 80%，向下取整（drain 5 → 4，drain 9 → 7）
   *  - 无极性 / 万能槽里的暗影光环：原值
   */
  function auraGain(mod, rank, auraPolarity) {
    if (!mod) return 0;
    var d = modDrain(mod, rank);
    var rel = polRelation(mod, auraPolarity);
    if (rel === 'match') return d * 2;
    if (rel === 'penalty') return Math.floor(d * 0.8);
    return d;
  }

  /* ---------- 容量 ---------- */

  /**
   * @param {object} build {reactor, aura:{polarity, mod:{mod,rank}}, slots:[...], exilus:{...}}
   */
  function capacity(build) {
    var base = BASE_CAPACITY * (build.reactor ? REACTOR_MULT : 1);
    var gain = build.aura && build.aura.mod
      ? auraGain(build.aura.mod.mod, build.aura.mod.rank, build.aura.polarity)
      : 0;
    // Jade 有第二个光环槽（官方槽位表），两份容量相加
    var gain2 = build.aura2 && build.aura2.mod
      ? auraGain(build.aura2.mod.mod, build.aura2.mod.rank, build.aura2.polarity)
      : 0;
    return { base: base, auraGain: gain + gain2, total: base + gain + gain2 };
  }

  /** 全部上阵 mod 的消耗合计 */
  function usedCapacity(build) {
    var used = 0, rows = [];
    var slots = (build.slots || []).concat(build.exilus ? [build.exilus] : []);
    slots.forEach(function (slot, i) {
      if (!slot || !slot.mod) return;
      var c = slotCost(slot.mod.mod, slot.mod.rank, slot.polarity);
      used += c;
      var drain = modDrain(slot.mod.mod, slot.mod.rank);
      rows.push({
        index: i, name: slot.mod.mod.n, cost: c, drain: drain,
        relation: polRelation(slot.mod.mod, slot.polarity)
      });
    });
    return { used: used, rows: rows };
  }

  /* ---------- 套装加成 ---------- */

  /** 统计各套装上了几件：{Umbra: 3} */
  function setCounts(mods) {
    var counts = {};
    (mods || []).forEach(function (entry) {
      var mod = entry && entry.mod;
      if (!mod || !mod.set) return;
      counts[mod.set] = (counts[mod.set] || 0) + 1;
    });
    return counts;
  }

  /**
   * 单张 mod 的套装倍率。
   * mod.sv 是集齐 2 件、3 件时对自身数值的额外百分比（DE 数据 modSetValues），
   * 例如 Umbral Vitality [0.3, 0.8]：2 件 ×1.3、3 件 ×1.8；只有 1 件时不加成。
   */
  function setMult(mod, counts) {
    if (!mod || !mod.set || !mod.sv || !mod.sv.length) return 1;
    var n = (counts && counts[mod.set]) || 0;
    if (n < 2) return 1;
    var idx = Math.min(n - 2, mod.sv.length - 1);
    return 1 + mod.sv[idx];
  }

  /* ---------- 面板 ---------- */

  /**
   * 计算面板数值。
   * @param {object} frame 战甲基础数据
   * @param {Array}  mods  [{mod, rank}]  已上阵的 mod（含光环，光环不参与面板）
   */
  function computePanel(frame, mods) {
    var sums = { hp: 0, shield: 0, armor: 0, energy: 0, sprint: 0, str: 0, dur: 0, rng: 0, eff: 0, cast: 0 };
    var counts = setCounts(mods);
    (mods || []).forEach(function (entry) {
      if (!entry || !entry.mod) return;
      var mod = entry.mod;
      // 光环按 build_data.py 的 AURA_PANEL 白名单进面板（Physique / Stand United /
      // Sprint Boost / Power Donation）；敌人减益类（Corrosive Projection 等）键为 null，自然跳过
      var mult = setMult(mod, counts);
      (mod.s || []).forEach(function (stat) {
        var key = stat[0];
        if (!key || !(key in sums)) return;
        var v = statValue(stat, entry.rank) * mult;
        if (stat[2] === 'x') v = (v - 1) * 100;   // x1.05 → +5%
        sums[key] += v;
      });
    });

    var hp = Math.round(frame.h * (1 + sums.hp / 100));
    var shield = Math.round(frame.s * (1 + sums.shield / 100));
    var armor = Math.round(frame.a * (1 + sums.armor / 100));
    var energy = Math.round(frame.e * (1 + sums.energy / 100));
    var sprint = Math.round(frame.sp * (1 + sums.sprint / 100) * 100) / 100;

    var str = 100 + sums.str;
    var dur = 100 + sums.dur;
    var rng = 100 + sums.rng;
    var eff = Math.min(EFF_CAP, 100 + sums.eff);
    var costFactor = clamp(2 - eff / 100, EFF_FLOOR_ENERGY, 2);

    return {
      hp: hp, shield: shield, armor: armor, energy: energy, sprint: sprint,
      str: round1(str), dur: round1(dur), rng: round1(rng), eff: round1(eff),
      costFactor: Math.round(costFactor * 100) / 100,
      dr: Math.round((armor / (armor + 300)) * 1000) / 10,
      sums: sums,
      setCounts: counts
    };
  }

  /* ---------- 技能面板 ---------- */

  var NUM_RE = /(\d+(?:\.\d+)?)/g;
  var VELOCITY_SPLIT = /(\d+(?:\.\d+)?\s*m\/s)/;

  /** 把文本里的数值按倍率缩放（m/s 这类速度不受技能属性影响，原样保留） */
  function scaleText(text, mult) {
    if (!text || mult === 1) return text || '';
    return String(text).split('\n').map(function (line) {
      return line.split(VELOCITY_SPLIT).map(function (part, i) {
        if (i % 2) return part;
        return part.replace(NUM_RE, function (m) {
          return String(trimNum(parseFloat(m) * mult));
        });
      }).join('');
    }).join('\n');
  }

  function trimNum(n) {
    if (Math.abs(n - Math.round(n)) < 1e-9) return Math.round(n);
    return Math.round(n * 100) / 100;
  }

  /** 把「8 / 12 / 15 / 25 m」这类分级写法折成末级「25 m」，保留后面的说明 */
  function shortLine(line) {
    var m = /^([\d.]+(?:\s*\/\s*[\d.]+)*)\s*(.*)$/.exec(line);
    if (!m) return { num: null, rest: line, text: line };
    var parts = m[1].split('/');
    var last = parseFloat(parts[parts.length - 1].trim());
    var rest = m[2] || '';
    return { num: last, rest: rest, text: String(last) + (rest ? ' ' + rest : '') };
  }

  /** 把「20 m (initial target range)」拆成数值与括注 */
  function splitHint(line) {
    var m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(line);
    if (m) return { value: m[1], hint: m[2] };
    return { value: line, hint: '' };
  }

  function lines(text) {
    return String(text || '').split('\n')
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s && s !== 'N/A'; });
  }

  /**
   * 技能面板：wiki 的基础数值按当前面板缩放。
   * @param list  [{n,k,c,d,s,r,t,m,a}]（powers.js 的一条）
   * @param panel computePanel 的结果（str/dur/rng/costFactor）
   */
  function computeAbilities(list, panel) {
    var str = (panel && panel.str) || 100;
    var dur = (panel && panel.dur) || 100;
    var rng = (panel && panel.rng) || 100;
    var factor = (panel && panel.costFactor) || 1;

    return (list || []).map(function (a) {
      var groups = [];
      function add(label, raw, mult) {
        var base = lines(raw);
        if (!base.length) return;
        var now = base.map(function (ln) { return scaleText(ln, mult); });
        groups.push({
          label: label,
          mult: mult,
          rows: base.map(function (ln, i) {
            var head = splitHint(ln);
            var b = shortLine(head.value);
            var n = shortLine(scaleText(head.value, mult));
            return {
              label: head.hint,
              base: b.text,
              now: n.text,
              changed: b.text !== n.text,
              full: ln,
              fullNow: now[i]
            };
          })
        });
      }
      add('技能强度', a.s, str / 100);
      add('技能范围', a.r, rng / 100);
      add('技能持续', a.t, dur / 100);

      var misc = lines(a.m);
      // 持续型技能（显赫武器、女武神狂怒等）的每秒蓝耗：
      // 官方公式 M = B × (2 − 效率) × (1 / 持续倍率)
      var drainBase = null;
      var blob = (a.d || '') + '\n' + (a.m || '');
      var dm = blob.match(/Drain per second:\s*([\d.]+)/i) ||
               blob.match(/Energy Drain:\s*([\d.]+)/i);
      if (dm) drainBase = parseFloat(dm[1]);
      return {
        name: a.n,
        key: a.k,
        augments: a.a || [],
        desc: a.d || '',
        costBase: a.c == null ? null : a.c,
        cost: a.c == null ? null : trimNum(a.c * factor),
        drainBase: drainBase,
        drain: drainBase == null ? null : trimNum(drainBase * factor * 100 / dur),
        groups: groups,
        misc: misc
      };
    });
  }

  /* ---------- 极化规划 ---------- */

  /**
   * 距离“装得下”还差多少容量，以及最省 Forma 的极化方案。
   * 规则：一个槽只能用一次 Forma，改成本槽 mod 的极性；光环槽不可极化。
   */
  /**
   * @param build  {reactor, slots, aura, exilus}
   * @param extraCap 额外容量（显赫武器的架势容量），计入总额
   */
  function formaPlan(build, extraCap) {
    var cap = capacity(build);
    var extra = extraCap || 0;
    cap.total += extra;
    var use = usedCapacity(build);
    var deficit = Math.max(0, use.used - cap.total);

    // 目标极性决定要用哪种 Forma：普通 Forma 只能施加 6 种常规极性，
    // Umbra 极性必须用 Umbra Forma，万能极性必须用 Omni Forma（游戏里是不同道具）
    function formaKind(pol) {
      return pol === 'umbra' ? 'umbra' : (pol === 'omni' ? 'omni' : 'normal');
    }

    var candidates = [];
    (build.slots || []).forEach(function (slot, i) {
      if (slot && slot.mod && polRelation(slot.mod.mod, slot.polarity) !== 'match') {
        var d = modDrain(slot.mod.mod, slot.mod.rank);
        candidates.push({
          slot: i, name: slot.mod.mod.n, polarity: slot.mod.mod.p,
          saving: slotCost(slot.mod.mod, slot.mod.rank, slot.polarity) - Math.ceil(d / 2),
          kind: 'normal', forma: formaKind(slot.mod.mod.p)
        });
      }
    });
    if (build.exilus && build.exilus.mod && polRelation(build.exilus.mod.mod, build.exilus.polarity) !== 'match') {
      var ex = build.exilus;
      var ed = modDrain(ex.mod.mod, ex.mod.rank);
      candidates.push({
        slot: 8, name: ex.mod.mod.n, polarity: ex.mod.mod.p,
        saving: slotCost(ex.mod.mod, ex.mod.rank, ex.polarity) - Math.ceil(ed / 2),
        kind: 'exilus', forma: formaKind(ex.mod.mod.p)
      });
    }

    candidates.sort(function (a, b) { return b.saving - a.saving; });

    var plan = [], acc = 0;
    for (var i = 0; i < candidates.length && acc < deficit; i++) {
      plan.push(candidates[i]);
      acc += candidates[i].saving;
    }

    var wasted = [];
    (build.slots || []).forEach(function (slot, i) {
      if (slot && slot.polarity && !slot.mod) wasted.push({ slot: i, polarity: slot.polarity });
    });
    if (build.exilus && build.exilus.polarity && !build.exilus.mod) {
      wasted.push({ slot: 8, polarity: build.exilus.polarity });
    }

    var count = { normal: 0, umbra: 0, omni: 0 };
    plan.forEach(function (p) { count[p.forma || 'normal'] += 1; });

    return {
      capacity: cap, used: use.used, deficit: deficit,
      fits: deficit === 0,
      plan: plan,
      formaCounts: count,
      saving: plan.reduce(function (s, p) { return s + p.saving; }, 0),
      canFit: acc >= deficit,
      afterPlan: use.used - acc,
      wasted: wasted
    };
  }

  /* ---------- mod 家族（同名 mod 的不同版本互斥） ---------- */

  var EDITION_EN = [/^Archon\s+/i, /^Primed\s+/i, /^Umbral\s+/i, /^Sacrificial\s+/i,
    /^Amalgam\s+/i, /^Galvanized\s+/i];
  var EDITION_CN = [/^执刑官\s+/, /^牺牲\s+/, /^暗影\s+/, /^并合\s+/, /^镀层\s+/];
  // 中文名和英文名对不上的两处：暗影「纤维」= 钢铁纤维；并合系列还会带上武器名
  var FAMILY_ALIAS = { '纤维': '钢铁纤维', 'fiber': 'steel fiber' };

  function stripEdition(text, list) {
    var out = String(text || '').replace(/\s*Prime$/i, '').trim();
    for (var i = 0; i < list.length; i++) {
      if (list[i].test(out)) { out = out.replace(list[i], '').trim(); break; }
    }
    return out;
  }

  /**
   * 返回「家族键」：同一张 mod 的各版本（普通 / Prime / 执刑官 / 暗影 / 牺牲 / 并合 / 镀层）
   * 得到同一个键，从而互斥。中文名优先（中文的版本前缀比英文规整）。
   */
  function familyKey(en, cn) {
    var key, tag;
    if (cn) { key = stripEdition(cn, EDITION_CN); tag = 'cn:'; }
    else { key = stripEdition(en, EDITION_EN).toLowerCase(); tag = 'en:'; }
    key = FAMILY_ALIAS[key] || key;
    return tag + key;
  }

  /* ---------- 导出 ---------- */

  function exportText(build, frame, panel, plan, nameFn) {
    var nm = typeof nameFn === 'function' ? nameFn : function (n) { return n; };
    var lines = [];
    lines.push('【' + nm(frame.n) + '】配卡 ' + (build.reactor ? '（带反应堆）' : '（无反应堆）'));
    lines.push('光环：' + (build.aura.mod ? nm(build.aura.mod.mod.n) + ' r' + build.aura.mod.rank : '空'));
    (build.slots || []).forEach(function (slot, i) {
      if (!slot || !slot.mod) return;
      var pol = slot.polarity ? POLARITY[slot.polarity].glyph : '·';
      lines.push('  ' + (i + 1) + '. [' + pol + '] ' + nm(slot.mod.mod.n) + ' r' + slot.mod.rank);
    });
    lines.push('面板：生命 ' + panel.hp + ' / 护盾 ' + panel.shield + ' / 护甲 ' + panel.armor +
      ' / 能量 ' + panel.energy + ' / 强度 ' + panel.str + '% / 持续 ' + panel.dur +
      '% / 范围 ' + panel.rng + '% / 效率 ' + panel.eff + '%');
    lines.push('容量：' + plan.used + '/' + plan.capacity.total +
      (plan.fits ? '（够用）' : '（缺 ' + plan.deficit + '，需 ' + plan.plan.length + ' 个 Forma）'));
    return lines.join('\n');
  }

  // 随机/通用工具
  function byName(data) {
    var map = {};
    (data.mods || []).forEach(function (m) { map[m.n] = m; });
    return map;
  }

  /* ---------- 三套配卡联合极化规划 ----------
   * 需求：三套配置共用一套槽位极性（Forma 是装备级的），所以极化建议要
   * 同时让三套都「容量不超标」，并且尽量少用 Forma；
   * 允许「极性不匹配但容量够」的情况（不匹配只是多耗 25%）。
   * 另外 MOD 在槽位之间是可以换位置的（槽位极性跟着槽走），
   * 所以每一套先求「最优摆放」再判断是否超标。
   * 武器还有额外约束：元素 MOD 的相对顺序不能变（决定复合元素），
   * 因此元素 MOD 用 pin 固定在原槽位。
   */
  function costOf(pol, modP, d) {
    if (!pol) return d;
    if (pol === 'omni') return modP === 'umbra' ? d : Math.ceil(d / 2);
    return modP === pol ? Math.ceil(d / 2) : Math.round(d * 1.25);
  }

  /** 给定槽位极性向量，求一套配置的最优摆放总消耗（元素 MOD 钉在原位） */
  function bestUsed(pols, mods) {
    var n = pols.length, i, mask, s;
    var usedMask = 0, base = 0, rest = [];
    (mods || []).forEach(function (m) {
      if (m.pin != null && m.pin >= 0 && m.pin < n && !(usedMask & (1 << m.pin))) {
        usedMask |= 1 << m.pin;
        base += costOf(pols[m.pin], m.p, m.d);
      } else {
        rest.push(m);
      }
    });
    var total = 1 << n, INF = 1e9, dp = new Array(total), nd, m2;
    for (m2 = 0; m2 < total; m2++) dp[m2] = INF;
    dp[usedMask] = base;
    for (i = 0; i < rest.length; i++) {
      nd = new Array(total);
      for (m2 = 0; m2 < total; m2++) nd[m2] = INF;
      for (mask = 0; mask < total; mask++) {
        if (dp[mask] >= INF) continue;
        for (s = 0; s < n; s++) {
          if (mask & (1 << s)) continue;
          var c = dp[mask] + costOf(pols[s], rest[i].p, rest[i].d);
          if (c < nd[mask | (1 << s)]) nd[mask | (1 << s)] = c;
        }
      }
      dp = nd;
    }
    var best = INF;
    for (m2 = 0; m2 < total; m2++) if (dp[m2] < best) best = dp[m2];
    return { used: best === INF ? 0 : best };
  }

  /**
   * configs: [{ label, cap, mods: [{name, p, d, pin}] }]
   * pols:    当前槽位极性数组（三套共用）
   * 返回：{ fits, formaCount, formaCounts, plan:[{slot,from,to,kind}], configs:[{label,cap,used,over}] }
   */
  function formaPlan3(configs, pols) {
    var n = Math.max(pols.length, 1);
    var cur = pols.slice(0, n);
    var i;
    for (i = cur.length; i < n; i++) cur[i] = null;

    function evaluate(p) {
      return (configs || []).map(function (c) {
        var r = bestUsed(p, c.mods || []);
        return { label: c.label, cap: c.cap, used: r.used, over: Math.max(0, r.used - c.cap) };
      });
    }
    function totalOver(ev) {
      var t = 0;
      ev.forEach(function (x) { t += x.over; });
      return t;
    }
    function kindOf(pol) {
      return pol === 'umbra' ? 'umbra' : (pol === 'omni' ? 'omni' : 'normal');
    }

    var ev = evaluate(cur);
    var over = totalOver(ev);
    var guard = 0;

    while (over > 0 && guard++ <= n) {
      var cands = {}, key;
      (configs || []).forEach(function (c) {
        (c.mods || []).forEach(function (m) { if (m.p) cands[m.p] = 1; });
      });
      var best = null;
      for (var s = 0; s < n; s++) {
        for (key in cands) {
          if (cur[s] === key) continue;
          var trial = cur.slice();
          trial[s] = key;
          var ev2 = evaluate(trial), over2 = totalOver(ev2);
          var score = over2 - over;
          if (!best || score < best.score) best = { slot: s, pol: key, score: score, over: over2, ev: ev2 };
        }
      }
      if (!best || best.score >= 0) break;
      cur[best.slot] = best.pol;
      ev = best.ev;
      over = best.over;
    }

    var plan = [];
    for (i = 0; i < n; i++) {
      if ((pols[i] || null) !== (cur[i] || null)) {
        plan.push({ slot: i, from: pols[i] || null, to: cur[i], kind: kindOf(cur[i]) });
      }
    }
    var counts = { normal: 0, umbra: 0, omni: 0 };
    plan.forEach(function (p) { counts[p.kind] += 1; });

    return {
      fits: over === 0,
      formaCount: plan.length,
      formaCounts: counts,
      plan: plan,
      configs: ev,
      polarities: cur
    };
  }

  var api = {
    POLARITY: POLARITY,
    BASE_CAPACITY: BASE_CAPACITY,
    EFF_CAP: EFF_CAP,
    modDrain: modDrain,
    statValue: statValue,
    setCounts: setCounts,
    setMult: setMult,
    polMatch: polMatch,
    polRelation: polRelation,
    familyKey: familyKey,
    slotCost: slotCost,
    auraGain: auraGain,
    capacity: capacity,
    usedCapacity: usedCapacity,
    computePanel: computePanel,
    formaPlan: formaPlan,
    formaPlan3: formaPlan3,
    bestUsed: bestUsed,
    exportText: exportText,
    computeAbilities: computeAbilities,
    splitHint: splitHint,
    byName: byName
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WFEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
