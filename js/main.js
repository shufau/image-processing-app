// ==========================================
// OpenCV 初始化、攝影機、影像載入、事件綁定與 renderPipeline 主流程
// ==========================================

// --- OpenCV.js 初始化回呼 ---
function onOpenCvLoadFailed() {
  const b = document.getElementById('cvStatus');
  b.textContent = 'OpenCV.js 載入失敗（僅離線功能可用）';
  b.className = 'badge warn';
}

setTimeout(() => {
  if (!state.cvReady && document.getElementById('cvStatus').textContent.includes('載入中')) {
    document.getElementById('cvStatus').textContent = 'OpenCV.js 載入較久，請檢查網路…';
  }
}, 20000);

window.Module = {
  onRuntimeInitialized() {
    state.cvReady = true;
    const badge = document.getElementById('cvStatus');
    badge.textContent = 'OpenCV.js 就緒';
    badge.className = 'badge ready';
    loadHaarCascade();
    renderPipeline();
  }
};

// --- 即時攝影機支援 ---
async function toggleWebcam() {
  if (state.webcamActive) {
    stopWebcam();
  } else {
    await startWebcam();
  }
}

async function startWebcam() {
  const btn = document.getElementById('camToggleBtn');
  const snapBtn = document.getElementById('camSnapBtn');
  const liveBadge = document.getElementById('camLiveBadge');
  const video = document.getElementById('webcamVideo');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: 'user' },
      audio: false
    });
    state.webcamStream = stream;
    state.webcamActive = true;
    video.srcObject = stream;
    await video.play();

    btn.textContent = '關閉攝影機';
    btn.classList.add('danger');
    snapBtn.style.display = 'inline-flex';
    liveBadge.style.display = 'inline-flex';
    state.fileName = 'webcam_live_stream.png';

    const loop = () => {
      if (!state.webcamActive) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        if (sourceCanvas.width !== video.videoWidth || sourceCanvas.height !== video.videoHeight) {
          sourceCanvas.width = video.videoWidth;
          sourceCanvas.height = video.videoHeight;
          updateMetadata();
        }
        sourceCtx.drawImage(video, 0, 0, sourceCanvas.width, sourceCanvas.height);
        renderPipeline();
      }
      state.webcamRafId = requestAnimationFrame(loop);
    };
    state.webcamRafId = requestAnimationFrame(loop);
  } catch (err) {
    alert('無法存取攝影機：請確認瀏覽器已允許攝影機權限。\n錯誤訊息：' + err.message);
  }
}

function stopWebcam() {
  state.webcamActive = false;
  if (state.webcamRafId) cancelAnimationFrame(state.webcamRafId);
  if (state.webcamStream) {
    state.webcamStream.getTracks().forEach(track => track.stop());
    state.webcamStream = null;
  }
  const btn = document.getElementById('camToggleBtn');
  btn.textContent = '即時攝影機';
  btn.classList.remove('danger');
  document.getElementById('camSnapBtn').style.display = 'none';
  document.getElementById('camLiveBadge').style.display = 'none';
  renderPipeline();
}

function captureWebcamFrame() {
  if (!sourceCanvas.width) return;
  const timeTag = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
  const snapName = `webcam_snap_${timeTag}.png`;
  state.fileName = snapName;
  addSourceHistory(snapName, sourceCanvas.width, sourceCanvas.height, sourceCanvas.toDataURL('image/png'));
  saveCurrentResultToHistory(`攝影機定格 (${timeTag})`);
  updateMetadata();
}

