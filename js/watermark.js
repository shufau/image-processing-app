// ==========================================
// 顯式浮水印繪製、預覽、對齊與磁吸拖曳互動
// ==========================================
function renderWatermarkPreviewBox() {
  const prevCanvas = document.getElementById('wmPreviewCanvas');
  const pCtx = prevCanvas.getContext('2d');
  const pw = prevCanvas.width;
  const ph = prevCanvas.height;
  pCtx.clearRect(0, 0, pw, ph);

  const wm = state.watermark;
  const badge = document.getElementById('wmAppliedBadge');
  const isEffectivelyApplied = state.pipeline.enabled
    ? state.pipeline.stages.watermark
    : wm.applied;

  if (isEffectivelyApplied) {
    badge.textContent = state.pipeline.enabled ? '已於管線串接中啟用' : '已套用至結果圖片';
    badge.style.color = '#34d399';
    badge.style.borderColor = 'rgba(16, 185, 129, 0.45)';
    badge.style.background = 'rgba(16, 185, 129, 0.14)';
  } else {
    badge.textContent = '尚未套用至結果';
    badge.style.color = 'var(--text-muted)';
    badge.style.borderColor = 'var(--border)';
    badge.style.background = 'transparent';
  }

  const useText = (wm.type === 'text' || wm.type === 'both') && wm.text.trim().length > 0;
  const useImg = (wm.type === 'image' || wm.type === 'both') && wm.logoImg !== null;

  if (!useText && !useImg) {
    pCtx.fillStyle = '#9ca3af';
    pCtx.font = '12px sans-serif';
    pCtx.textAlign = 'center';
    pCtx.textBaseline = 'middle';
    pCtx.fillText('請輸入浮水印文字或選擇 Logo 圖片', pw / 2, ph / 2);
    return;
  }

  pCtx.save();
  pCtx.translate(pw / 2, ph / 2);
  pCtx.rotate((wm.rotate * Math.PI) / 180);
  pCtx.globalAlpha = wm.opacity;

  const scaledFont = Math.min(28, Math.max(12, Math.round(wm.fontSize * 0.68)));
  const logoH = useImg ? (useText ? 30 : 48) : 0;
  const logoW = useImg ? Math.round(logoH * (wm.logoImg.width / wm.logoImg.height)) : 0;
  const totalH = (useImg ? logoH : 0) + (useImg && useText ? 4 : 0) + (useText ? scaledFont : 0);
  let curY = -totalH / 2;

  if (useImg) {
    pCtx.drawImage(wm.logoImg, -logoW / 2, curY, logoW, logoH);
    curY += logoH + 4;
  }
  if (useText) {
    pCtx.font = `bold ${scaledFont}px "Noto Sans TC", sans-serif`;
    pCtx.textAlign = 'center';
    pCtx.textBaseline = 'top';
    if (wm.shadow) {
      pCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      pCtx.shadowBlur = 5;
      pCtx.shadowOffsetX = 1.5;
      pCtx.shadowOffsetY = 1.5;
    }
    pCtx.fillStyle = wm.color;
    pCtx.fillText(wm.text, 0, curY);
  }
  pCtx.restore();
}

function applyWatermarkToResult() {
  state.watermark.applied = true;
  if (state.pipeline.enabled) {
    state.pipeline.stages.watermark = true;
    renderPipelineControlUI();
  }
  renderWatermarkPreviewBox();
  renderPipeline();
  const label = state.watermark.mode === 'dct'
    ? `DCT 隱式浮水印 (α=${state.watermark.dctAlpha})`
    : `顯式浮水印 (${state.watermark.layout === 'tiled' ? '平鋪' : '單點'})`;
  saveCurrentResultToHistory(label);
}

function clearWatermarkFromResult() {
  state.watermark.applied = false;
  if (state.pipeline.enabled) {
    state.pipeline.stages.watermark = false;
    renderPipelineControlUI();
  }
  renderWatermarkPreviewBox();
  renderPipeline();
}

