import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CollisionWorld } from './collision.js?v=bounce1';

const gltfLoader = new GLTFLoader();
const facadeTexCache = new Map();
const solarTexCache = new Map();
const courtTexCache = new Map();

function createWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#7c5335';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 256;
    const h = 1 + Math.random() * 3;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(54, 33, 19, 0.16)' : 'rgba(165, 118, 79, 0.14)';
    ctx.fillRect(0, y, 256, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#dfd7c8';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(90,75,60,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生微縮校舍立面紋理（紅磚色牆面 + 水平米白飾帶 + 整齊窗格 + 黃昏暖黃亮燈貼圖）
 */
function createFacadeTexture(wallColor, bandColor, floors, spanMeters, customCols = null, shortTopWindows = false) {
  const cols = customCols ?? Math.max(2, Math.round(spanMeters / 2.2));
  const key = `${wallColor}|${bandColor}|${floors}|${cols}|${shortTopWindows ? 1 : 0}`;
  if (facadeTexCache.has(key)) return facadeTexCache.get(key);

  const cellW = 48;
  const cellH = 44;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = Math.max(1, floors) * cellH;
  const ctx = canvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = canvas.width;
  emCanvas.height = canvas.height;
  const emCtx = emCanvas.getContext('2d');
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, emCanvas.width, emCanvas.height);

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let f = 0; f < floors; f++) {
    const yTop = f * cellH;
    const isTopFloor = shortTopWindows && f === 0;

    // 樓層間米白水平飾帶 + 飾帶下方微弱陰影（增強立體層次）
    ctx.fillStyle = bandColor;
    ctx.fillRect(0, yTop + cellH - 8, canvas.width, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, yTop, canvas.width, 2.5);

    // 微弱垂直磚柱位
    for (let c = 0; c < cols; c++) {
      const xLeft = c * cellW;
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(xLeft, yTop, 4, cellH - 8);

      // 窗框與玻璃（4F 頂樓採用較短方窗，1-3F 為高窗）
      const winX = xLeft + (isTopFloor ? 12 : 8);
      const winW = cellW - (isTopFloor ? 24 : 16);
      const winH = isTopFloor ? cellH - 25 : cellH - 18;
      const winY = yTop + (isTopFloor ? 11 : 7);

      // 窗框外緣陰影與內縮窗台
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(winX - 2, winY - 2, winW + 4, winH + 4);
      ctx.fillStyle = '#d8d0c3';
      ctx.fillRect(winX - 1.5, winY - 1.5, winW + 3, winH + 3);

      // 決定該間教室在黃昏是否亮燈（確定性雜湊，約 45% 亮暖燈）
      const isLit = ((f * 31 + c * 17 + cols * 7) % 11) < 5;

      if (isLit) {
        const grad = ctx.createLinearGradient(winX, winY, winX, winY + winH);
        grad.addColorStop(0, '#ffd48a');
        grad.addColorStop(1, '#e89b48');
        ctx.fillStyle = grad;
        ctx.fillRect(winX, winY, winW, winH);

        const emGrad = emCtx.createLinearGradient(winX, winY, winX, winY + winH);
        emGrad.addColorStop(0, '#ffe0a3');
        emGrad.addColorStop(1, '#ff9d3b');
        emCtx.fillStyle = emGrad;
        emCtx.fillRect(winX + 0.5, winY + 0.5, winW - 1, winH - 1);
      } else {
        ctx.fillStyle = '#334656';
        ctx.fillRect(winX, winY, winW, winH);
        // 窗戶高光反射
        ctx.fillStyle = 'rgba(220, 238, 250, 0.2)';
        ctx.fillRect(winX + 2, winY + 2, winW * 0.42, winH - 4);
      }

      // 窗格中梃
      ctx.fillStyle = isLit ? '#8a6b48' : '#cbd4da';
      ctx.fillRect(winX + winW / 2 - 0.8, winY, 1.6, winH);
      if (isLit) {
        emCtx.fillStyle = '#3a220c';
        emCtx.fillRect(winX + winW / 2 - 0.8, winY, 1.6, winH);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const emTex = new THREE.CanvasTexture(emCanvas);
  emTex.colorSpace = THREE.SRGBColorSpace;
  emTex.anisotropy = 4;
  tex.userData.emissiveMap = emTex;

  facadeTexCache.set(key, tex);
  return tex;
}

/**
 * 建立帶黃昏暖燈自發光的校舍立面材質
 */
function createFacadeMaterial(tex, roughness = 0.82) {
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness,
    emissive: new THREE.Color(0xffb357),
    emissiveMap: tex.userData.emissiveMap ?? null,
    emissiveIntensity: 0.78,
  });
}

/**
 * 產生太陽能光電板陣列紋理
 */
