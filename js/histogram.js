// ==========================================
// RGB / YUV / HSV 直方圖與三通道分割輸出
// ==========================================
function onColorSpaceChange() {
  const space = document.getElementById('histColorSpace').value;
  const chSel = document.getElementById('histChannelSelect');
  const labels = space === 'RGB'
    ? ['R 通道 (紅)', 'G 通道 (綠)', 'B 通道 (藍)']
    : space === 'YUV'
      ? ['Y 通道 (亮度)', 'U 通道 (Cb 色度)', 'V 通道 (Cr 色度)']
      : ['H 通道 (色相)', 'S 通道 (飽和度)', 'V 通道 (明度)'];

  chSel.innerHTML = `
    <option value="all">全部通道疊加</option>
    <option value="0">${labels[0]}</option>
    <option value="1">${labels[1]}</option>
    <option value="2">${labels[2]}</option>
  `;
  renderHistogramAndChannels();
}

function rgbToYuv(r, g, b) {
  const y = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
  const u = Math.min(255, Math.max(0, Math.round(-0.168736 * r - 0.331264 * g + 0.5 * b + 128)));
  const v = Math.min(255, Math.max(0, Math.round(0.5 * r - 0.418688 * g - 0.081312 * b + 128)));
  return [y, u, v];
}

function rgbToHsv255(r, g, b) {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const max = Math.max(rf, gf, bf), min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rf) h = ((gf - bf) / d + (gf < bf ? 6 : 0)) / 6;
    else if (max === gf) h = ((bf - rf) / d + 2) / 6;
    else h = ((rf - gf) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return [Math.round(h * 255), Math.round(s * 255), Math.round(v * 255)];
}