function getWatermarkMetrics(w) {
  const wm = state.watermark;
  const useText = (wm.type === 'text' || wm.type === 'both') && wm.text.trim().length > 0;
  const useImg = (wm.type === 'image' || wm.type === 'both') && wm.logoImg !== null;

  resultCtx.save();
  resultCtx.font = `bold ${wm.fontSize}px "Noto Sans TC", sans-serif`;
  const textW = useText ? resultCtx.measureText(wm.text).width : 0;
  resultCtx.restore();

  const textH = useText ? wm.fontSize : 0;
  const logoW = useImg ? Math.round(w * wm.logoScale) : 0;
  const logoH = useImg ? Math.round(logoW * (wm.logoImg.height / wm.logoImg.width)) : 0;
  const gap = (useText && useImg) ? 10 : 0;

  const blockW = Math.max(16, Math.max(textW, logoW));
  const blockH = Math.max(16, logoH + gap + textH);
  const rad = wm.rotate * Math.PI / 180, cs = Math.abs(Math.cos(rad)), sn = Math.abs(Math.sin(rad));
  const rotW = blockW * cs + blockH * sn, rotH = blockW * sn + blockH * cs;
  return { useText, useImg, textW, textH, logoW, logoH, gap, blockW, blockH, rotW, rotH };
}

function centerWatermarkDefault() {
  resetDctDecodeState();
  const w = sourceCanvas.width || 800;
  const h = sourceCanvas.height || 540;
  const m = getWatermarkMetrics(w);
  state.watermark.x = Math.round(w - 28 - m.rotW / 2);
  state.watermark.y = Math.round(h - 28 - m.rotH / 2);
  syncWatermarkCoordInputs();
}

function syncWatermarkCoordInputs() {
  const xEl = document.getElementById('wmPosX');
  const yEl = document.getElementById('wmPosY');
  if (xEl) xEl.value = Math.round(state.watermark.x);
  if (yEl) yEl.value = Math.round(state.watermark.y);
}

function alignWatermark(direction) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const m = getWatermarkMetrics(w);
  const margin = 24;

  if (direction === 'left') state.watermark.x = Math.round(margin + m.rotW / 2);
  else if (direction === 'hcenter') state.watermark.x = Math.round(w / 2);
  else if (direction === 'right') state.watermark.x = Math.round(w - margin - m.rotW / 2);
  else if (direction === 'top') state.watermark.y = Math.round(margin + m.rotH / 2);
  else if (direction === 'vcenter') state.watermark.y = Math.round(h / 2);
  else if (direction === 'bottom') state.watermark.y = Math.round(h - margin - m.rotH / 2);

  syncWatermarkCoordInputs();
  renderPipeline();
}

function processVisibleWatermark(targetCtx, w, h, updateMetaText) {
  const wm = state.watermark;
  const m = getWatermarkMetrics(w);
  if (!m.useText && !m.useImg) return;

  targetCtx.save();
  targetCtx.globalAlpha = wm.opacity;

  const drawStamp = (cx, cy) => {
    targetCtx.save();
    targetCtx.translate(cx, cy);
    targetCtx.rotate((wm.rotate * Math.PI) / 180);

    let curY = -m.blockH / 2;
    if (m.useImg) {
      targetCtx.drawImage(wm.logoImg, -m.logoW / 2, curY, m.logoW, m.logoH);
      curY += m.logoH + m.gap;
    }
    if (m.useText) {
      targetCtx.font = `bold ${wm.fontSize}px "Noto Sans TC", sans-serif`;
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'top';
      if (wm.shadow) {
        targetCtx.shadowColor = 'rgba(0, 0, 0, 0.8)';
        targetCtx.shadowBlur = 6;
        targetCtx.shadowOffsetX = 2;
        targetCtx.shadowOffsetY = 2;
      }
      targetCtx.fillStyle = wm.color;
      targetCtx.fillText(wm.text, 0, curY);
    }
    targetCtx.restore();
  };

  if (wm.layout === 'tiled') {
    const stepX = Math.max(m.blockW + 40, wm.tileGap);
    const stepY = Math.max(m.blockH + 40, Math.round(wm.tileGap * 0.75));
    for (let y = stepY / 2; y < h + stepY; y += stepY) {
      const rowShift = (Math.floor(y / stepY) % 2) * (stepX / 2);
      for (let x = -stepX / 2 + rowShift; x < w + stepX; x += stepX) {
        drawStamp(x, y);
      }
    }
    if (updateMetaText) document.getElementById('metaSummary').textContent = '已套用平鋪浮水印';
  } else {
    wm.x = Math.min(w, Math.max(0, wm.x));
    wm.y = Math.min(h, Math.max(0, wm.y));
    wm.lastBBox = {
      x: wm.x - m.rotW / 2 - 8,
      y: wm.y - m.rotH / 2 - 8,
      w: m.rotW + 16,
      h: m.rotH + 16
    };
    drawStamp(wm.x, wm.y);
    if (updateMetaText) document.getElementById('metaSummary').textContent = `已套用浮水印 (${Math.round(wm.x)}, ${Math.round(wm.y)})`;
  }

  targetCtx.restore();
}