function createSolarTexture(repeatX = 4, repeatY = 2) {
  const key = `${repeatX}|${repeatY}`;
  if (solarTexCache.has(key)) return solarTexCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1f3149';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#6c87a8';
  ctx.lineWidth = 4;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(155, 185, 220, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 16; x < 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  solarTexCache.set(key, tex);
  return tex;
}

/**
 * 產生籃球 / 排球場標線紋理
 */
function createCourtTexture(kind) {
  if (courtTexCache.has(kind)) return courtTexCache.get(kind);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');

  // 外圍藍色/青綠球場底
  ctx.fillStyle = '#2f7f77';
  ctx.fillRect(0, 0, 256, 360);

  // 內場色塊
  ctx.fillStyle = kind === 'basketball' ? '#256f75' : '#358875';
  ctx.fillRect(18, 20, 220, 320);

  ctx.strokeStyle = '#f2f4f0';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 20, 220, 320);

  // 中線
  ctx.beginPath();
  ctx.moveTo(18, 180);
  ctx.lineTo(238, 180);
  ctx.stroke();

  if (kind === 'basketball') {
    // 紅褐色禁區
    ctx.fillStyle = '#b45242';
    ctx.fillRect(92, 20, 72, 66);
    ctx.fillRect(92, 274, 72, 66);
    ctx.strokeRect(92, 20, 72, 66);
    ctx.strokeRect(92, 274, 72, 66);

    // 中圈與三分線
    ctx.beginPath();
    ctx.arc(128, 180, 28, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(128, 44, 74, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(128, 316, 74, 1.12 * Math.PI, 1.88 * Math.PI);
    ctx.stroke();
  } else {
    // 排球場進攻線
    ctx.beginPath();
    ctx.moveTo(18, 128);
    ctx.lineTo(238, 128);
    ctx.moveTo(18, 232);
    ctx.lineTo(238, 232);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  courtTexCache.set(kind, tex);
  return tex;
}

/**
 * 產生校前廣場柏油鋪面＋停車格紋理
 */
function createPlazaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#73767a';
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 256, 2, 2);
  }

  // 左右兩側停車格線（右側停車格靠右緣配置）
  ctx.strokeStyle = 'rgba(242, 240, 232, 0.55)';
  ctx.lineWidth = 2;
  for (let y = 70; y <= 190; y += 24) {
    ctx.beginPath();
    ctx.moveTo(46, y);
    ctx.lineTo(94, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(454, y);
    ctx.lineTo(502, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生校名匾額紋理（桃園市立平鎮高中）
 */
function createSignboardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252629';
  ctx.fillRect(0, 0, 512, 112);

  ctx.strokeStyle = '#c8a661';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 102);

  ctx.fillStyle = '#f2d379';
  ctx.font = 'bold 46px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('桃 園 市 立 平 鎮 高 中', 256, 46);

  ctx.fillStyle = '#d8ccb2';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('TAOYUAN MUNICIPAL PINGJEN SENIOR HIGH SCHOOL', 256, 86);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 產生微縮校徽紋理
 */
function createEmblemTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = '#1f6c68';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#e5c158';
  ctx.stroke();

  ctx.fillStyle = '#fff8dc';
  ctx.font = 'bold 44px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('平', 64, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生校門右側代表性大柱子垂直校名碑紋理
 */
function createMonumentPlaqueTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ddd3c2';
  ctx.fillRect(0, 0, 128, 512);

  ctx.strokeStyle = '#9b8d79';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 120, 504);

  const chars = '桃園市立平鎮高級中等學校'.split('');
  ctx.fillStyle = '#2d2822';
  ctx.font = 'bold 34px "Noto Serif TC", "DFKai-SB", "Microsoft JhengHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const startY = 44;
  const stepY = 39;
  chars.forEach((ch, idx) => {
    ctx.fillText(ch, 64, startY + idx * stepY);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 產生中廊內部「禮義廉恥」＋跑馬燈紋理（對照學校中廊實景）
 */
function createLiyiTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#a64d3c';
  ctx.fillRect(0, 0, 512, 160);

  // 磚縫紋理
  ctx.strokeStyle = 'rgba(235, 220, 200, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 24; y < 110; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // 禮 義 廉 恥 四字（置中排版避免被兩側圓柱遮擋）
  ctx.fillStyle = '#e7dfd1';
  ctx.font = 'bold 44px "Noto Serif TC", "DFKai-SB", "Microsoft JhengHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ['禮', '義', '廉', '恥'].forEach((ch, idx) => {
    ctx.fillText(ch, 127 + idx * 86, 56);
  });

  // 下方黑色跑馬燈底框
  ctx.fillStyle = '#15181a';
  ctx.fillRect(32, 108, 448, 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 產生可向左捲動的 LED 跑馬燈紋理
 */
function createMarqueeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#141719';
  ctx.fillRect(0, 0, 1280, 56);

  ctx.fillStyle = '#7dff6b';
  ctx.font = 'bold 26px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    '桃園市立平鎮高中 歡迎您！   ★   12/10 AI快閃研習大成功！(ﾉ>ω<)ﾉ  自然科萬歲～ ♪(´▽｀)   ★',
    24,
    29
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(0.45, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 產生中廊兩側 6 格延伸海報／榮譽榜佈告欄紋理（對照 第一棟海報(進來左側/右側).jpg）
 */
function createPosterBoardTexture(isRightSide = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');

  // 淺草綠底板與圓弧色塊裝飾
  ctx.fillStyle = '#dde7bd';
  ctx.fillRect(0, 0, 1024, 224);

  ctx.fillStyle = 'rgba(130, 185, 110, 0.28)';
  ctx.beginPath();
  ctx.arc(320, 210, 140, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(72, 148, 200, 0.22)';
  ctx.beginPath();
  ctx.arc(680, 220, 120, Math.PI, 0);
  ctx.fill();

  // 頂部藍色遮雨簷條
  ctx.fillStyle = '#2b6cb0';
  ctx.fillRect(0, 0, 1024, 18);
  ctx.fillStyle = '#1e4e82';
  ctx.fillRect(0, 18, 1024, 4);

  const cardW = 148;
  const gap = 16;
  const startX = 28;

  if (isRightSide) {
    // 進來右側：6 張「恭賀 本校 115 年大學入學」桃紅邊直式榜單
    const unis = [
      ['陽明交通大學', '國防大學理工'],
      ['成功大學工程', '成功大學都計'],
      ['陽明交通大學', '政治大學管理'],
      ['清華大學電機', '清華大學資工'],
      ['臺灣大學醫學', '臺灣大學電機'],
      ['臺灣師範大學', '中興大學資科'],
    ];

    unis.forEach(([u1, u2], idx) => {
      const x = startX + idx * (cardW + gap);
      const y = 34;
      const h = 166;

      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x + 3, y + 3, cardW, h);
      ctx.fillStyle = '#f9f8f4';
      ctx.fillRect(x, y, cardW, h);

      // 兩側桃紅直條
      ctx.fillStyle = '#c42f57';
      ctx.fillRect(x + 8, y + 10, 10, h - 20);
      ctx.fillRect(x + cardW - 18, y + 10, 10, h - 20);

      // 恭賀標題
      ctx.fillStyle = '#b6284d';
      ctx.font = 'bold 16px "Noto Serif TC", "Microsoft JhengHei", serif';
      ctx.textAlign = 'center';
      ctx.fillText('恭賀', x + cardW / 2, y + 26);

      ctx.fillStyle = '#2c2623';
      ctx.font = 'bold 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('115 年大學入學', x + cardW / 2, y + 46);

      // 榜單文字直條示意
      ctx.fillStyle = '#6f2238';
      ctx.font = 'bold 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText(u1, x + cardW / 2, y + 84);
      ctx.fillText(u2, x + cardW / 2, y + 114);

      ctx.fillStyle = '#8b8378';
      ctx.fillRect(x + 34, y + 136, cardW - 68, 3);
      ctx.fillRect(x + 42, y + 146, cardW - 84, 3);

      ctx.strokeStyle = '#b9c0c4';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, cardW, h);
    });
  } else {
    // 進來左側：6 張競賽與科學探究捷報海報
    const leftCards = [
      { tag: '狂賀', title: '全國客家藝文\n競賽榮獲優等', accent: '#3d6ea8', badge: null },
      { tag: '狂賀', title: '全國英文演講\n比賽榮獲佳作', accent: '#c74667', badge: null },
      { tag: '狂賀', title: '全國英文單字\n決賽榮獲佳作', accent: '#487ab5', badge: null },
      { tag: 'CONGRATS', title: '數理及資訊學科\n能力競賽佳作', accent: '#b83c32', badge: '資訊・生物' },
      { tag: '狂賀', title: '桃園市語文競賽\n多項前三名', accent: '#7c559c', badge: null },
      { tag: 'CONGRATS', title: '2026 科學探究\n這樣教我就懂', accent: '#c97828', badge: '團體組 金獎' },
    ];

    leftCards.forEach((c, idx) => {
      const x = startX + idx * (cardW + gap);
      const y = 34;
      const h = 166;

      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x + 3, y + 3, cardW, h);
      ctx.fillStyle = '#fbfaf6';
      ctx.fillRect(x, y, cardW, h);

      ctx.fillStyle = c.accent;
      ctx.font = 'bold 14px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.tag, x + cardW / 2, y + 26);

      ctx.fillStyle = '#2d2722';
      ctx.font = 'bold 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      c.title.split('\n').forEach((line, li) => {
        ctx.fillText(line, x + cardW / 2, y + 54 + li * 20);
      });

      if (c.badge) {
        ctx.fillStyle = c.accent;
        ctx.fillRect(x + 20, y + 96, cardW - 40, 24);
        ctx.fillStyle = '#fffaf2';
        ctx.font = 'bold 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
        ctx.fillText(c.badge, x + cardW / 2, y + 112);
      } else {
        ctx.fillStyle = 'rgba(72, 122, 181, 0.16)';
        ctx.fillRect(x + 18, y + 96, cardW - 36, 42);
      }

      ctx.strokeStyle = '#b9c0c4';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, cardW, h);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 產生貼滿貼紙的電梯門紋理（對照 第一棟進來右邊的電梯.jpg）
 */
function createElevatorDoorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4e5864';
  ctx.fillRect(0, 0, 128, 256);

  // 門縫中線
  ctx.fillStyle = '#252a30';
  ctx.fillRect(62, 0, 4, 256);

  // 繽紛社團與活動貼紙裝飾
  const colors = ['#e25343', '#f2b749', '#49a6d4', '#6bc272', '#f7f4ec', '#d96ca8'];
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const sx = 8 + ((i * 37) % 102);
    const sy = 10 + ((i * 53) % 226);
    const sw = 10 + (i % 4) * 5;
    const sh = 8 + (i % 3) * 5;
    ctx.fillRect(sx, sy, sw, sh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 產生「重要活動訊息」與「校舍平面配置圖」看板紋理
 */
function createLobbyInfoBoardTexture(kind = 'map') {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#485058';
  ctx.fillRect(0, 0, 192, 256);
  ctx.fillStyle = '#eef4f8';
  ctx.fillRect(8, 8, 176, 240);

  if (kind === 'map') {
    ctx.fillStyle = '#1e4b7a';
    ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('校舍平面配置圖', 96, 26);

    ctx.fillStyle = '#2b6cb0';
    ctx.fillRect(20, 38, 152, 34);
    ctx.fillStyle = '#8cc474';
    ctx.fillRect(20, 82, 72, 28);
    ctx.fillStyle = '#7da5d4';
    ctx.fillRect(100, 82, 72, 28);
    ctx.fillStyle = '#e59a9a';
    ctx.fillRect(20, 118, 72, 62);
    ctx.fillStyle = '#7bb8e0';
    ctx.fillRect(100, 118, 72, 62);
    ctx.fillStyle = '#4f8d88';
    ctx.fillRect(20, 190, 42, 46);
    ctx.fillStyle = '#6db6de';
    ctx.fillRect(70, 190, 102, 46);
  } else {
    ctx.fillStyle = '#24292e';
    ctx.fillRect(8, 8, 176, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('重要活動訊息', 96, 24);
    ctx.fillStyle = '#3b73a8';
    ctx.fillRect(24, 52, 144, 170);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMainPortico(cfg, totalHeight, wallColor, bandColor, updaters = []) {
  const group = new THREE.Group();
  const clearH = 9.4; // 配合 2F 跑馬燈基準面（Y = 4.2）整體挑高
  const spandrelH = 5.4; // 上層匾額與雙層山牆立面
  const pierW = 2.25;

  const brickMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.78 });
  const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.75 });
  const stoneBaseMat = new THREE.MeshStandardMaterial({ color: '#9c968d', roughness: 0.85 });
  const copingMat = new THREE.MeshStandardMaterial({ color: '#6b6a68', roughness: 0.72 });

  // 1. 左右兩側主結構：後方 1F 實牆縮短留出東西向走廊入口（G15–L15）＋ 前方獨立角柱
  const rearDepth = cfg.depth - 9.4; // 12.6
  const rearCenterZ = -cfg.depth / 2 + rearDepth / 2; // -4.7
  const corridorGap = 3.7;
  const rear1FDepth = rearDepth - corridorGap; // 8.9
  const rear1FCenterZ = rearCenterZ + corridorGap / 2; // -2.85
  const frontPierW = 1.45;
  const frontPierD = 1.65;
  const frontPierZ = cfg.depth / 2 - frontPierD / 2; // +10.175

  for (const side of [-1, 1]) {
    const px = side * (cfg.width / 2 - pierW / 2);
    const frontPx = side * (cfg.width / 2 - frontPierW / 2);

    // 1F 後段實牆（留出後方 3.7 寬度連通左右翼一樓走廊）
    const rearPier1F = new THREE.Mesh(
      new THREE.BoxGeometry(pierW, 4.2, rear1FDepth),
      brickMat
    );
    rearPier1F.position.set(px, 2.1, rear1FCenterZ);
    rearPier1F.castShadow = true;
    rearPier1F.receiveShadow = true;
    group.add(rearPier1F);

    const rearBase = new THREE.Mesh(
      new THREE.BoxGeometry(pierW + 0.24, 1.05, rear1FDepth + 0.24),
      stoneBaseMat
    );
    rearBase.position.set(px, 0.525, rear1FCenterZ);
    rearBase.castShadow = true;
    rearBase.receiveShadow = true;
    group.add(rearBase);

    // 2F 以上實牆維持完整深度
    const upperPierH = clearH + spandrelH - 4.2;
    const rearPierUpper = new THREE.Mesh(
      new THREE.BoxGeometry(pierW, upperPierH, rearDepth),
      brickMat
    );
    rearPierUpper.position.set(px, 4.2 + upperPierH / 2, rearCenterZ);
    rearPierUpper.castShadow = true;
    rearPierUpper.receiveShadow = true;
    group.add(rearPierUpper);

    // 前方獨立角柱（較細長的方柱，與後段實牆間保留寬敞側面開放通道）
    const frontPier = new THREE.Mesh(
      new THREE.BoxGeometry(frontPierW, clearH + spandrelH, frontPierD),
      brickMat
    );
    frontPier.position.set(frontPx, (clearH + spandrelH) / 2, frontPierZ);
    frontPier.castShadow = true;
    frontPier.receiveShadow = true;
    group.add(frontPier);

    const frontBase = new THREE.Mesh(
      new THREE.BoxGeometry(frontPierW + 0.24, 1.05, frontPierD + 0.24),
      stoneBaseMat
    );
    frontBase.position.set(frontPx, 0.525, frontPierZ);
    frontBase.castShadow = true;
    frontBase.receiveShadow = true;
    group.add(frontBase);

    // 喜慶紅底直幅標語（貼於前方獨立角柱正面）
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, clearH + spandrelH - 1.9, 0.12),
      new THREE.MeshStandardMaterial({ color: '#c43228', roughness: 0.7 })
    );
    banner.position.set(frontPx, (clearH + spandrelH) / 2 + 0.25, cfg.depth / 2 + 0.08);
    group.add(banner);

    // 中廊內側牆面 6 格海報／榮譽榜佈告欄
    const posterMat = new THREE.MeshStandardMaterial({
      map: createPosterBoardTexture(side === 1),
      roughness: 0.55,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#7da5b8', roughness: 0.6 });
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 2.05, rear1FDepth - 0.5),
      [
        side === -1 ? posterMat : frameMat,
        side === 1 ? posterMat : frameMat,
        frameMat,
        frameMat,
        frameMat,
        frameMat,
      ]
    );
    board.position.set(side * (cfg.width / 2 - pierW - 0.08), 2.35, rear1FCenterZ);
    group.add(board);
  }

  // 左側轉角「鎮高高飛 放眼未來」圓形壁畫
  const muralDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 24),
    new THREE.MeshStandardMaterial({ color: '#e6d8bd', roughness: 0.6 })
  );
  muralDisc.position.set(-cfg.width / 2 + pierW / 2, 2.35, rear1FCenterZ - rear1FDepth / 2 - 0.04);
  muralDisc.rotation.y = Math.PI;
  group.add(muralDisc);

  // 右側獨立電梯間塔體（位於 AK56–AL57：世界座標 X = 12.6, Z = 40.2，相對本體 x = +6.6, z = -13.3）
  const elevX = 12.6 - cfg.x;
  const elevZ = 40.2 - cfg.z;
  const elevW = 3.6;
  const elevD = 3.8;
  const elevH = 14.2;

  const elevTower = new THREE.Mesh(
    new THREE.BoxGeometry(elevW, elevH, elevD),
    brickMat
  );
  elevTower.position.set(elevX, elevH / 2, elevZ);
  elevTower.castShadow = true;
  elevTower.receiveShadow = true;
  group.add(elevTower);

  // 貼滿貼紙的電梯門（朝西面向中央走道）與無障礙電梯藍標誌、重要活動訊息看板（對照 第一棟進來右邊的電梯.jpg）
  const elevDoor = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 2.45, 0.12),
    new THREE.MeshStandardMaterial({ map: createElevatorDoorTexture(), roughness: 0.45 })
  );
  elevDoor.rotation.y = -Math.PI / 2;
  elevDoor.position.set(elevX - elevW / 2 - 0.05, 1.225, elevZ + 0.72);
  group.add(elevDoor);

  const elevSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.45, 0.45),
    new THREE.MeshStandardMaterial({ color: '#1f5ca8', roughness: 0.4 })
  );
  elevSign.position.set(elevX - elevW / 2 - 0.06, 2.72, elevZ + 0.72);
  group.add(elevSign);

  const infoBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 1.85, 1.45),
    new THREE.MeshStandardMaterial({ map: createLobbyInfoBoardTexture('info'), roughness: 0.5 })
  );
  infoBoard.position.set(elevX - elevW / 2 - 0.04, 1.9, elevZ - 0.95);
  group.add(infoBoard);

  // 電梯東側延伸小建築（位於 AM56–AN57：世界座標 X = 14.4..20.0, Z = 37.5..41.2，實牆不設門）
  const extW = 5.6;
  const extD = 3.7;
  const extX = 17.2 - cfg.x;
  const extZ = 39.35 - cfg.z;
  const extBlock = new THREE.Mesh(
    new THREE.BoxGeometry(extW, elevH, extD),
    brickMat
  );
  extBlock.position.set(extX, elevH / 2, extZ);
  extBlock.castShadow = true;
  extBlock.receiveShadow = true;
  group.add(extBlock);

  // 電梯南側牆面（AK58 與 AL58 中間，X = 12.5）掛設真實「114校舍平面配置圖」看板
  const mapFrame = new THREE.Mesh(
    new THREE.BoxGeometry(1.68, 2.38, 0.08),
    new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.55 })
  );
  mapFrame.position.set(12.5 - cfg.x, 1.92, elevZ + elevD / 2 + 0.04);
  group.add(mapFrame);

  const realMapTex = new THREE.TextureLoader().load('54_20250912172723_114校舍平面配置圖.jpg');
  realMapTex.colorSpace = THREE.SRGBColorSpace;
  const mapBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.56, 2.26),
    new THREE.MeshStandardMaterial({ map: realMapTex, roughness: 0.48 })
  );
  mapBoard.position.set(12.5 - cfg.x, 1.92, elevZ + elevD / 2 + 0.085);
  group.add(mapBoard);

  // 2. 中廊兩側各 4 根圓柱列柱（共 8 根，前 3 排位於門廳挑高區、僅第 4 排位於 59 列中心 Z=46.25 穿越 2F 樓板，不擋後方走廊）
  const colMat = new THREE.MeshStandardMaterial({ color: '#b46555', roughness: 0.72 });
  const zRows = [cfg.depth / 2 - 2.2, 3.9, -1.0, -7.25];
  for (const cz of zRows) {
    for (const cx of [-3.2, 3.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, clearH, 14), colMat);
      col.position.set(cx, clearH / 2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);

      const colBase = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 1.05, 14), stoneBaseMat);
      colBase.position.set(cx, 0.525, cz);
      group.add(colBase);
    }
  }

  // 3. 中廊內部橫跨門額：「禮義廉恥」＋向左滾動綠色 LED 跑馬燈（回復原高度，下緣 Y = 4.20 為真正 2F 基準面）
  const floor2Y = 4.2;
  const liyiMat = new THREE.MeshStandardMaterial({ map: createLiyiTexture(), roughness: 0.65 });
  const liyiBeam = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width - pierW * 2, 2.1, 0.65),
    [brickMat, brickMat, bandMat, bandMat, liyiMat, brickMat]
  );
  liyiBeam.position.set(0, 5.25, -1.6);
  liyiBeam.castShadow = true;
  group.add(liyiBeam);

  // 後段（z < -1.6）二樓樓板對齊 Y = 4.20，與兩翼及迎風川廊 2F 銜接
  const rear2FSlab = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width - pierW * 2, 0.32, cfg.depth / 2 - 1.6),
    bandMat
  );
  rear2FSlab.position.set(0, floor2Y, -cfg.depth / 4 - 0.8);
  rear2FSlab.castShadow = true;
  rear2FSlab.receiveShadow = true;
  group.add(rear2FSlab);

  const marqueeTex = createMarqueeTexture();
  const marqueeScreen = new THREE.Mesh(
    new THREE.PlaneGeometry((cfg.width - pierW * 2) * 0.86, 0.52),
    new THREE.MeshBasicMaterial({ map: marqueeTex })
  );
  marqueeScreen.position.set(0, 4.72, -1.26);
  group.add(marqueeScreen);
  updaters.push((dt) => {
    marqueeTex.offset.x = (marqueeTex.offset.x + dt * 0.14) % 1;
  });

  // 中廊上方 3F 內縮走廊牆（配合 2F 基準面調高至 Y = 7.6）
  const innerWallTex = createFacadeTexture(wallColor, bandColor, 1, cfg.width - pierW * 2, 2, true);
  const innerWall = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width - pierW * 2, 2.6, 0.8),
    new THREE.MeshStandardMaterial({ map: innerWallTex, roughness: 0.8 })
  );
  innerWall.position.set(0, 7.6, -cfg.depth / 4);
  innerWall.castShadow = true;
  group.add(innerWall);

  // 4. 中廊花崗岩鋪面、半圓弧台階、紅地毯與左側斜坡花台（對照 第一棟左側.jpg & 第一棟左側-2.jpg）
  const lobbyFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.width - pierW * 2 + 0.4, cfg.depth),
    new THREE.MeshStandardMaterial({ color: '#b4b2ae', roughness: 0.72 })
  );
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(0, 0.04, 0);
  lobbyFloor.receiveShadow = true;
  group.add(lobbyFloor);

  // 左右兩側對稱斜坡道與花台配置（輪椅無障礙斜坡＋紅磚綠籬花台＋寬斜坡＋前方水泥石座與 3 紅花盆）
  const railMat = new THREE.MeshStandardMaterial({ color: '#b7c0c7', metalness: 0.65, roughness: 0.3 });
  const wcRampMat = new THREE.MeshStandardMaterial({ color: '#cfcbc2', roughness: 0.85 });
  const carRampMat = new THREE.MeshStandardMaterial({ color: '#c4c0b8', roughness: 0.85 });
  const brickPlanterMat = new THREE.MeshStandardMaterial({ color: '#9c4f3d', roughness: 0.82 });
  const capStoneMat = new THREE.MeshStandardMaterial({ color: '#c4bfb6', roughness: 0.85 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#4d7c3f', roughness: 0.9 });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#beb9b0', roughness: 0.85 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#5b8f42', roughness: 0.9 });
  const potMat = new THREE.MeshStandardMaterial({ color: '#c9c4ba', roughness: 0.85 });
  const redFlowerMat = new THREE.MeshStandardMaterial({ color: '#d83a2e', roughness: 0.85 });

  function makeRampMesh(len, depth, topY, mat, side) {
    const s = new THREE.Shape();
    if (side === -1) {
      s.moveTo(0, 0.03);
      s.lineTo(len, 0.03);
      s.lineTo(len, topY);
    } else {
      s.moveTo(0, 0.03);
      s.lineTo(len, 0.03);
      s.lineTo(0, topY);
    }
    s.closePath();
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  for (const side of [-1, 1]) {
    // 1. 輪椅無障礙斜坡＋不鏽鋼扶手（長 11.2）
    const wcRampLen = 11.2;
    const wcRamp = makeRampMesh(wcRampLen, 1.55, 0.28, wcRampMat, side);
    const wcX = side === -1 ? -cfg.width / 2 - 11.4 : cfg.width / 2 + 0.2;
    wcRamp.position.set(wcX, 0, 1.65);
    group.add(wcRamp);

    const railBar = new THREE.Mesh(new THREE.BoxGeometry(wcRampLen, 0.08, 0.08), railMat);
    railBar.position.set(wcX + wcRampLen / 2, 0.9, 3.15);
    group.add(railBar);

    // 2. 輪椅斜坡與寬斜坡之間的「紅磚長花台＋綠籬」（長 10.6）
    const hedgeW = 10.6;
    const hedgeCenterX = side * (cfg.width / 2 + 6.1);
    const planterBase = new THREE.Mesh(new THREE.BoxGeometry(hedgeW, 0.55, 1.1), brickPlanterMat);
    planterBase.position.set(hedgeCenterX, 0.275, 3.8);
    planterBase.castShadow = true;
    planterBase.receiveShadow = true;
    group.add(planterBase);

    const planterCap = new THREE.Mesh(new THREE.BoxGeometry(hedgeW + 0.14, 0.1, 1.2), capStoneMat);
    planterCap.position.set(hedgeCenterX, 0.58, 3.8);
    group.add(planterCap);

    const midHedge = new THREE.Mesh(new THREE.BoxGeometry(hedgeW - 0.3, 0.65, 0.86), hedgeMat);
    midHedge.position.set(hedgeCenterX, 0.92, 3.8);
    midHedge.castShadow = true;
    midHedge.receiveShadow = true;
    group.add(midHedge);

    // 3. 車子／行人寬斜坡道（總長 8.2，外側段 7.4）
    const carRampLen = 8.2;
    const carRamp = makeRampMesh(carRampLen, 4.2, 0.24, carRampMat, side);
    const carX = side === -1 ? -cfg.width / 2 - 7.4 : cfg.width / 2 - 0.8;
    carRamp.position.set(carX, 0, 4.5);
    group.add(carRamp);

    // 4. 前方石座花台（與斜坡外側等長：7.4）＋綠叢＋緊貼前側橫向排列的 3 個紅花盆
    const curbPlanterW = 7.4;
    const curbPlanterX = side * (cfg.width / 2 + curbPlanterW / 2);
    const curbPlanter = new THREE.Mesh(new THREE.BoxGeometry(curbPlanterW, 0.56, 1.4), curbMat);
    curbPlanter.position.set(curbPlanterX, 0.28, frontPierZ + 0.1);
    curbPlanter.castShadow = true;
    curbPlanter.receiveShadow = true;
    group.add(curbPlanter);

    const curbShrub = new THREE.Mesh(new THREE.BoxGeometry(curbPlanterW - 0.5, 0.45, 1.0), shrubMat);
    curbShrub.position.set(curbPlanterX, 0.68, frontPierZ + 0.1);
    curbShrub.castShadow = true;
    group.add(curbShrub);

    for (let i = 0; i < 3; i++) {
      const px = side * (cfg.width / 2 + 3.65 - i * 1.3);
      const pot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.36, 0.72), potMat);
      pot.position.set(px, 0.18, frontPierZ + 1.28);
      pot.castShadow = true;
      group.add(pot);

      const flower = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 0.58), redFlowerMat);
      flower.position.set(px, 0.42, frontPierZ + 1.28);
      group.add(flower);
    }
  }

  const apron = new THREE.Mesh(
    new THREE.CylinderGeometry(cfg.width * 0.44, cfg.width * 0.46, 0.2, 24, 1, false, -Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#d7d1c7', roughness: 0.85 })
  );
  apron.position.set(0, 0.1, cfg.depth / 2 - 0.1);
  apron.receiveShadow = true;
  group.add(apron);

  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, cfg.depth + 3.2),
    new THREE.MeshStandardMaterial({ color: '#a82c32', roughness: 0.85 })
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.21, 1.2);
  carpet.receiveShadow = true;
  group.add(carpet);

  // 5. 上層匾額牆面層（無橫樑切斷，緊接內外雙層山牆）
  const spandrelBody = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width - pierW * 2 + 0.1, spandrelH, cfg.depth),
    brickMat
  );
  spandrelBody.position.set(0, clearH + spandrelH / 2, 0);
  spandrelBody.castShadow = true;
  spandrelBody.receiveShadow = true;
  group.add(spandrelBody);

  // 「桃園市立平鎮高中」正面匾額（位於山牆正下方）
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width - pierW * 2 - 0.2, 1.85, 0.26),
    new THREE.MeshStandardMaterial({ map: createSignboardTexture(), roughness: 0.5 })
  );
  signMesh.position.set(0, clearH + spandrelH - 1.55, cfg.depth / 2 + 0.14);
  group.add(signMesh);

  // 6. 雙層三角形山牆屋頂（內層小山牆線板框住圓形校徽 + 外層主山牆灰石壓頂）
  const gableBaseY = clearH + spandrelH;
  const gablePeakH = 4.2;
  const halfW = cfg.width / 2 + 0.25;

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-halfW, 0);
  gableShape.lineTo(0, gablePeakH);
  gableShape.lineTo(halfW, 0);
  gableShape.closePath();

  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: cfg.depth + 0.2,
    bevelEnabled: false,
  });
  gableGeo.translate(0, 0, -(cfg.depth + 0.2) / 2);
  const gableMesh = new THREE.Mesh(gableGeo, brickMat);
  gableMesh.position.y = gableBaseY;
  gableMesh.castShadow = true;
  gableMesh.receiveShadow = true;
  group.add(gableMesh);

  // 外層主山牆壓頂線板
  const slopeLen = Math.hypot(halfW, gablePeakH) + 0.45;
  const slopeAngle = Math.atan2(gablePeakH, halfW);
  for (const side of [-1, 1]) {
    const eave = new THREE.Mesh(
      new THREE.BoxGeometry(slopeLen, 0.52, cfg.depth + 0.85),
      copingMat
    );
    eave.position.set(side * (halfW / 2), gableBaseY + gablePeakH / 2 + 0.16, 0);
    eave.rotation.z = -side * slopeAngle;
    eave.castShadow = true;
    group.add(eave);

    // 內層小山牆灰石飾條（框住校徽，對照學校正面-2.jpg）
    const innerSlopeLen = Math.hypot(halfW * 0.68, gablePeakH * 0.65);
    const innerEave = new THREE.Mesh(
      new THREE.BoxGeometry(innerSlopeLen, 0.36, 0.35),
      copingMat
    );
    innerEave.position.set(side * (halfW * 0.34), gableBaseY + (gablePeakH * 0.65) / 2 - 0.15, cfg.depth / 2 + 0.15);
    innerEave.rotation.z = -side * slopeAngle;
    group.add(innerEave);
  }

  // 山牆正中央圓形校徽
  const emblem = new THREE.Mesh(
    new THREE.CircleGeometry(0.92, 24),
    new THREE.MeshStandardMaterial({ map: createEmblemTexture(), roughness: 0.45 })
  );
  emblem.position.set(0, gableBaseY + 1.25, cfg.depth / 2 + 0.18);
  group.add(emblem);

  return group;
}

