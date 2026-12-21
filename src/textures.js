import * as THREE from 'three';

export const PS_LAYOUT = {
  width: 0.22,
  height: 0.09,
  depth: 0.13,
  knob: { x: -0.018, y: -0.006, radius: 0.0205 },
  ledPower: { x: -0.083, y: 0.022 },
  ledFault: { x: -0.064, y: 0.022 },
  powerSwitch: { x: -0.082, y: -0.024 },
  termRed: { x: 0.052, y: -0.026 },
  termBlack: { x: 0.084, y: -0.026 }
};

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

function makeTexture(canvas, anisotropy = 8) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// J2507 光具座刻度尺（0–900 mm）
// ---------------------------------------------------------------------------
export function makeBenchScaleTexture() {
  const { canvas, ctx } = makeCanvas(4096, 190);
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#080d11';
  ctx.fillRect(0, 0, W, H);
  // 金属边框高光
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(120,160,178,0.24)');
  g.addColorStop(0.12, 'rgba(0,0,0,0)');
  g.addColorStop(0.88, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(137,190,210,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  const startX = 42, endX = W - 42;
  const usable = endX - startX;
  const mmToX = mm => startX + (mm / 900) * usable;
  ctx.textBaseline = 'top';
  ctx.font = '700 27px "Bahnschrift", "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(205,229,238,0.92)';
  for (let mm = 0; mm <= 900; mm++) {
    const x = mmToX(mm);
    const isCm = mm % 10 === 0;
    const is5 = mm % 50 === 0;
    const is10 = mm % 100 === 0;
    const tickTop = is10 ? 60 : is5 ? 72 : isCm ? 82 : 96;
    const tickW = is10 ? 3.2 : isCm ? 2.1 : 1.15;
    if (!isCm && mm % 2 !== 0) continue; // 0.5 mm 视觉上过密，保留 1 mm 主刻线
    ctx.strokeStyle = is10 ? 'rgba(238,247,250,0.96)' : isCm ? 'rgba(204,226,235,0.78)' : 'rgba(169,194,205,0.45)';
    ctx.lineWidth = tickW;
    ctx.beginPath();
    ctx.moveTo(x, tickTop);
    ctx.lineTo(x, H - 22);
    ctx.stroke();
  }
  for (let cm = 0; cm <= 90; cm += 10) {
    const x = mmToX(cm * 10);
    ctx.fillStyle = 'rgba(244,250,252,0.98)';
    ctx.font = '700 34px "Bahnschrift", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(cm), x, 12);
  }
  ctx.textAlign = 'left';
  ctx.font = '600 20px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(142,181,198,0.8)';
  ctx.fillText('cm', W - 82, 52);
  // 两端的小铭牌
  ctx.fillStyle = 'rgba(13,32,42,0.9)';
  roundRect(ctx, 8, 16, 210, 54, 8); ctx.fill();
  ctx.fillStyle = 'rgba(170,220,238,0.85)';
  ctx.font = '600 19px "Microsoft YaHei", sans-serif';
  ctx.fillText('J2507 光具座', 20, 28);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(132,170,186,0.8)';
  ctx.font = '500 17px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.fillText('0 – 900 mm', W - 20, 30);
  return makeTexture(canvas, 16);
}

// ---------------------------------------------------------------------------
// J1202 学生电源面板
// ---------------------------------------------------------------------------
export function makePowerPanelTexture() {
  const { canvas, ctx } = makeCanvas(1024, 419);
  const W = canvas.width, H = canvas.height;
  const sx = W / PS_LAYOUT.width; // px per meter
  const sy = H / PS_LAYOUT.height;
  const px = m => W / 2 + m * sx;
  const py = m => H / 2 - m * sy;

  ctx.fillStyle = '#dcd7c6';
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.05)');
  grad.addColorStop(0.82, 'rgba(70,62,44,0.08)');
  grad.addColorStop(1, 'rgba(30,28,20,0.18)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(48,45,36,0.6)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(13, 13, W - 26, H - 26);

  // 顶部品牌区
  ctx.fillStyle = '#1d1d1a';
  ctx.font = '800 42px "Microsoft YaHei", "SimHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('J1202', 38, 55);
  ctx.font = '700 30px "Microsoft YaHei", sans-serif';
  ctx.fillText('学生电源', 190, 56);
  ctx.font = '500 17px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(42,42,36,0.7)';
  ctx.fillText('高中物理实验室 · 双路输出', 39, 84);

  // 电压选择刻度盘
  const kx = px(PS_LAYOUT.knob.x), ky = py(PS_LAYOUT.knob.y);
  ctx.strokeStyle = 'rgba(35,35,30,0.75)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(kx, ky, 0.0305 * sx, Math.PI * 0.82, Math.PI * 2.18);
  ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 8; i++) {
    const ang = Math.PI * 0.82 + (Math.PI * 1.36) * (i / 8);
    const r0 = 0.0325 * sx, r1 = 0.0375 * sx;
    ctx.strokeStyle = '#1b1b18'; ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(kx + Math.cos(ang) * r0, ky + Math.sin(ang) * r0);
    ctx.lineTo(kx + Math.cos(ang) * r1, ky + Math.sin(ang) * r1);
    ctx.stroke();
    const rl = 0.0435 * sx;
    ctx.fillStyle = '#20201c';
    ctx.font = '600 19px "Bahnschrift", "Microsoft YaHei", sans-serif';
    ctx.fillText(String(i * 2), kx + Math.cos(ang) * rl, ky + Math.sin(ang) * rl + 1);
  }
  ctx.fillStyle = 'rgba(31,31,26,0.8)';
  ctx.font = '600 19px "Microsoft YaHei", sans-serif';
  ctx.fillText('电压选择 / V', kx, py(-0.041));
  ctx.font = '500 16px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(31,31,26,0.65)';
  ctx.fillText('2–16 V 分八档', kx, py(0.046));

  // 指示灯文字
  ctx.font = '600 16px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#25251f';
  ctx.fillText('电源', px(PS_LAYOUT.ledPower.x), py(0.007));
  ctx.fillText('保护', px(PS_LAYOUT.ledFault.x), py(0.007));
  ctx.fillStyle = 'rgba(35,35,29,0.62)';
  ctx.font = '500 14px "Microsoft YaHei", sans-serif';
  ctx.fillText('指示', px(PS_LAYOUT.ledPower.x), py(0.000));
  ctx.fillText('指示', px(PS_LAYOUT.ledFault.x), py(0.000));

  // 开关标签
  ctx.font = '600 18px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#25251f';
  ctx.fillText('电源开关', px(PS_LAYOUT.powerSwitch.x), py(-0.0405));

  // 输出端子标签
  ctx.fillStyle = '#25251f';
  ctx.font = '700 20px "Microsoft YaHei", sans-serif';
  ctx.fillText('直流输出', px(0.060), py(0.010));
  ctx.font = '500 16px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(35,35,29,0.66)';
  ctx.fillText('2 A / 3 A', px(0.066), py(0.002));
  ctx.font = '700 22px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#a62f26';
  ctx.fillText('+', px(PS_LAYOUT.termRed.x), py(-0.006));
  ctx.fillStyle = '#2c2c2c';
  ctx.fillText('−', px(PS_LAYOUT.termBlack.x), py(-0.006));
  ctx.fillStyle = 'rgba(35,35,29,0.6)';
  ctx.font = '500 14px "Microsoft YaHei", sans-serif';
  ctx.fillText('红', px(PS_LAYOUT.termRed.x), py(-0.048));
  ctx.fillText('黑', px(PS_LAYOUT.termBlack.x), py(-0.048));

  // 下方规格说明
  ctx.fillStyle = 'rgba(45,43,35,0.55)';
  ctx.font = '500 14px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('AC / DC 2–16 V · 有过流保护', 36, H - 26);

  // 固定螺钉
  ctx.fillStyle = 'rgba(70,68,58,0.55)';
  for (const [x, y] of [[24, 22], [W - 24, 22], [24, H - 22], [W - 24, H - 22]]) {
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
  }

  return makeTexture(canvas, 8);
}

// ---------------------------------------------------------------------------
// 工作台垫板
// ---------------------------------------------------------------------------
export function makeMatTexture() {
  const { canvas, ctx } = makeCanvas(2048, 1024);
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#14242d';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.42, H * 0.38, 40, W * 0.5, H * 0.5, W * 0.75);
  g.addColorStop(0, 'rgba(84,128,146,0.22)');
  g.addColorStop(0.55, 'rgba(24,48,60,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 格线：5 mm 比例（工作垫为 1.5 m × 0.75 m）
  const cols = 60, rows = 30;
  for (let i = 0; i <= cols; i++) {
    const x = (i / cols) * W;
    ctx.strokeStyle = i % 5 === 0 ? 'rgba(131,181,200,0.20)' : 'rgba(112,154,171,0.085)';
    ctx.lineWidth = i % 5 === 0 ? 1.8 : 1;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    const y = (j / rows) * H;
    ctx.strokeStyle = j % 5 === 0 ? 'rgba(131,181,200,0.20)' : 'rgba(112,154,171,0.085)';
    ctx.lineWidth = j % 5 === 0 ? 1.8 : 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(163,211,228,0.42)';
  ctx.lineWidth = 6;
  roundRect(ctx, 8, 8, W - 16, H - 16, 24); ctx.stroke();
  ctx.fillStyle = 'rgba(176,218,232,0.52)';
  ctx.font = '600 22px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.fillText('OPTICAL BENCH  ·  J2507', 44, H - 36);
  ctx.textAlign = 'right';
  ctx.fillText('LAB MAT  1500 × 750 mm', W - 44, H - 36);
  // 边角提示
  ctx.strokeStyle = 'rgba(189,230,243,0.35)';
  ctx.lineWidth = 4;
  for (const [x, y, dx, dy] of [[30, 30, 1, 1], [W - 30, 30, -1, 1], [30, H - 30, 1, -1], [W - 30, H - 30, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * 36); ctx.lineTo(x, y); ctx.lineTo(x + dx * 36, y); ctx.stroke();
  }
  return makeTexture(canvas, 8);
}

// ---------------------------------------------------------------------------
// J2515 测量头主尺与游标尺
// 主尺 0–70 mm、1 mm 分度；游标 50 分度、每格 0.98 mm、全长 49 mm、最小读数 0.02 mm。
// 贴图横向对应长度方向；0 在左、数值向右递增，和局部坐标与下方 2D 读数窗保持同一读取方向。
// ---------------------------------------------------------------------------
export function makeMeasurementRulerTexture() {
  const { canvas, ctx } = makeCanvas(2048, 526);
  const W = canvas.width, H = canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a0f13'); g.addColorStop(0.28, '#1b2228'); g.addColorStop(0.62, '#182026'); g.addColorStop(1, '#070b0e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 600; i++) {
    ctx.strokeStyle = `rgba(${Math.random() > .5 ? '255,255,255' : '0,0,0'},${Math.random() * .03})`;
    ctx.lineWidth = 1;
    const y = Math.random() * H;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(174,188,195,0.4)'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = '#e8f0f2'; ctx.fillStyle = '#f0f6f8';

  // 主尺 0–70 mm；0 在左侧（局部 z=+35 mm），70 在右侧（局部 z=-35 mm），与下方放大读数窗同向
  const xOf = mm => (mm / 70) * (W - 1);
  ctx.beginPath(); ctx.moveTo(1, H - 16); ctx.lineTo(W - 1, H - 16); ctx.stroke();
  for (let mm = 0; mm <= 70; mm++) {
    const x = xOf(mm);
    const cm = mm % 10 === 0;
    const half = mm % 5 === 0;
    ctx.lineWidth = cm ? 6.5 : half ? 4.2 : 2.6;
    ctx.beginPath();
    ctx.moveTo(x, cm ? 190 : half ? 236 : 282);
    ctx.lineTo(x, H - 16);
    ctx.stroke();
    if (cm) {
      ctx.font = '700 116px "Bahnschrift", "Segoe UI", sans-serif';
      ctx.textAlign = mm === 0 ? 'left' : mm === 70 ? 'right' : 'center';
      ctx.textBaseline = 'top';
      const tx = mm === 0 ? 8 : mm === 70 ? W - 8 : x;
      ctx.fillText(String(mm / 10), tx, 44);
    }
  }
  ctx.font = '600 38px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(175,194,203,0.74)';
  ctx.fillText('cm', 22, 162);
  ctx.fillText('0.02 mm 游标 · 50 分度', 24, H - 62);
  return makeTexture(canvas, 16);
}

export function makeVernierTexture() {
  const { canvas, ctx } = makeCanvas(2048, 460);
  const W = canvas.width, H = canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f5f2e9'); g.addColorStop(0.34, '#e0dcd1'); g.addColorStop(0.82, '#c8c3b6'); g.addColorStop(1, '#908c81');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(34,39,42,.7)'; ctx.lineWidth = 7; ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = '#11171b'; ctx.fillStyle = '#11171b';
  // 50 分度，游标零点在左侧（贴图 u=0，对应局部 z=+24.5 mm），与主尺和 2D 放大窗同向
  const xOf = i => (i / 50) * (W - 1);
  for (let i = 0; i <= 50; i++) {
    const x = xOf(i);
    const major = i % 5 === 0;
    ctx.lineWidth = major ? 6.2 : 2.8;
    ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x, major ? 242 : 168); ctx.stroke();
    if (major) {
      const v = (i / 5) % 10;
      ctx.font = '700 124px "Bahnschrift", "Segoe UI", sans-serif';
      ctx.textAlign = i === 0 ? 'left' : i === 50 ? 'right' : 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(v), i === 0 ? 8 : i === 50 ? W - 8 : x, 270);
    }
  }
  ctx.fillStyle = '#c2372d';
  ctx.fillRect(1, 60, W - 2, 9);
  ctx.font = '700 32px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(24,31,35,0.72)';
  ctx.fillText('游标 0.02 mm · 50 分度', 24, H - 12);
  return makeTexture(canvas, 16);
}

// ---------------------------------------------------------------------------
// 螺旋测微读数头：固定套筒刻度 + 可动微分筒刻度
// ---------------------------------------------------------------------------
export function makeMicrometerSleeveTexture() {
  const { canvas, ctx } = makeCanvas(2048, 654);
  const W = canvas.width, H = canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#8e9aa0'); g.addColorStop(0.26, '#e3ebed'); g.addColorStop(0.62, '#c9d3d6'); g.addColorStop(1, '#7c878c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(28,39,44,.72)'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, W - 6, H - 6);
  // 套筒 0–25 mm，每 0.5 mm 一格；0 在左、25 在右，与下方放大窗一致
  const xOf = mm => (mm / 25) * (W - 1);
  ctx.strokeStyle = '#11181c'; ctx.fillStyle = '#11181c';
  for (let half = 0; half <= 50; half++) {
    const mm = half / 2;
    const x = xOf(mm);
    const whole = Math.abs(mm - Math.round(mm)) < 1e-6;
    const five = whole && Math.round(mm) % 5 === 0;
    ctx.lineWidth = five ? 6.5 : whole ? 4.2 : 2.8;
    ctx.beginPath();
    ctx.moveTo(x, five ? 168 : whole ? 212 : 250);
    ctx.lineTo(x, H - 30);
    ctx.stroke();
    if (five) {
      ctx.font = '700 110px "Bahnschrift", "Segoe UI", sans-serif';
      ctx.textAlign = Math.round(mm) === 0 ? 'left' : Math.round(mm) === 25 ? 'right' : 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(Math.round(mm)), Math.round(mm) === 0 ? 8 : Math.round(mm) === 25 ? W - 8 : x, 32);
    }
  }
  ctx.font = '600 34px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('mm', 20, 150);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(20,31,35,.72)';
  ctx.fillText('固定套筒 · 0.5 mm 分度', 22, H - 64);
  return makeTexture(canvas, 16);
}

export function makeMicrometerThimbleTexture() {
  const { canvas, ctx } = makeCanvas(2048, 512);
  const W = canvas.width, H = canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7e8b91'); g.addColorStop(0.28, '#dbe4e6'); g.addColorStop(0.62, '#b9c4c8'); g.addColorStop(1, '#6f7b81');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(21,32,37,.7)'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = '#11181c'; ctx.fillStyle = '#11181c';
  // 50 个圆周分度；标号 0,5,...,45,0
  for (let i = 0; i <= 50; i++) {
    const x = (i / 50) * (W - 1);
    const major = i % 5 === 0;
    ctx.lineWidth = major ? 5.5 : 2.4;
    ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, major ? 250 : 170); ctx.stroke();
    if (major) {
      const v = (i % 50);
      ctx.font = '700 102px "Bahnschrift", "Segoe UI", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(String(v), x, 288);
    }
  }
  ctx.font = '600 27px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(19,30,34,.72)';
  ctx.fillText('可动刻度 50 分度 · 0.01 mm', W / 2, H - 12);
  return makeTexture(canvas, 16);
}

