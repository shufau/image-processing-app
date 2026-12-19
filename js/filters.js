// ==========================================
// 卷積核生成、OpenCV 濾鏡、JS 備援運算與濾鏡 UI
// ==========================================
function toggleFilterBrowserExpand() {
  const wrap = document.getElementById('filterBrowserWrap');
  const btn = document.getElementById('filterExpandBtn');
  const isExpanded = wrap.classList.toggle('expanded');
  btn.textContent = isExpanded ? '縮小檢視' : '展開更多';
  btn.setAttribute('aria-expanded', String(isExpanded));
}

function generatePresetKernel(type, size) {
  const n = size * size;
  const mid = Math.floor(size / 2);
  const mat = new Array(n).fill(0);

  if (type === 'box_blur') return new Array(n).fill(1);
  if (type === 'gaussian') {
    const row = [1];
    for (let i = 1; i < size; i++) {
      row.push(1);
      for (let j = i - 1; j > 0; j--) row[j] = row[j] + row[j - 1];
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) mat[r * size + c] = row[r] * row[c];
    }
    return mat;
  }
  if (type === 'sharpen') {
    if (size === 3) return [0, -1, 0, -1, 5, -1, 0, -1, 0];
    mat.fill(-1);
    mat[mid * size + mid] = n;
    return mat;
  }
  if (type === 'laplacian') {
    if (size === 3) return [0, 1, 0, 1, -4, 1, 0, 1, 0];
    mat.fill(-1);
    mat[mid * size + mid] = n - 1;
    return mat;
  }
  if (type === 'sobel_x') {
    if (size === 3) return [-1, 0, 1, -2, 0, 2, -1, 0, 1];
    for (let r = 0; r < size; r++) {
      const wy = size - Math.abs(r - mid);
      for (let c = 0; c < size; c++) mat[r * size + c] = (c - mid) * wy;
    }
    return mat;
  }
  if (type === 'sobel_y') {
    if (size === 3) return [-1, -2, -1, 0, 0, 0, 1, 2, 1];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const wx = size - Math.abs(c - mid);
        mat[r * size + c] = (r - mid) * wx;
      }
    }
    return mat;
  }
  if (type === 'emboss') {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const d = (r - mid) + (c - mid);
        mat[r * size + c] = d === 0 ? 1 : d;
      }
    }
    return mat;
  }
  if (type === 'edge_detect') {
    mat.fill(-1);
    mat[mid * size + mid] = n - 1;
    return mat;
  }
  mat[mid * size + mid] = 1;
  return mat;
}

function shouldAutoNormalize(type) {
  return type === 'gaussian' || type === 'box_blur';
}

function applySimpleStrengthToKernel() {
  const f = state.filter;
  const meta = FILTER_META[f.type];
  if (!meta || !meta.isKernel) return;
  if (f.type === 'custom_kernel') return;

  const s = f.simpleStrength;
  if (f.type === 'gaussian' || f.type === 'box_blur') {
    const targetSize = s <= 60 ? 3 : s <= 85 ? 5 : 7;
    f.kernelSize = targetSize;
    f.kernelMatrix = generatePresetKernel(f.type, targetSize);
    f.normalizeKernel = true;
  } else {
    const factor = Math.max(0.2, s / 50);
    const base = generatePresetKernel(f.type, f.kernelSize);
    const mid = Math.floor(f.kernelSize / 2) * f.kernelSize + Math.floor(f.kernelSize / 2);

    if (f.type === 'sharpen' || f.type === 'emboss') {
      f.kernelMatrix = base.map((v, i) => {
        const idVal = i === mid ? 1 : 0;
        return Number((idVal + (v - idVal) * factor).toFixed(2));
      });
    } else {
      f.kernelMatrix = base.map(v => Number((v * factor).toFixed(2)));
    }
    f.normalizeKernel = false;
  }
  renderKernelTableOnly();
}