function makeGuardhouseBoothShape(inset = 0) {
  const s = new THREE.Shape();
  // 僅左側警衛室本體為封閉量體，右側折角雨遮下方保留開放給學生穿行
  s.moveTo(-6.0 + inset, -1.8 + inset);
  s.lineTo(0.4 - inset, -1.8 + inset);
  s.lineTo(0.4 - inset, 1.8 - inset);
  s.lineTo(-6.0 + inset, 1.8 - inset);
  s.closePath();
  return s;
}

function makeGuardhouseCanopyShape() {
  const s = new THREE.Shape();
  // 整座折角深灰雨遮（覆蓋左側警衛亭與右側學生人行通道）
  s.moveTo(-6.65, -2.45);
  s.lineTo(0.55, -2.45);
  s.lineTo(6.85, 0.35);
  s.lineTo(6.85, 4.85);
  s.lineTo(-0.35, 2.45);
  s.lineTo(-6.65, 2.45);
  s.closePath();
  return s;
}

function buildAngledGuardhouse(cfg) {
  const group = new THREE.Group();
  const h = cfg.height ?? 4.5;

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#aba397', roughness: 0.85 });
  const brickMat = new THREE.MeshStandardMaterial({ color: cfg.wallColor ?? '#a84e3d', roughness: 0.78 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#385466', roughness: 0.28, metalness: 0.2 });
  const noticeGlassMat = new THREE.MeshStandardMaterial({ color: '#c8d6dc', roughness: 0.35 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: cfg.bandColor ?? '#2a2d32', roughness: 0.65 });
  const redBannerMat = new THREE.MeshStandardMaterial({ color: '#c43228', roughness: 0.7 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#dfd6c5', roughness: 0.78 });

  // 1. 左側警衛亭石材底座（右側留空作為人行通道）
  const baseGeo = new THREE.ExtrudeGeometry(makeGuardhouseBoothShape(0), {
    depth: h * 0.34,
    bevelEnabled: false,
  });
  baseGeo.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // 2. 左側警衛亭玻璃窗帶
  const glassGeo = new THREE.ExtrudeGeometry(makeGuardhouseBoothShape(0.2), {
    depth: h * 0.44,
    bevelEnabled: false,
  });
  glassGeo.rotateX(-Math.PI / 2);
  const glassBand = new THREE.Mesh(glassGeo, glassMat);
  glassBand.position.y = h * 0.34;
  glassBand.castShadow = true;
  group.add(glassBand);

  // 3. 整座折角厚實深灰平頂雨遮（跨過右側人行通道）
  const roofGeo = new THREE.ExtrudeGeometry(makeGuardhouseCanopyShape(), {
    depth: 0.85,
    bevelEnabled: false,
  });
  roofGeo.rotateX(-Math.PI / 2);
  const canopy = new THREE.Mesh(roofGeo, canopyMat);
  canopy.position.y = h * 0.78;
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  group.add(canopy);

  // 4. 左側正面榮譽榜紅底牆與玻璃佈告欄框
  const honorWall = new THREE.Mesh(new THREE.BoxGeometry(5.8, h * 0.78, 0.3), redBannerMat);
  honorWall.position.set(-2.9, h * 0.42, 1.9);
  honorWall.castShadow = true;
  group.add(honorWall);

  const noticeBox = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.35, 0.14), noticeGlassMat);
  noticeBox.position.set(-2.9, h * 0.44, 2.06);
  group.add(noticeBox);

  // 5. 右側折角末端紅磚門柱（支撐雨遮右端，中間完全留空讓學生走進校園）
  const gatePost = new THREE.Mesh(new THREE.BoxGeometry(1.5, h * 0.82, 1.5), brickMat);
  gatePost.position.set(6.0, h * 0.41, -2.5);
  gatePost.castShadow = true;
  gatePost.receiveShadow = true;
  group.add(gatePost);

  const postPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.4, 0.12), creamMat);
  postPlaque.position.set(6.0, h * 0.44, -1.72);
  group.add(postPlaque);

  group.position.set(cfg.x, 0, cfg.z);
  if (cfg.rotationY) group.rotation.y = cfg.rotationY;
  return group;
}

