/**
 * 《木心》v4 宋画水墨留白全套 18 张高清素材加载器 + 定制国风极简 SVG 徽标库（彻底零 Emoji）
 */
window.MUXIN_ASSETS = (() => {
  const MANIFEST = {
    bg_pine:      'assets_ink/bg_pine.webp',
    bg_birch:     'assets_ink/bg_birch.webp',
    bg_maple:     'assets_ink/bg_maple.webp',
    bg_thunder:   'assets_ink/bg_thunder.webp',
    bg_ancient:   'assets_ink/bg_ancient.webp',
    hero:         'assets_ink/hero_ink.webp',
    log_normal:   'assets_ink/log_normal.webp',
    log_special:  'assets_ink/log_special.webp',
    boss_pine:    'assets_ink/boss_pine.webp',
    boss_birch:   'assets_ink/boss_birch.webp',
    boss_maple:   'assets_ink/boss_maple.webp',
    boss_thunder: 'assets_ink/boss_thunder.webp',
    boss_ancient: 'assets_ink/boss_ancient.webp',
    part_blade:   'assets_ink/part_blade.webp',
    part_handle:  'assets_ink/part_handle.webp',
    part_back:    'assets_ink/part_back.webp',
    part_wrap:    'assets_ink/part_wrap.webp',
    part_charm:   'assets_ink/part_charm.webp',
  };

  const images = {};
  let loadedCount = 0;
  const totalCount = Object.keys(MANIFEST).length;
  let readyCallbacks = [];

  function preload(onReady) {
    if (onReady) readyCallbacks.push(onReady);
    if (loadedCount >= totalCount) {
      flush();
      return;
    }
    Object.entries(MANIFEST).forEach(([key, src]) => {
      if (images[key]) return;
      const img = new Image();
      img.onload = () => {
        img._ready = true;
        loadedCount += 1;
        if (loadedCount >= totalCount) flush();
      };
      img.onerror = () => {
        img._ready = false;
        loadedCount += 1;
        if (loadedCount >= totalCount) flush();
      };
      img.src = src;
      images[key] = img;
    });
  }

  function flush() {
    const cbs = readyCallbacks;
    readyCallbacks = [];
    cbs.forEach((fn) => { try { fn(); } catch {} });
  }

  function get(key) {
    const img = images[key];
    return img && img._ready ? img : null;
  }

  // 雅致低饱和材质微调（保持宋画淡彩高级感，不发艳失真）
  function getMaterialFilter(matId) {
    const map = {
      wood:    'sepia(0.18) saturate(0.92)',
      stone:   'saturate(0.45) contrast(1.04)',
      iron:    'saturate(0.68) contrast(1.06)',
      bronze:  'sepia(0.28) hue-rotate(-10deg) saturate(1.12)',
      silver:  'saturate(0.55) hue-rotate(155deg) brightness(1.1)',
      gold:    'sepia(0.32) hue-rotate(6deg) saturate(1.28) brightness(1.05)',
      meteor:  'hue-rotate(215deg) saturate(1.15)',
      crystal: 'hue-rotate(290deg) saturate(1.2) brightness(1.06)',
    };
    return map[matId] || 'none';
  }

  // 定制极简墨线 SVG 图标（完全替代廉价系统 Emoji！）
  const ICONS = {
    sword:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5 19.5 9.5 9 20H4v-5L14.5 4.5Z"/><path d="m12 7 5 5"/></svg>`,
    heart:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z"/></svg>`,
    crit:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 2.4 6.6L21 10l-5.2 4.1L17.4 21 12 17.2 6.6 21l1.6-6.9L3 10l6.6-1.4L12 2Z"/></svg>`,
    dodge:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h11a3 3 0 1 0-3-3"/><path d="M4 17h14a2.5 2.5 0 1 1-2.5 2.5"/><path d="M4 7h7"/></svg>`,
    stun:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-18 12 12)"/><circle cx="12" cy="12" r="2.2"/></svg>`,
    stamina: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2.5 3.2 6 6.2 6 10a6 6 0 1 1-12 0c0-2.4 1.2-4.6 3-6.5.2 1.8 1.2 2.8 2.2 3.2-.4-2.4.2-4.7.8-6.7Z"/></svg>`,
    dust:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/><circle cx="12" cy="12" r="2.5"/></svg>`,
    tree:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-7"/><path d="M12 3 6.5 10h3.5L5.5 16h13L14 10h3.5L12 3Z"/></svg>`,
    map:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z"/><path d="M9 4v13.5M15 6.5V20"/></svg>`,
    trophy:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v5M8 20h8"/></svg>`,
    scroll:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 9h7M8 13h7M8 17h4"/></svg>`,
    axe:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 20 16 10"/><path d="M13 4c2.5 1 5 3.5 6 6l-4 3-5-5 3-4Z"/></svg>`,
    soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9v6h4l5 4V5L9 9H5Z"/><path d="M17.5 8.5a5 5 0 0 1 0 7"/></svg>`,
    soundOff:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9v6h4l5 4V5L9 9H5Z"/><path d="m17 9 4 6M21 9l-4 6"/></svg>`,
    gear:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>`,
    boss:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7 3 4l4 1.5L12 3l5 2.5L21 4l-2 3v6a7 7 0 0 1-14 0V7Z"/><path d="M9 12h.01M15 12h.01M9.5 16c1.5 1 3.5 1 5 0"/></svg>`,
    auto:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20v-4.5h4.5"/></svg>`,
    whet:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 17 10-10 6 3-10 10-6-3Z"/><path d="M12 5 14 3M17 7l2-1"/></svg>`,
    bag:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="7" width="16" height="13" rx="2.5"/><path d="M8 7V5.5A2.5 2.5 0 0 1 10.5 3h3A2.5 2.5 0 0 1 16 5.5V7"/><path d="M4 12h16M10 12v2.5h4V12"/></svg>`,
    shield:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.6 3 8.1 7 9.5 4-1.4 7-4.9 7-9.5V6l-7-3Z"/><path d="M12 7v8"/></svg>`,
  };

  function icon(name, cls = 'svg-ico') {
    const raw = ICONS[name] || '';
    return `<span class="${cls}">${raw}</span>`;
  }

  return {
    preload,
    get,
    getMaterialFilter,
    icon,
  };
})();
