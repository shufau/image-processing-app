// ==========================================
// 側邊欄、歷史紀錄、管線 UI/拖曳排序、下載與 Python 程式碼生成
// ==========================================
let pipelineListHtml = '';

// --- 多階段功能串接控制邏輯 ---
function togglePipelineChain(enabled) {
  state.pipeline.enabled = enabled;
  if (enabled && state.pipeline.stages.watermark) {
    state.watermark.applied = true;
  }
  renderPipelineControlUI();
  renderWatermarkPreviewBox();
  renderPipeline();
}

function togglePipelineStage(stageKey, isChecked) {
  state.pipeline.stages[stageKey] = isChecked;
  if (stageKey === 'watermark') {
    state.watermark.applied = isChecked;
    renderWatermarkPreviewBox();
  }
  renderPipelineControlUI();
  renderPipeline();
}

function movePipelineStage(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= state.pipeline.order.length) return;
  const arr = state.pipeline.order;
  [arr[index], arr[target]] = [arr[target], arr[index]];
  renderPipelineControlUI();
  renderPipeline();
}

function getStageBriefSummary(key) {
  if (key === 'filter') {
    const meta = FILTER_META[state.filter.type];
    return meta ? meta.short : '原圖';
  }
  if (key === 'face') {
    const modeMap = { box: '方框標記', blur: '高斯模糊遮蔽', mosaic: '像素馬賽克' };
    return modeMap[state.face.mode] || '方框標記';
  }
  if (key === 'watermark') {
    return state.watermark.mode === 'dct'
      ? `DCT 隱式 (α=${state.watermark.dctAlpha})`
      : (state.watermark.layout === 'tiled' ? '顯式平鋪' : '顯式單點');
  }
  return '';
}

function togglePipelineCollapse() {
  state.pipeline.collapsed = !state.pipeline.collapsed;
  renderPipelineControlUI();
}

function renderPipelineControlUI() {
  const bar = document.getElementById('pipelineBar');
  const pill = document.getElementById('pipelineStatusPill');
  const listEl = document.getElementById('pipelineStagesList');
  const collapseBtn = document.getElementById('pipelineCollapseBtn');
  const titleMap = { filter: '卷積濾鏡', face: '臉部偵測', watermark: '浮水印' };

  document.getElementById('pipelineChainToggle').checked = state.pipeline.enabled;
  bar.classList.toggle('active', state.pipeline.enabled);
  bar.classList.toggle('collapsed', state.pipeline.collapsed);
  collapseBtn.textContent = state.pipeline.collapsed ? '展開' : '收合';
  collapseBtn.setAttribute('aria-expanded', String(!state.pipeline.collapsed));

  const activeStages = state.pipeline.order.filter(k => state.pipeline.stages[k]);
  pill.textContent = state.pipeline.enabled ? `已串接 ${activeStages.length} 項功能` : '單一分頁模式';
  document.getElementById('pipelineCollapsedSummary').textContent =
    activeStages.map(k => titleMap[k]).join(' → ') || '尚未啟用任何步驟';

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('chain-on', state.pipeline.enabled && state.pipeline.stages[btn.dataset.tab]);
  });

  let step = 0;
  const html = state.pipeline.order.map((key, idx) => {
    const on = state.pipeline.stages[key];
    if (on) step++;
    return `
      <div class="pipeline-stage-row ${on ? 'enabled' : 'disabled'}" data-key="${key}">
        <span class="drag-handle" tabindex="0" role="button" data-index="${idx}"
              aria-label="拖曳排序，或按上下方向鍵" title="拖曳調整順序">⋮⋮</span>
        <div class="stage-left-info" onclick="switchTab('${key}')" title="點擊切換至此功能調整參數">
          <span class="stage-step-num">${on ? step : '—'}</span>
          <span class="stage-name-text">${titleMap[key]}</span>
          <span class="stage-sub-tag">· ${escapeHtml(getStageBriefSummary(key))}</span>
        </div>
        <div class="stage-actions">
          <label class="switch-label" title="開啟或關閉此步驟">
            <input type="checkbox" class="switch-input" ${on ? 'checked' : ''} onchange="togglePipelineStage('${key}', this.checked)" />
            <span class="switch-track sm"></span>
          </label>
        </div>
      </div>`;
  }).join('');

  if (html !== pipelineListHtml) {
    listEl.innerHTML = html;
    pipelineListHtml = html;
  }
}

