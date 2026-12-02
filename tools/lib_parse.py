# -*- coding: utf-8 -*-
"""统一 mod 词条解析库。

build_data / build_gear / build_comp / build_weapons 共用这一套解析规则，
避免四个脚本各写一份、逐渐走样（2026-12 审查发现「暴击伤害」「处决伤害」
等词条被当成通用 +伤害 就是各写一份的后果）。

行结构（data/*.js 里的 s 字段）：
    [key, label, unit, values, mode]
      key    None = 未建模
      label  规范中文名（未知词条保留原文）
      unit   '%' 百分比 | 's' 秒 | 'm' 米 | '' 平铺 | 'x' 倍率
      values 各等级数值（长度 = mod.r + 1）
      mode   'p' 已计入面板 / 'd' 已解析、仅展示 / 'n' 未建模

`parse_rows()` 负责把官方 levelStats（每级一组文本行）变成上面这种行：
  * 数值行按「词条身份」跨等级对齐，某级缺行时向前/向后补齐；
  * 不是数值行的描述碎片（「s.」「.」「+0.5」等）直接跳过，不占行；
  * 解析不出 key 但确实是数值词条的，保留 mode='n'，不静默丢弃。
"""

import re
import unicodedata

TAG_RE = re.compile(r'<[^<>]{1,48}>')
# 符号、数值、单位、剩余标签；标签里允许出现「+2.7% 光束范围」这种混合文本
VALUE_ANY = re.compile(r'([+\-−])?\s*(\d+(?:[.,]\d+)?)\s*(%|％|秒|米|x|×)?\s*([^\d]*)$')
VALUE_RE = re.compile(
    r'^\s*([+\-−]?)\s*(\d+(?:[.,]\d+)?)\s*(%|％|秒|米|x|×)?\s*(.*)$',
    re.I)
CJK_RE = re.compile(r'[\u4e00-\u9fff]')
ALPHA_RE = re.compile(r'[A-Za-z]')
PAREN_RE = re.compile(r'\s*[（(][^（）()]*[）)]\s*$')

# ---------------------------------------------------------------- 词条表

FRAME_P = {'hp', 'shield', 'armor', 'energy', 'str', 'dur', 'rng', 'eff', 'sprint', 'cast'}

WEAPON_P = {
    'dmg', 'crit', 'critdmg', 'status', 'ms', 'firerate', 'atkspd',
    'mag', 'reload', 'punch', 'range', 'combo', 'projspeed',
    'dmg_impact', 'dmg_puncture', 'dmg_slash',
    'dmg_heat', 'dmg_cold', 'dmg_electricity', 'dmg_toxin',
    'dmg_blast', 'dmg_radiation', 'dmg_gas', 'dmg_magnetic',
    'dmg_viral', 'dmg_corrosive',
}

WEAPON_D = {
    'heavy_eff', 'heavy_ready', 'initial_combo', 'combo_chance', 'ammo_max',
    'recoil', 'accuracy', 'zoom', 'status_dur', 'status_aim', 'status_air',
    'dmg_headshot', 'dmg_body', 'dmg_execute', 'dmg_status', 'dmg_slide',
    'dmg_ground', 'dmg_channel', 'dmg_stealth', 'dmg_heavy', 'dmg_block',
    'dmg_weakpoint', 'dmg_amp', 'crit_slide', 'crit_aim', 'crit_heavy',
    'crit_weakpoint', 'crit_ground', 'res_physical', 'block_amount',
    'convert_impact', 'convert_puncture', 'convert_slash',
    'faction_grineer', 'faction_corpus', 'faction_infested', 'faction_orokin',
    'faction_murmur', 'faction_sentient', 'explosion_chance', 'explosion_radius',
    'ms_fixed', 'shield_recharge', 'shield_delay', 'energy_regen', 'health_regen',
    'movement', 'knockdown_resist', 'tau_resist', 'enemy_radar', 'loot_radar',
    'res_heat', 'res_cold', 'res_electricity', 'res_toxin', 'res_blast',
    'res_radiation', 'res_gas', 'res_magnetic', 'res_viral', 'res_corrosive',
    'parkour', 'aim_glide', 'slide', 'friction', 'gravity',
}

