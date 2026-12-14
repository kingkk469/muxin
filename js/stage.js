/**
 * 《木心》v4 清雅水墨留白 2x~3x HiDPI 大地图寻木引擎
 * - 严格使用方案 1 宋画水墨留白画卷（5 张 9:16 仙境背景 + 执一体仙斧的工笔小道童 + 工笔灵木 & 祥云奇木）
 * - 彻底消灭散图拼贴与过度堆砌：场上疏密有致分布 5 根不同血量灵木，大片宣纸云山留白通透高级！
 * - 完整保留重磅水墨打击感：顿帧 Hitstop、水墨鎏金刀光、方向震屏、原木半幅抛飞、6 秒狂点破心！
 */
window.MUXIN_STAGE = (() => {
  const { RARITIES } = window.MUXIN_DATA;
  const ASSETS = window.MUXIN_ASSETS;

  const WORLD_W = 860;

  let canvas = null;
  let ctx = null;
  let rafId = null;
  let lastTs = 0;

  let cssW = 412;
  let cssH = 440;
  let dpr = 2;
  let camX = WORLD_W / 2 - 206;

  let getGameState = null;
  let callbacks = { onTapWood: null, onTapEmpty: null, onArrivedWood: null };

  let time = 0;
  let hitstopUntil = 0;
  let shakeMag = 0;
  let shakeX = 0;
  let shakeY = 0;
  let flashAlpha = 0;
  let flashColor = '#fffdf6';

  // hero_ink.png 默认面朝右侧（facing = 1 为原图朝右，facing = -1 时水平镜像朝左！）
  const hero = {
    x: WORLD_W * 0.44,
    y: 0.74,
    facing: 1,
    targetX: null,
    targetY: null,
    targetWoodId: null,
    moving: false,
    speed: 250,
    runPhase: 0,
    cheerTimer: 0,
    stepDustTimer: 0,
  };

  let axeAnim = {
    active: false,
    progress: 0,
    duration: 0.24,
    impacted: false,
    slashAlpha: 0,
    slashColor: '#25608a',
    slashX: 0,
    slashY: 0,
    slashFacing: 1,
    pendingImpactFn: null,
  };

  let splitHalves = [];
  let particles = [];
  let shockwaves = [];
  let floatTexts = [];
  let lightBeams = [];
  let expOrbs = [];
  let levelUpBanners = [];
  let ambientMotes = [];
  let clickRipples = [];

  // 雅致淡彩林区原木微调
  const ZONE_LOG_FILTER = {
    pine:    'none',
    birch:   'saturate(0.75) brightness(1.08)',
    maple:   'sepia(0.18) hue-rotate(-24deg) saturate(1.12)',
    thunder: 'hue-rotate(190deg) saturate(0.85) brightness(0.96)',
    ancient: 'sepia(0.24) hue-rotate(6deg) saturate(1.18) brightness(1.04)',
  };

  function resizeCanvas() {
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    cssW = Math.round(rect.width);
    cssH = Math.round(rect.height);
    dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 2));
    const tw = Math.round(cssW * dpr);
    const th = Math.round(cssH * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
  }

  function init(canvasEl, stateGetter, cbs) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d', { alpha: false });
    getGameState = stateGetter;
    callbacks = cbs || {};

    resizeCanvas();
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => resizeCanvas()).observe(canvas.parentElement);
    }
    window.addEventListener('resize', resizeCanvas);
    camX = clampCam(hero.x - cssW * 0.45);

    for (let i = 0; i < 18; i++) {
      ambientMotes.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * cssH * 0.8,
        r: 1.4 + Math.random() * 2.2,
        vx: -6 - Math.random() * 8,
        vy: -3 - Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
      });
    }

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      handlePointerWorldTap(sx + camX, sy);
    });

    lastTs = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function clampCam(x) { return Math.max(0, Math.min(Math.max(0, WORLD_W - cssW), x)); }
  function woodScreenY(wood) { return cssH * wood.yRatio; }
  function heroScreenY() { return cssH * hero.y; }

  function handlePointerWorldTap(wx, sy) {
    const state = getGameState ? getGameState() : null;
    if (!state) return;

    if (state.frenzy && state.frenzy.active) {
      if (callbacks.onTapWood && state.frenzy.woodId) {
        callbacks.onTapWood(state.frenzy.woodId, { isFrenzyTap: true });
      }
      return;
    }

    let hitWood = null;
    let bestDist = 76;
    for (const w of state.woods) {
      if (w.splitting) continue;
      const wy = woodScreenY(w) - 24;
      const d = Math.hypot(wx - w.x, sy - wy);
      if (d < bestDist) { bestDist = d; hitWood = w; }
    }

    clickRipples.push({ x: wx, y: sy, r: 8, life: 1, color: hitWood ? '#b45318' : '#2b6e49' });

    if (hitWood) {
      if (callbacks.onTapWood) callbacks.onTapWood(hitWood.id, { isFrenzyTap: false });
    } else {
      const clampedX = Math.max(70, Math.min(WORLD_W - 70, wx));
      const clampedYRatio = Math.max(0.60, Math.min(0.81, sy / cssH));
      hero.targetX = clampedX;
      hero.targetY = clampedYRatio;
      hero.targetWoodId = null;
      hero.moving = true;
      hero.facing = clampedX < hero.x ? -1 : 1;
      if (callbacks.onTapEmpty) callbacks.onTapEmpty(clampedX, clampedYRatio);
    }
  }

  function moveHeroToWood(wood) {
    if (!wood) return false;
    const standOffset = hero.x <= wood.x ? -82 : 82;
    let destX = wood.x + standOffset;
    if (destX < 64) destX = wood.x + 82;
    if (destX > WORLD_W - 64) destX = wood.x - 82;
    const destYRatio = Math.min(0.82, wood.yRatio + 0.015);
    const dist = Math.hypot(destX - hero.x, (destYRatio - hero.y) * cssH);

    if (dist <= 22) {
      hero.moving = false;
      hero.targetWoodId = wood.id;
      hero.facing = wood.x >= hero.x ? 1 : -1;
      return true;
    }

    hero.targetX = destX;
    hero.targetY = destYRatio;
    hero.targetWoodId = wood.id;
    hero.moving = true;
    hero.facing = destX >= hero.x ? 1 : -1;
    return false;
  }

  function isHeroNearWood(wood) {
    if (!wood) return false;
    return Math.abs(hero.x - wood.x) <= 108 && Math.abs((hero.y - wood.yRatio) * cssH) <= 44;
  }

  function getHeroPos() { return { x: hero.x, yRatio: hero.y, moving: hero.moving }; }
  function isBusyForNewSwing() { return axeAnim.active && !axeAnim.impacted; }

  function triggerSwing(wood, slashColor, onImpact) {
    hero.facing = wood.x >= hero.x ? 1 : -1;
    axeAnim.active = true;
    axeAnim.progress = 0;
    axeAnim.duration = 0.23;
    axeAnim.impacted = false;
    axeAnim.slashColor = slashColor || '#9a6b16';
    axeAnim.slashX = wood.x;
    axeAnim.slashY = woodScreenY(wood) - 28;
    axeAnim.slashFacing = hero.facing;
    axeAnim.pendingImpactFn = onImpact;
  }

  function triggerFrenzyChop({ wood, pct, tapGainText, zone, crossed100 }) {
    if (!wood) return;
    hero.facing = wood.x >= hero.x ? 1 : -1;
    const wx = wood.x, wy = woodScreenY(wood) - 28;

    axeAnim.active = true;
    axeAnim.progress = 0.28;
    axeAnim.duration = 0.13;
    axeAnim.impacted = true;
    axeAnim.slashColor = pct >= 120 ? '#a82323' : pct >= 100 ? '#b45318' : '#25608a';
    axeAnim.slashAlpha = 1;
    axeAnim.slashX = wx;
    axeAnim.slashY = wy;
    axeAnim.slashFacing = hero.facing;

    shakeMag = crossed100 ? 18 : (pct >= 100 ? 10 : 6.5);
    wood.squashX = pct >= 100 ? 1.2 : 1.13;
    wood.squashY = pct >= 100 ? 0.82 : 0.88;
    wood.hitFlash = 1;

    if (crossed100) {
      hitstopUntil = performance.now() + 60;
      flashAlpha = 0.36;
      flashColor = '#fef9e7';
      lightBeams.push({ x: wx, y: wy + 34, color: '#d97736', width: 84, life: 1.1 });
      floatTexts.push({ x: wx, y: wy - 76, text: '破壳成功！继续狂点冲更高品级！', color: '#a82323', scale: 1.08, vy: -1.5, life: 1.3 });
    }

    if (wood.cracks.length < 12) wood.cracks.push(makeCrack(true));
    shockwaves.push({ x: wx, y: wy, r: 12, maxR: pct >= 100 ? 86 : 58, color: pct >= 100 ? '#d97736' : '#488ab8', life: 0.85 });

    for (let i = 0; i < (pct >= 100 ? 12 : 7); i++) {
      const a = -Math.PI * 0.95 + Math.random() * Math.PI * 0.9;
      const spd = 3.5 + Math.random() * 6.5;
      particles.push({
        x: wx + (Math.random() - 0.5) * 26, y: wy + (Math.random() - 0.5) * 20,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 2,
        w: 4 + Math.random() * 4.5, h: 3 + Math.random() * 3.5,
        rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 0.4,
        color: i % 2 === 0 ? (pct >= 100 ? '#d97736' : '#488ab8') : zone.logCore,
        life: 0.88, gravity: 0.32,
      });
    }
    floatTexts.push({
      x: wx + (Math.random() - 0.5) * 48, y: wy - 48 + (Math.random() - 0.5) * 16,
      text: tapGainText, color: pct >= 120 ? '#a82323' : (pct >= 100 ? '#b45318' : '#25608a'),
      scale: pct >= 100 ? 1.15 : 1.0, vy: -2.6, life: 0.72,
    });
  }

  function makeCrack(glow) {
    const startX = (Math.random() - 0.5) * 28;
    const startY = -32 + Math.random() * 20;
    const segs = [];
    let x = startX, y = startY;
    for (let s = 0; s < 3; s++) {
      x += (Math.random() - 0.5) * 15;
      y += 11 + Math.random() * 11;
      segs.push({ x, y });
    }
    return { startX, startY, segs, glow };
  }

  function playHitFeedback({ wood, dmgText, isCrit, isCombo, isStun, isDodgeSave, isDull, zone }) {
    if (!wood) return;
    const wx = wood.x, wy = woodScreenY(wood) - 26;
    if (isStun) wood.stunLeft = 2.6;
    const heavy = isCrit || isCombo || isStun;
    hitstopUntil = performance.now() + (heavy ? 50 : 28);
    shakeMag = heavy ? 12 : (isDull ? 4 : 7);

    wood.squashX = heavy ? 1.19 : 1.12;
    wood.squashY = heavy ? 0.82 : 0.89;
    wood.hitFlash = 1;
    axeAnim.slashAlpha = 1;

    wood.cracks.push(makeCrack(heavy));
    shockwaves.push({ x: wx, y: wy, r: 12, maxR: heavy ? 94 : 60, color: isStun ? '#6b3e8e' : isCrit ? '#b45318' : '#4f9a6e', life: 0.9 });

    for (let i = 0; i < (heavy ? 18 : 11); i++) {
      const a = -Math.PI * 0.94 + Math.random() * Math.PI * 0.88;
      const spd = (heavy ? 4.2 : 3.0) + Math.random() * 6.5;
      particles.push({
        x: wx + (Math.random() - 0.5) * 26, y: wy + (Math.random() - 0.5) * 18,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 2.2,
        w: 4 + Math.random() * 5, h: 3 + Math.random() * 3.5,
        rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 0.38,
        color: i % 3 === 0 && heavy ? '#d97736' : (i % 2 === 0 ? zone.logCore : zone.logBark),
        life: 0.95, gravity: 0.32,
      });
    }

    const label = isStun ? `震晕 ${dmgText}` : isCombo ? `连击 ${dmgText}` : isCrit ? `暴击 ${dmgText}` : isDull ? `${dmgText}(刃钝)` : dmgText;
    floatTexts.push({
      x: wx + (Math.random() - 0.5) * 24, y: wy - 56,
      text: label,
      color: isStun ? '#6b3e8e' : isCombo ? '#25608a' : isCrit ? '#a82323' : '#2c241b',
      scale: heavy ? 1.18 : 1.0, vy: -2.2, life: 1,
    });

    if (isDodgeSave) {
      floatTexts.push({ x: hero.x, y: heroScreenY() - 86, text: '卸力免磨损', color: '#2b6e49', scale: 0.92, vy: -1.5, life: 0.95 });
    }
  }

  function playSplitFeedback({ wood, rarityIdx, zone, dustGain, expGain }) {
    if (!wood) return;
    const wx = wood.x, wy = woodScreenY(wood) - 26;
    const rarity = RARITIES[Math.min(5, Math.max(0, rarityIdx))];

    wood.splitting = true;
    if (rarityIdx >= 3 || wood.isSpecial) hero.cheerTimer = 1.0;
    hitstopUntil = performance.now() + 65;
    shakeMag = 15 + rarityIdx * 2;
    flashAlpha = 0.2 + rarityIdx * 0.04;
    flashColor = '#fffdf6';

    [-1, 1].forEach((side) => {
      splitHalves.push({
        side, x: wx + side * 12, y: wy,
        vx: side * (4.5 + Math.random() * 2), vy: -6.8 - Math.random() * 1.8,
        rot: side * 0.06, vrot: side * (0.1 + Math.random() * 0.05),
        zoneId: zone.id, isSpecial: wood.isSpecial, scale: wood.scale || 1, life: 1,
      });
    });

    lightBeams.push({ x: wx, y: wy + 32, color: rarity.border, width: 48 + rarityIdx * 12, life: 1.0 });

    for (let i = 0; i < 5 + Math.min(4, rarityIdx); i++) {
      expOrbs.push({
        x: wx - camX + (Math.random() - 0.5) * 24, y: wy,
        tx: cssW * 0.28 + (Math.random() - 0.5) * 28, ty: 14,
        vx: (Math.random() - 0.5) * 4.5, vy: -3.5 - Math.random() * 3,
        progress: 0, delay: i * 0.045,
      });
    }

    for (let i = 0; i < 16 + rarityIdx * 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * (5 + rarityIdx);
      particles.push({
        x: wx, y: wy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 3.2,
        w: 3.5 + Math.random() * 4.5, h: 3.5 + Math.random() * 4.5,
        rot: Math.random() * Math.PI, vrot: 0.22,
        color: i % 3 === 0 ? '#fdfaf2' : rarity.border,
        life: 1.15, gravity: 0.14,
      });
    }

    floatTexts.push({ x: wx, y: wy - 76, text: `+${dustGain}灵屑  +${expGain}经验`, color: '#2b6e49', scale: 1.05, vy: -1.6, life: 1.25 });
  }

  function triggerLevelUpEffect(lv, realmName, isRealmBreak) {
    hero.cheerTimer = 1.4;
    flashAlpha = isRealmBreak ? 0.36 : 0.2;
    flashColor = '#fef9e7';
    shakeMag = isRealmBreak ? 12 : 7;
    lightBeams.push({ x: hero.x, y: heroScreenY() + 30, color: '#d97736', width: isRealmBreak ? 105 : 68, life: 1.3 });
    levelUpBanners.push({
      text: isRealmBreak ? `境界突破 · ${realmName}` : `人物升级 · Lv.${lv}`,
      sub: isRealmBreak ? '全属性大涨 · 获赠体力 +20' : '掉落等级提升 · 获赠体力 +8',
      life: 1.85, y: cssH * 0.28,
    });
  }

  function triggerSharpenEffect() {
    hero.cheerTimer = 0.7;
    const hx = hero.x, hy = heroScreenY() - 32;
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI + Math.random() * Math.PI;
      const spd = 2.8 + Math.random() * 5;
      particles.push({
        x: hx, y: hy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 1.5,
        w: 3.5, h: 3.5, rot: 0, vrot: 0.25,
        color: i % 2 === 0 ? '#d97736' : '#488ab8', life: 0.85, gravity: 0.22,
      });
    }
    floatTexts.push({ x: hx, y: hy - 54, text: '锋芒毕露 · 攻击+25%', color: '#25608a', scale: 1.08, vy: -1.6, life: 1.25 });
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (ts >= hitstopUntil) update(dt);
    render();
    rafId = requestAnimationFrame(loop);
  }

  function update(dt) {
    time += dt;
    if (shakeMag > 0) {
      shakeMag = Math.max(0, shakeMag - dt * 58);
      shakeX = (Math.random() - 0.5) * 2 * shakeMag;
      shakeY = (Math.random() - 0.5) * 2 * shakeMag;
    } else { shakeX = 0; shakeY = 0; }
    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.4);
    if (hero.cheerTimer > 0) hero.cheerTimer = Math.max(0, hero.cheerTimer - dt);

    if (hero.moving && hero.targetX !== null && hero.targetY !== null) {
      const dx = hero.targetX - hero.x;
      const dyPx = (hero.targetY - hero.y) * cssH;
      const dist = Math.hypot(dx, dyPx);
      const step = hero.speed * dt;
      hero.runPhase += dt * 18;
      hero.stepDustTimer -= dt;
      if (hero.stepDustTimer <= 0) {
        hero.stepDustTimer = 0.09;
        particles.push({
          x: hero.x - hero.facing * 14, y: heroScreenY() + 26,
          vx: -hero.facing * (0.7 + Math.random() * 1.2), vy: -0.5 - Math.random() * 0.8,
          w: 4.5, h: 4.5, rot: 0, vrot: 0.1, color: 'rgba(168, 154, 132, 0.55)', life: 0.42, gravity: 0.03,
        });
      }
      if (dist <= step + 4) {
        hero.x = hero.targetX; hero.y = hero.targetY; hero.moving = false;
        const arrivedId = hero.targetWoodId;
        if (arrivedId && callbacks.onArrivedWood) callbacks.onArrivedWood(arrivedId);
      } else {
        hero.x += (dx / dist) * step;
        hero.y += ((dyPx / dist) * step) / cssH;
        hero.facing = dx >= 0 ? 1 : -1;
      }
    }

    const targetCamX = clampCam(hero.x + hero.facing * 32 - cssW * 0.5);
    camX += (targetCamX - camX) * Math.min(1, dt * 6.2);

    const state = getGameState ? getGameState() : null;
    if (state && state.woods) {
      state.woods.forEach((w) => {
        if (w.enterProgress < 1) w.enterProgress = Math.min(1, w.enterProgress + dt * 4.5);
        w.squashX += (1 - w.squashX) * Math.min(1, dt * 18);
        w.squashY += (1 - w.squashY) * Math.min(1, dt * 18);
        if (w.hitFlash > 0) w.hitFlash = Math.max(0, w.hitFlash - dt * 7);
        if (w.stunLeft > 0) w.stunLeft = Math.max(0, w.stunLeft - dt);
      });
    }

    if (axeAnim.active) {
      axeAnim.progress += dt / axeAnim.duration;
      if (!axeAnim.impacted && axeAnim.progress >= 0.34) {
        axeAnim.impacted = true;
        if (axeAnim.pendingImpactFn) {
          const fn = axeAnim.pendingImpactFn;
          axeAnim.pendingImpactFn = null;
          fn();
        }
      }
      if (axeAnim.progress >= 1) { axeAnim.active = false; axeAnim.progress = 0; }
    }
    if (axeAnim.slashAlpha > 0) axeAnim.slashAlpha = Math.max(0, axeAnim.slashAlpha - dt * 4.8);

    ambientMotes.forEach((lf) => {
      lf.x += (lf.vx + Math.sin(time * 1.4 + lf.phase) * 6) * dt;
      lf.y += lf.vy * dt;
      if (lf.x < -10) lf.x = WORLD_W + 10;
      if (lf.y < -10) { lf.y = cssH * 0.82; lf.x = Math.random() * WORLD_W; }
    });
    clickRipples.forEach((r) => { r.r += dt * 65; r.life -= dt * 2.8; });
    clickRipples = clickRipples.filter((r) => r.life > 0);
    splitHalves.forEach((h) => { h.x += h.vx; h.y += h.vy; h.vy += 0.36; h.rot += h.vrot; h.life -= dt * 1.35; });
    splitHalves = splitHalves.filter((h) => h.life > 0);
    particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += p.gravity; p.rot += p.vrot; p.life -= dt * 1.35; });
    particles = particles.filter((p) => p.life > 0);
    expOrbs.forEach((o) => {
      if (o.delay > 0) { o.delay -= dt; o.x += o.vx * 0.5; o.y += o.vy * 0.5; }
      else { o.progress += dt * 2.1; o.x += (o.tx - o.x) * Math.min(1, dt * 8.5); o.y += (o.ty - o.y) * Math.min(1, dt * 8.5); }
    });
    expOrbs = expOrbs.filter((o) => o.progress < 1);
    shockwaves.forEach((sw) => { sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 15); sw.life -= dt * 3.4; });
    shockwaves = shockwaves.filter((s) => s.life > 0);
    lightBeams.forEach((lb) => { lb.life -= dt * 1.15; });
    lightBeams = lightBeams.filter((l) => l.life > 0);
    floatTexts.forEach((ft) => { ft.y += ft.vy; ft.vy *= 0.94; ft.life -= dt * 1.05; });
    floatTexts = floatTexts.filter((f) => f.life > 0);
    levelUpBanners.forEach((b) => { b.y -= dt * 12; b.life -= dt; });
    levelUpBanners = levelUpBanners.filter((b) => b.life > 0);
  }

  function render() {
    if (!ctx || !getGameState) return;
    const state = getGameState();
    const zone = state.currentZone;
    const w = cssW, h = cssH;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(shakeX, shakeY);

    // 1. 宋画水墨留白 9:16 仙境背景（柔和视差移动，保留上方大面积宣纸呼吸留白！）
    const bgImg = ASSETS.get('bg_' + zone.id);
    if (bgImg) {
      const parallaxMax = Math.max(0, WORLD_W - w);
      const camRatio = parallaxMax > 0 ? camX / parallaxMax : 0.5;
      const dh = Math.max(h + 24, (w * 1.24) / (bgImg.width / bgImg.height));
      const dw = dh * (bgImg.width / bgImg.height);
      const dx = -camRatio * Math.max(0, dw - w);
      const dy = (h - dh) * 0.72; // 精准把地面平坡对齐到下半屏，上方呈现云山留白！
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = '#f4efe2';
      ctx.fillRect(-20, -20, w + 40, h + 40);
    }

    // 狂点破心水墨速度线
    if (state.frenzy && state.frenzy.active) {
      const pct = state.frenzy.pct || 0;
      const tw = state.woods.find((x) => x.id === state.frenzy.woodId);
      const fcx = tw ? tw.x - camX : w * 0.5;
      const fcy = tw ? woodScreenY(tw) - 24 : h * 0.56;
      ctx.save();
      ctx.strokeStyle = pct >= 100 ? 'rgba(180, 83, 24, 0.24)' : 'rgba(37, 96, 138, 0.2)';
      ctx.lineWidth = pct >= 100 ? 2.5 : 1.8;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + time * (pct >= 100 ? 3.5 : 1.8);
        const r1 = 80 + Math.sin(time * 12 + i) * 12;
        const r2 = Math.max(w, h) * 0.85;
        ctx.beginPath();
        ctx.moveTo(fcx + Math.cos(a) * r1, fcy + Math.sin(a) * r1);
        ctx.lineTo(fcx + Math.cos(a) * r2, fcy + Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ===== 世界坐标层 =====
    ctx.save();
    ctx.translate(-camX, 0);

    // 雅致飘浮淡青灵尘
    ctx.save();
    ambientMotes.forEach((lf) => {
      if (lf.x < camX - 20 || lf.x > camX + w + 20) return;
      ctx.globalAlpha = Math.max(0.14, 0.35 + Math.sin(time * 2.2 + lf.phase) * 0.25);
      ctx.fillStyle = zone.particleColor;
      ctx.beginPath();
      ctx.arc(lf.x, lf.y, lf.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    clickRipples.forEach((r) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life * 0.7);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    lightBeams.forEach((lb) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, lb.life * 0.45);
      const grad = ctx.createLinearGradient(lb.x, lb.y, lb.x, 0);
      grad.addColorStop(0, lb.color);
      grad.addColorStop(1, 'rgba(255,253,246,0)');
      ctx.fillStyle = grad;
      const bw = lb.width * (0.65 + (1 - Math.min(1, lb.life)) * 0.5);
      ctx.fillRect(lb.x - bw / 2, 0, bw, lb.y + 10);
      ctx.restore();
    });

    // 纵深 Y 排序绘制全部灵木 + 小道童主角
    const drawables = [];
    (state.woods || []).forEach((wood) => {
      if (!wood.splitting) drawables.push({ kind: 'wood', y: woodScreenY(wood), obj: wood });
    });
    drawables.push({ kind: 'hero', y: heroScreenY() + 6, obj: hero });
    drawables.sort((a, b) => a.y - b.y);

    drawables.forEach((item) => {
      if (item.kind === 'wood') drawWorldWood(ctx, item.obj, zone, state);
      else drawWorldHero(ctx, state);
    });

    splitHalves.forEach((half) => {
      const img = ASSETS.get(half.isSpecial ? 'log_special' : 'log_normal');
      ctx.save();
      ctx.globalAlpha = Math.max(0, half.life);
      ctx.translate(half.x, half.y);
      ctx.rotate(half.rot);
      if (img) {
        const sw = img.width / 2, sh = img.height;
        const sx = half.side < 0 ? 0 : sw;
        const sc = half.scale || 1;
        if (!half.isSpecial) ctx.filter = ZONE_LOG_FILTER[half.zoneId] || 'none';
        ctx.drawImage(img, sx, 0, sw, sh, -26 * sc, -52 * sc, 52 * sc, 104 * sc);
      }
      ctx.restore();
    });

    // 水墨鎏金挥斧刀光弧线
    if (axeAnim.slashAlpha > 0) {
      ctx.save();
      ctx.translate(axeAnim.slashX, axeAnim.slashY);
      if (axeAnim.slashFacing < 0) ctx.scale(-1, 1);
      ctx.globalAlpha = axeAnim.slashAlpha;
      ctx.strokeStyle = state.sharpenBuffLeft > 0 ? '#25608a' : axeAnim.slashColor;
      ctx.lineWidth = 10 * axeAnim.slashAlpha;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-28, 0, 74, -Math.PI * 0.45, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    shockwaves.forEach((sw) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.life * 0.75);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3.5 * sw.life;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });

    floatTexts.forEach((ft) => {
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, ft.life));
      ctx.translate(ft.x, ft.y);
      ctx.scale(ft.scale, ft.scale);
      ctx.font = '900 17px "Songti SC", "STSong", "KaiTi", "Microsoft YaHei", serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(250, 246, 236, 0.96)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    });

    ctx.restore(); // ===== 退出世界层 =====

    // 翡翠经验灵珠
    expOrbs.forEach((o) => {
      ctx.save();
      ctx.fillStyle = '#2b6e49';
      ctx.beginPath();
      ctx.arc(o.x, o.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fefcf5';
      ctx.beginPath();
      ctx.arc(o.x - 1.2, o.y - 1.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 升级/境界突破水墨金笺横幅
    levelUpBanners.forEach((b) => {
      ctx.save();
      ctx.globalAlpha = Math.min(1, b.life * 1.4);
      const bx = w / 2;
      ctx.fillStyle = 'rgba(250, 246, 236, 0.96)';
      ctx.strokeStyle = '#b45318';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx - 134, b.y - 26, 268, 52, 10);
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 17px "Songti SC", "STSong", "KaiTi", "Microsoft YaHei", serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a82323';
      ctx.fillText(b.text, bx, b.y - 3);
      ctx.font = '700 11.5px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#4a4339';
      ctx.fillText(b.sub, bx, b.y + 15);
      ctx.restore();
    });

    if (flashAlpha > 0) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(-20, -20, w + 40, h + 40);
    }

    ctx.restore();
  }

  function drawWorldWood(ctx, wood, zone, state) {
    const wx = wood.x, wy = woodScreenY(wood);
    const isTargeted = state.selectedWoodId === wood.id;
    const sc = wood.scale || 1;
    const enterEase = 1 - Math.pow(1 - wood.enterProgress, 3);

    ctx.save();
    ctx.translate(wx, wy + 14);
    ctx.scale(enterEase * wood.squashX, enterEase * wood.squashY);
    ctx.translate(0, -14);

    // 极其克制自然的淡墨接地影
    ctx.fillStyle = 'rgba(65, 58, 46, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 34 * sc, 9 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isTargeted) {
      ctx.save();
      ctx.strokeStyle = wood.isSpecial ? '#b45318' : '#2b6e49';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -time * 22;
      ctx.beginPath();
      ctx.ellipse(0, 14, 40 * sc, 11 * sc, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (wood.isSpecial) {
      const pulse = 1 + Math.sin(time * 5) * 0.08;
      const halo = ctx.createRadialGradient(0, -34, 8, 0, -34, 68 * pulse);
      halo.addColorStop(0, 'rgba(217, 119, 54, 0.34)');
      halo.addColorStop(0.6, 'rgba(72, 138, 184, 0.14)');
      halo.addColorStop(1, 'rgba(255,253,246,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -34, 68 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    const logImg = ASSETS.get(wood.isSpecial ? 'log_special' : 'log_normal');
    const lsz = (wood.isSpecial ? 112 : 94) * sc;
    if (logImg) {
      ctx.save();
      if (!wood.isSpecial) ctx.filter = ZONE_LOG_FILTER[zone.id] || 'none';
      if (wood.hitFlash > 0) ctx.filter = (ctx.filter === 'none' ? '' : ctx.filter + ' ') + `brightness(${1 + wood.hitFlash * 0.5})`;
      ctx.drawImage(logImg, -lsz / 2, -lsz * 0.86, lsz, lsz);
      ctx.restore();
    }

    wood.cracks.forEach((cr) => {
      ctx.save();
      ctx.translate(0, -lsz * 0.38);
      ctx.strokeStyle = cr.glow ? '#b45318' : 'rgba(42, 32, 22, 0.78)';
      ctx.lineWidth = cr.glow ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(cr.startX, cr.startY);
      cr.segs.forEach((s) => ctx.lineTo(s.x, s.y));
      ctx.stroke();
      ctx.restore();
    });

    // 极简宣纸细签标牌 + 细雅血条（干净高级、不吵眼睛！）
    const topY = -lsz * 0.94;
    if (wood.isSpecial) {
      ctx.fillStyle = '#a82323';
      ctx.font = '900 12px "Songti SC", "STSong", "Microsoft YaHei", serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(252, 248, 238, 0.96)';
      ctx.strokeText('秘宝奇木 · 六秒狂点', 0, topY - 4);
      ctx.fillText('秘宝奇木 · 六秒狂点', 0, topY - 4);
    } else {
      const barW = 48 + wood.tier * 8;
      const barH = 5.5;
      const ratio = Math.max(0, wood.hp / wood.maxHp);
      ctx.fillStyle = 'rgba(250, 245, 233, 0.9)';
      ctx.strokeStyle = 'rgba(92, 82, 68, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-barW / 2 - 1, topY - 1, barW + 2, barH + 2, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = wood.tier === 3 ? '#b45318' : (wood.tier === 2 ? '#25608a' : '#2b6e49');
      ctx.beginPath();
      ctx.roundRect(-barW / 2, topY, barW * ratio, barH, 3);
      ctx.fill();

      ctx.font = '800 10.5px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(252, 248, 238, 0.95)';
      const tag = wood.tier === 1 ? '轻木 · 一斧' : wood.tier === 2 ? '灵木 · 二斧' : '重桩 · 三斧';
      ctx.strokeText(tag, 0, topY - 5);
      ctx.fillStyle = wood.tier === 3 ? '#8c3d10' : '#3d352a';
      ctx.fillText(tag, 0, topY - 5);
    }

    ctx.restore();
  }

  function drawWorldHero(ctx, state) {
    const hx = hero.x, hy = heroScreenY();
    const runBob = hero.moving ? Math.abs(Math.sin(hero.runPhase)) * -8 : 0;
    const runTilt = hero.moving ? Math.sin(hero.runPhase) * 0.06 : 0;
    const breatheScaleY = hero.moving ? 1 : 1 + Math.sin(time * 2.8) * 0.018;
    const cheerHop = hero.cheerTimer > 0 ? Math.abs(Math.sin(time * 13)) * -9 : 0;

    // 执一体仙斧的整体蓄力挥砍旋转（自然干脆、零拼贴穿帮！）
    let swingRot = runTilt;
    let swingShiftX = 0;
    if (axeAnim.active) {
      const p = axeAnim.progress;
      if (p < 0.16) {
        const t = p / 0.16;
        swingRot = -t * 0.22; // 后仰蓄力
        swingShiftX = -t * 8;
      } else if (p < 0.36) {
        const t = (p - 0.16) / 0.2;
        const ease = t * t * t;
        swingRot = -0.22 + ease * 0.56; // 向前狠狠劈落！
        swingShiftX = -8 + ease * 26;
      } else {
        const t = (p - 0.36) / 0.64;
        const ease = 1 - Math.pow(1 - t, 3);
        swingRot = 0.34 * (1 - ease);
        swingShiftX = 18 * (1 - ease);
      }
    }

    ctx.save();
    ctx.fillStyle = 'rgba(65, 58, 46, 0.22)';
    ctx.beginPath();
    ctx.ellipse(hx, hy + 26, 36, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // 高境界淡金足下光环
    if (state.playerLevel >= 5) {
      ctx.save();
      ctx.strokeStyle = 'rgba(180, 83, 24, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(hx, hy + 25, 42 + Math.sin(time * 3.5) * 2.5, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.translate(hx + (hero.facing > 0 ? swingShiftX : -swingShiftX), hy + 25 + runBob + cheerHop);
    if (hero.facing < 0) ctx.scale(-1, 1); // hero_ink 默认朝右，朝左时精准镜像！
    ctx.rotate(swingRot);
    ctx.scale(1, breatheScaleY);
    ctx.translate(0, -48);

    const heroImg = ASSETS.get('hero');
    if (heroImg) {
      ctx.save();
      // 根据当前装备最高品级，在磨刀或高品神斧时赋予极雅的淡金/青玉背光
      if (state.sharpenBuffLeft > 0) {
        ctx.shadowColor = 'rgba(37, 96, 138, 0.55)';
        ctx.shadowBlur = 14;
      }
      const hs = 142;
      ctx.drawImage(heroImg, -hs / 2, -hs * 0.58, hs, hs);
      ctx.restore();
    }
    ctx.restore();
  }

  return {
    WORLD_W,
    init,
    moveHeroToWood,
    isHeroNearWood,
    getHeroPos,
    isBusyForNewSwing,
    triggerSwing,
    triggerFrenzyChop,
    playHitFeedback,
    playSplitFeedback,
    triggerLevelUpEffect,
    triggerSharpenEffect,
  };
})();
