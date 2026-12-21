// 光学与数据处理核心
// 依据 JY 64-81 / J2515 说明书与视频样片参数建模
// 波长单位：nm；长度单位：mm（除特别注明）

export const FILTERS = {
  white: {
    key: 'white', label: '白光', sub: '钨丝灯连续光谱', central: null, fwhm: 0,
    color: '#fff3dc', ink: '#f4f0e4', note: '不加滤光片'
  },
  red: {
    key: 'red', label: '红光', sub: '视频样品 642 nm', central: 642, fwhm: 24,
    color: '#ff5348', ink: '#ff6a5d', note: '视频配套滤光片，实测中心波长约 642 nm'
  },
  blue: {
    key: 'blue', label: '蓝光', sub: '视频样品 430 nm', central: 430, fwhm: 20,
    color: '#5a78ff', ink: '#7a91ff', note: '视频配套滤光片，实测中心波长约 430 nm'
  },
  green: {
    key: 'green', label: '绿光', sub: '标配件 535 nm', central: 535, fwhm: 22,
    color: '#46d886', ink: '#61e49b', note: 'J2515 标配绿色滤光片（峰值 535±10 nm）'
  }
};

export const DOUBLE_SLITS = {
  '0.250': {
    d: 0.250, b: 0.040, label: 'd = 0.250 mm', short: '0.250 mm',
    name: '双缝 1 号', tolerance: 0.003, slitWidthRange: '0.035 ~ 0.050 mm'
  },
  '0.200': {
    d: 0.200, b: 0.032, label: 'd = 0.200 mm', short: '0.200 mm',
    name: '双缝 2 号', tolerance: 0.003, slitWidthRange: '0.028 ~ 0.040 mm'
  }
};

export const PHYS = {
  singleSlitWidth: 0.100,            // mm，JY 64-81
  singleDoubleGap: 0.100,            // m，单缝到双缝的典型轴向间距
  baseL: 600,                        // mm，不加接长管
  extL: 700,                         // mm，加接长管
  cal0: 5.00,                        // mm，分划板中心对准零级时的手轮读数（课件机械零点）
  n: 4,                              // 视频取第1条与第4条亮纹（3个间距）
  records: ['red_025', 'red_020', 'blue_025', 'blue_020'],
  lampNominalV: 12,
  lampPower: 18,
  lampLens: 50,
  lampSlit: 250,
  reticleTolerance: 0.060,           // mm，读数允许的对准偏差
  eyepieceF: 50,
  headRange: [0, 20]
};

export const RECORD_META = {
  red_025: { key: 'red_025', filter: 'red', dKey: '0.250', d: 0.250, label: '红光 · d = 0.250 mm' },
  red_020: { key: 'red_020', filter: 'red', dKey: '0.200', d: 0.200, label: '红光 · d = 0.200 mm' },
  blue_025: { key: 'blue_025', filter: 'blue', dKey: '0.250', d: 0.250, label: '蓝光 · d = 0.250 mm' },
  blue_020: { key: 'blue_020', filter: 'blue', dKey: '0.200', d: 0.200, label: '蓝光 · d = 0.200 mm' }
};

export const VIDEO_TABLE = {
  red: [
    { d: 0.250, a1: 6.98, an: 12.30, dx: 1.77, lambda: 632 },
    { d: 0.200, a1: 8.24, an: 15.08, dx: 2.28, lambda: 651 }
  ],
  blue: [
    { d: 0.250, a1: 8.42, an: 11.98, dx: 1.19, lambda: 425 },
    { d: 0.200, a1: 9.60, an: 14.16, dx: 1.52, lambda: 434 }
  ],
  redAverage: 642,
  blueAverage: 430
};

// ---------------------------------------------------------------------------
// 光谱：普朗克辐射 × 滤光片透射 × CIE 1931 人眼函数，直接换算为线性 sRGB 权重
// ---------------------------------------------------------------------------

const WAVELENGTHS = [];
for (let l = 380; l <= 760; l += 4) WAVELENGTHS.push(l);

function gauss(x, mu, s1, s2) {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
}