// --- 範例圖與圖片上傳 ---
function loadSample() {
  if (state.webcamActive) stopWebcam();
  const w = 800, h = 540;
  sourceCanvas.width = w;
  sourceCanvas.height = h;
  state.fileName = 'sample_studio_card.png';

  const bgGrad = sourceCtx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#1e3a8a');
  bgGrad.addColorStop(0.5, '#0f766e');
  bgGrad.addColorStop(1, '#312e81');
  sourceCtx.fillStyle = bgGrad;
  sourceCtx.fillRect(0, 0, w, h);

  sourceCtx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  sourceCtx.beginPath();
  sourceCtx.arc(160, 140, 120, 0, Math.PI * 2);
  sourceCtx.fill();

  const swatches = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ffffff', '#94a3b8', '#0f172a'];
  swatches.forEach((col, i) => {
    sourceCtx.fillStyle = col;
    sourceCtx.fillRect(45 + i * 32, 45, 26, 26);
    sourceCtx.strokeStyle = 'rgba(255,255,255,0.4)';
    sourceCtx.strokeRect(45 + i * 32, 45, 26, 26);
  });

  const cx = 400, cy = 265;
  sourceCtx.fillStyle = '#334155';
  sourceCtx.beginPath();
  sourceCtx.ellipse(cx, cy + 175, 130, 85, 0, Math.PI, Math.PI * 2);
  sourceCtx.fill();

  sourceCtx.fillStyle = '#eab696';
  sourceCtx.fillRect(cx - 24, cy + 68, 48, 45);

  sourceCtx.fillStyle = '#1e293b';
  sourceCtx.beginPath();
  sourceCtx.ellipse(cx, cy - 8, 86, 102, 0, 0, Math.PI * 2);
  sourceCtx.fill();

  sourceCtx.fillStyle = '#f5cba7';
  sourceCtx.beginPath();
  sourceCtx.ellipse(cx, cy, 68, 84, 0, 0, Math.PI * 2);
  sourceCtx.fill();

  sourceCtx.fillStyle = '#1e293b';
  sourceCtx.beginPath();
  sourceCtx.arc(cx, cy - 22, 70, Math.PI * 1.05, Math.PI * 1.95);
  sourceCtx.fill();

  sourceCtx.strokeStyle = '#1e293b';
  sourceCtx.lineWidth = 3.5;
  sourceCtx.beginPath();
  sourceCtx.moveTo(cx - 38, cy - 20);
  sourceCtx.lineTo(cx - 14, cy - 22);
  sourceCtx.moveTo(cx + 14, cy - 22);
  sourceCtx.lineTo(cx + 38, cy - 20);
  sourceCtx.stroke();

  sourceCtx.fillStyle = '#0f172a';
  sourceCtx.beginPath();
  sourceCtx.arc(cx - 26, cy - 6, 6, 0, Math.PI * 2);
  sourceCtx.arc(cx + 26, cy - 6, 6, 0, Math.PI * 2);
  sourceCtx.fill();

  sourceCtx.fillStyle = '#ffffff';
  sourceCtx.beginPath();
  sourceCtx.arc(cx - 24, cy - 8, 2, 0, Math.PI * 2);
  sourceCtx.arc(cx + 28, cy - 8, 2, 0, Math.PI * 2);
  sourceCtx.fill();

  sourceCtx.strokeStyle = '#c58c6d';
  sourceCtx.lineWidth = 2.5;
  sourceCtx.beginPath();
  sourceCtx.moveTo(cx, cy - 4);
  sourceCtx.lineTo(cx - 4, cy + 16);
  sourceCtx.lineTo(cx + 4, cy + 16);
  sourceCtx.stroke();

  sourceCtx.strokeStyle = '#b91c1c';
  sourceCtx.lineWidth = 3;
  sourceCtx.beginPath();
  sourceCtx.arc(cx, cy + 28, 18, 0.15 * Math.PI, 0.85 * Math.PI);
  sourceCtx.stroke();

  sourceCtx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  sourceCtx.font = '600 18px sans-serif';
  sourceCtx.textAlign = 'center';
  sourceCtx.fillText('IMAGE PROCESSING LAB · TEST PATTERN (800×540)', cx, h - 24);

  centerWatermarkDefault();
  if (document.getElementById('optAutoHistory').checked) {
    addSourceHistory(state.fileName, w, h, sourceCanvas.toDataURL('image/png'));
  }
  updateMetadata();
  renderPipeline();
}

function handleImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (state.webcamActive) stopWebcam();
  const reader = new FileReader();
  reader.onload = (e) => {
    const dataUrl = e.target.result;
    const img = new Image();
    img.onload = () => {
      sourceCanvas.width = img.naturalWidth;
      sourceCanvas.height = img.naturalHeight;
      sourceCtx.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
      sourceCtx.drawImage(img, 0, 0);
      state.fileName = file.name;
      centerWatermarkDefault();
      if (document.getElementById('optAutoHistory').checked) {
        addSourceHistory(file.name, img.naturalWidth, img.naturalHeight, dataUrl);
      }
      updateMetadata();
      renderPipeline();
    };
    img.src = dataUrl;
  };
  reader.readAsDataURL(file);
}