// 管線拖曳排序（支援滑鼠、觸控與手把鍵盤上下鍵）
function initPipelineDrag() {
  const listEl = document.getElementById('pipelineStagesList');
  let row = null;
  const rows = () => [...listEl.querySelectorAll('.pipeline-stage-row')];

  const renumber = () => {
    let n = 0;
    rows().forEach(r => {
      r.querySelector('.stage-step-num').textContent = r.classList.contains('enabled') ? ++n : '—';
    });
  };

  listEl.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || e.button > 0) return;
    e.preventDefault();
    row = handle.closest('.pipeline-stage-row');
    row.classList.add('dragging');
    listEl.setPointerCapture(e.pointerId);
  });

  listEl.addEventListener('pointermove', (e) => {
    if (!row) return;
    const next = rows().filter(r => r !== row).find(r => {
      const b = r.getBoundingClientRect();
      return e.clientY < b.top + b.height / 2;
    });
    if (next) {
      if (row.nextElementSibling !== next) listEl.insertBefore(row, next);
    } else if (listEl.lastElementChild !== row) {
      listEl.appendChild(row);
    }
    renumber();
  });

  const finish = () => {
    if (!row) return;
    row.classList.remove('dragging');
    row = null;
    const newOrder = rows().map(r => r.dataset.key);
    if (newOrder.join() !== state.pipeline.order.join()) {
      state.pipeline.order = newOrder;
      pipelineListHtml = '';
      renderPipelineControlUI();
      renderPipeline();
    }
  };
  listEl.addEventListener('pointerup', finish);
  listEl.addEventListener('pointercancel', finish);

  listEl.addEventListener('keydown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const delta = e.key === 'ArrowUp' ? -1 : 1;
    const target = Math.min(2, Math.max(0, Number(handle.dataset.index) + delta));
    movePipelineStage(Number(handle.dataset.index), delta);
    const newHandle = listEl.querySelectorAll('.drag-handle')[target];
    if (newHandle) newHandle.focus();
  });
}

// --- 延遲懸浮提示系統 ---
function initDelayedHints() {
  document.querySelectorAll('[data-hint-group]').forEach(group => {
    if (group.dataset.hintBound) return;
    group.dataset.hintBound = '1';
    const trigger = group.querySelector('.hint-trigger');
    const hintBox = group.querySelector('.collapsible-hint');
    if (!trigger || !hintBox) return;

    let showTimer = null;
    let hideTimer = null;

    const scheduleShow = () => {
      clearTimeout(hideTimer);
      showTimer = setTimeout(() => {
        hintBox.classList.add('visible');
        trigger.classList.add('active');
      }, 420);
    };

    const scheduleHide = () => {
      clearTimeout(showTimer);
      hideTimer = setTimeout(() => {
        hintBox.classList.remove('visible');
        trigger.classList.remove('active');
      }, 260);
    };

    trigger.addEventListener('mouseenter', scheduleShow);
    trigger.addEventListener('mouseleave', scheduleHide);
    hintBox.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    hintBox.addEventListener('mouseleave', scheduleHide);
    trigger.addEventListener('focus', scheduleShow);
    trigger.addEventListener('blur', scheduleHide);
  });
}

// --- 右側操作區塊寬度可拖曳調整 ---
function initPanelResizer() {
  const resizer = document.getElementById('panelResizer');
  const controlCol = document.getElementById('controlColumn');
  const splitArea = document.getElementById('mainSplitArea');
  let dragging = false;

  resizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    dragging = true;
    resizer.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
  });

  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const rect = splitArea.getBoundingClientRect();
    const newCtrlWidth = rect.right - e.clientX - 7;
    const maxAllowed = Math.max(360, rect.width - 360);
    const clamped = Math.min(maxAllowed, Math.max(310, newCtrlWidth));
    controlCol.style.width = `${Math.round(clamped)}px`;
  });

  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove('dragging');
    document.body.style.cursor = '';
  });
}

// --- 側邊欄與折疊元件 ---
function toggleSidebar() {
  document.body.classList.toggle('sidebar-collapsed');
}

function toggleThemeAccordion() {
  const box = document.getElementById('themeAccordion');
  box.classList.toggle('open');
  document.getElementById('themeAccordionArrow').textContent = box.classList.contains('open') ? '收合' : '展開';
}

function toggleSubAccordion(id) {
  const box = document.getElementById(id);
  box.classList.toggle('open');
  const arrow = box.querySelector('.acc-arrow');
  if (arrow) arrow.textContent = box.classList.contains('open') ? '收合' : '展開';
}

