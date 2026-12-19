// ==========================================
// 8×8 DCT/IDCT 轉換與隱式浮水印編解碼
// ==========================================
const DCT_T = (() => {
  const T = Array.from({ length: 8 }, () => new Float64Array(8));
  const invSqrt2 = 1 / Math.sqrt(2);
  for (let u = 0; u < 8; u++) {
    const cu = u === 0 ? invSqrt2 : 1;
    for (let x = 0; x < 8; x++) {
      T[u][x] = 0.5 * cu * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    }
  }
  return T;
})();

function dct2d(block) {
  const tmp = new Float64Array(64);
  const out = new Float64Array(64);
  for (let r = 0; r < 8; r++) {
    const rowOff = r * 8;
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      const Tu = DCT_T[u];
      for (let x = 0; x < 8; x++) sum += Tu[x] * block[rowOff + x];
      tmp[rowOff + u] = sum;
    }
  }
  for (let c = 0; c < 8; c++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      const Tv = DCT_T[v];
      for (let y = 0; y < 8; y++) sum += tmp[y * 8 + c] * Tv[y];
      out[v * 8 + c] = sum;
    }
  }
  return out;
}

function idct2d(coeff) {
  const tmp = new Float64Array(64);
  const out = new Float64Array(64);
  for (let c = 0; c < 8; c++) {
    for (let y = 0; y < 8; y++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) sum += DCT_T[v][y] * coeff[v * 8 + c];
      tmp[y * 8 + c] = sum;
    }
  }
  for (let r = 0; r < 8; r++) {
    const rowOff = r * 8;
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) sum += tmp[rowOff + u] * DCT_T[u][x];
      out[rowOff + x] = sum;
    }
  }
  return out;
}

function initDefaultDctStamp() {
  const c = document.getElementById('dctSourceStampCanvas');
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 32, 32);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 28, 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DCT', 16, 12);
  ctx.fillRect(7, 21, 18, 3);
  extractStampBitsFromCanvas(c);
}

function extractStampBitsFromCanvas(canvas32) {
  const ctx = canvas32.getContext('2d');
  const imgData = ctx.getImageData(0, 0, 32, 32).data;
  const bits = new Uint8Array(1024);
  for (let i = 0; i < 1024; i++) {
    const luma = 0.299 * imgData[i * 4] + 0.587 * imgData[i * 4 + 1] + 0.114 * imgData[i * 4 + 2];
    bits[i] = luma >= 128 ? 1 : 0;
    const val = bits[i] ? 255 : 0;
    imgData[i * 4] = val;
    imgData[i * 4 + 1] = val;
    imgData[i * 4 + 2] = val;
    imgData[i * 4 + 3] = 255;
  }
  ctx.putImageData(new ImageData(imgData, 32, 32), 0, 0);
  state.watermark.dctStampBits = bits;
}

function resetDctDecodeState() {
  state.watermark.hasDecodedResult = false;
  document.getElementById('dctPsnrTag').textContent = 'PSNR: -- dB';
  document.getElementById('dctExtractResult').textContent = '解碼後，抹除浮水印的近似圖將顯示於中間區塊，提取浮水印顯示於此處。';
  document.getElementById('dctExtractRightCanvas').getContext('2d').clearRect(0, 0, 32, 32);
}

function buildDctPayloadBits() {
  const wm = state.watermark;
  if (wm.dctPayloadType === 'image') {
    const bits = wm.dctStampBits || new Uint8Array(1024);
    const packet = new Uint8Array(4 + 128);
    packet[0] = 0x44; packet[1] = 0x43; packet[2] = 0x02; packet[3] = 32;
    for (let i = 0; i < 128; i++) {
      let byteVal = 0;
      for (let b = 0; b < 8; b++) if (bits[i * 8 + b]) byteVal |= (1 << (7 - b));
      packet[4 + i] = byteVal;
    }
    return bytesToBits(packet);
  } else {
    const encoded = new TextEncoder().encode(wm.dctText || ' ');
    let maxLen = Math.min(200, encoded.length);
    while (maxLen > 0 && maxLen < encoded.length && (encoded[maxLen] & 0xC0) === 0x80) maxLen--;
    const packet = new Uint8Array(4 + maxLen);
    packet[0] = 0x44; packet[1] = 0x43; packet[2] = 0x01; packet[3] = maxLen;
    packet.set(encoded.subarray(0, maxLen), 4);
    return bytesToBits(packet);
  }
}

function updateDctCapacityTag() {
  const blocks = Math.floor(sourceCanvas.width / 8) * Math.floor(sourceCanvas.height / 8);
  const need = buildDctPayloadBits().length;
  const tag = document.getElementById('dctCapacityTag');
  tag.textContent = `${need} / ${blocks} blocks`;
  tag.style.color = need > blocks ? 'var(--danger)' : '';
}

function bytesToBits(byteArr) {
  const bits = new Uint8Array(byteArr.length * 8);
  for (let i = 0; i < byteArr.length; i++) {
    for (let b = 0; b < 8; b++) bits[i * 8 + b] = (byteArr[i] >> (7 - b)) & 1;
  }
  return bits;
}

