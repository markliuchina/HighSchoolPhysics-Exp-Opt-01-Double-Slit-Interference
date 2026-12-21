import {
  FILTERS, PHYS, sampleProfileRGB, fringeSpacingMm, readingNearestFringe, linearToSrgb, profileIndexAt
} from './physics.js';

const OFFSCREEN = document.createElement('canvas');
OFFSCREEN.width = 1400;
OFFSCREEN.height = 1;
const OFF_CTX = OFFSCREEN.getContext('2d');

/**
 * 生成一维彩色光强条带（线性插值、带对比度和照度）。
 * s 从左到右对应 centerOffset ± fieldWidth/2。
 */
export function makePatternStrip(profile, contrast, illum, centerOffset, fieldWidth, width = 1000) {
  if (!profile) return null;
  const w = Math.max(2, Math.min(1400, Math.round(width)));
  const img = OFF_CTX.createImageData(w, 1);
  const data = img.data;
  const c = Math.max(0, Math.min(1, contrast));
  const il = Math.max(0, Math.min(1.5, illum));
  const s0 = centerOffset - fieldWidth / 2;
  const span = fieldWidth;
  const step = profile.ds;
  for (let x = 0; x < w; x++) {
    const s = s0 + (x / (w - 1)) * span;
    // 线性插值采样，保持条纹边缘柔和
    const fi = (s - profile.sMin) / step;
    const i0 = Math.max(0, Math.min(profile.N - 1, Math.floor(fi)));
    const i1 = Math.max(0, Math.min(profile.N - 1, i0 + 1));
    const f = Math.max(0, Math.min(1, fi - i0));
    for (let ch = 0; ch < 3; ch++) {
      const fv = profile.full[i0 * 3 + ch] * (1 - f) + profile.full[i1 * 3 + ch] * f;
      const zv = profile.zero[i0 * 3 + ch] * (1 - f) + profile.zero[i1 * 3 + ch] * f;
      const v = (fv * c + zv * (1 - c)) * il;
      data[x * 4 + ch] = Math.round(255 * linearToSrgb(Math.max(0, Math.min(1, v))));
    }
    data[x * 4 + 3] = 255;
  }
  OFF_CTX.putImageData(img, 0, 0);
  // 复制到独立 canvas，避免下一次绘制覆盖
  const copy = document.createElement('canvas');
  copy.width = w; copy.height = 1;
  copy.getContext('2d').drawImage(OFFSCREEN, 0, 0);
  return copy;
}

function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(rect.width * dpr);
  const H = Math.round(rect.height * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W; canvas.height = H;
  }
  return { w: rect.width, h: rect.height, W, H, dpr };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * 在右侧“目镜视场”画布上绘制眼前的圆形视场、条纹、分划板与目标标记。
 */