function getEffectiveKernel() {
  const raw = state.filter.kernelMatrix;
  const sum = raw.reduce((a, b) => a + b, 0);
  let k = (state.filter.normalizeKernel && Math.abs(sum) > 1e-6) ? raw.map(v => v / sum) : [...raw];
  if (state.filter.type === 'custom_kernel') {
    const gain = Math.max(0.2, state.filter.simpleStrength / 50);
    k = k.map(v => v * gain);
  }
  return k;
}

function processImageFilter(updateMetaText = true) {
  const f = state.filter;
  const meta = FILTER_META[f.type] || FILTER_META.none;

  snapshotResultToTemp();
  resultCtx.save();
  resultCtx.filter = `brightness(${100 + f.brightness}%) contrast(${100 + f.contrast}%) saturate(${100 + f.saturation}%)`;
  resultCtx.drawImage(stageTempCanvas, 0, 0);
  resultCtx.restore();

  if (f.type === 'none') {
    if (updateMetaText) document.getElementById('metaSummary').textContent = '原圖 + 基礎色彩';
    return;
  }

  if (state.cvReady) {
    let src = null, dst = null, gray = null, kernelMat = null;
    try {
      src = cv.imread(resultCanvas);
      dst = new cv.Mat();

      if (meta.isKernel) {
        const kSize = f.kernelSize;
        const weights = getEffectiveKernel();
        kernelMat = cv.matFromArray(kSize, kSize, cv.CV_32F, weights);
        cv.filter2D(src, dst, cv.CV_8U, kernelMat);
      } else if (f.type === 'median') {
        cv.medianBlur(src, dst, f.medianSize);
      } else if (f.type === 'bilateral') {
        const rgb = new cv.Mat();
        cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
        const bi = new cv.Mat();
        cv.bilateralFilter(rgb, bi, 7, f.bilateralSigma, f.bilateralSigma);
        cv.cvtColor(bi, dst, cv.COLOR_RGB2RGBA);
        rgb.delete();
        bi.delete();
      } else if (f.type === 'canny') {
        cv.cvtColor(src, gray = new cv.Mat(), cv.COLOR_RGBA2GRAY);
        cv.GaussianBlur(gray, gray, new cv.Size(3, 3), 0);
        cv.Canny(gray, gray, f.cannyLow, f.cannyHigh, 3, false);
        cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
      } else if (f.type === 'morphology') {
        const M = cv.Mat.ones(f.morphSize, f.morphSize, cv.CV_8U);
        if (f.morphOp === 'erode') cv.erode(src, dst, M);
        else if (f.morphOp === 'dilate') cv.dilate(src, dst, M);
        else if (f.morphOp === 'open') cv.morphologyEx(src, dst, cv.MORPH_OPEN, M);
        else cv.morphologyEx(src, dst, cv.MORPH_CLOSE, M);
        M.delete();
      } else if (f.type === 'grayscale') {
        cv.cvtColor(src, gray = new cv.Mat(), cv.COLOR_RGBA2GRAY);
        cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
      } else if (f.type === 'threshold') {
        cv.cvtColor(src, gray = new cv.Mat(), cv.COLOR_RGBA2GRAY);
        cv.threshold(gray, gray, f.threshVal, 255, cv.THRESH_BINARY);
        cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
      } else if (f.type === 'invert') {
        cv.cvtColor(src, dst, cv.COLOR_RGBA2RGB);
        cv.bitwise_not(dst, dst);
        cv.cvtColor(dst, dst, cv.COLOR_RGB2RGBA);
      } else if (f.type === 'sepia') {
        cv.cvtColor(src, dst, cv.COLOR_RGBA2RGB);
        kernelMat = cv.matFromArray(3, 3, cv.CV_32F, [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]);
        cv.transform(dst, dst, kernelMat);
        cv.cvtColor(dst, dst, cv.COLOR_RGB2RGBA);
      }

      cv.imshow(resultCanvas, dst);
    } finally {
      if (src) src.delete();
      if (dst) dst.delete();
      if (gray) gray.delete();
      if (kernelMat) kernelMat.delete();
    }
  } else if (meta.isKernel) {
    applyJsConvolution(resultCtx, resultCanvas.width, resultCanvas.height, f.kernelSize, getEffectiveKernel());
  } else {
    if (updateMetaText) document.getElementById('metaSummary').textContent = `「${meta.short}」需要 OpenCV.js（尚未載入）`;
    return;
  }

  if (updateMetaText) {
    document.getElementById('metaSummary').textContent = `套用：${meta.short}`;
  }
}