function buildGateMonument(cfg) {
  const group = new THREE.Group();
  const h = cfg.height ?? 9.8;
  const w = cfg.width ?? 4.0;

  const brickMat = new THREE.MeshStandardMaterial({ color: cfg.wallColor ?? '#a84e3d', roughness: 0.78 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: cfg.bandColor ?? '#d8cfc1', roughness: 0.8 });
  const copingMat = new THREE.MeshStandardMaterial({ color: '#6b6a68', roughness: 0.72 });

  // 1. 階梯式石材底座
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.64, w * 0.68, 0.75, 20), stoneMat);
  base1.position.y = 0.375;
  base1.castShadow = true;
  base1.receiveShadow = true;
  group.add(base1);

  const base2 = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.6, w * 0.95), stoneMat);
  base2.position.y = 1.05;
  base2.castShadow = true;
  group.add(base2);

  // 2. 主體圓弧紅磚柱體 + 左右兩側階梯磚柱翼（對照校園入口2.png 立體輪廓）
  const towerH = h * 0.72;
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.46, w * 0.48, towerH, 20), brickMat);
  tower.position.set(0, 1.3 + towerH / 2, -0.2);
  tower.castShadow = true;
  tower.receiveShadow = true;
  group.add(tower);

  for (const side of [-1, 1]) {
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, towerH + 0.35, w * 0.5), brickMat);
    pilaster.position.set(side * (w * 0.37), 1.3 + (towerH + 0.35) / 2, 0.96);
    pilaster.castShadow = true;
    pilaster.receiveShadow = true;
    group.add(pilaster);
  }

  // 3. 頂部石材橫飾帶（簷口）
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w * 1.1, 0.48, w * 0.82), stoneMat);
  cornice.position.set(0, 1.3 + towerH + 0.25, 0.48);
  cornice.castShadow = true;
  group.add(cornice);

  // 4. 鑲嵌於兩側磚柱翼之間的垂直校名石碑（「桃園市立平鎮高級中等學校」，凸出於圓柱前端）
  const plaqueFrontMat = new THREE.MeshStandardMaterial({
    map: createMonumentPlaqueTexture(),
    roughness: 0.65,
  });
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.5, towerH * 0.88, 0.38),
    [stoneMat, stoneMat, stoneMat, stoneMat, plaqueFrontMat, stoneMat]
  );
  plaque.position.set(0, 1.3 + towerH * 0.5, 1.86);
  plaque.castShadow = true;
  group.add(plaque);

  // 5. 柱頂小人字山牆壓頂造型（呼應主建物山牆）
  const capBaseY = 1.3 + towerH + 0.48;
  const capPeakH = 1.45;
  const halfCapW = w * 0.54;
  const capShape = new THREE.Shape();
  capShape.moveTo(-halfCapW, 0);
  capShape.lineTo(0, capPeakH);
  capShape.lineTo(halfCapW, 0);
  capShape.closePath();

  const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: w * 0.55, bevelEnabled: false });
  capGeo.translate(0, 0, -w * 0.1);
  const capMesh = new THREE.Mesh(capGeo, brickMat);
  capMesh.position.y = capBaseY;
  capMesh.castShadow = true;
  group.add(capMesh);

  const eaveLen = Math.hypot(halfCapW, capPeakH) + 0.25;
  const eaveAngle = Math.atan2(capPeakH, halfCapW);
  for (const side of [-1, 1]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(eaveLen, 0.32, w * 0.68), copingMat);
    eave.position.set(side * (halfCapW / 2), capBaseY + capPeakH / 2 + 0.08, 0.18);
    eave.rotation.z = -side * eaveAngle;
    eave.castShadow = true;
    group.add(eave);
  }

  group.position.set(cfg.x, 0, cfg.z);
  if (cfg.rotationY) group.rotation.y = cfg.rotationY;
  return group;
}

/**
 * 川廊大廳雙坡山牆的幾何（與 buildMainPortico 使用同一組常數）。
 * 站立面為磚砌斜面加上壓頂線板厚度在鉛直方向的分量。
 */
function getPorticoGableSpec(b) {
  const clearH = 9.4;
  const spandrelH = 5.4;
  const gableBaseY = clearH + spandrelH; // 14.8
  const gablePeakH = 4.2;
  const halfW = b.width / 2 + 0.25;
  const halfD = (b.depth + 0.2) / 2;
  const slopeAngle = Math.atan2(gablePeakH, halfW);
  const copingY = 0.16 + 0.26 * Math.cos(slopeAngle);
  return {
    cx: b.x,
    cz: b.z,
    halfW,
    halfD,
    gableBaseY,
    gablePeakH,
    copingY,
    eaveY: gableBaseY + copingY,
    peakY: gableBaseY + gablePeakH + copingY,
  };
}

function porticoGableHeightAt(spec, x, z) {
  const t = 1 - Math.abs(x - spec.cx) / spec.halfW;
  if (t < 0) return null;
  return spec.gableBaseY + spec.gablePeakH * t + spec.copingY;
}

function getBuildingTopHeight(b) {
  // 建築頂部（含女兒牆／水塔／樓梯間餘量），供飛越判斷
  if (b.roofType === 'gable-portico') return getPorticoGableSpec(b).peakY;
  const floorHeight = b.height ? b.height / Math.max(1, b.floors || 1) : 3.55;
  const total = b.height ?? (b.floors || 4) * floorHeight;
  return total + 4.5;
}

/**
 * 可站立的屋頂高度：平屋頂為頂板高度；有太陽能板的屋頂以板面為站立面（頂板 + 約 0.43）。
 * 山牆川廊改由斜面高度函式處理，此處仍回傳 null；警衛室、校門柱不可站立。
 */
function getBuildingWallHeight(b) {
  const floorHeight = b.height ? b.height / Math.max(1, b.floors || 1) : 3.55;
  return b.height ?? (b.floors || 4) * floorHeight;
}

function getBuildingRoofSurface(b) {
  if (['gable-portico', 'angled-guardhouse', 'gate-monument'].includes(b.roofType)) return null;
  const floorHeight = b.height ? b.height / Math.max(1, b.floors || 1) : 3.55;
  const total = b.height ?? (b.floors || 4) * floorHeight;
  const solar = b.roofType === 'solar' || b.roofType === 'gym-solar';
  return total + (solar ? 0.43 : 0);
}