export function drawEyepieceView(canvas, opts) {
  const dims = fitCanvas(canvas);
  if (!dims) return;
  const { w, h, dpr, W, H } = dims;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // 视场外框背景
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 4, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, '#10242d');
  bg.addColorStop(0.55, '#081218');
  bg.addColorStop(1, '#020607');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) * 0.445;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = '#010405';
  ctx.fill();
  ctx.clip();

  const {
    profile, state, quality, mode, centerOffset = 0, fieldWidth = 20,
    targetOrder = null, dx = null, showReticle = false, headRot = 0,
    guided = false, observationActive = false
  } = opts;

  const installed = mode === 'measurement' || mode === 'observation';
  const lightOn = installed && quality && quality.illumination > 0.012 && profile;
  let standbyText = '';
  if (!installed) standbyText = '尚未安装观察系统';
  else if (!quality || quality.power < 0.012) standbyText = '光源未开启';
  else if (!profile) standbyText = '正在生成视场…';
  else if (lightOn) standbyText = '';

  if (lightOn) {
    const strip = makePatternStrip(
      profile, quality.contrast, Math.min(1, Math.pow(quality.illumination, 0.82)),
      centerOffset, fieldWidth, 1200
    );
    if (strip) {
      ctx.imageSmoothingEnabled = true;
      // 图像高 1px，按视场直径精确铺满；圆形边缘处半径 R 恰好对应 fieldWidth/2
      ctx.drawImage(strip, 0, 0, strip.width, 1, cx - R, cy - R, R * 2, R * 2);
      // 白光的中心零级提示
      if (mode === 'observation' && state && state.filter === 'white') {
        // 仅标注零级位置
        drawFringeTicks(ctx, cx, cy, R, 0, 0, fieldWidth, null, 0);
        drawZeroTag(ctx, cx, cy, R, true);
      }
    }
  } else if (standbyText) {
    // 暗场中显示提示
    ctx.fillStyle = 'rgba(150,188,202,0.52)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(14, R * 0.095)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(standbyText, cx, cy);
  }

  // 暗角与场镜镀膜反光
  const vig = ctx.createRadialGradient(cx, cy, R * 0.52, cx, cy, R);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.74, 'rgba(0,0,0,0.04)');
  vig.addColorStop(1, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

  // 分划板
  if (showReticle && installed) {
    ctx.save();
    ctx.translate(cx, cy);
    // 与三维中绕 +X 轴转动的视觉方向保持一致（从 +X 端看，正角为逆时针）
    ctx.rotate(-(headRot || 0) * Math.PI / 180);
    const line = 'rgba(226,242,250,0.76)';
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(0.8, R * 0.0065);
    const halfH = R * 0.88;
    for (const off of [-0.06, 0, 0.06]) {
      ctx.globalAlpha = off === 0 ? 0.95 : 0.65;
      ctx.beginPath();
      ctx.moveTo(off * R, -halfH);
      ctx.lineTo(off * R, halfH);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = Math.max(0.8, R * 0.0058);
    ctx.beginPath();
    ctx.moveTo(-R * 0.82, 0);
    ctx.lineTo(R * 0.82, 0);
    ctx.stroke();
    ctx.globalAlpha = 0.65;
    for (let k = -6; k <= 6; k++) {
      if (k === 0) continue;
      const x = k * R * 0.085;
      ctx.beginPath();
      ctx.moveTo(x, -R * 0.035);
      ctx.lineTo(x, R * 0.035);
      ctx.stroke();
    }
    // 中央小圈
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(0.8, R * 0.0045);
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.095, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 目标级次标记
  if (installed && mode === 'measurement' && dx && state) {
    const mono = state.filter === 'red' || state.filter === 'blue' || state.filter === 'green';
    if (mono) {
      const offset = centerOffset;
      const targetM = targetOrder;
      drawFringeTicks(ctx, cx, cy, R, dx, offset, fieldWidth, targetM, targetOrder);
      // 中央零级与目标级次文字
      if (targetM !== null && targetM !== undefined) {
        const sRel = targetM * dx - offset;
        const x = cx + (sRel / (fieldWidth / 2)) * R;
        if (Math.abs(x - cx) < R * 0.92) {
          const aligned = readingNearestFringe(state.reading, state.filter, state.d, state.L).aligned
            && readingNearestFringe(state.reading, state.filter, state.d, state.L).m === targetM;
          drawOrderTag(ctx, x, cy - R * 0.80, targetM, aligned, true);
        }
      }
      // 0 级不再叠加文字标记，避免目标级次标签相互遮挡；中心刻线本身即可用于计数。
    } else if (state.filter === 'white') {
      ctx.fillStyle = 'rgba(235,246,250,0.55)';
      ctx.textAlign = 'center';
      ctx.font = `600 ${Math.max(13, R * 0.08)}px "Microsoft YaHei", sans-serif`;
      ctx.fillText('白光仅用于观察，不用于测量', cx, cy + R * 0.83);
    }
  }

  // 顶部目标提示（圆形上方的内缘）
  const ring = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  ring.addColorStop(0, 'rgba(164,230,255,0.45)');
  ring.addColorStop(0.4, 'rgba(90,149,177,0.14)');
  ring.addColorStop(1, 'rgba(255,199,106,0.22)');
  ctx.restore();

  // 外圈、场镜边缘
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 3.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(160,211,230,0.28)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 8, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(91,147,173,0.16)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  // 场镜高光
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx - R * 0.30, cy - R * 0.40, R * 0.62, Math.PI * 1.06, Math.PI * 1.42);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = R * 0.05;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // 顶部极小的“观察/测量”提示在画布外由 DOM 负责；这里画底部视场标记
  if (installed) {
    ctx.save();
    ctx.fillStyle = 'rgba(191,224,236,0.45)';
    ctx.font = `600 ${Math.max(12, R * 0.072)}px "Bahnschrift", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('J2515', cx - R * 0.74, cy + R * 0.82);
    ctx.textAlign = 'right';
    ctx.fillText(showReticle ? (opts.headType === 'micrometer' ? '分划板 · 0.01 mm' : '分划板 · 0.02 mm') : '毛玻璃屏', cx + R * 0.74, cy + R * 0.82);
    ctx.restore();
  }
}

function drawFringeTicks(ctx, cx, cy, R, dx, offset, fieldWidth, targetOrder, targetOrder2) {
  if (!dx) return;
  const yTop = cy - R * 0.90;
  const yBot = yTop + R * 0.055;
  for (let m = -12; m <= 14; m++) {
    const sRel = m * dx - offset;
    const x = cx + (sRel / (fieldWidth / 2)) * R;
    if (x < cx - R * 0.88 || x > cx + R * 0.88) continue;
    const isTarget = (targetOrder !== null && targetOrder !== undefined && m === targetOrder);
    ctx.strokeStyle = isTarget ? 'rgba(255,208,131,0.95)' : 'rgba(184,224,238,0.34)';
    ctx.lineWidth = isTarget ? 2.2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yBot + (isTarget ? R * 0.015 : 0));
    ctx.stroke();
  }
}

function drawOrderTag(ctx, x, y, m, aligned, target = false) {
  const labels = { 0: '0', 1: '1', '-1': '−1' };
  const label = labels[m] !== undefined ? labels[m] : String(m);
  ctx.save();
  ctx.font = '700 14px "Bahnschrift", "Microsoft YaHei", sans-serif';
  const text = target ? `目标 ${label}` : label;
  const tw = ctx.measureText(text).width;
  const w = tw + 18, h = 26;
  const px = x - w / 2;
  ctx.fillStyle = target
    ? (aligned ? 'rgba(45,160,108,0.92)' : 'rgba(91,70,30,0.94)')
    : 'rgba(9,23,30,0.78)';
  roundRectPath(ctx, px, y - h / 2, w, h, 9);
  ctx.fill();
  ctx.strokeStyle = target
    ? (aligned ? 'rgba(121,236,180,0.85)' : 'rgba(255,200,112,0.65)')
    : 'rgba(141,190,208,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = target ? (aligned ? '#eafff6' : '#ffe0af') : 'rgba(194,224,236,0.82)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, px + w / 2, y + 0.5);
  ctx.restore();
}

function drawZeroTag(ctx, cx, cy, R, white = false) {
  ctx.save();
  ctx.fillStyle = white ? 'rgba(255,244,217,0.85)' : 'rgba(190,224,236,0.65)';
  ctx.font = `700 ${Math.max(13, R * 0.075)}px "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(white ? '中央白色零级亮纹' : '0 级', cx, cy - R * 0.82);
  ctx.restore();
}

/**
 * 画到 3D 毛玻璃屏的方形 CanvasTexture 上。
 */
/**
 * 测量头读数放大窗：游标头（0.02 mm）或螺旋测微头（0.01 mm）。
 * 画出的分度、零点位置和对齐格与 3D 模型及数字读数使用同一个 state.reading。
 */
export function drawReadingScaleZoom(canvas, opts = {}) {
  const dims = fitCanvas(canvas);
  if (!dims) return;
  const { w, h, dpr } = dims;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const reading = Math.max(0, Math.min(20, Number(opts.reading) || 0));
  const headType = opts.headType === 'micrometer' ? 'micrometer' : 'vernier';

  ctx.fillStyle = '#051018';
  roundRectPath(ctx, 0, 0, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,233,255,.24)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, 0.5, 0.5, w - 1, h - 1, 10);
  ctx.stroke();

  if (headType === 'micrometer') {
    // 固定套筒：0–25 mm，0.5 mm 分度
    const pad = 16;
    const xOf = mm => pad + (mm / 25) * (w - pad * 2);
    const yTop = 16, yMid = h * 0.44;
    ctx.fillStyle = '#d5ddda';
    roundRectPath(ctx, pad, yTop - 8, w - pad * 2, yMid - yTop + 15, 4);
    ctx.fill();
    ctx.strokeStyle = '#11181c';
    ctx.fillStyle = '#11181c';
    for (let half = 0; half <= 50; half++) {
      const mm = half / 2;
      const x = xOf(mm);
      const whole = Math.abs(mm - Math.round(mm)) < 1e-6;
      const five = whole && Math.round(mm) % 5 === 0;
      ctx.lineWidth = five ? 1.6 : whole ? 1.2 : 0.8;
      ctx.beginPath();
      ctx.moveTo(x, yTop + 2);
      ctx.lineTo(x, whole ? yMid + 5 : yMid);
      ctx.stroke();
      if (five) {
        ctx.font = '700 10px "Bahnschrift", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(String(Math.round(mm)), x, yTop - 4);
      }
    }
    // 微分筒盖住套筒后半段，其左缘位于当前读数
    const edge = xOf(reading);
    ctx.fillStyle = 'rgba(47,67,76,.96)';
    roundRectPath(ctx, Math.max(pad, edge), yTop - 7, Math.max(0, w - pad - edge), yMid - yTop + 14, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,197,110,.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(edge, yTop - 8); ctx.lineTo(edge, yMid + 8); ctx.stroke();
    ctx.fillStyle = '#b6eaff';
    ctx.font = '600 9px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('微分筒边缘', Math.min(w - pad - 38, edge), yMid + 16);

    // 可动刻度：把微分筒圆周 50 分度在基准线附近展开
    const fixed = Math.floor(reading * 2) / 2;
    const n = Math.round((reading - fixed) / 0.01);
    const yB = h * 0.68;
    ctx.fillStyle = '#c7d0cf';
    roundRectPath(ctx, pad, yB, w - pad * 2, h - yB - 9, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(17,24,28,.8)';
    ctx.fillStyle = '#11181c';
    const count = 30;
    const step = (w - pad * 2) / count;
    const centerX = w / 2;
    for (let k = -15; k <= 15; k++) {
      const div = ((n + k) % 50 + 50) % 50;
      const x = centerX + k * step;
      const major = div % 5 === 0;
      ctx.lineWidth = major ? 1.5 : 0.8;
      ctx.beginPath();
      ctx.moveTo(x, yB);
      ctx.lineTo(x, major ? yB + 18 : yB + 12);
      ctx.stroke();
      if (major) {
        ctx.font = '700 10px "Bahnschrift", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(String(div), x, yB + 22);
      }
    }
    ctx.strokeStyle = '#c5382d';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(centerX, yB - 4); ctx.lineTo(centerX, yB + 42); ctx.stroke();
    // 固定套筒当前已读到的 \(\frac12\) mm 刻度
    ctx.strokeStyle = 'rgba(255,197,110,.9)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(xOf(fixed), yMid + 2); ctx.lineTo(xOf(fixed), yMid + 16); ctx.stroke();
  } else {
    // 游标头：主尺 0–70 mm（cm 标注）+ 白色游标尺 49 mm（50 分度）
    const pad = 12;
    const xOf = mm => pad + (mm / 70) * (w - pad * 2);
    const mainBottom = h * 0.40;
    const whiteTop = mainBottom + 1;
    const whiteBottom = h - 10;
    ctx.fillStyle = '#d2d9d4';
    roundRectPath(ctx, pad - 3, 8, w - pad * 2 + 6, mainBottom - 8, 4);
    ctx.fill();
    ctx.strokeStyle = '#11181c';
    ctx.fillStyle = '#11181c';
    for (let mm = 0; mm <= 70; mm++) {
      const x = xOf(mm);
      const cm = mm % 10 === 0;
      const half = mm % 5 === 0;
      ctx.lineWidth = cm ? 1.5 : half ? 1.15 : 0.75;
      ctx.beginPath();
      ctx.moveTo(x, cm ? mainBottom - 23 : half ? mainBottom - 17 : mainBottom - 10);
      ctx.lineTo(x, mainBottom);
      ctx.stroke();
      if (cm) {
        ctx.font = '700 10px "Bahnschrift", "Microsoft YaHei", sans-serif';
        ctx.textAlign = mm === 0 ? 'left' : mm === 70 ? 'right' : 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(String(mm / 10), mm === 0 ? x : mm === 70 ? x : x, 10);
      }
    }
    // 白色游标尺（滑到当前读数位置）
    const whiteX = xOf(reading);
    const whiteW = xOf(reading + 49) - whiteX;
    ctx.fillStyle = '#f3f0e6';
    roundRectPath(ctx, whiteX, whiteTop, whiteW, whiteBottom - whiteTop, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,29,33,.55)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, whiteX, whiteTop, whiteW, whiteBottom - whiteTop, 4);
    ctx.stroke();
    ctx.strokeStyle = '#11171b';
    ctx.fillStyle = '#11171b';
    for (let i = 0; i <= 50; i++) {
      const x = xOf(reading + i * 0.98);
      const major = i % 5 === 0;
      ctx.lineWidth = major ? 1.25 : 0.7;
      ctx.beginPath();
      ctx.moveTo(x, whiteTop + 1);
      ctx.lineTo(x, major ? whiteTop + 18 : whiteTop + 11);
      ctx.stroke();
      if (major) {
        ctx.font = '700 10px "Bahnschrift", "Microsoft YaHei", sans-serif';
        ctx.textAlign = i === 0 ? 'left' : i === 50 ? 'right' : 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(String((i / 5) % 10), i === 0 ? x + 1 : i === 50 ? x - 1 : x, whiteTop + 26);
      }
    }
    // 正确对齐的游标格
    const frac = reading - Math.floor(reading);
    const n = Math.min(49, Math.max(0, Math.round(frac / 0.02)));
    const ax = xOf(reading + n * 0.98);
    ctx.strokeStyle = '#c5382d';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(ax, 9); ctx.lineTo(ax, whiteBottom); ctx.stroke();
    ctx.fillStyle = '#c5382d';
    ctx.beginPath(); ctx.arc(ax, whiteTop, 3.2, 0, Math.PI * 2); ctx.fill();
  }
}

/**
 * 1 m 毫米钢直尺放大读数窗：用于测量双缝刻线面到分划板参考面的距离 L。
 * 画面内尺面标注为 cm，最小分度为 1 mm；红线表示分划板参考面。
 */
export function drawLRulerZoom(canvas, opts = {}) {
  const dims = fitCanvas(canvas);
  if (!dims) return;
  const { w, h, dpr } = dims;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const L = Math.max(0, Math.min(1000, Number(opts.L) || 700));
  const snapped = opts.snapped !== false;
  const span = 120; // mm; 放大窗口中可清楚看到 cm 刻度和 1 mm 分度
  const left = Math.max(0, Math.min(1000 - span, Math.round((L - span / 2) / 5) * 5));
  const right = Math.min(1000, left + span);
  const padL = 16, padR = 28;
  const midY = h * 0.54;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#eef0e8');
  g.addColorStop(0.5, '#dfe2da');
  g.addColorStop(1, '#bcc3bf');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(31,43,45,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

  // 未吸附时仍能看到尺面刻度轮廓，但整体变淡，避免误认为已完成读数。
  ctx.globalAlpha = snapped ? 1 : 0.32;
  const pxPerMm = (w - padL - padR) / (right - left);
  const xOf = mm => padL + (mm - left) * pxPerMm;
  for (let mm = left; mm <= right; mm++) {
    const x = xOf(mm);
    const cm = mm % 10 === 0;
    const half = mm % 5 === 0;
    ctx.strokeStyle = '#182327';
    ctx.lineWidth = cm ? 1.6 : half ? 1.1 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x, cm ? midY - 21 : half ? midY - 15 : midY - 10);
    ctx.lineTo(x, midY);
    ctx.stroke();
  }
  ctx.fillStyle = '#182327';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let cm = Math.ceil(left / 10) * 10; cm <= right; cm += 10) {
    ctx.font = `${snapped && Math.abs(cm - L) < 5 ? '800 12px' : '600 11px'} "Bahnschrift", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = snapped && Math.abs(cm - L) < 5 ? '#b52018' : '#182327';
    ctx.fillText(String(cm / 10), xOf(cm), midY + 5);
  }
  ctx.globalAlpha = 1;
  ctx.font = '600 10px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(27,41,45,.72)';
  ctx.fillText('cm', w - 7, midY + 5);
  ctx.textAlign = 'left';
  ctx.fillText('1 mm 分度', 9, h - 16);

  if (!snapped) return;

  // 分划板参考面（红线）
  const pointerX = xOf(L);
  ctx.strokeStyle = 'rgba(205,55,43,0.95)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pointerX, 5);
  ctx.lineTo(pointerX, h - 5);
  ctx.stroke();
  ctx.fillStyle = '#c9382b';
  ctx.beginPath();
  ctx.moveTo(pointerX - 5, 6);
  ctx.lineTo(pointerX + 5, 6);
  ctx.lineTo(pointerX, 14);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 11px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#a92b23';
  ctx.fillText(`分划板参考面 · ${(L / 10).toFixed(1)} cm`, pointerX, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d2a2c';
  ctx.font = '600 10px "Microsoft YaHei", sans-serif';
  ctx.fillText('钢直尺放大', 9, 8);
  if (opts.recorded) {
    ctx.fillStyle = 'rgba(22,90,56,.9)';
    ctx.font = '700 11px "Microsoft YaHei", sans-serif';
    ctx.fillText('已记录', 9, 22);
  }
}

// 单缝片 / 双缝片相对取向的放大示意（单缝倾角与 3D 转子角度同源）。
// 3D 缝片按真实 0.100 mm 缝宽、d=0.250/0.200 mm 建模；此处对两条双缝做局部放大便于辨认。
export function drawSlitPairZoom(canvas, opts = {}) {
  const dims = fitCanvas(canvas);
  if (!dims) return;
  const { w, h, dpr } = dims;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const angle = Math.max(-15, Math.min(15, Number(opts.angle) || 0));
  const d = Math.abs(Number(opts.d) - 0.2) < 1e-6 ? 0.2 : 0.25;
  const rad = angle * Math.PI / 180;
  ctx.fillStyle = '#05131c';
  roundRectPath(ctx, 0, 0, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(125,233,255,.20)'; ctx.lineWidth = 1;
  roundRectPath(ctx, 0.5, 0.5, w - 1, h - 1, 10); ctx.stroke();

  const leftX = w * 0.27, rightX = w * 0.76;
  const R = Math.min(31, h * 0.29);
  const cy = h * 0.50;

  // 左：单缝片（完整圆片 + 倾斜的亮缝）
  const g1 = ctx.createRadialGradient(leftX - R * .30, cy - R * .35, R * .08, leftX, cy, R * 1.15);
  g1.addColorStop(0, '#53504b'); g1.addColorStop(.55, '#23292d'); g1.addColorStop(1, '#0a1014');
  ctx.fillStyle = g1; ctx.beginPath(); ctx.arc(leftX, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(190,199,190,.55)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(leftX, cy, R - .8, 0, Math.PI * 2); ctx.stroke();
  ctx.save(); ctx.translate(leftX, cy);
  ctx.strokeStyle = 'rgba(180,220,235,.28)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(0, -R * 1.12); ctx.lineTo(0, R * 1.12); ctx.stroke();
  ctx.setLineDash([]);
  // 状态正方向约定为“拨杆手柄向右”；单缝片转子取相反号，画面中也反向倾斜
  ctx.rotate(-rad);
  ctx.shadowColor = 'rgba(255,222,155,.95)'; ctx.shadowBlur = 5;
  ctx.fillStyle = '#fff0cb';
  const sw = Math.max(2.2, R * .075);
  ctx.fillRect(-sw / 2, -R * .76, sw, R * 1.52);
  ctx.restore();

  // 右：双缝片局部放大（两条竖直亮缝，d 值与状态一致）
  const bw = Math.min(74, w * 0.26), bh = R * 1.85;
  const bx = rightX - bw / 2, by = cy - bh / 2;
  const g2 = ctx.createLinearGradient(0, by, 0, by + bh);
  g2.addColorStop(0, '#4f4a43'); g2.addColorStop(.55, '#22272b'); g2.addColorStop(1, '#0b1115');
  ctx.fillStyle = g2; roundRectPath(ctx, bx, by, bw, bh, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(190,199,190,.45)'; ctx.lineWidth = 1.2;
  roundRectPath(ctx, bx, by, bw, bh, 5); ctx.stroke();
  ctx.strokeStyle = 'rgba(180,220,235,.25)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(rightX, by - 3); ctx.lineTo(rightX, by + bh + 3); ctx.stroke();
  ctx.setLineDash([]);
  const sep = Math.min(bw * .42, 26);
  ctx.save(); ctx.shadowColor = 'rgba(255,222,155,.95)'; ctx.shadowBlur = 5;
  ctx.fillStyle = '#fff0cb';
  for (const s of [-1, 1]) ctx.fillRect(rightX + s * sep / 2 - sw / 2, by + bh * .16, sw, bh * .68);
  ctx.restore();

  // 标注
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillStyle = '#d7edf5'; ctx.font = '700 11.5px "Microsoft YaHei", sans-serif';
  ctx.fillText('单缝片', leftX, 6);
  ctx.fillText('双缝片（放大）', rightX, 6);
  ctx.font = '600 10px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(169,204,217,.88)';
  ctx.fillText('0.100 mm', leftX, h - 21);
  ctx.fillText(`d = ${d.toFixed(3)} mm`, rightX, h - 21);
  ctx.fillStyle = Math.abs(angle) <= 1 ? 'rgba(111,224,173,.95)' : 'rgba(255,197,110,.95)';
  ctx.font = '700 11px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.fillText(`夹角 ${angle > 0.0001 ? '+' : ''}${angle.toFixed(1)}°`, w / 2, h - 20);
}

export function drawGroundGlassScreen(canvas, profile, opts) {
  const { contrast, illum, centerOffset = 0, fieldWidth = 32 } = opts;
  const S = canvas.width;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = '#020707';
  ctx.fillRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2, R = S * 0.48;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  if (profile && illum > 0.012) {
    const strip = makePatternStrip(profile, contrast, Math.min(1, Math.pow(illum, 0.82)), centerOffset, fieldWidth, 800);
    if (strip) ctx.drawImage(strip, 0, 0, strip.width, 1, cx - R, cy - R, R * 2, R * 2);
  }
  const vig = ctx.createRadialGradient(cx, cy, R * 0.45, cx, cy, R);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, S, S);
  // 毛玻璃细微颗粒
  ctx.globalAlpha = 0.04;
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? '#ffffff' : '#000000';
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 1);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.strokeStyle = 'rgba(192,225,236,0.28)';
  ctx.lineWidth = S * 0.012;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
}