// --- 核心影像處理管線 ---
function snapshotResultToTemp() {
  const w = resultCanvas.width;
  const h = resultCanvas.height;
  stageTempCanvas.width = w;
  stageTempCanvas.height = h;
  stageTempCtx.globalAlpha = 1;
  stageTempCtx.filter = 'none';
  stageTempCtx.drawImage(resultCanvas, 0, 0);
}

function copyCanvasTo(src, dst) {
  if (!src || !src.width || !src.height) return;
  dst.width = src.width;
  dst.height = src.height;
  const ctx = dst.getContext('2d');
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.drawImage(src, 0, 0);
}

function renderSplitComparison() {
  const w = outputCanvas.width;
  const h = outputCanvas.height;
  const ratio = Number.isFinite(state.splitRatio) ? Math.min(0.96, Math.max(0.04, state.splitRatio)) : 0.5;
  const splitX = Math.round(w * ratio);

  outputCtx.save();
  outputCtx.globalAlpha = 1;
  outputCtx.filter = 'none';

  outputCtx.drawImage(resultCanvas, 0, 0);

  outputCtx.save();
  outputCtx.beginPath();
  outputCtx.rect(0, 0, splitX, h);
  outputCtx.clip();
  outputCtx.drawImage(sourceCanvas, 0, 0);
  outputCtx.restore();

  outputCtx.strokeStyle = '#38bdf8';
  outputCtx.lineWidth = Math.max(2, Math.round(w / 320));
  outputCtx.beginPath();
  outputCtx.moveTo(splitX, 0);
  outputCtx.lineTo(splitX, h);
  outputCtx.stroke();

  const handleR = Math.max(14, Math.round(Math.min(w, h) / 28));
  const cy = Math.round(h / 2);
  outputCtx.fillStyle = '#0f172a';
  outputCtx.strokeStyle = '#38bdf8';
  outputCtx.lineWidth = 2.5;
  outputCtx.beginPath();
  outputCtx.arc(splitX, cy, handleR, 0, Math.PI * 2);
  outputCtx.fill();
  outputCtx.stroke();

  outputCtx.fillStyle = '#f8fafc';
  outputCtx.font = `bold ${Math.max(10, Math.round(handleR * 0.72))}px sans-serif`;
  outputCtx.textAlign = 'center';
  outputCtx.textBaseline = 'middle';
  outputCtx.fillText('◀▶', splitX, cy);
  outputCtx.restore();
}