function drawWatermarkOverlayGuides(ctx, w, h) {
  const wm = state.watermark;
  const m = getWatermarkMetrics(w);
  wm.lastBBox = {
    x: wm.x - m.rotW / 2 - 8,
    y: wm.y - m.rotH / 2 - 8,
    w: m.rotW + 16,
    h: m.rotH + 16
  };
  const box = wm.lastBBox;
  ctx.save();

  if (wm.guidesEnable) {
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.2;

    ctx.strokeStyle = wm.activeGuides.vCenter ? '#f43f5e' : 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();

    ctx.strokeStyle = wm.activeGuides.hCenter ? '#f43f5e' : 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();

    ctx.strokeStyle = '#10b981';
    if (wm.activeGuides.leftMargin) { ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(24, h); ctx.stroke(); }
    if (wm.activeGuides.rightMargin) { ctx.beginPath(); ctx.moveTo(w - 24, 0); ctx.lineTo(w - 24, h); ctx.stroke(); }
    if (wm.activeGuides.topMargin) { ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(w, 24); ctx.stroke(); }
    if (wm.activeGuides.bottomMargin) { ctx.beginPath(); ctx.moveTo(0, h - 24); ctx.lineTo(w, h - 24); ctx.stroke(); }
  }

  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = wm.isDraggingWm ? '#38bdf8' : 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}

function syncWatermarkVisibility() {
  const t = state.watermark.type;
  document.getElementById('wmTextSection').style.display = (t === 'text' || t === 'both') ? 'flex' : 'none';
  document.getElementById('wmImageSection').style.display = (t === 'image' || t === 'both') ? 'flex' : 'none';

  const isTiled = state.watermark.layout === 'tiled';
  document.getElementById('wmSinglePosControls').style.display = isTiled ? 'none' : 'flex';
  document.getElementById('wmTileSpacingRow').style.display = isTiled ? 'flex' : 'none';

  const isDctImg = state.watermark.dctPayloadType === 'image';
  document.getElementById('dctTextGroup').style.display = isDctImg ? 'none' : 'flex';
  document.getElementById('dctImageGroup').style.display = isDctImg ? 'flex' : 'none';
}

// 畫布互動（左右對比分隔線拖曳 & 浮水印拖曳）
function getCanvasCoords(clientX, clientY) {
  const rect = outputCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const scaleX = outputCanvas.width / rect.width;
  const scaleY = outputCanvas.height / rect.height;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY
  };
}

