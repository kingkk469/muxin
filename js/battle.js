/**
 * 《木心》v5 策略数值与三段蓄力动效 · 超清 2x HiDPI 自动回合制战斗引擎
 * 1. 四矛（暴击/闪避/眩晕/连击）× 四盾（抗暴/抗闪/抗晕/抗连）真实减法对冲 + 上限封顶 + 15 回合狂暴制
 * 2. 慢节奏强张力三段演出（每回合约 1.35s，2× 倍速约 0.68s）：
 *    - 阶段 1 蓄力前摇（0.34s / 大招 0.48s）：后撤蓄势 + 灵气聚环 + Boss 必杀朱砂横幅预警
 *    - 阶段 2 突进打击（0.46s，连击分段二连斩）：长距离突刺 + 95ms 顿帧 Hitstop + 双层墨金/朱砂刀光 + 重震屏 + 受击击退与闪避残影 + 清晰大号跳字
 *    - 阶段 3 缓冲回位（0.55s）：白金残影血条滞后扣血 + 归位喘息，绝不眼花缭乱一闪而过
 * 3. 全程记录真实战损统计（被闪避次数/被眩晕回合/敌方暴击与连击次数/是否超时），战败后输出精准复盘建议
 */
window.MUXIN_BATTLE = (() => {
  const ASSETS = window.MUXIN_ASSETS;
  const AUDIO = window.MUXIN_AUDIO;

  let canvas = null;
  let ctx = null;
  let rafId = null;
  let lastTs = 0;
  let cssW = 388;
  let cssH = 290;
  let dpr = 2;

  let active = false;
  let speed = 1; // 1 或 2 倍速
  let battle = null;
  let callbacks = { onHud: null, onFinish: null, onSkillBanner: null };

  // 视觉特效池
  let hitstop = 0;
  let shake = 0;
  let flashAlpha = 0;
  let flashColor = '#ffffff';
  let dangerVignette = 0;
  let particles = [];
  let floatTexts = [];
  let slashArcs = [];
  let ghosts = [];
  let shockwaves = [];

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function init(canvasEl, cbs) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d', { alpha: false });
    callbacks = cbs || {};
    resize();
  }

  function resize() {
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    cssW = Math.max(300, Math.round(rect.width || 388));
    cssH = Math.max(240, Math.round(rect.height || 290));
    dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 2));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  function setSpeed(s) {
    speed = s === 2 ? 2 : 1;
  }

  function start({ zone, stageCfg, playerAttrs, playerName }) {
    resize();
    active = true;
    hitstop = 0;
    shake = 0;
    flashAlpha = 0;
    dangerVignette = 0;
    particles = [];
    floatTexts = [];
    slashArcs = [];
    ghosts = [];
    shockwaves = [];

    battle = {
      zone,
      stageCfg,
      round: 1,
      maxRounds: 15,
      turn: 'player', // 'player' | 'enemy'
      phase: 'intro', // 'intro' | 'windup' | 'strike' | 'combo_wait' | 'recover' | 'outro'
      timer: 0.55,
      phaseDur: 0.55,
      pendingAction: null,
      ended: false,
      won: false,
      timedOut: false,
      logs: [`踏入【${zone.name} ${zone.index + 1}-${stageCfg.sub}】，迎战 ${stageCfg.name}（限 15 回合）！`],
      telemetry: {
        playerAttacks: 0,
        enemyDodges: 0,
        playerStunnedTurns: 0,
        enemyCrits: 0,
        enemyCombos: 0,
        enemySkills: 0,
        playerCrits: 0,
        playerCombos: 0,
        playerDodges: 0,
        enemyStunnedTurns: 0,
      },
      player: {
        name: playerName,
        hp: playerAttrs.maxHp,
        maxHp: playerAttrs.maxHp,
        trailHp: playerAttrs.maxHp,
        atk: playerAttrs.attack,
        crit: playerAttrs.critChance || 0,
        critDmg: playerAttrs.critDmg || 165,
        dodge: playerAttrs.dodgeChance || 0,
        stun: playerAttrs.stunChance || 0,
        combo: playerAttrs.comboChance || 0,
        antiCrit: playerAttrs.antiCrit || 0,
        antiDodge: playerAttrs.antiDodge || 0,
        antiStun: playerAttrs.antiStun || 0,
        antiCombo: playerAttrs.antiCombo || 0,
        stunned: false,
        offsetX: 0,
        offsetY: 0,
        tilt: 0,
        scaleX: 1,
        scaleY: 1,
        hitFlash: 0,
        auraAlpha: 0,
        auraColor: '#25608a',
        attackCount: 0,
      },
      enemy: {
        name: stageCfg.name,
        isBoss: !!stageCfg.isBoss,
        spriteKey: zone.bossSprite,
        hp: stageCfg.hp,
        maxHp: stageCfg.hp,
        trailHp: stageCfg.hp,
        atk: stageCfg.atk,
        crit: stageCfg.crit || 0,
        critDmg: 165,
        dodge: stageCfg.dodge || 0,
        stun: stageCfg.stun || 0,
        combo: stageCfg.combo || 0,
        antiCrit: stageCfg.antiCrit || 0,
        antiDodge: stageCfg.antiDodge || 0,
        antiStun: stageCfg.antiStun || 0,
        antiCombo: stageCfg.antiCombo || 0,
        skillEvery: stageCfg.skillEvery || 0,
        skillName: stageCfg.skillName || '',
        skillMult: stageCfg.skillMult || 1.75,
        stunned: false,
        offsetX: 0,
        offsetY: 0,
        tilt: 0,
        scaleX: 1,
        scaleY: 1,
        hitFlash: 0,
        auraAlpha: 0,
        auraColor: '#a82323',
        attackCount: 0,
      },
    };

    emitHud();
    lastTs = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // 一键跳过：严格复用同一套四矛四盾战斗公式演算剩余回合
  function skipToEnd() {
    if (!battle || battle.ended) return;
    // 若当前正在两段连击中间，先结算尚未执行的连击段
    if (battle.pendingAction && battle.pendingAction.hitsLeft > 0) {
      while (battle.pendingAction && battle.pendingAction.hitsLeft > 0 && !battle.ended) {
        resolveSingleHit(battle.pendingAction, true);
      }
      battle.pendingAction = null;
      if (!battle.ended) advanceTurn();
    }

    let safety = 120;
    while (!battle.ended && safety-- > 0) {
      runInstantTurn();
    }
    battle.player.trailHp = battle.player.hp;
    battle.enemy.trailHp = battle.enemy.hp;
    emitHud();
    finishNow();
  }

  function runInstantTurn() {
    const isPlayer = battle.turn === 'player';
    const attacker = isPlayer ? battle.player : battle.enemy;
    const defender = isPlayer ? battle.enemy : battle.player;

    if (attacker.stunned) {
      attacker.stunned = false;
      if (isPlayer) battle.telemetry.playerStunnedTurns += 1;
      else battle.telemetry.enemyStunnedTurns += 1;
      pushLog(`${attacker.name} 陷入眩晕，本回合无法行动！`);
      advanceTurn();
      return;
    }

    const action = planTurnAction(isPlayer, attacker, defender);
    while (action.hitsLeft > 0 && !battle.ended) {
      resolveSingleHit(action, true);
    }
    if (!battle.ended) advanceTurn();
  }

  function planTurnAction(isPlayer, attacker, defender) {
    let isSkill = false;
    if (!isPlayer && attacker.skillEvery > 0) {
      attacker.attackCount += 1;
      if (attacker.attackCount % attacker.skillEvery === 0) {
        isSkill = true;
        battle.telemetry.enemySkills += 1;
      }
    }
    const netCombo = clamp((attacker.combo || 0) - (defender.antiCombo || 0), 0, 75);
    const totalHits = Math.random() * 100 < netCombo ? 2 : 1;
    if (totalHits > 1) {
      if (isPlayer) battle.telemetry.playerCombos += 1;
      else battle.telemetry.enemyCombos += 1;
    }
    return {
      isPlayer,
      attacker,
      defender,
      isSkill,
      totalHits,
      hitsLeft: totalHits,
      hitIndex: 0,
    };
  }

  function beginTurnWindup() {
    if (!battle || battle.ended) return;
    const isPlayer = battle.turn === 'player';
    const attacker = isPlayer ? battle.player : battle.enemy;
    const defender = isPlayer ? battle.enemy : battle.player;

    // 眩晕跳过判定
    if (attacker.stunned) {
      attacker.stunned = false;
      if (isPlayer) battle.telemetry.playerStunnedTurns += 1;
      else battle.telemetry.enemyStunnedTurns += 1;
      const ax = isPlayer ? cssW * 0.25 : cssW * 0.74;
      const ay = cssH * 0.50;
      attacker.tilt = isPlayer ? -0.14 : 0.14;
      pushLog(`${attacker.name} 被震晕在原地，跳过本回合！`);
      floatTexts.push({
        x: ax, y: ay - 44, text: '眩晕跳过！',
        color: '#6b3e8e', scale: 1.24, targetScale: 1.15, vy: -0.95, life: 1.35, maxLife: 1.35,
      });
      AUDIO.playBlueprintMiss();
      battle.phase = 'recover';
      battle.phaseDur = 0.68;
      battle.timer = 0.68;
      battle.pendingAction = null;
      advanceTurn();
      emitHud();
      return;
    }

    const action = planTurnAction(isPlayer, attacker, defender);
    battle.pendingAction = action;
    battle.phase = 'windup';
    battle.phaseDur = action.isSkill ? 0.50 : 0.34;
    battle.timer = battle.phaseDur;

    attacker.auraColor = action.isSkill ? '#c93b3b' : (isPlayer ? '#25608a' : '#8a3a1b');
    attacker.auraAlpha = 1;

    if (action.isSkill) {
      dangerVignette = 0.75;
      pushLog(`警报！${attacker.name} 蓄势施放必杀【${attacker.skillName}】！`);
      if (callbacks.onSkillBanner) callbacks.onSkillBanner(attacker.skillName, attacker.name);
      emitHud();
    }
  }

  function resolveSingleHit(action, silent = false) {
    const { isPlayer, attacker, defender, isSkill } = action;
    const h = action.hitIndex;
    action.hitIndex += 1;
    action.hitsLeft -= 1;

    if (defender.hp <= 0) return;

    if (isPlayer) battle.telemetry.playerAttacks += 1;

    const tx = isPlayer ? cssW * 0.74 : cssW * 0.25;
    const ty = cssH * 0.57;

    // 1. 闪避对冲判定：clamp(防方闪避 - 攻方抗闪避, 0, 75)
    const netDodge = clamp((defender.dodge || 0) - (attacker.antiDodge || 0), 0, 75);
    const dodged = Math.random() * 100 < netDodge;

    if (!silent) {
      attacker.offsetX = isPlayer ? 92 : -92;
      attacker.offsetY = -6;
      attacker.tilt = isPlayer ? 0.16 : -0.16;
      attacker.scaleX = 1.08;
      attacker.scaleY = 0.94;
      attacker.auraAlpha = 0;
    }

    if (dodged) {
      if (isPlayer) battle.telemetry.enemyDodges += 1;
      else battle.telemetry.playerDodges += 1;

      const dodgePrefix = h > 0 ? '【连击被闪】' : '';
      pushLog(`${dodgePrefix}${defender.name} 身法一错，灵巧闪避了 ${attacker.name} 的攻势！`);

      if (!silent) {
        // 生成半透明水墨残影
        ghosts.push({
          img: isPlayer ? ASSETS.get(defender.spriteKey) : ASSETS.get('hero'),
          x: tx,
          y: isPlayer ? cssH * 0.64 : cssH * 0.66,
          sz: isPlayer ? (defender.isBoss ? 176 : 138) : 134,
          life: 0.65,
          maxLife: 0.65,
        });
        defender.offsetX = isPlayer ? 42 : -42;
        defender.tilt = isPlayer ? 0.16 : -0.16;
        AUDIO.playDismantle();
        floatTexts.push({
          x: tx, y: ty - 54 - h * 26,
          text: h > 0 ? '连击闪避！' : '闪避！',
          color: '#2b6e49', scale: 1.45, targetScale: 1.18, vy: -1.0, life: 1.35, maxLife: 1.35,
        });
      }
      return;
    }

    // 2. 伤害与暴击对冲判定：clamp(攻方暴击 - 防方抗暴击, 0, 80)
    let dmg = attacker.atk * (0.94 + Math.random() * 0.12);
    if (isSkill) dmg *= attacker.skillMult;
    if (h > 0) dmg *= isPlayer ? 0.82 : 0.80;

    const netCrit = clamp((attacker.crit || 0) - (defender.antiCrit || 0), 0, 80);
    const isCrit = Math.random() * 100 < netCrit;
    if (isCrit) {
      dmg *= (attacker.critDmg || 165) / 100;
      if (isPlayer) battle.telemetry.playerCrits += 1;
      else battle.telemetry.enemyCrits += 1;
    }
    dmg = Math.max(1, Math.round(dmg));
    defender.hp = Math.max(0, defender.hp - dmg);

    // 3. 眩晕对冲判定：clamp(攻方眩晕 - 防方抗眩晕, 0, 75)
    let didStun = false;
    const netStun = clamp((attacker.stun || 0) - (defender.antiStun || 0), 0, 75);
    if (defender.hp > 0 && Math.random() * 100 < netStun) {
      defender.stunned = true;
      didStun = true;
    }

    const tag = isSkill ? `【${attacker.skillName}】` : (h > 0 ? '【二连斩】' : '');
    const critTxt = isCrit ? '暴击' : '';
    const stunTxt = didStun ? '，并将其震晕！' : '';
    pushLog(`${attacker.name}${tag}${critTxt}重创对手 -${dmg}${stunTxt}`);

    if (!silent) {
      defender.hitFlash = 1;
      defender.offsetX = isPlayer ? 28 : -28;
      defender.tilt = isPlayer ? 0.19 : -0.19;
      defender.scaleX = 0.88;
      defender.scaleY = 1.12;

      const isHeavy = isSkill || isCrit || defender.hp === 0;
      hitstop = isSkill ? 0.115 : (isCrit || didStun ? 0.095 : 0.055);
      shake = isSkill ? 24 : (isCrit ? 17 : 10);
      if (isSkill || isCrit || defender.hp === 0) {
        flashAlpha = isSkill ? 0.34 : 0.20;
        flashColor = isSkill ? '#fca5a5' : '#fef08a';
      }
      if (!isPlayer && (isSkill || isCrit)) dangerVignette = Math.max(dangerVignette, 0.55);

      AUDIO.playChop({ isCrit: isHeavy, isHeavy: defender.hp === 0 || isSkill });

      // 双层强视觉墨金/朱砂斩击弧光
      const arcColor = isSkill ? '#b91c1c' : (isCrit ? '#c25710' : (h > 0 ? '#1d4ed8' : (isPlayer ? '#25608a' : '#7c2d12')));
      slashArcs.push({
        x: tx, y: ty - 10,
        color: arcColor,
        radius: isSkill ? 74 : (isCrit ? 64 : 52),
        width: isSkill ? 14 : (isCrit ? 11 : 8),
        life: 1,
        maxLife: 1,
        flip: !isPlayer,
        angleOff: h > 0 ? 0.35 : -0.12,
      });

      shockwaves.push({
        x: tx, y: ty - 8,
        r: 12, maxR: isSkill ? 94 : (isCrit ? 76 : 54),
        color: arcColor,
        life: 0.42, maxLife: 0.42,
      });

      spawnHitParticles(tx, ty - 12, isSkill ? 28 : (isCrit ? 22 : 13), arcColor);

      const label = isSkill ? `${attacker.skillName} -${dmg}`
        : h > 0 ? (isCrit ? `连暴 -${dmg}` : `连击 -${dmg}`)
        : isCrit ? `暴击 -${dmg}` : `-${dmg}`;
      floatTexts.push({
        x: tx + (Math.random() - 0.5) * 18,
        y: ty - 56 - h * 30,
        text: label,
        color: isSkill ? '#a82323' : (isCrit ? '#b45318' : (h > 0 ? '#1d4ed8' : '#2c241b')),
        scale: isSkill ? 1.65 : (isCrit ? 1.52 : 1.25),
        targetScale: isSkill ? 1.28 : (isCrit ? 1.22 : 1.05),
        vy: -0.92,
        life: 1.42,
        maxLife: 1.42,
      });

      if (didStun) {
        floatTexts.push({
          x: tx, y: ty - 96 - h * 18,
          text: '震晕！',
          color: '#6b3e8e',
          scale: 1.5,
          targetScale: 1.18,
          vy: -0.82,
          life: 1.5,
          maxLife: 1.5,
        });
      }
    }

    // 实时胜负判定
    if (battle.enemy.hp <= 0) {
      battle.ended = true;
      battle.won = true;
      battle.phase = 'outro';
      battle.timer = 1.05;
      pushLog(`斩杀 ${battle.enemy.name}，大获全胜！`);
      if (!silent) AUDIO.playLevelUp(battle.enemy.isBoss);
    } else if (battle.player.hp <= 0) {
      battle.ended = true;
      battle.won = false;
      battle.phase = 'outro';
      battle.timer = 1.05;
      pushLog(`力竭惜败于 ${battle.enemy.name}，速回林场调整抗性装！`);
      if (!silent) AUDIO.playBlueprintMiss();
    }

    if (!silent) emitHud();
  }

  function advanceTurn() {
    if (battle.turn === 'player') {
      battle.turn = 'enemy';
    } else {
      battle.turn = 'player';
      battle.round += 1;
      if (battle.round > battle.maxRounds) {
        battle.ended = true;
        battle.won = false;
        battle.timedOut = true;
        battle.phase = 'outro';
        battle.timer = 0.95;
        pushLog(`激战满 ${battle.maxRounds} 回合未能击溃强敌，妖怪狂暴！`);
        if (active) AUDIO.playBlueprintMiss();
      }
    }
  }

  function emitHud() {
    if (!battle || !callbacks.onHud) return;
    callbacks.onHud({
      round: Math.min(battle.round, battle.maxRounds),
      maxRounds: battle.maxRounds,
      playerHp: Math.max(0, battle.player.hp),
      playerTrailHp: Math.max(0, Math.round(battle.player.trailHp)),
      playerMaxHp: battle.player.maxHp,
      enemyHp: Math.max(0, battle.enemy.hp),
      enemyTrailHp: Math.max(0, Math.round(battle.enemy.trailHp)),
      enemyMaxHp: battle.enemy.maxHp,
      enemyName: battle.enemy.name,
      isBoss: battle.enemy.isBoss,
      logs: battle.logs.slice(-2),
    });
  }

  function pushLog(msg) {
    battle.logs.push(msg);
    if (battle.logs.length > 16) battle.logs.shift();
  }

  function finishNow() {
    if (!battle) return;
    const res = {
      won: battle.won,
      timedOut: !!battle.timedOut,
      zoneIndex: battle.zone.index,
      stageCfg: battle.stageCfg,
      enemyHpLeftPct: Math.max(0, Math.round((battle.enemy.hp / battle.enemy.maxHp) * 100)),
      rounds: Math.min(battle.round, battle.maxRounds),
      telemetry: { ...battle.telemetry },
    };
    stop();
    if (callbacks.onFinish) callbacks.onFinish(res);
  }

  function spawnHitParticles(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 6.4;
      particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 2.0,
        r: 2.6 + Math.random() * 4.0,
        color: i % 3 === 0 ? '#2c261f' : color,
        life: 0.95,
        maxLife: 0.95,
      });
    }
  }

  function loop(ts) {
    if (!active) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    rafId = requestAnimationFrame(loop);
  }

  function update(dt) {
    if (!battle) return;

    // 顿帧 Hitstop：画面动作定格但震屏继续，打击质感倍增！
    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
      if (shake > 0) shake = Math.max(0, shake - dt * 18);
      return;
    }

    const effDt = dt * speed;
    if (shake > 0) shake = Math.max(0, shake - dt * 44);
    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.4);
    if (dangerVignette > 0) dangerVignette = Math.max(0, dangerVignette - dt * 1.15);

    // 滞后扣血白金残影条平滑跟进
    let trailChanged = false;
    [battle.player, battle.enemy].forEach((u) => {
      if (u.trailHp > u.hp) {
        const dropRate = Math.max(u.maxHp * 0.45, (u.trailHp - u.hp) * 3.8);
        u.trailHp = Math.max(u.hp, u.trailHp - dropRate * effDt);
        trailChanged = true;
      }
      // 蓄力阶段拉回，其他阶段弹性归位
      const isWinding = battle.phase === 'windup' && battle.pendingAction && battle.pendingAction.attacker === u;
      if (isWinding) {
        const dir = battle.pendingAction.isPlayer ? -1 : 1;
        const prog = 1 - Math.max(0, battle.timer / Math.max(0.01, battle.phaseDur));
        const pull = battle.pendingAction.isSkill ? 30 : 22;
        u.offsetX += (dir * pull * prog - u.offsetX) * Math.min(1, dt * 14);
        u.tilt += (dir * 0.14 * prog - u.tilt) * Math.min(1, dt * 14);
        u.scaleX += (0.94 - u.scaleX) * Math.min(1, dt * 10);
        u.scaleY += (1.06 - u.scaleY) * Math.min(1, dt * 10);
      } else {
        u.offsetX += (0 - u.offsetX) * Math.min(1, dt * 8.5);
        u.offsetY += (0 - u.offsetY) * Math.min(1, dt * 10);
        u.tilt += (0 - u.tilt) * Math.min(1, dt * 9.5);
        u.scaleX += (1 - u.scaleX) * Math.min(1, dt * 10);
        u.scaleY += (1 - u.scaleY) * Math.min(1, dt * 10);
      }
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 4.2);
    });
    if (trailChanged) emitHud();

    particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += 0.20; p.life -= dt * 1.18; });
    particles = particles.filter((p) => p.life > 0);

    slashArcs.forEach((s) => { s.life -= dt * 2.75; });
    slashArcs = slashArcs.filter((s) => s.life > 0);

    shockwaves.forEach((sw) => { sw.life -= dt; sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 11); });
    shockwaves = shockwaves.filter((sw) => sw.life > 0);

    ghosts.forEach((g) => { g.life -= dt; });
    ghosts = ghosts.filter((g) => g.life > 0);

    floatTexts.forEach((f) => {
      f.y += f.vy * (0.4 + 0.6 * (f.life / f.maxLife));
      f.scale += (f.targetScale - f.scale) * Math.min(1, dt * 14);
      f.life -= dt * 0.92;
    });
    floatTexts = floatTexts.filter((f) => f.life > 0);

    // 三段状态机驱动（总节拍约 1.35s / 回合）
    battle.timer -= effDt;
    if (battle.timer <= 0) {
      if (battle.phase === 'outro') {
        finishNow();
      } else if (battle.phase === 'intro' || battle.phase === 'recover') {
        beginTurnWindup();
      } else if (battle.phase === 'windup') {
        const action = battle.pendingAction;
        if (!action) { battle.phase = 'recover'; battle.timer = 0.4; return; }
        resolveSingleHit(action, false);
        if (battle.ended) return;
        if (action.hitsLeft > 0) {
          // 触发连击：间隔 0.34s 劈出第二斧，清晰可见二连斩！
          battle.phase = 'combo_wait';
          battle.timer = 0.34;
        } else {
          battle.pendingAction = null;
          advanceTurn();
          if (!battle.ended) {
            battle.phase = 'recover';
            battle.timer = 0.56;
          }
        }
      } else if (battle.phase === 'combo_wait') {
        const action = battle.pendingAction;
        if (action && action.hitsLeft > 0) {
          resolveSingleHit(action, false);
        }
        if (battle.ended) return;
        battle.pendingAction = null;
        advanceTurn();
        if (!battle.ended) {
          battle.phase = 'recover';
          battle.timer = 0.56;
        }
      }
    }
  }

  function render() {
    if (!ctx || !battle) return;
    const w = cssW, h = cssH;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    // 1. 宣纸水墨仙境背景
    const bgImg = ASSETS.get('bg_' + battle.zone.id);
    if (bgImg) {
      const dh = Math.max(h + 20, (w + 20) / (bgImg.width / bgImg.height));
      const dw = dh * (bgImg.width / bgImg.height);
      ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) * 0.68, dw, dh);
    } else {
      ctx.fillStyle = '#f3ece0';
      ctx.fillRect(0, 0, w, h);
    }

    // 1.5 蓄力与闪避残影层
    ghosts.forEach((g) => {
      if (!g.img) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, (g.life / g.maxLife) * 0.42);
      ctx.filter = 'saturate(0.2) contrast(1.2)';
      ctx.drawImage(g.img, g.x - g.sz / 2, g.y - g.sz * 0.54, g.sz, g.sz);
      ctx.restore();
    });

    // 2. 左侧主角小道童（朝右）
    const px = w * 0.25 + battle.player.offsetX;
    const py = h * 0.66 + battle.player.offsetY;
    drawUnit(ctx, ASSETS.get('hero'), px, py, 136, battle.player, false);

    // 3. 右侧妖怪 Boss（朝左）
    const ex = w * 0.74 + battle.enemy.offsetX;
    const ey = h * 0.64 + battle.enemy.offsetY;
    const bossImg = ASSETS.get(battle.enemy.spriteKey);
    const esz = battle.enemy.isBoss ? 178 : 140;
    drawUnit(ctx, bossImg, ex, ey, esz, battle.enemy, !battle.enemy.isBoss);

    // 4. 气浪冲击波
    shockwaves.forEach((sw) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, (sw.life / sw.maxLife) * 0.58);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // 5. 双层粗犷水墨/朱砂刀光
    slashArcs.forEach((s) => {
      ctx.save();
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.globalAlpha = alpha;
      ctx.translate(s.x, s.y);
      if (s.flip) ctx.scale(-1, 1);
      ctx.rotate(s.angleOff || 0);

      // 外层主色刀光
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * (0.4 + 0.6 * alpha);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-20, 0, s.radius, -Math.PI * 0.48, Math.PI * 0.46);
      ctx.stroke();

      // 内层白金高亮芯
      ctx.strokeStyle = '#fbf8f0';
      ctx.lineWidth = Math.max(2, s.width * 0.35 * alpha);
      ctx.beginPath();
      ctx.arc(-20, 0, s.radius - 4, -Math.PI * 0.42, Math.PI * 0.40);
      ctx.stroke();
      ctx.restore();
    });

    // 6. 水墨溅射粒子
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 7. 清晰大号跳字（加厚宣纸白边 + 醒目墨金/朱砂字体）
    floatTexts.forEach((f) => {
      ctx.save();
      const fade = f.life < 0.32 ? f.life / 0.32 : 1;
      ctx.globalAlpha = Math.min(1, Math.max(0, fade));
      ctx.translate(f.x, f.y);
      ctx.scale(f.scale, f.scale);
      ctx.font = '900 19px "Songti SC", "STSong", "KaiTi", "Microsoft YaHei", serif';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(251, 248, 240, 0.98)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    });

    // 8. 必杀危警四周朱砂暗角
    if (dangerVignette > 0) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.68);
      grad.addColorStop(0, 'rgba(168, 35, 35, 0)');
      grad.addColorStop(1, `rgba(168, 35, 35, ${dangerVignette * 0.45})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    if (flashAlpha > 0) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  function drawUnit(ctx, img, x, y, sz, unit, isMinion) {
    ctx.save();
    // 接地淡墨影
    ctx.fillStyle = 'rgba(55, 48, 38, 0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y + sz * 0.36, sz * 0.33, sz * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();

    // 蓄力灵气聚环
    if (unit.auraAlpha > 0.05 && unit.hp > 0) {
      ctx.save();
      ctx.globalAlpha = unit.auraAlpha * 0.55;
      ctx.strokeStyle = unit.auraColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + sz * 0.34, sz * 0.38, sz * 0.12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (unit.hp <= 0) ctx.globalAlpha = 0.22;
    if (img) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(unit.tilt || 0);
      ctx.scale(unit.scaleX || 1, unit.scaleY || 1);
      const filters = [];
      if (isMinion) filters.push('saturate(0.86) hue-rotate(15deg)');
      if (unit.hitFlash > 0) filters.push(`brightness(${1 + unit.hitFlash * 0.85}) contrast(${1 + unit.hitFlash * 0.25})`);
      if (filters.length) ctx.filter = filters.join(' ');
      ctx.drawImage(img, -sz / 2, -sz * 0.54, sz, sz);
      ctx.restore();
    }

    // 眩晕旋转星环
    if (unit.stunned && unit.hp > 0) {
      const t = performance.now() / 220;
      ctx.save();
      ctx.strokeStyle = '#6b3e8e';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(x, y - sz * 0.46, 30, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const ang = t + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#d97736';
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * 30, y - sz * 0.46 + Math.sin(ang) * 9, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  return { init, start, stop, setSpeed, skipToEnd };
})();