// Wyman, Sloan, Shirley (2013) 对 CIE 1931 2° 颜色匹配函数的多高斯拟合
function cie1931(lam) {
  const x = 1.056 * gauss(lam, 599.8, 37.9, 31.0)
    + 0.362 * gauss(lam, 442.0, 16.0, 26.7)
    - 0.065 * gauss(lam, 501.1, 20.4, 26.2);
  const y = 0.821 * gauss(lam, 568.8, 46.9, 40.5)
    + 0.286 * gauss(lam, 530.9, 16.3, 31.1);
  const z = 1.217 * gauss(lam, 437.0, 11.8, 36.0)
    + 0.681 * gauss(lam, 459.0, 26.0, 13.8);
  return [Math.max(0, x), Math.max(0, y), Math.max(0, z)];
}

// 2856 K 钨丝灯相对光谱功率（峰值归一）
function planck2856(lamNm) {
  const h = 6.62607015e-34, c = 2.99792458e8, k = 1.380649e-23;
  const l = lamNm * 1e-9;
  const T = 2856;
  return 1 / (Math.pow(l, 5) * (Math.exp(h * c / (l * k * T)) - 1));
}

const PLANCK_MAX = (() => {
  let m = 0;
  for (const l of WAVELENGTHS) m = Math.max(m, planck2856(l));
  return m;
})();

// sRGB / XYZ 矩阵（D65）
function xyzToLinearRGB(x, y, z) {
  return [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.057 * x - 0.204 * y + 1.057 * z
  ];
}

const SPECTRAL_CACHE = new Map();

// 人眼/相机对 2856 K 钨丝灯的白平衡适应：
// 若不补偿，连续光谱的中央“白色”零级亮纹会偏橙；补偿后中央亮纹显示为中性白。
const WHITE_BALANCE = (() => {
  let sr = 0, sg = 0, sb = 0;
  for (const lam of WAVELENGTHS) {
    const s = planck2856(lam) / PLANCK_MAX;
    const [xb, yb, zb] = cie1931(lam);
    const [r, g, b] = xyzToLinearRGB(s * xb, s * yb, s * zb);
    sr += Math.max(0, r); sg += Math.max(0, g); sb += Math.max(0, b);
  }
  const target = (sr + sg + sb) / 3;
  return [target / sr, target / sg, target / sb];
})();

function spectralTerms(filterKey) {
  if (SPECTRAL_CACHE.has(filterKey)) return SPECTRAL_CACHE.get(filterKey);
  const f = FILTERS[filterKey] || FILTERS.white;
  const terms = [];
  let peakY = 0;
  for (const lam of WAVELENGTHS) {
    const s = planck2856(lam) / PLANCK_MAX;
    let trans = 1;
    if (f.central) {
      const sigma = f.fwhm / 2.35482;
      trans = Math.exp(-0.5 * Math.pow((lam - f.central) / sigma, 2));
    }
    const [xb, yb, zb] = cie1931(lam);
    const X = s * trans * xb;
    const Y = s * trans * yb;
    const Z = s * trans * zb;
    let [r, g, b] = xyzToLinearRGB(X, Y, Z);
    r *= WHITE_BALANCE[0]; g *= WHITE_BALANCE[1]; b *= WHITE_BALANCE[2];
    // 单缝空间相干因子（逐波长）
    const coherence = Math.abs(sinc(Math.PI * 0.00025 * 0.0001 / (lam * 1e-9 * PHYS.singleDoubleGap)));
    terms.push({ lam, r, g, b, y: Y, coherence });
    peakY += Y;
  }
  const data = { terms, peakY };
  SPECTRAL_CACHE.set(filterKey, data);
  return data;
}

export function sinc(x) {
  if (Math.abs(x) < 1e-8) return 1;
  return Math.sin(x) / x;
}

function sourceCoherence(filterKey, d, lamNm) {
  const f = FILTERS[filterKey] || FILTERS.white;
  if (!f.central) {
    return Math.abs(sinc(Math.PI * d * PHYS.singleSlitWidth / (lamNm * 1e-6 * PHYS.singleDoubleGap)));
  }
  // 宽带滤光片：按光谱加权平均（在 spectralTerms 中已逐波长）
  return null;
}

/**
 * 生成屏幕上的干涉光强分布（线性 sRGB，已按全对比度峰值归一）
 * 返回 { N, sMin, sMax, s, full, zero }，full 为有干涉项，zero 为无干涉项。
 * full/zero 均为 Float32Array(N*3)，线性 sRGB 且共同归一化。
 * s 坐标：屏幕横向位置（mm），0 为光轴（零级）。
 */