function processDctWatermark(updateMetaText = true) {
  const w = resultCanvas.width;
  const h = resultCanvas.height;
  const hostImgData = resultCtx.getImageData(0, 0, w, h);
  const outImgData = new ImageData(new Uint8ClampedArray(hostImgData.data), w, h);
  const d = outImgData.data;

  const blocksX = Math.floor(w / 8);
  const blocksY = Math.floor(h / 8);
  const totalBlocks = blocksX * blocksY;
  const payloadBits = buildDctPayloadBits();
  if (payloadBits.length > totalBlocks) {
    if (updateMetaText) document.getElementById('metaSummary').textContent =
      `圖片太小，無法嵌入（需 ${payloadBits.length} 區塊，僅 ${totalBlocks}）`;
    document.getElementById('dctPsnrTag').textContent = 'PSNR: -- dB';
    return;
  }

  const alpha = state.watermark.dctAlpha;
  const idx1 = 28, idx2 = 35;
  const block = new Float64Array(64);
  let blockIdx = 0;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const bit = payloadBits[blockIdx % payloadBits.length];
      blockIdx++;

      for (let y = 0; y < 8; y++) {
        const py = by * 8 + y;
        for (let x = 0; x < 8; x++) {
          const pOff = (py * w + (bx * 8 + x)) * 4;
          block[y * 8 + x] = 0.299 * d[pOff] + 0.587 * d[pOff + 1] + 0.114 * d[pOff + 2];
        }
      }

      const coeff = dct2d(block);
      let c1 = coeff[idx1], c2 = coeff[idx2];
      if (bit === 1 && (c1 - c2 < alpha)) {
        const delta = (alpha - (c1 - c2)) * 0.5;
        c1 += delta; c2 -= delta;
      } else if (bit === 0 && (c2 - c1 < alpha)) {
        const delta = (alpha - (c2 - c1)) * 0.5;
        c1 -= delta; c2 += delta;
      }
      coeff[idx1] = c1; coeff[idx2] = c2;

      const recon = idct2d(coeff);
      for (let y = 0; y < 8; y++) {
        const py = by * 8 + y;
        for (let x = 0; x < 8; x++) {
          const pOff = (py * w + (bx * 8 + x)) * 4;
          const dy = recon[y * 8 + x] - block[y * 8 + x];
          d[pOff] = Math.min(255, Math.max(0, Math.round(d[pOff] + dy)));
          d[pOff + 1] = Math.min(255, Math.max(0, Math.round(d[pOff + 1] + dy)));
          d[pOff + 2] = Math.min(255, Math.max(0, Math.round(d[pOff + 2] + dy)));
        }
      }
    }
  }

  resultCtx.putImageData(outImgData, 0, 0);

  let mse = 0;
  const sData = hostImgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const dr = sData[i] - d[i], dg = sData[i + 1] - d[i + 1], db = sData[i + 2] - d[i + 2];
    mse += (dr * dr + dg * dg + db * db) / 3;
  }
  mse /= (w * h);
  const psnr = mse === 0 ? 99.9 : (10 * Math.log10((255 * 255) / mse));
  state.watermark.lastPsnr = psnr;

  document.getElementById('dctPsnrTag').textContent = `PSNR: ${psnr.toFixed(2)} dB`;
  if (updateMetaText) {
    document.getElementById('metaSummary').textContent = `DCT 已嵌入 (PSNR ${psnr.toFixed(1)} dB)`;
  }
}