function buildBuildingVolume(cfg, updaters = []) {
  if (cfg.roofType === 'gable-portico') {
    const floorHeight = 3.22;
    const totalHeight = (cfg.floors || 4) * floorHeight;
    const portico = buildMainPortico(cfg, totalHeight, cfg.wallColor ?? '#a84c3b', cfg.bandColor ?? '#e6dac8', updaters);
    portico.position.set(cfg.x, 0, cfg.z);
    if (cfg.rotationY) portico.rotation.y = cfg.rotationY;
    return portico;
  }

  if (cfg.roofType === 'angled-guardhouse') {
    return buildAngledGuardhouse(cfg);
  }

  if (cfg.roofType === 'gate-monument') {
    return buildGateMonument(cfg);
  }

  const group = new THREE.Group();
  const floorHeight = cfg.height ? cfg.height / Math.max(1, cfg.floors || 1) : 3.55;
  const totalHeight = cfg.height ?? (cfg.floors || 4) * floorHeight;

  const wallColor = cfg.wallColor ?? '#a85644';
  const bandColor = cfg.bandColor ?? '#ebe3d5';
  const floors = cfg.floors ?? 4;

  if (cfg.backCorridorDepth && floors > 1) {
    // 1F 退縮保留後側開放走廊（G15–L15），2F 以上維持完整進深
    const firstFloorH = 4.2;
    const upperFloors = floors - 1;
    const upperH = totalHeight - firstFloorH;
    const enclosedDepth = cfg.depth - cfg.backCorridorDepth;

    const upperFrontTex = createFacadeTexture(wallColor, bandColor, upperFloors, cfg.width, cfg.windowCols ?? null, Boolean(cfg.shortTopWindows));
    const upperSideTex = createFacadeTexture(wallColor, bandColor, upperFloors, cfg.depth, cfg.sideWindowCols ?? null, Boolean(cfg.shortTopWindows));
    const upperFrontMat = createFacadeMaterial(upperFrontTex);
    const upperSideMat = createFacadeMaterial(upperSideTex);
    const roofMat = new THREE.MeshStandardMaterial({ color: cfg.roofColor ?? '#c8c4bc', roughness: 0.88 });

    const upperBody = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width, upperH, cfg.depth),
      [upperSideMat, upperSideMat, roofMat, roofMat, upperFrontMat, upperFrontMat]
    );
    upperBody.position.y = firstFloorH + upperH / 2;
    upperBody.castShadow = true;
    upperBody.receiveShadow = true;
    group.add(upperBody);

    // 1F 室內空間量體（靠前側 +Z）
    const f1FrontTex = createFacadeTexture(wallColor, bandColor, 1, cfg.width, cfg.windowCols ?? null, false);
    const f1SideTex = createFacadeTexture(wallColor, bandColor, 1, enclosedDepth, Math.max(2, (cfg.sideWindowCols ?? 3) - 1), false);
    const f1FrontMat = createFacadeMaterial(f1FrontTex);
    const f1SideMat = createFacadeMaterial(f1SideTex);

    const lowerBody = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width, firstFloorH, enclosedDepth),
      [f1SideMat, f1SideMat, roofMat, roofMat, f1FrontMat, f1FrontMat]
    );
    lowerBody.position.set(0, firstFloorH / 2, cfg.backCorridorDepth / 2);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    group.add(lowerBody);

    // 1F 後側開放走廊地坪與紅磚方柱列（對照 第一棟進來左/右邊走廊.jpg）
    const corrFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(cfg.width, cfg.backCorridorDepth),
      new THREE.MeshStandardMaterial({ color: '#c4c2be', roughness: 0.76 })
    );
    corrFloor.rotation.x = -Math.PI / 2;
    corrFloor.position.set(0, 0.04, -cfg.depth / 2 + cfg.backCorridorDepth / 2);
    corrFloor.receiveShadow = true;
    group.add(corrFloor);

    const brickPillarMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.8 });
    const pillarCount = Math.max(3, Math.round(cfg.width / 4.5) + 1);
    for (let i = 0; i < pillarCount; i++) {
      const px = -cfg.width / 2 + 0.55 + i * ((cfg.width - 1.1) / (pillarCount - 1));
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, firstFloorH, 0.85), brickPillarMat);
      pillar.position.set(px, firstFloorH / 2, -cfg.depth / 2 + 0.45);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      group.add(pillar);
    }
  } else {
    const frontTex = createFacadeTexture(
      wallColor,
      bandColor,
      floors,
      cfg.width,
      cfg.windowCols ?? null,
      Boolean(cfg.shortTopWindows)
    );
    const sideTex = createFacadeTexture(
      wallColor,
      bandColor,
      floors,
      cfg.depth,
      cfg.sideWindowCols ?? null,
      Boolean(cfg.shortTopWindows)
    );

    const frontMat = createFacadeMaterial(frontTex);
    const sideMat = createFacadeMaterial(sideTex);
    const roofMat = new THREE.MeshStandardMaterial({
      color: cfg.roofColor ?? '#c8c4bc',
      roughness: 0.88,
    });

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width, totalHeight, cfg.depth),
      [sideMat, sideMat, roofMat, roofMat, frontMat, frontMat]
    );
    body.position.y = totalHeight / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
  }

  // 行政大樓兩翼斜坡與花台已由川廊大廳左右對稱統一配置

  // 2. 微縮建築立體凹凸細節：實體層間飾帶（腰線）與垂直壁柱
  const ledgeMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.75 });
  const pilasterMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.84 });
  const floorH = totalHeight / Math.max(1, floors);
  const ledgeOut = 0.14;
  const ledgeH = 0.18;

  for (let f = 1; f < floors; f++) {
    const ly = f * floorH;
    // 若有 1F 退縮走廊，1F 與 2F 交界處的後側飾帶需配合上層進深
    const ledge = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width + ledgeOut * 2, ledgeH, cfg.depth + ledgeOut * 2),
      ledgeMat
    );
    ledge.position.y = ly;
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    group.add(ledge);
  }

  // 前後立面垂直結構壁柱（打破純平面方塊感，產生斜射光影節奏）
  const pilasterCount = Math.max(3, Math.round(cfg.width / 8) + 1);
  const pilasterDepth = 0.14;
  const pilasterW = 0.34;
  const pilasterStartY = cfg.backCorridorDepth && floors > 1 ? 4.2 : 0;
  const pilasterH = totalHeight - pilasterStartY;
  if (pilasterH > 0.5) {
    const pilGeo = new THREE.BoxGeometry(pilasterW, pilasterH, pilasterDepth);
    for (let i = 0; i < pilasterCount; i++) {
      const px = -cfg.width / 2 + 0.35 + i * ((cfg.width - 0.7) / (pilasterCount - 1));
      const pFrontPil = new THREE.Mesh(pilGeo, pilasterMat);
      pFrontPil.position.set(px, pilasterStartY + pilasterH / 2, cfg.depth / 2 + pilasterDepth / 2 - 0.02);
      pFrontPil.castShadow = true;
      pFrontPil.receiveShadow = true;
      group.add(pFrontPil);

      const pBackPil = new THREE.Mesh(pilGeo, pilasterMat);
      pBackPil.position.set(px, pilasterStartY + pilasterH / 2, -cfg.depth / 2 - pilasterDepth / 2 + 0.02);
      pBackPil.castShadow = true;
      pBackPil.receiveShadow = true;
      group.add(pBackPil);
    }
  }

  // 3. 屋頂女兒牆（Parapet）＋ 立體壓頂屋簷（Coping）
  const parapetH = 0.44;
  const parapetMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.8 });
  const copingMat = new THREE.MeshStandardMaterial({ color: '#9e978c', roughness: 0.72 });
  const parapetThick = 0.32;
  const copingOverhang = 0.12;

  const pFront = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, parapetH, parapetThick), parapetMat);
  pFront.position.set(0, totalHeight + parapetH / 2, cfg.depth / 2 - parapetThick / 2);
  pFront.castShadow = true;
  pFront.receiveShadow = true;
  group.add(pFront);

  const pBack = pFront.clone();
  pBack.position.z = -cfg.depth / 2 + parapetThick / 2;
  group.add(pBack);

  const pLeft = new THREE.Mesh(new THREE.BoxGeometry(parapetThick, parapetH, cfg.depth), parapetMat);
  pLeft.position.set(-cfg.width / 2 + parapetThick / 2, totalHeight + parapetH / 2, 0);
  pLeft.castShadow = true;
  pLeft.receiveShadow = true;
  group.add(pLeft);

  const pRight = pLeft.clone();
  pRight.position.x = cfg.width / 2 - parapetThick / 2;
  group.add(pRight);

  // 屋頂壓頂框線（微突出的模型邊緣感）
  const cFront = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + copingOverhang * 2, 0.12, parapetThick + copingOverhang),
    copingMat
  );
  cFront.position.set(0, totalHeight + parapetH + 0.06, cfg.depth / 2 - parapetThick / 2 + copingOverhang * 0.35);
  cFront.castShadow = true;
  group.add(cFront);

  const cBack = cFront.clone();
  cBack.position.z = -cfg.depth / 2 + parapetThick / 2 - copingOverhang * 0.35;
  group.add(cBack);

  const cLeft = new THREE.Mesh(
    new THREE.BoxGeometry(parapetThick + copingOverhang, 0.12, cfg.depth + copingOverhang * 2),
    copingMat
  );
  cLeft.position.set(-cfg.width / 2 + parapetThick / 2 - copingOverhang * 0.35, totalHeight + parapetH + 0.06, 0);
  cLeft.castShadow = true;
  group.add(cLeft);

  const cRight = cLeft.clone();
  cRight.position.x = cfg.width / 2 - parapetThick / 2 + copingOverhang * 0.35;
  group.add(cRight);

  // 4. 樓梯間突出塔體 ＋ 屋頂小水塔與壓頂
  if (cfg.stairTower) {
    const st = cfg.stairTower;
    const stairH = totalHeight + 1.4;
    const stairMesh = new THREE.Mesh(
      new THREE.BoxGeometry(st.w, stairH, st.d),
      new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.8 })
    );
    stairMesh.position.set(st.offsetX, stairH / 2, st.offsetZ);
    stairMesh.castShadow = true;
    stairMesh.receiveShadow = true;
    group.add(stairMesh);

    const stairCap = new THREE.Mesh(
      new THREE.BoxGeometry(st.w + 0.28, 0.16, st.d + 0.28),
      copingMat
    );
    stairCap.position.set(st.offsetX, stairH + 0.08, st.offsetZ);
    stairCap.castShadow = true;
    group.add(stairCap);

    // 塔頂不鏽鋼水塔（微縮細節）
    const tankMat = new THREE.MeshStandardMaterial({ color: '#c4cad0', roughness: 0.35, metalness: 0.55 });
    const tankGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.95, 10);
    for (const dx of [-0.55, 0.55]) {
      const tank = new THREE.Mesh(tankGeo, tankMat);
      tank.position.set(st.offsetX + dx, stairH + 0.16 + 0.475, st.offsetZ);
      tank.castShadow = true;
      group.add(tank);
    }
  }

  // 4. 屋頂太陽光電板陣列（對照新空拍圖）
  if (cfg.roofType === 'solar' || cfg.roofType === 'gym-solar') {
    const solarTex = createSolarTexture(
      Math.max(2, Math.round(cfg.width / 6)),
      Math.max(1, Math.round(cfg.depth / 6))
    );
    const solarMat = new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.35,
      metalness: 0.35,
    });

    if (cfg.roofType === 'gym-solar') {
      const rows = 4;
      const rowDepth = (cfg.depth - 4) / rows - 0.8;
      for (let r = 0; r < rows; r++) {
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(cfg.width - 3.2, 0.16, rowDepth),
          solarMat
        );
        const zPos = -cfg.depth / 2 + 2.5 + r * ((cfg.depth - 4) / rows) + rowDepth / 2;
        panel.position.set(0, totalHeight + 0.35, zPos);
        panel.rotation.x = 0.08;
        panel.castShadow = true;
        group.add(panel);
      }
    } else {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.width - 2.2, 0.18, cfg.depth - 2.2),
        solarMat
      );
      panel.position.y = totalHeight + 0.34;
      panel.rotation.x = 0.04;
      panel.castShadow = true;
      group.add(panel);
    }
  }

  group.position.set(cfg.x, 0, cfg.z);
  if (cfg.rotationY) group.rotation.y = cfg.rotationY;
  return group;
}

function buildYingfengCorridor(cfg, collisionWorld) {
  const group = new THREE.Group();
  const length = cfg.zEnd - cfg.zStart;
  const centerZ = (cfg.zStart + cfg.zEnd) / 2;
  const floors = cfg.floors ?? 5;
  const firstFloorH = 4.2;
  const upperFloorH = 3.35;
  const totalH = firstFloorH + (floors - 1) * upperFloorH;

  // 1. 地面鋪磚走道
  const floorStrip = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + 0.4, 0.06, length + 2),
    new THREE.MeshStandardMaterial({ color: '#cfc5b4', roughness: 0.88 })
  );
  floorStrip.position.set(cfg.x, 0.03, centerZ);
  floorStrip.receiveShadow = true;
  group.add(floorStrip);

  const slabMat = new THREE.MeshStandardMaterial({ color: '#e3dacb', roughness: 0.8 });
  const parapetBrickMat = new THREE.MeshStandardMaterial({ color: '#a25242', roughness: 0.8 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: '#ded4c4', roughness: 0.76 });

  // 2. 2F 至 5F 每層樓板與走廊護欄（2F 基準面調高至 Y = 4.20 與跑馬燈對齊）
  for (let f = 1; f < floors; f++) {
    const slabY = firstFloorH + (f - 1) * upperFloorH;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width, 0.32, length),
      slabMat
    );
    slab.position.set(cfg.x, slabY, centerZ);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);

    // 兩側開放式走廊女兒牆護欄
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.75, length),
        parapetBrickMat
      );
      rail.position.set(cfg.x + side * (cfg.width / 2 - 0.14), slabY + 0.52, centerZ);
      rail.castShadow = true;
      group.add(rail);
    }
  }

  // 3. 頂層屋頂、採光脊線與北端山牆收頭（對應校園俯視圖）
  const skyRoof = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width, 0.55, length),
    new THREE.MeshStandardMaterial({ color: '#d7d2c8', roughness: 0.75 })
  );
  skyRoof.position.set(cfg.x, totalH + 0.25, centerZ);
  skyRoof.castShadow = true;
  skyRoof.receiveShadow = true;
  group.add(skyRoof);

  const skylight = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.34, length - 0.8),
    new THREE.MeshStandardMaterial({ color: '#b7cedb', roughness: 0.35 })
  );
  skylight.position.set(cfg.x, totalH + 0.65, centerZ);
  group.add(skylight);

  // 北端山牆造型（對應空拍俯視圖遠端紅磚三角山牆）
  const northGableShape = new THREE.Shape();
  northGableShape.moveTo(-cfg.width / 2, 0);
  northGableShape.lineTo(0, 1.45);
  northGableShape.lineTo(cfg.width / 2, 0);
  northGableShape.closePath();
  const northGableGeo = new THREE.ExtrudeGeometry(northGableShape, { depth: 1.2, bevelEnabled: false });
  const northGable = new THREE.Mesh(northGableGeo, parapetBrickMat);
  northGable.position.set(cfg.x, totalH + 0.45, cfg.zStart);
  northGable.castShadow = true;
  group.add(northGable);

  // 4. 貫穿 1~5 層的兩側結構柱（僅柱體設碰撞，1F 中央完全可南北穿行）
  const count = Math.floor(length / cfg.pillarSpacing);
  for (let i = 0; i <= count; i++) {
    const pz = cfg.zStart + (i / count) * length;
    for (const side of [-1, 1]) {
      const px = cfg.x + side * (cfg.width / 2 - 0.32);
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, totalH, 0.46),
        pillarMat
      );
      pillar.position.set(px, totalH / 2, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      group.add(pillar);

      collisionWorld.addBox(px, pz, 0.5, 0.5, 0, '迎風川廊柱', totalH, undefined, false);
    }
  }

  // 頂層屋頂可站立：盒體中心在 totalH+0.25、高 0.55，頂面 = totalH+0.525
  const roofTop = totalH + 0.25 + 0.55 / 2;
  const roofBottom = totalH + 0.25 - 0.55 / 2;
  collisionWorld.addBox(cfg.x, centerZ, cfg.width, length, 0, '迎風川廊屋頂', roofTop, roofBottom, true);
  // 中央採光脊也可站（高出屋頂約 0.30，在一步高度內）
  const lightTop = totalH + 0.65 + 0.34 / 2;
  const lightBottom = totalH + 0.65 - 0.34 / 2;
  collisionWorld.addBox(cfg.x, centerZ, 1.2, Math.max(1, length - 0.8), 0, '迎風川廊採光脊', lightTop, lightBottom, true);

  return group;
}

function createBasketballTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e26a26';
  ctx.fillRect(0, 0, 128, 64);

  ctx.strokeStyle = '#2b2019';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.lineTo(128, 32);
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 64);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBackboardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');

  // 半透明強化玻璃壓克力籃板
  ctx.clearRect(0, 0, 256, 176);
  ctx.fillStyle = 'rgba(225, 236, 244, 0.42)';
  ctx.fillRect(0, 0, 256, 176);

  // 玻璃斜向反光條
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(95, 0);
  ctx.lineTo(25, 176);
  ctx.lineTo(-20, 176);
  ctx.closePath();
  ctx.fill();

  // 白色外框
  ctx.strokeStyle = '#f4f5f6';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 162);

  // 中央粗紅空心投籃方框
  ctx.strokeStyle = '#c83226';
  ctx.lineWidth = 10;
  ctx.strokeRect(82, 74, 92, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBasketballHoop(x, z, facingZ) {
  const hoop = new THREE.Group();
  hoop.position.set(x, 0.12, z);

  const poleMat = new THREE.MeshStandardMaterial({ color: '#4d545c', metalness: 0.5, roughness: 0.45 });
  const boardEdgeMat = new THREE.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.4 });
  const boardFaceMat = new THREE.MeshStandardMaterial({
    map: createBackboardTexture(),
    transparent: true,
    roughness: 0.25,
    depthWrite: false,
  });
  const bracketMat = new THREE.MeshStandardMaterial({ color: '#b52e23', metalness: 0.35, roughness: 0.45 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#c83226', metalness: 0.35, roughness: 0.38 });
  const netMat = new THREE.MeshStandardMaterial({
    color: '#f2f2ee',
    roughness: 0.8,
    side: THREE.DoubleSide,
    wireframe: true,
  });

  // 立柱與伸臂
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8), poleMat);
  pole.position.y = 1.8;
  pole.castShadow = true;
  hoop.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.85), poleMat);
  arm.position.set(0, 3.45, facingZ * 0.42);
  hoop.add(arm);

  // 透明壓克力籃板（白外框＋紅投籃方框）
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.2, 0.06),
    [boardEdgeMat, boardEdgeMat, boardEdgeMat, boardEdgeMat, boardFaceMat, boardFaceMat]
  );
  board.position.set(0, 3.68, facingZ * 0.84);
  hoop.add(board);

  // 籃框連接底座（紅色鐵件）
  const rimBracket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.16), bracketMat);
  rimBracket.position.set(0, 3.16, facingZ * 0.91);
  hoop.add(rimBracket);

  // 籃框與球網
  const rimZ = facingZ * 1.24;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.045, 8, 16), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 3.18, rimZ);
  hoop.add(rim);

  const net = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.19, 0.48, 10, 1, true), netMat);
  net.position.set(0, 2.94, rimZ);
  hoop.add(net);

  return {
    group: hoop,
    rimWorldX: x,
    rimWorldY: 3.3,
    rimWorldZ: z + rimZ,
    boardWorldX: x,
    boardWorldY: 0.12 + 3.65,
    boardWorldZ: z + facingZ * 0.84,
    boardHalfW: 0.88,
    boardHalfH: 0.58,
    facingZ,
    net,
    rim,
    board,
    rimMat,
    boardEdgeMat,
    boardFaceMat,
  };
}

