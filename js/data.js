/**
 * 《木心》v5 策略数值与四矛四盾对冲配置表（经千次蒙特卡洛战斗模拟校准）
 * 1. 四矛（暴击/闪避/眩晕/连击）× 四盾（抗暴击/抗闪避/抗眩晕/抗连击）真实减法对冲 + 上限封顶
 * 2. 每件掉落装备除核心主属性外，必带 1 条【专属抗性护盾】，搭配 12 格【备战行囊】随时切换克制不同 Boss！
 * 3. 30 关锯齿波浪卡点曲线：每章含 热身 -> 抗暴教学 -> 闪避考官 -> 眩晕考官 -> 暴连压力 -> 双特性守关大妖！
 */
window.MUXIN_DATA = (() => {
  const RARITIES = [
    { id: 'white',  name: '凡品', short: '白', color: '#5c5852', border: '#a8a29e', bg: '#f5f0e4', glow: 'rgba(140,132,120,0.28)', mult: 1.0,  affixCount: [0, 0], dust: 10,  exp: 14 },
    { id: 'green',  name: '良品', short: '绿', color: '#2b6e49', border: '#4f9a6e', bg: '#e6f3ea', glow: 'rgba(79,154,110,0.36)',  mult: 1.48, affixCount: [0, 1], dust: 22,  exp: 26 },
    { id: 'blue',   name: '精良', short: '蓝', color: '#25608a', border: '#488ab8', bg: '#e3eff7', glow: 'rgba(72,138,184,0.42)',  mult: 2.2,  affixCount: [1, 1], dust: 48,  exp: 50 },
    { id: 'purple', name: '珍品', short: '紫', color: '#6b3e8e', border: '#9564ba', bg: '#efe7f6', glow: 'rgba(149,100,186,0.46)', mult: 3.4,  affixCount: [1, 2], dust: 105, exp: 95 },
    { id: 'orange', name: '传说', short: '橙', color: '#b45318', border: '#d97736', bg: '#faeede', glow: 'rgba(217,119,54,0.5)',   mult: 5.4,  affixCount: [2, 2], dust: 240, exp: 185 },
    { id: 'red',    name: '神品', short: '红', color: '#a82323', border: '#c93b3b', bg: '#f9e4e4', glow: 'rgba(201,59,59,0.56)',   mult: 8.8,  affixCount: [2, 3], dust: 580, exp: 380 },
  ];

  // 四盾抗性元信息（每件部件必带 1 条专属抗性护盾，方便玩家收集对策装！）
  const RESIST_TYPES = [
    { id: 'antiDodge', name: '抗闪避', short: '破闪', counterName: '高闪避', color: '#25608a' },
    { id: 'antiStun',  name: '抗眩晕', short: '免晕', counterName: '高眩晕', color: '#6b3e8e' },
    { id: 'antiCrit',  name: '抗暴击', short: '护心', counterName: '高暴击', color: '#b45318' },
    { id: 'antiCombo', name: '抗连击', short: '断连', counterName: '高连击', color: '#2b6e49' },
  ];

  const MATERIALS = [
    { id: 'wood',    name: '青木',   minLevel: 1 },
    { id: 'stone',   name: '玄石',   minLevel: 1 },
    { id: 'iron',    name: '百炼铁', minLevel: 3 },
    { id: 'bronze',  name: '古青铜', minLevel: 6 },
    { id: 'silver',  name: '霜秘银', minLevel: 10 },
    { id: 'gold',    name: '赤阳金', minLevel: 14 },
    { id: 'meteor',  name: '紫陨铁', minLevel: 19 },
    { id: 'crystal', name: '仙灵晶', minLevel: 24 },
  ];

  const REALMS = [
    { minLv: 1,  name: '林间樵童', badge: '初阶', color: '#5c5852' },
    { minLv: 5,  name: '采木学徒', badge: '一境', color: '#2b6e49' },
    { minLv: 10, name: '寻纹巧匠', badge: '二境', color: '#25608a' },
    { minLv: 16, name: '破心斧师', badge: '三境', color: '#6b3e8e' },
    { minLv: 23, name: '灵林宗师', badge: '四境', color: '#b45318' },
    { minLv: 30, name: '古树斧圣', badge: '五境', color: '#a82323' },
    { minLv: 40, name: '木心仙尊', badge: '至境', color: '#9a6b16' },
  ];

  function getRealm(playerLv) {
    let cur = REALMS[0];
    for (const r of REALMS) if (playerLv >= r.minLv) cur = r;
    return cur;
  }

  function getPlayerExpNeed(playerLv) {
    return Math.round(45 * Math.pow(1.24, playerLv - 1));
  }

  const SLOTS = [
    {
      id: 'blade', name: '斧刃', shortTag: '攻', statKey: 'attack', statName: '攻击力',
      desc: '核心输出部位，直接决定砍木伤害与回合制战斗攻击力',
      shapes: [
        { id: 'wide', name: '宽刃', powerBias: 1.0 },
        { id: 'double', name: '双月刃', powerBias: 1.06 },
        { id: 'saw', name: '锯齿刃', powerBias: 1.09 },
        { id: 'crescent', name: '宣花刃', powerBias: 1.13 },
      ],
    },
    {
      id: 'handle', name: '斧柄', shortTag: '命', statKey: 'hp', statName: '生命/耐久',
      desc: '决定回合制战斗生命上限，同时作为斧头耐久上限',
      shapes: [
        { id: 'short', name: '短木柄', powerBias: 1.0 },
        { id: 'long', name: '长坚柄', powerBias: 1.05 },
        { id: 'paddle', name: '灵木柄', powerBias: 1.09 },
        { id: 'carved', name: '雕龙柄', powerBias: 1.13 },
      ],
    },
    {
      id: 'back', name: '斧背', shortTag: '暴', statKey: 'crit', statName: '暴击率',
      desc: '提升暴击率与暴伤倍率（被敌方【抗暴击】对冲）',
      shapes: [
        { id: 'flat', name: '平背', powerBias: 1.0 },
        { id: 'hammer', name: '重锤背', powerBias: 1.06 },
        { id: 'spike', name: '破甲锥', powerBias: 1.09 },
        { id: 'shield', name: '玄武背', powerBias: 1.12 },
      ],
    },
    {
      id: 'wrap', name: '缠绳', shortTag: '闪', statKey: 'dodge', statName: '闪避率',
      desc: '提升闪避躲伤概率（被敌方【抗闪避】对冲）；砍木可免磨损',
      shapes: [
        { id: 'hemp', name: '麻绳', powerBias: 1.0 },
        { id: 'leather', name: '牛皮缠', powerBias: 1.05 },
        { id: 'vine', name: '青灵藤', powerBias: 1.09 },
        { id: 'silk', name: '金丝绦', powerBias: 1.13 },
      ],
    },
    {
      id: 'charm', name: '挂饰', shortTag: '晕', statKey: 'stun', statName: '眩晕率',
      desc: '提升震晕控场与破大招概率（被敌方【抗眩晕】对冲）',
      shapes: [
        { id: 'pinecone', name: '松果坠', powerBias: 1.0 },
        { id: 'fang', name: '苍狼牙', powerBias: 1.06 },
        { id: 'bell', name: '青铜铃', powerBias: 1.09 },
        { id: 'amber', name: '木心珀', powerBias: 1.14 },
      ],
    },
  ];

  // 随机附加词条（含进攻流派与四维抗性，策略深度极高）
  const AFFIX_POOL = [
    { id: 'atkPct',      label: '攻击加成',     min: 6,  max: 24, unit: '%', prefix: '+' },
    { id: 'hpPct',       label: '生命加成',     min: 8,  max: 28, unit: '%', prefix: '+' },
    { id: 'critChance',  label: '暴击率',       min: 4,  max: 16, unit: '%', prefix: '+' },
    { id: 'critDmg',     label: '暴击伤害',     min: 14, max: 48, unit: '%', prefix: '+' },
    { id: 'dodgeChance', label: '闪避率',       min: 4,  max: 16, unit: '%', prefix: '+' },
    { id: 'stunChance',  label: '眩晕率',       min: 4,  max: 15, unit: '%', prefix: '+' },
    { id: 'comboChance', label: '连击率',       min: 6,  max: 22, unit: '%', prefix: '+' },
    { id: 'antiDodge',   label: '抗闪避',       min: 8,  max: 26, unit: '%', prefix: '+' },
    { id: 'antiStun',    label: '抗眩晕',       min: 8,  max: 26, unit: '%', prefix: '+' },
    { id: 'antiCrit',    label: '抗暴击',       min: 8,  max: 26, unit: '%', prefix: '+' },
    { id: 'antiCombo',   label: '抗连击',       min: 8,  max: 24, unit: '%', prefix: '+' },
    { id: 'dustPct',     label: '灵屑产出',     min: 10, max: 30, unit: '%', prefix: '+' },
  ];

  // 5 大国风仙林地图 × 6 关锯齿卡点 Boss 表（含完整四矛四盾抗性！）
  const ZONES = [
    {
      id: 'pine',
      name: '翠松仙坡',
      subtitle: '初入仙林 · 攻命与破闪免晕入门',
      reqPower: 0,
      levelRange: [1, 7],
      maxRarityIdx: 2,
      rarityBadge: '白 · 绿 · 蓝',
      specialtyText: '特产：斧刃(攻) · 斧柄(命) · 破闪/免晕护盾',
      slotWeights: { blade: 34, handle: 30, back: 14, wrap: 11, charm: 11 },
      resistWeights: { antiDodge: 36, antiStun: 32, antiCrit: 20, antiCombo: 12 },
      rarityWeights: [50, 38, 12, 0, 0, 0],
      specialMinRarity: 2,
      recAttack: 18,
      frenzyTargetTaps: 24,
      dustMult: 1.0,
      expMult: 1.0,
      logBark: '#8a6d4b',
      logCore: '#d9c59e',
      particleColor: '#b9ccb8',
      woodNames: ['青松原木', '老松灵桩', '苍皮古木'],
      bossSprite: 'boss_pine',
      bossTitle: '苍松千年妖',
      stages: [
        { sub: 1, name: '松林小妖',   isBoss: false, recPower: 115, hp: 140, atk: 14, crit: 8,  dodge: 5,  stun: 0,  combo: 0,  antiCrit: 0,  antiDodge: 0,  antiStun: 0,  antiCombo: 0,  trait: '普通小妖 · 初试锋芒', tip: '热身关卡，换件装备即可轻松拿下！', stamina: 18, dust: 48,  exp: 48,  minRarity: 1 },
        { sub: 2, name: '苍皮木傀',   isBoss: false, recPower: 165, hp: 235, atk: 20, crit: 8,  dodge: 5,  stun: 0,  combo: 5,  antiCrit: 45, antiDodge: 0,  antiStun: 10, antiCombo: 0,  trait: '抗暴 45% · 铁皮克暴击', tip: '它抗暴极高！别纯赌暴击，堆高攻/连击更稳。', stamina: 20, dust: 70,  exp: 65,  minRarity: 1 },
        { sub: 3, name: '迷雾狐灵',   isBoss: false, recPower: 215, hp: 240, atk: 24, crit: 12, dodge: 48, stun: 0,  combo: 8,  antiCrit: 10, antiDodge: 0,  antiStun: 10, antiCombo: 0,  trait: '闪避 48% · 身法鬼魅', tip: '不带【抗闪避】极易连空几斧！快去林场刷或从法器匣换上抗闪避装！', stamina: 24, dust: 105, exp: 92,  minRarity: 2 },
        { sub: 4, name: '震地石傀',   isBoss: false, recPower: 265, hp: 300, atk: 28, crit: 10, dodge: 5,  stun: 44, combo: 5,  antiCrit: 15, antiDodge: 0,  antiStun: 20, antiCombo: 0,  trait: '眩晕 44% · 震岳控场', tip: '动不动把你晕在原地！换上带【抗眩晕】词条的法器轻松反杀！', stamina: 26, dust: 135, exp: 118, minRarity: 2 },
        { sub: 5, name: '狂暴松卫',   isBoss: false, recPower: 325, hp: 370, atk: 32, crit: 50, dodge: 10, stun: 8,  combo: 35, antiCrit: 15, antiDodge: 10, antiStun: 15, antiCombo: 0,  trait: '暴击 50% + 连击 35% · 瞬杀爆发', tip: '爆发极猛！换上【抗暴击】与【抗连击】法器并强化斧柄保命！', stamina: 28, dust: 175, exp: 150, minRarity: 2 },
        { sub: 6, name: '苍松千年妖', isBoss: true,  recPower: 410, hp: 560, atk: 39, crit: 28, dodge: 12, stun: 12, combo: 15, antiCrit: 25, antiDodge: 10, antiStun: 45, antiCombo: 10, skillEvery: 3, skillName: '巨根重砸', skillMult: 1.75, trait: '抗晕 45% + 每3回合【巨根重砸】', tip: '守关大妖抗晕且重锤极痛！堆高攻击/连击/抗暴与闪避决胜！', stamina: 42, dust: 290, exp: 250, minRarity: 2 },
      ],
    },
    {
      id: 'birch',
      name: '青竹白桦谷',
      subtitle: '幽谷清风 · 暴闪与护心断连精修',
      reqPower: 340,
      levelRange: [5, 13],
      maxRarityIdx: 3,
      rarityBadge: '绿 · 蓝 · 紫',
      specialtyText: '特产：缠绳(闪) · 斧背(暴) · 抗暴/抗连护盾',
      slotWeights: { blade: 14, handle: 14, back: 30, wrap: 32, charm: 10 },
      resistWeights: { antiCrit: 34, antiCombo: 30, antiDodge: 22, antiStun: 14 },
      rarityWeights: [14, 42, 32, 12, 0, 0],
      specialMinRarity: 2,
      recAttack: 55,
      frenzyTargetTaps: 26,
      dustMult: 1.95,
      expMult: 1.8,
      logBark: '#c8d1cc',
      logCore: '#e6d8be',
      particleColor: '#a8ccb8',
      woodNames: ['霜皮白桦', '幽谷青竹', '空心银桦'],
      bossSprite: 'boss_birch',
      bossTitle: '霜桦影狼王',
      stages: [
        { sub: 1, name: '青竹蛇灵',   isBoss: false, recPower: 480,  hp: 680,  atk: 52,  crit: 18, dodge: 20, stun: 10, combo: 15, antiCrit: 10, antiDodge: 10, antiStun: 10, antiCombo: 10, trait: '灵巧试炼 · 均衡迅捷', tip: '踏入白桦谷的首场试炼，优先刷几件紫色特产装！', stamina: 24, dust: 230, exp: 195, minRarity: 2 },
        { sub: 2, name: '霜皮竹傀',   isBoss: false, recPower: 590,  hp: 860,  atk: 64,  crit: 15, dodge: 12, stun: 12, combo: 10, antiCrit: 55, antiDodge: 15, antiStun: 20, antiCombo: 15, trait: '抗暴 55% · 霜甲护心', tip: '高抗暴坦克！改换连击与击晕流法器效率翻倍。', stamina: 26, dust: 290, exp: 245, minRarity: 2 },
        { sub: 3, name: '疾风白狐',   isBoss: false, recPower: 720,  hp: 920,  atk: 76,  crit: 22, dodge: 56, stun: 8,  combo: 18, antiCrit: 15, antiDodge: 15, antiStun: 15, antiCombo: 10, trait: '闪避 56% · 幻影难捉', tip: '极高闪避卡点！务必从法器匣换上高【抗闪避】套装！', stamina: 28, dust: 370, exp: 310, minRarity: 3 },
        { sub: 4, name: '寒霜狼卫',   isBoss: false, recPower: 860,  hp: 1120, atk: 88,  crit: 58, dodge: 18, stun: 15, combo: 42, antiCrit: 20, antiDodge: 15, antiStun: 20, antiCombo: 15, trait: '暴击 58% + 连击 42% · 撕裂狂扑', tip: '瞬间爆发极恐怖！换上白桦谷特产【抗暴击 + 抗连击】装硬吃伤害！', stamina: 30, dust: 460, exp: 380, minRarity: 3 },
        { sub: 5, name: '银月震魂狼', isBoss: false, recPower: 1020, hp: 1380, atk: 102, crit: 28, dodge: 24, stun: 52, combo: 20, antiCrit: 25, antiDodge: 20, antiStun: 25, antiCombo: 15, trait: '眩晕 52% · 狼嚎摄魂', tip: '高频眩晕控场！佩戴【抗眩晕】装稳住出手机会！', stamina: 32, dust: 580, exp: 470, minRarity: 3 },
        { sub: 6, name: '霜桦影狼王', isBoss: true,  recPower: 1220, hp: 1920, atk: 122, crit: 52, dodge: 44, stun: 18, combo: 32, antiCrit: 25, antiDodge: 20, antiStun: 35, antiCombo: 20, skillEvery: 3, skillName: '霜影裂魂扑', skillMult: 1.85, trait: '暴 52% + 闪 44% + 3回合必杀', tip: '二图大妖攻闪双绝！兼顾【抗闪避 + 抗暴击】并靠闪避躲必杀！', stamina: 48, dust: 880, exp: 720, minRarity: 3 },
      ],
    },
    {
      id: 'maple',
      name: '丹枫落霞林',
      subtitle: '绯红古林 · 眩晕破招与高阶传说',
      reqPower: 1050,
      levelRange: [11, 19],
      maxRarityIdx: 4,
      rarityBadge: '蓝 · 紫 · 橙',
      specialtyText: '特产：挂饰(晕) · 斧刃(攻) · 全抗性高值',
      slotWeights: { blade: 28, handle: 13, back: 13, wrap: 12, charm: 34 },
      resistWeights: { antiStun: 32, antiCrit: 26, antiDodge: 24, antiCombo: 18 },
      rarityWeights: [0, 16, 42, 31, 11, 0],
      specialMinRarity: 3,
      recAttack: 175,
      frenzyTargetTaps: 28,
      dustMult: 3.7,
      expMult: 3.1,
      logBark: '#9c4e3b',
      logCore: '#ebd1b2',
      particleColor: '#d98a6c',
      woodNames: ['丹心红枫', '百年赤木', '朱砂灵桩'],
      bossSprite: 'boss_maple',
      bossTitle: '赤枫炎魔',
      stages: [
        { sub: 1, name: '赤叶火灵', isBoss: false, recPower: 1450, hp: 2350, atk: 152, crit: 32, dodge: 20, stun: 22, combo: 20, antiCrit: 20, antiDodge: 18, antiStun: 15, antiCombo: 15, trait: '烈焰试炼 · 攻势凌厉', tip: '橙色传说装备已在本图开放，先刷两件橙装奠基！', stamina: 28, dust: 680,  exp: 560,  minRarity: 2 },
        { sub: 2, name: '焚木铁卫', isBoss: false, recPower: 1780, hp: 2950, atk: 184, crit: 24, dodge: 15, stun: 20, combo: 15, antiCrit: 62, antiDodge: 20, antiStun: 55, antiCombo: 20, trait: '抗暴 62% + 抗晕 55% · 金刚炎躯', tip: '极硬抗性怪！直接堆高攻击与【连击】强行灌伤破防！', stamina: 30, dust: 850,  exp: 700,  minRarity: 3 },
        { sub: 3, name: '赤霞幻妖', isBoss: false, recPower: 2150, hp: 3300, atk: 220, crit: 30, dodge: 62, stun: 15, combo: 24, antiCrit: 22, antiDodge: 22, antiStun: 22, antiCombo: 18, trait: '闪避 62% · 霞光遁影', tip: '超高闪避！凑齐 2 件以上【抗闪避】装才能稳稳命中！', stamina: 32, dust: 1080, exp: 880,  minRarity: 3 },
        { sub: 4, name: '朱砂震魔', isBoss: false, recPower: 2550, hp: 4100, atk: 262, crit: 28, dodge: 20, stun: 58, combo: 22, antiCrit: 25, antiDodge: 22, antiStun: 28, antiCombo: 20, trait: '眩晕 58% · 炎锤震魄', tip: '每两回合就能震晕一次！换上【抗眩晕】对策装破局！', stamina: 34, dust: 1350, exp: 1100, minRarity: 3 },
        { sub: 5, name: '炼狱赤魁', isBoss: false, recPower: 3050, hp: 5000, atk: 315, crit: 60, dodge: 22, stun: 25, combo: 48, antiCrit: 28, antiDodge: 25, antiStun: 25, antiCombo: 22, trait: '暴 60% + 连 48% · 焚心连斩', tip: '恐怖双爆发！堆【抗暴 + 抗连】并强化斧柄扛住前 6 回合！', stamina: 36, dust: 1680, exp: 1350, minRarity: 4 },
        { sub: 6, name: '赤枫炎魔', isBoss: true,  recPower: 3650, hp: 6900, atk: 380, crit: 48, dodge: 28, stun: 42, combo: 30, antiCrit: 35, antiDodge: 25, antiStun: 22, antiCombo: 25, skillEvery: 3, skillName: '赤枫焚天斩', skillMult: 2.0, trait: '晕 42% + 暴 48% + 3回合焚天斩', tip: '炎魔抗晕偏低！用本图特产高【眩晕】挂饰打断它的焚天大招！', stamina: 58, dust: 2500, exp: 2050, minRarity: 4 },
      ],
    },
    {
      id: 'thunder',
      name: '紫霄雷云山',
      subtitle: '劫雷圣峰 · 红品初现与高阶博弈',
      reqPower: 3200,
      levelRange: [17, 26],
      maxRarityIdx: 5,
      rarityBadge: '蓝 · 紫 · 橙 · 红',
      specialtyText: '特产：斧背(暴) · 挂饰(晕) · 破闪/断连高盾',
      slotWeights: { blade: 16, handle: 14, back: 30, wrap: 14, charm: 26 },
      resistWeights: { antiDodge: 30, antiCombo: 30, antiStun: 22, antiCrit: 18 },
      rarityWeights: [0, 0, 24, 44, 26, 6],
      specialMinRarity: 3,
      recAttack: 540,
      frenzyTargetTaps: 30,
      dustMult: 7.6,
      expMult: 5.6,
      logBark: '#6d6b8a',
      logCore: '#d8d9ed',
      particleColor: '#a6a3cf',
      woodNames: ['玄铁雷木', '紫霄焦木', '天雷淬桩'],
      bossSprite: 'boss_thunder',
      bossTitle: '紫霄雷蛟',
      stages: [
        { sub: 1, name: '雷云石傀', isBoss: false, recPower: 4300, hp: 8600,  atk: 465, crit: 38, dodge: 26, stun: 32, combo: 28, antiCrit: 30, antiDodge: 25, antiStun: 30, antiCombo: 25, trait: '劫雷前哨 · 攻守兼备', tip: '红色神品已开放！刷出高抗性橙红装再攀雷峰。', stamina: 32, dust: 2100, exp: 1650, minRarity: 3 },
        { sub: 2, name: '紫电妖隼', isBoss: false, recPower: 5200, hp: 10200, atk: 560, crit: 42, dodge: 66, stun: 24, combo: 35, antiCrit: 30, antiDodge: 28, antiStun: 28, antiCombo: 25, trait: '闪避 66% · 雷翼残影', tip: '雷电级闪避！必须叠高【抗闪避】方可制空击落！', stamina: 34, dust: 2650, exp: 2100, minRarity: 3 },
        { sub: 3, name: '劫雷铁将', isBoss: false, recPower: 6300, hp: 13200, atk: 675, crit: 36, dodge: 24, stun: 62, combo: 26, antiCrit: 52, antiDodge: 28, antiStun: 32, antiCombo: 28, trait: '眩晕 62% + 抗暴 52% · 雷枷镇魂', tip: '防晕同时弃暴击走连击高攻流！', stamina: 36, dust: 3350, exp: 2650, minRarity: 4 },
        { sub: 4, name: '玄霄雷卫', isBoss: false, recPower: 7500, hp: 16200, atk: 810, crit: 65, dodge: 30, stun: 30, combo: 55, antiCrit: 35, antiDodge: 30, antiStun: 35, antiCombo: 30, trait: '暴 65% + 连 55% · 狂雷连劈', tip: '必须穿戴【抗暴 + 抗连】护盾套装！', stamina: 38, dust: 4200, exp: 3350, minRarity: 4 },
        { sub: 5, name: '九霄雷灵', isBoss: false, recPower: 8900, hp: 19800, atk: 960, crit: 48, dodge: 52, stun: 48, combo: 40, antiCrit: 40, antiDodge: 32, antiStun: 40, antiCombo: 32, trait: '闪 52% + 晕 48% · 雷域全能', tip: '综合抗性试炼，检查行囊配出最佳双抗组合！', stamina: 40, dust: 5300, exp: 4100, minRarity: 4 },
        { sub: 6, name: '紫霄雷蛟', isBoss: true,  recPower: 10800,hp: 26800, atk: 1160,crit: 56, dodge: 58, stun: 46, combo: 44, antiCrit: 42, antiDodge: 35, antiStun: 42, antiCombo: 35, skillEvery: 3, skillName: '九天紫雷劫', skillMult: 2.1, trait: '闪 58% + 暴 56% + 九天紫雷劫', tip: '四图霸主！高【抗闪避 + 抗暴击】配强力红装方能斩蛟！', stamina: 70, dust: 7600, exp: 5800, minRarity: 4 },
      ],
    },
    {
      id: 'ancient',
      name: '昆仑古树心',
      subtitle: '至境神林 · 全红品毕业决战',
      reqPower: 9200,
      levelRange: [24, 36],
      maxRarityIdx: 5,
      rarityBadge: '紫 · 橙 · 红',
      specialtyText: '特产：全部位橙红神品 · 顶阶全抗性',
      slotWeights: { blade: 22, handle: 20, back: 20, wrap: 19, charm: 19 },
      resistWeights: { antiDodge: 25, antiStun: 25, antiCrit: 25, antiCombo: 25 },
      rarityWeights: [0, 0, 0, 40, 42, 18],
      specialMinRarity: 4,
      recAttack: 1550,
      frenzyTargetTaps: 32,
      dustMult: 15.5,
      expMult: 11.0,
      logBark: '#9e7d45',
      logCore: '#f2e2b6',
      particleColor: '#d9c082',
      woodNames: ['琥珀古神木', '金髓万年木', '昆仑木心柱'],
      bossSprite: 'boss_ancient',
      bossTitle: '太古木神',
      stages: [
        { sub: 1, name: '古树守卫', isBoss: false, recPower: 12500, hp: 33000, atk: 1420, crit: 52, dodge: 36, stun: 40, combo: 38, antiCrit: 45, antiDodge: 38, antiStun: 45, antiCombo: 38, trait: '神树门卫 · 四维高抗', tip: '进入神品殿堂，筹齐红色五件套冲击终极之战！', stamina: 38, dust: 6500,  exp: 5200,  minRarity: 4 },
        { sub: 2, name: '金髓木灵', isBoss: false, recPower: 15500, hp: 41000, atk: 1750, crit: 56, dodge: 68, stun: 42, combo: 42, antiCrit: 48, antiDodge: 40, antiStun: 45, antiCombo: 40, trait: '闪避 68% · 金光化虚', tip: '神级闪避！全套【抗闪避】法器上阵！', stamina: 42, dust: 8200,  exp: 6500,  minRarity: 4 },
        { sub: 3, name: '昆仑树尊', isBoss: false, recPower: 19200, hp: 51000, atk: 2150, crit: 60, dodge: 42, stun: 66, combo: 45, antiCrit: 55, antiDodge: 42, antiStun: 50, antiCombo: 42, trait: '眩晕 66% + 抗暴 55% · 威压摄心', tip: '强控神尊！高【抗眩晕】+ 高连击输出决胜！', stamina: 45, dust: 10500, exp: 8200,  minRarity: 4 },
        { sub: 4, name: '太初根皇', isBoss: false, recPower: 23500, hp: 63000, atk: 2620, crit: 70, dodge: 46, stun: 46, combo: 60, antiCrit: 52, antiDodge: 45, antiStun: 52, antiCombo: 45, trait: '暴 70% + 连 60% · 太初神威', tip: '极致伤害大考！高【抗暴 + 抗连】与顶级斧柄缺一不可！', stamina: 48, dust: 13500, exp: 10500, minRarity: 5 },
        { sub: 5, name: '圣心执法', isBoss: false, recPower: 28500, hp: 78000, atk: 3200, crit: 62, dodge: 56, stun: 56, combo: 54, antiCrit: 58, antiDodge: 48, antiStun: 58, antiCombo: 48, trait: '全能神使 · 五维巅峰', tip: '终战前最后一道天堑，打磨神品词条迎战！', stamina: 52, dust: 17500, exp: 13500, minRarity: 5 },
        { sub: 6, name: '太古木神', isBoss: true,  recPower: 35000, hp: 105000,atk: 3900, crit: 66, dodge: 60, stun: 60, combo: 58, antiCrit: 60, antiDodge: 52, antiStun: 60, antiCombo: 52, skillEvery: 3, skillName: '太古神木镇世', skillMult: 2.2, trait: '万木主宰 · 四维巅峰神威', tip: '终极一战！全神品五件套 + 高锻造等级证道木心仙尊！', stamina: 120,dust: 30000, exp: 24000, minRarity: 5 },
      ],
    },
  ];

  function getFarmConfig(lv) {
    return {
      lv,
      cost: Math.round(35 * Math.pow(1.46, lv - 1)),
      maxStamina: 60 + (lv - 1) * 5,
      regenSec: Math.max(2.5, +(6.0 - (lv - 1) * 0.16).toFixed(2)),
      rarityShift: (lv - 1) * 0.15,
    };
  }
  function getSlotEnhanceCost(enhanceLv) { return Math.round(20 * Math.pow(1.34, enhanceLv)); }
  function getSlotEnhanceMult(enhanceLv) { return 1 + enhanceLv * 0.12; }

  function getDropProbabilities(zoneIndex, farmLevel, stunStat = 0, minRarityIdx = 0) {
    const zone = ZONES[zoneIndex] || ZONES[0];
    const farm = getFarmConfig(farmLevel);
    const luckPct = Math.min(90, stunStat * 1.0);
    const maxR = zone.maxRarityIdx;
    const weights = zone.rarityWeights.map((base, idx) => {
      if (idx > maxR || idx < minRarityIdx) return 0;
      let w = base;
      if (w === 0 && idx === minRarityIdx && idx <= maxR) w = 15;
      if (w <= 0) return 0;
      return w * Math.pow(1 + farm.rarityShift * 0.2 + (luckPct / 100) * 0.32, idx);
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum <= 0) { const fb = [0,0,0,0,0,0]; fb[Math.min(maxR, Math.max(0, minRarityIdx))] = 100; return fb; }
    return weights.map((w) => (w / sum) * 100);
  }

  function rollZoneSlot(zoneIndex) {
    const sw = (ZONES[zoneIndex] || ZONES[0]).slotWeights;
    const entries = SLOTS.map((s) => ({ slot: s, w: sw[s.id] || 20 }));
    let r = Math.random() * entries.reduce((a, b) => a + b.w, 0);
    for (const e of entries) { r -= e.w; if (r <= 0) return e.slot; }
    return SLOTS[0];
  }

  function rollZoneResist(zoneIndex) {
    const rw = (ZONES[zoneIndex] || ZONES[0]).resistWeights || { antiDodge: 25, antiStun: 25, antiCrit: 25, antiCombo: 25 };
    const entries = RESIST_TYPES.map((rt) => ({ rt, w: rw[rt.id] || 25 }));
    let r = Math.random() * entries.reduce((a, b) => a + b.w, 0);
    for (const e of entries) { r -= e.w; if (r <= 0) return e.rt; }
    return RESIST_TYPES[0];
  }

  const MAIN_QUESTS = [
    { text: '劈开第 1 根原木',              statKey: 'logsChopped',   target: 1,    stamina: 14, dust: 30,   exp: 35 },
    { text: '换上 1 件新部件强化法斧',      statKey: 'equipsChanged', target: 1,    stamina: 14, dust: 40,   exp: 45 },
    { text: '闯关击败 1-1【松林小妖】',     statKey: 'stagesCleared', target: 1,    stamina: 22, dust: 70,   exp: 70 },
    { text: '将 1 件对策装收入【法器匣】',  statKey: 'bagSaved',      target: 1,    stamina: 18, dust: 65,   exp: 65 },
    { text: '给任意部位锻造升级 1 次',      statKey: 'enhanceCount',  target: 1,    stamina: 18, dust: 75,   exp: 75 },
    { text: '破除闪避击败 1-3【迷雾狐灵】', statKey: 'stagesCleared', target: 3,    stamina: 28, dust: 130,  exp: 120 },
    { text: '狂点手速劈开 1 根秘宝奇木',    statKey: 'frenzyWins',    target: 1,    stamina: 24, dust: 110,  exp: 100 },
    { text: '破除眩晕击败 1-4【震地石傀】', statKey: 'stagesCleared', target: 4,    stamina: 30, dust: 165,  exp: 145 },
    { text: '击败守关大妖【苍松千年妖】',   statKey: 'stagesCleared', target: 6,    stamina: 45, dust: 320,  exp: 260 },
    { text: '击败二图守关【霜桦影狼王】',   statKey: 'stagesCleared', target: 12,   stamina: 55, dust: 820,  exp: 650 },
    { text: '击败三图守关【赤枫炎魔】',     statKey: 'stagesCleared', target: 18,   stamina: 70, dust: 2200, exp: 1800 },
    { text: '击败四图守关【紫霄雷蛟】',     statKey: 'stagesCleared', target: 24,   stamina: 90, dust: 6500, exp: 4800 },
    { text: '击败终极主宰【太古木神】',     statKey: 'stagesCleared', target: 30,   stamina: 150,dust: 24000,exp: 18000 },
  ];

  const ACHIEVEMENT_LINES = [
    { id: 'stages_cleared', title: '斩妖除魔', icon: 'boss',    statKey: 'stagesCleared', desc: (t) => `累计通关 ${t} 个妖怪关卡`,
      tiers: [{ target: 1, stamina: 20, dust: 45 }, { target: 3, stamina: 28, dust: 120 }, { target: 6, stamina: 42, dust: 300 }, { target: 12, stamina: 58, dust: 850 }, { target: 18, stamina: 78, dust: 2400 }, { target: 24, stamina: 100, dust: 7000 }, { target: 30, stamina: 150, dust: 22000 }] },
    { id: 'logs_chopped',   title: '开山伐木', icon: 'tree',    statKey: 'logsChopped',   desc: (t) => `累计劈开 ${t} 根原木`,
      tiers: [{ target: 5, stamina: 18, dust: 30 }, { target: 15, stamina: 26, dust: 75 }, { target: 35, stamina: 36, dust: 165 }, { target: 70, stamina: 48, dust: 360 }, { target: 130, stamina: 62, dust: 780 }, { target: 220, stamina: 82, dust: 1800 }] },
    { id: 'player_lv',      title: '问道登仙', icon: 'crit',    statKey: 'playerLevel',   desc: (t) => `人物等级达到 Lv.${t}`,
      tiers: [{ target: 3, stamina: 18, dust: 40 }, { target: 6, stamina: 26, dust: 110 }, { target: 10, stamina: 36, dust: 260 }, { target: 16, stamina: 50, dust: 680 }, { target: 23, stamina: 70, dust: 1800 }, { target: 30, stamina: 95, dust: 4500 }] },
    { id: 'frenzy_wins',    title: '无影狂斧', icon: 'stamina', statKey: 'frenzyWins',    desc: (t) => `狂点手速劈开秘宝奇木 ${t} 次`,
      tiers: [{ target: 1, stamina: 24, dust: 65 }, { target: 3, stamina: 34, dust: 180 }, { target: 6, stamina: 46, dust: 440 }, { target: 12, stamina: 65, dust: 1200 }, { target: 20, stamina: 90, dust: 3200 }] },
    { id: 'equips_changed', title: '神斧千变', icon: 'axe',     statKey: 'equipsChanged', desc: (t) => `累计更换装备部件 ${t} 次`,
      tiers: [{ target: 2, stamina: 16, dust: 35 }, { target: 8, stamina: 24, dust: 95 }, { target: 18, stamina: 34, dust: 230 }, { target: 36, stamina: 48, dust: 580 }, { target: 70, stamina: 68, dust: 1500 }] },
    { id: 'farm_level',     title: '灵树参天', icon: 'tree',    statKey: 'farmLevel',     desc: (t) => `灵树等级达到 Lv.${t}`,
      tiers: [{ target: 2, stamina: 20, dust: 35 }, { target: 4, stamina: 28, dust: 95 }, { target: 7, stamina: 38, dust: 260 }, { target: 11, stamina: 52, dust: 780 }, { target: 16, stamina: 75, dust: 2400 }] },
    { id: 'enhance_count',  title: '千锤百炼', icon: 'whet',    statKey: 'enhanceCount',  desc: (t) => `累计部位锻造升级 ${t} 次`,
      tiers: [{ target: 3, stamina: 18, dust: 40 }, { target: 8, stamina: 26, dust: 110 }, { target: 18, stamina: 36, dust: 280 }, { target: 35, stamina: 50, dust: 720 }, { target: 65, stamina: 72, dust: 2100 }] },
    { id: 'high_rarity',    title: '慧眼识宝', icon: 'dust',    statKey: 'rareDrops',     desc: (t) => `获得精良(蓝)及以上部件 ${t} 件`,
      tiers: [{ target: 2, stamina: 20, dust: 55 }, { target: 8, stamina: 30, dust: 160 }, { target: 20, stamina: 44, dust: 440 }, { target: 45, stamina: 62, dust: 1200 }, { target: 90, stamina: 85, dust: 3200 }] },
  ];

  return {
    RARITIES, RESIST_TYPES, MATERIALS, REALMS, SLOTS, AFFIX_POOL, ZONES, MAIN_QUESTS, ACHIEVEMENT_LINES,
    getRealm, getPlayerExpNeed, getFarmConfig, getSlotEnhanceCost, getSlotEnhanceMult,
    getDropProbabilities, rollZoneSlot, rollZoneResist,
  };
})();
