// ==========================================
// 1. 全域狀態管理 (State)、Canvas 參考與常數
// ==========================================
const state = {
  activeTab: 'filter',        // 'filter' | 'face' | 'watermark'
  viewMode: 'result',         // 'result' | 'original' | 'sidebyside' | 'split' | 'dct_decode'
  splitRatio: 0.5,
  isDraggingSplit: false,
  fileName: 'sample_studio_card.png',

  cvReady: false,
  cascadeReady: false,
  classifier: null,

  // 多階段管線串接設定
  pipeline: {
    enabled: false,
    collapsed: false,
    order: ['filter', 'face', 'watermark'],
    stages: {
      filter: true,
      face: true,
      watermark: true
    }
  },

  // 即時攝影機
  webcamActive: false,
  webcamStream: null,
  webcamRafId: null,

  // 雙歷史紀錄
  historyViewType: 'source',
  sourceHistory: [],
  resultHistory: [],
  activeHistoryId: null,

  face: {
    scaleFactor: 1.10,
    minNeighbors: 4,
    minSize: 30,
    mode: 'box',
    color: '#22c55e',
    lineWidth: 3,
    showLabel: true,
    lastBoxes: []
  },

  filter: {
    type: 'gaussian',
    simpleStrength: 50,
    kernelSize: 3,
    kernelMatrix: [1, 2, 1, 2, 4, 2, 1, 2, 1],
    normalizeKernel: true,
    medianSize: 5,
    bilateralSigma: 60,
    cannyLow: 60,
    cannyHigh: 150,
    morphOp: 'erode',
    morphSize: 5,
    threshVal: 128,
    brightness: 0,
    contrast: 0,
    saturation: 0
  },

  watermark: {
    applied: false,
    mode: 'visible',
    type: 'text',
    text: '© 影像處理實驗室',
    fontSize: 32,
    color: '#ffffff',
    shadow: true,
    opacity: 0.80,
    rotate: 0,
    layout: 'single',
    x: 620,
    y: 490,
    snapEnable: true,
    guidesEnable: true,
    isDraggingWm: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    activeGuides: { vCenter: false, hCenter: false, leftMargin: false, rightMargin: false, topMargin: false, bottomMargin: false },
    lastBBox: { x: 0, y: 0, w: 0, h: 0 },
    tileGap: 180,
    logoImg: null,
    logoScale: 0.18,

    dctPayloadType: 'text',
    dctText: '© 影像處理實驗室 2026',
    dctAlpha: 28,
    dctStampBits: null,
    lastPsnr: null,
    hasDecodedResult: false
  }
};

// 共用 Canvas 與 Context 參考
const sourceCanvas = document.getElementById('sourceCanvas');
const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
const resultCanvas = document.getElementById('resultCanvas');
const resultCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const stageTempCanvas = document.getElementById('stageTempCanvas');
const stageTempCtx = stageTempCanvas.getContext('2d', { willReadFrequently: true });
const outputCanvas = document.getElementById('outputCanvas');
const outputCtx = outputCanvas.getContext('2d', { willReadFrequently: true });
const histCanvas = document.getElementById('histogramCanvas');
const histCtx = histCanvas.getContext('2d');
const dctDecodedHostCanvas = document.getElementById('dctDecodedHostCanvas');
const dctDecodedHostCtx = dctDecodedHostCanvas.getContext('2d', { willReadFrequently: true });

let watermarkDrawnOnResult = false;
let histFrameCounter = 0;

let latestHistCache = {
  space: 'RGB',
  h0: new Uint32Array(256),
  h1: new Uint32Array(256),
  h2: new Uint32Array(256),
  labels: ['R', 'G', 'B']
};