function buildBallBasket(x, z, ballGeo, ballMat) {
  const basket = new THREE.Group();
  basket.position.set(x, 0.12, z);

  const frameMat = new THREE.MeshStandardMaterial({ color: '#3b424a', metalness: 0.45, roughness: 0.5 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#d48436', roughness: 0.6 });

  // 球車／球籃底座與四根角柱
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 1.15), frameMat);
  base.position.y = 0.25;
  basket.add(base);

  for (const sx of [-0.52, 0.52]) {
    for (const sz of [-0.52, 0.52]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 6), frameMat);
      leg.position.set(sx, 0.48, sz);
      basket.add(leg);
    }
  }

  // 籃框上緣圍欄
  const topRim = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 1.18), rimMat);
  topRim.position.y = 0.92;
  basket.add(topRim);

  // 籃子內裝 6 顆籃球
  const offsets = [
    [-0.24, 0.55, -0.22],
    [0.24, 0.55, -0.22],
    [-0.24, 0.55, 0.22],
    [0.24, 0.55, 0.22],
    [0, 0.88, -0.14],
    [0.14, 0.88, 0.18],
  ];
  for (const [bx, by, bz] of offsets) {
    const b = new THREE.Mesh(ballGeo, ballMat);
    b.position.set(bx, by, bz);
    b.castShadow = true;
    basket.add(b);
  }

  return basket;
}

function buildSolarCourts(cfg, collisionWorld, basketballData) {
  const group = new THREE.Group();

  // 1. 球場大面積地坪
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width, 0.12, cfg.depth),
    new THREE.MeshStandardMaterial({ color: '#2b6f6a', roughness: 0.85 })
  );
  deck.position.set(cfg.x, 0.06, cfg.z);
  deck.receiveShadow = true;
  group.add(deck);

  // 左側斜角延伸戶外練習場
  if (cfg.cornerCourts) {
    const cc = cfg.cornerCourts;
    const cornerDeck = new THREE.Mesh(
      new THREE.BoxGeometry(cc.width, 0.12, cc.depth),
      new THREE.MeshStandardMaterial({ color: '#2b6f6a', roughness: 0.85 })
    );
    cornerDeck.position.set(cc.x, 0.06, cc.z);
    cornerDeck.receiveShadow = true;
    group.add(cornerDeck);
  }

  // 2. 各座籃球場標線、南北兩側球框
  const ballGeo = new THREE.SphereGeometry(0.24, 14, 12);
  const ballMat = new THREE.MeshStandardMaterial({ map: createBasketballTexture(), roughness: 0.65 });

  for (const sub of cfg.subCourts) {
    const courtPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(sub.w, sub.d),
      new THREE.MeshStandardMaterial({
        map: createCourtTexture(sub.kind),
        roughness: 0.78,
      })
    );
    courtPlane.rotation.x = -Math.PI / 2;
    courtPlane.position.set(sub.x, 0.135, sub.z);
    courtPlane.receiveShadow = true;
    group.add(courtPlane);

    // 南北兩端球架與球框
    const northZ = sub.z - sub.d / 2 + 1.0;
    const southZ = sub.z + sub.d / 2 - 1.0;
    const northHoop = buildBasketballHoop(sub.x, northZ, 1);
    const southHoop = buildBasketballHoop(sub.x, southZ, -1);
    group.add(northHoop.group);
    group.add(southHoop.group);
    basketballData.hoops.push(northHoop, southHoop);

    collisionWorld.addBox(sub.x, northZ, 0.45, 0.45, 0, '籃球架柱');
    collisionWorld.addBox(sub.x, southZ, 0.45, 0.45, 0, '籃球架柱');
  }

  // 3. 在球場與球場中間放置裝滿籃球的球籃（共 4 座）
  for (let i = 0; i < cfg.subCourts.length - 1; i++) {
    const midX = (cfg.subCourts[i].x + cfg.subCourts[i + 1].x) / 2;
    const midZ = cfg.subCourts[i].z;
    const basketMesh = buildBallBasket(midX, midZ, ballGeo, ballMat);
    group.add(basketMesh);
    basketballData.baskets.push({ x: midX, z: midZ });
    collisionWorld.addBox(midX, midZ, 1.25, 1.25, 0, '籃球球籃');
  }

  // 建立一顆供角色持有與投擲的互動籃球
  const activeBallMesh = new THREE.Mesh(ballGeo, ballMat);
  activeBallMesh.visible = false;
  activeBallMesh.castShadow = true;
  group.add(activeBallMesh);
  basketballData.activeBall = activeBallMesh;

  // 3. 光電棚架屋頂（4 大跨太陽能板棚架 + 細鋼柱）
  const sc = cfg.solarCanopy;
  const totalSpan = sc.xEnd - sc.xStart;
  const bayW = totalSpan / sc.bays - 0.8;
  const solarTex = createSolarTexture(3, 3);
  const solarMat = new THREE.MeshStandardMaterial({
    map: solarTex,
    roughness: 0.35,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#d4d8dc', metalness: 0.5, roughness: 0.45 });

  for (let b = 0; b < sc.bays; b++) {
    const bx = sc.xStart + (b + 0.5) * (totalSpan / sc.bays);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(bayW, 0.22, sc.depth), solarMat);
    roof.position.set(bx, sc.height, sc.zCenter);
    roof.rotation.x = 0.08;
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);

    // 鋼構橫樑與 4 根邊柱（細柱才設碰撞，場內可自由跑動）
    for (const sx of [-bayW / 2 + 0.5, bayW / 2 - 0.5]) {
      for (const sz of [-sc.depth / 2 + 0.8, sc.depth / 2 - 0.8]) {
        const px = bx + sx;
        const pz = sc.zCenter + sz;
        const colH = sc.height - sz * Math.sin(0.08);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, colH, 8), frameMat);
        col.position.set(px, colH / 2, pz);
        col.castShadow = true;
        group.add(col);

        collisionWorld.addBox(px, pz, 0.45, 0.45, 0, '光電球場鋼柱');
      }
    }
  }

  return group;
}

const SHARED_TREE_TRUNK_GEO = new THREE.CylinderGeometry(0.18, 0.26, 1.3, 6);
const SHARED_TREE_TRUNK_MAT = new THREE.MeshStandardMaterial({ color: '#6b4a34', roughness: 0.9 });
const SHARED_PINE_C1_GEO = new THREE.ConeGeometry(1.25, 2.3, 6);
const SHARED_PINE_C2_GEO = new THREE.ConeGeometry(0.95, 1.9, 6);
const SHARED_BROAD_C1_GEO = new THREE.DodecahedronGeometry(1.15, 0);
const SHARED_BROAD_C2_GEO = new THREE.DodecahedronGeometry(0.78, 0);
const SHARED_TREE_GREEN_MATS = ['#3c6134', '#486d3c', '#35562e', '#517642'].map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, flatShading: true })
);

function buildMiniTree(x, z, style = 'broad', scale = 1) {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);

  const trunk = new THREE.Mesh(SHARED_TREE_TRUNK_GEO, SHARED_TREE_TRUNK_MAT);
  trunk.position.y = 0.65;
  tree.add(trunk);

  const foliageMat = SHARED_TREE_GREEN_MATS[Math.abs(Math.round(x * 7 + z * 13)) % SHARED_TREE_GREEN_MATS.length];

  if (style === 'pine') {
    const c1 = new THREE.Mesh(SHARED_PINE_C1_GEO, foliageMat);
    c1.position.y = 2.15;
    c1.castShadow = true;
    tree.add(c1);

    const c2 = new THREE.Mesh(SHARED_PINE_C2_GEO, foliageMat);
    c2.position.y = 3.25;
    tree.add(c2);
  } else {
    const crown1 = new THREE.Mesh(SHARED_BROAD_C1_GEO, foliageMat);
    crown1.position.set(0, 2.1, 0);
    crown1.scale.set(1.1, 0.92, 1.1);
    crown1.castShadow = true;
    crown1.receiveShadow = true;
    tree.add(crown1);

    const crown2 = new THREE.Mesh(SHARED_BROAD_C2_GEO, foliageMat);
    crown2.position.set(0.45, 2.55, 0.25);
    tree.add(crown2);
  }

  return tree;
}

