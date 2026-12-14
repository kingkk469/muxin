/**
 * 《木心》v4 清雅水墨留白 216px 超清部件图标渲染器
 * 严格使用方案 1 同套宋画工笔淡彩部件 PNG + 温润宣纸品质底纹 + 细墨金内框
 */
window.MUXIN_AXE_RENDERER = (() => {
  const { RARITIES } = window.MUXIN_DATA;
  const ASSETS = window.MUXIN_ASSETS;

  function getRarity(idx) {
    return RARITIES[Math.min(5, Math.max(0, idx || 0))];
  }

  function renderPartIcon(part, size = 216) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const rarity = getRarity(part?.rarity || 0);

    // 温润宣纸 + 品质淡彩晕染底纹
    const bg = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.62);
    bg.addColorStop(0, '#fdfaf2');
    bg.addColorStop(0.65, rarity.bg);
    bg.addColorStop(1, rarity.bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // 极雅宋画双细线内框
    ctx.strokeStyle = rarity.border + '99';
    ctx.lineWidth = Math.max(2, size * 0.015);
    const inset = size * 0.045;
    ctx.strokeRect(inset, inset, size - inset * 2, size - inset * 2);

    const img = ASSETS.get('part_' + part.slot);
    if (img) {
      ctx.save();
      ctx.filter = ASSETS.getMaterialFilter(part.material);
      if ((part?.rarity || 0) >= 3) {
        ctx.shadowColor = rarity.glow;
        ctx.shadowBlur = size * 0.09;
      }
      const pad = part.slot === 'handle' ? size * 0.05 : size * 0.09;
      ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  }

  return { renderPartIcon };
})();