function runDctDecode(fromWhich) {
  const targetCanvas = fromWhich === 'source' ? sourceCanvas : resultCanvas;
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  const srcData = targetCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
  const restoredData = new ImageData(new Uint8ClampedArray(srcData.data), w, h);
  const d = restoredData.data;

  const blocksX = Math.floor(w / 8);
  const blocksY = Math.floor(h / 8);
  const totalBlocks = blocksX * blocksY;
  const rawBits = new Uint8Array(totalBlocks);

  const block = new Float64Array(64);
  let idx = 0;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      for (let y = 0; y < 8; y++) {
        const py = by * 8 + y;
        for (let x = 0; x < 8; x++) {
          const pOff = (py * w + (bx * 8 + x)) * 4;
          block[y * 8 + x] = 0.299 * d[pOff] + 0.587 * d[pOff + 1] + 0.114 * d[pOff + 2];
        }
      }
      const coeff = dct2d(block);
      rawBits[idx++] = coeff[28] > coeff[35] ? 1 : 0;

      const avgMid = (coeff[28] + coeff[35]) * 0.5;
      coeff[28] = avgMid;
      coeff[35] = avgMid;
      const cleanBlock = idct2d(coeff);

      for (let y = 0; y < 8; y++) {
        const py = by * 8 + y;
        for (let x = 0; x < 8; x++) {
          const pOff = (py * w + (bx * 8 + x)) * 4;
          const dy = cleanBlock[y * 8 + x] - block[y * 8 + x];
          d[pOff] = Math.min(255, Math.max(0, Math.round(d[pOff] + dy)));
          d[pOff + 1] = Math.min(255, Math.max(0, Math.round(d[pOff + 1] + dy)));
          d[pOff + 2] = Math.min(255, Math.max(0, Math.round(d[pOff + 2] + dy)));
        }
      }
    }
  }

  dctDecodedHostCanvas.width = w;
  dctDecodedHostCanvas.height = h;
  dctDecodedHostCtx.putImageData(restoredData, 0, 0);
  state.watermark.hasDecodedResult = true;

  const readRawByte = (byteIndex) => {
    let val = 0;
    for (let b = 0; b < 8; b++) if (rawBits[byteIndex * 8 + b]) val |= (1 << (7 - b));
    return val;
  };

  const readVotedByte = (byteIndex, packetBitLen) => {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      const bitPos = byteIndex * 8 + b;
      let ones = 0, zeros = 0;
      for (let k = bitPos; k < totalBlocks; k += packetBitLen) {
        if (rawBits[k]) ones++; else zeros++;
      }
      if (ones >= zeros) val |= (1 << (7 - b));
    }
    return val;
  };

  const headerAt = (byteLen) => [0, 1, 2, 3].map(i => readVotedByte(i, byteLen * 8));
  let hdr = null;
  let hh = headerAt(4 + 128);
  if (hh[0] === 0x44 && hh[1] === 0x43 && hh[2] === 0x02 && hh[3] === 32) hdr = hh;
  for (let len = 1; !hdr && len <= 200; len++) {
    hh = headerAt(4 + len);
    if (hh[0] === 0x44 && hh[1] === 0x43 && hh[2] === 0x01 && hh[3] === len) hdr = hh;
  }
  if (!hdr) hdr = [readRawByte(0), readRawByte(1), readRawByte(2), readRawByte(3)];
  const [m0, m1, pType, pParam] = hdr;

  const exCanvas = document.getElementById('dctExtractRightCanvas');
  const exCtx = exCanvas.getContext('2d');
  const resultEl = document.getElementById('dctExtractResult');

  if (m0 !== 0x44 || m1 !== 0x43 || (pType !== 0x01 && pType !== 0x02)) {
    exCtx.fillStyle = '#09090b';
    exCtx.fillRect(0, 0, 32, 32);
    resultEl.innerHTML = `<span style="color: var(--warning);">未偵測到有效 DCT 浮水印標頭</span>（請先開啟浮水印並嵌入至結果圖片）。`;
  } else if (pType === 0x02) {
    const packetBitLen = (4 + 128) * 8;
    const imgData = exCtx.createImageData(32, 32);
    for (let i = 0; i < 128; i++) {
      const byteVal = readVotedByte(4 + i, packetBitLen);
      for (let b = 0; b < 8; b++) {
        const bit = (byteVal >> (7 - b)) & 1;
        const pxIdx = (i * 8 + b) * 4;
        const c = bit ? 255 : 0;
        imgData.data[pxIdx] = c;
        imgData.data[pxIdx + 1] = c;
        imgData.data[pxIdx + 2] = c;
        imgData.data[pxIdx + 3] = 255;
      }
    }
    exCtx.putImageData(imgData, 0, 0);
    const repeats = Math.max(1, Math.floor(totalBlocks / packetBitLen));
    resultEl.innerHTML = `<strong style="color: #34d399;">已提取 32×32 隱藏圖片浮水印</strong><br>中間區塊已顯示抹除浮水印後的近似圖（冗餘驗證 ${repeats} 次）。`;
  } else {
    const textLen = Math.min(200, Math.max(1, pParam));
    const packetBitLen = (4 + textLen) * 8;
    const textBytes = new Uint8Array(textLen);
    for (let i = 0; i < textLen; i++) textBytes[i] = readVotedByte(4 + i, packetBitLen);
    const decodedText = new TextDecoder('utf-8', { fatal: false }).decode(textBytes);
    const repeats = Math.max(1, Math.floor(totalBlocks / packetBitLen));

    exCtx.fillStyle = '#09090b';
    exCtx.fillRect(0, 0, 32, 32);
    exCtx.strokeStyle = '#34d399';
    exCtx.strokeRect(1, 1, 30, 30);
    exCtx.fillStyle = '#34d399';
    exCtx.font = 'bold 8px sans-serif';
    exCtx.textAlign = 'center';
    exCtx.fillText('DCT OK', 16, 13);
    exCtx.fillStyle = '#f8fafc';
    exCtx.fillText(decodedText.slice(0, 4), 16, 24);

    resultEl.innerHTML = `<strong style="color: #34d399;">成功提取隱藏文字：</strong><br><code style="color: var(--text); font-size: 0.82rem;">${escapeHtml(decodedText)}</code><br>中間區塊已顯示抹除浮水印後的近似圖（重複驗證 ${repeats} 次）。`;
  }

  setViewMode('dct_decode');
}