KEY_CN = {
    'hp': '生命值', 'shield': '护盾容量', 'armor': '护甲', 'energy': '能量上限',
    'str': '技能强度', 'dur': '技能持续时间', 'rng': '技能范围', 'eff': '技能效率',
    'sprint': '冲刺速度', 'cast': '施法速度',
    'dmg': '伤害', 'crit': '暴击几率', 'critdmg': '暴击伤害', 'status': '触发几率',
    'ms': '多重射击', 'firerate': '射速', 'atkspd': '攻击速度', 'mag': '弹匣容量',
    'reload': '装填速度', 'punch': '穿透', 'range': '攻击范围', 'combo': '连击时间', '光束范围': 'range',
    'projspeed': '投射物速度',
    'dmg_impact': '冲击伤害', 'dmg_puncture': '穿刺伤害', 'dmg_slash': '切割伤害',
    'dmg_heat': '火焰伤害', 'dmg_cold': '冰冻伤害', 'dmg_electricity': '电击伤害',
    'dmg_toxin': '毒素伤害', 'dmg_blast': '爆炸伤害', 'dmg_radiation': '辐射伤害',
    'dmg_gas': '毒气伤害', 'dmg_magnetic': '磁力伤害', 'dmg_viral': '病毒伤害',
    'dmg_corrosive': '腐蚀伤害',
    'heavy_eff': '重击效率', 'heavy_ready': '重击准备速度',
    'initial_combo': '初始连击', 'combo_chance': '连击数几率',
    'ammo_max': '弹药最大值', 'recoil': '武器后坐力', 'accuracy': '精准度',
    'zoom': '变焦', 'status_dur': '触发时间', 'status_aim': '瞄准时触发几率',
    'status_air': '对浮空敌人的触发几率',
    'dmg_headshot': '爆头伤害', 'dmg_body': '击身伤害', 'dmg_execute': '处决伤害',
    'dmg_status': '异常状态伤害', 'dmg_slide': '滑行攻击伤害',
    'dmg_ground': '震地攻击伤害', 'dmg_channel': '导引伤害',
    'dmg_stealth': '隐身时伤害', 'dmg_heavy': '重击时近战伤害',
    'dmg_block': '伤害格挡', 'dmg_weakpoint': '弱点伤害', 'dmg_amp': '增幅器伤害',
    'crit_slide': '滑行攻击暴击几率', 'crit_aim': '瞄准时暴击几率',
    'crit_heavy': '重击时暴击几率', 'crit_weakpoint': '弱点暴击几率',
    'crit_ground': '震地攻击暴击几率',
    'res_physical': '物理伤害抗性', 'block_amount': '伤害格挡',
    'convert_impact': '伤害转换为冲击', 'convert_puncture': '伤害转换为穿刺',
    'convert_slash': '伤害转换为切割',
    'faction_grineer': '对 Grineer 伤害', 'faction_corpus': '对 Corpus 伤害',
    'faction_infested': '对 Infested 伤害', 'faction_orokin': '对 Orokin 伤害',
    'faction_murmur': '对 Murmur 伤害', 'faction_sentient': '对 Sentient 伤害',
    'explosion_chance': '爆炸几率', 'explosion_radius': '爆炸范围',
    'ms_fixed': '多重射击无法变动', 'shield_recharge': '护盾恢复',
    'shield_delay': '护盾恢复延迟', 'energy_regen': '能量恢复率',
    'health_regen': '生命恢复率',
}