function applyJsConvolution(ctx, w, h, kSize, weights) {
  const srcData = ctx.getImageData(0, 0, w, h);
  const outData = ctx.createImageData(w, h);
  const s = srcData.data;
  const d = outData.data;
  const half = Math.floor(kSize / 2);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let ky = 0; ky < kSize; ky++) {
        const sy = Math.min(h - 1, Math.max(0, y + ky - half));
        for (let kx = 0; kx < kSize; kx++) {
          const sx = Math.min(w - 1, Math.max(0, x + kx - half));
          const wt = weights[ky * kSize + kx];
          const p = (sy * w + sx) * 4;
          r += s[p] * wt;
          g += s[p + 1] * wt;
          b += s[p + 2] * wt;
        }
      }
      const idx = (y * w + x) * 4;
      d[idx] = Math.min(255, Math.max(0, Math.round(r)));
      d[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      d[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      d[idx + 3] = s[idx + 3];
    }
  }
  ctx.putImageData(outData, 0, 0);
}

function selectFilterById(type) {
  if (!FILTER_META[type]) return;
  state.filter.type = type;

  document.querySelectorAll('#quickFilterGrid .preset-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.filter === type);
  });

  const meta = FILTER_META[type];
  document.getElementById('currentAlgoTag').textContent = meta.short;
  document.getElementById('filterAlgoHintText').textContent = meta.desc;

  if (meta.isKernel) {
    state.filter.kernelMatrix = generatePresetKernel(type, state.filter.kernelSize);
    state.filter.normalizeKernel = shouldAutoNormalize(type);
    applySimpleStrengthToKernel();
  }

  renderFilterControlsUI();
  renderPipeline();
}

function renderFilterControlsUI() {
  const f = state.filter;
  const meta = FILTER_META[f.type] || FILTER_META.none;
  const simpleBody = document.getElementById('simpleFilterBody');
  const kernelAcc = document.getElementById('kernelEditorAccordion');
  const nonKernelNotice = document.getElementById('nonKernelNotice');

  if (meta.isKernel) {
    kernelAcc.style.display = 'block';
    nonKernelNotice.style.display = 'none';
    const label = meta.simpleLabel || '濾波效果強度';
    simpleBody.innerHTML = `
      <div class="control-group">
        <div class="control-row">
          <label for="simpleKernelSlider">${label}</label>
          <span class="val-tag" id="simpleKernelVal">${f.simpleStrength}%</span>
        </div>
        <input type="range" id="simpleKernelSlider" min="10" max="100" step="5" value="${f.simpleStrength}" />
      </div>`;
    document.getElementById('simpleKernelSlider').addEventListener('input', (e) => {
      f.simpleStrength = parseInt(e.target.value, 10);
      document.getElementById('simpleKernelVal').textContent = `${f.simpleStrength}%`;
      applySimpleStrengthToKernel();
      renderPipeline();
    });
    renderKernelTableOnly();
  } else {
    kernelAcc.style.display = 'none';
    nonKernelNotice.style.display = 'block';
    nonKernelNotice.innerHTML = `<strong>為什麼沒有進階卷積核編輯？</strong><br>${escapeHtml(meta.noKernelReason || '此濾鏡並非線性空間卷積運算，因此不提供卷積核矩陣編輯。')}`;
    buildNonKernelSimpleUI(simpleBody);
  }
}