function renderStage() {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (!w || !h) return;

  const singleVp = document.getElementById('singleStageViewport');
  const dualVp = document.getElementById('dualStageViewport');
  const singleTag = document.getElementById('singleCanvasTag');
  const singleDl = document.getElementById('singleCanvasDlBtn');
  const hintText = document.getElementById('stageHintText');

  if (state.viewMode === 'sidebyside') {
    singleVp.style.display = 'none';
    dualVp.style.display = 'grid';
    document.getElementById('dualLeftTag').textContent = '原始圖片';
    document.getElementById('dualRightTag').textContent = '處理結果';
    copyCanvasTo(sourceCanvas, document.getElementById('dualLeftCanvas'));
    copyCanvasTo(resultCanvas, document.getElementById('dualRightCanvas'));
    const rc = document.getElementById('dualRightCanvas');
    rc.style.width = '';
    rc.style.imageRendering = '';
    hintText.textContent = '原圖與處理結果並排檢視';
  } else if (state.viewMode === 'dct_decode') {
    singleVp.style.display = 'none';
    dualVp.style.display = 'grid';
    document.getElementById('dualLeftTag').textContent = 'DCT 抹除浮水印近似圖';
    document.getElementById('dualRightTag').textContent = 'DCT 提取浮水印';
    const hostTarget = state.watermark.hasDecodedResult ? dctDecodedHostCanvas : sourceCanvas;
    copyCanvasTo(hostTarget, document.getElementById('dualLeftCanvas'));
    copyCanvasTo(document.getElementById('dctExtractRightCanvas'), document.getElementById('dualRightCanvas'));
    const rc = document.getElementById('dualRightCanvas');
    rc.style.width = '256px';
    rc.style.imageRendering = 'pixelated';
    hintText.textContent = 'DCT 解碼檢視：左側為抹除浮水印近似圖，右側為提取浮水印';
  } else {
    singleVp.style.display = 'flex';
    dualVp.style.display = 'none';

    outputCtx.globalAlpha = 1;
    outputCtx.filter = 'none';

    if (state.viewMode === 'original') {
      outputCtx.drawImage(sourceCanvas, 0, 0);
      singleTag.textContent = '原始圖片';
      singleDl.textContent = '下載原圖';
      hintText.textContent = '目前檢視原始未處理影像';
    } else if (state.viewMode === 'split') {
      renderSplitComparison();
      singleTag.textContent = '左右拖曳對比';
      singleDl.textContent = '下載對比圖';
      hintText.textContent = '左右拖曳中間分隔線可調整對比比例（下載時自動去除分隔線）';
    } else {
      outputCtx.drawImage(resultCanvas, 0, 0);

      if (state.activeTab === 'watermark' && state.watermark.mode === 'visible') {
        if (!watermarkDrawnOnResult) processVisibleWatermark(outputCtx, w, h, false);
        if (state.watermark.layout === 'single') drawWatermarkOverlayGuides(outputCtx, w, h);
        hintText.textContent = state.pipeline.enabled
          ? '可直接拖曳調整浮水印位置（管線串接已即時生效）'
          : '可直接在畫布拖曳調整浮水印位置，確認後點擊右側「套用浮水印至結果圖片」';
      } else {
        hintText.textContent = '支援拖曳圖片至此區域';
      }
      singleTag.textContent = state.pipeline.enabled ? '串接處理結果' : '處理結果';
      singleDl.textContent = '下載結果';
    }
  }
}

function renderPipeline() {
  const t0 = performance.now();
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (!w || !h) return;
  updateDctCapacityTag();

  resultCanvas.width = w;
  resultCanvas.height = h;
  outputCanvas.width = w;
  outputCanvas.height = h;

  resultCtx.globalAlpha = 1;
  resultCtx.filter = 'none';
  resultCtx.drawImage(sourceCanvas, 0, 0);

  watermarkDrawnOnResult = false;

  if (state.pipeline.enabled) {
    const chainSummaries = [];
    for (const stageKey of state.pipeline.order) {
      if (!state.pipeline.stages[stageKey]) continue;

      if (stageKey === 'filter') {
        processImageFilter(false);
        const meta = FILTER_META[state.filter.type];
        chainSummaries.push(meta ? meta.short : '濾鏡');
      } else if (stageKey === 'face') {
        const count = processFaceDetection(false);
        chainSummaries.push(`臉部(${count})`);
      } else if (stageKey === 'watermark') {
        if (state.watermark.mode === 'dct') {
          processDctWatermark(false);
          chainSummaries.push('DCT浮水印');
        } else {
          processVisibleWatermark(resultCtx, w, h, false);
          watermarkDrawnOnResult = true;
          chainSummaries.push('顯式浮水印');
        }
      }
    }
    document.getElementById('metaSummary').textContent = chainSummaries.length > 0
      ? `串接：${chainSummaries.join(' → ')}`
      : '串接模式（未啟用任何步驟）';
    renderPipelineControlUI();
  } else {
    if (state.activeTab === 'face') {
      processFaceDetection(true);
    } else if (state.activeTab === 'filter') {
      processImageFilter(true);
    } else if (state.activeTab === 'watermark') {
      if (state.watermark.applied) {
        if (state.watermark.mode === 'dct') {
          processDctWatermark(true);
        } else {
          processVisibleWatermark(resultCtx, w, h, true);
          watermarkDrawnOnResult = true;
        }
      } else {
        document.getElementById('metaSummary').textContent = '浮水印尚未套用（預覽調整中）';
      }
    }
  }

  renderStage();

  const elapsed = (performance.now() - t0).toFixed(1);
  document.getElementById('metaTime').textContent = `${elapsed} ms`;

  if (!state.webcamActive || (++histFrameCounter % 4 === 0)) renderHistogramAndChannels();
  updatePythonCode();
}