function buildChengxiGarden(g, collisionWorld) {
  const group = new THREE.Group();
  group.position.set(g.x, 0, g.z);

  // 1. 主草皮綠地（西起中廊東緣 X=11，東至 BC54 機車棚前 X=55）
  const lawnMat = new THREE.MeshStandardMaterial({ color: '#6e9949', roughness: 0.94 });
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(44.0, 9.8), lawnMat);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(3.0, 0.028, 0);
  lawn.receiveShadow = true;
  group.add(lawn);

  // 西側中廊入口卵石鋪面＋洗石子矮花台圍邊（對照 從中廊看.jpg）
  const pebbleMat = new THREE.MeshStandardMaterial({ color: '#a8a296', roughness: 0.95 });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#7d7a72', roughness: 0.85 });
  const entryPebble = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 9.6), pebbleMat);
  entryPebble.rotation.x = -Math.PI / 2;
  entryPebble.position.set(-16.8, 0.032, 0);
  entryPebble.receiveShadow = true;
  group.add(entryPebble);

  for (const cz of [-2.0, 2.2]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 0.24), curbMat);
    curb.position.set(-16.8, 0.11, cz);
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);
  }

  // 2. 蜿蜒深灰不規則踏石步道（由中廊入口貫穿至 BC54 機車棚）
  const slateMat = new THREE.MeshStandardMaterial({ color: '#4f555b', roughness: 0.86 });
  const pathCount = 24;
  for (let i = 0; i < pathCount; i++) {
    const t = i / (pathCount - 1);
    const sx = -18.4 + t * 42.2;
    const sz = Math.sin(t * Math.PI * 1.45) * 0.85 - t * 0.9;
    const w = i < 4 ? 0.95 : 0.72 + (i % 3) * 0.08;
    const d = i < 4 ? 0.85 : 0.64 + ((i + 1) % 2) * 0.1;
    const stone = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), slateMat);
    stone.position.set(sx, 0.055, sz);
    stone.rotation.y = ((i % 5) - 2) * 0.12;
    stone.receiveShadow = true;
    group.add(stone);
  }
  // 入口處並排迎賓踏石
  for (const [ex, ez] of [
    [-17.8, 0.95],
    [-16.9, -0.75],
    [-15.9, 0.85],
    [-17.5, -3.1],
    [-16.3, -3.0],
  ]) {
    const stone = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.65), slateMat);
    stone.position.set(ex, 0.055, ez);
    stone.rotation.y = ex * 0.4;
    stone.receiveShadow = true;
    group.add(stone);
  }

  // 3. 入口聖誕紅小盆栽（紅花金／棕盆，對照 從中廊看.jpg）
  const potMat = new THREE.MeshStandardMaterial({ color: '#b5922b', roughness: 0.6 });
  const poinsettiaMat = new THREE.MeshStandardMaterial({ color: '#cc2424', roughness: 0.7 });
  for (const [px, pz] of [
    [-18.7, -1.75],
    [-18.5, -1.2],
    [-18.6, 4.1],
  ]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.24, 10), potMat);
    pot.position.set(px, 0.12, pz);
    group.add(pot);
    const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), poinsettiaMat);
    flower.position.set(px, 0.32, pz);
    group.add(flower);
  }

  // 4. 入口右側棕櫚樹（對照 從中廊看.jpg 右上方彎曲羽葉）
  const palmGroup = new THREE.Group();
  palmGroup.position.set(-15.8, 0, 3.3);
  const palmTrunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 5.2, 8),
    new THREE.MeshStandardMaterial({ color: '#6b5643', roughness: 0.9 })
  );
  palmTrunk.position.y = 2.6;
  palmTrunk.rotation.z = 0.08;
  palmTrunk.castShadow = true;
  palmGroup.add(palmTrunk);
  const frondMat = new THREE.MeshStandardMaterial({ color: '#4b7e38', roughness: 0.78 });
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 2.2), frondMat);
    frond.position.set(Math.sin(angle) * 0.95 - 0.2, 5.1, Math.cos(angle) * 0.95);
    frond.rotation.y = angle;
    frond.rotation.x = 0.35;
    frond.castShadow = true;
    palmGroup.add(frond);
  }
  group.add(palmGroup);
  collisionWorld.addBox(g.x - 15.8, g.z + 3.3, 0.6, 0.6, 0, '成蹊園棕櫚樹');

  // 5. 南北兩側沿牆喬木與低矮灌木叢（中央保留開闊草地與踏石步道）
  const edgeTrees = [
    { x: -16.8, z: -3.2, style: 'broad', scale: 0.95 },
    { x: -10.5, z: -3.9, style: 'broad', scale: 1.08 },
    { x: -1.5, z: -4.0, style: 'broad', scale: 1.15 },
    { x: 9.0, z: -3.9, style: 'broad', scale: 1.18 },
    { x: 18.8, z: -3.8, style: 'broad', scale: 1.25 },
    { x: -11.5, z: 3.7, style: 'broad', scale: 0.98 },
    { x: 1.5, z: 3.8, style: 'broad', scale: 1.12 },
    { x: 13.5, z: 3.7, style: 'broad', scale: 1.05 },
  ];
  for (const t of edgeTrees) {
    group.add(buildMiniTree(t.x, t.z, t.style, t.scale));
    collisionWorld.addBox(g.x + t.x, g.z + t.z, 0.55 * t.scale, 0.55 * t.scale, 0, '成蹊園樹木');
  }

  const shrubMatA = new THREE.MeshStandardMaterial({ color: '#4b7a38', roughness: 0.85 });
  const shrubMatB = new THREE.MeshStandardMaterial({ color: '#5f8e47', roughness: 0.85 });
  const shrubs = [
    [-16.4, 3.6, 1.1],
    [-14.8, 3.9, 0.9],
    [-15.2, -3.7, 0.95],
    [-6.2, 4.0, 1.0],
    [5.5, -4.1, 1.05],
    [15.8, 3.9, 0.95],
  ];
  shrubs.forEach(([sx, sz, sc], idx) => {
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.75 * sc, 1),
      idx % 2 === 0 ? shrubMatA : shrubMatB
    );
    bush.position.set(sx, 0.52 * sc, sz);
    bush.scale.set(1.25, 0.78, 1.05);
    bush.castShadow = true;
    group.add(bush);
  });

  // 6. 東南側石桌椅休憩區（對照兩張照片右側圓石凳）
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#9c968b', roughness: 0.85 });
  const tableX = 7.5;
  const tableZ = 2.3;
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.14, 14), stoneMat);
  tableTop.position.set(tableX, 0.68, tableZ);
  tableTop.castShadow = true;
  group.add(tableTop);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.64, 10), stoneMat);
  tableLeg.position.set(tableX, 0.32, tableZ);
  group.add(tableLeg);
  for (const [dx, dz] of [
    [-1.05, 0],
    [1.05, 0],
    [0, -1.05],
    [0, 1.05],
  ]) {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.42, 10), stoneMat);
    stool.position.set(tableX + dx, 0.21, tableZ + dz);
    stool.castShadow = true;
    group.add(stool);
  }
  collisionWorld.addBox(g.x + tableX, g.z + tableZ, 2.2, 2.2, 0, '成蹊園石桌椅');

  // 7. 東北側景觀大石（對照 從BC54看.jpg 右側大石頭）
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.15, 1),
    new THREE.MeshStandardMaterial({ color: '#837f74', roughness: 0.92 })
  );
  rock.position.set(16.8, 0.65, -3.1);
  rock.scale.set(1.35, 0.85, 1.05);
  rock.rotation.set(0.2, 0.7, 0.1);
  rock.castShadow = true;
  group.add(rock);
  collisionWorld.addBox(g.x + 16.8, g.z - 3.1, 2.2, 1.7, 0, '成蹊園景觀石');

  // 8. 東端 BC54 弧形藍頂機車停車棚（對照 從BC54看.jpg）
  const shedX = 25.8;
  const shedZ = -0.3;
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 7.2),
    new THREE.MeshStandardMaterial({ color: '#b7b3aa', roughness: 0.9 })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(shedX, 0.032, shedZ);
  pad.receiveShadow = true;
  group.add(pad);

  const lineMat = new THREE.MeshStandardMaterial({ color: '#eceae4', roughness: 0.85 });
  for (let i = -1; i <= 1; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.1), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(shedX, 0.04, shedZ + i * 2.1);
    group.add(line);
  }

  const postMat = new THREE.MeshStandardMaterial({ color: '#3b4248', roughness: 0.6 });
  for (const pz of [shedZ - 2.8, shedZ + 2.8]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.55, 0.16), postMat);
    post.position.set(shedX - 1.1, 1.275, pz);
    post.castShadow = true;
    group.add(post);
    collisionWorld.addBox(g.x + shedX - 1.1, g.z + pz, 0.4, 0.4, 0, '機車棚立柱');
  }

  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.3, 6.8, 14, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
    new THREE.MeshStandardMaterial({
      color: '#6bb3d6',
      roughness: 0.3,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    })
  );
  canopy.rotation.x = Math.PI / 2;
  canopy.position.set(shedX, 0.75, shedZ);
  group.add(canopy);

  // 棚下停放機車（低多邊形示意）
  const scooterColors = ['#2d5e9e', '#33373d', '#8e949c'];
  scooterColors.forEach((col, idx) => {
    const sz = shedZ - 2.0 + idx * 2.0;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.55, 0.48),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
    );
    body.position.set(shedX, 0.52, sz);
    body.castShadow = true;
    group.add(body);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#1e2022', roughness: 0.85 });
    for (const wx of [-0.48, 0.48]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(shedX + wx, 0.22, sz);
      group.add(wheel);
    }
  });

  return group;
}

function buildShuiyunLandscape(g, collisionWorld) {
  const group = new THREE.Group();
  group.position.set(g.x, 0, g.z);

  // 1. 淺色方磚鋪面（略高於底板避免 Z-fighting 閃爍）
  const paving = new THREE.Mesh(
    new THREE.PlaneGeometry(g.width, g.depth),
    new THREE.MeshStandardMaterial({ color: '#cfc8bc', roughness: 0.88 })
  );
  paving.rotation.x = -Math.PI / 2;
  paving.position.y = 0.032;
  paving.receiveShadow = true;
  group.add(paving);

  // 2. 弧形石砌草坪花台（D 型草皮島）
  const islandShape = new THREE.Shape();
  islandShape.moveTo(-4.4, -4.8);
  islandShape.lineTo(0.4, -4.8);
  islandShape.absarc(0.4, 0, 4.8, -Math.PI / 2, Math.PI / 2, false);
  islandShape.lineTo(-4.4, 4.8);
  islandShape.closePath();

  const curbGeo = new THREE.ExtrudeGeometry(islandShape, { depth: 0.34, bevelEnabled: false });
  curbGeo.rotateX(-Math.PI / 2);
  const curbMesh = new THREE.Mesh(
    curbGeo,
    new THREE.MeshStandardMaterial({ color: '#b4ab9a', roughness: 0.88 })
  );
  curbMesh.position.set(-0.6, 0.03, 1.5);
  curbMesh.castShadow = true;
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  const grassGeo = new THREE.ExtrudeGeometry(islandShape, { depth: 0.08, bevelEnabled: false });
  grassGeo.rotateX(-Math.PI / 2);
  const grassMesh = new THREE.Mesh(
    grassGeo,
    new THREE.MeshStandardMaterial({ color: '#6f9653', roughness: 0.92 })
  );
  grassMesh.scale.set(0.92, 1, 0.92);
  grassMesh.position.set(-0.6, 0.34, 1.5);
  grassMesh.receiveShadow = true;
  group.add(grassMesh);

  // 3. 草坪上錐形立柱球體雕塑 + 弧形排列小石球
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#c4bcb0', roughness: 0.85 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.65, 12), stoneMat);
  cone.position.set(-2.6, 1.2, 2.8);
  cone.castShadow = true;
  group.add(cone);

  const topBall = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), stoneMat);
  topBall.position.set(-2.6, 2.18, 2.8);
  topBall.castShadow = true;
  group.add(topBall);

  for (let i = 0; i < 6; i++) {
    const angle = -0.6 + i * 0.38;
    const bx = -0.4 + Math.sin(angle) * 3.1;
    const bz = 1.6 + Math.cos(angle) * 3.1 - 1.2;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), stoneMat);
    ball.position.set(bx, 0.56, bz);
    ball.castShadow = true;
    group.add(ball);
  }

  // 4. 弧形湧泉牆 + 圓形石台階 + 灌木
  const wallArc = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 2.4, 18, 1, true, -0.8, 1.8),
    new THREE.MeshStandardMaterial({ color: '#9f998f', roughness: 0.9, side: THREE.DoubleSide })
  );
  wallArc.position.set(1.8, 1.2, -5.2);
  wallArc.castShadow = true;
  wallArc.receiveShadow = true;
  group.add(wallArc);

  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.6, 0.45, 16),
    new THREE.MeshStandardMaterial({ color: '#b7b0a4', roughness: 0.85 })
  );
  basin.position.set(1.2, 0.225, -4.6);
  basin.receiveShadow = true;
  group.add(basin);

  const bushMat = new THREE.MeshStandardMaterial({ color: '#4d7c3f', roughness: 0.9 });
  for (const [bx, bz, r] of [[-1.6, -4.2, 0.95], [-0.4, -4.8, 0.85], [3.6, -3.8, 0.75]]) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), bushMat);
    bush.position.set(bx, r * 0.65, bz);
    bush.castShadow = true;
    group.add(bush);
  }

  // 5. 後方紀念石碑
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.95, 0),
    new THREE.MeshStandardMaterial({ color: '#87837b', roughness: 0.92 })
  );
  rock.scale.set(0.9, 1.5, 0.55);
  rock.position.set(-3.2, 1.0, -9.8);
  rock.castShadow = true;
  group.add(rock);

  collisionWorld.addBox(g.x - 0.6, g.z + 1.5, 7.6, 8.2, 0, '水韻廣場草坪花台');
  collisionWorld.addBox(g.x + 1.8, g.z - 5.2, 4.4, 4.2, 0, '水韻廣場湧泉牆');

  return group;
}

function buildPerimeterWalls(walls, collisionWorld) {
  const group = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: '#9a5844', roughness: 0.82 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#dfd6c5', roughness: 0.75 });

  for (const w of walls) {
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(-dz, dx);

    const wallGroup = new THREE.Group();
    wallGroup.position.set((w.x1 + w.x2) / 2, 0, (w.z1 + w.z2) / 2);
    wallGroup.rotation.y = angle;

    const body = new THREE.Mesh(new THREE.BoxGeometry(len, 1.82, 0.52), wallMat);
    body.position.y = 0.91;
    body.castShadow = true;
    body.receiveShadow = true;
    wallGroup.add(body);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.2, 0.64), capMat);
    cap.position.y = 1.91;
    cap.castShadow = true;
    wallGroup.add(cap);

    group.add(wallGroup);
    collisionWorld.addSegmentWall(w.x1, w.z1, w.x2, w.z2, 0.65, '校園圍牆');
  }

  // 校門伸縮鐵門（對齊警衛室右柱與校名大柱子連線，朝向正前方街道）
  const gateBars = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.5, 0.22),
    new THREE.MeshStandardMaterial({ color: '#9ea6ae', metalness: 0.65, roughness: 0.35 })
  );
  gateBars.position.set(40.2, 0.75, 84.1);
  gateBars.rotation.y = 0.1;
  gateBars.castShadow = true;
  group.add(gateBars);

  return group;
}

function createRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // 深色柏油路面
  ctx.fillStyle = '#4e5258';
  ctx.fillRect(0, 0, 1024, 128);

  // 兩側白實線
  ctx.fillStyle = '#e8e6de';
  ctx.fillRect(0, 10, 1024, 4);
  ctx.fillRect(0, 114, 1024, 4);

  // 中央黃色虛線分隔線
  ctx.fillStyle = '#e2b643';
  for (let x = 12; x < 1024; x += 56) {
    ctx.fillRect(x, 61, 30, 6);
  }

  // 校門口綠底白條斑馬線（對照校園入口2.png）
  ctx.fillStyle = '#2d8461';
  ctx.fillRect(630, 16, 86, 96);
  ctx.fillStyle = '#f2f2ed';
  for (let x = 636; x < 710; x += 14) {
    ctx.fillRect(x, 20, 7, 88);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildCampusPerimeterRoad(boardWidth) {
  const group = new THREE.Group();

  // 人行道鋪面（校門圍牆與馬路之間）
  const sidewalk = new THREE.Mesh(
    new THREE.PlaneGeometry(boardWidth, 8.5),
    new THREE.MeshStandardMaterial({ color: '#cfc7b8', roughness: 0.9 })
  );
  sidewalk.rotation.x = -Math.PI / 2;
  sidewalk.position.set(0, 0.015, 90.2);
  sidewalk.receiveShadow = true;
  group.add(sidewalk);

  // 校前橫向馬路（環南路三段）
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(boardWidth, 9.2),
    new THREE.MeshStandardMaterial({ map: createRoadTexture(), roughness: 0.88 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, 98.8);
  road.receiveShadow = true;
  group.add(road);

  return group;
}

/**
 * 載入 JSON 資料並建構完整的平鎮高中微縮校園模型與碰撞系統
 */
export async function buildCampusFromData(scene, jsonUrl = 'data/campus.json') {
  const response = await fetch(jsonUrl);
  if (!response.ok) {
    throw new Error(`無法載入校園設定檔: ${jsonUrl}`);
  }
  const campusData = await response.json();
  const collisionWorld = new CollisionWorld();
  const root = new THREE.Group();
  const updaters = [];
  const basketballData = { hoops: [], baskets: [], activeBall: null };

  const { width: boardWidth, depth: boardDepth, thickness: boardThickness, lotPolygon } = campusData.base;

  // 1. 微縮模型底板與胡桃木底座框
  const boardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(boardWidth, boardThickness, boardDepth),
    new THREE.MeshStandardMaterial({ map: createGroundTexture(), roughness: 0.9, metalness: 0.02 })
  );
  boardMesh.position.y = -boardThickness / 2;
  boardMesh.receiveShadow = true;
  root.add(boardMesh);

  const frameHeight = 4.6;
  const frameMesh = new THREE.Mesh(
    new THREE.BoxGeometry(boardWidth + 5, frameHeight, boardDepth + 5),
    new THREE.MeshStandardMaterial({ map: createWoodTexture(), roughness: 0.65, metalness: 0.05 })
  );
  frameMesh.position.y = -frameHeight / 2 - 0.14;
  frameMesh.receiveShadow = true;
  frameMesh.castShadow = true;
  frameMesh.userData.noOcclude = true;
  root.add(frameMesh);

  const tableMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshStandardMaterial({ color: '#e6dccb', roughness: 0.95 })
  );
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.y = -frameHeight - 0.14;
  tableMesh.receiveShadow = true;
  tableMesh.userData.noOcclude = true;
  root.add(tableMesh);

  // 2. 校地內縮緣石輪廓（強調微縮地形邊界）
  if (Array.isArray(lotPolygon) && lotPolygon.length >= 3) {
    const shape = new THREE.Shape();
    lotPolygon.forEach(([px, pz], idx) => {
      if (idx === 0) shape.moveTo(px, -pz);
      else shape.lineTo(px, -pz);
    });
    shape.closePath();

    const lotGeo = new THREE.ShapeGeometry(shape);
    const lotMesh = new THREE.Mesh(
      lotGeo,
      new THREE.MeshStandardMaterial({ color: '#e7dfd1', roughness: 0.92 })
    );
    lotMesh.rotation.x = -Math.PI / 2;
    lotMesh.position.y = 0.01;
    lotMesh.receiveShadow = true;
    root.add(lotMesh);
  }

  // 3. 地面鋪面、廣場與庭園
  for (const g of campusData.grounds || []) {
    if (g.type === 'shuiyun') {
      root.add(buildShuiyunLandscape(g, collisionWorld));
      continue;
    }
    if (g.id === 'courtyard-chengxi') {
      root.add(buildChengxiGarden(g, collisionWorld));
      continue;
    }

    let mat;
    if (g.type === 'asphalt') {
      mat = new THREE.MeshStandardMaterial({ map: createPlazaTexture(), roughness: 0.88 });
    } else if (g.type === 'garden') {
      mat = new THREE.MeshStandardMaterial({ color: '#7fa163', roughness: 0.92 });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: '#cbc3b4', roughness: 0.88 });
    }

    const patch = new THREE.Mesh(new THREE.PlaneGeometry(g.width, g.depth), mat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(g.x, 0.025, g.z);
    patch.receiveShadow = true;
    root.add(patch);

    if (g.zebraCrossing) {
      const zc = g.zebraCrossing;
      const stripeMat = new THREE.MeshStandardMaterial({ color: '#f3f1eb', roughness: 0.8 });

      // 垂直段（對準川廊大廳）
      const spanZ = Math.abs(zc.zStart - zc.zEnd);
      const countZ = Math.max(5, Math.round(spanZ / 3.0));
      for (let i = 0; i < countZ; i++) {
        const sz = zc.zEnd + (i + 0.5) * (spanZ / countZ);
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(zc.width, 1.25), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(zc.x, 0.04, sz);
        stripe.receiveShadow = true;
        root.add(stripe);
      }

      // 水平轉折段（往右延伸至警衛室／大門側）
      if (typeof zc.xTurnEnd === 'number' && zc.xTurnEnd > zc.x) {
        const startX = zc.x + zc.width * 0.5 + 0.6;
        const spanX = zc.xTurnEnd - startX;
        const countX = Math.max(3, Math.round(spanX / 3.0));
        for (let i = 0; i < countX; i++) {
          const sx = startX + (i + 0.5) * (spanX / countX);
          const stripe = new THREE.Mesh(new THREE.PlaneGeometry(1.25, zc.width * 0.85), stripeMat);
          stripe.rotation.x = -Math.PI / 2;
          stripe.position.set(sx, 0.04, zc.zStart);
          stripe.receiveShadow = true;
          root.add(stripe);
        }
      }
    }
  }

  // 4. 光電球場
  for (const court of campusData.courts || []) {
    root.add(buildSolarCourts(court, collisionWorld, basketballData));
  }

  // 5. 迎風川廊
  for (const corridor of campusData.corridors || []) {
    root.add(buildYingfengCorridor(corridor, collisionWorld));
  }

  // 6. 校舍建築（支援日後透過 modelUrl 抽換為 Blender .glb 模型）
  const glbPromises = [];
  for (const b of campusData.buildings || []) {
    if (b.modelUrl) {
      const p = new Promise((resolve) => {
        gltfLoader.load(
          b.modelUrl,
          (gltf) => {
            const model = gltf.scene;
            model.position.set(b.x, 0, b.z);
            if (b.rotationY) model.rotation.y = b.rotationY;
            model.traverse((child) => {
              if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
              }
            });
            root.add(model);
            if (b.collidable !== false) {
              collisionWorld.addFromObject3D(model, b.name);
            }
            resolve();
          },
          undefined,
          () => {
            // 若外部 GLB 載入失敗則自動退回程式生成 Low-poly
            const fallback = buildBuildingVolume(b);
            root.add(fallback);
            if (b.collidable !== false) {
              collisionWorld.addBox(b.x, b.z, b.width, b.depth, b.rotationY || 0, b.name, getBuildingRoofSurface(b) ?? getBuildingTopHeight(b), undefined, getBuildingRoofSurface(b) !== null);
            }
            resolve();
          }
        );
      });
      glbPromises.push(p);
    } else {
      const buildingMesh = buildBuildingVolume(b, updaters);
      root.add(buildingMesh);

      const bTop = getBuildingTopHeight(b);
      const roofY = getBuildingRoofSurface(b); // null：不可站立
      const roofStand = roofY !== null;
      const solidTop = roofStand ? roofY : bTop;
      if (b.collidable !== false) {
        if (b.passableArch) {
          // 川廊大廳 1F 後段實牆（留出後方 3.7 寬走廊開口）+ 前方獨立角柱 + 圓柱設碰撞
          const pierW = 2.25;
          const frontPierW = 1.45;
          const rearDepth = b.depth - 9.4;
          const rearCenterZ = b.z - b.depth / 2 + rearDepth / 2;
          const corridorGap = 3.7;
          const rear1FDepth = rearDepth - corridorGap;
          const rear1FCenterZ = rearCenterZ + corridorGap / 2;
          const frontPierD = 1.65;
          const frontPierZ = b.z + b.depth / 2 - frontPierD / 2;

          const gable = getPorticoGableSpec(b);
          const pierTop = gable.gableBaseY; // 山牆底下的牆／柱頂在 14.8，站在斜屋頂上時可走過
          collisionWorld.addBox(b.x - b.width / 2 + pierW / 2, rear1FCenterZ, pierW, rear1FDepth, 0, `${b.name}(左後牆)`, pierTop);
          collisionWorld.addBox(b.x + b.width / 2 - pierW / 2, rear1FCenterZ, pierW, rear1FDepth, 0, `${b.name}(右後牆)`, pierTop);
          collisionWorld.addBox(12.6, 40.2, 3.6, 3.8, 0, '第一棟電梯間(AK56-AL57)', 14.2);
          collisionWorld.addBox(17.2, 39.35, 5.6, 3.7, 0, '成蹊樓電梯旁樓梯間延伸(AM56-AN57)', 14.2);
          collisionWorld.addBox(b.x - b.width / 2 + frontPierW / 2, frontPierZ, frontPierW, frontPierD, 0, `${b.name}(左前柱)`, pierTop);
          collisionWorld.addBox(b.x + b.width / 2 - frontPierW / 2, frontPierZ, frontPierW, frontPierD, 0, `${b.name}(右前柱)`, pierTop);
          collisionWorld.addBox(b.x - b.width / 2 - 3.7, frontPierZ + 0.1, 7.4, 1.4, 0, '中廊左側水泥花台', 0.56, undefined, true);
          collisionWorld.addBox(b.x + b.width / 2 + 3.7, frontPierZ + 0.1, 7.4, 1.4, 0, '中廊右側水泥花台', 0.56, undefined, true);
          collisionWorld.addBox(b.x - b.width / 2 - 6.1, b.z + 3.8, 10.6, 1.2, 0, '西翼磚砌花台', 0.68, undefined, true);
          collisionWorld.addBox(b.x + b.width / 2 + 6.1, b.z + 3.8, 10.6, 1.2, 0, '東翼磚砌花台', 0.68, undefined, true);

          const zRows = [b.depth / 2 - 2.2, 3.9, -1.0, -7.25];
          for (const cz of zRows) {
            for (const cx of [-3.2, 3.2]) {
              collisionWorld.addBox(b.x + cx, b.z + cz, 0.9, 0.9, 0, `${b.name}(圓柱)`, 9.4);
            }
          }

          // 雙坡山牆屋頂：沿屋脊（Z）擠出的三角形剖面，腳底高度隨 X 改變
          collisionWorld.addHeightField(
            gable.cx - gable.halfW,
            gable.cx + gable.halfW,
            gable.cz - gable.halfD,
            gable.cz + gable.halfD,
            (x, z) => porticoGableHeightAt(gable, x, z),
            `${b.name}(山牆屋頂)`,
            gable.peakY,
            gable.gableBaseY,
            true
          );
        } else if (b.roofType === 'angled-guardhouse') {
          // 警衛室僅左側警衛亭與右側門柱設碰撞，中間雨遮下方保留開放讓學生走進來
          collisionWorld.addBox(b.x - 2.8, b.z, 6.4, 3.8, b.rotationY || 0, `${b.name}(警衛亭)`, bTop);
          collisionWorld.addBox(b.x + 6.0, b.z - 2.5, 1.6, 1.6, b.rotationY || 0, `${b.name}(門柱)`, bTop);
        } else if (b.backCorridorDepth) {
          // 1F 退縮保留後側開放走廊，僅靠前側室內區＋走廊外緣紅磚柱設碰撞
          const enclosedDepth = b.depth - b.backCorridorDepth;
          collisionWorld.addBox(b.x, b.z + b.backCorridorDepth / 2, b.width, enclosedDepth, b.rotationY || 0, b.name, solidTop, undefined, roofStand);
          // 2F 以上沿用完整進深（懸挑在後側走廊上方）：底部 4.2 以上才算實體，1F 走廊可從下方走過
          collisionWorld.addBox(b.x, b.z, b.width, b.depth, b.rotationY || 0, `${b.name}(2F以上)`, solidTop, 4.2, roofStand);
          const pillarCount = Math.max(3, Math.round(b.width / 4.5) + 1);
          for (let i = 0; i < pillarCount; i++) {
            const px = b.x - b.width / 2 + 0.55 + i * ((b.width - 1.1) / (pillarCount - 1));
            collisionWorld.addBox(px, b.z - b.depth / 2 + 0.45, 0.88, 0.88, 0, `${b.name}(走廊柱)`, 4.2, undefined, false);
          }
        } else {
          collisionWorld.addBox(b.x, b.z, b.width, b.depth, b.rotationY || 0, b.name, solidTop, undefined, roofStand);
        }
        if (b.stairTower) {
          collisionWorld.addBox(
            b.x + b.stairTower.offsetX,
            b.z + b.stairTower.offsetZ,
            b.stairTower.w,
            b.stairTower.d,
            b.rotationY || 0,
            `${b.name}(樓梯間)`,
            getBuildingWallHeight(b) + 1.56, // 樓梯間塔頂（含壓頂）
            undefined,
            roofStand
          );
        }
      }
    }
  }
  await Promise.all(glbPromises);

  // 7. 校前橫向馬路、校園圍牆與校門
  root.add(buildCampusPerimeterRoad(boardWidth));
  root.add(buildPerimeterWalls(campusData.walls || [], collisionWorld));

  // 8. 綠樹植栽（加上樹幹微碰撞）
  for (const t of campusData.trees || []) {
    root.add(buildMiniTree(t.x, t.z, t.style, t.scale));
    collisionWorld.addBox(t.x, t.z, 0.55 * (t.scale || 1), 0.55 * (t.scale || 1), 0, '校園樹木');
  }

  scene.add(root);

  const occludableMeshes = [];
  root.traverse((child) => {
    if (!child.isMesh) return;
    if (child.userData?.noOcclude) return;
    if (child === basketballData?.activeBall) return;
    const geoType = child.geometry?.type;
    if (geoType === 'PlaneGeometry' || geoType === 'ShapeGeometry') return;
    occludableMeshes.push(child);
  });

  return {
    campusData,
    collisionWorld,
    basketballData,
    occludableMeshes,
    updateCampus: (dt) => {
      for (const fn of updaters) fn(dt);
    },
    playableBounds: {
      minX: -(boardWidth / 2 - 2),
      maxX: boardWidth / 2 - 2,
      minZ: -(boardDepth / 2 - 2),
      maxZ: boardDepth / 2 - 2,
    },
  };
}