function togglePythonCode() {
  const card = document.getElementById('pythonCodeCard');
  card.classList.toggle('open');
  document.getElementById('codeToggleArrow').textContent = card.classList.contains('open') ? '收合' : '展開';
}

// --- 雙歷史紀錄 ---
function switchHistoryListType(type) {
  state.historyViewType = type;
  document.getElementById('histTabSource').classList.toggle('active', type === 'source');
  document.getElementById('histTabResult').classList.toggle('active', type === 'result');
  renderHistoryList();
}

function addSourceHistory(name, width, height, dataUrl) {
  const id = 'src_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const timeStr = new Date().toTimeString().slice(0, 5);
  state.sourceHistory.unshift({ id, name, width, height, time: timeStr, dataUrl, kind: 'source' });
  if (state.sourceHistory.length > 20) state.sourceHistory.pop();
  state.activeHistoryId = id;
  renderHistoryList();
}

function saveCurrentResultToHistory(customLabel) {
  if (!resultCanvas.width || !resultCanvas.height) return;
  const id = 'res_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const timeStr = new Date().toTimeString().slice(0, 5);
  const label = customLabel || document.getElementById('metaSummary').textContent || '處理結果';
  const dataUrl = resultCanvas.toDataURL('image/png');
  state.resultHistory.unshift({
    id,
    name: label,
    width: resultCanvas.width,
    height: resultCanvas.height,
    time: timeStr,
    dataUrl,
    kind: 'result'
  });
  if (state.resultHistory.length > 25) state.resultHistory.pop();
  renderHistoryList();
}

function renderHistoryList() {
  document.getElementById('srcHistCount').textContent = state.sourceHistory.length;
  document.getElementById('resHistCount').textContent = state.resultHistory.length;

  const list = state.historyViewType === 'source' ? state.sourceHistory : state.resultHistory;
  const container = document.getElementById('historyList');

  if (list.length === 0) {
    const emptyMsg = state.historyViewType === 'source'
      ? '尚無原始圖片紀錄'
      : '尚無結果圖片紀錄（可點擊「存結果」或套用處理後自動記錄）';
    container.innerHTML = `<div class="info-box" style="text-align: center;">${emptyMsg}</div>`;
    return;
  }

  container.innerHTML = list.map(item => `
    <div class="history-item ${item.id === state.activeHistoryId ? 'active' : ''}" onclick="selectHistoryItem('${item.kind}', '${item.id}')">
      <img class="history-thumb" src="${item.dataUrl}" alt="${escapeHtml(item.name)}" />
      <div class="history-meta">
        <div class="history-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
        <div class="history-sub">${item.width}×${item.height} · ${item.time}</div>
      </div>
      <button type="button" class="ghost-sm" title="刪除" onclick="deleteHistoryItem(event, '${item.kind}', '${item.id}')">刪除</button>
    </div>
  `).join('');
}

function selectHistoryItem(kind, id) {
  if (state.webcamActive) stopWebcam();
  const list = kind === 'source' ? state.sourceHistory : state.resultHistory;
  const item = list.find(h => h.id === id);
  if (!item) return;

  const img = new Image();
  img.onload = () => {
    sourceCanvas.width = img.naturalWidth;
    sourceCanvas.height = img.naturalHeight;
    sourceCtx.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
    sourceCtx.drawImage(img, 0, 0);
    state.fileName = kind === 'source' ? item.name : `result_${item.time.replace(':', '')}.png`;
    state.activeHistoryId = item.id;
    centerWatermarkDefault();
    updateMetadata();
    renderHistoryList();
    renderPipeline();
  };
  img.src = item.dataUrl;
}

function deleteHistoryItem(event, kind, id) {
  event.stopPropagation();
  if (kind === 'source') {
    state.sourceHistory = state.sourceHistory.filter(h => h.id !== id);
  } else {
    state.resultHistory = state.resultHistory.filter(h => h.id !== id);
  }
  if (state.activeHistoryId === id) state.activeHistoryId = null;
  renderHistoryList();
}

function clearActiveHistory() {
  if (state.historyViewType === 'source') state.sourceHistory = [];
  else state.resultHistory = [];
  state.activeHistoryId = null;
  renderHistoryList();
}