# 中文标签 -> key（先全等，再按最长前缀匹配）
CN = {
    '生命值': 'hp', '最大生命值': 'hp', '护盾容量': 'shield', '最大护盾容量': 'shield',
    '护甲': 'armor', '护甲值': 'armor', '能量': 'energy', '最大能量': 'energy',
    '技能强度': 'str', '技能持续时间': 'dur', '技能范围': 'rng', '技能效率': 'eff',
    '冲刺速度': 'sprint', '施法速度': 'cast', '技能释放速度': 'cast',
    '伤害': 'dmg', '基础伤害': 'dmg', '近战伤害': 'dmg', '武器伤害': 'dmg',
    '暴击几率': 'crit', '暴击伤害': 'critdmg',
    '触发几率': 'status', '最终触发几率': 'status',
    '多重射击': 'ms', '多重射击无法变动': 'ms_fixed',
    '射速': 'firerate', '攻击速度': 'atkspd', '弹匣容量': 'mag',
    '装填速度': 'reload', '霰弹枪装填速度': 'reload',
    '穿透': 'punch', '攻击范围': 'range', '连击时间': 'combo', '连击持续时间': 'combo', '光束范围': 'range',
    '投射物速度': 'projspeed',
    '冲击伤害': 'dmg_impact', '穿刺伤害': 'dmg_puncture', '切割伤害': 'dmg_slash',
    '火焰伤害': 'dmg_heat', '冰冻伤害': 'dmg_cold', '电击伤害': 'dmg_electricity',
    '毒素伤害': 'dmg_toxin', '爆炸伤害': 'dmg_blast', '辐射伤害': 'dmg_radiation',
    '毒气伤害': 'dmg_gas', '磁力伤害': 'dmg_magnetic', '病毒伤害': 'dmg_viral',
    '腐蚀伤害': 'dmg_corrosive',
    '重击效率': 'heavy_eff', '重击准备速度': 'heavy_ready', '初始连击': 'initial_combo',
    '连击数几率': 'combo_chance', '弹药最大值': 'ammo_max', '武器后坐力': 'recoil',
    '精准度': 'accuracy', '变焦': 'zoom', '触发时间': 'status_dur',
    '爆炸率': 'explosion_chance', '爆炸范围': 'explosion_radius',
    '爆炸半径': 'explosion_radius',
    '爆头伤害': 'dmg_headshot', '击身伤害': 'dmg_body', '处决伤害': 'dmg_execute',
    '异常状态伤害': 'dmg_status', '滑行攻击伤害': 'dmg_slide',
    '震地攻击伤害': 'dmg_ground', '导引伤害': 'dmg_channel',
    '隐身时伤害': 'dmg_stealth', '在重击时的近战伤害': 'dmg_heavy',
    '伤害格挡': 'block_amount', '弱点伤害': 'dmg_weakpoint',
    '滑行攻击暴击几率': 'crit_slide', '瞄准时暴击几率': 'crit_aim',
    '瞄准时的暴击几率和伤害': 'crit_aim', '弱点暴击几率': 'crit_weakpoint',
    '物理伤害抗性': 'res_physical', '护盾恢复': 'shield_recharge',
    '护盾恢复延迟': 'shield_delay', '能量恢复率': 'energy_regen',
    '生命恢复率': 'health_regen',
    '对浮空敌人的触发几率': 'status_air', '瞄准时的触发几率': 'status_aim',
}