function handlePointerDown(clientX, clientY) {
  if (!outputCanvas.width) return;
  const pt = getCanvasCoords(clientX, clientY);
  if (!pt) return;
  const w = outputCanvas.width;

  if (state.viewMode === 'split') {
    state.isDraggingSplit = true;
    state.splitRatio = Math.min(0.96, Math.max(0.04, pt.x / w));
    renderStage();
    return;
  }

  if (state.viewMode === 'result' && state.activeTab === 'watermark' && state.watermark.mode === 'visible' && state.watermark.layout === 'single') {
    const box = state.watermark.lastBBox;
    if (pt.x >= box.x - 18 && pt.x <= box.x + box.w + 18 && pt.y >= box.y - 18 && pt.y <= box.y + box.h + 18) {
      state.watermark.isDraggingWm = true;
      state.watermark.dragOffsetX = pt.x - state.watermark.x;
      state.watermark.dragOffsetY = pt.y - state.watermark.y;
      (state.watermark.applied || state.pipeline.enabled) ? renderPipeline() : renderStage();
    }
  }
}

function handlePointerMove(clientX, clientY) {
  if (!outputCanvas.width) return;
  const pt = getCanvasCoords(clientX, clientY);
  if (!pt) return;
  const w = outputCanvas.width;
  const h = outputCanvas.height;

  if (state.viewMode === 'split') {
    outputCanvas.style.cursor = 'ew-resize';
  } else if (state.viewMode === 'result' && state.activeTab === 'watermark' && state.watermark.mode === 'visible' && state.watermark.layout === 'single') {
    const box = state.watermark.lastBBox;
    const inside = pt.x >= box.x - 18 && pt.x <= box.x + box.w + 18 && pt.y >= box.y - 18 && pt.y <= box.y + box.h + 18;
    outputCanvas.style.cursor = (inside || state.watermark.isDraggingWm) ? 'move' : 'default';
  } else {
    outputCanvas.style.cursor = 'default';
  }

  if (state.isDraggingSplit) {
    state.splitRatio = Math.min(0.96, Math.max(0.04, pt.x / w));
    renderStage();
    return;
  }

  if (state.watermark.isDraggingWm) {
    const wm = state.watermark;
    const m = getWatermarkMetrics(w);
    let nx = pt.x - wm.dragOffsetX;
    let ny = pt.y - wm.dragOffsetY;

    wm.activeGuides = { vCenter: false, hCenter: false, leftMargin: false, rightMargin: false, topMargin: false, bottomMargin: false };

    if (wm.snapEnable) {
      const snapDist = Math.max(10, Math.round(w * 0.015));
      const leftTarget = 24 + m.rotW / 2;
      const rightTarget = w - 24 - m.rotW / 2;
      const topTarget = 24 + m.rotH / 2;
      const bottomTarget = h - 24 - m.rotH / 2;

      if (Math.abs(nx - w / 2) < snapDist) { nx = w / 2; wm.activeGuides.vCenter = true; }
      else if (Math.abs(nx - leftTarget) < snapDist) { nx = leftTarget; wm.activeGuides.leftMargin = true; }
      else if (Math.abs(nx - rightTarget) < snapDist) { nx = rightTarget; wm.activeGuides.rightMargin = true; }

      if (Math.abs(ny - h / 2) < snapDist) { ny = h / 2; wm.activeGuides.hCenter = true; }
      else if (Math.abs(ny - topTarget) < snapDist) { ny = topTarget; wm.activeGuides.topMargin = true; }
      else if (Math.abs(ny - bottomTarget) < snapDist) { ny = bottomTarget; wm.activeGuides.bottomMargin = true; }
    }

    wm.x = Math.min(w, Math.max(0, nx));
    wm.y = Math.min(h, Math.max(0, ny));
    syncWatermarkCoordInputs();
    (state.watermark.applied || state.pipeline.enabled) ? renderPipeline() : renderStage();
  }
}

function handlePointerUp() {
  if (state.isDraggingSplit || state.watermark.isDraggingWm) {
    state.isDraggingSplit = false;
    state.watermark.isDraggingWm = false;
    state.watermark.activeGuides = { vCenter: false, hCenter: false, leftMargin: false, rightMargin: false, topMargin: false, bottomMargin: false };
    renderPipeline();
  }
}