// --- 頁籤、檢視模式與下載 ---
function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-content').forEach(panel => {
    panel.classList.toggle('active', panel.id === 'tab-' + tabName);
  });
  if (state.viewMode === 'dct_decode' && tabName !== 'watermark') {
    setViewMode('result');
    return;
  }
  if (tabName === 'watermark') renderWatermarkPreviewBox();
  renderPipeline();
}

function switchWatermarkMode(wmMode) {
  state.watermark.mode = wmMode;
  document.querySelectorAll('.sub-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.wmmode === wmMode);
  });
  document.getElementById('wmVisiblePanel').style.display = wmMode === 'visible' ? 'flex' : 'none';
  document.getElementById('wmDctPanel').style.display = wmMode === 'dct' ? 'flex' : 'none';
  renderWatermarkPreviewBox();
  renderPipeline();
}

function setViewMode(mode) {
  state.viewMode = mode;
  if (!Number.isFinite(state.splitRatio)) state.splitRatio = 0.5;
  document.getElementById('viewResultBtn').classList.toggle('active', mode === 'result');
  document.getElementById('viewOriginalBtn').classList.toggle('active', mode === 'original');
  document.getElementById('viewSideBySideBtn').classList.toggle('active', mode === 'sidebyside');
  document.getElementById('viewSplitBtn').classList.toggle('active', mode === 'split');
  document.getElementById('viewDctDecodeBtn').classList.toggle('active', mode === 'dct_decode');
  renderPipeline();
}

function downloadCanvasObject(canvasObj, suffix) {
  if (!canvasObj || !canvasObj.width) return;
  const link = document.createElement('a');
  const baseName = state.fileName.replace(/\.[^/.]+$/, '');
  link.download = `${baseName}_${suffix}.png`;
  link.href = canvasObj.toDataURL('image/png');
  link.click();
}

function downloadCanvasById(canvasId, suffix) {
  downloadCanvasObject(document.getElementById(canvasId), suffix);
}