// --- 統一事件綁定 ---
function bindEvents() {
  // 主題與強調色
  document.getElementById('themeGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.theme-chip');
    if (!btn) return;
    document.documentElement.setAttribute('data-theme', btn.dataset.theme);
    document.querySelectorAll('.theme-chip').forEach(b => b.classList.toggle('active', b === btn));
    drawHistogramWithAxes();
  });

  document.getElementById('accentSwatches').addEventListener('click', (e) => {
    const dot = e.target.closest('.accent-dot');
    if (!dot) return;
    const hex = dot.dataset.color;
    document.documentElement.style.setProperty('--primary', hex);
    document.documentElement.style.setProperty('--primary-hover', hex + 'cc');
    document.documentElement.style.setProperty('--primary-soft', hex + '24');
    document.querySelectorAll('.accent-dot').forEach(d => d.classList.toggle('active', d === dot));
  });

  // 圖片上傳與拖放
  document.getElementById('imageUpload').addEventListener('change', (e) => {
    handleImageFile(e.target.files[0]);
    e.target.value = '';
  });

  const singleViewport = document.getElementById('singleStageViewport');
  singleViewport.addEventListener('dragover', (e) => {
    e.preventDefault();
    singleViewport.classList.add('dragover');
  });
  singleViewport.addEventListener('dragleave', () => singleViewport.classList.remove('dragover'));
  singleViewport.addEventListener('drop', (e) => {
    e.preventDefault();
    singleViewport.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) handleImageFile(e.dataTransfer.files[0]);
  });

  // 浮水印 Logo 上傳
  document.getElementById('wmLogoUpload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        state.watermark.logoImg = img;
        renderWatermarkPreviewBox();
        renderPipeline();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  // DCT 圖章上傳
  document.getElementById('dctLogoUpload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const stampCanvas = document.getElementById('dctSourceStampCanvas');
        const sCtx = stampCanvas.getContext('2d');
        sCtx.fillStyle = '#000000';
        sCtx.fillRect(0, 0, 32, 32);
        sCtx.drawImage(img, 0, 0, 32, 32);
        extractStampBitsFromCanvas(stampCanvas);
        renderPipeline();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  // 直方圖懸浮提示
  histCanvas.addEventListener('mousemove', handleHistogramHover);

  // 畫布互動（分隔線與浮水印拖曳）
  outputCanvas.addEventListener('mousedown', (e) => handlePointerDown(e.clientX, e.clientY));
  window.addEventListener('mousemove', (e) => handlePointerMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', handlePointerUp);

  outputCanvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && (state.isDraggingSplit || state.watermark.isDraggingWm)) {
      handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });
  window.addEventListener('touchend', handlePointerUp);

  // 濾鏡分類選擇
  document.getElementById('quickFilterGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.preset-btn');
    if (btn) selectFilterById(btn.dataset.filter);
  });

  // 臉部偵測參數
  document.getElementById('faceScale').addEventListener('input', (e) => {
    state.face.scaleFactor = parseFloat(e.target.value);
    document.getElementById('faceScaleVal').textContent = state.face.scaleFactor.toFixed(2);
    renderPipeline();
  });
  document.getElementById('faceNeighbors').addEventListener('input', (e) => {
    state.face.minNeighbors = parseInt(e.target.value, 10);
    document.getElementById('faceNeighborsVal').textContent = state.face.minNeighbors;
    renderPipeline();
  });
  document.getElementById('faceMinSize').addEventListener('input', (e) => {
    state.face.minSize = parseInt(e.target.value, 10);
    document.getElementById('faceMinSizeVal').textContent = `${state.face.minSize} px`;
    renderPipeline();
  });
  document.getElementById('faceMode').addEventListener('change', (e) => { state.face.mode = e.target.value; renderPipeline(); });
  document.getElementById('faceColor').addEventListener('input', (e) => { state.face.color = e.target.value; renderPipeline(); });
  document.getElementById('faceLineWidth').addEventListener('input', (e) => { state.face.lineWidth = parseInt(e.target.value, 10); renderPipeline(); });
  document.getElementById('faceShowLabel').addEventListener('change', (e) => { state.face.showLabel = e.target.checked; renderPipeline(); });

  // 基礎色彩微調
  ['Brightness', 'Contrast', 'Saturation'].forEach((prop) => {
    const key = prop.toLowerCase();
    document.getElementById('adj' + prop).addEventListener('input', (e) => {
      state.filter[key] = parseInt(e.target.value, 10);
      document.getElementById('adj' + prop + 'Val').textContent = state.filter[key];
      renderPipeline();
    });
  });

  // 顯式浮水印參數
  document.getElementById('wmType').addEventListener('change', (e) => { state.watermark.type = e.target.value; syncWatermarkVisibility(); renderWatermarkPreviewBox(); renderPipeline(); });
  document.getElementById('wmText').addEventListener('input', (e) => { state.watermark.text = e.target.value; renderWatermarkPreviewBox(); renderPipeline(); });
  document.getElementById('wmFontSize').addEventListener('input', (e) => {
    state.watermark.fontSize = parseInt(e.target.value, 10);
    document.getElementById('wmFontSizeVal').textContent = `${state.watermark.fontSize} px`;
    renderWatermarkPreviewBox();
    renderPipeline();
  });
  document.getElementById('wmColor').addEventListener('input', (e) => { state.watermark.color = e.target.value; renderWatermarkPreviewBox(); renderPipeline(); });
  document.getElementById('wmShadow').addEventListener('change', (e) => { state.watermark.shadow = e.target.checked; renderWatermarkPreviewBox(); renderPipeline(); });
  document.getElementById('wmLogoScale').addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    state.watermark.logoScale = pct / 100;
    document.getElementById('wmLogoScaleVal').textContent = `${pct}%`;
    renderWatermarkPreviewBox();
    renderPipeline();
  });
  document.getElementById('wmOpacity').addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    state.watermark.opacity = pct / 100;
    document.getElementById('wmOpacityVal').textContent = `${pct}%`;
    renderWatermarkPreviewBox();
    renderPipeline();
  });
  document.getElementById('wmRotate').addEventListener('input', (e) => {
    state.watermark.rotate = parseInt(e.target.value, 10);
    document.getElementById('wmRotateVal').textContent = `${state.watermark.rotate}°`;
    renderWatermarkPreviewBox();
    renderPipeline();
  });
  document.getElementById('wmLayout').addEventListener('change', (e) => { state.watermark.layout = e.target.value; syncWatermarkVisibility(); renderPipeline(); });
  document.getElementById('wmSnapEnable').addEventListener('change', (e) => { state.watermark.snapEnable = e.target.checked; renderPipeline(); });
  document.getElementById('wmGuidesEnable').addEventListener('change', (e) => { state.watermark.guidesEnable = e.target.checked; renderPipeline(); });

  document.getElementById('wmPosX').addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isFinite(val)) {
      state.watermark.x = Math.min(sourceCanvas.width, Math.max(0, val));
      renderPipeline();
    }
  });
  document.getElementById('wmPosY').addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isFinite(val)) {
      state.watermark.y = Math.min(sourceCanvas.height, Math.max(0, val));
      renderPipeline();
    }
  });

  document.getElementById('wmTileGap').addEventListener('input', (e) => {
    state.watermark.tileGap = parseInt(e.target.value, 10);
    document.getElementById('wmTileGapVal').textContent = `${state.watermark.tileGap} px`;
    renderPipeline();
  });

  // DCT 隱式浮水印參數
  document.getElementById('dctPayloadType').addEventListener('change', (e) => { state.watermark.dctPayloadType = e.target.value; syncWatermarkVisibility(); renderPipeline(); });
  document.getElementById('dctText').addEventListener('input', (e) => { state.watermark.dctText = e.target.value; renderPipeline(); });
  document.getElementById('dctAlpha').addEventListener('input', (e) => {
    state.watermark.dctAlpha = parseInt(e.target.value, 10);
    document.getElementById('dctAlphaVal').textContent = state.watermark.dctAlpha;
    renderPipeline();
  });
}

// --- 啟動初始化 ---
initPanelResizer();
initPipelineDrag();
initDelayedHints();
bindEvents();
initDefaultDctStamp();
renderPipelineControlUI();
renderWatermarkPreviewBox();
renderFilterControlsUI();
loadSample();