export function makeSlitTagTexture(d) {
  const { canvas, ctx } = makeCanvas(640, 180);
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#0b1114'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(142,184,201,.65)'; ctx.lineWidth = 5; ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.fillStyle = '#e8f1f4';
  ctx.font = '700 76px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`d = ${d.toFixed(3)} mm`, W / 2, H / 2 - 4);
  return makeTexture(canvas, 8);
}

// 单缝片：真实单缝宽 0.100 mm（玻璃片有效直径按 24 mm 画），用高分辨率贴图保留 1:1 比例。
export function makeSingleSlitTexture() {
  const { canvas, ctx } = makeCanvas(2048, 2048);
  const W = canvas.width, H = canvas.height;
  const g = ctx.createRadialGradient(W * 0.42, H * 0.36, W * 0.05, W / 2, H / 2, W * 0.58);
  g.addColorStop(0, '#55504a'); g.addColorStop(0.42, '#22262a'); g.addColorStop(0.75, '#111519'); g.addColorStop(1, '#070a0d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 细边框与玻璃保持架
  ctx.strokeStyle = 'rgba(190,198,190,0.42)'; ctx.lineWidth = W * 0.012;
  ctx.beginPath(); ctx.arc(W / 2, H / 2, W * 0.478, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = W * 0.004;
  ctx.beginPath(); ctx.arc(W / 2, H / 2, W * 0.455, 0, Math.PI * 2); ctx.stroke();
  // 单缝：0.100 mm / 24 mm × 宽
  const slitW = 0.100 / 24 * W;
  const slitH = 13.2 / 24 * H;
  ctx.save();
  ctx.shadowColor = 'rgba(255,220,150,0.85)'; ctx.shadowBlur = W * 0.018;
  ctx.fillStyle = '#fff1ce';
  ctx.fillRect(W / 2 - slitW / 2, H / 2 - slitH / 2, slitW, slitH);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(W / 2 - slitW * 0.20, H / 2 - slitH / 2, slitW * 0.40, slitH);
  return makeTexture(canvas, 16);
}

// 双缝片：两缝相距 d（0.250/0.200 mm）、缝宽 0.060 mm，玻璃有效直径 25 mm，1:1 贴图。
export function makeDoubleSlitTexture(d) {
  const { canvas, ctx } = makeCanvas(2048, 2048);
  const W = canvas.width, H = canvas.height;
  const g = ctx.createRadialGradient(W * 0.42, H * 0.36, W * 0.05, W / 2, H / 2, W * 0.58);
  g.addColorStop(0, '#4f4a43'); g.addColorStop(0.42, '#202428'); g.addColorStop(0.75, '#111519'); g.addColorStop(1, '#070a0d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(190,198,190,0.45)'; ctx.lineWidth = W * 0.012;
  ctx.beginPath(); ctx.arc(W / 2, H / 2, W * 0.478, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = W * 0.004;
  ctx.beginPath(); ctx.arc(W / 2, H / 2, W * 0.455, 0, Math.PI * 2); ctx.stroke();
  // 两缝：d/25 mm，缝宽 0.060 mm，长度 15 mm
  const sep = d / 25 * W;
  const slitW = 0.060 / 25 * W;
  const slitH = 15 / 25 * H;
  ctx.save();
  ctx.shadowColor = 'rgba(255,220,150,0.85)'; ctx.shadowBlur = W * 0.018;
  ctx.fillStyle = '#fff1ce';
  for (const sign of [-1, 1]) {
    ctx.fillRect(W / 2 + sign * sep / 2 - slitW / 2, H / 2 - slitH / 2, slitW, slitH);
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const sign of [-1, 1]) {
    ctx.fillRect(W / 2 + sign * sep / 2 - slitW * 0.20, H / 2 - slitH / 2, slitW * 0.40, slitH);
  }
  return makeTexture(canvas, 16);
}

export function makeGlowTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.10, 'rgba(255,244,214,0.95)');
  g.addColorStop(0.26, 'rgba(255,214,144,0.48)');
  g.addColorStop(0.52, 'rgba(255,171,84,0.14)');
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return makeTexture(canvas, 4);
}

export function makeLensTopGlowTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(220,245,255,0.85)');
  g.addColorStop(0.25, 'rgba(160,220,255,0.28)');
  g.addColorStop(0.65, 'rgba(90,180,255,0.06)');
  g.addColorStop(1, 'rgba(50,140,220,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return makeTexture(canvas, 4);
}

// ---------------------------------------------------------------------------
// 1 m 毫米钢直尺（每格 1 mm，每 5 cm 标注一次；用于测量 L）
// ---------------------------------------------------------------------------
export function makeLongRulerTexture() {
  // 4096 × 116 的贴图宽高比按 1 m × 28 mm 的真实钢直尺设置，避免文字和刻度被拉长。
  const { canvas, ctx } = makeCanvas(4096, 116);
  const W = canvas.width, H = canvas.height;
  // 冷轧钢表面
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d7ddd9');
  g.addColorStop(0.18, '#f4f5f1');
  g.addColorStop(0.58, '#dfe3df');
  g.addColorStop(1, '#aeb6b5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 轻微、确定性的拉丝纹（避免每次生成不一致）
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = `rgba(30,44,50,${0.016 + (i % 5) * 0.005})`;
    ctx.lineWidth = 1;
    const y = 12 + ((i * 37) % (H - 22));
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(27,39,43,.72)'; ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, W - 3, H - 3);

  // 每格 1 mm；零刻度贴左端，1 m 终点贴右端
  for (let mm = 0; mm <= 1000; mm++) {
    const x = (mm / 1000) * (W - 1);
    const cm = mm % 10 === 0;
    const half = mm % 5 === 0;
    ctx.strokeStyle = '#10181c';
    ctx.lineWidth = cm ? 5 : half ? 3.8 : 2.2;
    ctx.beginPath();
    ctx.moveTo(x, cm ? 54 : half ? 70 : 84);
    ctx.lineTo(x, H - 4);
    ctx.stroke();
  }
  // 每 5 cm 标注（尺面数字单位为 cm；1 cm = 10 mm）
  ctx.fillStyle = '#10181c';
  ctx.font = '700 34px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.textBaseline = 'alphabetic';
  for (let cm = 0; cm <= 100; cm += 5) {
    const x = (cm / 100) * W;
    const text = String(cm);
    ctx.textAlign = cm === 0 ? 'left' : cm === 100 ? 'right' : 'center';
    ctx.fillText(text, x, 38);
  }
  return makeTexture(canvas, 16);
}

export function makeKnurlTexture() {
  const { canvas, ctx } = makeCanvas(256, 64);
  ctx.fillStyle = '#8d969b';
  ctx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(10,15,18,.55)' : 'rgba(235,242,245,.45)';
    ctx.fillRect(i * 4, 0, 2, 64);
  }
  return makeTexture(canvas, 8);
}