# 英文标签（战甲数据用英文 levelStats）
EN = {
    'health': 'hp', 'max health': 'hp', 'maximum health': 'hp', 'shield capacity': 'shield',
    'max shield capacity': 'shield', 'shield': 'shield',
    'armor': 'armor', 'energy max': 'energy', 'power': 'energy',
    'ability strength': 'str', 'ability duration': 'dur',
    'ability range': 'rng', 'ability efficiency': 'eff',
    'sprint speed': 'sprint', 'casting speed': 'cast',
    'ability casting speed': 'cast',
    'damage': 'dmg', 'melee damage': 'dmg',
    'critical chance': 'crit', 'critical damage': 'critdmg',
    'status chance': 'status', 'multishot': 'ms', 'fire rate': 'firerate',
    'attack speed': 'atkspd', 'magazine capacity': 'mag', 'reload speed': 'reload',
    'punch through': 'punch', 'range': 'range', 'combo duration': 'combo',
    'projectile speed': 'projspeed',
    'impact damage': 'dmg_impact', 'puncture damage': 'dmg_puncture',
    'slash damage': 'dmg_slash', 'heat damage': 'dmg_heat',
    'cold damage': 'dmg_cold', 'electricity damage': 'dmg_electricity',
    'toxin damage': 'dmg_toxin', 'blast damage': 'dmg_blast',
    'radiation damage': 'dmg_radiation', 'gas damage': 'dmg_gas',
    'magnetic damage': 'dmg_magnetic', 'viral damage': 'dmg_viral',
    'corrosive damage': 'dmg_corrosive',
    'heavy attack efficiency': 'heavy_eff', 'heavy attack wind up speed': 'heavy_ready',
    'initial combo': 'initial_combo', 'combo count chance': 'combo_chance',
    'ammo maximum': 'ammo_max', 'weapon recoil': 'recoil', 'accuracy': 'accuracy',
    'zoom': 'zoom', 'status duration': 'status_dur',
    'shield recharge delay': 'shield_delay', 'shield recharge': 'shield_recharge',
    'energy regen/s': 'energy_regen', 'health regen/s': 'health_regen',
    'tau resistance': 'tau_resist', 'mobility': 'movement', 'slide': 'slide',
    'friction': 'friction', 'parkour velocity': 'parkour',
    'gravity while aim gliding': 'gravity', 'aim glide/wall latch duration': 'aim_glide',
    'aim glide duration': 'aim_glide',
    'chance to resist knockdown': 'knockdown_resist',
    'faster knockdown recovery': 'knockdown_resist',
    'enemy radar': 'enemy_radar', 'loot radar': 'loot_radar',
    'damage resistance during bullet jump': 'res_physical',
    'damage resistance while dodging': 'res_physical',
    'damage resistance when knocked down': 'res_physical',
    'toxin resistance': 'res_toxin', 'heat resistance': 'res_heat',
    'cold resistance': 'res_cold', 'electricity resistance': 'res_electricity',
    'blast resistance': 'res_blast', 'radiation resistance': 'res_radiation',
}

FACTION_CN = [
    ('grineer', 'faction_grineer'), ('g 系', 'faction_grineer'),
    ('corpus', 'faction_corpus'), ('infested', 'faction_infested'),
    ('orokin', 'faction_orokin'), ('murmur', 'faction_murmur'),
    ('低语者', 'faction_murmur'), ('奥罗金', 'faction_orokin'),
    ('sentient', 'faction_sentient'),
]


# ---------------------------------------------------------------- 基础工具

def clean(text):
    if not text:
        return ''
    text = TAG_RE.sub('', str(text))
    text = unicodedata.normalize('NFKC', text)
    text = text.replace('−', '-').replace('+', '+')
    text = text.replace('＋', '+').replace('％', '%')
    return re.sub(r'\s+', ' ', text).strip().strip('"')


def unit_of(raw):
    u = (raw or '').lower()
    if u in ('%', '％'):
        return '%'
    if u in ('s', '秒'):
        return 's'
    if u in ('m', '米'):
        return 'm'
    if u in ('x', '×'):
        return 'x'
    return ''


def parse_line(text):
    """解析一行「+30% 暴击伤害」→ dict(key,label,unit,value,raw) 或 None。

    支持行首数字（DE 全量导出）与句中数字（光环等叙述式文本，取第一个数字）。
    x1.05 这类倍率行返回 unit='x'。
    """
    text = clean(text)
    if not text:
        return None
    m = VALUE_RE.match(text)
    mult = False
    if m:
        sign, num, unit, label = m.groups()
    else:
        mx = re.match(r'^[x×]\s*(\d+(?:[.,]\d+)?)\s*(.*)$', text)
        if mx:
            sign, num, unit, label = '+', mx.group(1), 'x', mx.group(2)
            mult = True
        else:
            m = VALUE_ANY.search(text)
            if not m:
                return None
            sign, num, unit, label = m.groups()
            sign = sign or '+'
    label = clean(label).strip(' .。;；,，')
    if not label:
        return None
    if not (len(CJK_RE.findall(label)) >= 2 or len(ALPHA_RE.findall(label)) >= 3):
        return None
    value = float(num.replace(',', '.'))
    if sign in ('-', '−'):
        value = -value
    key = lookup(label)
    return {
        'key': key,
        'label': KEY_CN.get(key) or label,
        'unit': unit_of(unit),
        'value': value,
        'raw': text,
    }