function hsv255ToRgb(h255, s255, v255) {
  const h = (h255 / 255) * 6;
  const s = s255 / 255;
  const v = v255 / 255;
  const i = Math.floor(h);
  const f = h - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0, g = 0, b = 0;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function renderHistogramAndChannels() {
  const w = resultCanvas.width;
  const h = resultCanvas.height;
  if (!w || !h) return;

  const space = document.getElementById('histColorSpace').value;
  const colorize = document.getElementById('channelColorize').checked;
  const srcImg = resultCtx.getImageData(0, 0, w, h);
  const sData = srcImg.data;

  const h0 = new Uint32Array(256);
  const h1 = new Uint32Array(256);
  const h2 = new Uint32Array(256);

  const ch0Img = new ImageData(w, h);
  const ch1Img = new ImageData(w, h);
  const ch2Img = new ImageData(w, h);
  const d0 = ch0Img.data, d1 = ch1Img.data, d2 = ch2Img.data;

  for (let i = 0; i < sData.length; i += 4) {
    const r = sData[i], g = sData[i + 1], b = sData[i + 2];
    let c0, c1, c2;

    if (space === 'RGB') {
      c0 = r; c1 = g; c2 = b;
      h0[c0]++; h1[c1]++; h2[c2]++;

      if (colorize) {
        d0[i] = c0; d0[i + 1] = 0;  d0[i + 2] = 0;  d0[i + 3] = 255;
        d1[i] = 0;  d1[i + 1] = c1; d1[i + 2] = 0;  d1[i + 3] = 255;
        d2[i] = 0;  d2[i + 1] = 0;  d2[i + 2] = c2; d2[i + 3] = 255;
      } else {
        d0[i] = d0[i + 1] = d0[i + 2] = c0; d0[i + 3] = 255;
        d1[i] = d1[i + 1] = d1[i + 2] = c1; d1[i + 3] = 255;
        d2[i] = d2[i + 1] = d2[i + 2] = c2; d2[i + 3] = 255;
      }
    } else if (space === 'YUV') {
      [c0, c1, c2] = rgbToYuv(r, g, b);
      h0[c0]++; h1[c1]++; h2[c2]++;

      d0[i] = d0[i + 1] = d0[i + 2] = c0; d0[i + 3] = 255;
      if (colorize) {
        d1[i] = 128; d1[i + 1] = 255 - c1; d1[i + 2] = c1;  d1[i + 3] = 255;
        d2[i] = c2;  d2[i + 1] = 255 - c2; d2[i + 2] = 128; d2[i + 3] = 255;
      } else {
        d1[i] = d1[i + 1] = d1[i + 2] = c1; d1[i + 3] = 255;
        d2[i] = d2[i + 1] = d2[i + 2] = c2; d2[i + 3] = 255;
      }
    } else {
      [c0, c1, c2] = rgbToHsv255(r, g, b);
      h0[c0]++; h1[c1]++; h2[c2]++;

      if (colorize) {
        const [hr, hg, hb] = hsv255ToRgb(c0, 255, 255);
        d0[i] = hr; d0[i + 1] = hg; d0[i + 2] = hb; d0[i + 3] = 255;
      } else {
        d0[i] = d0[i + 1] = d0[i + 2] = c0; d0[i + 3] = 255;
      }
      d1[i] = d1[i + 1] = d1[i + 2] = c1; d1[i + 3] = 255;
      d2[i] = d2[i + 1] = d2[i + 2] = c2; d2[i + 3] = 255;
    }
  }

  const chNames = space === 'RGB'
    ? ['R 通道', 'G 通道', 'B 通道']
    : space === 'YUV'
      ? ['Y 通道 (亮度)', 'U 通道 (Cb)', 'V 通道 (Cr)']
      : ['H 通道 (色相)', 'S 通道 (飽和度)', 'V 通道 (明度)'];

  [ch0Img, ch1Img, ch2Img].forEach((imgData, idx) => {
    const c = document.getElementById(`channelCanvas${idx}`);
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(imgData, 0, 0);
    document.getElementById(`ch${idx}Tag`).textContent = chNames[idx];
  });

  latestHistCache = {
    space,
    h0,
    h1,
    h2,
    labels: space === 'RGB' ? ['R', 'G', 'B'] : space === 'YUV' ? ['Y', 'U', 'V'] : ['H', 'S', 'V']
  };

  drawHistogramWithAxes();
}

function drawHistogramWithAxes() {
  const { space, h0, h1, h2 } = latestHistCache;
  const chMode = document.getElementById('histChannelSelect').value;

  const cw = histCanvas.width;
  const ch = histCanvas.height;
  histCtx.clearRect(0, 0, cw, ch);

  const padL = 52;
  const padR = 16;
  const padT = 14;
  const padB = 34;
  const plotW = cw - padL - padR;
  const plotH = ch - padT - padB;

  const palette = space === 'RGB'
    ? [
        { stroke: '#f87171', fill: 'rgba(248, 113, 113, 0.22)' },
        { stroke: '#4ade80', fill: 'rgba(74, 222, 128, 0.22)' },
        { stroke: '#60a5fa', fill: 'rgba(96, 165, 250, 0.22)' }
      ]
    : space === 'YUV'
      ? [
          { stroke: '#e2e8f0', fill: 'rgba(226, 232, 240, 0.22)' },
          { stroke: '#38bdf8', fill: 'rgba(56, 189, 248, 0.22)' },
          { stroke: '#fb7185', fill: 'rgba(251, 113, 133, 0.22)' }
        ]
      : [
          { stroke: '#f472b6', fill: 'rgba(244, 114, 182, 0.22)' },
          { stroke: '#fbbf24', fill: 'rgba(251, 191, 36, 0.22)' },
          { stroke: '#34d399', fill: 'rgba(52, 211, 153, 0.22)' }
        ];

  const activeHists = chMode === 'all'
    ? [h0, h1, h2]
    : [chMode === '0' ? h0 : chMode === '1' ? h1 : h2];

  let inner = 10, edge = 10;
  activeHists.forEach(arr => {
    for (let i = 0; i < 256; i++) {
      if (i === 0 || i === 255) { if (arr[i] > edge) edge = arr[i]; }
      else if (arr[i] > inner) inner = arr[i];
    }
  });
  const maxCount = inner <= edge * 0.01 ? edge : Math.max(inner, Math.min(edge, inner * 6));

  histCtx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  histCtx.lineWidth = 1;
  [0, 0.5, 1].forEach(ratio => {
    const y = padT + plotH * (1 - ratio);
    histCtx.beginPath();
    histCtx.moveTo(padL, y);
    histCtx.lineTo(padL + plotW, y);
    histCtx.stroke();
  });

  const drawSeries = (hist, style) => {
    histCtx.beginPath();
    histCtx.moveTo(padL, padT + plotH);
    for (let i = 0; i < 256; i++) {
      const x = padL + (i / 255) * plotW;
      const norm = Math.min(1, hist[i] / maxCount);
      const y = padT + plotH * (1 - norm);
      histCtx.lineTo(x, y);
    }
    histCtx.lineTo(padL + plotW, padT + plotH);
    histCtx.closePath();
    histCtx.fillStyle = style.fill;
    histCtx.fill();
    histCtx.strokeStyle = style.stroke;
    histCtx.lineWidth = 1.6;
    histCtx.stroke();
  };

  if (chMode === 'all') {
    drawSeries(h0, palette[0]);
    drawSeries(h1, palette[1]);
    drawSeries(h2, palette[2]);
  } else {
    const idx = parseInt(chMode, 10);
    drawSeries(activeHists[0], palette[idx]);
  }

  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const axisColor = isLight ? '#475569' : '#94a3b8';
  histCtx.strokeStyle = axisColor;
  histCtx.lineWidth = 1.2;
  histCtx.beginPath();
  histCtx.moveTo(padL, padT);
  histCtx.lineTo(padL, padT + plotH);
  histCtx.lineTo(padL + plotW, padT + plotH);
  histCtx.stroke();

  histCtx.fillStyle = axisColor;
  histCtx.font = '11px ui-monospace, SFMono-Regular, Menlo, sans-serif';

  histCtx.textAlign = 'right';
  histCtx.textBaseline = 'middle';
  const formatK = (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(Math.round(v));
  histCtx.fillText(formatK(maxCount), padL - 6, padT + 4);
  histCtx.fillText(formatK(maxCount / 2), padL - 6, padT + plotH / 2);
  histCtx.fillText('0', padL - 6, padT + plotH);

  histCtx.save();
  histCtx.translate(13, padT + plotH / 2);
  histCtx.rotate(-Math.PI / 2);
  histCtx.textAlign = 'center';
  histCtx.fillText('像素數量', 0, 0);
  histCtx.restore();

  histCtx.textAlign = 'center';
  histCtx.textBaseline = 'top';
  [0, 64, 128, 192, 255].forEach(bin => {
    const x = padL + (bin / 255) * plotW;
    histCtx.fillText(String(bin), x, padT + plotH + 4);
  });

  const xTitle = space === 'RGB'
    ? 'X 軸：RGB 通道像素強度 (0 – 255)'
    : space === 'YUV'
      ? 'X 軸：YUV 亮度與色度階數 (0 – 255)'
      : 'X 軸：HSV 歸一化通道階數 (0 – 255)';
  histCtx.fillText(xTitle, padL + plotW / 2, padT + plotH + 18);
}

function handleHistogramHover(e) {
  const rect = histCanvas.getBoundingClientRect();
  if (!rect.width) return;
  const scaleX = histCanvas.width / rect.width;
  const mx = (e.clientX - rect.left) * scaleX;
  const padL = 52, padR = 16;
  const plotW = histCanvas.width - padL - padR;
  const ratio = Math.min(1, Math.max(0, (mx - padL) / plotW));
  const bin = Math.round(ratio * 255);

  const { h0, h1, h2, labels } = latestHistCache;
  document.getElementById('histHoverTooltip').textContent =
    `強度 X=${bin} | ${labels[0]}:${h0[bin]} · ${labels[1]}:${h1[bin]} · ${labels[2]}:${h2[bin]}`;
}