function downloadSingleCanvas() {
  if (state.viewMode === 'original') {
    downloadCanvasObject(sourceCanvas, 'original');
  } else if (state.viewMode === 'split') {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const ratio = Number.isFinite(state.splitRatio) ? state.splitRatio : 0.5;
    const splitX = Math.round(w * ratio);

    const cleanSplitCanvas = document.createElement('canvas');
    cleanSplitCanvas.width = w;
    cleanSplitCanvas.height = h;
    const ctx = cleanSplitCanvas.getContext('2d');

    ctx.drawImage(resultCanvas, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    ctx.drawImage(sourceCanvas, 0, 0);
    ctx.restore();

    downloadCanvasObject(cleanSplitCanvas, 'split_compare');
  } else {
    const suffix = state.pipeline.enabled ? 'pipeline_result' : `${state.activeTab}_result`;
    downloadCanvasObject(resultCanvas, suffix);
  }
}

function downloadChannelCanvas(chIdx) {
  const space = document.getElementById('histColorSpace').value;
  const names = space === 'RGB' ? ['R', 'G', 'B'] : space === 'YUV' ? ['Y', 'U', 'V'] : ['H', 'S', 'V'];
  downloadCanvasById(`channelCanvas${chIdx}`, `${space}_${names[chIdx]}`);
}

function updateMetadata() {
  document.getElementById('metaName').textContent = state.fileName;
  document.getElementById('metaSize').textContent = `${sourceCanvas.width} × ${sourceCanvas.height} px`;
}

// --- 重設目前頁籤 ---
function resetCurrentTab() {
  if (state.activeTab === 'face') {
    state.face = { scaleFactor: 1.10, minNeighbors: 4, minSize: 30, mode: 'box', color: '#22c55e', lineWidth: 3, showLabel: true, lastBoxes: [] };
    document.getElementById('faceScale').value = 1.10;
    document.getElementById('faceScaleVal').textContent = '1.10';
    document.getElementById('faceNeighbors').value = 4;
    document.getElementById('faceNeighborsVal').textContent = '4';
    document.getElementById('faceMinSize').value = 30;
    document.getElementById('faceMinSizeVal').textContent = '30 px';
    document.getElementById('faceMode').value = 'box';
    document.getElementById('faceColor').value = '#22c55e';
    document.getElementById('faceLineWidth').value = 3;
    document.getElementById('faceShowLabel').checked = true;
  } else if (state.activeTab === 'filter') {
    state.filter = {
      type: 'gaussian', simpleStrength: 50, kernelSize: 3, kernelMatrix: [1, 2, 1, 2, 4, 2, 1, 2, 1], normalizeKernel: true,
      medianSize: 5, bilateralSigma: 60, cannyLow: 60, cannyHigh: 150, morphOp: 'erode', morphSize: 5,
      threshVal: 128, brightness: 0, contrast: 0, saturation: 0
    };
    ['Brightness', 'Contrast', 'Saturation'].forEach(p => {
      document.getElementById('adj' + p).value = 0;
      document.getElementById('adj' + p + 'Val').textContent = '0';
    });
    selectFilterById('gaussian');
    return;
  } else if (state.activeTab === 'watermark') {
    state.watermark.applied = false;
    state.watermark.type = 'text';
    state.watermark.text = '© 影像處理實驗室';
    state.watermark.fontSize = 32;
    state.watermark.color = '#ffffff';
    state.watermark.shadow = true;
    state.watermark.opacity = 0.80;
    state.watermark.rotate = 0;
    state.watermark.layout = 'single';
    state.watermark.dctPayloadType = 'text';
    state.watermark.dctText = '© 影像處理實驗室 2026';
    state.watermark.dctAlpha = 28;
    Object.assign(state.watermark, { tileGap: 180, logoScale: 0.18, logoImg: null, snapEnable: true, guidesEnable: true });
    document.getElementById('wmTileGap').value = 180;   document.getElementById('wmTileGapVal').textContent = '180 px';
    document.getElementById('wmLogoScale').value = 18;  document.getElementById('wmLogoScaleVal').textContent = '18%';
    document.getElementById('wmSnapEnable').checked = true;
    document.getElementById('wmGuidesEnable').checked = true;
    document.getElementById('wmType').value = 'text';
    document.getElementById('wmText').value = '© 影像處理實驗室';
    document.getElementById('wmFontSize').value = 32;
    document.getElementById('wmFontSizeVal').textContent = '32 px';
    document.getElementById('wmColor').value = '#ffffff';
    document.getElementById('wmShadow').checked = true;
    document.getElementById('wmOpacity').value = 80;
    document.getElementById('wmOpacityVal').textContent = '80%';
    document.getElementById('wmRotate').value = 0;
    document.getElementById('wmRotateVal').textContent = '0°';
    document.getElementById('wmLayout').value = 'single';
    document.getElementById('dctPayloadType').value = 'text';
    document.getElementById('dctText').value = '© 影像處理實驗室 2026';
    document.getElementById('dctAlpha').value = 28;
    document.getElementById('dctAlphaVal').textContent = '28';
    centerWatermarkDefault();
    initDefaultDctStamp();
    syncWatermarkVisibility();
    renderWatermarkPreviewBox();
  }
  renderPipeline();
}

// --- 同步生成 Python OpenCV 程式碼（支援串接輸出） ---
function generateStagePythonSnippet(stageKey) {
  if (stageKey === 'face') {
    const f = state.face;
    return `# 步驟：Haar Cascade 臉部偵測
face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)
gray = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
faces = face_cascade.detectMultiScale(
    gray, scaleFactor=${f.scaleFactor.toFixed(2)}, minNeighbors=${f.minNeighbors}, minSize=(${f.minSize}, ${f.minSize})
)
for (x, y, w, h) in faces:
    cv2.rectangle(img, (x, y), (x + w, y + h), (34, 197, 94), ${f.lineWidth})`;
  }
  if (stageKey === 'filter') {
    const f = state.filter;
    const meta = FILTER_META[f.type];
    if (meta && meta.isKernel) {
      const weights = getEffectiveKernel().map(v => Number(v.toFixed(4)));
      const rows = [];
      for (let r = 0; r < f.kernelSize; r++) {
        rows.push('    [' + weights.slice(r * f.kernelSize, (r + 1) * f.kernelSize).join(', ') + ']');
      }
      return `# 步驟：2D 卷積濾波 (${meta.short})
kernel = np.array([
${rows.join(',\n')}
], dtype=np.float32)
img = cv2.filter2D(img, -1, kernel)`;
    }
    if (f.type === 'median') {
      return `# 步驟：中值濾波\nimg = cv2.medianBlur(img, ${f.medianSize})`;
    }
    if (f.type === 'bilateral') {
      return `# 步驟：雙邊濾波\nimg = cv2.bilateralFilter(img, 7, ${f.bilateralSigma}, ${f.bilateralSigma})`;
    }
    if (f.type === 'canny') {
      return `# 步驟：Canny 雙閾值邊緣偵測\ngray = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (3, 3), 0)\nimg = cv2.cvtColor(cv2.Canny(gray, ${f.cannyLow}, ${f.cannyHigh}), cv2.COLOR_GRAY2BGR)`;
    }
    if (f.type === 'morphology') {
      const opCode = f.morphOp === 'erode'
        ? `cv2.erode(img, morph_k)`
        : f.morphOp === 'dilate'
          ? `cv2.dilate(img, morph_k)`
          : f.morphOp === 'open'
            ? `cv2.morphologyEx(img, cv2.MORPH_OPEN, morph_k)`
            : `cv2.morphologyEx(img, cv2.MORPH_CLOSE, morph_k)`;
      return `# 步驟：形態學運算 (${f.morphOp})\nmorph_k = np.ones((${f.morphSize}, ${f.morphSize}), np.uint8)\nimg = ${opCode}`;
    }
    if (f.type === 'grayscale') {
      return `# 步驟：灰階轉換\nimg = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)`;
    }
    if (f.type === 'threshold') {
      return `# 步驟：全域二值化\n_, img = cv2.threshold(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), ${f.threshVal}, 255, cv2.THRESH_BINARY)\nimg = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)`;
    }
    if (f.type === 'invert') {
      return `# 步驟：負片反相\nimg = cv2.bitwise_not(img)`;
    }
    if (f.type === 'sepia') {
      return `# 步驟：復古懷舊 (BGR 色彩矩陣)\nsepia_k = np.array([\n    [0.131, 0.534, 0.272],\n    [0.168, 0.686, 0.349],\n    [0.189, 0.769, 0.393]\n], dtype=np.float32)\nimg = np.clip(cv2.transform(img, sepia_k), 0, 255).astype(np.uint8)`;
    }
    return `# 步驟：原圖（僅保留基礎色彩調整）`;
  }
  if (state.watermark.mode === 'dct') {
    return `# 步驟：8x8 DCT 頻域隱式浮水印 (alpha=${state.watermark.dctAlpha})
ycrcb = cv2.cvtColor(img, cv2.COLOR_BGR2YCrCb).astype(np.float32)
Y = ycrcb[:, :, 0]
for y in range(0, Y.shape[0] - 7, 8):
    for x in range(0, Y.shape[1] - 7, 8):
        blk = cv2.dct(Y[y:y+8, x:x+8])
        Y[y:y+8, x:x+8] = cv2.idct(blk)
img = cv2.cvtColor(np.clip(ycrcb, 0, 255).astype(np.uint8), cv2.COLOR_YCrCb2BGR)`;
  }
  const wm = state.watermark;
  return `# 步驟：顯式文字浮水印疊加
overlay = img.copy()
cv2.putText(
    overlay, "${wm.text.replace(/"/g, '\\"')}",
    (${Math.round(wm.x)}, ${Math.round(wm.y)}),
    cv2.FONT_HERSHEY_SIMPLEX, ${(wm.fontSize / 32).toFixed(2)}, (255, 255, 255), 2, cv2.LINE_AA
)
img = cv2.addWeighted(overlay, ${wm.opacity.toFixed(2)}, img, ${(1 - wm.opacity).toFixed(2)}, 0)`;
}

function updatePythonCode() {
  const codeEl = document.getElementById('pythonCodeBlock');
  const fname = state.fileName;

  if (state.pipeline.enabled) {
    const activeStages = state.pipeline.order.filter(k => state.pipeline.stages[k]);
    const snippets = activeStages.map(k => generateStagePythonSnippet(k)).join('\n\n');
    codeEl.textContent =
`import cv2
import numpy as np

img = cv2.imread("${fname}")

${snippets || '# 尚未啟用任何串接步驟'}

cv2.imwrite("pipeline_output.png", img)`;
    return;
  }

  codeEl.textContent =
`import cv2
import numpy as np

img = cv2.imread("${fname}")

${generateStagePythonSnippet(state.activeTab)}

cv2.imwrite("output.png", img)`;
}

function copyPythonCode(event) {
  event.stopPropagation();
  const text = document.getElementById('pythonCodeBlock').textContent;
  navigator.clipboard.writeText(text).then(() => {
    const btn = document.getElementById('copyCodeBtn');
    btn.textContent = '已複製';
    setTimeout(() => { btn.textContent = '複製'; }, 1500);
  });
}
