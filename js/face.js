// ==========================================
// Haar Cascade 臉部偵測與馬賽克 / 模糊遮蔽
// ==========================================
async function loadHaarCascade() {
  const statusBox = document.getElementById('cascadeStatusBox');
  const cascadeUrl = 'https://raw.githubusercontent.com/opencv/opencv/master/data/haarcascades/haarcascade_frontalface_default.xml';
  const xmlFileName = 'haarcascade_frontalface_default.xml';

  try {
    const res = await fetch(cascadeUrl);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buffer = await res.arrayBuffer();
    const data = new Uint8Array(buffer);

    try { cv.FS_unlink('/' + xmlFileName); } catch (_) {}
    cv.FS_createDataFile('/', xmlFileName, data, true, false, false);

    state.classifier = new cv.CascadeClassifier();
    if (!state.classifier.load(xmlFileName)) throw new Error('Cascade load failed');

    state.cascadeReady = true;
    statusBox.innerHTML = '<strong>Haar Cascade 模型：</strong> 已就緒（支援即時攝影機與靜態人像偵測）';
    if (state.activeTab === 'face' || (state.pipeline.enabled && state.pipeline.stages.face)) {
      renderPipeline();
    }
  } catch (err) {
    statusBox.innerHTML = '<strong>Haar Cascade 模型：</strong> 離線狀態無法下載 XML（卷積濾波、色彩分割與 DCT 浮水印皆可離線運作）。';
  }
}

function processFaceDetection(updateMetaText = true) {
  const resultBox = document.getElementById('faceResultList');
  if (!state.cvReady || !state.cascadeReady || !state.classifier) {
    if (updateMetaText) document.getElementById('metaSummary').textContent = '等待模型載入';
    return 0;
  }

  const boxes = [];
  let src = null, gray = null, faces = null;
  try {
    src = cv.imread(resultCanvas);
    gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0);
    cv.equalizeHist(gray, gray);

    faces = new cv.RectVector();
    const msize = new cv.Size(state.face.minSize, state.face.minSize);
    state.classifier.detectMultiScale(gray, faces, state.face.scaleFactor, state.face.minNeighbors, 0, msize);

    for (let i = 0; i < faces.size(); i++) {
      const r = faces.get(i);
      boxes.push({ x: r.x, y: r.y, width: r.width, height: r.height });
    }
  } finally {
    if (src) src.delete();
    if (gray) gray.delete();
    if (faces) faces.delete();
  }

  state.face.lastBoxes = boxes;

  if (boxes.length > 0 && state.face.mode === 'blur') {
    snapshotResultToTemp();
  }

  boxes.forEach((box, idx) => {
    if (state.face.mode === 'blur') {
      resultCtx.save();
      resultCtx.beginPath();
      resultCtx.rect(box.x, box.y, box.width, box.height);
      resultCtx.clip();
      resultCtx.filter = 'blur(16px)';
      resultCtx.drawImage(stageTempCanvas, 0, 0);
      resultCtx.restore();
    } else if (state.face.mode === 'mosaic') {
      applyMosaicRegion(resultCtx, box.x, box.y, box.width, box.height, Math.max(8, Math.floor(box.width / 10)));
    } else {
      resultCtx.strokeStyle = state.face.color;
      resultCtx.lineWidth = state.face.lineWidth;
      resultCtx.strokeRect(box.x, box.y, box.width, box.height);

      if (state.face.showLabel) {
        const label = `Face #${idx + 1} (${box.width}×${box.height})`;
        resultCtx.font = 'bold 13px sans-serif';
        const textW = resultCtx.measureText(label).width;
        const labelY = Math.max(20, box.y);
        resultCtx.fillStyle = state.face.color;
        resultCtx.fillRect(box.x, labelY - 20, textW + 10, 20);
        resultCtx.fillStyle = '#050507';
        resultCtx.fillText(label, box.x + 5, labelY - 5);
      }
    }
  });

  if (updateMetaText) {
    document.getElementById('metaSummary').textContent = `偵測到 ${boxes.length} 張人臉`;
  }
  if (boxes.length === 0) {
    resultBox.innerHTML = '偵測結果：<strong>0 張人臉</strong>（可嘗試調低 minNeighbors 或 scaleFactor）。';
  } else {
    const lines = boxes.map((b, i) => `#${i + 1}: x=${b.x}, y=${b.y}, w=${b.width}, h=${b.height}`);
    resultBox.innerHTML = `<strong>偵測到 ${boxes.length} 張人臉：</strong><br>${lines.join('<br>')}`;
  }
  return boxes.length;
}

function applyMosaicRegion(ctx, x, y, w, h, blockSize) {
  const imgData = ctx.getImageData(x, y, w, h);
  const data = imgData.data;
  for (let py = 0; py < h; py += blockSize) {
    for (let px = 0; px < w; px += blockSize) {
      const idx = (py * w + px) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      for (let dy = 0; dy < blockSize && py + dy < h; dy++) {
        for (let dx = 0; dx < blockSize && px + dx < w; dx++) {
          const target = ((py + dy) * w + (px + dx)) * 4;
          data[target] = r;
          data[target + 1] = g;
          data[target + 2] = b;
        }
      }
    }
  }
  ctx.putImageData(imgData, x, y);
}