// 濾鏡知識庫常數
const FILTER_META = {
  none: {
    short: '原圖',
    title: '原圖 (None)',
    isKernel: false,
    noKernelReason: '此模式不進行空間卷積運算，因此不顯示「進階卷積核矩陣編輯」。',
    desc: '不套用任何空間卷積濾波，僅保留基礎色彩微調。'
  },
  gaussian: {
    short: '高斯模糊',
    title: '高斯模糊 (Gaussian Blur)',
    isKernel: true,
    simpleLabel: '模糊柔和程度',
    desc: '高斯低通濾波：權重依二維常態分佈由中心向外遞減，能平滑高頻雜訊並保留自然過渡。'
  },
  box_blur: {
    short: '均值模糊',
    title: '均值模糊 (Box Blur)',
    isKernel: true,
    simpleLabel: '平均模糊強度',
    desc: '空間平均濾波：鄰域內所有像素權重相同，運算快速，適合快速柔化背景。'
  },
  sharpen: {
    short: '銳化增強',
    title: '銳化濾波 (Sharpen)',
    isKernel: true,
    simpleLabel: '細節銳化強度',
    desc: '高頻細節增強：強化中心像素並減去周圍鄰居像素，凸顯物體輪廓與紋理清晰度。'
  },
  laplacian: {
    short: '拉普拉斯',
    title: '拉普拉斯邊緣 (Laplacian)',
    isKernel: true,
    simpleLabel: '二階邊緣靈敏度',
    desc: '二階空間微分運算子：對灰階劇烈變化處產生強烈響應，適合偵測細微邊界。'
  },
  sobel_x: {
    short: 'Sobel 垂直',
    title: 'Sobel 垂直邊緣 (Sobel X)',
    isKernel: true,
    simpleLabel: '垂直邊緣對比強度',
    desc: '水平方向一階梯度：計算左右像素亮度差，專門突顯影像中的垂直線條與邊界。'
  },
  sobel_y: {
    short: 'Sobel 水平',
    title: 'Sobel 水平邊緣 (Sobel Y)',
    isKernel: true,
    simpleLabel: '水平邊緣對比強度',
    desc: '垂直方向一階梯度：計算上下像素亮度差，專門突顯影像中的水平線條與邊界。'
  },
  emboss: {
    short: '浮雕效果',
    title: '浮雕立體效果 (Emboss)',
    isKernel: true,
    simpleLabel: '浮雕立體深度',
    desc: '方向性差分濾波：左上為負權重、右下為正權重，模擬側向光照產生的 3D 浮雕凹凸感。'
  },
  edge_detect: {
    short: '八鄰域輪廓',
    title: '八鄰域輪廓偵測',
    isKernel: true,
    simpleLabel: '輪廓偵測靈敏度',
    desc: '全方向高通濾波：同時考量上下左右與對角線共 8 個鄰居，提取完整的物體外輪廓。'
  },
  custom_kernel: {
    short: '自訂卷積核',
    title: '自訂卷積核 (Custom Kernel)',
    isKernel: true,
    simpleLabel: '整體增益倍率',
    desc: '自由卷積實驗室：可展開下方「進階卷積核矩陣編輯」直接修改任意儲存格權重。'
  },
  median: {
    short: '中值濾波',
    title: '中值濾波 (去噪點)',
    isKernel: false,
    noKernelReason: '中值濾波屬於非線性排序濾波（取視窗中位數），無法用單一固定權重的卷積核矩陣表示，因此隱藏進階卷積核編輯。',
    desc: '非線性排序濾波：取視窗內像素的中位數取代中心值，能有效消除胡椒鹽雜訊且不模糊邊緣。'
  },
  bilateral: {
    short: '雙邊磨皮',
    title: '雙邊濾波 (磨皮保邊)',
    isKernel: false,
    noKernelReason: '雙邊濾波會依每個像素的色彩差異動態調整權重，屬於非線性保邊演算法，因此不適用固定卷積核矩陣編輯。',
    desc: '保邊平滑濾波：同時考慮空間距離與色彩相似度，只平滑顏色相近區域、保留高對比輪廓。'
  },
  canny: {
    short: 'Canny 邊緣',
    title: 'Canny 雙閾值邊緣偵測',
    isKernel: false,
    noKernelReason: 'Canny 是多階段流程（降噪 → 梯度 → 非極大值抑制 → 雙閾值追蹤），並非單次線性卷積，因此不提供卷積核矩陣編輯。',
    desc: '多階段最佳化邊緣偵測：經高斯降噪、梯度計算與雙閾值追蹤提取清晰線稿。'
  },
  morphology: {
    short: '形態學運算',
    title: '形態學運算 (侵蝕/膨脹)',
    isKernel: false,
    noKernelReason: '侵蝕／膨脹／開閉運算屬於集合論極值運算（取鄰域最小或最大值），不同於加權求和的卷積核，因此不顯示卷積核編輯。',
    desc: '結構元素集合運算：侵蝕可消除小白點；膨脹可填補孔洞並加粗亮區線條。'
  },
  grayscale: {
    short: '經典灰階',
    title: '灰階轉換 (Grayscale)',
    isKernel: false,
    noKernelReason: '灰階轉換是逐像素的色彩通道加權換算，沒有空間鄰域卷積核，因此不提供進階卷積核編輯。',
    desc: '依據人眼視覺敏感度加權公式 Y = 0.299R + 0.587G + 0.114B 轉換為單通道灰階。'
  },
  threshold: {
    short: '全域二值化',
    title: '全域二值化 (Threshold)',
    isKernel: false,
    noKernelReason: '二值化屬於逐像素門檻判斷（大於門檻設白、否則設黑），無法以線性卷積核表示，因此不顯示卷積核編輯。',
    desc: '黑白分割：亮度大於設定閾值設為純白 (255)，其餘設為純黑 (0)。'
  },
  sepia: {
    short: '復古懷舊',
    title: '復古懷舊 (Sepia)',
    isKernel: false,
    noKernelReason: '復古懷舊使用跨 RGB 通道的 3×3 色彩轉換矩陣，而非空間鄰域卷積核，因此不顯示空間卷積核編輯。',
    desc: '透過 3×3 RGB 線性色彩矩陣賦予影像溫暖的復古底片色調。'
  },
  invert: {
    short: '負片反相',
    title: '負片反相 (Invert)',
    isKernel: false,
    noKernelReason: '負片反相是逐像素計算 255 - pixel 的點運算，不涉及鄰域卷積核，因此不顯示進階卷積核編輯。',
    desc: '將每個像素通道計算 255 - pixel，產生底片反相效果。'
  }
};

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