function parseKernelCellInput(rawStr) {
  const s = String(rawStr).trim();
  if (!s) return NaN;
  if (/^[+-]?\d+(\.\d+)?\/[+-]?\d+(\.\d+)?$/.test(s)) {
    const [num, den] = s.split('/').map(Number);
    if (den === 0) return NaN;
    return num / den;
  }
  return Number(s);
}

function renderKernelTableOnly() {
  const f = state.filter;
  const size = f.kernelSize;
  document.getElementById('kernelSizeSelect').value = String(size);

  const grid = document.getElementById('kernelMatrixGrid');
  grid.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
  grid.innerHTML = '';

  f.kernelMatrix.forEach((val, idx) => {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'kernel-cell';
    inp.value = Number.isInteger(val) ? String(val) : Number(val.toFixed(4)).toString();

    inp.addEventListener('change', () => {
      const parsed = parseKernelCellInput(inp.value);
      if (!Number.isFinite(parsed)) {
        inp.classList.add('invalid');
        inp.value = String(f.kernelMatrix[idx]);
        setTimeout(() => inp.classList.remove('invalid'), 800);
        return;
      }
      const clamped = Math.min(100, Math.max(-100, parsed));
      f.kernelMatrix[idx] = clamped;
      inp.value = Number.isInteger(clamped) ? String(clamped) : Number(clamped.toFixed(4)).toString();
      updateKernelSumLabel();
      renderPipeline();
    });

    grid.appendChild(inp);
  });

  updateKernelSumLabel();
}

function updateKernelSumLabel() {
  const rawSum = state.filter.kernelMatrix.reduce((a, b) => a + b, 0);
  const normNote = (state.filter.normalizeKernel && Math.abs(rawSum) > 1e-6) ? ' (已正規化)' : '';
  document.getElementById('kernelSumInfo').textContent = `權重總和 Σ = ${rawSum.toFixed(2)}${normNote}`;
}

function onKernelSizeChange(newSizeStr) {
  const size = parseInt(newSizeStr, 10);
  if (![3, 5, 7].includes(size)) return;
  state.filter.kernelSize = size;
  state.filter.kernelMatrix = generatePresetKernel(state.filter.type, size);
  renderKernelTableOnly();
  renderPipeline();
}

function normalizeKernelValues() {
  const sum = state.filter.kernelMatrix.reduce((a, b) => a + b, 0);
  if (Math.abs(sum) < 1e-6) {
    alert('目前卷積核權重總和為 0，無法正規化。');
    return;
  }
  state.filter.kernelMatrix = state.filter.kernelMatrix.map(v => v / sum);
  state.filter.normalizeKernel = false;
  renderKernelTableOnly();
  renderPipeline();
}

function resetKernelToPreset() {
  state.filter.kernelMatrix = generatePresetKernel(state.filter.type, state.filter.kernelSize);
  state.filter.normalizeKernel = shouldAutoNormalize(state.filter.type);
  renderKernelTableOnly();
  renderPipeline();
}