export function buildFringeProfile({ filter = 'white', d = 0.25, L = 700 }) {
  const S_MIN = -22, S_MAX = 30, N = 1500;
  const ds = (S_MAX - S_MIN) / (N - 1);
  const data = spectralTerms(filter);
  const f = FILTERS[filter] || FILTERS.white;
  const b = d >= 0.225 ? 0.040 : 0.032; // 双缝单缝宽（mm），按 JY 64-81 取值
  const terms = data.terms;

  // 为每个波长准备干涉/空间相干因子
  const lamInfo = terms.map(term => {
    // 单缝宽 a0、双缝间距 d、波长 λ 均用 mm；单缝到双缝的距离 z 用 mm。
    const coherence = Math.abs(sinc(
      Math.PI * d * PHYS.singleSlitWidth / (term.lam * 1e-6 * PHYS.singleDoubleGap * 1000)
    ));
    return { ...term, vis: 0.96 * coherence };
  });

  const full = new Float32Array(N * 3);
  const zero = new Float32Array(N * 3);
  let maxVal = 1e-9;

  for (let i = 0; i < N; i++) {
    const ss = S_MIN + i * ds;
    const sinTheta = ss / Math.sqrt(ss * ss + L * L);
    let rf = 0, gf = 0, bf = 0;
    let rz = 0, gz = 0, bz = 0;
    for (let j = 0; j < lamInfo.length; j++) {
      const t = lamInfo[j];
      const lamMm = t.lam * 1e-6;
      const beta = Math.PI * b * sinTheta / lamMm;
      const env = sinc(beta) ** 2;
      const phase = 2 * Math.PI * d * sinTheta / lamMm;
      const interference = env * 0.5 * (1 + t.vis * Math.cos(phase));
      const base = env * 0.5;
      rf += interference * t.r; gf += interference * t.g; bf += interference * t.b;
      rz += base * t.r; gz += base * t.g; bz += base * t.b;
    }
    full[i * 3] = Math.max(0, rf); full[i * 3 + 1] = Math.max(0, gf); full[i * 3 + 2] = Math.max(0, bf);
    zero[i * 3] = Math.max(0, rz); zero[i * 3 + 1] = Math.max(0, gz); zero[i * 3 + 2] = Math.max(0, bz);
    maxVal = Math.max(maxVal, rf, gf, bf);
  }
  const inv = 1 / maxVal;
  for (let i = 0; i < N * 3; i++) { full[i] *= inv; zero[i] *= inv; }
  return { N, sMin: S_MIN, sMax: S_MAX, ds, full, zero, filter, d, L, central: f.central };
}

export function linearToSrgb(v) {
  v = Math.max(0, Math.min(1, v));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

export function profileIndexAt(profile, s) {
  const t = (s - profile.sMin) / (profile.sMax - profile.sMin);
  return Math.max(0, Math.min(profile.N - 1, Math.round(t * (profile.N - 1))));
}

/**
 * 给定位置 s、对比度因子、照明因子，返回 sRGB 0..255
 * 通过在全对比与无干涉两条曲线间线性插值，快速模拟条纹对比度变化。
 */
export function sampleProfileRGB(profile, s, contrast = 1, illum = 1) {
  const i = profileIndexAt(profile, s);
  const c = Math.max(0, Math.min(1, contrast));
  const k = 1 - c;
  const il = Math.max(0, illum);
  const out = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const v = (profile.full[i * 3 + ch] * c + profile.zero[i * 3 + ch] * k) * il;
    out[ch] = Math.round(255 * linearToSrgb(v));
  }
  return out;
}

export function fringeSpacingMm(filterKey, d, L) {
  const f = FILTERS[filterKey];
  if (!f || !f.central) return null;
  return (f.central * 1e-6) * L / d;
}

export function lambdaFromReading(d, dx, L) {
  return (d * dx / L) * 1e6; // nm
}

export function roundRead(v, step = 0.02) {
  // 游标测量头按 0.02 mm 读数；螺旋测微头按 0.01 mm 读数
  const q = Math.max(0.001, Number(step) || 0.02);
  return Math.round((Math.round(v / q) * q) * 1000) / 1000;
}

export function fmt(v, digits = 2) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return Number(v).toFixed(digits);
}

/** 单色光波长（nm）换算为显示用 sRGB 颜色 */
export function wavelengthToRGB(lamNm) {
  const [xb, yb, zb] = cie1931(lamNm);
  const [r, g, b] = xyzToLinearRGB(xb, yb, zb);
  const m = Math.max(r, g, b, 1e-6);
  const toByte = v => Math.round(255 * linearToSrgb(Math.max(0, v / m)));
  return [toByte(r), toByte(g), toByte(b)];
}

