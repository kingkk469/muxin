/**
 * 《木心》程序化 Web Audio 打击感音效引擎
 * 零外部音频文件依赖，点击即响，每次挥斧都有微调音高/滤波变化，拒绝机械重复
 */
window.MUXIN_AUDIO = (() => {
  let ctx = null;
  let muted = false;
  let noiseBuffer = null;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const length = ctx.sampleRate * 0.6;
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      noiseBuffer = buf;
    }
    return ctx;
  }

  function setMuted(val) {
    muted = !!val;
  }
  function isMuted() {
    return muted;
  }

  // 1. 普通挥斧撞击木头（三层声音：低频闷捶 + 中频木裂 + 高频木屑咔嚓）
  function playChop({ isCrit = false, isHeavy = false } = {}) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const pitchJitter = 0.88 + Math.random() * 0.26;

    // A. 低频木墩震动（Thump）
    const osc = c.createOscillator();
    const oscGain = c.createGain();
    osc.type = isCrit ? 'triangle' : 'sine';
    const baseFreq = (isHeavy ? 115 : 145) * pitchJitter;
    osc.frequency.setValueAtTime(baseFreq * 1.4, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + (isCrit ? 0.14 : 0.10));
    oscGain.gain.setValueAtTime(isCrit ? 0.65 : 0.48, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (isCrit ? 0.16 : 0.11));
    osc.connect(oscGain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    // B. 中频清脆木质劈裂（Wood Crack）
    if (noiseBuffer) {
      const noise = c.createBufferSource();
      noise.buffer = noiseBuffer;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isCrit ? 1250 : 920) * pitchJitter, now);
      bp.Q.setValueAtTime(2.6, now);

      const nGain = c.createGain();
      nGain.gain.setValueAtTime(isCrit ? 0.65 : 0.45, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      noise.connect(bp).connect(nGain).connect(c.destination);
      noise.start(now, Math.random() * 0.15, 0.1);
    }

    // C. 暴击/顺纹时的金属脆鸣
    if (isCrit) {
      const ring = c.createOscillator();
      const rGain = c.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(880 * pitchJitter, now);
      ring.frequency.exponentialRampToValueAtTime(1480 * pitchJitter, now + 0.06);
      rGain.gain.setValueAtTime(0.24, now);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      ring.connect(rGain).connect(c.destination);
      ring.start(now);
      ring.stop(now + 0.2);
    }
  }

  // 2. 最后一斧彻底劈开两半（干脆炸裂咔嚓）
  function playSplit() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    // 重低音爆裂
    const sub = c.createOscillator();
    const sGain = c.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(170, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    sGain.gain.setValueAtTime(0.75, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    sub.connect(sGain).connect(c.destination);
    sub.start(now);
    sub.stop(now + 0.25);

    // 撕裂木纤维（两段连响咔-嚓！）
    if (noiseBuffer) {
      [0, 0.045].forEach((offset, idx) => {
        const src = c.createBufferSource();
        src.buffer = noiseBuffer;
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(idx === 0 ? 1100 : 1850, now + offset);
        filter.Q.setValueAtTime(1.8, now + offset);
        const g = c.createGain();
        g.gain.setValueAtTime(idx === 0 ? 0.6 : 0.45, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
        src.connect(filter).connect(g).connect(c.destination);
        src.start(now + offset, Math.random() * 0.2, 0.16);
      });
    }
  }

  // 3. 掉落品质揭晓音效（0=白 ~ 5=红，越高越华丽）
  function playDrop(rarityIndex) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const chords = [
      [392],                                // 白
      [440, 554],                           // 绿
      [523, 659, 784],                      // 蓝
      [523, 659, 784, 1046],                // 紫
      [587, 740, 880, 1175, 1480],          // 橙
      [523, 659, 784, 1046, 1318, 1568],    // 红
    ];
    const notes = chords[Math.min(5, Math.max(0, rarityIndex))];
    notes.forEach((freq, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = rarityIndex >= 3 ? 'triangle' : 'sine';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(rarityIndex >= 4 ? 0.22 : 0.16, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38 + rarityIndex * 0.06);
      osc.connect(gain).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.45 + rarityIndex * 0.06);
    });
  }

  // 4. 图纸精准切中（像玉雕破壳一样利落）
  function playBlueprintHit(comboStep) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    playChop({ isCrit: true, isHeavy: true });
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    const base = 620 + comboStep * 110;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.11);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  // 5. 图纸劈歪（钝响弹刀）
  function playBlueprintMiss() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  // 6. 装备/换装铿锵声
  function playEquip() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    [340, 510, 765].forEach((f, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.04;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  // 7. 分解木屑声
  function playDismantle() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    [520, 690].forEach((f, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.09);
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  // 8. 升级 / 成就领取欢快音效
  function playUpgrade() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  // 9. 磨刀石打磨音效（嚓-嚓-锃！）
  function playSharpen() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    if (noiseBuffer) {
      [0, 0.11].forEach((off) => {
        const src = c.createBufferSource();
        src.buffer = noiseBuffer;
        const hp = c.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(2800, now + off);
        hp.Q.setValueAtTime(4, now + off);
        const g = c.createGain();
        g.gain.setValueAtTime(0.28, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.09);
        src.connect(hp).connect(g).connect(c.destination);
        src.start(now + off, 0.05, 0.1);
      });
    }
    const ting = c.createOscillator();
    const tg = c.createGain();
    ting.type = 'sine';
    ting.frequency.setValueAtTime(1760, now + 0.22);
    ting.frequency.exponentialRampToValueAtTime(2637, now + 0.28);
    tg.gain.setValueAtTime(0.22, now + 0.22);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    ting.connect(tg).connect(c.destination);
    ting.start(now + 0.22);
    ting.stop(now + 0.65);
  }

  // 10. 人物升级 / 境界突破国风五声金鸣
  function playLevelUp(isRealmBreak = false) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const notes = isRealmBreak
      ? [523.25, 587.33, 659.25, 783.99, 1046.5, 1318.5]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(isRealmBreak ? 0.26 : 0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + (isRealmBreak ? 0.55 : 0.36));
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  // 11. 狂点竞速每一下连击（音高随百分比进度步步飙升，越点越燃！）
  function playFrenzyTap(pct) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    playChop({ isCrit: pct >= 100, isHeavy: false });
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = pct >= 100 ? 'triangle' : 'sine';
    const freq = 340 + Math.min(180, pct) * 5.2;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.065);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  return {
    setMuted,
    isMuted,
    playChop,
    playSplit,
    playDrop,
    playBlueprintHit,
    playBlueprintMiss,
    playEquip,
    playDismantle,
    playUpgrade,
    playSharpen,
    playLevelUp,
    playFrenzyTap,
  };
})();