function buildNonKernelSimpleUI(container) {
  const f = state.filter;
  if (f.type === 'median') {
    container.innerHTML = `
      <div class="control-group">
        <div class="control-row">
          <label for="medianSize">去噪強度 (視窗尺寸)</label>
          <span class="val-tag" id="medianSizeVal">${f.medianSize}×${f.medianSize}</span>
        </div>
        <input type="range" id="medianSize" min="3" max="15" step="2" value="${f.medianSize}" />
      </div>`;
    document.getElementById('medianSize').addEventListener('input', (e) => {
      f.medianSize = parseInt(e.target.value, 10);
      document.getElementById('medianSizeVal').textContent = `${f.medianSize}×${f.medianSize}`;
      renderPipeline();
    });
  } else if (f.type === 'bilateral') {
    container.innerHTML = `
      <div class="control-group">
        <div class="control-row">
          <label for="bilateralSigma">磨皮平滑強度</label>
          <span class="val-tag" id="bilateralSigmaVal">${f.bilateralSigma}</span>
        </div>
        <input type="range" id="bilateralSigma" min="10" max="150" step="5" value="${f.bilateralSigma}" />
      </div>`;
    document.getElementById('bilateralSigma').addEventListener('input', (e) => {
      f.bilateralSigma = parseInt(e.target.value, 10);
      document.getElementById('bilateralSigmaVal').textContent = f.bilateralSigma;
      renderPipeline();
    });
  } else if (f.type === 'canny') {
    container.innerHTML = `
      <div class="control-group" style="margin-bottom: 6px;">
        <div class="control-row">
          <label for="cannyLow">線條靈敏度 (低閾值)</label>
          <span class="val-tag" id="cannyLowVal">${f.cannyLow}</span>
        </div>
        <input type="range" id="cannyLow" min="10" max="200" step="5" value="${f.cannyLow}" />
      </div>
      <div class="control-group">
        <div class="control-row">
          <label for="cannyHigh">強邊緣門檻 (高閾值)</label>
          <span class="val-tag" id="cannyHighVal">${f.cannyHigh}</span>
        </div>
        <input type="range" id="cannyHigh" min="50" max="300" step="5" value="${f.cannyHigh}" />
      </div>`;
    document.getElementById('cannyLow').addEventListener('input', (e) => {
      f.cannyLow = parseInt(e.target.value, 10);
      document.getElementById('cannyLowVal').textContent = f.cannyLow;
      renderPipeline();
    });
    document.getElementById('cannyHigh').addEventListener('input', (e) => {
      f.cannyHigh = parseInt(e.target.value, 10);
      document.getElementById('cannyHighVal').textContent = f.cannyHigh;
      renderPipeline();
    });
  } else if (f.type === 'morphology') {
    container.innerHTML = `
      <div class="control-group" style="margin-bottom: 6px;">
        <label for="morphOp" style="font-size: 0.8rem;">形態學操作類型</label>
        <select id="morphOp">
          <option value="erode" ${f.morphOp === 'erode' ? 'selected' : ''}>侵蝕 (Erode)</option>
          <option value="dilate" ${f.morphOp === 'dilate' ? 'selected' : ''}>膨脹 (Dilate)</option>
          <option value="open" ${f.morphOp === 'open' ? 'selected' : ''}>開運算 (去雜點)</option>
          <option value="close" ${f.morphOp === 'close' ? 'selected' : ''}>閉運算 (補孔洞)</option>
        </select>
      </div>
      <div class="control-group">
        <div class="control-row">
          <label for="morphSize">作用範圍尺寸</label>
          <span class="val-tag" id="morphSizeVal">${f.morphSize}×${f.morphSize}</span>
        </div>
        <input type="range" id="morphSize" min="3" max="15" step="2" value="${f.morphSize}" />
      </div>`;
    document.getElementById('morphOp').addEventListener('change', (e) => { f.morphOp = e.target.value; renderPipeline(); });
    document.getElementById('morphSize').addEventListener('input', (e) => {
      f.morphSize = parseInt(e.target.value, 10);
      document.getElementById('morphSizeVal').textContent = `${f.morphSize}×${f.morphSize}`;
      renderPipeline();
    });
  } else if (f.type === 'threshold') {
    container.innerHTML = `
      <div class="control-group">
        <div class="control-row">
          <label for="threshVal">黑白分割門檻 (0–255)</label>
          <span class="val-tag" id="threshValTag">${f.threshVal}</span>
        </div>
        <input type="range" id="threshVal" min="0" max="255" step="1" value="${f.threshVal}" />
      </div>`;
    document.getElementById('threshVal').addEventListener('input', (e) => {
      f.threshVal = parseInt(e.target.value, 10);
      document.getElementById('threshValTag').textContent = f.threshVal;
      renderPipeline();
    });
  } else {
    container.innerHTML = `<div style="font-size: 0.77rem; color: var(--text-muted);">此效果無需額外濾波參數，可直接檢視結果或展開下方基礎色彩微調。</div>`;
  }
}