def _norm_label(label):
    s = label.strip().strip(' .。;；')
    s = PAREN_RE.sub('', s).strip()
    return s


def lookup(label):
    """标签 → key；先精确后前缀（长词优先，避免「暴击伤害」命中「伤害」）。"""
    label = label.strip()
    if label in CN:
        return CN[label]
    short = _norm_label(label)
    if short in CN:
        return CN[short]
    low = short.lower().rstrip('.')
    if low in EN:
        return EN[low]
    # 前缀匹配：取最长命中的词条
    best = None
    for k in CN:
        if short.startswith(k) and (best is None or len(k) > len(best)):
            best = k
    if best:
        return CN[best]
    for k in EN:
        if low.startswith(k) and (best is None or len(k) > len(best)):
            best = k
    if best:
        return EN[best]
    if '伤害转换为' in label:
        if '穿刺' in label:
            return 'convert_puncture'
        if '切割' in label:
            return 'convert_slash'
        if '冲击' in label:
            return 'convert_impact'
    if label.startswith('对') and '伤害' in label:
        low2 = label.lower()
        for token, key in FACTION_CN:
            if token in low2:
                return key
        return 'faction_other'
    return None


def mode_of(key, domain='weapon'):
    if key is None:
        return 'n'
    if domain == 'frame':
        return 'p' if key in FRAME_P else 'd'
    if domain == 'companion':
        if key in FRAME_P or key in WEAPON_P:
            return 'p'
        return 'd' if key in WEAPON_D else 'n'
    if key in WEAPON_P:
        return 'p'
    return 'd' if key in WEAPON_D else 'n'


def label_of(key, fallback):
    if key:
        return KEY_CN.get(key, fallback)
    return fallback


def parse_rows(levels, domain='weapon'):
    """官方 levelStats（每级一组文本）→ 对齐后的行。

    levels: [{'stats': ['+30% Health', ...]}, ...] 或 [['+30% Health'], ...]
    返回 [[key, label, unit, [values...], mode], ...]
    """
    ranks = []
    for lv in levels or []:
        lines = lv.get('stats') if isinstance(lv, dict) else lv
        parsed = []
        for line in lines or []:
            item = parse_line(line)
            if not item:
                continue
            ident = (item['key'] or 'x:' + _norm_label(item['label']).lower())
            parsed.append((ident, item))
        ranks.append(parsed)

    # 词条出现顺序：首级优先，后出现的追加
    order = []
    seen = set()
    for rank in ranks:
        for ident, item in rank:
            if ident not in seen:
                seen.add(ident)
                order.append(ident)

    rows = []
    for ident in order:
        vals = []
        label = unit = None
        found_any = False
        # 先收集每个等级
        per = []
        for rank in ranks:
            hit = None
            for iid, item in rank:
                if iid == ident:
                    hit = item
                    break
            per.append(hit)
        # 第一次出现的等级之前，用最近的后续值回填（官方数据个别等级缺行）
        first = next((i for i, x in enumerate(per) if x), None)
        if first is None:
            continue
        item0 = per[first]
        for i in range(len(per)):
            item = per[i] if per[i] else per[max(first, i - 1)] if i >= first else per[first]
            if item is None:
                vals.append(0)
                continue
            found_any = True
            label = label or item['label']
            unit = unit or item['unit']
            vals.append(item['value'])
        if not found_any:
            continue
        key = item0['key']
        rows.append([key, label_of(key, item0['label']), unit or '', vals,
                     mode_of(key, domain)])
    return rows


def parse_rows_from_zh(levels, domain='weapon'):
    """中文 levelStats 与英文同构，直接复用。"""
    return parse_rows(levels, domain)


def coverage(rows, levels):
    """(词条行数, 未建模行数, 总数值行数)，给构建脚本打印命中率用。"""
    total = 0
    for lv in levels or []:
        for line in (lv.get('stats') if isinstance(lv, dict) else lv) or []:
            if VALUE_RE.match(clean(line)):
                total += 1
    return len(rows), sum(1 for r in rows if r[4] == 'n'), total