export function readingNearestFringe(reading, filterKey, d, L) {
  const dx = fringeSpacingMm(filterKey, d, L);
  if (!dx) return { dx: null, m: 0, residual: null, aligned: false };
  const offset = reading - PHYS.cal0;
  const m = Math.round(offset / dx);
  const residual = offset - m * dx;
  return { dx, m, residual, aligned: Math.abs(residual) <= PHYS.reticleTolerance };
}

/**
 * 当前可记录条件：仅红光/蓝光，L=700（课件数据表协议）
 */
export function recordKeyFor(filterKey, d) {
  const dKey = d === 0.25 ? '0.250' : d === 0.2 ? '0.200' : null;
  if (!dKey) return null;
  if (filterKey !== 'red' && filterKey !== 'blue') return null;
  return `${filterKey}_${dKey === '0.250' ? '025' : '020'}`;
}

export function computeRow(rec) {
  if (!rec || rec.a1 === null || rec.an === null || rec.a1 === undefined || rec.an === undefined) {
    return { complete: false, deltaX: null, lambda: null };
  }
  const dx = (rec.an - rec.a1) / (PHYS.n - 1);
  const lam = lambdaFromReading(rec.d, dx, rec.L);
  return { complete: true, deltaX: dx, lambda: lam };
}

export function computeDataset(records) {
  const out = {};
  for (const key of PHYS.records) {
    const rec = records[key];
    const row = computeRow(rec);
    out[key] = { ...rec, ...row };
  }
  for (const color of ['red', 'blue']) {
    const keys = [`${color}_025`, `${color}_020`];
    const vals = keys.map(k => out[k].lambda).filter(v => v !== null && v !== undefined);
    out[`${color}Average`] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    out[`${color}Complete`] = keys.every(k => out[k].complete);
  }
  out.allComplete = ['red', 'blue'].every(c => out[`${c}Complete`]);
  return out;
}

// ---------------------------------------------------------------------------
// 物理质量模型：光源、共轴、狭缝平行、调焦和测量头转动对亮度/对比度的影响
// ---------------------------------------------------------------------------

export function opticalQuality(s) {
  const measurement = !!(s.installed && s.installed.measurement);
  const power = s.powerOn ? Math.pow(Math.min(16, Math.max(0, s.voltage)) / 12, 3.1) : 0;
  const lampY = (s.lampY || 0) * 1000;     // m -> mm
  const lampZ = (s.lampZ || 0) * 1000;
  const lensY = (s.lensY || 0) * 1000;
  const lensZ = (s.lensZ || 0) * 1000;
  // 光源、透镜偏离光轴造成入射狭缝处光斑偏移和照度下降
  const overlap = Math.exp(-(
    Math.pow(lampY / 6.0, 2) + Math.pow(lampZ / 6.0, 2) +
    Math.pow(lensY / 6.0, 2) + Math.pow(lensZ / 6.0, 2)
  ));
  const lampSlit = s.lampSlitMm !== undefined ? s.lampSlitMm : PHYS.lampSlit;
  const lampLens = s.lampLensMm !== undefined ? s.lampLensMm : PHYS.lampLens;
  const focusDist = Math.exp(-Math.pow((lampLens - PHYS.lampLens) / 24, 2));
  const lampPos = Math.exp(-Math.pow((lampSlit - PHYS.lampSlit) / 38, 2));
  const collection = focusDist * lampPos;
  const illumination = power * overlap * collection;
  const parallaxContrast = Math.exp(-Math.pow((s.slitAngle || 0) / 7.0, 2));
  const focus = measurement ? (0.28 + 0.72 * Math.max(0, Math.min(1, s.focus || 0))) : 1;
  // 测量头绕光轴转动只改变分划线相对条纹的方向，不改变干涉条纹本身的对比度；
  // 读数时另以 |headRot| ≤ 1° 作为分划线对准条件。
  const contrast = parallaxContrast * focus;
  return {
    power, overlap, collection, lampPos, focusDist,
    illumination, contrast,
    clarity: Math.sqrt(Math.max(0, illumination)) * contrast,
    lampLensMm: lampLens, lampSlitMm: lampSlit,
    lampOffsetMm: Math.hypot(lampY, lampZ),
    lensOffsetMm: Math.hypot(lensY, lensZ)
  };
}
