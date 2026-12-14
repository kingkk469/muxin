/**
 * 《木心》v4 清雅水墨留白版主控逻辑
 * - 30 关可视化自动回合制 Boss 闯关（5 图 × 6 关），通关当前图守关 Boss + 战力达标解锁下一仙林
 * - 不同地图拥有不同品级上限、装备等级区间与特产部位偏科爆率
 * - 大地图 5 根疏密有致灵木跑图寻木 + 一键【自动寻木】+ 6 秒狂点奇木竞速
 * - 零系统 Emoji，全定制国风极简 SVG 图标 + 宣纸墨金排印
 */
(() => {
  const DATA = window.MUXIN_DATA;
  const ASSETS = window.MUXIN_ASSETS;
  const AUDIO = window.MUXIN_AUDIO;
  const AXE = window.MUXIN_AXE_RENDERER;
  const STAGE = window.MUXIN_STAGE;
  const BATTLE = window.MUXIN_BATTLE;

  const SAVE_KEY = 'muxin_h5_v5_ink';
  const MAX_BAG_SIZE = 12;
  const $ = (id) => document.getElementById(id);

  let state = null;
  let pendingDrop = null;
  let activeSheet = null;
  let intelReturnPending = false;
  let skillBannerTimer = null;
  let iconCache = new Map();

  let woods = [];
  let woodIdSeq = 1;
  let selectedWoodId = null;
  let autoHunt = false;
  let inBattle = false;
  let battleSpeed = 1;

  let frenzy = {
    active: false, woodId: null, timeLeft: 6.0, duration: 6.0,
    taps: 0, pct: 0, targetTaps: 24, crossed100: false, timerHandle: null, startedAt: 0,
  };

  // ========== 1. 存档 ==========
  const STARTER_RESISTS = {
    blade:  { id: 'antiDodge', name: '抗闪避', val: 12 },
    handle: { id: 'antiCrit',  name: '抗暴击', val: 12 },
    back:   { id: 'antiStun',  name: '抗眩晕', val: 12 },
    wrap:   { id: 'antiCombo', name: '抗连击', val: 12 },
    charm:  { id: 'antiDodge', name: '抗闪避', val: 10 },
  };

  function ensurePartResist(part) {
    if (!part) return part;
    if (!part.resist) {
      part.resist = { ...(STARTER_RESISTS[part.slot] || { id: 'antiDodge', name: '抗闪避', val: 12 }) };
    }
    return part;
  }

  function createInitialState() {
    const starterEquip = {};
    DATA.SLOTS.forEach((slot) => {
      starterEquip[slot.id] = {
        id: 'init_' + slot.id,
        slot: slot.id,
        rarity: 0,
        material: slot.id === 'blade' || slot.id === 'back' ? 'stone' : 'wood',
        shape: slot.shapes[0].id,
        level: 1,
        baseStat: slot.id === 'blade' ? 12 : slot.id === 'handle' ? 35 : 8,
        resist: { ...STARTER_RESISTS[slot.id] },
        affixes: [],
      };
    });

    return {
      zoneIndex: 0,
      playerLevel: 1,
      playerExp: 0,
      farmLevel: 1,
      dust: 20,
      stamina: 60,
      durability: 50,
      sharpenBuffLeft: 0,
      lastRegenAt: Date.now(),
      equipment: starterEquip,
      bag: [],
      slotEnhance: { blade: 0, handle: 0, back: 0, wrap: 0, charm: 0 },
      // 每张地图已通关的最高小关（0 ~ 6，6 表示守关大 Boss 已击破！）
      zoneCleared: [0, 0, 0, 0, 0],
      specialCounter: 0,
      specialTarget: 4,
      questIndex: 0,
      stats: {
        logsChopped: 0,
        equipsChanged: 0,
        bagSaved: 0,
        frenzyWins: 0,
        bestFrenzyPct: 0,
        stagesCleared: 0,
        farmLevel: 1,
        playerLevel: 1,
        maxPower: 0,
        enhanceCount: 0,
        sharpenCount: 0,
        rareDrops: 0,
        critHits: 0,
      },
      achClaimedTier: {},
      settings: { muted: false, autoDismantleMaxRarity: -1 },
      seenZones: [0],
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const fresh = createInitialState();
      const merged = {
        ...fresh,
        ...parsed,
        stats: { ...fresh.stats, ...(parsed.stats || {}) },
        slotEnhance: { ...fresh.slotEnhance, ...(parsed.slotEnhance || {}) },
        settings: { ...fresh.settings, ...(parsed.settings || {}) },
        zoneCleared: Array.isArray(parsed.zoneCleared) ? parsed.zoneCleared : fresh.zoneCleared,
        bag: Array.isArray(parsed.bag) ? parsed.bag.slice(0, MAX_BAG_SIZE).map(ensurePartResist) : [],
      };
      DATA.SLOTS.forEach((s) => {
        if (!merged.equipment[s.id]) merged.equipment[s.id] = fresh.equipment[s.id];
        else ensurePartResist(merged.equipment[s.id]);
      });
      const farmCfg = DATA.getFarmConfig(merged.farmLevel);
      const elapsedSec = Math.max(0, (Date.now() - (merged.lastRegenAt || Date.now())) / 1000);
      if (merged.stamina < farmCfg.maxStamina) {
        const gained = Math.floor(elapsedSec / farmCfg.regenSec);
        if (gained > 0) merged.stamina = Math.min(farmCfg.maxStamina, merged.stamina + gained);
      }
      merged.lastRegenAt = Date.now();
      return merged;
    } catch {
      return createInitialState();
    }
  }

  function saveState() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {}
  }

  // ========== 2. 五部位 PK 属性与地图解锁门槛 ==========
  function getPartEffectiveStat(part, enhanceLv) {
    return Math.round(part.baseStat * DATA.getSlotEnhanceMult(enhanceLv || 0));
  }

  function getPartPower(part, enhanceLv = 0) {
    const eff = getPartEffectiveStat(part, enhanceLv);
    const slotScale = part.slot === 'blade' ? 1.5 : part.slot === 'handle' ? 0.7 : 1.3;
    const affixBonus = (part.affixes || []).reduce((acc, a) => acc + a.val * 0.72, 0);
    return Math.round(eff * slotScale * (1 + affixBonus / 100) + (part.rarity || 0) * 8);
  }

  function getTotalAttributes() {
    const playerBaseAtk = Math.round(6 + (state.playerLevel - 1) * 3.2);
    const playerBaseHp = 15 + (state.playerLevel - 1) * 3;
    const totals = {
      power: Math.round(playerBaseAtk * 1.2 + state.playerLevel * 5),
      attack: playerBaseAtk,
      maxHp: playerBaseHp,
      critChance: 6,
      critDmg: 165,
      dodgeChance: 4,
      stunChance: 4,
      comboChance: 6,
      antiCrit: 4,
      antiDodge: 4,
      antiStun: 4,
      antiCombo: 4,
      frenzyPower: 0,
      atkPct: 0, hpPct: 0, dustPct: 0, expPct: 0,
    };

    DATA.SLOTS.forEach((slot) => {
      const part = state.equipment[slot.id];
      const enh = state.slotEnhance[slot.id] || 0;
      if (!part) return;
      const eff = getPartEffectiveStat(part, enh);
      totals.power += getPartPower(part, enh);
      if (slot.id === 'blade') totals.attack += eff;
      else if (slot.id === 'handle') totals.maxHp += eff;
      else if (slot.id === 'back') {
        totals.critChance += Math.min(55, +(eff * 0.55).toFixed(1));
        totals.critDmg += Math.min(180, Math.round(eff * 1.05));
      } else if (slot.id === 'wrap') {
        totals.dodgeChance += Math.min(52, +(eff * 0.52).toFixed(1));
      } else if (slot.id === 'charm') {
        totals.stunChance += Math.min(50, +(eff * 0.5).toFixed(1));
        totals.dustPct += Math.min(80, Math.round(eff * 0.4));
        totals.expPct += Math.min(70, Math.round(eff * 0.35));
      }
      if (part.resist && totals[part.resist.id] !== undefined) {
        totals[part.resist.id] += part.resist.val;
      }
      (part.affixes || []).forEach((af) => { if (totals[af.id] !== undefined) totals[af.id] += af.val; });
    });

    const buffMult = state.sharpenBuffLeft > 0 ? 1.25 : 1.0;
    totals.attack = Math.round(totals.attack * (1 + totals.atkPct / 100) * buffMult);
    totals.maxHp = Math.round(totals.maxHp * (1 + totals.hpPct / 100));
    totals.power += Math.round(totals.attack * 0.4 + totals.maxHp * 0.18);

    if (totals.power > state.stats.maxPower) state.stats.maxPower = totals.power;
    if (state.durability > totals.maxHp) state.durability = totals.maxHp;
    return totals;
  }

  // 检查指定仙林地图是否已解锁（需通前一张图的守关大 Boss + 达到战力门槛！）
  function getZoneUnlockStatus(idx) {
    if (idx === 0) return { unlocked: true, reason: '' };
    const z = DATA.ZONES[idx];
    const prevCleared = (state.zoneCleared[idx - 1] || 0) >= 6;
    const attrs = getTotalAttributes();
    const powerOk = Math.max(attrs.power, state.stats.maxPower) >= z.reqPower;
    if (!prevCleared && !powerOk) return { unlocked: false, reason: `需通【${DATA.ZONES[idx - 1].name}】且战力达 ${z.reqPower}` };
    if (!prevCleared) return { unlocked: false, reason: `需先击败【${DATA.ZONES[idx - 1].bossTitle}】` };
    if (!powerOk) return { unlocked: false, reason: `需战力达到 ${z.reqPower}` };
    return { unlocked: true, reason: '' };
  }

  function gainPlayerExp(rawExp) {
    const attrs = getTotalAttributes();
    const expGain = Math.max(1, Math.round(rawExp * (1 + attrs.expPct / 100)));
    state.playerExp += expGain;
    let leveledUp = false, realmBroke = false;
    let prevRealm = DATA.getRealm(state.playerLevel).name;

    while (state.playerExp >= DATA.getPlayerExpNeed(state.playerLevel)) {
      state.playerExp -= DATA.getPlayerExpNeed(state.playerLevel);
      state.playerLevel += 1;
      state.stats.playerLevel = Math.max(state.stats.playerLevel, state.playerLevel);
      leveledUp = true;
      const curRealm = DATA.getRealm(state.playerLevel).name;
      if (curRealm !== prevRealm) {
        realmBroke = true; prevRealm = curRealm; state.stamina += 20;
      } else {
        state.stamina += 8;
      }
    }

    if (leveledUp) {
      const realm = DATA.getRealm(state.playerLevel);
      AUDIO.playLevelUp(realmBroke);
      STAGE.triggerLevelUpEffect(state.playerLevel, realm.name, realmBroke);
      showToast(realmBroke ? `境界突破【${realm.name} Lv.${state.playerLevel}】，体力 +20` : `人物升至 Lv.${state.playerLevel}，体力 +8`);
    }
    return expGain;
  }

  function getPartDisplayName(part) {
    const r = DATA.RARITIES[part.rarity] || DATA.RARITIES[0];
    const m = DATA.MATERIALS.find((x) => x.id === part.material) || DATA.MATERIALS[0];
    const s = DATA.SLOTS.find((x) => x.id === part.slot) || DATA.SLOTS[0];
    const sh = s.shapes.find((x) => x.id === part.shape) || s.shapes[0];
    return `${r.name}·${m.name}${sh.name}`;
  }

  function formatSlotStatText(slotId, part, enhanceLv) {
    const eff = getPartEffectiveStat(part, enhanceLv);
    if (slotId === 'blade')  return `攻击力 +${eff}`;
    if (slotId === 'handle') return `生命/耐久 +${eff}`;
    if (slotId === 'back')   return `暴击率 +${Math.min(55, +(eff * 0.55).toFixed(1))}%`;
    if (slotId === 'wrap')   return `闪避率 +${Math.min(52, +(eff * 0.52).toFixed(1))}%`;
    return `眩晕率 +${Math.min(50, +(eff * 0.5).toFixed(1))}%`;
  }

  function formatSlotShortStat(slotId, part, enhanceLv) {
    const eff = getPartEffectiveStat(part, enhanceLv);
    if (slotId === 'blade')  return `攻${eff}`;
    if (slotId === 'handle') return `命${eff}`;
    if (slotId === 'back')   return `暴${Math.min(55, Math.round(eff * 0.55))}%`;
    if (slotId === 'wrap')   return `闪${Math.min(52, Math.round(eff * 0.52))}%`;
    return `晕${Math.min(50, Math.round(eff * 0.5))}%`;
  }

  function getPartIconUrl(part) {
    const key = `${part.slot}_${part.shape}_${part.material}_${part.rarity}`;
    if (!iconCache.has(key)) iconCache.set(key, AXE.renderPartIcon(part, 216));
    return iconCache.get(key);
  }

  // ========== 3. 大地图 5 根留白灵木池 ==========
  function createWorldWood({ forceSpecial = false, preferredX = null } = {}) {
    const zone = DATA.ZONES[state.zoneIndex] || DATA.ZONES[0];
    const attrs = getTotalAttributes();
    let x = preferredX, yRatio = 0.65 + Math.random() * 0.13;
    if (x === null) {
      for (let attempt = 0; attempt < 24; attempt++) {
        const candX = 100 + Math.random() * (STAGE.WORLD_W - 200);
        const candY = 0.64 + Math.random() * 0.14;
        if (!woods.some((w) => !w.splitting && Math.abs(w.x - candX) < 120 && Math.abs(w.yRatio - candY) < 0.08)) {
          x = candX; yRatio = candY; break;
        }
      }
      if (x === null) x = 120 + Math.random() * (STAGE.WORLD_W - 240);
    }

    if (forceSpecial) {
      return {
        id: 'w_' + woodIdSeq++, isSpecial: true, tier: 4, name: '秘宝奇木',
        x, yRatio, scale: 1.08, hp: 1, maxHp: 1, enterProgress: 0,
        squashX: 1, squashY: 1, hitFlash: 0, cracks: [], stunLeft: 0, splitting: false,
      };
    }

    const r = Math.random();
    const tier = r < 0.35 ? 1 : (r < 0.75 ? 2 : 3);
    const refAtk = Math.max(zone.recAttack, attrs.attack * 0.92);
    const tierMult = tier === 1 ? 0.82 : (tier === 2 ? 1.85 : 2.95);
    const hp = Math.max(12, Math.round(refAtk * tierMult * (0.94 + Math.random() * 0.12)));
    const scale = tier === 1 ? 0.84 : (tier === 2 ? 0.98 : 1.12);
    const name = tier === 1 ? '轻脆嫩木' : (tier === 2 ? zone.woodNames[0] : '百年重桩');

    return {
      id: 'w_' + woodIdSeq++, isSpecial: false, tier, name,
      x, yRatio, scale, hp, maxHp: hp, enterProgress: 0,
      squashX: 1, squashY: 1, hitFlash: 0, cracks: [], stunLeft: 0, splitting: false,
    };
  }

  function populateMapWoods() {
    woods = [];
    // 5 根疏密有致分布在 860px 宣纸画卷上，高级留白绝不杂乱！
    const slotsX = [145, 295, 455, 610, 755];
    slotsX.forEach((sx, idx) => {
      const w = createWorldWood({ forceSpecial: false, preferredX: sx + (Math.random() - 0.5) * 32 });
      w.yRatio = 0.64 + (idx % 3) * 0.06;
      w.enterProgress = 1;
      woods.push(w);
    });
    selectedWoodId = null;
    refreshHud();
  }

  function maintainMapWoods() {
    woods = woods.filter((w) => !w.splitting);
    const hasSpecial = woods.some((w) => w.isSpecial);
    if (!hasSpecial && state.specialCounter >= state.specialTarget) {
      const heroPos = STAGE.getHeroPos();
      const offset = heroPos.x > STAGE.WORLD_W * 0.5 ? -140 : 140;
      const spX = Math.max(120, Math.min(STAGE.WORLD_W - 120, heroPos.x + offset));
      const spWood = createWorldWood({ forceSpecial: true, preferredX: spX });
      spWood.yRatio = 0.69;
      woods.push(spWood);
      showToast('秘宝奇木现身林间，点击可开启六秒狂点破心');
    }
    while (woods.length < 5) {
      woods.push(createWorldWood({ forceSpecial: false }));
    }
    refreshHud();
  }

  // ========== 4. 按地图特产权重 & 品级上限生成装备 ==========
  function rollRarity(zoneIndex, farmLevel, stunStat, minRarityIdx = 0) {
    const probs = DATA.getDropProbabilities(zoneIndex, farmLevel, stunStat, minRarityIdx);
    const r = Math.random() * 100;
    let acc = 0;
    for (let i = 0; i < probs.length; i++) {
      acc += probs[i];
      if (r <= acc) return i;
    }
    return Math.min(DATA.ZONES[zoneIndex].maxRarityIdx, Math.max(minRarityIdx, 0));
  }

  function generatePart({ minRarityIdx = 0, bonusLevel = 0, forceRarityIdx = null, forceSlotId = null } = {}) {
    const attrs = getTotalAttributes();
    const zone = DATA.ZONES[state.zoneIndex];
    // 使用当前地图的【特产偏科部位权重】抽取部位！
    const slot = forceSlotId
      ? DATA.SLOTS.find((s) => s.id === forceSlotId)
      : DATA.rollZoneSlot(state.zoneIndex);
    const shape = slot.shapes[Math.floor(Math.random() * slot.shapes.length)];

    // 严格遵守地图品级上限（除非 Boss 秘宝强制指定且不越过神品）
    const rawRarity = forceRarityIdx !== null
      ? Math.min(5, Math.max(0, forceRarityIdx))
      : rollRarity(state.zoneIndex, state.farmLevel, attrs.stunChance, minRarityIdx);
    const rarityIdx = forceRarityIdx !== null ? rawRarity : Math.min(zone.maxRarityIdx, rawRarity);
    const rarity = DATA.RARITIES[rarityIdx];

    // 装备等级受【人物等级】与【当前地图等级区间 [minLv, maxLv]】双重约束！
    const [zMinLv, zMaxLv] = zone.levelRange;
    const rawLv = Math.max(zMinLv, Math.min(zMaxLv, state.playerLevel + bonusLevel + Math.floor(Math.random() * 2)));
    const level = Math.max(1, rawLv);

    const eligibleMats = DATA.MATERIALS.filter((m) => m.minLevel <= level + rarityIdx * 2);
    const mat = eligibleMats[Math.floor(Math.random() * eligibleMats.length)] || DATA.MATERIALS[0];

    const jitter = 0.92 + Math.random() * 0.16;
    let baseStat;
    if (slot.id === 'blade') {
      baseStat = Math.max(12, Math.round(12 * Math.pow(1.22, level - 1) * rarity.mult * shape.powerBias * jitter));
    } else if (slot.id === 'handle') {
      baseStat = Math.max(30, Math.round((34 + level * 6) * Math.pow(rarity.mult, 0.56) * shape.powerBias * jitter));
    } else {
      baseStat = Math.max(8, Math.round((9 + level * 2.2) * Math.pow(rarity.mult, 0.62) * shape.powerBias * jitter));
    }

    // 每件掉落部件必带 1 条【专属抗性护盾】（按所在仙林权重抽取），用来收集对策装克制不同特性 Boss！
    const resistType = DATA.rollZoneResist(state.zoneIndex);
    const resistRanges = [[16, 24], [24, 34], [32, 44], [40, 54], [48, 64], [56, 74]];
    const [rMin, rMax] = resistRanges[rarityIdx] || resistRanges[0];
    const resistVal = Math.round(rMin + Math.random() * (rMax - rMin));
    const resist = { id: resistType.id, name: resistType.name, val: resistVal };

    const [minAf, maxAf] = rarity.affixCount;
    const afCount = minAf + Math.floor(Math.random() * (maxAf - minAf + 1));
    const affixes = [];
    const poolCopy = [...DATA.AFFIX_POOL];
    for (let i = 0; i < afCount && poolCopy.length > 0; i++) {
      const idx = Math.floor(Math.random() * poolCopy.length);
      const picked = poolCopy.splice(idx, 1)[0];
      const tierRatio = (rarityIdx + 1) / 6;
      const val = Math.round(picked.min + (picked.max - picked.min) * (0.35 + tierRatio * 0.65) * (0.85 + Math.random() * 0.3));
      affixes.push({ id: picked.id, label: picked.label, val, unit: picked.unit, prefix: picked.prefix });
    }

    return {
      id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      slot: slot.id, rarity: rarityIdx, material: mat.id, shape: shape.id, level, baseStat, resist, affixes,
    };
  }

  function getDismantleRewards(part) {
    const r = DATA.RARITIES[part.rarity] || DATA.RARITIES[0];
    const zone = DATA.ZONES[state.zoneIndex];
    return {
      dust: Math.max(8, Math.round(r.dust * (1 + part.level * 0.16) * (0.7 + zone.dustMult * 0.3))),
      exp: Math.max(10, Math.round(r.exp * (1 + part.level * 0.14) * (0.7 + zone.expMult * 0.3))),
    };
  }

  // ========== 5. 砍木 & 6秒狂点破心 ==========
  function handleTapWood(woodId, { isFrenzyTap = false } = {}) {
    if (pendingDrop || activeSheet || inBattle) return;
    if (frenzy.active) { if (isFrenzyTap) registerFrenzyTap(); return; }
    const wood = woods.find((w) => w.id === woodId && !w.splitting);
    if (!wood) return;
    selectedWoodId = wood.id;
    refreshHud();
    if (!STAGE.isHeroNearWood(wood)) { STAGE.moveHeroToWood(wood); return; }
    interactWithWood(wood);
  }

  function handleArrivedWood(woodId) {
    if (pendingDrop || activeSheet || frenzy.active || inBattle) return;
    const wood = woods.find((w) => w.id === woodId && !w.splitting);
    if (wood) interactWithWood(wood);
  }

  function interactWithWood(wood) {
    if (!wood || wood.splitting) return;
    if (wood.isSpecial) {
      if (state.stamina <= 0) { handleNoStamina(); return; }
      startFrenzyChallenge(wood);
      return;
    }
    if (STAGE.isBusyForNewSwing()) return;
    if (wood.hp === wood.maxHp && state.stamina <= 0) { handleNoStamina(); return; }
    const bladeR = DATA.RARITIES[state.equipment.blade?.rarity || 0];
    STAGE.triggerSwing(wood, bladeR.border, () => resolveChopImpact(wood));
  }

  function resolveChopImpact(wood) {
    if (!wood || wood.splitting || wood.isSpecial) return;
    const attrs = getTotalAttributes();
    const zone = DATA.ZONES[state.zoneIndex];

    const isDull = state.durability <= 0;
    let isDodgeSave = false;
    if (state.durability > 0) {
      if (Math.random() * 100 < attrs.dodgeChance) isDodgeSave = true;
      else {
        state.durability = Math.max(0, state.durability - 1);
        if (state.durability === 0) showToast('斧刃发钝（攻击-35%），点右侧【磨刀石】即可复锋');
      }
    }

    let dmg = attrs.attack * (0.94 + Math.random() * 0.14);
    if (isDull) dmg *= 0.65;
    if (wood.stunLeft > 0) dmg *= 1.40;
    const isCrit = Math.random() * 100 < attrs.critChance;
    const isCombo = Math.random() * 100 < attrs.comboChance;
    const isStun = Math.random() * 100 < attrs.stunChance;
    if (isCrit) { dmg *= attrs.critDmg / 100; state.stats.critHits += 1; }
    if (isCombo) { dmg *= 1.80; state.stats.critHits += 1; }
    if (isStun) state.stats.critHits += 1;

    dmg = Math.max(1, Math.round(dmg));
    wood.hp = Math.max(0, wood.hp - dmg);

    AUDIO.playChop({ isCrit: isCrit || isCombo || isStun, isHeavy: wood.hp === 0 });
    STAGE.playHitFeedback({ wood, dmgText: `-${dmg}`, isCrit, isCombo, isStun, isDodgeSave, isDull, zone });

    if (wood.hp <= 0) onWoodSplitComplete(wood);
    else refreshHud();
  }

  function onWoodSplitComplete(wood) {
    const attrs = getTotalAttributes();
    const zone = DATA.ZONES[state.zoneIndex];
    if (Math.random() * 100 >= attrs.dodgeChance * 0.4 && state.stamina > 0) state.stamina -= 1;

    state.stats.logsChopped += 1;
    const tierMult = wood.tier === 3 ? 1.65 : (wood.tier === 2 ? 1.2 : 0.9);
    const dustGain = Math.round((10 + state.farmLevel * 3.8) * zone.dustMult * tierMult * (1 + attrs.dustPct / 100));
    state.dust += dustGain;
    const expGain = gainPlayerExp(Math.round((14 + state.farmLevel * 3) * zone.expMult * tierMult));
    state.specialCounter += 1;

    let droppedPart;
    if (state.stats.logsChopped === 1) {
      droppedPart = generatePart({ forceRarityIdx: 1, forceSlotId: 'blade' });
      droppedPart.baseStat = Math.max(droppedPart.baseStat, 24);
    } else {
      const minR = wood.tier === 3 && Math.random() < 0.45 ? 1 : 0;
      droppedPart = generatePart({ minRarityIdx: minR, bonusLevel: wood.tier === 3 ? 1 : 0 });
    }
    if (droppedPart.rarity >= 2) state.stats.rareDrops += 1;

    AUDIO.playSplit();
    STAGE.playSplitFeedback({ wood, rarityIdx: droppedPart.rarity, zone, dustGain, expGain });
    setTimeout(() => {
      maintainMapWoods();
      AUDIO.playDrop(droppedPart.rarity);
      handlePartDrop(droppedPart, wood.tier === 3 ? '劈开百年重桩掉落' : `${zone.name}灵木掉落`);
    }, 320);

    saveState();
    refreshHud();
  }

  function startFrenzyChallenge(wood) {
    const zone = DATA.ZONES[state.zoneIndex];
    const attrs = getTotalAttributes();
    if (state.stamina > 0) state.stamina -= 1;
    state.specialCounter = 0;
    state.specialTarget = 6 + Math.floor(Math.random() * 4);
    const targetTaps = Math.max(16, Math.round(zone.frenzyTargetTaps / (1 + attrs.frenzyPower / 100)));

    frenzy = {
      active: true, woodId: wood.id, timeLeft: 6.0, duration: 6.0,
      taps: 0, pct: 0, targetTaps, crossed100: false, startedAt: performance.now(), timerHandle: null,
    };

    $('frenzy-hud').classList.remove('hidden');
    document.querySelector('.stage-bottom-stack').classList.add('hidden');
    updateFrenzyHud();
    registerFrenzyTap();

    frenzy.timerHandle = setInterval(() => {
      if (!frenzy.active) return;
      const elapsed = (performance.now() - frenzy.startedAt) / 1000;
      frenzy.timeLeft = Math.max(0, frenzy.duration - elapsed);
      updateFrenzyHud();
      if (frenzy.timeLeft <= 0) finishFrenzyChallenge();
    }, 50);
  }

  function registerFrenzyTap() {
    if (!frenzy.active) return;
    const wood = woods.find((w) => w.id === frenzy.woodId);
    const zone = DATA.ZONES[state.zoneIndex];
    const prevPct = frenzy.pct;
    frenzy.taps += 1;
    frenzy.pct = Math.min(180, Math.round((frenzy.taps / frenzy.targetTaps) * 100));
    const crossed100 = !frenzy.crossed100 && frenzy.pct >= 100;
    if (crossed100) frenzy.crossed100 = true;

    AUDIO.playFrenzyTap(frenzy.pct);
    STAGE.triggerFrenzyChop({ wood, pct: frenzy.pct, tapGainText: `+${Math.max(1, frenzy.pct - prevPct)}%`, zone, crossed100 });
    updateFrenzyHud();
  }

  function updateFrenzyHud() {
    $('frenzy-time').textContent = frenzy.timeLeft.toFixed(1);
    const pctEl = $('frenzy-pct');
    pctEl.textContent = `${frenzy.pct}%`;
    pctEl.className = 'frenzy-pct-big' + (frenzy.pct >= 120 ? ' super' : (frenzy.pct >= 100 ? ' passed' : ''));
    $('frenzy-taps').textContent = frenzy.taps;
    const elapsed = Math.max(0.2, (performance.now() - frenzy.startedAt) / 1000);
    $('frenzy-cps').textContent = (frenzy.taps / elapsed).toFixed(1);
    $('frenzy-bar-fill').style.width = `${Math.min(100, (frenzy.pct / 150) * 100)}%`;
    $('frenzy-tier-tip').textContent = frenzy.pct >= 150 ? '神速无双！极品连跃，再赠大体力'
      : frenzy.pct >= 120 ? '超频破心！品质再升一档，冲向 150%'
      : frenzy.pct >= 100 ? '已达 100% 劈开！继续狂点冲 120% 升品'
      : `还差 ${100 - frenzy.pct}% 即可劈开秘宝奇木`;
  }

  function finishFrenzyChallenge() {
    clearInterval(frenzy.timerHandle);
    const wood = woods.find((w) => w.id === frenzy.woodId);
    const zone = DATA.ZONES[state.zoneIndex];
    const finalPct = frenzy.pct, taps = frenzy.taps;
    const cps = (taps / frenzy.duration).toFixed(1);
    frenzy.active = false;
    $('frenzy-hud').classList.add('hidden');
    document.querySelector('.stage-bottom-stack').classList.remove('hidden');
    if (finalPct > state.stats.bestFrenzyPct) state.stats.bestFrenzyPct = finalPct;

    if (finalPct >= 100) {
      state.stats.frenzyWins += 1;
      state.stats.logsChopped += 1;
      const bonusTier = finalPct >= 150 ? 2 : (finalPct >= 120 ? 1 : 0);
      const rewardRarityIdx = Math.min(5, Math.min(zone.maxRarityIdx + 1, zone.specialMinRarity + bonusTier));
      const mult = finalPct / 100;
      const bonusDust = Math.round(45 * zone.dustMult * mult * (1 + state.farmLevel * 0.18));
      const bonusExp = gainPlayerExp(Math.round(52 * zone.expMult * mult));
      const bonusStam = finalPct >= 150 ? 16 : (finalPct >= 120 ? 10 : 6);
      state.dust += bonusDust; state.stamina += bonusStam;

      const rewardPart = generatePart({ forceRarityIdx: rewardRarityIdx, bonusLevel: 1 + bonusTier });
      if (rewardPart.rarity >= 2) state.stats.rareDrops += 1;
      const rInfo = DATA.RARITIES[rewardPart.rarity];

      AUDIO.playSplit();
      if (wood) STAGE.playSplitFeedback({ wood, rarityIdx: rewardPart.rarity, zone, dustGain: bonusDust, expGain: bonusExp });
      setTimeout(() => AUDIO.playDrop(rewardPart.rarity), 180);

      $('fr-res-seal').textContent = '破心';
      $('fr-res-seal').className = 'result-seal';
      $('fr-res-title').textContent = finalPct >= 150 ? '神速无双 · 超频破心' : (finalPct >= 120 ? '极限手速 · 品质跃升' : '手速达标 · 破心成功');
      $('fr-res-pct').textContent = `达成 ${finalPct}%`;
      $('fr-res-desc').textContent = `六秒连劈 ${taps} 斧（${cps} 次/秒），取出【${rInfo.name}】法器！另赠 灵屑 +${bonusDust}、经验 +${bonusExp}、体力 +${bonusStam}。`;
      $('btn-fr-res-ok').textContent = '查验秘宝';
      $('btn-fr-res-ok').onclick = () => {
        $('modal-frenzy-result').classList.add('hidden');
        maintainMapWoods();
        handlePartDrop(rewardPart, `狂点奇木 ${finalPct}% 秘宝`, true);
      };
    } else {
      AUDIO.playBlueprintMiss();
      if (wood) wood.splitting = true;
      const pityDust = Math.round(10 * zone.dustMult);
      state.dust += pityDust;
      $('fr-res-seal').textContent = '惜败';
      $('fr-res-seal').className = 'result-seal fail';
      $('fr-res-title').textContent = '手速差了一步，未能劈开';
      $('fr-res-pct').textContent = `仅达成 ${finalPct}%`;
      $('fr-res-desc').textContent = `六秒共劈 ${taps} 斧，未达 100% 破壳门槛，奇木带着宝物遁走（回收灵屑 +${pityDust}）。`;
      $('btn-fr-res-ok').textContent = '继续寻木';
      $('btn-fr-res-ok').onclick = () => { $('modal-frenzy-result').classList.add('hidden'); maintainMapWoods(); refreshHud(); };
    }
    $('modal-frenzy-result').classList.remove('hidden');
    saveState();
    refreshHud();
  }

  // ========== 6. 战前妖怪情报卡 + 30 关可视化自动回合制 Boss 战 ==========
  function getNextStageForCurrentZone() {
    const z = DATA.ZONES[state.zoneIndex];
    const cleared = state.zoneCleared[state.zoneIndex] || 0;
    if (cleared >= z.stages.length) {
      return { stageCfg: z.stages[z.stages.length - 1], isReplay: true, cleared };
    }
    return { stageCfg: z.stages[cleared], isReplay: false, cleared };
  }

  function openBossIntelModal() {
    if (inBattle || pendingDrop || frenzy.active) return;
    if (activeSheet) closeSheet();
    const z = DATA.ZONES[state.zoneIndex];
    const { stageCfg, isReplay } = getNextStageForCurrentZone();
    const attrs = getTotalAttributes();

    $('intel-stage-badge').textContent = `${state.zoneIndex + 1}-${stageCfg.sub} ${stageCfg.isBoss ? '守关大妖' : '关卡情报'}`;
    $('intel-boss-name').textContent = stageCfg.name;
    $('intel-boss-img').src = `assets_ink/${z.bossSprite}.webp`;
    $('intel-boss-trait').textContent = stageCfg.trait || '灵林妖怪';
    $('intel-boss-hp').textContent = stageCfg.hp.toLocaleString();
    $('intel-boss-atk').textContent = stageCfg.atk.toLocaleString();

    const skEl = $('intel-boss-skill');
    if (stageCfg.skillEvery && stageCfg.skillName) {
      skEl.textContent = `每 ${stageCfg.skillEvery} 回合必杀：【${stageCfg.skillName}】×${stageCfg.skillMult} 倍伤害`;
      skEl.classList.remove('hidden');
    } else {
      skEl.classList.add('hidden');
    }

    // 实时四矛四盾对冲诊断（敌方进攻矛 vs 我方抗性盾）
    const checks = [
      { label: '敌方闪避', enemyVal: stageCfg.dodge || 0, myLabel: '我抗闪避', myVal: Math.round(attrs.antiDodge), cap: 75, warnTxt: '极易打空', midTxt: '偶有落空', safeTxt: '稳稳命中' },
      { label: '敌方眩晕', enemyVal: stageCfg.stun || 0,  myLabel: '我抗眩晕', myVal: Math.round(attrs.antiStun),  cap: 75, warnTxt: '易被连晕', midTxt: '偶有被控', safeTxt: '稳如磐石' },
      { label: '敌方暴击', enemyVal: stageCfg.crit || 0,  myLabel: '我抗暴击', myVal: Math.round(attrs.antiCrit),  cap: 80, warnTxt: '高爆预警', midTxt: '中等暴伤', safeTxt: '护心稳妥' },
      { label: '敌方连击', enemyVal: stageCfg.combo || 0, myLabel: '我抗连击', myVal: Math.round(attrs.antiCombo), cap: 75, warnTxt: '二连猛攻', midTxt: '偶有连斩', safeTxt: '成功断连' },
    ];

    $('intel-counter-grid').innerHTML = checks.map((c) => {
      const net = Math.max(0, Math.min(c.cap, c.enemyVal - c.myVal));
      const lvl = net >= 25 ? 'warn' : (net >= 12 ? 'mid' : 'safe');
      const txt = lvl === 'warn' ? `${c.warnTxt} ${net}%` : (lvl === 'mid' ? `${c.midTxt} ${net}%` : `${c.safeTxt} ${net}%`);
      return `
        <div class="counter-row ${lvl}">
          <span class="cr-label">${c.label} <b>${c.enemyVal}%</b></span>
          <span class="cr-vs">${c.myLabel} <b>${c.myVal}%</b></span>
          <span class="cr-badge">${txt}</span>
        </div>
      `;
    }).join('');

    // 若敌方拥有高抗性（如抗暴 45%+ 或抗晕 45%+），给出醒目提示！
    const enemyResNotes = [];
    if ((stageCfg.antiCrit || 0) >= 30) enemyResNotes.push(`抗暴击 ${stageCfg.antiCrit}%（我方实暴 ${Math.max(0, Math.round(attrs.critChance - stageCfg.antiCrit))}%）`);
    if ((stageCfg.antiStun || 0) >= 30) enemyResNotes.push(`抗眩晕 ${stageCfg.antiStun}%（我方实晕 ${Math.max(0, Math.round(attrs.stunChance - stageCfg.antiStun))}%）`);
    if ((stageCfg.antiDodge || 0) >= 25) enemyResNotes.push(`抗闪避 ${stageCfg.antiDodge}%`);
    if ((stageCfg.antiCombo || 0) >= 25) enemyResNotes.push(`抗连击 ${stageCfg.antiCombo}%`);
    const erEl = $('intel-enemy-resist-note');
    if (enemyResNotes.length > 0) {
      erEl.textContent = `敌方护盾警告：${enemyResNotes.join(' · ')}`;
      erEl.classList.remove('hidden');
    } else {
      erEl.classList.add('hidden');
    }

    $('intel-boss-tip').textContent = stageCfg.tip || '观察敌方属性并合理配装即可制胜！';
    $('intel-bag-hint').textContent = `行囊 ${state.bag.length}/${MAX_BAG_SIZE} 件`;
    const stamHint = isReplay ? Math.round(stageCfg.stamina * 0.25) : stageCfg.stamina;
    $('intel-reward-hint').textContent = `胜奖 体力+${stamHint} · 【${DATA.RARITIES[stageCfg.minRarity].name}】装`;

    $('modal-boss-intel').classList.remove('hidden');
  }

  function closeBossIntelModal() {
    $('modal-boss-intel').classList.add('hidden');
  }

  function startBossBattle() {
    if (inBattle || pendingDrop || activeSheet || frenzy.active) return;
    closeBossIntelModal();
    const z = DATA.ZONES[state.zoneIndex];
    const { stageCfg } = getNextStageForCurrentZone();
    const attrs = getTotalAttributes();
    const realm = DATA.getRealm(state.playerLevel);

    inBattle = true;
    $('modal-battle').classList.remove('hidden');
    $('bt-skill-banner').classList.add('hidden');
    $('bt-player-name').textContent = `${realm.name} Lv.${state.playerLevel}`;
    $('bt-enemy-name').textContent = stageCfg.isBoss ? `守关大妖 · ${stageCfg.name}` : stageCfg.name;
    $('btn-bt-speed').textContent = battleSpeed === 2 ? '倍速：2× 切 1×' : '倍速：1× 切 2×';

    BATTLE.setSpeed(battleSpeed);
    BATTLE.start({
      zone: { ...z, index: state.zoneIndex },
      stageCfg,
      playerAttrs: attrs,
      playerName: realm.name,
    });
  }

  function onBattleSkillBanner(skillName) {
    const el = $('bt-skill-banner');
    $('bt-skill-name').textContent = skillName;
    el.classList.remove('hidden');
    if (skillBannerTimer) clearTimeout(skillBannerTimer);
    skillBannerTimer = setTimeout(() => el.classList.add('hidden'), battleSpeed === 2 ? 620 : 1100);
  }

  function onBattleHudUpdate(info) {
    $('bt-round').textContent = info.round;
    const pPct = Math.round((info.playerHp / info.playerMaxHp) * 100);
    const pTrailPct = Math.round(((info.playerTrailHp ?? info.playerHp) / info.playerMaxHp) * 100);
    const ePct = Math.round((info.enemyHp / info.enemyMaxHp) * 100);
    const eTrailPct = Math.round(((info.enemyTrailHp ?? info.enemyHp) / info.enemyMaxHp) * 100);

    $('bt-player-hp-fill').style.width = `${pPct}%`;
    $('bt-player-hp-trail').style.width = `${pTrailPct}%`;
    $('bt-player-hp-num').textContent = `${info.playerHp} / ${info.playerMaxHp}`;
    $('bt-enemy-hp-fill').style.width = `${ePct}%`;
    $('bt-enemy-hp-trail').style.width = `${eTrailPct}%`;
    $('bt-enemy-hp-num').textContent = `${info.enemyHp} / ${info.enemyMaxHp}`;
    $('bt-logs').innerHTML = info.logs.map((l) => `<div>${l}</div>`).join('');
  }

  function buildDefeatPostMortem(res) {
    const t = res.telemetry || {};
    const reasons = [];
    if (t.enemyDodges >= 2) {
      reasons.push(`我方攻击被敌方闪避了 ${t.enemyDodges} 次 → 速换【抗闪避】法器！`);
    }
    if (t.playerStunnedTurns >= 2) {
      reasons.push(`我方被震晕跳过 ${t.playerStunnedTurns} 回合 → 速换【抗眩晕】法器！`);
    }
    if (t.enemyCrits >= 2 || t.enemyCombos >= 2) {
      reasons.push(`敌方触发暴击 ${t.enemyCrits || 0} 次、连击 ${t.enemyCombos || 0} 次 → 补【抗暴击/抗连击】并锻造斧柄！`);
    }
    if (res.timedOut) {
      reasons.push(`激战满 15 回合未能击溃（敌余 ${res.enemyHpLeftPct}% 血）→ 需锻造斧刃或改用连击高攻装！`);
    }
    const summary = reasons.length > 0 ? `【真实战损复盘】${reasons.join(' ')}` : `【真实战损复盘】双方硬碰硬输出/血量略逊一筹，建议先锻造斧刃与斧柄。`;
    return `${summary}\n${res.stageCfg.tip || ''}`;
  }

  function onBattleFinish(res) {
    inBattle = false;
    if (skillBannerTimer) clearTimeout(skillBannerTimer);
    $('bt-skill-banner').classList.add('hidden');
    $('modal-battle').classList.add('hidden');
    const zone = DATA.ZONES[res.zoneIndex];
    const st = res.stageCfg;

    if (res.won) {
      const prevCleared = state.zoneCleared[res.zoneIndex] || 0;
      const isFirstClear = st.sub > prevCleared;
      if (isFirstClear) {
        state.zoneCleared[res.zoneIndex] = st.sub;
        state.stats.stagesCleared = state.zoneCleared.reduce((a, b) => a + b, 0);
      }

      const mult = isFirstClear ? 1.0 : 0.45;
      const stamGain = isFirstClear ? st.stamina : Math.round(st.stamina * 0.25);
      const dustGain = Math.round(st.dust * mult);
      const expGain = gainPlayerExp(Math.round(st.exp * mult));
      state.stamina += stamGain;
      state.dust += dustGain;

      const rewardPart = generatePart({ forceRarityIdx: Math.min(zone.maxRarityIdx, st.minRarity), bonusLevel: st.isBoss ? 1 : 0 });
      if (rewardPart.rarity >= 2) state.stats.rareDrops += 1;
      const rInfo = DATA.RARITIES[rewardPart.rarity];

      let extraUnlockMsg = '';
      if (isFirstClear && st.isBoss && res.zoneIndex < DATA.ZONES.length - 1) {
        const nextZ = DATA.ZONES[res.zoneIndex + 1];
        extraUnlockMsg = `\n本图守关大妖已平定！战力达 ${nextZ.reqPower} 即可踏入【${nextZ.name}】解锁更高品级法器！`;
      }

      $('bt-res-seal').textContent = st.isBoss ? '伏妖' : '凯旋';
      $('bt-res-seal').className = 'result-seal';
      $('bt-res-title').textContent = `历战 ${res.rounds} 回合 · 斩杀${st.name}`;
      $('bt-res-desc').textContent = `获赠 体力 +${stamGain}、灵屑 +${dustGain}、经验 +${expGain}，并缴获【${rInfo.name}】秘宝部件！${extraUnlockMsg}`;
      $('btn-bt-res-ok').textContent = '查验战利品';
      $('btn-bt-res-ok').onclick = () => {
        $('modal-battle-result').classList.add('hidden');
        handlePartDrop(rewardPart, `${st.name} 战利品`, true);
      };
    } else {
      $('bt-res-seal').textContent = res.timedOut ? '超时' : '惜败';
      $('bt-res-seal').className = 'result-seal fail';
      $('bt-res-title').textContent = res.timedOut
        ? `15 回合狂暴超时（敌余 ${res.enemyHpLeftPct}% 血）`
        : `不敌${st.name}（敌余 ${res.enemyHpLeftPct}% 血）`;
      $('bt-res-desc').textContent = buildDefeatPostMortem(res);
      $('btn-bt-res-ok').textContent = '打开法器匣调整配装';
      $('btn-bt-res-ok').onclick = () => {
        $('modal-battle-result').classList.add('hidden');
        refreshHud();
        if (state.bag.length > 0) openSheet('bag');
      };
    }

    $('modal-battle-result').classList.remove('hidden');
    saveState();
    refreshHud();
  }

  // ========== 7. 自动寻木驱动 ==========
  function toggleAutoHunt() {
    autoHunt = !autoHunt;
    $('btn-auto-hunt').classList.toggle('active', autoHunt);
    $('auto-hunt-text').textContent = autoHunt ? '寻木中' : '自动寻木';
    AUDIO.playEquip();
    showToast(autoHunt ? '已开启自动寻木：道童将自动巡林砍伐' : '已切换为手动寻木');
  }

  function runAutoHuntTick() {
    if (!autoHunt || pendingDrop || activeSheet || frenzy.active || inBattle) return;
    if (!$('modal-frenzy-result').classList.contains('hidden')) return;
    if (!$('modal-battle-result').classList.contains('hidden')) return;
    if (!$('modal-boss-intel').classList.contains('hidden')) return;
    if (state.stamina <= 0) return;
    if (state.durability <= 0) { doSharpenAxe(); return; }

    const heroPos = STAGE.getHeroPos();
    if (heroPos.moving) return;

    let target = woods.find((w) => w.id === selectedWoodId && !w.splitting && !w.isSpecial);
    if (!target) {
      const normals = woods.filter((w) => !w.splitting && !w.isSpecial);
      if (normals.length > 0) {
        normals.sort((a, b) => Math.abs(a.x - heroPos.x) - Math.abs(b.x - heroPos.x));
        target = normals[0];
      }
    }
    if (!target) return;
    selectedWoodId = target.id;
    if (!STAGE.isHeroNearWood(target)) { STAGE.moveHeroToWood(target); return; }
    if (!STAGE.isBusyForNewSwing()) interactWithWood(target);
  }

  // ========== 8. 换装对比 / 磨刀 / 主线 / 成就 ==========
  function handlePartDrop(newPart, sourceText, skipAuto = false) {
    const curPart = state.equipment[newPart.slot];
    const enhLv = state.slotEnhance[newPart.slot] || 0;
    const oldPower = curPart ? getPartPower(curPart, enhLv) : 0;
    const newPower = getPartPower(newPart, enhLv);

    const maxAutoR = state.settings.autoDismantleMaxRarity;
    if (!skipAuto && state.farmLevel >= 3 && maxAutoR >= 0 && newPart.rarity <= Math.min(2, maxAutoR) && newPower <= oldPower) {
      const rw = getDismantleRewards(newPart);
      state.dust += rw.dust;
      const exp = gainPlayerExp(rw.exp);
      AUDIO.playDismantle();
      showToast(`自动拆解 ${getPartDisplayName(newPart)}：+${rw.dust}灵屑 +${exp}经验`);
      saveState();
      refreshHud();
      return;
    }

    pendingDrop = { part: newPart, sourceText };
    renderCompareModal(curPart, newPart, enhLv, sourceText);
    $('modal-compare').classList.remove('hidden');
  }

  function renderCompareModal(oldPart, newPart, enhLv, sourceText) {
    const slotInfo = DATA.SLOTS.find((s) => s.id === newPart.slot);
    const oldR = DATA.RARITIES[oldPart.rarity];
    const newR = DATA.RARITIES[newPart.rarity];
    const oldPower = getPartPower(oldPart, enhLv);
    const newPower = getPartPower(newPart, enhLv);
    const diff = newPower - oldPower;

    $('compare-source-tag').textContent = sourceText;
    $('compare-title').textContent = `获得【${slotInfo.name} · ${slotInfo.statName}】`;
    $('compare-title').style.color = newR.color;

    $('compare-old-frame').style.borderColor = oldR.border;
    $('compare-old-img').src = getPartIconUrl(oldPart);
    $('compare-old-lv').textContent = `Lv.${oldPart.level}`;
    $('compare-old-name').textContent = getPartDisplayName(oldPart);
    $('compare-old-name').style.color = oldR.color;
    $('compare-old-power').textContent = oldPower;
    $('compare-old-stat').textContent = formatSlotStatText(slotInfo.id, oldPart, enhLv);
    $('compare-old-resist').textContent = oldPart.resist ? `护盾：${oldPart.resist.name} +${oldPart.resist.val}%` : '无抗性护盾';
    renderAffixList($('compare-old-affixes'), oldPart.affixes);

    $('compare-new-box').style.borderColor = newR.border;
    $('compare-new-frame').style.borderColor = newR.border;
    $('compare-new-img').src = getPartIconUrl(newPart);
    $('compare-new-lv').textContent = `Lv.${newPart.level}`;
    $('compare-new-name').textContent = getPartDisplayName(newPart);
    $('compare-new-name').style.color = newR.color;
    $('compare-new-power').textContent = newPower;
    $('compare-new-stat').textContent = formatSlotStatText(slotInfo.id, newPart, enhLv);
    $('compare-new-resist').textContent = newPart.resist ? `护盾：${newPart.resist.name} +${newPart.resist.val}%` : '无抗性护盾';
    renderAffixList($('compare-new-affixes'), newPart.affixes);

    const diffEl = $('compare-diff-badge');
    if (diff > 0) { diffEl.textContent = `▲ +${diff}`; diffEl.className = 'diff-up'; }
    else if (diff < 0) { diffEl.textContent = `▼ ${diff}`; diffEl.className = 'diff-down'; }
    else { diffEl.textContent = '= 持平'; diffEl.className = 'diff-eq'; }

    const newRw = getDismantleRewards(newPart);
    const oldRw = getDismantleRewards(oldPart);
    $('dismantle-dust-hint').textContent = `+${newRw.dust}屑 +${newRw.exp}经`;
    $('store-bag-hint').textContent = `备战 ${state.bag.length}/${MAX_BAG_SIZE}`;
    $('btn-store-new').disabled = state.bag.length >= MAX_BAG_SIZE;
    $('equip-old-dust-hint').textContent = `旧件 +${oldRw.dust}屑`;
  }

  function storePendingInBag() {
    if (!pendingDrop) return;
    if (state.bag.length >= MAX_BAG_SIZE) {
      showToast(`法器匣已满（${MAX_BAG_SIZE}/${MAX_BAG_SIZE}），请先拆解闲置对策装`);
      return;
    }
    const part = pendingDrop.part;
    state.bag.push(part);
    state.stats.bagSaved = (state.stats.bagSaved || 0) + 1;
    AUDIO.playEquip();
    showToast(`已收入法器匣：${getPartDisplayName(part)}（${part.resist ? part.resist.name + '+' + part.resist.val + '%' : ''}）`);
    pendingDrop = null;
    $('modal-compare').classList.add('hidden');
    saveState();
    refreshHud();
  }

  function renderAffixList(ul, affixes) {
    ul.innerHTML = '';
    if (!affixes || affixes.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty-affix';
      li.textContent = '无附加词条';
      ul.appendChild(li);
      return;
    }
    affixes.forEach((af) => {
      const li = document.createElement('li');
      li.textContent = `${af.label} ${af.prefix}${af.val}${af.unit}`;
      ul.appendChild(li);
    });
  }

  function resolvePendingDrop(equipIt) {
    if (!pendingDrop) return;
    const newPart = pendingDrop.part;
    const oldPart = state.equipment[newPart.slot];
    if (equipIt) {
      const rw = oldPart ? getDismantleRewards(oldPart) : { dust: 0, exp: 0 };
      state.equipment[newPart.slot] = newPart;
      state.dust += rw.dust;
      const exp = gainPlayerExp(rw.exp);
      state.stats.equipsChanged += 1;
      if (newPart.slot === 'handle') state.durability = getTotalAttributes().maxHp;
      AUDIO.playEquip();
      showToast(`已佩戴 ${getPartDisplayName(newPart)}，旧件化 +${rw.dust}灵屑 +${exp}经验`);
    } else {
      const rw = getDismantleRewards(newPart);
      state.dust += rw.dust;
      const exp = gainPlayerExp(rw.exp);
      AUDIO.playDismantle();
      showToast(`已化灵屑 +${rw.dust}，经验 +${exp}`);
    }
    pendingDrop = null;
    $('modal-compare').classList.add('hidden');
    getTotalAttributes();
    saveState();
    refreshHud();
  }

  function handleNoStamina() {
    if (isCurrentQuestReady()) { claimMainQuest(); return; }
    const claimable = getClaimableAchCount();
    if (claimable > 0) {
      showToast(`体力暂空，有 ${claimable} 项成就可领体力`);
      openSheet('achievements');
    } else {
      showToast('体力暂空，可通过闯关斩妖、升级灵树或稍候恢复');
    }
  }

  function doSharpenAxe() {
    const attrs = getTotalAttributes();
    if (state.durability >= attrs.maxHp && state.sharpenBuffLeft > 2) { showToast('斧刃锋利如初，暂无需打磨'); return; }
    state.durability = attrs.maxHp;
    state.sharpenBuffLeft = 10;
    state.stats.sharpenCount += 1;
    AUDIO.playSharpen();
    STAGE.triggerSharpenEffect();
    showToast('磨刀完毕：耐久回满，十秒内攻击力 +25%');
    saveState();
    refreshHud();
  }

  function getCurrentQuest() {
    if (state.questIndex >= DATA.MAIN_QUESTS.length) return null;
    const q = DATA.MAIN_QUESTS[state.questIndex];
    const val = state.stats[q.statKey] || 0;
    return { ...q, idx: state.questIndex, val, ready: val >= q.target };
  }
  function isCurrentQuestReady() { const q = getCurrentQuest(); return !!(q && q.ready); }

  function claimMainQuest() {
    const q = getCurrentQuest();
    if (!q) { openSheet('achievements'); return; }
    if (!q.ready) {
      if (q.statKey === 'stagesCleared') openBossIntelModal();
      else if (q.statKey === 'farmLevel') openSheet('farm');
      else if (q.statKey === 'enhanceCount') openSheet('slot', 'blade');
      else if (q.statKey === 'bagSaved') showToast('砍开原木掉落法器时，点击中间【入法器匣】即可收录对策装');
      else showToast(`当前目标：${q.text}（${q.val}/${q.target}）`);
      return;
    }
    state.questIndex += 1;
    state.stamina += q.stamina;
    state.dust += q.dust;
    const exp = gainPlayerExp(q.exp);
    AUDIO.playUpgrade();
    showToast(`卷宗达成：体力 +${q.stamina} · 灵屑 +${q.dust} · 经验 +${exp}`);
    saveState();
    refreshHud();
  }

  function getAchLineStatus(line) {
    const claimedIdx = state.achClaimedTier[line.id] || 0;
    const val = state.stats[line.statKey] || 0;
    if (claimedIdx >= line.tiers.length) return { line, claimedIdx, tier: null, val, claimable: false, isAllDone: true };
    const tier = line.tiers[claimedIdx];
    return { line, claimedIdx, tier, val, claimable: val >= tier.target, isAllDone: false };
  }
  function getClaimableAchCount() { return DATA.ACHIEVEMENT_LINES.map(getAchLineStatus).filter((x) => x.claimable).length; }

  function claimAchievement(lineId) {
    const line = DATA.ACHIEVEMENT_LINES.find((l) => l.id === lineId);
    if (!line) return;
    const st = getAchLineStatus(line);
    if (!st.claimable) return;
    state.achClaimedTier[lineId] = st.claimedIdx + 1;
    state.stamina += st.tier.stamina;
    state.dust += st.tier.dust;
    AUDIO.playUpgrade();
    showToast(`领取【${line.title}】：体力 +${st.tier.stamina} · 灵屑 +${st.tier.dust}`);
    saveState(); refreshHud();
    if (activeSheet === 'achievements') renderAchievementsSheet();
  }

  function claimAllAchievements() {
    let totalStam = 0, totalDust = 0, count = 0, progressed = true;
    while (progressed) {
      progressed = false;
      for (const line of DATA.ACHIEVEMENT_LINES) {
        const st = getAchLineStatus(line);
        if (st.claimable) {
          state.achClaimedTier[line.id] = st.claimedIdx + 1;
          totalStam += st.tier.stamina; totalDust += st.tier.dust; count += 1; progressed = true;
        }
      }
    }
    if (count > 0) {
      state.stamina += totalStam; state.dust += totalDust;
      AUDIO.playUpgrade();
      showToast(`一键领取 ${count} 项成就：体力 +${totalStam} · 灵屑 +${totalDust}`);
      saveState(); refreshHud();
      if (activeSheet === 'achievements') renderAchievementsSheet();
    }
  }

  // ========== 9. 抽屉面板（灵树 / 仙林地图 / 成就 / 锻造 / 12格法器行囊 / 属性设置） ==========
  function openSheet(type, extra) {
    if (frenzy.active || inBattle) return;
    activeSheet = type;
    $('modal-sheet').classList.remove('hidden');
    if (type === 'farm') renderFarmSheet();
    else if (type === 'zones') renderZonesSheet();
    else if (type === 'achievements') renderAchievementsSheet();
    else if (type === 'slot') renderSlotEnhanceSheet(extra);
    else if (type === 'bag') renderBagSheet();
    else if (type === 'settings') renderSettingsSheet();
  }
  function closeSheet() {
    const reopenIntel = intelReturnPending && activeSheet === 'bag';
    intelReturnPending = false;
    activeSheet = null;
    $('modal-sheet').classList.add('hidden');
    if (reopenIntel) openBossIntelModal();
  }

  function equipFromBag(bagIdx) {
    const item = state.bag[bagIdx];
    if (!item) return;
    const prev = state.equipment[item.slot];
    state.equipment[item.slot] = item;
    if (prev) state.bag[bagIdx] = prev;
    else state.bag.splice(bagIdx, 1);
    state.stats.equipsChanged += 1;
    if (item.slot === 'handle') state.durability = getTotalAttributes().maxHp;
    AUDIO.playEquip();
    showToast(`已换上 ${getPartDisplayName(item)}（原佩戴件已安全退回法器匣）`);
    saveState();
    refreshHud();
    if (activeSheet === 'bag') renderBagSheet();
  }

  function dismantleFromBag(bagIdx) {
    const item = state.bag[bagIdx];
    if (!item) return;
    const rw = getDismantleRewards(item);
    state.bag.splice(bagIdx, 1);
    state.dust += rw.dust;
    const exp = gainPlayerExp(rw.exp);
    AUDIO.playDismantle();
    showToast(`已拆解 ${getPartDisplayName(item)}：+${rw.dust}灵屑 +${exp}经验`);
    saveState();
    refreshHud();
    if (activeSheet === 'bag') renderBagSheet();
  }

  function renderBagSheet() {
    $('sheet-title').textContent = `备战法器匣（${state.bag.length}/${MAX_BAG_SIZE}）`;
    const attrs = getTotalAttributes();
    const body = $('sheet-body');
    body.innerHTML = '';

    if (intelReturnPending) {
      const backBtn = document.createElement('button');
      backBtn.className = 'btn btn-gold btn-full';
      backBtn.innerHTML = '配装完毕 · 返回妖怪情报卡开战<small>实时刷新四矛四盾对冲表</small>';
      backBtn.onclick = () => closeSheet();
      body.appendChild(backBtn);
    }

    const headerHtml = document.createElement('div');
    headerHtml.innerHTML = `
      <div class="bag-summary-bar">
        <span>当前四维抗性护盾（互换不损锻造等级与旧件）</span>
        <b style="color:var(--cinnabar);">战力 ${attrs.power.toLocaleString()}</b>
      </div>
      <div class="bag-resist-pills" style="margin-top:7px;">
        <div class="bag-resist-pill"><span>抗闪避</span><b>${Math.round(attrs.antiDodge)}%</b></div>
        <div class="bag-resist-pill"><span>抗眩晕</span><b>${Math.round(attrs.antiStun)}%</b></div>
        <div class="bag-resist-pill"><span>抗暴击</span><b>${Math.round(attrs.antiCrit)}%</b></div>
        <div class="bag-resist-pill"><span>抗连击</span><b>${Math.round(attrs.antiCombo)}%</b></div>
      </div>
    `;
    body.appendChild(headerHtml);

    if (state.bag.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'bag-empty';
      empty.innerHTML = '法器匣空空如也。<br/>砍木头掉落带有【抗闪避 / 抗眩晕 / 抗暴击 / 抗连击】的法器时，点击中间【入法器匣】即可存作对策装，打不同特性 Boss 随时一键切换！';
      body.appendChild(empty);
      return;
    }

    const indexed = state.bag.map((part, idx) => ({ part, idx }));
    indexed.sort((a, b) => (b.part.rarity - a.part.rarity) || (b.part.level - a.part.level));

    indexed.forEach(({ part, idx }) => {
      const slotInfo = DATA.SLOTS.find((s) => s.id === part.slot);
      const rInfo = DATA.RARITIES[part.rarity] || DATA.RARITIES[0];
      const enhLv = state.slotEnhance[part.slot] || 0;
      const curPart = state.equipment[part.slot];
      const diff = getPartPower(part, enhLv) - (curPart ? getPartPower(curPart, enhLv) : 0);
      const diffTxt = diff > 0 ? `<span style="color:var(--jade);font-weight:800;">▲+${diff}</span>` : (diff < 0 ? `<span style="color:var(--cinnabar);font-weight:800;">▼${diff}</span>` : `<span>持平</span>`);
      const affixTxt = (part.affixes || []).map((a) => `${a.label}${a.prefix}${a.val}${a.unit}`).join(' · ');

      const card = document.createElement('div');
      card.className = 'bag-item-card';
      card.style.borderColor = rInfo.border;
      card.innerHTML = `
        <div class="bag-item-icon" style="border-color:${rInfo.border};">
          <img src="${getPartIconUrl(part)}" alt="${slotInfo.name}" />
          <span class="part-lv-tag">Lv.${part.level}</span>
        </div>
        <div class="bag-item-info">
          <div class="bag-item-name" style="color:${rInfo.color};">[${slotInfo.name}] ${getPartDisplayName(part)}</div>
          <div class="bag-item-line">${formatSlotStatText(slotInfo.id, part, enhLv)} ｜ 战力差 ${diffTxt}</div>
          <span class="bag-item-resist">${part.resist ? `护盾：${part.resist.name} +${part.resist.val}%` : '无护盾'}</span>
          ${affixTxt ? `<div class="bag-item-line" style="color:var(--jade);font-size:10.5px;">${affixTxt}</div>` : ''}
        </div>
        <div class="bag-item-btns">
          <button class="btn-mini btn-primary" data-bag-equip="${idx}">换上</button>
          <button class="btn-mini btn-secondary" data-bag-del="${idx}">化屑</button>
        </div>
      `;
      body.appendChild(card);
    });

    body.querySelectorAll('button[data-bag-equip]').forEach((b) => {
      b.onclick = () => equipFromBag(Number(b.dataset.bagEquip));
    });
    body.querySelectorAll('button[data-bag-del]').forEach((b) => {
      b.onclick = () => dismantleFromBag(Number(b.dataset.bagDel));
    });
  }

  function renderFarmSheet() {
    $('sheet-title').textContent = '灵树修行 · 提升品级爆率';
    const cur = DATA.getFarmConfig(state.farmLevel);
    const isMax = state.farmLevel >= 25;
    const next = isMax ? cur : DATA.getFarmConfig(state.farmLevel + 1);
    const attrs = getTotalAttributes();
    const zone = DATA.ZONES[state.zoneIndex];
    const curProbs = DATA.getDropProbabilities(state.zoneIndex, state.farmLevel, attrs.stunChance);
    const nextProbs = DATA.getDropProbabilities(state.zoneIndex, next.lv, attrs.stunChance);
    const canAfford = !isMax && state.dust >= cur.cost;

    $('sheet-body').innerHTML = `
      <div class="info-card">
        <div class="info-row">
          <b>灵树境界</b>
          <b style="color:var(--jade);font-size:16px;">Lv.${state.farmLevel} ${isMax ? '(圆满)' : `→ Lv.${next.lv}`}</b>
        </div>
        <div class="info-sub">
          体力上限：<b>${cur.maxStamina}</b> ${isMax ? '' : `→ <b style="color:var(--jade)">${next.maxStamina}</b>`}
          &nbsp;｜&nbsp; 回体：<b>${cur.regenSec}秒/点</b>
        </div>
        <div class="info-sub" style="color:var(--gold);margin-top:5px;">升级灵树立赠体力 +15 与大量经验，并提升当前仙林品级爆率（最高品级受所在仙林限制，闯关解锁高阶仙林可开放紫/橙/红池）。</div>
      </div>

      <div class="info-card">
        <div class="info-row">
          <b>【${zone.name}】品级爆率</b>
          <span style="font-size:11px;color:var(--cyan-ink);">${zone.specialtyText}</span>
        </div>
        <div class="prob-grid">
          ${DATA.RARITIES.map((r, i) => `
            <div class="prob-cell" style="border:1px solid ${r.border}66;">
              <span style="color:${r.color};font-weight:800;">${r.name}(${r.short})</span>
              <b>${curProbs[i].toFixed(1)}%</b>
              ${i > zone.maxRarityIdx
                ? `<span style="font-size:9.5px;color:var(--ink-dim);">高阶图开放</span>`
                : (!isMax && Math.abs(nextProbs[i] - curProbs[i]) >= 0.1
                  ? `<span style="font-size:10px;color:${nextProbs[i] > curProbs[i] ? 'var(--jade)' : 'var(--ink-dim)'};">→ ${nextProbs[i].toFixed(1)}%</span>`
                  : `<span style="font-size:10px;color:var(--ink-dim);">—</span>`)}
            </div>
          `).join('')}
        </div>
      </div>

      <button id="btn-do-farm-up" class="btn btn-primary btn-full" ${canAfford ? '' : 'disabled'}>
        ${isMax ? '灵树已达最高境界' : `提升灵树至 Lv.${next.lv}`}
        ${isMax ? '' : `<small>消耗 ${cur.cost} 灵屑（当前拥有 ${state.dust}）</small>`}
      </button>
    `;

    const upBtn = $('btn-do-farm-up');
    if (upBtn && !isMax) {
      upBtn.onclick = () => {
        if (state.dust < cur.cost) return;
        state.dust -= cur.cost;
        state.farmLevel += 1;
        state.stats.farmLevel = Math.max(state.stats.farmLevel, state.farmLevel);
        state.stamina += 15;
        gainPlayerExp(28 + state.farmLevel * 10);
        AUDIO.playUpgrade();
        showToast(`灵树升至 Lv.${state.farmLevel}，赠体力 +15`);
        saveState(); refreshHud(); renderFarmSheet();
      };
    }
  }

  function renderZonesSheet() {
    $('sheet-title').textContent = '仙林舆图 · 特产爆率与闯关进度';
    const body = $('sheet-body');
    body.innerHTML = `<div class="info-sub">击败当前仙林守关大妖且战力达标，即可开启下一高阶仙林！不同仙林的品级上限、等级区间与部位偏科爆率各不相同。</div>`;

    DATA.ZONES.forEach((zone, idx) => {
      const unlock = getZoneUnlockStatus(idx);
      const isCurrent = state.zoneIndex === idx;
      const cleared = state.zoneCleared[idx] || 0;
      const card = document.createElement('div');
      card.className = `zone-card ${isCurrent ? 'active' : ''} ${unlock.unlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="zone-head">
          <span class="zone-title">${zone.name} <small style="font-family:var(--font-sans);font-size:11px;color:var(--ink-mid);">通关 ${cleared}/6</small></span>
          <span class="zone-tag">${zone.rarityBadge}</span>
        </div>
        <div class="zone-spec">${zone.specialtyText}</div>
        <div class="info-sub">掉落等级 Lv.${zone.levelRange[0]}–${zone.levelRange[1]} ｜ 守关大妖：${zone.bossTitle}（${zone.stages[zone.stages.length - 1].trait}）</div>
        <div class="info-row" style="font-size:11.5px;margin-top:2px;">
          <span>灵屑 ×${zone.dustMult} · 经验 ×${zone.expMult}</span>
          ${unlock.unlocked
            ? (isCurrent ? '<span style="color:var(--jade);font-weight:800;">当前采伐中</span>' : `<button class="btn-mini btn-primary" data-z="${idx}">前往此图</button>`)
            : `<span style="color:var(--cinnabar);font-weight:700;">${unlock.reason}</span>`}
        </div>
      `;
      body.appendChild(card);
    });

    body.querySelectorAll('button[data-z]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.z);
        state.zoneIndex = idx;
        if (!state.seenZones.includes(idx)) state.seenZones.push(idx);
        AUDIO.playEquip();
        showToast(`已踏入【${DATA.ZONES[idx].name}】`);
        closeSheet();
        populateMapWoods();
        saveState();
        refreshHud();
      };
    });
  }

  function renderAchievementsSheet() {
    $('sheet-title').textContent = '修行成就 · 领取体力';
    const statuses = DATA.ACHIEVEMENT_LINES.map(getAchLineStatus);
    const claimableCount = statuses.filter((s) => s.claimable).length;
    statuses.sort((a, b) => (a.claimable !== b.claimable ? (a.claimable ? -1 : 1) : a.isAllDone !== b.isAllDone ? (a.isAllDone ? 1 : -1) : 0));
    const body = $('sheet-body');
    body.innerHTML = '';

    if (claimableCount > 0) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-gold btn-full';
      btn.innerHTML = `一键领取全部成就（${claimableCount} 项）<small>体力直接叠加，不受上限浪费</small>`;
      btn.onclick = claimAllAchievements;
      body.appendChild(btn);
    }

    statuses.forEach((st) => {
      const card = document.createElement('div');
      card.className = `ach-card ${st.claimable ? 'claimable' : ''}`;
      if (st.isAllDone) {
        card.innerHTML = `<div class="ach-top"><span class="ach-name">${ASSETS.icon(st.line.icon)} ${st.line.title}</span><span style="color:var(--jade);font-size:12px;font-weight:800;">圆满</span></div>`;
      } else {
        const pct = Math.min(100, Math.round((st.val / st.tier.target) * 100));
        card.innerHTML = `
          <div class="ach-top">
            <span class="ach-name">${ASSETS.icon(st.line.icon)} ${st.line.title} <small style="font-family:var(--font-sans);color:var(--ink-dim);">(${st.claimedIdx + 1}/${st.line.tiers.length})</small></span>
            <span class="ach-reward">体力 +${st.tier.stamina} · 灵屑 +${st.tier.dust}</span>
          </div>
          <div style="font-size:12px;color:var(--ink-mid);">${st.line.desc(st.tier.target)}</div>
          <div class="ach-progress-track"><div class="ach-progress-fill" style="width:${pct}%"></div></div>
          <div class="ach-foot">
            <span>进度：${Math.min(st.val, st.tier.target)} / ${st.tier.target}</span>
            ${st.claimable ? `<button class="btn-mini btn-gold" data-claim="${st.line.id}">领取体力</button>` : `<span>${pct}%</span>`}
          </div>
        `;
      }
      body.appendChild(card);
    });
    body.querySelectorAll('button[data-claim]').forEach((b) => { b.onclick = () => claimAchievement(b.dataset.claim); });
  }

  function renderSlotEnhanceSheet(slotId) {
    const slotInfo = DATA.SLOTS.find((s) => s.id === slotId);
    const part = state.equipment[slotId];
    const enhLv = state.slotEnhance[slotId] || 0;
    const cost = DATA.getSlotEnhanceCost(enhLv);
    const rInfo = DATA.RARITIES[part.rarity];
    const canAfford = state.dust >= cost;

    $('sheet-title').textContent = `${slotInfo.name} · 部位锻造升级`;
    $('sheet-body').innerHTML = `
      <div class="info-card" style="display:flex;gap:12px;align-items:center;">
        <div class="part-icon-frame" style="border-color:${rInfo.border};margin:0;flex-shrink:0;">
          <img src="${getPartIconUrl(part)}" alt="${slotInfo.name}" />
          <span class="part-lv-tag">Lv.${part.level}</span>
        </div>
        <div style="flex:1;">
          <div style="font-family:var(--font-serif);font-weight:900;font-size:15px;color:${rInfo.color};">${getPartDisplayName(part)}</div>
          <div class="info-sub">${slotInfo.desc}</div>
          <div style="margin-top:6px;font-size:13px;">
            <b>${formatSlotStatText(slotId, part, enhLv)}</b> → <b style="color:var(--jade);">${formatSlotStatText(slotId, part, enhLv + 1)}</b>
            <span style="color:var(--gold);font-size:11px;margin-left:5px;">(锻造 +${enhLv})</span>
          </div>
        </div>
      </div>
      <div class="info-card">
        <div class="info-row">
          <b>部件抗性与词条</b>
          <span class="part-resist" style="margin:0;">${part.resist ? `护盾：${part.resist.name} +${part.resist.val}%` : '无护盾'}</span>
        </div>
        <ul class="part-affixes" style="margin-top:6px;">
          ${(part.affixes && part.affixes.length > 0)
            ? part.affixes.map((a) => `<li>${a.label} ${a.prefix}${a.val}${a.unit}</li>`).join('')
            : '<li class="empty-affix">无附加词条（高品法器附带更多战斗词条）</li>'}
        </ul>
        <div class="info-sub" style="color:var(--jade);margin-top:8px;">锻造等级永久留存于【${slotInfo.name}】槽位（每级 +12%），换新法器自动继承。</div>
      </div>
      <button id="btn-do-enhance" class="btn btn-primary btn-full" ${canAfford ? '' : 'disabled'}>
        锻造升级【${slotInfo.name}】至 +${enhLv + 1}
        <small>消耗 ${cost} 灵屑（当前拥有 ${state.dust}）</small>
      </button>
    `;
    $('btn-do-enhance').onclick = () => {
      if (state.dust < cost) return;
      state.dust -= cost;
      state.slotEnhance[slotId] = enhLv + 1;
      state.stats.enhanceCount += 1;
      if (slotId === 'handle') state.durability = getTotalAttributes().maxHp;
      AUDIO.playUpgrade();
      getTotalAttributes();
      showToast(`【${slotInfo.name}】锻造升至 +${enhLv + 1}`);
      saveState(); refreshHud(); renderSlotEnhanceSheet(slotId);
    };
  }

  function renderSettingsSheet() {
    $('sheet-title').textContent = '道童全属性与设置';
    const attrs = getTotalAttributes();
    const realm = DATA.getRealm(state.playerLevel);
    const autoUnlocked = state.farmLevel >= 3;

    $('sheet-body').innerHTML = `
      <div class="info-card">
        <div class="info-row">
          <b style="font-family:var(--font-serif);font-size:15px;">${realm.name} · Lv.${state.playerLevel}</b>
          <b style="color:var(--cinnabar);">总战力 ${attrs.power.toLocaleString()}</b>
        </div>
        <div class="info-sub" style="line-height:1.95;color:var(--ink);margin-top:6px;">
          攻击力（斧刃）：<b>${attrs.attack}</b> ${state.sharpenBuffLeft > 0 ? '<span style="color:var(--cyan-ink);">(锋芒+25%)</span>' : ''}<br/>
          生命 / 耐久上限（斧柄）：<b>${state.durability} / ${attrs.maxHp}</b><br/>
          【四矛进攻】暴击 <b>${attrs.critChance.toFixed(1)}%</b>(暴伤${attrs.critDmg.toFixed(0)}%) ｜ 闪避 <b>${attrs.dodgeChance.toFixed(1)}%</b> ｜ 眩晕 <b>${attrs.stunChance.toFixed(1)}%</b> ｜ 连击 <b>${attrs.comboChance.toFixed(1)}%</b><br/>
          【四盾抗性】抗闪避 <b>${Math.round(attrs.antiDodge)}%</b> ｜ 抗眩晕 <b>${Math.round(attrs.antiStun)}%</b> ｜ 抗暴击 <b>${Math.round(attrs.antiCrit)}%</b> ｜ 抗连击 <b>${Math.round(attrs.antiCombo)}%</b><br/>
          累计通关：<b>${state.stats.stagesCleared} / 30 关</b> ｜ 法器匣备战：<b>${state.bag.length} / ${MAX_BAG_SIZE} 件</b>
        </div>
      </div>

      <div class="setting-row">
        <div>
          <b>低战力自动拆解</b>
          <div class="info-sub">${autoUnlocked ? '配合自动寻木自动清杂装换灵屑与经验' : '灵树 Lv.3 解锁（绝不自动拆紫/橙/红）'}</div>
        </div>
        <select id="sel-auto-dismantle" ${autoUnlocked ? '' : 'disabled'}>
          <option value="-1" ${state.settings.autoDismantleMaxRarity === -1 ? 'selected' : ''}>关闭</option>
          <option value="0" ${state.settings.autoDismantleMaxRarity === 0 ? 'selected' : ''}>凡品(白)</option>
          <option value="1" ${state.settings.autoDismantleMaxRarity === 1 ? 'selected' : ''}>良品(绿)以下</option>
          <option value="2" ${state.settings.autoDismantleMaxRarity === 2 ? 'selected' : ''}>精良(蓝)以下</option>
        </select>
      </div>

      <button id="btn-reset-save" class="btn btn-danger btn-full" style="margin-top:4px;">重置存档（重开修行）</button>
    `;
    $('sel-auto-dismantle').onchange = (e) => { state.settings.autoDismantleMaxRarity = Number(e.target.value); saveState(); refreshHud(); };
    $('btn-reset-save').onclick = () => {
      if (!confirm('确定清空当前存档从头修行吗？')) return;
      localStorage.removeItem(SAVE_KEY);
      state = createInitialState();
      autoHunt = false;
      $('btn-auto-hunt').classList.remove('active');
      $('auto-hunt-text').textContent = '自动寻木';
      iconCache.clear();
      closeSheet();
      populateMapWoods();
      saveState();
      refreshHud();
      showToast('已重置存档，重入翠松仙坡');
    };
  }

  // ========== 10. HUD 刷新 ==========
  function refreshHud() {
    const attrs = getTotalAttributes();
    const zone = DATA.ZONES[state.zoneIndex];
    const farmCfg = DATA.getFarmConfig(state.farmLevel);
    const realm = DATA.getRealm(state.playerLevel);
    const expNeed = DATA.getPlayerExpNeed(state.playerLevel);
    const expPct = Math.min(100, Math.round((state.playerExp / expNeed) * 100));

    $('stat-player-lv').textContent = state.playerLevel;
    $('stat-realm').textContent = realm.name;
    $('stat-realm').style.color = realm.color;
    $('stat-power').textContent = attrs.power.toLocaleString();
    $('exp-bar-fill').style.width = `${expPct}%`;
    $('exp-bar-text').textContent = `${state.playerExp} / ${expNeed}`;

    $('zone-name').textContent = zone.name;
    $('zone-rarity-badge').textContent = zone.rarityBadge;
    $('zone-specialty-mini').textContent = zone.specialtyText;
    $('stat-stamina').textContent = state.stamina;
    $('stat-stamina-max').textContent = farmCfg.maxStamina;
    $('stat-dust').textContent = state.dust.toLocaleString();
    $('stat-farm-lv').textContent = state.farmLevel;
    $('stat-dura').textContent = state.durability;
    $('stat-dura-max').textContent = attrs.maxHp;

    const lowDura = state.durability <= Math.max(4, Math.round(attrs.maxHp * 0.2));
    $('btn-sharpen-top').classList.toggle('dull', state.durability <= 0);
    $('btn-sharpen-stage').classList.toggle('needs-sharpen', lowDura);
    $('btn-sharpen-stage').classList.toggle('buffed', state.sharpenBuffLeft > 0);
    $('sharpen-btn-text').textContent = state.sharpenBuffLeft > 0 ? `锋芒 ${Math.ceil(state.sharpenBuffLeft)}s` : (state.durability <= 0 ? '刃钝磨刀' : '磨刀石');

    $('mini-atk').textContent = attrs.attack;
    $('mini-hp').textContent = attrs.maxHp;
    $('mini-crit').textContent = `${Math.round(attrs.critChance)}%`;
    $('mini-dodge').textContent = `${Math.round(attrs.dodgeChance)}%`;
    $('mini-stun').textContent = `${Math.round(attrs.stunChance)}%`;

    const aliveWoods = woods.filter((w) => !w.splitting);
    const hasSp = aliveWoods.some((w) => w.isSpecial);
    const spRatio = Math.min(100, Math.round((state.specialCounter / state.specialTarget) * 100));
    $('special-count').textContent = hasSp ? '点击直达' : `${Math.min(state.specialCounter, state.specialTarget)}/${state.specialTarget}`;
    $('special-bar-fill').style.width = `${hasSp ? 100 : spRatio}%`;
    $('special-meter').classList.toggle('ready', hasSp);

    // 刷新底部醒目【闯关讨伐 Boss】战帖卡片！
    const { stageCfg, isReplay } = getNextStageForCurrentZone();
    $('boss-cta-seal').textContent = stageCfg.isBoss ? '大妖' : '讨伐';
    $('boss-cta-title').textContent = `${isReplay ? '重战' : '闯关'} ${state.zoneIndex + 1}-${stageCfg.sub} · ${stageCfg.name}`;
    $('boss-cta-sub').textContent = `${stageCfg.trait} · 推荐战力 ${stageCfg.recPower}`;
    const ratio = attrs.power / stageCfg.recPower;
    const stEl = $('boss-cta-status');
    if (ratio >= 1.05) { stEl.textContent = '稳胜'; stEl.className = 'boss-cta-status easy'; }
    else if (ratio >= 0.78) { stEl.textContent = '可战'; stEl.className = 'boss-cta-status even'; }
    else { stEl.textContent = '险战'; stEl.className = 'boss-cta-status hard'; }

    $('stat-bag-count').textContent = `${state.bag.length}/${MAX_BAG_SIZE}`;
    $('badge-bag').textContent = state.bag.length;
    $('badge-bag').classList.toggle('hidden', state.bag.length <= 0);

    $('auto-dismantle-pill').classList.toggle('hidden', !(state.farmLevel >= 3 && state.settings.autoDismantleMaxRarity >= 0));
    const canFarmUp = state.farmLevel < 25 && state.dust >= farmCfg.cost;
    $('badge-farm').classList.toggle('hidden', !canFarmUp);
    $('badge-farm-float').classList.toggle('hidden', !canFarmUp);

    const hasNewZone = DATA.ZONES.some((_, i) => getZoneUnlockStatus(i).unlocked && !state.seenZones.includes(i));
    $('badge-zones').classList.toggle('hidden', !hasNewZone);

    const achCount = getClaimableAchCount();
    $('badge-ach').textContent = achCount;
    $('badge-ach').classList.toggle('hidden', achCount <= 0);

    const q = getCurrentQuest();
    const qBar = $('quest-bar');
    if (q) {
      qBar.classList.remove('hidden');
      qBar.classList.toggle('ready', q.ready);
      $('quest-tag').textContent = q.ready ? '可领' : `卷${q.idx + 1}`;
      $('quest-text').textContent = `${q.text} (${Math.min(q.val, q.target)}/${q.target})`;
      $('quest-reward').textContent = q.ready ? `领 体力+${q.stamina}` : `体力+${q.stamina} 灵屑+${q.dust}`;
    } else {
      qBar.classList.add('hidden');
    }

    renderEquipSlots();
  }

  function renderEquipSlots() {
    const container = $('equip-slots');
    container.innerHTML = '';
    DATA.SLOTS.forEach((slot) => {
      const part = state.equipment[slot.id];
      const enh = state.slotEnhance[slot.id] || 0;
      const rInfo = DATA.RARITIES[part.rarity];
      const div = document.createElement('div');
      div.className = 'slot-card';
      div.style.borderColor = rInfo.border;
      div.innerHTML = `
        <span class="slot-lv">Lv.${part.level}</span>
        ${enh > 0 ? `<span class="slot-enh">+${enh}</span>` : ''}
        <img src="${getPartIconUrl(part)}" alt="${slot.name}" />
        <span class="slot-name">${slot.name}</span>
        <span class="slot-stat-mini">${formatSlotShortStat(slot.id, part, enh)}</span>
      `;
      div.onclick = () => openSheet('slot', slot.id);
      container.appendChild(div);
    });
  }

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      const name = el.getAttribute('data-icon');
      const cls = el.classList.contains('ico-mini') ? '' : 'svg-ico';
      el.innerHTML = cls ? ASSETS.icon(name, cls) : ASSETS.icon(name, '').replace('<span class="">', '').replace('</span>', '');
    });
    updateMuteIcon();
  }

  function updateMuteIcon() {
    $('btn-mute').innerHTML = ASSETS.icon(AUDIO.isMuted() ? 'soundOff' : 'soundOn');
    $('btn-settings').innerHTML = ASSETS.icon('gear');
  }

  function toggleMute() {
    const next = !AUDIO.isMuted();
    AUDIO.setMuted(next);
    state.settings.muted = next;
    updateMuteIcon();
    saveState();
  }

  function showToast(msg) {
    const box = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2100);
  }

  function startTickers() {
    setInterval(() => {
      const farmCfg = DATA.getFarmConfig(state.farmLevel);
      if (state.stamina < farmCfg.maxStamina) {
        const elapsed = (Date.now() - state.lastRegenAt) / 1000;
        if (elapsed >= farmCfg.regenSec) {
          state.stamina = Math.min(farmCfg.maxStamina, state.stamina + Math.floor(elapsed / farmCfg.regenSec));
          state.lastRegenAt = Date.now();
          saveState();
        }
      } else {
        state.lastRegenAt = Date.now();
      }
      if (state.sharpenBuffLeft > 0) {
        state.sharpenBuffLeft = Math.max(0, state.sharpenBuffLeft - 0.5);
        $('btn-sharpen-stage').classList.toggle('buffed', state.sharpenBuffLeft > 0);
        $('sharpen-btn-text').textContent = state.sharpenBuffLeft > 0 ? `锋芒 ${Math.ceil(state.sharpenBuffLeft)}s` : (state.durability <= 0 ? '刃钝磨刀' : '磨刀石');
      }
      $('stat-stamina').textContent = state.stamina;
      if (state.stamina >= farmCfg.maxStamina) $('stamina-timer').textContent = state.stamina > farmCfg.maxStamina ? '溢' : '满';
      else $('stamina-timer').textContent = `${Math.max(1, Math.ceil(farmCfg.regenSec - (Date.now() - state.lastRegenAt) / 1000))}s`;
    }, 500);

    setInterval(runAutoHuntTick, 320);
  }

  function bootstrap() {
    state = loadState();
    AUDIO.setMuted(!!state.settings.muted);
    hydrateIcons();

    STAGE.init(
      $('stage-canvas'),
      () => ({
        currentZone: DATA.ZONES[state.zoneIndex],
        woods, selectedWoodId, equipment: state.equipment,
        stats: state.stats, playerLevel: state.playerLevel,
        sharpenBuffLeft: state.sharpenBuffLeft, frenzy,
      }),
      {
        onTapWood: handleTapWood,
        onTapEmpty: () => { selectedWoodId = null; refreshHud(); },
        onArrivedWood: handleArrivedWood,
      }
    );

    BATTLE.init($('battle-canvas'), {
      onHud: onBattleHudUpdate,
      onFinish: onBattleFinish,
      onSkillBanner: onBattleSkillBanner,
    });

    $('btn-challenge-boss').onclick = openBossIntelModal;
    $('btn-intel-close').onclick = closeBossIntelModal;
    $('modal-boss-intel').addEventListener('click', (e) => { if (e.target === $('modal-boss-intel')) closeBossIntelModal(); });
    $('btn-intel-bag').onclick = () => {
      closeBossIntelModal();
      intelReturnPending = true;
      openSheet('bag');
    };
    $('btn-intel-fight').onclick = startBossBattle;

    $('btn-bt-speed').onclick = () => {
      battleSpeed = battleSpeed === 1 ? 2 : 1;
      BATTLE.setSpeed(battleSpeed);
      $('btn-bt-speed').textContent = battleSpeed === 2 ? '倍速：2× 切 1×' : '倍速：1× 切 2×';
    };
    $('btn-bt-skip').onclick = () => BATTLE.skipToEnd();

    $('btn-dismantle-new').onclick = () => resolvePendingDrop(false);
    $('btn-store-new').onclick = storePendingInBag;
    $('btn-equip-new').onclick = () => resolvePendingDrop(true);
    $('btn-auto-hunt').onclick = toggleAutoHunt;
    $('special-meter').onclick = () => {
      if (frenzy.active || pendingDrop || activeSheet || inBattle) return;
      const sp = woods.find((w) => w.isSpecial && !w.splitting);
      if (sp) handleTapWood(sp.id);
      else showToast(`再劈 ${Math.max(1, state.specialTarget - state.specialCounter)} 根灵木即可刷出秘宝奇木`);
    };

    $('btn-zone-pill').onclick = () => openSheet('zones');
    $('nav-zones').onclick = () => openSheet('zones');
    $('nav-farm').onclick = () => openSheet('farm');
    $('btn-farm-stage').onclick = () => openSheet('farm');
    $('nav-ach').onclick = () => openSheet('achievements');
    $('stamina-chip').onclick = () => openSheet('achievements');
    $('nav-bag').onclick = () => openSheet('bag');
    $('btn-open-bag').onclick = () => openSheet('bag');
    $('btn-settings').onclick = () => openSheet('settings');
    $('btn-hero-info').onclick = () => openSheet('settings');
    $('btn-sharpen-stage').onclick = doSharpenAxe;
    $('btn-sharpen-top').onclick = doSharpenAxe;
    $('quest-bar').onclick = claimMainQuest;
    $('btn-mute').onclick = toggleMute;
    $('btn-sheet-close').onclick = closeSheet;
    $('modal-sheet').addEventListener('click', (e) => { if (e.target === $('modal-sheet')) closeSheet(); });

    populateMapWoods();
    refreshHud();
    startTickers();

    ASSETS.preload(() => {
      iconCache.clear();
      refreshHud();
    });
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})();
