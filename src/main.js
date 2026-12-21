import { LabScene, GEOM } from './scene.js';
import { PrincipleStudio } from './principle.js';
import { drawEyepieceView, drawLRulerZoom, drawReadingScaleZoom, drawSlitPairZoom } from './view.js';
import { typesetMath, tex } from './math.js';
import {
  FILTERS, DOUBLE_SLITS, PHYS, RECORD_META, VIDEO_TABLE,
  buildFringeProfile, opticalQuality, fringeSpacingMm, readingNearestFringe,
  roundRead, recordKeyFor, computeDataset, computeRow, fmt, wavelengthToRGB
} from './physics.js';

// 保持与上一版相同的状态版本，旧进度可继续读取；新字段在 loadState/normalizeState 中兼容出来。
const APP_VERSION = 5;
const STORAGE_KEY = 'dsh-double-slit-courseware-v1';
const VIDEO_FILE = '视频4：（演示实验）用双缝干涉测量光的波长.mp4';
const VIDEO_HREF = encodeURI('./' + VIDEO_FILE);
const X_SINGLE = GEOM.X_SINGLE;
const X_TUBE = GEOM.X_TUBE_CENTER;
const X_EXT = GEOM.X_EXT_CENTER;
// J2507 滑块都落在导轨内：灯/透镜基座半宽 23 mm，另留 2 mm 余量。
const LAMP_MIN_X = GEOM.RAIL_LEFT + GEOM.SLIDER_WIDTH / 2 + 0.002;
const LENS_MAX_X = X_SINGLE - 0.050;
const MIN_OPTIC_GAP = GEOM.SLIDER_WIDTH + 0.002;
const LAMP_SLIT_MIN_MM = 150;
const LAMP_SLIT_MAX_MM = Math.round((X_SINGLE - LAMP_MIN_X) * 1000);
const TOTAL_STEPS = 9;

const FILTER_ORDER = ['white', 'red', 'blue', 'green'];
const PART_NAMES = {
  supports: '半圆形支架环', tube: '遮光管', extension: '接长管', double: '双缝座',
  single: '单缝筒', observation: '观察系统', measurement: '测量头',
  lamp: '12 V 灯泡', lens: '照明透镜'
};
const PART_KEYS = Object.keys(PART_NAMES);
const INSTALLABLE_KEYS = ['supports', 'tube', 'extension', 'double', 'single', 'observation', 'lamp', 'lens', 'measurement'];
const HEAD_TYPES = {
  vernier: {
    key: 'vernier', label: '游标测量头', short: '游标',
    step: 0.02,
    spec: '主尺 1 mm 分度，游标 50 分度（总长 49 mm），最小读数 \\(0.02\\ \\mathrm{mm}\\)。'
  },
  micrometer: {
    key: 'micrometer', label: '螺旋测微测量头', short: '螺旋测微',
    step: 0.01,
    spec: '固定刻度 0.5 mm 分度，可动刻度 50 分度，最小读数 \\(0.01\\ \\mathrm{mm}\\)。'
  }
};
const headInfo = () => HEAD_TYPES[state?.headType] || HEAD_TYPES.vernier;

const QUIZ = [
  {
    q: '在双缝干涉实验中，单缝的作用是（　）',
    options: ['产生线光源，使双缝获得相干光', '只允许红光通过', '把光线会聚得更亮', '增大两缝之间的距离'],
    answer: 0,
    explain: '单缝宽度约 \\(0.100\\ \\mathrm{mm}\\)，用来获得线光源，保证到达双缝的两列光波具有稳定的相位关系；滤光片才负责选择波长。'
  },
  {
    q: '某同学把分划板中心刻线依次对准第 1 条和第 4 条亮纹中心，读数之差为 \\(a\\)，则相邻亮纹间距 \\(\\Delta x\\) 为（　）',
    options: ['\\(a/4\\)', '\\(a/3\\)', '\\(a\\)', '\\(3a\\)'],
    answer: 1,
    explain: '第 1 条到第 4 条之间有 3 个条纹间距，所以 \\(\\Delta x = \\frac{a}{4-1} = \\frac{a}{3}\\)。'
  },
  {
    q: '其他条件不变，只把双缝间距 \\(d\\) 减小，则相邻亮纹间距将（　）',
    options: ['变大', '变小', '不变', '无法判断'],
    answer: 0,
    explain: '由 \\(\\Delta x = \\frac{L\\lambda}{d}\\) 可知，\\(d\\) 减小，\\(\\Delta x\\) 变大。条纹间距与波长、屏距成正比，与双缝间距成反比。'
  },
  {
    q: '若光源、透镜、单缝的中心不在同一条轴线上，最可能出现的情况是（　）',
    options: ['条纹变暗、清晰度下降', '波长变大', '条纹间距一定变大', '双缝间距变大'],
    answer: 0,
    explain: '光没有充分照到单缝或双缝上，进入遮光管的光通量减少，条纹变暗甚至看不清。共轴调节是获得清晰条纹的前提。'
  },
  {
    q: '关于 J2515/J1202 的供电操作，正确的是（　）',
    options: ['把电压直接置于 \\(12\\ \\mathrm{V}\\) 档后闭合开关', '先在最低档闭合开关，再逐档升至 \\(12\\ \\mathrm{V}\\)', '先闭合开关，再接导线', '用交流输出且不必调压'],
    answer: 1,
    explain: '灯丝冷态电阻很小，刚点亮时电流较大。应先将电压放在最低档，再逐档升高至额定电压，以保护灯泡和学生电源。'
  }
];

const STEP_META = [
  {
    id: 'assemble', short: '装配干涉仪', title: '装配干涉仪',
    kicker: '01 / 09 · J2515 主机',
    intro: '把遮光管、接长管、双缝座、单缝筒和观察系统按顺序装到 J2507 光具座上，搭出 \\(L = 700\\ \\mathrm{mm}\\) 的干涉光路。',
    hint: '支架环要等高，遮光管轴线与导轨基本平行；接长管、双缝座、测量头都要装到底，使定位阶梯紧密接触，否则 \\(L\\) 会变大。',
    view: 'overview', open: ['secAssembly'], video: '实验器材与主机装配',
    tasks: [
      { id: 'supports', text: '安装两个半圆形支架环', check: s => !!s.installed.supports },
      { id: 'tube', text: '把遮光管架在支架环上', check: s => !!s.installed.tube },
      { id: 'extension', text: '装上接长管，使双缝到屏的距离 \\(L = 700\\ \\mathrm{mm}\\)', check: s => !!s.installed.extension && s.L === 700 },
      { id: 'double', text: '安装双缝座（本实验将换用 \\(d = 0.250\\ \\mathrm{mm}\\) 与 \\(0.200\\ \\mathrm{mm}\\) 两块双缝片）', check: s => !!s.installed.double },
      { id: 'single', text: '套上单缝筒，使单缝与双缝大致平行', check: s => !!s.installed.single },
      { id: 'observation', text: '在遮光管另一端装上观察系统（毛玻璃屏 + 目镜）', check: s => !!s.installed.observation || !!s.installed.measurement }
    ],
    actions: [
      { label: '打开原理演示', action: 'open-principle' },
      { label: '查看器材档案', action: 'open-equipment' }
    ]
  },
  {
    id: 'source', short: '安装光源并通电', title: '安装光源并通电',
    kicker: '02 / 09 · 光源与 J1202 学生电源',
    intro: '在遮光管前端安装 \\(12\\ \\mathrm{V}\\) 单丝灯泡和 \\(f = 50\\ \\mathrm{mm}\\) 照明透镜，用红、黑导线连接 J1202 学生电源，再安全地通电。',
    hint: '灯泡冷态电阻很小。先在最低电压 \\(2\\ \\mathrm{V}\\) 档闭合开关，再逐档升到 \\(12\\ \\mathrm{V}\\)；若亮度已满足实验要求，也可低于额定电压工作。',
    view: 'source', open: ['secAssembly', 'secPower'], video: '光源安装与通电',
    tasks: [
      { id: 'lamp', text: '安装 \\(12\\ \\mathrm{V}\\)、\\(15\\text{–}24\\ \\mathrm{W}\\) 单丝灯泡与灯座', check: s => !!s.installed.lamp },
      { id: 'lens', text: '安装 J2507 配套的 \\(f = 50\\ \\mathrm{mm}\\) 双凸透镜', check: s => !!s.installed.lens },
      { id: 'leads', text: '用红、黑导线把学生电源接到灯座', check: s => !!s.leadsConnected },
      { id: 'power', text: '先置最低档闭合开关，再把电压逐档升至 \\(12\\ \\mathrm{V}\\)', check: s => !!s.powerOn && s.voltage === 12 && !!s.flags.lampStartedLow }
    ]
  },
  {
    id: 'align', short: '共轴与白光干涉', title: '共轴调节与白光干涉',
    kicker: '03 / 09 · 灯丝、透镜、单缝',
    intro: '调节灯丝到单缝约 \\(25\\ \\mathrm{cm}\\)、透镜到灯丝约 \\(5\\ \\mathrm{cm}\\)，使灯丝像落在单缝中心；再调单、双缝平行，直到屏上出现清晰的彩色条纹。',
    hint: '灯丝到单缝约 \\(25\\ \\mathrm{cm}\\)（本装置可调范围约 \\(20\\)–\\(27\\ \\mathrm{cm}\\)），透镜固定在离灯丝约 \\(5\\ \\mathrm{cm}\\) 处。白光干涉条纹中央是白色零级亮纹，两侧是彩色条纹；灯丝像偏离单缝中心时条纹明显变暗；单、双缝不平行时条纹模糊、对比度下降。单缝拨杆靠单缝一段固定在单缝筒上的椭圆孔转轴板上（即视频中的转轴）：手柄长臂在右，连接单缝的短臂在左；左右拨动时短臂与手柄反向移动，短臂通过单缝片的径向槽带动单缝片绕光轴转动。夹角可在 \\(-15^\\circ\\)–\\(+15^\\circ\\) 之间双向调节：正向（拨杆向右）、负向（拨杆向左）都可用滑块、拖动手柄或拨杆处的 ◀ / ▶ 悬浮按钮完成；左下角的视角摇杆和按钮可转动、平移和缩放画面。可点底部“拨杆”或“缝片”视角查看（“缝片”会自动剖视，可同时看到单缝片和双缝片）。',
    // 真实实验中“约 25 cm”为初调位置范围；以图像清晰为准，避免出现图像清晰却因 5 mm 容差卡住的情况。
    view: 'source', open: ['secPower', 'secAlign'], video: '共轴调节、单双缝平行与白光干涉',
    tasks: [
      { id: 'distance', text: '调节位置：灯丝到单缝约 \\(250\\ \\mathrm{mm}\\)（\\(200\\)–\\(270\\ \\mathrm{mm}\\)），透镜到灯丝约 \\(50\\ \\mathrm{mm}\\)（\\(48\\)–\\(60\\ \\mathrm{mm}\\)）', check: s => {
        const ls = s.lampSlitMm || 0, ll = s.lampLensMm || 0;
        return ls >= 200 && ls <= LAMP_SLIT_MAX_MM && ll >= 48 && ll <= 60;
      } },
      { id: 'coaxial', text: '调节灯丝与透镜上下、左右位置，使灯丝像位于单缝中心', check: s => Math.max(Math.abs(s.lampY * 1000), Math.abs(s.lampZ * 1000), Math.abs(s.lensY * 1000)) <= 1.5 },
      { id: 'parallel', text: '移动拨杆，使单缝与双缝平行', check: s => Math.abs(s.slitAngle) <= 1.0 },
      { id: 'white', text: '在观察系统中看到清晰的白光干涉条纹', check: s => !!s.flags.whiteSeen }
    ],
    actions: [
      { label: '查看单缝拨杆', action: 'view-lever' },
      { label: '剖视单/双缝片', action: 'view-slit' }
    ]
  },
  {
    id: 'measure-head', short: '换测量头并调焦', title: '换上测量头，调焦对准',
    kicker: '04 / 09 · 滤光片与测量头',
    intro: '在单缝前插入红色滤光片，取下观察系统换上测量头；调节目镜调焦，使分划板和条纹都清晰，再沿圆周拧动测量头，使分划线与条纹平行。',
    hint: '测量头要装到底。先调目镜看清分划板刻线，再使干涉条纹清晰；三根竖直分划线应与条纹平行，中心刻线用来对准亮纹中心。转动测量头时，沿着目镜外环的圆周拧动，而不是左右平移。',
    view: 'source', open: ['secOptics', 'secMeasurement'], video: '红滤光片、测量头与分划板',
    tasks: [
      { id: 'red', text: '在单缝前插入红色滤光片，看到红黑相间的干涉条纹', check: s => !!s.flags.redSeen },
      { id: 'head', text: '取下观察系统，换上测量头', check: s => !!s.installed.measurement && !s.installed.observation },
      { id: 'focus', text: '调节目镜调焦，使分划线和条纹清晰', check: s => s.focus >= 0.85 },
      { id: 'rotate', text: '沿圆周拧动测量头外环（绕光轴转动），使分划线与干涉条纹平行', check: s => Math.abs(s.headRot) <= 1.0 }
    ]
  },
  {
    id: 'length', short: '测量并记录 L', title: '用毫米刻度尺测量 \\(L\\)',
    kicker: '05 / 09 · 双缝到分划板',
    intro: '保持接长管装上，\\(L\\) 为双缝刻线面到分划板参考面的距离。点击实验台前沿的 1 m 钢直尺（或操作台里的“自动吸附”按钮），直尺会自动滑到双缝刻线面作为零点，分划板参考面对应的刻度就是 \\(L\\)。',
    hint: '点击钢直尺后它会自动吸附并复位；请等红色分划板参考线停稳，再按操作台给出的读数换算提示读取（尺面标 \\(\\mathrm{cm}\\)，最小分度 \\(1\\ \\mathrm{mm}\\)；本实验对应 \\(70\\ \\mathrm{cm}=700\\ \\mathrm{mm}\\)）。记录前确认接长管已装到底，否则 \\(L\\) 会变为 \\(600\\ \\mathrm{mm}\\)。特别注意：公式中的 \\(L\\) 是双缝到分划板（屏）的距离，不是单缝到双缝的距离。',
    view: 'top', open: ['secMeasureL'], video: '用毫米刻度尺测量双缝到屏的距离',
    tasks: [
      { id: 'snapRuler', text: '点击毫米直尺，使其自动吸附：零刻度对准双缝刻线面，红线对准分划板参考面', check: s => !!s.lengthRulerAligned },
      { id: 'recordL', text: '按放大刻度窗和读数提示读取分划板参考面对应的刻度，并记录双缝到分划板的距离 \\(L\\)（\\(\\mathrm{mm}\\)）', check: s => Number.isFinite(Number(s.measuredL)) && Math.abs(Number(s.measuredL) - s.L) <= 0.5 }
    ],
    actions: [{ label: '自动吸附钢直尺', action: 'snap-ruler' }]
  },
  {
    id: 'red', short: '红光测波长', title: '红光测波长：\\(d = 0.250\\ \\mathrm{mm}\\) 与 \\(0.200\\ \\mathrm{mm}\\)',
    kicker: '06 / 09 · 取样与读数',
    intro: '保持 \\(L = 700\\ \\mathrm{mm}\\)。先选 \\(d = 0.250\\ \\mathrm{mm}\\) 的双缝，把分划板中心刻线依次对准第 1 条和第 4 条亮纹中心，记录 \\(a_1\\)、\\(a_n\\)；再换 \\(d = 0.200\\ \\mathrm{mm}\\) 重复。',
    hint: '取第 1 条与第 4 条亮纹时，\\(n = 4\\)，间隔数为 \\(n - 1 = 3\\)，\\(\\Delta x = \\frac{a_n - a_1}{n - 1}\\)。读数前一定先让目标亮纹中心与中心刻线重合。',
    view: 'head', open: [], video: '红光干涉条纹、测量头读数与数据记录',
    tasks: [
      { id: 'red025', text: '\\(d = 0.250\\ \\mathrm{mm}\\)：记录 \\(a_1\\) 与 \\(a_n\\)', check: (s, ds) => !!(ds && ds.red_025 && ds.red_025.complete) },
      { id: 'red020', text: '换 \\(d = 0.200\\ \\mathrm{mm}\\)：重新测量并记录 \\(a_1\\) 与 \\(a_n\\)', check: (s, ds) => !!(ds && ds.red_020 && ds.red_020.complete) }
    ]
  },
  {
    id: 'blue', short: '蓝光测波长', title: '蓝光测波长：重复测量',
    kicker: '07 / 09 · 改变滤光片',
    intro: '换上蓝色滤光片，分别在 \\(d = 0.250\\ \\mathrm{mm}\\) 与 \\(d = 0.200\\ \\mathrm{mm}\\) 下重复测量，记录第 1 条与第 4 条亮纹中心的读数。',
    hint: '更换滤光片后条纹间距会改变，应重新对焦并重新对准；不要沿用红光下的经验读数。每次换 \\(d\\) 后，也要重新检查条纹是否清晰。',
    view: 'head', open: [], video: '蓝光干涉条纹与重复测量',
    tasks: [
      { id: 'blue025', text: '用蓝光、\\(d = 0.250\\ \\mathrm{mm}\\) 记录 \\(a_1\\) 与 \\(a_n\\)', check: (s, ds) => !!(ds && ds.blue_025 && ds.blue_025.complete) },
      { id: 'blue020', text: '换 \\(d = 0.200\\ \\mathrm{mm}\\)：记录 \\(a_1\\) 与 \\(a_n\\)', check: (s, ds) => !!(ds && ds.blue_020 && ds.blue_020.complete) }
    ]
  },
  {
    id: 'data', short: '数据处理与结论', title: '数据处理与实验结论',
    kicker: '08 / 09 · 从读数到波长',
    intro: '完成四组数据后，用 \\(\\Delta x = \\frac{a_n - a_1}{n - 1}\\) 和 \\(\\lambda = \\frac{d\\,\\Delta x}{L}\\) 计算每组波长，再求平均值，并与视频样本数据比较。',
    hint: '注意单位统一：\\(d\\)、\\(\\Delta x\\)、\\(L\\) 都用 \\(\\mathrm{mm}\\)，算出的 \\(\\lambda\\) 也是 \\(\\mathrm{mm}\\)，最后乘 \\(10^6\\) 换算为 \\(\\mathrm{nm}\\)。四组数据的平均值作为滤光片峰值波长的实验值。',
    view: 'overview', open: [], video: '数据处理与结果',
    tasks: [
      { id: 'all', text: '四组测量数据齐备，完成 \\(\\Delta x\\)、\\(\\lambda\\) 的计算', check: (s, ds) => !!(ds && ds.allComplete) },
      { id: 'conclusion', text: '核对数据并在数据处理页写入实验结论', check: s => !!s.flags.conclusionAccepted && !!(computeDataset(s.records).allComplete) }
    ],
    actions: [{ label: '打开数据处理', action: 'open-data' }]
  },
  {
    id: 'notes', short: '注意事项与自测', title: '注意事项与自测',
    kicker: '09 / 09 · 误差与规范',
    intro: '回顾视频中的四条注意事项，检查 J2515 使用细节，并完成 5 道自测题。',
    hint: '误差来源包括：测量头读数（游标 \\(0.02\\ \\mathrm{mm}\\) 或螺旋测微 \\(0.01\\ \\mathrm{mm}\\)）、条纹中心对准、单/双缝不平行、\\(L\\) 与 \\(d\\) 的标称误差，以及滤光片并非严格单色光。多测几组取平均可以减小偶然误差。',
    view: 'overview', open: [], video: '注意事项',
    tasks: [
      { id: 'notes', text: '阅读四条注意事项与 J2515 使用说明', check: s => !!s.flags.notesRead },
      { id: 'quiz', text: '完成 5 道自测题，且全部答对', check: s => quizAllCorrect() }
    ],
    actions: [{ label: '打开注意事项与自测', action: 'open-notes' }]
  }
];

// ---------------------------------------------------------------------------
// 可恢复状态
// ---------------------------------------------------------------------------
function emptyRecords() {
  const records = {};
  for (const key of PHYS.records) {
    const meta = RECORD_META[key];
    records[key] = { a1: null, an: null, L: 700, d: meta.d, n: PHYS.n };
  }
  return records;
}

function makeDefaultState() {
  return {
    version: APP_VERSION,
    mode: 'guided',
    step: 0,
    maxStep: 0,
    installed: {
      supports: false, tube: false, extension: false, double: false, single: false,
      observation: false, measurement: false, lamp: false, lens: false
    },
    leadsConnected: false,
    powerOn: false,
    voltage: 2,
    // 初态：灯丝到单缝 19 cm（待调到约 25 cm），灯丝到透镜 5 cm，均在导轨范围内
    lampX: -0.36, lensX: -0.31,
    lampY: -0.011, lampZ: 0.007, lensY: 0.010, lensZ: 0,
    slitAngle: 8.0, filter: 'white', d: 0.25, L: 600,
    focus: 0.22, headRot: 8.0, reading: 5.00,
    headType: 'vernier', measuredL: null, lengthRulerAligned: false,
    records: emptyRecords(),
    flags: {
      whiteSeen: false, redSeen: false, blueSeen: false,
      conclusionAccepted: false, notesRead: false, lampStartedLow: false
    },
    quiz: { answers: {}, submitted: false },
    labelsVisible: true, raysVisible: true, cutaway: false
  };
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function loadState() {
  const base = makeDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    if (!saved || saved.version !== APP_VERSION) return base;
    const s = base;
    s.mode = saved.mode === 'free' ? 'free' : 'guided';
    s.step = Math.round(clampNum(saved.step, 0, TOTAL_STEPS - 1, 0));
    s.maxStep = Math.round(clampNum(saved.maxStep, 0, TOTAL_STEPS - 1, s.step));
    s.leadsConnected = !!saved.leadsConnected;
    s.powerOn = !!saved.powerOn;
    s.voltage = Math.round(clampNum(saved.voltage, 2, 16, 2));
    s.headType = saved.headType === 'micrometer' ? 'micrometer' : 'vernier';
    s.lengthRulerAligned = !!saved.lengthRulerAligned;
    s.measuredL = saved.measuredL !== null && saved.measuredL !== undefined && saved.measuredL !== ''
      && Number.isFinite(Number(saved.measuredL)) ? clampNum(saved.measuredL, 0, 1000, null) : null;
    s.lampX = clampNum(saved.lampX, LAMP_MIN_X, X_SINGLE - 0.10, s.lampX);
    s.lensX = clampNum(saved.lensX, LAMP_MIN_X + MIN_OPTIC_GAP, LENS_MAX_X, s.lensX);
    s.lampY = clampNum(saved.lampY, -0.015, 0.015, s.lampY);
    s.lampZ = clampNum(saved.lampZ, -0.015, 0.015, s.lampZ);
    s.lensY = clampNum(saved.lensY, -0.015, 0.015, s.lensY);
    s.lensZ = clampNum(saved.lensZ, -0.002, 0.002, s.lensZ);
    s.slitAngle = clampNum(saved.slitAngle, -15, 15, s.slitAngle);
    s.focus = clampNum(saved.focus, 0, 1, s.focus);
    s.headRot = clampNum(saved.headRot, -15, 15, s.headRot);
    s.reading = roundRead(clampNum(saved.reading, 0, 20, s.reading), s.headType === 'micrometer' ? 0.01 : 0.02);
    s.filter = FILTERS[saved.filter] ? saved.filter : 'white';
    s.d = saved.d === 0.2 ? 0.2 : saved.d === 0.25 ? 0.25 : 0.25;
    if (saved.installed && typeof saved.installed === 'object') {
      for (const k of PART_KEYS) s.installed[k] = !!saved.installed[k];
    }
    if (saved.flags && typeof saved.flags === 'object') {
      for (const k of Object.keys(s.flags)) s.flags[k] = !!saved.flags[k];
    }
    if (saved.records && typeof saved.records === 'object') {
      for (const key of PHYS.records) {
        const src = saved.records[key];
        if (!src || typeof src !== 'object') continue;
        s.records[key].a1 = Number.isFinite(Number(src.a1)) && src.a1 !== null && src.a1 !== '' ? Number(src.a1) : null;
        s.records[key].an = Number.isFinite(Number(src.an)) && src.an !== null && src.an !== '' ? Number(src.an) : null;
        s.records[key].L = clampNum(src.L, 300, 1000, 700);
      }
    }
    if (saved.quiz && typeof saved.quiz === 'object') {
      s.quiz.submitted = !!saved.quiz.submitted;
      if (saved.quiz.answers && typeof saved.quiz.answers === 'object') {
        for (let qi = 0; qi < QUIZ.length; qi++) {
          const a = saved.quiz.answers[qi];
          if (Number.isInteger(a) && a >= 0 && a < QUIZ[qi].options.length) s.quiz.answers[qi] = a;
        }
      }
    }
    s.labelsVisible = saved.labelsVisible !== false;
    s.raysVisible = saved.raysVisible !== false;
    s.cutaway = !!saved.cutaway;
    return s;
  } catch (err) {
    console.warn('读取实验进度失败，已使用初始状态。', err);
    return base;
  }
}

// ---------------------------------------------------------------------------
// 运行时变量与缓存
// ---------------------------------------------------------------------------
let state;
let scene = null;
let cameraStickResetters = [];
let principleStudio = null;
let quality = null;
let profile = null;
let currentSheet = null;
let lastGuideComplete = null;
let equipmentBuilt = false;
let saveTimer = 0;
let queuedRefresh = 0;
let suppressTap = false;
let padDragging = false;
let refs = {};
let profileCache = new Map();

const QUALITY_REASON = {
  noLamp: '尚未安装灯丝灯泡与照明透镜。',
  noPower: '光源尚未通电。',
  noLeads: '请先连接红、黑导线。',
  noEyepiece: '请先装上观察系统或测量头。',
  notReady: '条纹尚未达到测量条件。'
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// ---------------------------------------------------------------------------
// 基础派生量
// ---------------------------------------------------------------------------
function normalizeState() {
  if (!state) return;
  state.mode = state.mode === 'free' ? 'free' : 'guided';
  state.headType = state.headType === 'micrometer' ? 'micrometer' : 'vernier';
  state.measuredL = (state.measuredL !== null && state.measuredL !== undefined && state.measuredL !== '' && Number.isFinite(Number(state.measuredL)))
    ? clampNum(state.measuredL, 0, 1000, null) : null;
  state.lengthRulerAligned = !!state.lengthRulerAligned || state.measuredL !== null;
  state.step = Math.round(clampNum(state.step, 0, TOTAL_STEPS - 1, 0));
  state.maxStep = Math.max(state.step, Math.round(clampNum(state.maxStep, 0, TOTAL_STEPS - 1, 0)));
  state.maxStep = Math.min(state.maxStep, TOTAL_STEPS - 1);
  for (const k of PART_KEYS) state.installed[k] = !!state.installed[k];
  state.installed.tube = state.installed.tube || false;

  // 结构依赖
  if (state.installed.extension && !state.installed.tube) state.installed.extension = false;
  if (state.installed.double && !state.installed.tube) state.installed.double = false;
  if (state.installed.single && (!state.installed.double || !state.installed.tube)) state.installed.single = false;
  if (state.installed.observation && !state.installed.tube) state.installed.observation = false;
  if (state.installed.measurement && !state.installed.tube) state.installed.measurement = false;
  if (state.installed.observation && state.installed.measurement) state.installed.observation = false;
  if (state.installed.lamp === false) state.leadsConnected = false;
  if (!state.installed.lamp || !state.leadsConnected) state.powerOn = false;
  if (!state.installed.lamp) state.leadsConnected = false;
  state.L = state.installed.extension ? 700 : 600;
  if (state.measuredL !== null && Math.abs(state.measuredL - state.L) > 0.6) state.measuredL = null;

  if (!FILTERS[state.filter]) state.filter = 'white';
  if (state.filter !== 'white' && !state.installed.single) state.filter = 'white';
  if (state.d !== 0.25 && state.d !== 0.2) state.d = 0.25;

  state.voltage = Math.round(clampNum(state.voltage, 2, 16, 2) / 2) * 2;
  state.reading = roundRead(clampNum(state.reading, 0, 20, 5), state.headType === 'micrometer' ? 0.01 : 0.02);
  state.slitAngle = clampNum(state.slitAngle, -15, 15, 0);
  state.focus = clampNum(state.focus, 0, 1, 0);
  state.headRot = clampNum(state.headRot, -15, 15, 0);
  state.lampY = clampNum(state.lampY, -0.015, 0.015, 0);
  state.lampZ = clampNum(state.lampZ, -0.015, 0.015, 0);
  state.lensY = clampNum(state.lensY, -0.015, 0.015, 0);
  state.lensZ = 0;

  // 灯丝——透镜——单缝的次序与导轨支撑：灯/透镜基座不能掉出导轨，彼此不能穿插
  state.lampX = clampNum(state.lampX, LAMP_MIN_X, X_SINGLE - 0.10, -0.36);
  state.lensX = clampNum(state.lensX, LAMP_MIN_X + MIN_OPTIC_GAP, LENS_MAX_X, -0.31);
  if (state.lensX < state.lampX + MIN_OPTIC_GAP) {
    state.lensX = clampNum(state.lampX + MIN_OPTIC_GAP, LAMP_MIN_X + MIN_OPTIC_GAP, LENS_MAX_X, -0.31);
  }
  if (state.lensX < state.lampX + MIN_OPTIC_GAP) {
    state.lampX = clampNum(state.lensX - MIN_OPTIC_GAP, LAMP_MIN_X, X_SINGLE - 0.10, -0.36);
  }

  state.lampSlitMm = Math.max(0, (X_SINGLE - state.lampX) * 1000);
  state.lampLensMm = Math.max(0, (state.lensX - state.lampX) * 1000);
  state.lensSlitMm = Math.max(0, (X_SINGLE - state.lensX) * 1000);

  if (!state.records) state.records = emptyRecords();
  for (const key of PHYS.records) {
    const meta = RECORD_META[key];
    if (!state.records[key]) state.records[key] = { a1: null, an: null, L: 700, d: meta.d, n: PHYS.n };
    const row = state.records[key];
    row.d = meta.d;
    row.n = PHYS.n;
    if (!Number.isFinite(Number(row.L))) row.L = 700;
    if (row.a1 !== null && !Number.isFinite(Number(row.a1))) row.a1 = null;
    if (row.an !== null && !Number.isFinite(Number(row.an))) row.an = null;
    if (row.a1 !== null) row.a1 = roundRead(row.a1, 0.01);
    if (row.an !== null) row.an = roundRead(row.an, 0.01);
  }
  if (!state.flags) state.flags = makeDefaultState().flags;
  if (!state.quiz) state.quiz = { answers: {}, submitted: false };

  // 一旦滤光片不是单色光，测量数据不能作为单色波长记录
  if (state.installed.measurement && !state.installed.double) {
    // 测量头仍可安装，但读数不完整；无需移除测量头
  }
}

function currentProfileKey() {
  return `${state.filter}|${state.d}|${state.L}`;
}

function getProfile() {
  const key = currentProfileKey();
  if (profileCache.has(key)) return profileCache.get(key);
  const p = buildFringeProfile({ filter: state.filter, d: state.d, L: state.L });
  profileCache.set(key, p);
  if (profileCache.size > 8) {
    const first = profileCache.keys().next().value;
    profileCache.delete(first);
  }
  return p;
}

function currentDataset() {
  return computeDataset(state.records);
}

function quizAllCorrect() {
  if (!state.quiz || !state.quiz.submitted) return false;
  for (let i = 0; i < QUIZ.length; i++) {
    if (state.quiz.answers[i] !== QUIZ[i].answer) return false;
  }
  return true;
}

function quizCorrectCount() {
  let n = 0;
  for (let i = 0; i < QUIZ.length; i++) if (state.quiz.answers[i] === QUIZ[i].answer) n++;
  return n;
}

function taskState(s) {
  let lampMissing = !s.installed.lamp || !s.installed.lens;
  return { lampMissing };
}

function stepComplete(index, dataset = currentDataset()) {
  const step = STEP_META[index];
  if (!step) return false;
  return step.tasks.every(t => !!t.check(state, dataset));
}

function allStepsComplete() {
  const ds = currentDataset();
  for (let i = 0; i < STEP_META.length; i++) {
    if (!stepComplete(i, ds)) return false;
  }
  return true;
}

function isStepUnlocked(index, dataset = currentDataset()) {
  if (state.mode !== 'guided') return true;
  if (index <= state.step) return true;
  if (index <= state.maxStep) return true;
  if (index === state.step + 1 && stepComplete(state.step, dataset)) return true;
  return false;
}

function measureReady(q = quality) {
  return !!(state.installed.measurement && state.installed.single && state.installed.double && state.installed.tube &&
    state.installed.lamp && state.installed.lens && state.powerOn && state.leadsConnected &&
    q && q.illumination > 0.15 && q.contrast > 0.80 && Math.abs(state.headRot) <= 1.0);
}

function measurementHintReason(q = quality) {
  if (!state.installed.lamp || !state.installed.lens) return '请先安装灯丝灯泡与照明透镜。';
  if (!state.leadsConnected) return '请先用导线连接灯泡与学生电源。';
  if (!state.powerOn) return '光源未开启。请在“光源与供电”中闭合开关。';
  if (!state.installed.single || !state.installed.double) return '请先安装单缝筒和双缝座。';
  if (!state.installed.measurement) return '请先在“测量头与目镜”中换上测量头。';
  if (!q) return '当前无法读数。';
  if (q.contrast <= 0.80) return '条纹不够清晰：请调焦，并检查单/双缝是否平行。';
  if (q.illumination <= 0.15) return '照度不足：请检查灯丝与透镜位置以及共轴。';
  if (Math.abs(state.headRot) > 1.0) return '测量头分划线尚未与干涉条纹平行：请把测量头转角调到 \\(0^\\circ\\) 附近。';
  return '';
}

function canReadNow(q = quality) {
  return !!(measureReady(q) && state.L === 700 && ['red', 'blue'].includes(state.filter));
}

function canRecordData() {
  return canReadNow(quality);
}

function readoutConditionMeta() {
  const measurement = !!state.installed.measurement;
  const showCards = measurement && (state.mode === 'free' || state.step === 5 || state.step === 6);
  if (!showCards) return [];
  if (state.step === 5) return ['red_025', 'red_020'];
  if (state.step === 6) return ['blue_025', 'blue_020'];
  return PHYS.records.slice();
}

function conditionKeysForStep(stepIndex) {
  if (stepIndex === 5) return ['red_025', 'red_020'];
  if (stepIndex === 6) return ['blue_025', 'blue_020'];
  return PHYS.records.slice();
}

function computeReadoutView() {
  const measurement = !!state.installed.measurement;
  const forData = measurement && (state.mode === 'free' || state.step >= 5);
  const activeKey = recordKeyFor(state.filter, state.d);
  const rec = activeKey ? state.records[activeKey] : null;
  const near = readingNearestFringe(state.reading, state.filter, state.d, state.L);
  const baseReady = !!(forData && activeKey && state.L === 700 && canReadNow());
  let targetOrder = null;
  let markersDx = null;
  if (measurement) {
    if (['red', 'blue', 'green'].includes(state.filter)) markersDx = fringeSpacingMm(state.filter, state.d, state.L);
    if (forData && activeKey && state.L === 700) {
      if (!rec || rec.a1 === null || rec.a1 === undefined) targetOrder = 1;
      else if (rec.an === null || rec.an === undefined) targetOrder = 4;
      else targetOrder = (near.aligned && (near.m === 1 || near.m === 4)) ? near.m : 1;
    }
  }
  return {
    measurement, activeKey, rec, near, baseReady, targetOrder, markersDx,
    showCards: measurement && (state.mode === 'free' || state.step === 5 || state.step === 6),
    forData
  };
}

// ---------------------------------------------------------------------------
// 视场、舞台与面板更新
// ---------------------------------------------------------------------------
function drawView(readout = computeReadoutView()) {
  if (!refs.viewCanvas) return;
  const mode = state.installed.measurement ? 'measurement'
    : state.installed.observation ? 'observation' : 'none';
  if (mode === 'none') {
    // 保持暗场；文字由 view-badge 显示
  }
  drawEyepieceView(refs.viewCanvas, {
    profile,
    state,
    quality,
    mode,
    centerOffset: mode === 'measurement' ? state.reading - PHYS.cal0 : 0,
    fieldWidth: mode === 'measurement' ? 20 : 32,
    targetOrder: mode === 'measurement' ? readout.targetOrder : null,
    dx: mode === 'measurement' ? readout.markersDx : null,
    showReticle: mode === 'measurement',
    headRot: state.headRot,
    headType: state.headType,
    guided: state.mode === 'guided'
  });
}

function setViewActive(name) {
  if (!refs.viewDock) return;
  for (const btn of $$('[data-view]', refs.viewDock)) {
    btn.classList.toggle('is-active', btn.dataset.view === name);
  }
}

// 由“缝片”视角自动打开的剖视，在离开该视角时恢复，避免之后以为器材外壳消失。
let slitCutawayAuto = false;

function applyView(name, opts = {}) {
  if (!scene) return;
  resetCameraPad();
  if (name !== 'slitview' && slitCutawayAuto) {
    slitCutawayAuto = false;
    if (state.cutaway) { state.cutaway = false; refresh({ instant: true }); }
  }
  const valid = ['overview', 'source', 'slits', 'lever', 'slitview', 'head', 'top'];
  const v = valid.includes(name) ? name : 'overview';
  scene.setView(v, { instant: !!opts.instant, duration: opts.duration || 780 });
  setViewActive(v);
}

function enterSlitView() {
  if (!state.cutaway) { state.cutaway = true; slitCutawayAuto = true; }
  else slitCutawayAuto = false;
  refresh();
  applyView('slitview');
}

function applyStepView(stepIndex, opts = {}) {
  const step = STEP_META[stepIndex] || STEP_META[0];
  if (state.mode === 'free') {
    applyView(state.installed.measurement ? 'head' : 'overview', opts);
    return;
  }
  applyView(step.view || 'overview', opts);
}

function applySectionOpenForStep() {
  if (!refs.sections) return;
  let openKeys;
  if (state.mode === 'free') {
    openKeys = ['secPower', 'secOptics', 'secAlign', 'secMeasurement', 'secMeasureL'];
  } else {
    openKeys = STEP_META[state.step]?.open || [];
  }
  for (const [key, el] of Object.entries(refs.sections)) {
    if (!el) continue;
    el.open = openKeys.includes(key);
  }
}

// 测量 L 的一步把毫米直尺卡片滚到操作台可见处；其余步骤回到读数区顶部。
function scrollConsoleForStep(behavior = 'smooth') {
  if (!refs.consoleScroll) return;
  if (state.mode === 'guided' && state.step === 4 && refs.sections?.secMeasureL) {
    const sc = refs.consoleScroll;
    const sec = refs.sections.secMeasureL;
    const top = sec.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
    sc.scrollTo({ top: Math.max(0, top), behavior });
  } else {
    refs.consoleScroll.scrollTop = 0;
  }
}

function updateStageMeta(readout) {
  if (!refs.stageStepTitle) return;
  const titleKey = state.mode === 'guided' ? `guided:${state.step}` : 'free';
  if (refs.stageStepTitle.dataset.titleKey !== titleKey) {
    refs.stageStepTitle.dataset.titleKey = titleKey;
    if (state.mode === 'guided') {
      refs.stageStepTitle.innerHTML = STEP_META[state.step].title;
      typesetMath(refs.stageStepTitle);
      refs.stageSub.textContent = 'J2515 双缝干涉实验仪 · J2507 光具座 · J1202 学生电源';
    } else {
      refs.stageStepTitle.textContent = '自由探究';
      refs.stageSub.innerHTML = `自由改变 ${tex('\\lambda')}、${tex('d')}、${tex('L')}，实时比较条纹间距`;
    }
  }
  // 顶部参数标签：仅在内容变化时更新，避免每帧重复排版公式
  const setChip = (el, key, html) => {
    if (!el || el.dataset.chipKey === key) return;
    el.dataset.chipKey = key;
    el.innerHTML = html;
  };
  const f = FILTERS[state.filter] || FILTERS.white;
  const filterKey = state.filter === 'white' ? 'white' : `${state.filter}:${f.central}`;
  setChip(refs.chipLight, filterKey, state.filter === 'white'
    ? '白光 · 无滤光片'
    : `${f.label} · ${tex(`${f.central}\\ \\mathrm{nm}`)}`);
  setChip(refs.chipD, state.installed.double ? `d:${state.d}` : 'none',
    state.installed.double ? tex(`d = ${state.d.toFixed(3)}\\ \\mathrm{mm}`) : '双缝未安装');
  setChip(refs.chipL, `L:${state.L}`, tex(`L = ${state.L}\\ \\mathrm{mm}`));
  const powerKey = `${state.installed.lamp ? 1 : 0}:${state.leadsConnected ? 1 : 0}:${state.powerOn ? 1 : 0}:${state.voltage}`;
  const pv = tex(`${state.voltage}\\ \\mathrm{V}`);
  setChip(refs.chipPower, powerKey,
    !state.installed.lamp ? '光源未安装'
      : !state.leadsConnected ? '光源待接'
        : !state.powerOn ? `光源待机 · ${pv}` : `光源 ${pv}`);
  refs.chipPower.classList.toggle('is-off', !state.powerOn);
  // 顶部按钮
  refs.toggleLabels.classList.toggle('is-on', state.labelsVisible);
  refs.toggleRays.classList.toggle('is-on', state.raysVisible);
  refs.toggleCutaway.classList.toggle('is-on', state.cutaway);
  // 状态灯
  const on = state.powerOn && state.leadsConnected && state.installed.lamp;
  refs.headStatus.classList.toggle('is-on', on);
  refs.headStatus.querySelector('span').textContent = !state.installed.lamp ? '光源未安装'
    : !state.leadsConnected ? '待接导线'
      : !state.powerOn ? `光源待机 · ${state.voltage} V`
        : state.voltage >= 12 ? '光源 12 V · 工作' : `光源 ${state.voltage} V · 工作`;
  // 视场标签
  if (state.installed.measurement) {
    refs.viewBadge.textContent = state.powerOn ? '测量头 · 分划板视场' : '测量头 · 光源待机';
    const captionKey = 'measurement';
    if (refs.viewCaption.dataset.captionKey !== captionKey) {
      refs.viewCaption.dataset.captionKey = captionKey;
      refs.viewCaption.innerHTML = '拖动测量头外环可绕光轴转动测量头（分划板随之转动）；转动手轮移动分划板，使目标亮纹中心与中心刻线重合后记录 \\(a_1\\)、\\(a_n\\)。';
      typesetMath(refs.viewCaption);
    }
  } else if (state.installed.observation) {
    refs.viewBadge.textContent = state.powerOn ? '观察系统 · 实时视场' : '观察系统 · 光源待机';
    if (refs.viewCaption.dataset.captionKey !== 'observation') {
      refs.viewCaption.dataset.captionKey = 'observation';
      refs.viewCaption.textContent = '中央为白色零级亮纹，两侧为彩色条纹；加装滤光片后，可得到单色干涉条纹。';
    }
  } else {
    refs.viewBadge.textContent = '尚未安装观察系统';
    if (refs.viewCaption.dataset.captionKey !== 'none') {
      refs.viewCaption.dataset.captionKey = 'none';
      refs.viewCaption.textContent = '安装观察系统或测量头后，可在此看到实时干涉图样。';
    }
  }
}

function updateReadoutUI(dataset, readout) {
  const q = quality;
  const showArea = state.installed.measurement;
  refs.readoutArea.hidden = !showArea;
  refs.readoutArea.classList.toggle('is-visible', showArea);
  if (!showArea) return;

  // 游标头 / 螺旋测微头：读数步长、微调按钮和精度说明随读数机构切换
  const head = headInfo();
  const fineVals = state.headType === 'micrometer' ? [-0.05, -0.01, 0.01, 0.05] : [-0.10, -0.02, 0.02, 0.10];
  if (refs.readoutArea.dataset.fineType !== state.headType) {
    refs.readoutArea.dataset.fineType = state.headType;
    $$('.fine-btn[data-delta]', refs.readoutArea).forEach((btn, i) => {
      const v = fineVals[i];
      btn.dataset.delta = String(v);
      btn.textContent = `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
    });
    refs.readingSlider.step = head.step.toFixed(2);
    refs.readingSlider.setAttribute('aria-label', `测量头读数，单位毫米，${head.label}，最小读数 ${head.step.toFixed(2)} mm`);
  }

  // 条件切换卡片：内容仅在状态改变时重建；数值与公式用数学排版
  const keys = readoutConditionMeta();
  const cardsKey = keys.map(key => {
    const meta = RECORD_META[key];
    const row = dataset[key];
    return [key, state.filter === meta.filter && state.d === meta.d, state.installed.double, state.installed.single,
      row.complete, row.a1, row.an, row.deltaX, row.lambda].join(':');
  }).join('|');
  if (refs.conditionCards.dataset.cardsKey !== cardsKey) {
    refs.conditionCards.dataset.cardsKey = cardsKey;
    if (keys.length) {
      refs.conditionCards.innerHTML = keys.map(key => {
        const meta = RECORD_META[key];
        const row = dataset[key];
        const active = state.filter === meta.filter && state.d === meta.d;
        const stateText = row.complete
          ? `<span class="cc-state-line">${tex(`\\Delta x = ${fmt(row.deltaX, 2)}\\ \\mathrm{mm}`)}</span><span class="cc-state-line">${tex(`\\lambda = ${fmt(row.lambda, 1)}\\ \\mathrm{nm}`)}</span>`
          : (row.a1 !== null || row.an !== null) ? '已记录部分读数' : '待测量';
        const disabled = !state.installed.double || !state.installed.single;
        const filter = FILTERS[meta.filter];
        return `<button type="button" class="condition-card ${active ? 'is-active' : ''} ${row.complete ? 'is-done' : ''}"
          data-condition="${key}" style="--c:${filter.color}" ${disabled ? 'disabled' : ''}
          title="${disabled ? '请先安装单缝筒和双缝座' : '切换到 ' + meta.label}">
          <span class="cc-top"><span class="cc-dot"></span><span class="cc-title">${filter.label} · ${meta.dKey === '0.250' ? '双缝 1' : '双缝 2'}</span></span>
          <span class="cc-meta">${tex(`d = ${meta.d.toFixed(3)}\\ \\mathrm{mm}`)}</span>
          <span class="cc-state">${stateText}</span>
        </button>`;
      }).join('');
    } else {
      refs.conditionCards.innerHTML = '';
    }
  }

  const near = readout.near;
  // 读数、对准状态
  refs.readingValue.innerHTML = `${state.reading.toFixed(2)}<small> mm</small>`;
  let alignClass = '';
  let alignText = '';
  const mono = state.filter === 'red' || state.filter === 'blue' || state.filter === 'green';
  if (mono) {
    if (near.aligned) { alignClass = 'is-ok'; alignText = `已对准第 ${near.m} 级亮纹`; }
    else if (Math.abs(near.residual) <= 0.25) {
      alignClass = 'is-warn';
      alignText = `微调 · 偏差 ${near.residual >= 0 ? '+' : ''}${near.residual.toFixed(2)} mm`;
    } else {
      alignClass = 'is-bad';
      alignText = '未对准亮纹中心';
    }
  } else {
    alignClass = 'is-warn';
    alignText = '白光：仅观察';
  }
  refs.alignStatus.className = `align-chip ${alignClass}`;
  refs.alignStatus.textContent = alignText;

  // 提示语
  let hint = '';
  if (state.L !== 700) {
    hint = '当前 \\(L = 600\\ \\mathrm{mm}\\)。本实验数据表按 \\(L = 700\\ \\mathrm{mm}\\)（加接长管）记录，请在自由模式或装配中装上接长管。';
  } else if (!['red', 'blue'].includes(state.filter)) {
    hint = state.filter === 'green'
      ? '当前为绿光。数据表按视频中的红光、蓝光两组条件记录；可切换到红光或蓝光。'
      : '请先选用红光或蓝光滤光片，再读取并记录数据。';
  } else if (!readout.baseReady) {
    const reason = measurementHintReason(q);
    hint = reason || '移动手轮，使条纹中心刻线对准目标亮纹中心。';
  } else if (!readout.activeKey) {
    hint = '请先选择实验条件。';
  } else {
    const row = state.records[readout.activeKey];
    if (row && row.a1 !== null && row.an !== null) {
      hint = `本组已记录：\\(\\Delta x = ${fmt(dataset[readout.activeKey].deltaX, 2)}\\ \\mathrm{mm}\\)，\\(\\lambda = ${fmt(dataset[readout.activeKey].lambda, 1)}\\ \\mathrm{nm}\\)。可重测，或切换到另一组。`;
    } else {
      const target = readout.targetOrder;
      if (target) {
        const dx = fringeSpacingMm(state.filter, state.d, state.L);
        const targetPos = target * dx;
        const fieldCenter = state.reading - PHYS.cal0;
        const rel = targetPos - fieldCenter;
        if (Math.abs(rel) > 9.2) {
          hint = '目标亮纹在视场之外：请拖动滑块或手轮回到零级（\\(5.00\\ \\mathrm{mm}\\)）附近。';
        } else if (near.aligned && (near.m === target)) {
          hint = `已对准第 ${target} 条亮纹中心，可以记录 \\(${target === 1 ? 'a_1' : 'a_n'}\\)。`;
        } else {
          hint = `目标：第 ${target} 条亮纹。移动手轮，使条纹中心与分划板中心刻线重合。`;
        }
      } else {
        hint = '移动手轮，使目标亮纹中心与分划板中心刻线重合。';
      }
    }
  }
  if (refs.readoutHint.dataset.hintText !== hint) {
    refs.readoutHint.dataset.hintText = hint;
    refs.readoutHint.innerHTML = hint;
    typesetMath(refs.readoutHint);
  }

  // 记录按钮
  refs.recordGrid.hidden = !readout.showCards;
  const a1Ready = !!(readout.baseReady && near.m === 1 && near.aligned);
  const anReady = !!(readout.baseReady && near.m === 4 && near.aligned);
  const row = readout.activeKey ? state.records[readout.activeKey] : null;
  const setRecordBtn = (btn, valEl, ready, value, label, order) => {
    btn.disabled = !readout.showCards || !ready;
    btn.classList.toggle('is-ready', !!(readout.showCards && ready));
    btn.classList.toggle('is-done', value !== null && value !== undefined);
    valEl.textContent = value !== null && value !== undefined ? `${Number(value).toFixed(2)}` : '';
    btn.title = !readout.showCards ? ''
      : ready ? `已对准第 ${order} 条亮纹中心，点击记录 ${label}`
        : !mono ? '当前不是单色光，无法读数'
          : state.L !== 700 ? '请先装上接长管，使 L = 700 mm'
            : !readout.baseReady ? (measurementHintReason(q) || '条纹尚未达到测量条件')
              : `请先将分划板中心刻线对准第 ${order} 条亮纹中心`;
  };
  setRecordBtn(refs.recordA1, refs.recordA1Val, a1Ready, row ? row.a1 : null, 'a₁', 1);
  setRecordBtn(refs.recordAn, refs.recordAnVal, anReady, row ? row.an : null, 'aₙ', 4);

  // 手轮滑块与按钮
  refs.readingSlider.disabled = false;
  if (document.activeElement !== refs.readingSlider) refs.readingSlider.value = state.reading;
  for (const b of refs.fineButtons) b.disabled = false;
  refs.btnCenter.disabled = false;
}

function updateGuideTaskView(dataset) {
  const currentStep = STEP_META[state.step];
  const doneFlags = [];
  if (!refs.stepCard) return currentStep;
  const rows = $$('.task-row', refs.stepCard);
  for (const row of rows) {
    const task = currentStep.tasks.find(t => t.id === row.dataset.task);
    const done = task ? !!task.check(state, dataset) : false;
    row.classList.toggle('is-done', done);
    doneFlags.push(done);
  }
  return doneFlags.every(Boolean);
}

function updateStepList(dataset) {
  if (!refs.stepList) return;
  const current = state.step;
  const currentDone = stepComplete(current, dataset);
  for (const row of $$('.step-row', refs.stepList)) {
    const i = Number(row.dataset.stepIndex);
    const done = stepComplete(i, dataset);
    const active = i === current;
    const unlocked = isStepUnlocked(i, dataset);
    row.classList.toggle('is-active', active);
    row.classList.toggle('is-done', done);
    row.classList.toggle('is-locked', !unlocked);
    row.classList.toggle('is-next', i === current + 1 && currentDone && unlocked);
    row.classList.toggle('is-visited', i < current && !done);
    row.setAttribute('aria-disabled', String(!unlocked));
    if (active) row.setAttribute('aria-current', 'step'); else row.removeAttribute('aria-current');
    const stateEl = $('.step-state', row);
    if (stateEl) {
      stateEl.textContent = !unlocked ? '待解锁'
        : active ? (done ? '已完成' : '进行中')
          : done ? '已完成' : (i < current ? '已进行' : '已解锁');
    }
    const numEl = $('.step-num', row);
    if (numEl) numEl.textContent = done ? '✓' : String(i + 1).padStart(2, '0');
  }
}

function updateGuideUI(dataset) {
  if (!refs.guideFooter) return;
  if (state.mode !== 'guided') {
    lastGuideComplete = null;
    return;
  }
  refs.guideFooter.hidden = false;
  const currentDone = updateGuideTaskView(dataset);
  updateStepList(dataset);
  refs.btnPrev.disabled = state.step === 0;
  refs.btnNext.disabled = !currentDone;
  refs.btnNext.textContent = state.step === STEP_META.length - 1
    ? (currentDone ? '查看报告' : '完成实验')
    : '下一步';
  refs.footerProgress.textContent = `${String(state.step + 1).padStart(2, '0')} / ${String(STEP_META.length).padStart(2, '0')}`;

  if (lastGuideComplete !== null && !lastGuideComplete && currentDone) {
    if (state.step === STEP_META.length - 1) {
      toast('全部实验步骤已完成！可打开“数据处理”查看报告。', 'success', 3600);
    } else {
      toast(`本步完成：${STEP_META[state.step].short}。可以进入下一步。`, 'success', 2800);
    }
  }
  lastGuideComplete = currentDone;
}

function buildAssemblyKeys() {
  if (state.mode === 'free') return INSTALLABLE_KEYS;
  if (state.step === 0) return ['supports', 'tube', 'extension', 'double', 'single', 'observation'];
  if (state.step === 1) return ['lamp', 'lens'];
  return [];
}

function canInstall(part, opts = {}) {
  if (!PART_NAMES[part]) return { ok: false, reason: '未知器材。' };
  if (state.installed[part]) return { ok: false, reason: '该器材已经安装。' };
  const guided = state.mode === 'guided';
  if (part !== 'supports' && !state.installed.tube) {
    if (part === 'tube') {
      if (!state.installed.supports) return { ok: false, reason: '请先安装两个半圆形支架环。' };
    } else if (part === 'extension' || part === 'double' || part === 'observation' || part === 'measurement' || part === 'lamp' || part === 'lens') {
      return { ok: false, reason: part === 'lamp' || part === 'lens' ? '请先架好遮光管，再安装光源部分。' : '请先把遮光管架在支架环上。' };
    }
  }
  if (part === 'supports') return { ok: true, reason: '' };
  if (part === 'extension') {
    if (!state.installed.tube) return { ok: false, reason: '请先架好遮光管。' };
    return { ok: true, reason: '' };
  }
  if (part === 'double') {
    if (!state.installed.tube) return { ok: false, reason: '请先架好遮光管。' };
    if (guided && state.step === 0 && !state.installed.extension) return { ok: false, reason: '请先装上接长管，使 L = 700 mm。' };
    return { ok: true, reason: '' };
  }
  if (part === 'single') {
    if (!state.installed.double) return { ok: false, reason: '请先安装双缝座。' };
    return { ok: true, reason: '' };
  }
  if (part === 'observation') {
    if (!state.installed.tube) return { ok: false, reason: '请先架好遮光管。' };
    return { ok: true, reason: '' };
  }
  if (part === 'measurement') {
    if (!state.installed.tube || !state.installed.double || !state.installed.single) return { ok: false, reason: '请先完成遮光管、双缝座和单缝筒的装配。' };
    if (guided && state.step < 3) return { ok: false, reason: '按实验步骤：先观察白光，再换上测量头。' };
    return { ok: true, reason: '' };
  }
  if (part === 'lamp' || part === 'lens') {
    if (!state.installed.tube) return { ok: false, reason: '请先架好遮光管。' };
    if (guided && state.step < 1) return { ok: false, reason: '请先完成干涉仪主机的装配。' };
    return { ok: true, reason: '' };
  }
  return { ok: true, reason: '' };
}

function updateControlPanel(dataset) {
  const keys = buildAssemblyKeys();
  refs.secAssembly.hidden = keys.length === 0;
  if (keys.length) {
    const nextKey = keys.find(k => !state.installed[k] && canInstall(k).ok);
    refs.assemblyGrid.innerHTML = keys.map(part => {
      const installed = !!state.installed[part];
      const check = installed ? { ok: false, reason: '已安装' } : canInstall(part);
      const cls = [
        'assembly-btn',
        installed ? 'is-done' : (check.ok ? '' : 'is-locked'),
        part === nextKey ? 'is-next' : ''
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-install="${part}" ${installed || !check.ok ? 'disabled' : ''}
        title="${installed ? '已安装' : check.ok ? '安装 ' + PART_NAMES[part] : check.reason}">
        ${PART_NAMES[part]}</button>`;
    }).join('');
    refs.assemblyNote.textContent = state.mode === 'guided'
      ? (state.step === 0 ? '按顺序安装；也可以直接点击桌面托盘中的器材。' : '安装光源部分，然后连接导线并通电。')
      : '自由模式中器材已装配；可点击桌上尚未安装的器材，或使用上方按钮。';
  }

  // 电源
  const lampInstalled = !!state.installed.lamp;
  refs.powerCardTitle.textContent = !lampInstalled ? '尚未安装光源'
    : !state.leadsConnected ? '电路待接通'
      : state.powerOn ? '光源已点亮' : '电路已接通 · 开关断开';
  refs.powerCardSub.textContent = `${state.voltage} V / ${PHYS.lampPower} W 单丝灯泡`;
  refs.btnLeads.disabled = !lampInstalled;
  refs.btnLeads.textContent = state.leadsConnected ? '已连接 · 断开' : '连接红黑导线';
  refs.btnLeads.classList.toggle('is-on', state.leadsConnected);
  refs.powerSwitchBtn.textContent = state.powerOn ? '断开开关' : '闭合开关';
  refs.powerSwitchBtn.classList.toggle('amber', !state.powerOn);
  refs.powerSwitchBtn.classList.toggle('is-on', state.powerOn);
  refs.voltageOut.textContent = `${state.voltage} V`;
  for (const btn of $$('.voltage-btn', refs.voltageGrid)) {
    btn.classList.toggle('is-active', Number(btn.dataset.v) === state.voltage);
  }

  // 光学元件
  const singleReady = !!state.installed.single;
  for (const btn of $$('[data-filter]', refs.filterChips)) {
    btn.disabled = !singleReady;
    btn.classList.toggle('is-active', btn.dataset.filter === state.filter);
  }
  const doubleReady = !!state.installed.double;
  for (const btn of $$('[data-d]', refs.dChips)) {
    btn.disabled = !doubleReady;
    btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.d) - state.d) < 1e-6);
  }
  refs.lOut.textContent = `${state.L} mm`;
  refs.btnLengthToggle.hidden = state.mode !== 'free';
  refs.btnLengthToggle.disabled = !state.installed.tube;
  refs.btnLengthToggle.textContent = state.installed.extension ? '取下接长管（L = 600 mm）' : '装上接长管（L = 700 mm）';

  // 光源、共轴调节
  const lampReady = !!state.installed.lamp;
  const lensReady = !!state.installed.lens;
  const slitReady = !!state.installed.single;
  refs.lampDistSlider.disabled = !lampReady;
  refs.lensDistSlider.disabled = !lensReady;
  refs.lensYSlider.disabled = !lensReady;
  refs.slitAngleSlider.disabled = !slitReady;
  refs.alignPad.style.cursor = lampReady ? 'crosshair' : 'not-allowed';
  refs.lampDistOut.textContent = `${Math.round(state.lampSlitMm)} mm`;
  refs.lensDistOut.textContent = `${Math.round(state.lampLensMm)} mm`;
  refs.lensLampOut.textContent = `${Math.round(state.lensSlitMm)} mm`;
  // 灯座可沿导轨移动；靠右接近透镜时由 stepLampDist/handleDrag 自动把透镜向右让位。
  // 灯丝—单缝距离范围按可调的初调区间给出；滑块始终能到达用户需要的真实位置。
  const lampMinMm = LAMP_SLIT_MIN_MM;
  const lampMaxMm = LAMP_SLIT_MAX_MM;
  const lensMinMm = Math.round(MIN_OPTIC_GAP * 1000);
  const lensMaxMm = Math.max(lensMinMm, Math.floor((LENS_MAX_X - state.lampX) * 1000));
  refs.lampDistSlider.min = String(lampMinMm);
  refs.lampDistSlider.max = String(lampMaxMm);
  refs.lensDistSlider.min = String(lensMinMm);
  refs.lensDistSlider.max = String(lensMaxMm);
  refs.alignPadHint.textContent = lampReady ? '拖动光斑，使灯丝像落在单缝中心' : '安装灯丝灯泡后可调节';
  refs.lampYOut.textContent = `${state.lampY * 1000 >= 0 ? '+' : ''}${(state.lampY * 1000).toFixed(1)} mm`;
  refs.lampZOut.textContent = `${state.lampZ * 1000 >= 0 ? '+' : ''}${(state.lampZ * 1000).toFixed(1)} mm`;
  refs.lensYOut.textContent = `${state.lensY * 1000 >= 0 ? '+' : ''}${(state.lensY * 1000).toFixed(1)} mm`;
  const signedAngle = (v) => `${v > 0.0001 ? '+' : ''}${Number(v).toFixed(1)}°`;
  refs.slitAngleOut.textContent = signedAngle(state.slitAngle);
  if (document.activeElement !== refs.lampDistSlider) refs.lampDistSlider.value = Math.max(lampMinMm, Math.min(lampMaxMm, Math.round(state.lampSlitMm)));
  if (document.activeElement !== refs.lensDistSlider) refs.lensDistSlider.value = Math.max(lensMinMm, Math.min(lensMaxMm, Math.round(state.lampLensMm)));
  if (document.activeElement !== refs.lensYSlider) refs.lensYSlider.value = Math.round(state.lensY * 1000 * 2) / 2;
  if (document.activeElement !== refs.slitAngleSlider) refs.slitAngleSlider.value = state.slitAngle;

  // 质量条
  const qo = Math.round(Math.max(0, Math.min(1, quality.overlap)) * 100);
  const qi = Math.round(Math.max(0, Math.min(1, quality.illumination)) * 100);
  const qc = Math.round(Math.max(0, Math.min(1, quality.contrast)) * 100);
  refs.qOverlap.style.width = `${qo}%`;
  refs.qIllum.style.width = `${qi}%`;
  refs.qContrast.style.width = `${qc}%`;
  if (refs.qOverlapVal) refs.qOverlapVal.textContent = `${qo}%`;
  if (refs.qIllumVal) refs.qIllumVal.textContent = `${qi}%`;
  if (refs.qContrastVal) refs.qContrastVal.textContent = `${qc}%`;
  drawAlignPad();
  updateSlitPairUI();
  updateLMeasureUI();
  updateReadingScaleUI();

  // 测量头
  refs.headSwap.querySelector('[data-head="observation"]').classList.toggle('is-active', !!state.installed.observation);
  refs.headSwap.querySelector('[data-head="measurement"]').classList.toggle('is-active', !!state.installed.measurement);
  for (const btn of $$('[data-head]', refs.headSwap)) btn.disabled = !state.installed.tube;
  if (refs.headTypeSwitch) {
    for (const btn of $$('[data-head-type]', refs.headTypeSwitch)) {
      btn.classList.toggle('is-active', btn.dataset.headType === state.headType);
      btn.disabled = !state.installed.measurement;
    }
  }
  if (refs.headSpecNote) {
    const specKey = `${state.headType}|${state.installed.measurement ? 1 : 0}`;
    if (refs.headSpecNote.dataset.specKey !== specKey) {
      refs.headSpecNote.dataset.specKey = specKey;
      refs.headSpecNote.innerHTML = `读数范围 \\(0\\text{–}20\\ \\mathrm{mm}\\)。${headInfo().spec} 3D 中可直接拖动目镜外环绕光轴拧动、拖动手轮读数，也可使用本面板滑块。`;
      typesetMath(refs.headSpecNote);
    }
  }
  refs.focusSlider.disabled = !state.installed.measurement;
  refs.headRotSlider.disabled = !state.installed.measurement;
  refs.focusOut.textContent = `${Math.round(state.focus * 100)}%`;
  refs.headRotOut.textContent = `${state.headRot >= 0 ? '+' : ''}${state.headRot.toFixed(1)}°`;
  if (document.activeElement !== refs.focusSlider) refs.focusSlider.value = state.focus;
  if (document.activeElement !== refs.headRotSlider) refs.headRotSlider.value = state.headRot;
  refs.focusHint.textContent = state.focus >= 0.85 ? '分划板与条纹清晰' : '继续调焦，使分划线和条纹同时清晰';
  refs.rotateHint.textContent = Math.abs(state.headRot) <= 1 ? '分划线与条纹平行' : '沿圆周拧动目镜外环，使分划线与条纹平行';

  // 自由模式摘要
  if (state.mode === 'free') {
    const done = PHYS.records.filter(k => dataset[k]?.complete).length;
    const el = refs.freeRecords;
    if (el) el.textContent = `已采集 ${done} / 4 组测量数据${state.installed.measurement ? ' · 测量头已就位' : ' · 当前为观察系统'}`;
  }
}

function refresh(opts = {}) {
  normalizeState();
  quality = opticalQuality(state);
  profile = getProfile();
  detectObservationFlags();
  const dataset = currentDataset();
  if (state.flags.conclusionAccepted && !dataset.allComplete) state.flags.conclusionAccepted = false;

  if (scene) scene.sync(state, { quality, profile, instant: !!opts.instant });

  const readout = computeReadoutView();
  drawView(readout);
  updateStageMeta(readout);
  updateReadoutUI(dataset, readout);
  updateGuideUI(dataset);
  updateControlPanel(dataset);
  if (currentSheet === 'data') renderDataSheet();
  if (currentSheet === 'notes') updateQuizDom();
  scheduleSave();
}

function detectObservationFlags() {
  if (!quality) return;
  if (!state.installed.single || !state.installed.double) return;
  if (state.powerOn && state.leadsConnected) {
    if (!state.flags.whiteSeen && state.installed.observation && state.filter === 'white' &&
      quality.illumination > 0.2 && quality.contrast > 0.55) {
      state.flags.whiteSeen = true;
    }
    if (!state.flags.redSeen && state.filter === 'red' &&
      (state.installed.observation || state.installed.measurement) && quality.illumination > 0.2) {
      state.flags.redSeen = true;
    }
    if (!state.flags.blueSeen && state.filter === 'blue' &&
      (state.installed.observation || state.installed.measurement) && quality.illumination > 0.2) {
      state.flags.blueSeen = true;
    }
  }
}

function scheduleRefresh() {
  if (queuedRefresh) return;
  queuedRefresh = requestAnimationFrame(() => {
    queuedRefresh = 0;
    refresh();
  });
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // 某些本地文件环境可能限制了本地存储，不影响实验操作
    }
  }, 140);
}

// ---------------------------------------------------------------------------
// 操作台 / 提示 / 弹层
// ---------------------------------------------------------------------------
function toast(message, kind = 'info', ms = 2600) {
  if (!refs.toastHost) return;
  while (refs.toastHost.children.length >= 3) refs.toastHost.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.kind = kind;
  if (message.includes('\\(') || message.includes('\\[')) {
    const content = document.createElement('span');
    content.className = 'toast-content';
    content.innerHTML = message;
    el.appendChild(content);
    typesetMath(content);
  } else {
    el.textContent = message;
  }
  refs.toastHost.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 300);
  }, ms);
}

function updateAllUiDom() {
  // 给界面上的数值占位，具体刷新由 refresh 完成
}

function showHover(text) {
  if (!refs.hoverHint) return;
  if (refs.hoverHint.dataset.text === (text || '')) return;
  refs.hoverHint.dataset.text = text || '';
  refs.hoverHint.textContent = text || '';
  refs.hoverHint.classList.toggle('is-on', !!text);
}

function installLabels() {
  const labels = {
    supports: '半圆形支架环', tube: '遮光管', extension: '接长管', double: '双缝座', single: '单缝筒',
    observation: '观察系统', measurement: '测量头', lamp: '12 V 灯泡', lens: 'f = 50 mm 透镜',
    filter: '滤光片', power: 'J1202 学生电源', bench: 'J2507 光具座'
  };
  // DOM 标签的 title 由场景绑定，这里不需要额外处理
}

// 3D 场景回调
const sceneCallbacks = {
  onPartClick(part, installed) {
    handleMeshClick(part, installed);
  },
  onLabelClick(part) {
    handleLabelClick(part);
  },
  onRulerSnap() {
    snapLengthRuler();
  },
  onLeverNudge(dir) {
    nudgeSlitAngle(dir);
  },
  onPowerVoltage() {
    stepVoltage(1);
  },
  onPowerSwitch() {
    togglePower();
  },
  onFilterCycle() {
    cycleFilter();
  },
  onDrag(kind, value) {
    handleDrag(kind, value);
  },
  onDragEnd(kind) {
    refresh();
  },
  onHover(text) {
    showHover(text);
  },
  onResetView() {
    applyView('overview');
  }
};

function buildConsoleSections() {
  // 电压档位按钮
  const voltageButtons = [];
  for (let v = 2; v <= 16; v += 2) {
    voltageButtons.push(`<button type="button" class="voltage-btn" data-v="${v}">${v}</button>`);
  }
  const filterButtons = [
    ['white', '白光'], ['red', '红光'], ['blue', '蓝光'], ['green', '绿光']
  ].map(([key, label]) => `<button type="button" class="chip filter-${key}" data-filter="${key}"><span class="chip-dot"></span>${label}</button>`).join('');
  const dButtons = `
    <button type="button" data-d="0.25">双缝 1 · \\(0.250\\ \\mathrm{mm}\\)</button>
    <button type="button" data-d="0.2">双缝 2 · \\(0.200\\ \\mathrm{mm}\\)</button>`;

  refs.consoleSections.innerHTML = `
    <details class="console-section" id="secAssembly" open>
      <summary><span>装配与更换</span><span class="sec-meta">J2515</span></summary>
      <div class="sec-body">
        <div class="assembly-grid" id="assemblyGrid"></div>
        <div class="sec-note" id="assemblyNote"></div>
      </div>
    </details>

    <details class="console-section" id="secPower" open>
      <summary><span>光源与供电</span><span class="sec-meta">J1202</span></summary>
      <div class="sec-body">
        <div class="status-card">
          <div class="sc-main">
            <b id="powerCardTitle">尚未安装光源</b>
            <span id="powerCardSub">12 V / 18 W 单丝灯泡</span>
          </div>
          <div class="sc-actions">
            <button type="button" class="mini-btn" id="btnLeads">连接红黑导线</button>
            <button type="button" class="mini-btn amber" id="powerSwitchBtn">闭合开关</button>
          </div>
        </div>
        <div>
          <div class="sec-label"><span>电压选择（\\(2\\ \\mathrm{V}\\) 一档）</span><output id="voltageOut">2 V</output></div>
          <div class="voltage-grid" id="voltageGrid">${voltageButtons.join('')}</div>
        </div>
        <div class="sec-note"><b>操作规程：</b>灯丝冷态电阻很小，先在最低档闭合开关，再逐档升至 \\(12\\ \\mathrm{V}\\)。亮度足够时也可降低电压工作。</div>
      </div>
    </details>

    <details class="console-section" id="secOptics" open>
      <summary><span>滤光片与双缝</span><span class="sec-meta">J2515 光学件</span></summary>
      <div class="sec-body">
        <div>
          <div class="sec-label"><span>滤光片（插在单缝前）</span></div>
          <div class="chip-row" id="filterChips">${filterButtons}</div>
        </div>
        <div>
          <div class="sec-label"><span>双缝间距 \\(d\\)</span></div>
          <div class="segmented" id="dChips">${dButtons}</div>
        </div>
        <div>
          <div class="sec-label"><span>双缝到屏的距离 \\(L\\)</span><output id="lOut">700 mm</output></div>
          <button type="button" class="mini-btn" id="btnLengthToggle">装上接长管（L = 700 mm）</button>
        </div>
        <div class="sec-note">J2515 标配滤色片：红色标称 \\(655\\pm10\\ \\mathrm{nm}\\)（JY 64-81 原文 \\(660\\pm10\\ \\mathrm{nm}\\)），绿色 \\(535\\pm10\\ \\mathrm{nm}\\)；视频配用的红、蓝滤光片实测中心波长约 \\(642\\ \\mathrm{nm}\\)、\\(430\\ \\mathrm{nm}\\)，本课件按视频样品标定。</div>
      </div>
    </details>

    <details class="console-section" id="secAlign" open>
      <summary><span>共轴与平行调节</span><span class="sec-meta">J2515 / J2507</span></summary>
      <div class="sec-body">
        <div class="pad-wrap">
          <div class="pad-shell"><canvas id="alignPad" aria-label="灯丝位置二维调节板"></canvas></div>
          <div class="pad-info">
            <strong>灯丝像位置</strong>
            <span id="alignPadHint">拖动光斑，使灯丝像落在单缝中心</span>
            <div class="pad-readout"><span id="lampYOut">上下 +0.0 mm</span><span id="lampZOut">左右 +0.0 mm</span></div>
          </div>
        </div>
        <div class="field">
          <label for="lampDistSlider">灯丝—单缝距离 <output id="lampDistOut">190 mm</output></label>
          <input type="range" class="range" id="lampDistSlider" min="150" max="270" step="1" value="190">
        </div>
        <div class="field">
          <label for="lensDistSlider">灯丝—透镜距离 <output id="lensDistOut">50 mm</output></label>
          <input type="range" class="range" id="lensDistSlider" min="48" max="140" step="1" value="50">
        </div>
        <div class="sec-note">当前 透镜—单缝距离：<b id="lensLampOut">140 mm</b>（灯丝—单缝目标约 \\(250\\ \\mathrm{mm}\\)，灯丝—透镜目标约 \\(50\\ \\mathrm{mm}\\)；灯座靠近透镜时，透镜会自动沿导轨向右让位）。</div>
        <div class="field">
          <label for="lensYSlider">透镜高度微调 <output id="lensYOut">+10.0 mm</output></label>
          <input type="range" class="range amber" id="lensYSlider" min="-15" max="15" step="0.5" value="10">
        </div>
        <div class="field">
          <label for="slitAngleSlider">单缝 / 双缝夹角 <output id="slitAngleOut">+8.0°</output></label>
          <input type="range" class="range amber" id="slitAngleSlider" min="-15" max="15" step="0.1" value="8">
          <div class="slit-range-ticks" aria-hidden="true"><span>拨杆向左</span><span>平行 0°</span><span>拨杆向右</span></div>
        </div>
        <div class="slit-pair-wrap"><canvas id="slitPairCanvas" aria-label="单缝片与双缝片相对取向示意"></canvas></div>
        <div class="slit-pair-note">3D 缝片按 1:1 建模（单缝 0.100 mm、双缝间距 d）；此图对双缝局部放大显示，单缝倾角与 3D、成像对比度同源。</div>
        <div class="quality-list">
          <div class="quality-row"><span>灯丝共轴</span><div class="bar"><i id="qOverlap"></i></div><b>0%</b></div>
          <div class="quality-row"><span>照明亮度</span><div class="bar amber"><i id="qIllum"></i></div><b>0%</b></div>
          <div class="quality-row"><span>条纹对比度</span><div class="bar green"><i id="qContrast"></i></div><b>0%</b></div>
        </div>
        <div class="sec-note">可直接在 3D 舞台上拖动灯泡或透镜改变位置；切换到底部“拨杆”或“缝片”视角后，沿拨杆手柄的弧线拖动可双向调节单缝倾角（拨杆向左为负、向右为正），也可用滑块或拨杆处的 ◀ / ▶ 悬浮按钮微调。拨杆绕固定转轴摆动，短臂与手柄反向；“缝片”视角自动剖视，能同时观察单缝片与双缝片。左下角的“视角控制”提供转动/平移摇杆、左右转动与平移按钮、缩放和回正，适合大屏触控。</div>
      </div>
    </details>

    <details class="console-section" id="secMeasurement" open>
      <summary><span>测量头与目镜</span><span class="sec-meta">J2515 测量系统</span></summary>
      <div class="sec-body">
        <div class="segmented" id="headSwap">
          <button type="button" data-head="observation">观察系统</button>
          <button type="button" data-head="measurement">测量头</button>
        </div>
        <div class="field">
          <div class="sec-label"><span>测量头读数机构</span></div>
          <div class="segmented" id="headTypeSwitch">
            <button type="button" data-head-type="vernier">游标 0.02 mm</button>
            <button type="button" data-head-type="micrometer">螺旋测微 0.01 mm</button>
          </div>
        </div>
        <div class="field">
          <label for="focusSlider">目镜调焦 <output id="focusOut">22%</output></label>
          <input type="range" class="range" id="focusSlider" min="0" max="1" step="0.01" value="0.22">
          <div class="sec-note" id="focusHint">继续调焦，使分划线和条纹同时清晰</div>
        </div>
        <div class="field">
          <label for="headRotSlider">绕光轴转角 <output id="headRotOut">+8.0°</output></label>
          <input type="range" class="range amber" id="headRotSlider" min="-15" max="15" step="0.5" value="8">
          <div class="sec-note" id="rotateHint">沿圆周拧动测量头外环，或拖动此滑块</div>
        </div>
        <div class="sec-note" id="headSpecNote">测量头读数范围 \\(0\\text{–}20\\ \\mathrm{mm}\\)，游标分度值 \\(0.02\\ \\mathrm{mm}\\)。3D 中可直接拖动目镜外环绕光轴拧动、拖动手轮读数，也可使用本面板滑块。</div>
      </div>
    </details>

    <details class="console-section" id="secMeasureL" open>
      <summary><span>测量双缝到分划板距离 \\(L\\)</span><span class="sec-meta">1 m 毫米直尺</span></summary>
      <div class="sec-body">
        <div class="sec-note">点击实验台前沿的 1 m 钢直尺（或下面的“自动吸附”按钮），直尺会自动滑到双缝刻线面，使零刻度与双缝刻线面对齐。红色参考线指向分划板参考面，尺面标 \\(\\mathrm{cm}\\)、最小分度 \\(1\\ \\mathrm{mm}\\)。</div>
        <div class="l-ruler-wrap is-unsnapped" id="lRulerWrap" role="button" tabindex="0" aria-label="点击毫米直尺自动吸附到双缝刻线面">
          <canvas id="lRulerCanvas" aria-label="毫米刻度尺放大读数窗"></canvas>
          <div class="l-ruler-overlay" id="lRulerOverlay">点击直尺自动吸附</div>
        </div>
        <div class="l-read-hint" id="lReadHint">点击钢直尺后，零刻度会自动对准双缝刻线面。</div>
        <div class="l-actions-row">
          <button type="button" class="mini-btn amber" id="btnSnapRuler">点击直尺自动吸附</button>
          <button type="button" class="mini-btn" id="btnRecordL">记录 L</button>
        </div>
        <div class="measure-l-result" id="lMeasureResult">尚未记录 L</div>
      </div>
    </details>
  `;

  refs.sections = {
    secAssembly: $('#secAssembly'),
    secPower: $('#secPower'),
    secOptics: $('#secOptics'),
    secAlign: $('#secAlign'),
    secMeasurement: $('#secMeasurement'),
    secMeasureL: $('#secMeasureL')
  };
  refs.secAssembly = refs.sections.secAssembly;
  refs.secPower = refs.sections.secPower;
  refs.secOptics = refs.sections.secOptics;
  refs.secAlign = refs.sections.secAlign;
  refs.secMeasurement = refs.sections.secMeasurement;
  refs.secMeasureL = refs.sections.secMeasureL;
  refs.headTypeSwitch = $('#headTypeSwitch');
  refs.headSpecNote = $('#headSpecNote');
  refs.lRulerCanvas = $('#lRulerCanvas');
  refs.lRulerWrap = $('#lRulerWrap');
  refs.lRulerOverlay = $('#lRulerOverlay');
  refs.lReadHint = $('#lReadHint');
  refs.btnSnapRuler = $('#btnSnapRuler');
  refs.btnRecordL = $('#btnRecordL');
  refs.lMeasureResult = $('#lMeasureResult');
  refs.assemblyGrid = $('#assemblyGrid');
  refs.assemblyNote = $('#assemblyNote');
  refs.powerCardTitle = $('#powerCardTitle');
  refs.powerCardSub = $('#powerCardSub');
  refs.btnLeads = $('#btnLeads');
  refs.powerSwitchBtn = $('#powerSwitchBtn');
  refs.voltageGrid = $('#voltageGrid');
  refs.voltageOut = $('#voltageOut');
  refs.filterChips = $('#filterChips');
  refs.dChips = $('#dChips');
  refs.lOut = $('#lOut');
  refs.btnLengthToggle = $('#btnLengthToggle');
  refs.lampDistSlider = $('#lampDistSlider');
  refs.lensDistSlider = $('#lensDistSlider');
  refs.lampDistOut = $('#lampDistOut');
  refs.lensDistOut = $('#lensDistOut');
  refs.lensLampOut = $('#lensLampOut');
  refs.alignPad = $('#alignPad');
  refs.alignPadHint = $('#alignPadHint');
  refs.lampYOut = $('#lampYOut');
  refs.lampZOut = $('#lampZOut');
  refs.lensYSlider = $('#lensYSlider');
  refs.lensYOut = $('#lensYOut');
  refs.slitAngleSlider = $('#slitAngleSlider');
  refs.slitAngleOut = $('#slitAngleOut');
  refs.slitPairCanvas = $('#slitPairCanvas');
  refs.qOverlap = $('#qOverlap');
  refs.qIllum = $('#qIllum');
  refs.qContrast = $('#qContrast');
  refs.headSwap = $('#headSwap');
  refs.focusSlider = $('#focusSlider');
  refs.focusOut = $('#focusOut');
  refs.focusHint = $('#focusHint');
  refs.headRotSlider = $('#headRotSlider');
  refs.headRotOut = $('#headRotOut');
  refs.rotateHint = $('#rotateHint');
  // 质量条的百分比文字
  for (const [id, key] of [['qOverlap', 'overlap'], ['qIllum', 'illumination'], ['qContrast', 'contrast']]) {
    const row = $(`#${id}`).closest('.quality-row');
    if (row) { const b = $('b', row); if (b) b.id = `${id}Val`; }
  }
  refs.qOverlapVal = $('#qOverlapVal');
  refs.qIllumVal = $('#qIllumVal');
  refs.qContrastVal = $('#qContrastVal');
  attachPadEvents();
}

// ---------------------------------------------------------------------------
// 教师可直接调用的主要操作
// ---------------------------------------------------------------------------
function stepVoltage(direction = 1) {
  const idx = ['2', '4', '6', '8', '10', '12', '14', '16'].indexOf(String(state.voltage));
  const next = Math.max(0, Math.min(7, (idx < 0 ? 0 : idx) + direction));
  const nextV = (next + 1) * 2;
  if (state.powerOn && nextV > state.voltage + 2) {
    toast('灯丝正在发光，请逐档升高电压（每次不超过 \\(2\\ \\mathrm{V}\\)）。', 'warn', 2600);
    return;
  }
  if (nextV === state.voltage) return;
  state.voltage = nextV;
  refresh();
  toast(`电压选择旋钮：\\(${state.voltage}\\ \\mathrm{V}\\)`, 'info', 1500);
}

function setVoltage(v) {
  const next = Math.round(clampNum(v, 2, 16, 2) / 2) * 2;
  if (state.powerOn && next > state.voltage + 2) {
    toast('灯丝正在发光，请逐档升高电压（每次不超过 \\(2\\ \\mathrm{V}\\)）。', 'warn', 2600);
    return;
  }
  state.voltage = next;
  refresh();
}

function togglePower() {
  if (!state.installed.lamp) { toast('请先安装 \\(12\\ \\mathrm{V}\\) 灯丝灯泡。', 'warn'); return; }
  if (!state.leadsConnected) { toast('请先连接红、黑导线，再闭合电源开关。', 'warn'); return; }
  if (!state.powerOn) {
    if (state.voltage > 2 && !state.flags.lampStartedLow) {
      toast('按操作规程：先把电压旋钮置于最低档 \\(2\\ \\mathrm{V}\\)，再闭合开关，然后逐档升高。', 'warn', 3400);
      return;
    }
    if (state.voltage === 2) state.flags.lampStartedLow = true;
    state.powerOn = true;
    refresh();
    toast('电源已接通，灯丝开始发光。', 'success', 1800);
  } else {
    state.powerOn = false;
    refresh();
    toast('电源开关已断开。', 'info', 1500);
  }
}

function toggleLeads() {
  if (!state.installed.lamp) { toast('请先安装灯泡，再连接导线。', 'warn'); return; }
  if (state.leadsConnected) {
    state.leadsConnected = false;
    state.powerOn = false;
    refresh();
    toast('已断开红、黑导线。', 'info');
  } else {
    state.leadsConnected = true;
    refresh();
    toast('红、黑导线已连接。请先在 \\(2\\ \\mathrm{V}\\) 档闭合开关，再升高电压。', 'success', 2600);
  }
}

function setFilter(filter, opts = {}) {
  if (!FILTERS[filter]) return;
  if (filter !== 'white' && !state.installed.single) {
    toast('请先安装单缝筒，滤光片座在单缝筒前端。', 'warn');
    return;
  }
  state.filter = filter;
  refresh();
  if (!opts.silent) {
    const label = filter === 'white' ? '白光（取下滤光片）' : `${FILTERS[filter].label}滤光片`;
    toast(`已切换为${label}。`, 'info', 1500);
  }
}

function cycleFilter() {
  if (!state.installed.single) { toast('请先安装单缝筒。', 'warn'); return; }
  const idx = FILTER_ORDER.indexOf(state.filter);
  setFilter(FILTER_ORDER[(idx + 1) % FILTER_ORDER.length]);
}

function setDoubleSlit(d, opts = {}) {
  if (!state.installed.double) { toast('请先安装双缝座。', 'warn'); return; }
  if (d !== 0.25 && d !== 0.2) return;
  state.d = d;
  refresh();
  if (!opts.silent) toast(`已换用 \\(d = ${d.toFixed(3)}\\ \\mathrm{mm}\\) 的双缝片。`, 'info', 1600);
}

function toggleDoubleSlit() {
  if (!state.installed.double) { toast('请先安装双缝座。', 'warn'); return; }
  setDoubleSlit(state.d === 0.25 ? 0.2 : 0.25);
}

function toggleLength() {
  if (state.mode !== 'free') { toast('引导模式下数据表按 \\(L = 700\\ \\mathrm{mm}\\) 设计；可在自由模式取下接长管探究 \\(L\\) 的影响。', 'info', 3000); return; }
  if (!state.installed.tube) { toast('请先安装遮光管。', 'warn'); return; }
  state.installed.extension = !state.installed.extension;
  refresh();
  toast(state.installed.extension ? '已装上接长管，\\(L = 700\\ \\mathrm{mm}\\)。' : '已取下接长管，\\(L = 600\\ \\mathrm{mm}\\)。', 'info');
}

function swapHeadType(type) {
  if (!HEAD_TYPES[type] || state.headType === type) return;
  if (!state.installed.measurement) {
    toast('请先换上测量头，再选择读数机构。', 'warn');
    return;
  }
  state.headType = type;
  state.reading = roundRead(state.reading, headInfo().step);
  refresh();
  toast(`已切换为${headInfo().label}：${headInfo().spec}`, 'info', 2400);
}

function snapLengthRuler() {
  const ready = !!(state.installed.measurement && state.installed.double && state.installed.tube);
  if (!ready) {
    toast('请先装好双缝座并换上测量头，分划板参考面才可确定。', 'warn', 2600);
    return;
  }
  if (state.lengthRulerAligned) {
    refresh();
    toast('钢直尺已吸附：零刻度对准双缝刻线面，请读取红色分划板参考线对应的刻度。', 'info', 2400);
    return;
  }
  state.lengthRulerAligned = true;
  refresh();
  toast('钢直尺已自动吸附：零刻度对准双缝刻线面，红色参考线指向分划板参考面。', 'success', 2600);
}

function recordLengthMeasurement() {
  if (!state.installed.measurement || !state.installed.double || !state.installed.tube) {
    toast('请先装好双缝座、遮光管并换上测量头，分划板参考面才可确定。', 'warn');
    return;
  }
  if (!state.lengthRulerAligned) {
    toast('请先点击 1 m 钢直尺（或“点击直尺自动吸附”按钮），让零刻度吸附到双缝刻线面。', 'warn', 3200);
    return;
  }
  if (state.measuredL !== null && Math.abs(state.measuredL - state.L) <= 0.5) {
    toast('本次 L 已经记录。', 'info', 1800);
    return;
  }
  // 读数完全由直尺零刻度（双缝刻线面）到红色分划板参考面的位置自动给出，
  // 不再让用户手工输入 cm/mm，避免把 70 cm 误记成 70 mm。
  state.measuredL = state.L;
  for (const key of PHYS.records) state.records[key].L = state.L;
  refresh();
  toast(`已记录 \\(L = ${fmt(state.L, 1)}\\ \\mathrm{mm}\\)。`, 'success', 2600);
}

function updateLMeasureUI() {
  if (!refs.secMeasureL || !refs.lRulerCanvas) return;
  const recorded = state.measuredL !== null && state.measuredL !== undefined && Number.isFinite(Number(state.measuredL));
  const snapped = !!state.lengthRulerAligned;
  const ready = !!(state.installed.measurement && state.installed.double && state.installed.tube);
  const key = `${state.L}|${state.measuredL}|${snapped}|${recorded}|${refs.lRulerCanvas.clientWidth}|${refs.lRulerCanvas.clientHeight}`;
  if (refs.lRulerCanvas.dataset.drawKey !== key) {
    refs.lRulerCanvas.dataset.drawKey = key;
    drawLRulerZoom(refs.lRulerCanvas, { L: state.L, recorded, snapped: snapped && ready });
  }
  if (refs.lRulerWrap) {
    refs.lRulerWrap.classList.toggle('is-unsnapped', !(snapped && ready));
    refs.lRulerWrap.classList.toggle('is-ready', ready);
    refs.lRulerWrap.setAttribute('aria-disabled', ready ? 'false' : 'true');
  }
  if (refs.lRulerOverlay) refs.lRulerOverlay.style.display = snapped && ready ? 'none' : '';
  if (refs.btnSnapRuler) {
    refs.btnSnapRuler.disabled = !ready || snapped;
    refs.btnSnapRuler.textContent = snapped ? '已吸附到双缝刻线面' : '点击直尺自动吸附';
  }
  if (refs.btnRecordL) {
    refs.btnRecordL.disabled = !ready || !snapped || recorded;
    refs.btnRecordL.textContent = recorded ? '已记录 L' : '记录 L';
  }
  if (refs.lReadHint) {
    const hintKey = `${state.L}|${snapped && ready}|${ready}`;
    if (refs.lReadHint.dataset.hintKey !== hintKey) {
      refs.lReadHint.dataset.hintKey = hintKey;
      if (!ready) {
        refs.lReadHint.textContent = '请先装好遮光管、双缝座并换上测量头，再点击钢直尺。';
      } else if (!snapped) {
        refs.lReadHint.textContent = '点击实验台前沿的钢直尺（或上方“自动吸附”按钮），直尺会自动滑到双缝刻线面。';
      } else {
        refs.lReadHint.innerHTML = `红色参考线指向分划板参考面：对应 \\(${fmt(state.L / 10, 1)}\\ \\mathrm{cm}\\)。`
          + `因为 \\(1\\ \\mathrm{cm} = 10\\ \\mathrm{mm}\\)，所以 \\(L = ${fmt(state.L, 1)}\\ \\mathrm{mm}\\)。`;
        typesetMath(refs.lReadHint);
      }
    }
  }
  if (refs.lMeasureResult) {
    const resultKey = `${state.measuredL}|${state.L}|${snapped && ready}`;
    if (refs.lMeasureResult.dataset.resultKey !== resultKey) {
      refs.lMeasureResult.dataset.resultKey = resultKey;
      if (recorded) {
        refs.lMeasureResult.innerHTML = `已记录 \\(L = ${fmt(state.L, 1)}\\ \\mathrm{mm}\\)（直尺读数：\\(${fmt(state.L / 10, 1)}\\ \\mathrm{cm}\\)）。`;
        typesetMath(refs.lMeasureResult);
      } else if (snapped && ready) {
        refs.lMeasureResult.textContent = '已自动吸附，无需手工输入；确认读数后点击“记录 L”。';
      } else {
        refs.lMeasureResult.textContent = '尚未记录 L';
      }
    }
  }
}

function updateSlitPairUI() {
  if (!refs.slitPairCanvas) return;
  const key = `${state.slitAngle}|${state.d}|${refs.slitPairCanvas.clientWidth}|${refs.slitPairCanvas.clientHeight}`;
  if (refs.slitPairCanvas.dataset.drawKey === key) return;
  refs.slitPairCanvas.dataset.drawKey = key;
  drawSlitPairZoom(refs.slitPairCanvas, { angle: state.slitAngle, d: state.d });
}

function updateReadingScaleUI() {
  if (!refs.scaleZoomCanvas || !refs.scaleBreakdown) return;
  if (!state.installed.measurement) return;
  const cw = refs.scaleZoomCanvas.clientWidth;
  const ch = refs.scaleZoomCanvas.clientHeight;
  if (!cw || !ch) return;
  const zoomKey = `${state.headType}|${state.reading}|${cw}|${ch}`;
  if (refs.scaleZoomCanvas.dataset.zoomKey !== zoomKey) {
    refs.scaleZoomCanvas.dataset.zoomKey = zoomKey;
    drawReadingScaleZoom(refs.scaleZoomCanvas, { headType: state.headType, reading: state.reading });
  }
  const bKey = `${state.headType}|${state.reading}`;
  if (refs.scaleBreakdown.dataset.breakKey === bKey) return;
  refs.scaleBreakdown.dataset.breakKey = bKey;
  const r = state.reading;
  let html = '';
  if (state.headType === 'micrometer') {
    const fixed = Math.floor((r + 1e-9) * 2) / 2;
    const n = Math.max(0, Math.min(49, Math.round((r - fixed) / 0.01)));
    const moving = n * 0.01;
    html = `<span class="breakdown-title">螺旋测微读数拆解</span><br>`
      + `固定刻度 \\(${fmt(fixed, 1)}\\ \\mathrm{mm}\\) + 可动刻度 \\(${n}\\times0.01\\ \\mathrm{mm}=${fmt(moving, 2)}\\ \\mathrm{mm}\\)`
      + ` = \\(${fmt(r, 2)}\\ \\mathrm{mm}\\)（最小读数 \\(0.01\\ \\mathrm{mm}\\)）。`;
  } else {
    const main = Math.floor(r + 1e-9);
    const frac = Math.max(0, r - main);
    const n = Math.max(0, Math.min(49, Math.round(frac / 0.02)));
    const vernierPart = n * 0.02;
    html = `<span class="breakdown-title">游标读数拆解（主尺 \\(\\mathrm{cm}\\) 标注）</span><br>`
      + `主尺 \\(${main}\\ \\mathrm{mm}\\) + 游标 \\(${n}\\times0.02\\ \\mathrm{mm}=${fmt(vernierPart, 2)}\\ \\mathrm{mm}\\)`
      + ` = \\(${fmt(r, 2)}\\ \\mathrm{mm}\\)（最小读数 \\(0.02\\ \\mathrm{mm}\\)）。`;
  }
  refs.scaleBreakdown.innerHTML = html;
  typesetMath(refs.scaleBreakdown);
}

function swapHead(kind) {
  if (kind === 'measurement') {
    if (state.installed.measurement) return;
    requestInstall('measurement');
  } else {
    if (state.installed.observation) return;
    requestInstall('observation');
  }
}

function requestInstall(part, opts = {}) {
  const check = canInstall(part);
  if (!check.ok) {
    if (!opts.silent) toast(check.reason || '当前不能安装该器材。', 'warn');
    return false;
  }
  if (part === 'observation') {
    state.installed.observation = true;
    state.installed.measurement = false;
  } else if (part === 'measurement') {
    state.installed.measurement = true;
    state.installed.observation = false;
  } else {
    state.installed[part] = true;
  }
  refresh();
  if (!opts.silent) {
    const installedMsg = part === 'measurement' ? '已换上测量头。' : `已安装${PART_NAMES[part]}。`;
    toast(installedMsg, 'success', 1700);
  }
  if (part === 'measurement' && opts.focus !== false) {
    applyView('head');
  }
  return true;
}

function ensureFreeReady(silent = false) {
  state.installed.supports = true;
  state.installed.tube = true;
  state.installed.extension = true;
  state.installed.double = true;
  state.installed.single = true;
  state.installed.lamp = true;
  state.installed.lens = true;
  if (!state.installed.observation && !state.installed.measurement) state.installed.observation = true;
  state.leadsConnected = true;
  state.flags.lampStartedLow = true;
  state.voltage = 12;
  state.powerOn = true;
  state.lampX = X_SINGLE - PHYS.lampSlit / 1000;
  state.lensX = state.lampX + PHYS.lampLens / 1000;
  state.lampY = 0; state.lampZ = 0; state.lensY = 0; state.lensZ = 0;
  state.slitAngle = 0;
  state.focus = 1;
  state.headRot = 0;
  refresh();
  if (!silent) toast('自由探究：光源已就位并点亮，可任意改变 \\(\\lambda\\)、\\(d\\)、\\(L\\) 观察条纹变化。', 'success', 3200);
}

function setMode(mode) {
  if (!['guided', 'free'].includes(mode) || state.mode === mode) return;
  state.mode = mode;
  if (mode === 'free') {
    // 若装配未完成，直接准备好可操作的光路
    const ready = state.installed.supports && state.installed.tube && state.installed.extension &&
      state.installed.double && state.installed.single && state.installed.lamp && state.installed.lens &&
      (state.installed.observation || state.installed.measurement) && state.leadsConnected && state.powerOn;
    if (!ready) {
      ensureFreeReady(true);
    }
    lastGuideComplete = null;
    applyModeChrome();
    applySectionOpenForStep();
    renderFreeSummary();
    applyView(state.installed.measurement ? 'head' : 'overview');
    refresh();
    scrollConsoleForStep('auto');
    toast('已进入自由探究：可任意改变 \\(\\lambda\\)、\\(d\\)、\\(L\\) 等参数。', 'info', 2200);
  } else {
    lastGuideComplete = stepComplete(state.step, currentDataset());
    applyModeChrome();
    renderStepCard();
    applySectionOpenForStep();
    applyStepView(state.step);
    refresh();
    scrollConsoleForStep('auto');
  }
}

function setReading(value) {
  if (!state.installed.measurement) return;
  state.reading = roundRead(clampNum(value, 0, 20, state.reading), state.headType === 'micrometer' ? 0.01 : 0.02);
  refresh();
}

function nudgeReading(delta) {
  if (!state.installed.measurement) return;
  setReading(state.reading + delta);
}

function resetReading() {
  setReading(PHYS.cal0);
}

function recordReading(which) {
  const readout = computeReadoutView();
  const key = readout.activeKey;
  if (!key) { toast('请先选择红光或蓝光，并选择合适的双缝间距。', 'warn'); return; }
  if (!state.installed.measurement) { toast('请先换上测量头。', 'warn'); return; }
  if (state.L !== 700) { toast('数据表按 \\(L = 700\\ \\mathrm{mm}\\) 记录，请先装上接长管。', 'warn'); return; }
  if (!readout.baseReady) {
    toast(measurementHintReason(quality) || '当前条纹还没有达到测量条件。', 'warn', 3000);
    return;
  }
  const target = which === 'a1' ? 1 : 4;
  if (!(readout.near.m === target && readout.near.aligned)) {
    toast(`请先把分划板中心刻线对准第 ${target} 条亮纹中心。`, 'warn', 2600);
    return;
  }
  state.records[key][which] = roundRead(state.reading, state.headType === 'micrometer' ? 0.01 : 0.02);
  state.flags.conclusionAccepted = false;
  refresh();
  const row = currentDataset()[key];
  if (row.complete) {
    toast(`本组记录完成：\\(\\Delta x = ${fmt(row.deltaX, 2)}\\ \\mathrm{mm}\\)，\\(\\lambda = ${fmt(row.lambda, 1)}\\ \\mathrm{nm}\\)。`, 'success', 3000);
  } else {
    toast(`已记录 \\(${which === 'a1' ? 'a_1' : 'a_n'} = ${state.records[key][which].toFixed(2)}\\ \\mathrm{mm}\\)。`, 'success', 1800);
  }
}

function clearRecord(which) {
  const readout = computeReadoutView();
  if (!readout.activeKey) return;
  state.records[readout.activeKey][which] = null;
  state.flags.conclusionAccepted = false;
  refresh();
}

function nudgeSlitAngle(dir) {
  if (!state.installed.single) return;
  const step = dir < 0 ? -0.5 : 0.5;
  state.slitAngle = Math.max(-15, Math.min(15, Math.round((state.slitAngle + step) * 10) / 10));
  refresh();
}

function handleDrag(kind, rawValue) {
  if (kind === 'reading') {
    state.reading = roundRead(clampNum(rawValue, 0, 20, state.reading), state.headType === 'micrometer' ? 0.01 : 0.02);
    scheduleRefresh();
  } else if (kind === 'slitAngle') {
    state.slitAngle = Math.max(-15, Math.min(15, Math.round(clampNum(rawValue, -15, 15, state.slitAngle) * 10) / 10));
    scheduleRefresh();
  } else if (kind === 'headRot') {
    state.headRot = Math.max(-15, Math.min(15, Math.round(clampNum(rawValue, -15, 15, state.headRot) * 2) / 2));
    scheduleRefresh();
  } else if (kind === 'lampX') {
    // 灯座向右推移时，若会碰到透镜基座，就把透镜一起向右推（保持 48 mm 间隙），
    // 避免用户先调节灯再调节透镜时出现“卡住”或基座穿插。
    const lampLimit = LENS_MAX_X - MIN_OPTIC_GAP;
    const lamp = clampNum(rawValue, LAMP_MIN_X, Math.min(X_SINGLE - 0.10, lampLimit), state.lampX);
    state.lampX = clampNum(lamp, LAMP_MIN_X, Math.min(X_SINGLE - 0.10, lampLimit), state.lampX);
    if (state.lensX < state.lampX + MIN_OPTIC_GAP) {
      state.lensX = clampNum(state.lampX + MIN_OPTIC_GAP, state.lampX + MIN_OPTIC_GAP, LENS_MAX_X, state.lensX);
    }
    scheduleRefresh();
  } else if (kind === 'lensX') {
    const lens = clampNum(rawValue, LAMP_MIN_X + MIN_OPTIC_GAP, LENS_MAX_X, state.lensX);
    const minLens = state.lampX + MIN_OPTIC_GAP;
    state.lensX = clampNum(lens, minLens, LENS_MAX_X, state.lensX);
    scheduleRefresh();
  }
}

function handleMeshClick(part, installed) {
  if (part === 'double' && installed) { toggleDoubleSlit(); return; }
  if (part === 'filter') { scene.focusPart('filter'); return; }
  if (part === 'power') { scene.focusPart('power'); toast('J1202 学生电源：点击旋钮换挡，点击开关通断；也可以使用右侧操作台。', 'info', 2400); return; }
  if (part === 'bench') { applyView('overview'); return; }
  if (!installed) {
    requestInstall(part);
  } else {
    scene.focusPart(part);
    if (part === 'measurement') toast('测量头：拖动目镜外环沿圆周拧动，可绕光轴转动测量头；拖动手轮或使用右侧读数滑块，让分划板中心刻线对准亮纹中心。', 'info', 3600);
    else if (part === 'double') toast('点击双缝座可在 \\(d = 0.250\\ \\mathrm{mm}\\) 与 \\(0.200\\ \\mathrm{mm}\\) 之间换用双缝片。', 'info', 2200);
  }
}

function handleLabelClick(part) {
  if (part === 'power') {
    scene.focusPart('power');
    toast('J1202 学生电源：电压旋钮可点击切换档位，开关可点击通断。', 'info', 2600);
    return;
  }
  if (part === 'bench') { applyView('overview'); return; }
  if (part === 'filter') { scene.focusPart('filter'); toast('点击单缝筒前端的滤光片座，可在白光/红/蓝/绿之间切换。', 'info', 2600); return; }
  if (part === 'double' && state.installed.double) {
    scene.focusPart('double');
    toast('双缝座：右侧可切换 \\(d = 0.250/0.200\\ \\mathrm{mm}\\) 两块双缝片。', 'info', 2400);
    return;
  }
  if (part === 'measurement' && state.installed.measurement) {
    scene.focusPart('measurement');
    return;
  }
  if (part === 'reticle') {
    if (state.installed.measurement) {
      scene.focusPart('measurement');
      toast('分划板参考面是双缝到分划板距离 \\(L\\) 的终点；直尺上的红色参考线正对这里。', 'info', 3000);
    }
    return;
  }
  if (part === 'observation') {
    if (state.installed.observation) {
      scene.focusPart('observation');
      return;
    }
    if (state.installed.measurement) {
      toast('毛玻璃屏属于观察系统，现已从光路取下；测量 L 时以测量头分划板参考面为光屏参考面。', 'info', 3200);
      return;
    }
    requestInstall('observation');
    return;
  }
  if (part === 'ruler') { snapLengthRuler(); return; }
  if (part === 'lever') {
    if (state.installed.single) {
      applyView('lever');
      toast('拨杆：左右拖动右侧球头，拉杆会带动单缝绕光轴转动，使单缝与双缝平行。', 'info', 3200);
    }
    return;
  }
  if (part === 'pivot') {
    if (state.installed.single) {
      applyView('lever');
      toast('转轴固定在单缝筒上；手柄与连接单缝的短臂绕它反向摆动，短臂通过径向槽带动单缝片转动。', 'info', 3200);
    }
    return;
  }
  if (!state.installed[part]) {
    requestInstall(part);
  } else {
    scene.focusPart(part);
  }
}

function stepLampDist(mm) {
  // 直接控制灯丝—单缝距离。灯座向右推移碰到透镜时，透镜随之前移让位，
  // 使得在保持灯丝—透镜约 5 cm 的同时也能设置 21 cm 等真实初调位置。
  const target = Math.max(LAMP_SLIT_MIN_MM, Math.min(LAMP_SLIT_MAX_MM, Math.round(mm)));
  const lampLimit = Math.min(X_SINGLE - 0.10, LENS_MAX_X - MIN_OPTIC_GAP);
  const lamp = clampNum(X_SINGLE - target / 1000, LAMP_MIN_X, lampLimit, state.lampX);
  state.lampX = lamp;
  if (state.lensX < lamp + MIN_OPTIC_GAP) {
    state.lensX = clampNum(lamp + MIN_OPTIC_GAP, lamp + MIN_OPTIC_GAP, LENS_MAX_X, state.lensX);
  }
  refresh();
}

function stepLensDist(mm) {
  // 直接控制灯丝—透镜距离；透镜必须保持在灯与单缝之间并落在导轨上
  const minGap = Math.round(MIN_OPTIC_GAP * 1000);
  const maxGap = Math.max(minGap, Math.floor((LENS_MAX_X - state.lampX) * 1000));
  const target = Math.max(minGap, Math.min(maxGap, Math.round(mm)));
  state.lensX = clampNum(state.lampX + target / 1000, state.lampX + MIN_OPTIC_GAP, LENS_MAX_X, state.lensX);
  refresh();
}

// ---------------------------------------------------------------------------
// 侧栏与提示
// ---------------------------------------------------------------------------
function buildStepList() {
  refs.stepList.innerHTML = STEP_META.map((step, i) => `
    <button type="button" class="step-row" data-step-index="${i}">
      <span class="step-num">${String(i + 1).padStart(2, '0')}</span>
      <span class="step-copy"><b>${step.short}</b><small>${step.video || ''}</small></span>
      <span class="step-state">待解锁</span>
    </button>
  `).join('');
}

function renderStepCard() {
  if (!refs.stepCard) return;
  const step = STEP_META[state.step];
  refs.stepCard.innerHTML = `
    <div class="step-kicker">${step.kicker}</div>
    <h3 class="step-title">${step.title}</h3>
    <p class="step-intro">${step.intro}</p>
    <div class="task-list">
      ${step.tasks.map(t => `<div class="task-row" data-task="${t.id}"><span class="task-check"></span><span class="task-text">${t.text}</span></div>`).join('')}
    </div>
    <div class="step-hint"><span class="hint-icon">!</span><span>${step.hint}</span></div>
    ${step.actions?.length ? `<div class="step-actions">${step.actions.map(a => `<button type="button" class="step-action-btn" data-action="${a.action}">${a.label}</button>`).join('')}</div>` : ''}
    <a class="step-video" href="${VIDEO_HREF}" target="_blank" rel="noopener">配套演示视频 · ${step.video}</a>
  `;
  refs.stepCard.scrollTop = 0;
  refs.stepCard.dataset.step = String(state.step);
  typesetMath(refs.stepCard);
}

function renderFreeView() {
  refs.freeView.innerHTML = `
    <div class="free-hero">
      <div class="step-kicker">FREE EXPLORATION</div>
      <h3>自由探究</h3>
      <p>所有参数都可直接改变。保持其他条件不变，分别改变波长 \\(\\lambda\\)、双缝间距 \\(d\\) 和屏距 \\(L\\)，观察条纹间距怎样变化。</p>
    </div>
    <div class="free-section">
      <h4>探究任务</h4>
      <div class="free-task"><b>01</b><span>换用红光与蓝光滤光片，比较条纹间距大小。</span></div>
      <div class="free-task"><b>02</b><span>只更换 \\(d = 0.250\\ \\mathrm{mm}\\) 与 \\(0.200\\ \\mathrm{mm}\\) 的双缝片，比较条纹间距。</span></div>
      <div class="free-task"><b>03</b><span>只改变 \\(L\\)（装上或取下接长管），比较条纹间距，并用 \\(\\lambda = \\frac{d\\,\\Delta x}{L}\\) 解释。</span></div>
      <div class="free-task"><b>04</b><span>换成测量头，用游标 \\(0.02\\ \\mathrm{mm}\\) 或螺旋测微 \\(0.01\\ \\mathrm{mm}\\) 读数测出红光或蓝光的波长。</span></div>
    </div>
    <div class="free-section">
      <h4>快速操作</h4>
      <div class="free-actions">
        <button type="button" class="step-action-btn" data-action="quick-assemble">重新装配并点亮</button>
        <button type="button" class="step-action-btn" data-action="open-data">查看实验数据</button>
        <button type="button" class="step-action-btn" data-action="open-notes">注意事项与自测</button>
      </div>
      <p id="freeRecords" style="margin-top:10px">已采集 0 / 4 组测量数据</p>
    </div>
    <div class="free-section">
      <h4>操作提示</h4>
      <p>拖动灯泡或透镜可以改变光源位置；点击滤光片座或双缝座可以直接切换光学元件。右侧“操作台”中可随时切换观察系统与测量头。</p>
    </div>
  `;
  typesetMath(refs.freeView);
}

function applyModeChrome() {
  for (const btn of $$('.mode-btn')) btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
  const free = state.mode === 'free';
  refs.guidedView.hidden = free;
  refs.freeView.hidden = !free;
  refs.guideFooter.hidden = free;
  if (free) {
    renderFreeSummary();
  } else {
    renderStepCard();
  }
}

function renderFreeSummary() {
  if (!refs.freeRecords) return;
  const ds = currentDataset();
  const done = PHYS.records.filter(k => ds[k]?.complete).length;
  refs.freeRecords.textContent = `已采集 ${done} / 4 组测量数据${state.installed.measurement ? ' · 测量头已就位' : ' · 当前为观察系统'}`;
}

function setStep(index) {
  if (state.mode !== 'guided') return;
  const i = Math.round(clampNum(index, 0, TOTAL_STEPS - 1, 0));
  if (i === state.step) return;
  const ds = currentDataset();
  if (!isStepUnlocked(i, ds)) {
    toast('请先完成当前步骤，再进入后面的实验步骤。', 'warn');
    return;
  }
  state.step = i;
  state.maxStep = Math.max(state.maxStep, i);
  lastGuideComplete = stepComplete(i, ds);
  renderStepCard();
  applySectionOpenForStep();
  applyStepView(i);
  refresh();
  scrollConsoleForStep();
  const row = $(`.step-row[data-step-index="${i}"]`, refs.stepList);
  row?.scrollIntoView({ block: 'nearest' });
}

function nextStep() {
  if (state.mode !== 'guided') return;
  const ds = currentDataset();
  if (!stepComplete(state.step, ds)) {
    toast('完成本步全部任务后，才能进入下一步。', 'warn');
    return;
  }
  if (state.step >= TOTAL_STEPS - 1) {
    openSheet('data');
    return;
  }
  setStep(state.step + 1);
}

function prevStep() {
  if (state.mode !== 'guided') return;
  if (state.step > 0) setStep(state.step - 1);
}

// ---------------------------------------------------------------------------
// 2D 共轴调节板
// ---------------------------------------------------------------------------
function drawAlignPad() {
  const canvas = refs.alignPad;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(rect.width * dpr), H = Math.round(rect.height * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width, h = rect.height;
  const cx = w / 2, cy = h / 2;
  ctx.clearRect(0, 0, w, h);
  // 网格
  ctx.strokeStyle = 'rgba(110,166,185,0.13)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const x = (i / 6) * w, y = (i / 6) * h;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  // 十字目标
  ctx.strokeStyle = 'rgba(125,221,251,0.42)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.moveTo(cx, 0); ctx.lineTo(cx, h); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(125,221,251,0.58)';
  ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.stroke();
  // 光圈
  const sx = cx + (state.lampZ / 0.015) * (w * 0.40);
  const sy = cy - (state.lampY / 0.015) * (h * 0.40);
  ctx.strokeStyle = 'rgba(255,197,110,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(sx, sy); ctx.stroke();
  const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, 18);
  grd.addColorStop(0, 'rgba(255,238,196,1)');
  grd.addColorStop(0.28, 'rgba(255,197,110,0.9)');
  grd.addColorStop(0.6, 'rgba(255,171,90,0.26)');
  grd.addColorStop(1, 'rgba(255,171,90,0)');
  ctx.fillStyle = grd;
  ctx.beginPath(); ctx.arc(sx, sy, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff0cc';
  ctx.beginPath(); ctx.arc(sx, sy, 3.2, 0, Math.PI * 2); ctx.fill();
  // 文字
  ctx.fillStyle = 'rgba(146,182,197,0.6)';
  ctx.font = '500 9px "Bahnschrift", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('上', cx, 13);
  ctx.fillText('下', cx, h - 5);
  ctx.textAlign = 'left';
  ctx.fillText('左', 5, cy - 6);
  ctx.textAlign = 'right';
  ctx.fillText('右', w - 5, cy - 6);
}

function attachPadEvents() {
  const pad = refs.alignPad;
  if (!pad) return;
  const setFromEvent = (ev) => {
    if (!state.installed.lamp) return;
    const rect = pad.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    state.lampZ = Math.round(((nx - 0.5) * 30) * 2) / 2 / 1000;
    state.lampY = Math.round((-(ny - 0.5) * 30) * 2) / 2 / 1000;
    scheduleRefresh();
  };
  pad.addEventListener('pointerdown', (ev) => {
    if (!state.installed.lamp) { toast('请先安装灯丝灯泡。', 'warn'); return; }
    pad.setPointerCapture?.(ev.pointerId);
    padDragging = true;
    setFromEvent(ev);
    ev.preventDefault();
  });
  pad.addEventListener('pointermove', (ev) => {
    if (padDragging) setFromEvent(ev);
  });
  const end = () => {
    if (!padDragging) return;
    padDragging = false;
    refresh();
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('pointerleave', () => { if (!pad.getPointerCapture) padDragging = false; });
}

// ---------------------------------------------------------------------------
// 弹层：原理、器材、数据、注意事项
// ---------------------------------------------------------------------------
const SHEET_META = {
  principle: { eyebrow: 'WAVE OPTICS · 相干叠加', title: '原理演示' },
  equipment: { eyebrow: 'EQUIPMENT ARCHIVE · 标准与尺度', title: '器材档案' },
  data: { eyebrow: 'DATA PROCESSING · 计算与结论', title: '数据处理' },
  notes: { eyebrow: 'CAUTIONS & SELF-CHECK', title: '注意事项与自测' }
};

function setNavActive(sheet) {
  for (const btn of $$('.nav-btn')) {
    btn.classList.toggle('is-active', btn.dataset.sheet === sheet);
    if (btn.dataset.sheet === sheet) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  }
}

function openSheet(sheet) {
  if (sheet === 'lab') { closeSheet(); return; }
  if (!SHEET_META[sheet]) return;
  const wasOpen = currentSheet;
  if (wasOpen === 'principle' && sheet !== 'principle') principleStudio?.hide();
  currentSheet = sheet;
  refs.overlayRoot.hidden = false;
  refs.overlayRoot.setAttribute('aria-hidden', 'false');
  scene?.setPaused?.(true);
  const meta = SHEET_META[sheet];
  refs.overlayEyebrow.textContent = meta.eyebrow;
  refs.overlayTitle.textContent = meta.title;
  for (const el of $$('.sheet', refs.overlayBody)) {
    el.classList.toggle('is-active', el.dataset.sheet === sheet);
  }
  setNavActive(sheet);
  refs.overlayBody.scrollTop = 0;
  if (sheet === 'principle') {
    // 让弹层先完成一帧绘制，再启动较大的原理画布，避免打开瞬间掉帧
    requestAnimationFrame(() => {
      if (currentSheet !== 'principle') return;
      principleStudio.show();
      requestAnimationFrame(() => { if (currentSheet === 'principle') principleStudio.resize(); });
    });
  }
  if (sheet === 'equipment') {
    if (!equipmentBuilt) { buildEquipmentSheet(); equipmentBuilt = true; }
  }
  if (sheet === 'data') {
    renderDataSheet();
  }
  if (sheet === 'notes') {
    if (!state.flags.notesRead) {
      state.flags.notesRead = true;
    }
    renderNotesSheet();
    refresh();
    refs.overlayBody.scrollTop = 0;
  }
  if (sheet !== 'notes' && sheet !== 'data') {
    // 保持数据/注意事项内容与状态同步
  }
  if (sheet === 'data' || sheet === 'notes') {
    requestAnimationFrame(() => {
      // 提示层也保持同步
    });
  }
  // 关闭按钮聚焦便于键盘操作
  refs.overlayClose?.focus?.();
}

function closeSheet() {
  currentSheet = null;
  refs.overlayRoot.hidden = true;
  refs.overlayRoot.setAttribute('aria-hidden', 'true');
  scene?.setPaused?.(false);
  principleStudio?.hide();
  for (const el of $$('.sheet', refs.overlayBody)) el.classList.remove('is-active');
  setNavActive('lab');
}

function buildEquipmentSheet() {
  const slitSvg = `
    <svg viewBox="0 0 520 160" role="img" aria-label="双缝片放大示意">
      <defs>
        <linearGradient id="slitMetal" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9aa9b0"/><stop offset="1" stop-color="#59676e"/></linearGradient>
        <filter id="slitShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".5"/></filter>
      </defs>
      <rect x="1" y="1" width="518" height="158" rx="12" fill="rgba(3,14,20,0.7)" stroke="rgba(129,191,213,0.15)"/>
      <text x="18" y="28" fill="rgba(204,234,244,0.9)" font-family="Microsoft YaHei, sans-serif" font-size="17.6" font-weight="600">双缝片放大示意（非等比例）</text>
      <g filter="url(#slitShadow)">
        <rect x="30" y="48" width="220" height="34" rx="5" fill="url(#slitMetal)" opacity="0.9"/>
        <rect x="30" y="48" width="220" height="34" rx="5" fill="#0b1418" opacity="0.7"/>
        <rect x="30" y="48" width="220" height="34" rx="5" fill="url(#slitMetal)" opacity="0.85"/>
      </g>
      <rect x="58" y="48" width="12" height="34" fill="#020506"/>
      <rect x="128" y="48" width="12" height="34" fill="#020506"/>
      <text x="74" y="103" fill="#ffc56e" font-family="Bahnschrift, Microsoft YaHei" font-size="16.2">d₁ = 0.250 mm</text>
      <text x="140" y="42" fill="rgba(211,235,243,0.7)" font-family="Microsoft YaHei" font-size="13.5">缝宽 0.035–0.050 mm</text>
      <path d="M58 106h82" stroke="rgba(255,197,110,0.55)" stroke-width="1" stroke-dasharray="3 3"/>
      <path d="M58 101v10M140 101v10" stroke="rgba(255,197,110,0.7)" stroke-width="1"/>
      <path d="M58 96l-4 5l4 5M140 96l4 5l-4 5" fill="none" stroke="rgba(255,197,110,0.7)" stroke-width="1"/>
      <g filter="url(#slitShadow)">
        <rect x="280" y="48" width="210" height="34" rx="5" fill="url(#slitMetal)" opacity="0.9"/>
        <rect x="280" y="48" width="210" height="34" rx="5" fill="#0b1418" opacity="0.7"/>
        <rect x="280" y="48" width="210" height="34" rx="5" fill="url(#slitMetal)" opacity="0.85"/>
      </g>
      <rect x="307" y="48" width="10" height="34" fill="#020506"/>
      <rect x="374" y="48" width="10" height="34" fill="#020506"/>
      <text x="318" y="103" fill="#ffc56e" font-family="Bahnschrift, Microsoft YaHei" font-size="16.2">d₂ = 0.200 mm</text>
      <text x="391" y="42" fill="rgba(211,235,243,0.7)" font-family="Microsoft YaHei" font-size="13.5">缝宽 0.028–0.040 mm</text>
      <path d="M307 128h97" stroke="rgba(255,197,110,0.55)" stroke-width="1" stroke-dasharray="3 3"/>
      <path d="M307 123v10M404 123v10" stroke="rgba(255,197,110,0.7)" stroke-width="1"/>
      <path d="M307 118l-4 5l4 5M404 118l4 5l-4 5" fill="none" stroke="rgba(255,197,110,0.7)" stroke-width="1"/>
      <text x="18" y="148" fill="rgba(127,159,173,0.68)" font-family="Microsoft YaHei" font-size="12.8">备注：双缝间距 d 是两块双缝片的核心参数；0.2 mm 量级在 3D 场景中不可分辨，故用放大示意。</text>
    </svg>`;

  const pathSvg = `
    <svg viewBox="0 0 520 128" role="img" aria-label="J2515 光路结构示意">
      <rect x="1" y="1" width="518" height="126" rx="12" fill="rgba(3,14,20,0.7)" stroke="rgba(129,191,213,0.15)"/>
      <line x1="32" y1="67" x2="490" y2="67" stroke="rgba(125,221,251,0.32)" stroke-width="1" stroke-dasharray="4 5"/>
      <g fill="none" stroke-width="2">
        <circle cx="56" cy="67" r="14" stroke="#ffc56e"/><path d="M56 53v28M56 61v12" stroke="#ffe0a3"/>
        <circle cx="112" cy="67" r="19" stroke="#9edfff"/><path d="M100 50c8 11 8 23 0 34M124 50c-8 11-8 23 0 34" stroke="#9edfff" opacity=".8"/>
        <rect x="168" y="40" width="7" height="54" fill="#5d6d76" stroke="none"/><rect x="171" y="62" width="2" height="9" fill="#021014" stroke="none"/>
        <rect x="215" y="40" width="7" height="54" fill="#5d6d76" stroke="none"/><rect x="217" y="59" width="2" height="5" fill="#021014" stroke="none"/><rect x="217" y="70" width="2" height="5" fill="#021014" stroke="none"/>
        <rect x="252" y="37" width="160" height="60" rx="10" fill="rgba(111,139,151,0.16)" stroke="#7e929b"/>
        <rect x="412" y="39" width="62" height="56" rx="8" fill="rgba(15,23,28,0.88)" stroke="#4f616b"/>
        <circle cx="430" cy="63" r="10" stroke="#a3dff4"/><circle cx="430" cy="63" r="4" fill="#a3dff4" stroke="none"/>
      </g>
      <g fill="rgba(193,224,235,0.78)" font-family="Microsoft YaHei" font-size="12.8" text-anchor="middle">
        <text x="56" y="102">12 V 灯丝</text><text x="112" y="102">f = 50 mm 透镜</text>
        <text x="172" y="102">滤光片 / 单缝</text><text x="219" y="102">双缝</text>
        <text x="336" y="102">遮光管 Φ32 × 600 mm（+接长管 100 mm）</text>
        <text x="444" y="102">屏 / 测量头</text>
      </g>
      <g fill="rgba(255,197,110,0.75)" font-family="Bahnschrift, Microsoft YaHei" font-size="13.5">
        <text x="56" y="47">V</text><text x="172" y="34">0.100 mm</text><text x="213" y="32">d = 0.250 / 0.200 mm</text>
      </g>
    </svg>`;

  const benchSvg = `
    <svg viewBox="0 0 520 120" role="img" aria-label="J2507 光具座示意">
      <rect x="1" y="1" width="518" height="118" rx="12" fill="rgba(3,14,20,0.7)" stroke="rgba(129,191,213,0.15)"/>
      <line x1="32" y1="38" x2="488" y2="38" stroke="#9fe4ff" stroke-width="1.6"/><line x1="32" y1="49" x2="488" y2="49" stroke="#9fe4ff" stroke-width="1.6"/>
      <g stroke="#6e8b99" stroke-width="1.4"><path d="M38 58l-10 31M38 58l10 31M482 58l-10 31M482 58l10 31"/></g>
      <rect x="54" y="58" width="410" height="9" rx="2" fill="rgba(123,184,206,0.2)" stroke="rgba(125,221,251,0.35)"/>
      <rect x="90" y="31" width="35" height="26" rx="4" fill="rgba(177,199,207,0.4)" stroke="#afc8d2"/>
      <rect x="250" y="31" width="35" height="26" rx="4" fill="rgba(177,199,207,0.4)" stroke="#afc8d2"/>
      <rect x="410" y="31" width="35" height="26" rx="4" fill="rgba(177,199,207,0.4)" stroke="#afc8d2"/>
      <g fill="rgba(185,220,233,0.8)" font-family="Microsoft YaHei" font-size="12.8" text-anchor="middle">
        <text x="115" y="95">φ16 mm 双导轨 · 全长 970 mm</text><text x="305" y="95">有效刻度 0–900 mm</text><text x="444" y="95">八字形铸铁支腿</text>
      </g>
      <g fill="rgba(255,197,110,0.8)" font-family="Bahnschrift, Microsoft YaHei" font-size="13.5">
        <text x="54" y="30">0</text><text x="190" y="30">200</text><text x="328" y="30">400</text><text x="460" y="30">600</text>
      </g>
    </svg>`;

  refs.sheetEquipment.innerHTML = `
    <div class="sheet-intro">
      <p>本课件以 <b>J2515 型双缝干涉实验仪</b>、<b>J2507 型光具座</b>与 <b>J1202 型学生电源</b>为原型。三维模型采用 1 个场景单位 = \\(1\\ \\mathrm{m}\\)，重要尺寸按标准与产品资料建模；双缝间距、缝宽等微米级结构用示意图表达，而不是在场景中夸张放大。</p>
      <div class="intro-mark">JY 64-81<br>1:1 比例建模<br>3D 交互</div>
    </div>
    <div class="scale-banner">
      <div class="scale-item"><span>遮光管</span><b>\\(\\Phi 32\\times600\\ \\mathrm{mm}\\)</b></div>
      <div class="scale-item"><span>胶木接长管</span><b>\\(+100\\ \\mathrm{mm}\\ \\to\\ L=700\\ \\mathrm{mm}\\)</b></div>
      <div class="scale-item"><span>J2507 光具座</span><b>全长 \\(970\\ \\mathrm{mm}\\) · 刻度 \\(0\\text{–}900\\ \\mathrm{mm}\\)</b></div>
      <div class="scale-item"><span>J1202 学生电源</span><b>\\(220\\times130\\times90\\ \\mathrm{mm}\\)</b></div>
    </div>
    <div class="equip-grid">
      <article class="equip-card j2515">
        <div class="equip-top">
          <div><div class="equip-model">J2515</div><div class="equip-name">双缝干涉实验仪</div></div>
          <span class="equip-tag">JY 64-81</span>
        </div>
        <p class="equip-desc">由光源及照明系统、双缝座、遮光管、观察系统和测量头组成，测量头可配游标读数机构或螺旋测微读数机构，与 J2507 光具座、J1202 学生电源配套使用。</p>
        <dl class="spec-list">
          <div><dt>光源</dt><dd>\\(12\\ \\mathrm{V}\\)，\\(15\\text{–}24\\ \\mathrm{W}\\) 单丝灯泡，由 J1202 供电</dd></div>
          <div><dt>单缝</dt><dd>缝宽 \\(0.100\\ \\mathrm{mm}\\)（JY 64-81）</dd></div>
          <div><dt>双缝间距</dt><dd>\\(d_1 = 0.250\\pm0.003\\ \\mathrm{mm}\\)（缝宽 \\(0.035\\text{–}0.050\\ \\mathrm{mm}\\)）；\\(d_2 = 0.200\\pm0.003\\ \\mathrm{mm}\\)（缝宽 \\(0.028\\text{–}0.040\\ \\mathrm{mm}\\)）</dd></div>
          <div><dt>双缝到屏</dt><dd>\\(L_1 = 600\\pm2\\ \\mathrm{mm}\\)；加 \\(100\\ \\mathrm{mm}\\) 胶木接长管后 \\(L_2 = 700\\pm2\\ \\mathrm{mm}\\)</dd></div>
          <div><dt>滤色片</dt><dd>JY 64-81：红 \\(660\\pm10\\ \\mathrm{nm}\\)、绿 \\(535\\pm10\\ \\mathrm{nm}\\)；产品资料红片标称 \\(655\\pm10\\ \\mathrm{nm}\\)</dd></div>
          <div><dt>目镜 / 测量</dt><dd>\\(f = 50\\pm1\\ \\mathrm{mm}\\)；滑块 \\(0\\text{–}20\\ \\mathrm{mm}\\)，游标头最小读数 \\(0.02\\ \\mathrm{mm}\\)，螺旋测微头最小读数 \\(0.01\\ \\mathrm{mm}\\)</dd></div>
          <div><dt>测量误差</dt><dd>规定条件下不大于 \\(4\\%\\)</dd></div>
        </dl>
        <div class="equip-diagram">${slitSvg}${pathSvg}</div>
        <div class="equip-video-note">视频中所用红色、蓝色滤光片的平均峰值波长约为 \\(642\\ \\mathrm{nm}\\)、\\(430\\ \\mathrm{nm}\\)。课件按视频样品标定；J2515 标配的红、绿滤色片参数见上表。</div>
        <div class="equip-actions">
          <button type="button" class="mini-btn" data-focus="j2515">在 3D 中查看双缝</button>
          <button type="button" class="mini-btn" data-focus="j2515-head">在 3D 中查看测量头</button>
        </div>
      </article>

      <article class="equip-card j2507">
        <div class="equip-top">
          <div><div class="equip-model">J2507</div><div class="equip-name">光具座</div></div>
          <span class="equip-tag">JY 34-79</span>
        </div>
        <p class="equip-desc">双轨式光具座，为 J2515 提供共轴支撑与毫米/厘米级位置基准。本课件中光具座同时作为测量双缝到屏距离 L 的安装基础。</p>
        <dl class="spec-list">
          <div><dt>导轨</dt><dd>两根 \\(\\phi16\\ \\mathrm{mm}\\)、\\(45^\\circ\\) 冷拉圆钢，表面镀硬铬</dd></div>
          <div><dt>全长 / 刻度</dt><dd>\\(970\\ \\mathrm{mm}\\)；前方金属刻度尺有效刻度 \\(0\\text{–}900\\ \\mathrm{mm}\\)</dd></div>
          <div><dt>支腿</dt><dd>两端八字形铸铁支腿，四只铸铁滑块</dd></div>
          <div><dt>配套透镜</dt><dd>双凸透镜 \\(\\phi30\\ \\mathrm{mm}\\)，\\(f = 50\\ \\mathrm{mm}\\)（本实验照明透镜）</dd></div>
          <div><dt>课件用途</dt><dd>灯丝—单缝、透镜位置的 1:1 建模基准；场景中 \\(900\\ \\mathrm{mm}\\) 刻度可读</dd></div>
        </dl>
        <div class="equip-diagram">${benchSvg}</div>
        <div class="equip-video-note">注意：J2507 的有效刻度为 0–900 mm；J2515 的遮光管与测量头安装后会略伸出导轨端部，这是结构与 \\(L = 700\\ \\mathrm{mm}\\) 要求共同决定的。</div>
        <div class="equip-actions">
          <button type="button" class="mini-btn" data-focus="j2507">在 3D 中查看光具座</button>
        </div>
      </article>

      <article class="equip-card j1202">
        <div class="equip-top">
          <div><div class="equip-model">J1202</div><div class="equip-name">学生电源</div></div>
          <span class="equip-tag">J1202 / J1202-1</span>
        </div>
        <p class="equip-desc">供高中物理分组实验使用的低压交、直流电源，具有过流保护。为 J2515 的 \\(12\\ \\mathrm{V}\\) 灯丝灯泡提供稳定电压。</p>
        <dl class="spec-list">
          <div><dt>尺寸 / 质量</dt><dd>\\(220\\times130\\times90\\ \\mathrm{mm}\\)，约 \\(2.5\\ \\mathrm{kg}\\)</dd></div>
          <div><dt>输出</dt><dd>交流 / 直流 \\(2\\text{–}16\\ \\mathrm{V}\\)，八档（每档 \\(2\\ \\mathrm{V}\\)）；直流 \\(2\\ \\mathrm{A}/3\\ \\mathrm{A}\\)</dd></div>
          <div><dt>保护</dt><dd>过流保护；灯丝冷态电阻小，需从最低档启动</dd></div>
          <div><dt>面板</dt><dd>电压选择旋钮、电源开关、电源/保护指示灯、直流输出红/黑接线柱</dd></div>
          <div><dt>课件操作</dt><dd>可点击 3D 旋钮换挡、点击开关通断；也可在右侧操作台调节</dd></div>
        </dl>
        <div class="equip-diagram">
          <svg viewBox="0 0 520 128" role="img" aria-label="J1202 学生电源面板布局">
            <rect x="1" y="1" width="518" height="126" rx="12" fill="rgba(3,14,20,0.7)" stroke="rgba(129,191,213,0.15)"/>
            <rect x="58" y="23" width="404" height="82" rx="7" fill="#d9d3c2" stroke="#817d70"/>
            <text x="85" y="49" fill="#1b1b17" font-family="Microsoft YaHei" font-size="20.2" font-weight="700">J1202 学生电源</text>
            <text x="85" y="65" fill="rgba(36,35,28,0.66)" font-family="Microsoft YaHei" font-size="12.2">直流输出 · 2–16 V 分八档</text>
            <circle cx="300" cy="65" r="25" fill="#232322" stroke="#8c8a7e" stroke-width="3"/>
            <circle cx="300" cy="65" r="9" fill="#4a4a46"/>
            <path d="M300 43l3 15" stroke="#f2eee0" stroke-width="3" stroke-linecap="round"/>
            <circle cx="153" cy="52" r="4" fill="#39b968"/><circle cx="153" cy="83" r="4" fill="#bc3328"/>
            <rect x="411" y="53" width="9" height="27" rx="3" fill="#262522"/>
            <rect x="116" y="83" width="12" height="22" rx="3" fill="#3a201d"/><rect x="103" y="76" width="38" height="12" rx="4" fill="rgba(32,31,26,0.25)"/>
            <text x="190" y="44" fill="rgba(51,49,41,0.8)" font-family="Bahnschrift, Microsoft YaHei" font-size="12.2">2</text>
            <text x="238" y="43" fill="rgba(51,49,41,0.8)" font-family="Bahnschrift, Microsoft YaHei" font-size="12.2">8</text>
            <text x="353" y="43" fill="rgba(51,49,41,0.8)" font-family="Bahnschrift, Microsoft YaHei" font-size="12.2">16</text>
            <circle cx="454" cy="66" r="9" fill="#a72c24"/><circle cx="480" cy="66" r="9" fill="#161616"/>
            <text x="447" y="94" fill="rgba(39,38,31,0.7)" font-family="Microsoft YaHei" font-size="11">直流输出</text>
            <path d="M58 106h404" stroke="rgba(129,191,213,0.22)" stroke-width="1"/>
            <text x="20" y="120" fill="rgba(127,159,173,0.65)" font-family="Microsoft YaHei" font-size="12.2">面板示意：中央为电压选择旋钮，左侧为指示灯/开关，右侧为直流输出接线柱。</text>
          </svg>
        </div>
        <div class="equip-video-note">视频中电源置于光具座左侧；J1202 型与 J1202-1 型均与 J2515 配套。首次闭合开关前，务必把电压旋钮放在最低档。<br><span style="opacity:.78">标准口径：JY 18-85《学生电源》中 J1202 为 \\(2\\text{–}14\\ \\mathrm{V}\\) 七档，J1202-1 为 \\(2\\text{–}16\\ \\mathrm{V}\\) 八档；本课件按 J1202-1 的 \\(2\\text{–}16\\ \\mathrm{V}\\) 规格建模。外形尺寸不同资料分别约 \\(200\\times140\\times90\\ \\mathrm{mm}\\) 与 \\(220\\times130\\times90\\ \\mathrm{mm}\\)，本模型取产品资料的 \\(220\\times130\\times90\\ \\mathrm{mm}\\)。</span></div>
        <div class="equip-actions">
          <button type="button" class="mini-btn" data-focus="j1202">在 3D 中查看学生电源</button>
        </div>
      </article>
    </div>
    <div class="equip-links">
      <span>参数核对与参考：</span>
      <a href="https://zhuanlan.zhihu.com/p/1898380252826304803" target="_blank" rel="noopener">教学实验文章《利用双缝干涉测定光波的波长》</a>
      <a href="https://www.caigou.com.cn/news/2011061919.shtml" target="_blank" rel="noopener">JY 64-81 标准</a>
      <a href="http://www.bjhadkj.com/bjhadkj-Products-24409403/" target="_blank" rel="noopener">J2515 产品资料</a>
      <a href="https://aipub.cn/BDm76" target="_blank" rel="noopener">J2507 光具座（物理实验 1985）</a>
      <a href="http://www.yangtek.com/html/pro447.htm" target="_blank" rel="noopener">J1202 学生电源</a>
      <a href="https://www.caigou.com.cn/news/201106261.shtml" target="_blank" rel="noopener">JY 18-85 学生电源标准</a>
      <a href="http://www.shljkj.com/Product_2057221597.html" target="_blank" rel="noopener">JY/T 0361-1999 高中学生电源</a>
    </div>
  `;
  typesetMath(refs.sheetEquipment);
}

function fmtDataValue(v, digits) {
  return (v === null || v === undefined || Number.isNaN(v)) ? '<span class="empty">—</span>' : fmt(v, digits);
}

function rowCells(row, digitsA, digitsDx, digitsLam) {
  const cells = [];
  // this function is intentionally unused; kept for clarity of data rows
  return cells;
}

function renderDataSheet() {
  const ds = currentDataset();
  const recKeys = ['red_025', 'red_020', 'blue_025', 'blue_020'];
  const completeCount = recKeys.filter(k => ds[k]?.complete).length;
  const measuredL = state.measuredL !== null && state.measuredL !== undefined && Number.isFinite(Number(state.measuredL))
    ? Number(state.measuredL) : null;
  const lForSheet = measuredL !== null ? measuredL : state.L;
  const lMeasureLine = measuredL !== null
    ? `本次用 1 m 毫米直尺测得 \\(L = ${fmt(measuredL, 1)}\\ \\mathrm{mm}\\)。`
    : '本次尚未完成 L 的毫米直尺测量，下表暂按接长管决定的 \\(L\\) 名义值显示。';
  let maxDeviation = null;
  for (const [color, refAvg] of [['red', VIDEO_TABLE.redAverage], ['blue', VIDEO_TABLE.blueAverage]]) {
    const avg = ds[`${color}Average`];
    if (avg !== null) {
      const dev = Math.abs((avg - refAvg) / refAvg * 100);
      maxDeviation = maxDeviation === null ? dev : Math.max(maxDeviation, dev);
    }
  }
  const metric = (cls, label, valueHtml, sub, empty = false) => `
    <div class="metric-card ${cls} ${empty ? 'is-empty' : ''}">
      <span>${label}</span>
      <b>${valueHtml}</b>
      <small>${sub}</small>
    </div>`;

  const redAvg = ds.redAverage;
  const blueAvg = ds.blueAverage;

  const tableRow = (label, values, className = '', digits = 2) => `
    <tr class="${className}">
      <td class="row-label">${label}</td>
      ${values.map(v => `<td>${fmtDataValue(v, digits)}</td>`).join('')}
    </tr>`;

  const ownRows = [
    tableRow('测量头读数 \\(a_1 / \\mathrm{mm}\\)', recKeys.map(k => ds[k].a1), '', 2),
    tableRow('测量头读数 \\(a_n / \\mathrm{mm}\\)', recKeys.map(k => ds[k].an), '', 2),
    tableRow('相邻亮纹间距 \\(\\Delta x / \\mathrm{mm}\\)', recKeys.map(k => ds[k].deltaX), '', 2),
    tableRow('双缝间距 \\(d / \\mathrm{mm}\\)', recKeys.map(k => ds[k].d), '', 3),
    tableRow('双缝到屏距离 \\(L / \\mathrm{mm}\\)', recKeys.map(k => ds[k].L), '', 0),
    tableRow('波长 \\(\\lambda / \\mathrm{nm}\\)', recKeys.map(k => ds[k].lambda), 'emphasis', 1)
  ].join('');

  const avgRow = `<tr class="average">
      <td class="row-label">峰值波长平均值 \\(\\bar{\\lambda} / \\mathrm{nm}\\)</td>
      <td colspan="2">${fmtDataValue(redAvg, 1)}</td>
      <td colspan="2">${fmtDataValue(blueAvg, 1)}</td>
    </tr>`;

  const videoRows = [
    tableRow('测量头读数 \\(a_1 / \\mathrm{mm}\\)', [VIDEO_TABLE.red[0].a1, VIDEO_TABLE.red[1].a1, VIDEO_TABLE.blue[0].a1, VIDEO_TABLE.blue[1].a1], '', 2),
    tableRow('测量头读数 \\(a_n / \\mathrm{mm}\\)', [VIDEO_TABLE.red[0].an, VIDEO_TABLE.red[1].an, VIDEO_TABLE.blue[0].an, VIDEO_TABLE.blue[1].an], '', 2),
    tableRow('相邻亮纹间距 \\(\\Delta x / \\mathrm{mm}\\)', [VIDEO_TABLE.red[0].dx, VIDEO_TABLE.red[1].dx, VIDEO_TABLE.blue[0].dx, VIDEO_TABLE.blue[1].dx], '', 2),
    tableRow('双缝到屏距离 \\(L / \\mathrm{mm}\\)', [700, 700, 700, 700], '', 0),
    tableRow('波长 \\(\\lambda / \\mathrm{nm}\\)', [VIDEO_TABLE.red[0].lambda, VIDEO_TABLE.red[1].lambda, VIDEO_TABLE.blue[0].lambda, VIDEO_TABLE.blue[1].lambda], 'emphasis', 0)
  ].join('');
  const videoAvgRow = `<tr class="average">
      <td class="row-label">波长平均值 \\(\\bar{\\lambda} / \\mathrm{nm}\\)</td>
      <td colspan="2">${VIDEO_TABLE.redAverage}</td>
      <td colspan="2">${VIDEO_TABLE.blueAverage}</td>
    </tr>`;

  const hasAny = completeCount > 0;
  let emptyBanner = '';
  if (!hasAny) {
    emptyBanner = `<div class="data-empty"><b>还没有可用的测量数据</b>请先在实验步骤 05、06 中，用测量头记录 \\(a_1\\) 与 \\(a_n\\)（每组取第 1 条和第 4 条亮纹）。</div>`;
  } else if (!ds.allComplete) {
    emptyBanner = `<div class="data-empty"><b>还差 ${4 - completeCount} 组数据</b>完成红光、蓝光的 \\(d = 0.250\\ \\mathrm{mm}\\) 与 \\(d = 0.200\\ \\mathrm{mm}\\) 四组测量后，平均值与结论会自动生成。</div>`;
  }

  const calcLines = [];
  for (const key of recKeys) {
    const meta = RECORD_META[key];
    const row = ds[key];
    if (!row.complete) {
      calcLines.push(`<div class="calc-line"><span class="calc-key">${meta.label}</span><span>尚未完成</span></div>`);
    } else {
      const dx4 = row.deltaX.toFixed(4);
      calcLines.push(`<div class="calc-line"><span class="calc-key">${meta.label}</span><span class="calc-math">\\[\\Delta x = \\dfrac{a_n-a_1}{n-1} = \\dfrac{${row.an.toFixed(2)}-${row.a1.toFixed(2)}}{3}\\ \\mathrm{mm} \\approx ${dx4}\\ \\mathrm{mm}\\]\\[\\lambda = \\dfrac{d\\,\\Delta x}{L}\\times10^6 = \\dfrac{${row.d.toFixed(3)}\\times${dx4}}{${fmt(row.L, 0)}}\\times10^6 \\approx ${fmt(row.lambda, 1)}\\ \\mathrm{nm}\\]</span></div>`);
    }
  }

  let conclusion = '';
  if (ds.allComplete) {
    const redDev = ((redAvg - VIDEO_TABLE.redAverage) / VIDEO_TABLE.redAverage * 100);
    const blueDev = ((blueAvg - VIDEO_TABLE.blueAverage) / VIDEO_TABLE.blueAverage * 100);
    conclusion = `<b>结论：</b>红光滤光片峰值波长的实验平均值为 \\(${fmt(redAvg, 1)}\\ \\mathrm{nm}\\)，蓝光为 \\(${fmt(blueAvg, 1)}\\ \\mathrm{nm}\\)。与视频样本均值（\\(642\\ \\mathrm{nm}\\)、\\(430\\ \\mathrm{nm}\\)）分别相差 \\(${redDev >= 0 ? '+' : ''}${redDev.toFixed(2)}\\%\\) 与 \\(${blueDev >= 0 ? '+' : ''}${blueDev.toFixed(2)}\\%\\)。同一滤光片用两块不同双缝测得的结果在测量误差范围内一致，说明 \\(\\lambda = \\frac{d\\,\\Delta x}{L}\\) 在该实验条件下成立。`;
  } else {
    conclusion = '四组数据尚未完成，暂时不能生成最终结论。';
  }

  const allDone = ds.allComplete;
  refs.sheetData.innerHTML = `
    <div class="data-hero">
      <p>下表按“第 1 条与第 4 条亮纹（\\(n = 4\\)，间隔数 \\(3\\)）”的取样协议自动计算。中间量以全精度参与计算，表中读数与平均值显示到刻度精度，公式行中的 \\(\\Delta x\\) 保留四位小数；波长换算为 \\(\\mathrm{nm}\\)。${lMeasureLine}请与视频记录的四组原始数据对照。</p>
      <div class="data-badge">取样协议<b>\\(n = 4\\) · \\(L = ${fmt(lForSheet, 1)}\\ \\mathrm{mm}\\)</b></div>
    </div>
    <div class="metric-cards">
      ${metric('red', '红光平均值', redAvg === null ? '—' : `\\(${fmt(redAvg, 1)}\\ \\mathrm{nm}\\)`, '视频实录均值 \\(642\\ \\mathrm{nm}\\) · \\(\\pm10\\ \\mathrm{nm}\\) 色片容差', redAvg === null)}
      ${metric('blue', '蓝光平均值', blueAvg === null ? '—' : `\\(${fmt(blueAvg, 1)}\\ \\mathrm{nm}\\)`, '视频实录均值 \\(430\\ \\mathrm{nm}\\) · 视频样品色片', blueAvg === null)}
      ${metric('green', '数据完整度', `\\(${completeCount}/4\\)`, '红光两组 + 蓝光两组', false)}
      ${metric('amber', '与视频均值偏差', maxDeviation === null ? '—' : `\\(${maxDeviation.toFixed(2)}\\%\\)`, '取红光、蓝光相对偏差的较大值', maxDeviation === null)}
    </div>
    ${emptyBanner}
    <section class="data-card">
      <h3>本次实验数据 <small>测量头读数：游标 \\(0.02\\ \\mathrm{mm}\\) / 螺旋测微 \\(0.01\\ \\mathrm{mm}\\)</small></h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th rowspan="2" class="row-label">项目</th>
              <th colspan="2" class="group-red">红光（视频样品 \\(\\lambda \\approx 642\\ \\mathrm{nm}\\)）</th>
              <th colspan="2" class="group-blue">蓝光（视频样品 \\(\\lambda \\approx 430\\ \\mathrm{nm}\\)）</th>
            </tr>
            <tr><th>\\(d = 0.250\\ \\mathrm{mm}\\)</th><th>\\(d = 0.200\\ \\mathrm{mm}\\)</th><th>\\(d = 0.250\\ \\mathrm{mm}\\)</th><th>\\(d = 0.200\\ \\mathrm{mm}\\)</th></tr>
          </thead>
          <tbody>${ownRows}${avgRow}</tbody>
        </table>
      </div>
      <div class="data-calc-list">${calcLines.join('')}</div>
    </section>

    <div class="data-tables">
      <section class="data-card">
        <h3>视频 4 测量实录 <small>录像中原始读数与计算</small></h3>
        <div class="table-wrap video-table">
          <table class="data-table">
            <thead>
              <tr>
                <th rowspan="2" class="row-label">项目</th>
                <th colspan="2" class="group-red">红光</th>
                <th colspan="2" class="group-blue">蓝光</th>
              </tr>
              <tr><th>\\(d = 0.250\\ \\mathrm{mm}\\)</th><th>\\(d = 0.200\\ \\mathrm{mm}\\)</th><th>\\(d = 0.250\\ \\mathrm{mm}\\)</th><th>\\(d = 0.200\\ \\mathrm{mm}\\)</th></tr>
            </thead>
            <tbody>
              <tr><td class="row-label">双缝间距 \\(d / \\mathrm{mm}\\)</td><td>0.250</td><td>0.200</td><td>0.250</td><td>0.200</td></tr>
              ${videoRows}
              ${videoAvgRow}
            </tbody>
          </table>
        </div>
        <div class="sec-note" style="margin-top:8px">视频中红光的两次结果 \\(632\\ \\mathrm{nm}\\)、\\(651\\ \\mathrm{nm}\\) 的平均值为 \\(642\\ \\mathrm{nm}\\)；蓝光的 \\(425\\ \\mathrm{nm}\\)、\\(434\\ \\mathrm{nm}\\) 的平均值为 \\(430\\ \\mathrm{nm}\\)。两次测量并不完全相同，体现了读数、条纹对准等偶然误差；取平均可减小这类误差。本课件的仿真读数以样品平均峰值波长（\\(642\\ \\mathrm{nm}\\)、\\(430\\ \\mathrm{nm}\\)）标定，因此单组读数与视频单次读数会有细小差别；视频原始数据保留在上表供对照。</div>
      </section>

      <section class="data-card">
        <h3>公式与误差分析</h3>
        <div class="data-formula-grid">
          <div class="formula-card"><span>相邻亮纹间距</span><div class="formula">\\[\\Delta x = \\dfrac{a_n-a_1}{n-1}\\]<small>\\(n = 4\\)，\\(n - 1 = 3\\)</small></div></div>
          <div class="formula-card"><span>双缝干涉波长</span><div class="formula">\\[\\lambda = \\dfrac{d\\,\\Delta x}{L}\\]<small>\\(d\\)、\\(\\Delta x\\)、\\(L\\) 单位统一为 \\(\\mathrm{mm}\\)</small></div></div>
          <div class="formula-card"><span>多次测量取平均</span><div class="formula">\\[\\bar{\\lambda} = \\dfrac{\\lambda_1+\\lambda_2}{2}\\]<small>减小偶然误差</small></div></div>
        </div>
        <ul class="extra-notes" style="margin-top:11px">
          <li><b>读数误差：</b>测量头游标分度值 \\(0.02\\ \\mathrm{mm}\\) 或螺旋测微分度值 \\(0.01\\ \\mathrm{mm}\\)，必须把中心刻线对准亮纹中心后再读数。</li>
          <li><b>条纹倾斜 / 不清晰：</b>单缝与双缝不平行、调焦不准或共轴偏差都会使条纹模糊，从而增大对准误差。</li>
          <li><b>结构误差：</b>\\(L\\) 的定位（接长管、测量头是否装到底）、双缝间距 \\(d\\) 的制造公差（\\(\\pm0.003\\ \\mathrm{mm}\\)）。</li>
          <li><b>光谱因素：</b>滤光片并非严格单色光；红光、蓝光“峰值波长”应理解为滤光片透射带的中心波长。</li>
          <li><b>数据处理：</b>只改变 \\(d\\) 或 \\(L\\) 中的一项时，可以用 \\(\\Delta x\\) 与 \\(\\lambda\\) 的关系做对比；不能把两次测量的 \\(\\Delta x\\) 直接平均而不考虑 \\(d\\)、\\(L\\) 的变化。</li>
        </ul>
      </section>
    </div>

    <section class="data-card">
      <h3>实验结论 <small>写入后可作为实验报告结果</small></h3>
      <div class="data-note" id="conclusionText">${conclusion}</div>
      <div class="data-actions">
        <button type="button" class="mini-btn" data-action="export-csv">导出 CSV</button>
        <button type="button" class="mini-btn ${state.flags.conclusionAccepted ? 'success is-on' : 'amber'}" data-action="conclude" ${allDone ? '' : 'disabled'}>${state.flags.conclusionAccepted ? '结论已写入 ✓' : '核对并写入结论'}</button>
        <button type="button" class="mini-btn danger" data-action="clear-data">清空本次数据</button>
        <span class="data-status">${state.flags.conclusionAccepted ? '已写入数据处理结果' : allDone ? '四组数据已齐全，待写入结论' : '完成四组测量后可写入结论'}</span>
        <a class="step-video" href="${VIDEO_HREF}" target="_blank" rel="noopener">打开配套演示视频</a>
      </div>
    </section>
  `;
  typesetMath(refs.sheetData);
}

function renderNotesSheet() {
  const allCorrect = quizAllCorrect();
  const correctCount = quizCorrectCount();
  const submitted = !!state.quiz.submitted;
  refs.sheetNotes.innerHTML = `
    <div class="notes-grid">
      <div>
        <section class="note-card">
          <h3>视频 4 · 四条注意事项</h3>
          <div class="video-notes">
            <div class="video-note"><span class="num">1</span><p>放置单缝和双缝时，必须使缝平行。</p></div>
            <div class="video-note"><span class="num">2</span><p>要保证光源、透镜、滤光片、单缝、双缝和光屏的中心在同一条轴线上。</p></div>
            <div class="video-note"><span class="num">3</span><p>测量头的中心刻线要对着亮（或暗）纹的中心。</p></div>
            <div class="video-note"><span class="num">4</span><p>要多测几条亮纹（或暗纹）中心间的距离，再求 \\(\\Delta x\\)。</p></div>
          </div>
          <h3 style="margin-top:14px">J2515 说明书补充提醒</h3>
          <ul class="extra-notes">
            <li>接长管、双缝座、测量头安装时要装到底，使定位阶梯紧密接触，否则 \\(L\\) 会变大，影响测量结果。</li>
            <li>单缝管上的拨杆用于使单缝绕光轴转动，直到单缝与双缝平行、条纹最清晰。</li>
            <li>目镜调焦时，先使分划板刻线清晰，再让干涉条纹清晰；测量头要沿圆周拧动外环、绕光轴转动，使分划线与条纹平行。</li>
            <li>不要用手触摸滤色片、单缝和双缝的光学面；有灰尘时用擦镜纸或干净软布轻擦。</li>
            <li>测量完成后，先取下滤光片、遮光管等器材，再整理光具座；不要随意拆卸仪器出厂已调好的部分。</li>
          </ul>
          <div class="video-link-card">
            <div><b>配套演示视频</b><span>用双缝干涉测量光的波长（视频 4）</span></div>
            <a href="${VIDEO_HREF}" target="_blank" rel="noopener">播放视频 ↗</a>
          </div>
          <div class="video-map">
            <h3>视频内容对照</h3>
            <div class="video-map-grid">
              <div class="video-map-row"><time>原理</time><span>单缝、双缝、相干光、光程差与 \\(\\lambda\\) 的推导</span></div>
              <div class="video-map-row"><time>器材</time><span>J2515、J2507、J1202 与实验步骤总览</span></div>
              <div class="video-map-row"><time>安装</time><span>支架环、遮光管、接长管、双缝、单缝、观察系统</span></div>
              <div class="video-map-row"><time>调光</time><span>光源、透镜、共轴、单缝与双缝平行</span></div>
              <div class="video-map-row"><time>观察</time><span>白光彩色条纹 → 红色滤光片 → 换上测量头</span></div>
              <div class="video-map-row"><time>测量</time><span>红光、蓝光 × 两块双缝；游标 / 螺旋测微读数与数据表</span></div>
              <div class="video-map-row"><time>结果</time><span>\\(\\bar{\\lambda}\\) 的平均值：红光约 \\(642\\ \\mathrm{nm}\\)，蓝光约 \\(430\\ \\mathrm{nm}\\)</span></div>
              <div class="video-map-row"><time>注意</time><span>单/双缝平行、共轴、中心刻线对准、多测求平均</span></div>
            </div>
          </div>
        </section>
      </div>

      <div>
        <section class="quiz-card">
          <div class="quiz-head">
            <h3>自测 · 双缝干涉测波长</h3>
            <span>共 ${QUIZ.length} 题 · 全部答对即完成</span>
          </div>
          <div id="quizBody">
            ${QUIZ.map((q, qi) => {
              const selected = state.quiz.answers[qi];
              const correct = submitted && selected === q.answer;
              const wrong = submitted && selected !== undefined && selected !== q.answer;
              return `<div class="quiz-question" data-quiz-question="${qi}">
                <h4><em>Q${qi + 1}</em>${q.q}</h4>
                <div class="quiz-options">
                  ${q.options.map((opt, oi) => {
                    const isSel = selected === oi;
                    const showCorrect = submitted && oi === q.answer;
                    const showWrong = submitted && isSel && oi !== q.answer;
                    return `<button type="button" class="quiz-option ${isSel ? 'is-selected' : ''} ${showCorrect ? 'is-correct' : ''} ${showWrong ? 'is-wrong' : ''}"
                      data-quiz-q="${qi}" data-quiz-o="${oi}"><span class="letter">${String.fromCharCode(65 + oi)}</span><span>${opt}</span></button>`;
                  }).join('')}
                </div>
                <div class="quiz-explain" ${submitted ? '' : 'hidden'}>${submitted ? `<b>解析：</b>${q.explain}` : ''}</div>
              </div>`;
            }).join('')}
          </div>
          <div class="quiz-actions">
            <button type="button" class="footer-btn primary" id="quizSubmit">提交答案</button>
            <span class="quiz-result ${submitted ? (allCorrect ? 'is-ok' : 'is-bad') : ''}" id="quizResult">${submitted ? (allCorrect ? `全部答对！(5 / 5)` : `答对 ${correctCount} / ${QUIZ.length} 题，请订正后再提交。`) : '选择每题的选项后提交答案。'}</span>
          </div>
        </section>
        <section class="note-card" style="margin-top:12px">
          <h3>数据记录与分析提示</h3>
          <ul class="extra-notes">
            <li>本实验用测量头取第 1 条与第 4 条亮纹，\\(n = 4\\)，\\(\\Delta x = \\frac{a_n-a_1}{3}\\)；如果想更稳妥，可以取更多条亮纹，以增大作为除数的间隔数，从而减小读数误差的相对影响。</li>
            <li>同一滤光片分别用 \\(d = 0.250\\ \\mathrm{mm}\\) 和 \\(0.200\\ \\mathrm{mm}\\) 两块双缝测量，得到的波长应接近，但不要求逐位相同。</li>
            <li>如果测得结果与参考值相差较大，优先检查四项：单/双缝是否平行、是否共轴、\\(L\\) 是否按 \\(700\\ \\mathrm{mm}\\) 记录、读数是否取了条纹中心。</li>
            <li>视频中的红、蓝滤光片按样品实测中心波长（约 \\(642\\ \\mathrm{nm}\\)、\\(430\\ \\mathrm{nm}\\)）标定；这与 J2515 标配红、绿滤色片的标称值不同。</li>
          </ul>
        </section>
      </div>
    </div>
  `;
  typesetMath(refs.sheetNotes);
}

function updateQuizDom() {
  if (currentSheet !== 'notes' || !refs.sheetNotes) return;
  const submitted = !!state.quiz.submitted;
  const allCorrect = quizAllCorrect();
  for (const questionEl of $$('.quiz-question', refs.sheetNotes)) {
    const qi = Number(questionEl.dataset.quizQuestion);
    const q = QUIZ[qi];
    const selected = state.quiz.answers[qi];
    for (const optionEl of $$('.quiz-option', questionEl)) {
      const oi = Number(optionEl.dataset.quizO);
      const isSel = selected === oi;
      optionEl.classList.toggle('is-selected', isSel);
      optionEl.classList.toggle('is-correct', submitted && oi === q.answer);
      optionEl.classList.toggle('is-wrong', submitted && isSel && oi !== q.answer);
    }
    const explain = $('.quiz-explain', questionEl);
    if (explain) {
      explain.hidden = !submitted;
      explain.innerHTML = submitted ? `<b>解析：</b>${q.explain}` : '';
    }
  }
  typesetMath(refs.sheetNotes);
  const result = $('#quizResult', refs.sheetNotes);
  if (result) {
    result.className = `quiz-result ${submitted ? (allCorrect ? 'is-ok' : 'is-bad') : ''}`;
    result.textContent = submitted
      ? (allCorrect ? '全部答对！(5 / 5)' : `答对 ${quizCorrectCount()} / ${QUIZ.length} 题，请订正后再提交。`)
      : '选择每题的选项后提交答案。';
  }
}

function submitQuiz() {
  let unanswered = 0;
  for (let i = 0; i < QUIZ.length; i++) if (state.quiz.answers[i] === undefined) unanswered++;
  if (unanswered > 0) {
    toast(`还有 ${unanswered} 题未作答，请先完成全部 ${QUIZ.length} 题。`, 'warn');
    return;
  }
  state.quiz.submitted = true;
  refresh();
  if (quizAllCorrect()) {
    toast('自测全部答对，实验步骤 08 完成。', 'success', 2600);
  } else {
    toast(`答对 ${quizCorrectCount()} / ${QUIZ.length} 题，请查看解析后订正。`, 'warn', 2600);
  }
}

// ---------------------------------------------------------------------------
// 数据操作
// ---------------------------------------------------------------------------
function exportCSV() {
  const ds = currentDataset();
  const recKeys = ['red_025', 'red_020', 'blue_025', 'blue_020'];
  const lines = [];
  const esc = v => `"${String(v).replaceAll('"', '""')}"`;
  lines.push(['用双缝干涉测量光的波长（J2515 / J2507 / J1202）'].map(esc).join(','));
  lines.push(['本次实验数据'].map(esc).join(','));
  lines.push(['项目', '红光 d=0.250mm', '红光 d=0.200mm', '蓝光 d=0.250mm', '蓝光 d=0.200mm'].map(esc).join(','));
  const rows = [
    ['测量头读数 a1/mm', ...recKeys.map(k => ds[k].a1)],
    ['测量头读数 an/mm', ...recKeys.map(k => ds[k].an)],
    ['相邻亮纹间距 Δx/mm', ...recKeys.map(k => ds[k].deltaX)],
    ['双缝间距 d/mm', ...recKeys.map(k => ds[k].d)],
    ['双缝到屏距离 L/mm', ...recKeys.map(k => ds[k].L)],
    ['波长 λ/nm', ...recKeys.map(k => ds[k].lambda)]
  ];
  for (const row of rows) lines.push(row.map(v => v === null || v === undefined ? '' : esc(v)).join(','));
  lines.push(['波长平均值/nm', ds.redAverage ?? '', '', ds.blueAverage ?? '', ''].map(esc).join(','));
  lines.push('');
  lines.push(['视频 4 测量实录'].map(esc).join(','));
  lines.push(['项目', '红光 d=0.250mm', '红光 d=0.200mm', '蓝光 d=0.250mm', '蓝光 d=0.200mm'].map(esc).join(','));
  lines.push(['测量头读数 a1/mm', 6.98, 8.24, 8.42, 9.60].map(esc).join(','));
  lines.push(['测量头读数 an/mm', 12.30, 15.08, 11.98, 14.16].map(esc).join(','));
  lines.push(['相邻亮纹间距 Δx/mm', 1.77, 2.28, 1.19, 1.52].map(esc).join(','));
  lines.push(['波长 λ/nm', 632, 651, 425, 434].map(esc).join(','));
  lines.push(['波长平均值/nm', 642, '', 430, ''].map(esc).join(','));
  const csv = '\ufeff' + lines.join('\r\n') + '\r\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '双缝干涉实验数据.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('CSV 数据表已导出。', 'success', 1800);
}

function concludeExperiment() {
  const ds = currentDataset();
  if (!ds.allComplete) {
    toast('请先完成红光、蓝光共四组测量数据。', 'warn');
    return;
  }
  state.flags.conclusionAccepted = true;
  refresh();
  toast(`结论已写入：红光 \\(${fmt(ds.redAverage, 1)}\\ \\mathrm{nm}\\)，蓝光 \\(${fmt(ds.blueAverage, 1)}\\ \\mathrm{nm}\\)。`, 'success', 3200);
}

function clearAllRecords() {
  state.records = emptyRecords();
  state.flags.conclusionAccepted = false;
  if (state.mode === 'guided' && state.step >= 5) {
    state.step = 5;
    state.maxStep = Math.max(state.maxStep, 5);
    lastGuideComplete = false;
    renderStepCard();
    applySectionOpenForStep();
    applyStepView(5);
  }
  refresh();
  toast('本次测量数据已清空，可以重新测量。', 'info', 2400);
}

// ---------------------------------------------------------------------------
// 确认弹窗
// ---------------------------------------------------------------------------
let confirmCallback = null;
function askConfirm({ title, text, okLabel = '确定', onOk = null }) {
  $('#confirmTitle').textContent = title;
  $('#confirmText').textContent = text;
  const okBtn = $('[data-confirm-ok]', refs.confirmRoot);
  okBtn.textContent = okLabel;
  confirmCallback = onOk;
  refs.confirmRoot.hidden = false;
}
function closeConfirm() {
  refs.confirmRoot.hidden = true;
  confirmCallback = null;
}
function acceptConfirm() {
  const cb = confirmCallback;
  closeConfirm();
  if (cb) cb();
}

// ---------------------------------------------------------------------------
// 事件绑定
// ---------------------------------------------------------------------------
function handleAction(action) {
  if (action === 'open-principle') openSheet('principle');
  else if (action === 'open-equipment') openSheet('equipment');
  else if (action === 'open-data') openSheet('data');
  else if (action === 'open-notes') openSheet('notes');
  else if (action === 'view-lever') { applyView('lever'); }
  else if (action === 'view-slit') { enterSlitView(); }
  else if (action === 'snap-ruler') { snapLengthRuler(); }
  else if (action === 'quick-assemble') { ensureFreeReady(); applyView('overview'); }
  else if (action === 'export-csv') exportCSV();
  else if (action === 'conclude') concludeExperiment();
  else if (action === 'clear-data') {
    askConfirm({
      title: '清空本次数据？',
      text: '四组测量读数与实验结论都会被清除，器材安装状态保持。',
      okLabel: '清空数据',
      onOk: clearAllRecords
    });
  }
}

function resetCameraPad() {
  for (const reset of cameraStickResetters) {
    try { reset(); } catch (err) {}
  }
  if (scene && scene.clearCameraInput) scene.clearCameraInput();
}

function setupCameraPad() {
  cameraStickResetters = [];
  for (const el of $$('[data-camera-stick]')) {
    const kind = el.dataset.cameraStick;
    const knob = $('.camera-stick-knob', el);
    let activeId = null;
    const update = (ev) => {
      const rect = el.getBoundingClientRect();
      const r = Math.max(1, rect.width / 2);
      let dx = (ev.clientX - (rect.left + rect.width / 2)) / r;
      let dy = (ev.clientY - (rect.top + rect.height / 2)) / r;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      const max = Math.max(6, rect.width * 0.28);
      if (knob) knob.style.transform = `translate(calc(-50% + ${(dx * max).toFixed(1)}px), calc(-50% + ${(dy * max).toFixed(1)}px))`;
      if (scene && scene.setCameraInput) scene.setCameraInput(kind, dx, -dy);
    };
    const reset = () => {
      if (activeId !== null) {
        try { el.releasePointerCapture?.(activeId); } catch (err) {}
        activeId = null;
      }
      el.classList.remove('is-active');
      if (knob) knob.style.transform = '';
      if (scene && scene.setCameraInput) scene.setCameraInput(kind, 0, 0);
    };
    el.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (activeId !== null) return;
      ev.preventDefault();
      ev.stopPropagation();
      activeId = ev.pointerId;
      try { el.setPointerCapture?.(ev.pointerId); } catch (err) {}
      el.classList.add('is-active');
      update(ev);
    });
    el.addEventListener('pointermove', (ev) => {
      if (activeId === null || ev.pointerId !== activeId) return;
      ev.preventDefault();
      update(ev);
    });
    const end = (ev) => {
      if (activeId === null || (ev && ev.pointerId !== activeId)) return;
      activeId = null;
      el.classList.remove('is-active');
      if (knob) knob.style.transform = '';
      if (scene && scene.setCameraInput) scene.setCameraInput(kind, 0, 0);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    // 指针拖出摇杆或浏览器在元素外抬起时也要可靠停止
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
    cameraStickResetters.push(reset);
  }
  // 视角步进按钮：转动、平移、缩放、回正
  const camera = $('#touchCamera');
  if (camera) {
    camera.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-camera-step]');
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const action = btn.dataset.cameraStep;
      if (!scene) return;
      if (action === 'orbit-left') scene.nudgeCameraOrbit(8, 0);
      else if (action === 'orbit-right') scene.nudgeCameraOrbit(-8, 0);
      else if (action === 'pan-left') scene.nudgeCameraPan(-1, 0);
      else if (action === 'pan-right') scene.nudgeCameraPan(1, 0);
      else if (action === 'pan-up') scene.nudgeCameraPan(0, 1);
      else if (action === 'pan-down') scene.nudgeCameraPan(0, -1);
      else if (action === 'zoom-in') scene.zoomCamera(0.86);
      else if (action === 'zoom-out') scene.zoomCamera(1.16);
      else if (action === 'reset') applyView('overview');
    });
  }
  const toggle = $('#touchCameraToggle');
  if (toggle && camera) {
    toggle.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const collapsed = camera.classList.toggle('is-collapsed');
      toggle.textContent = collapsed ? '展开' : '收起';
      toggle.setAttribute('aria-expanded', String(!collapsed));
      if (collapsed) resetCameraPad();
    });
  }
  window.addEventListener('blur', resetCameraPad);
}

function bindEvents() {
  setupCameraPad();
  // 头部导航
  for (const btn of $$('.nav-btn')) {
    btn.addEventListener('click', () => {
      const sheet = btn.dataset.sheet;
      if (sheet === 'lab') closeSheet(); else openSheet(sheet);
    });
  }
  // 顶部操作
  refs.btnReset.addEventListener('click', () => {
    askConfirm({
      title: '重新开始实验？',
      text: '所有已安装的器材、测量读数、自测答案和实验进度都会被清空。',
      okLabel: '清空并重来',
      onOk: () => {
        clearTimeout(saveTimer);
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        location.reload();
      }
    });
  });
  refs.btnFullscreen.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
      else await document.exitFullscreen?.();
    } catch (err) {
      toast('当前浏览器限制了全屏请求。可使用浏览器菜单进入全屏。', 'warn', 2400);
    }
  });
  // 模式切换
  for (const btn of $$('.mode-btn')) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  }
  // 确认弹窗
  for (const el of $$('[data-confirm-cancel]', refs.confirmRoot)) el.addEventListener('click', closeConfirm);
  $('[data-confirm-ok]', refs.confirmRoot).addEventListener('click', acceptConfirm);
  // 关闭弹层
  for (const el of $$('[data-close-overlay]')) el.addEventListener('click', closeSheet);
  // 场景工具
  refs.toggleLabels.addEventListener('click', () => { state.labelsVisible = !state.labelsVisible; refresh(); });
  refs.toggleRays.addEventListener('click', () => { state.raysVisible = !state.raysVisible; refresh(); });
  refs.toggleCutaway.addEventListener('click', () => { slitCutawayAuto = false; state.cutaway = !state.cutaway; refresh(); });
  // 视角
  for (const btn of $$('[data-view]', refs.viewDock)) {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'slitview') enterSlitView();
      else applyView(btn.dataset.view);
    });
  }
  // 步骤导航
  refs.stepList.addEventListener('click', (ev) => {
    const row = ev.target.closest('.step-row');
    if (!row) return;
    const i = Number(row.dataset.stepIndex);
    const ds = currentDataset();
    if (!isStepUnlocked(i, ds)) { toast('请先完成当前步骤，再进入后面的实验步骤。', 'warn'); return; }
    setStep(i);
  });
  refs.btnPrev.addEventListener('click', prevStep);
  refs.btnNext.addEventListener('click', nextStep);
  refs.guidedView.addEventListener('click', (ev) => {
    const actionBtn = ev.target.closest('.step-action-btn');
    if (actionBtn) handleAction(actionBtn.dataset.action);
  });
  refs.freeView.addEventListener('click', (ev) => {
    const actionBtn = ev.target.closest('.step-action-btn');
    if (actionBtn) handleAction(actionBtn.dataset.action);
  });
  // 读数区
  refs.fineButtons.forEach(btn => {
    btn.addEventListener('click', () => nudgeReading(Number(btn.dataset.delta)));
  });
  refs.btnCenter.addEventListener('click', resetReading);
  refs.readingSlider.addEventListener('input', () => {
    state.reading = roundRead(Number(refs.readingSlider.value), state.headType === 'micrometer' ? 0.01 : 0.02);
    scheduleRefresh();
  });
  refs.readingSlider.addEventListener('change', refresh);
  refs.recordA1.addEventListener('click', () => recordReading('a1'));
  refs.recordAn.addEventListener('click', () => recordReading('an'));
  refs.conditionCards.addEventListener('click', (ev) => {
    const card = ev.target.closest('[data-condition]');
    if (!card) return;
    if (card.disabled) return;
    applyCondition(card.dataset.condition);
  });
  // 操作台
  refs.voltageGrid.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-v]');
    if (btn) setVoltage(Number(btn.dataset.v));
  });
  refs.btnLeads.addEventListener('click', toggleLeads);
  refs.powerSwitchBtn.addEventListener('click', togglePower);
  refs.filterChips.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-filter]');
    if (btn) setFilter(btn.dataset.filter);
  });
  refs.dChips.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-d]');
    if (btn) setDoubleSlit(Number(btn.dataset.d));
  });
  refs.btnLengthToggle.addEventListener('click', toggleLength);
  refs.assemblyGrid.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-install]');
    if (btn) requestInstall(btn.dataset.install);
  });
  refs.lampDistSlider.addEventListener('input', () => stepLampDist(Number(refs.lampDistSlider.value)));
  refs.lensDistSlider.addEventListener('input', () => stepLensDist(Number(refs.lensDistSlider.value)));
  refs.lensYSlider.addEventListener('input', () => { state.lensY = Number(refs.lensYSlider.value) / 1000; scheduleRefresh(); });
  refs.slitAngleSlider.addEventListener('input', () => { state.slitAngle = Number(refs.slitAngleSlider.value); scheduleRefresh(); });
  refs.lensYSlider.addEventListener('change', refresh);
  refs.slitAngleSlider.addEventListener('change', refresh);
  refs.headSwap.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-head]');
    if (btn) swapHead(btn.dataset.head);
  });
  refs.headTypeSwitch.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-head-type]');
    if (btn) swapHeadType(btn.dataset.headType);
  });
  refs.btnRecordL.addEventListener('click', recordLengthMeasurement);
  refs.btnSnapRuler.addEventListener('click', snapLengthRuler);
  refs.lRulerWrap.addEventListener('click', snapLengthRuler);
  refs.lRulerWrap.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); snapLengthRuler(); }
  });
  refs.secMeasureL.addEventListener('toggle', () => {
    if (refs.secMeasureL.open) updateLMeasureUI();
  });
  refs.focusSlider.addEventListener('input', () => { state.focus = Number(refs.focusSlider.value); scheduleRefresh(); });
  refs.headRotSlider.addEventListener('input', () => { state.headRot = Number(refs.headRotSlider.value); scheduleRefresh(); });
  refs.focusSlider.addEventListener('change', refresh);
  refs.headRotSlider.addEventListener('change', refresh);
  // 数据弹层
  refs.sheetData.addEventListener('click', (ev) => {
    const actionBtn = ev.target.closest('[data-action]');
    if (actionBtn) handleAction(actionBtn.dataset.action);
  });
  // 注意事项 / 自测
  refs.sheetNotes.addEventListener('click', (ev) => {
    const opt = ev.target.closest('.quiz-option');
    if (opt) {
      const qi = Number(opt.dataset.quizQ), oi = Number(opt.dataset.quizO);
      if (state.quiz.answers[qi] !== oi) {
        state.quiz.answers[qi] = oi;
        state.quiz.submitted = false;
        refresh();
      }
      return;
    }
    if (ev.target.closest('#quizSubmit')) {
      submitQuiz();
      return;
    }
  });
  // 器材档案
  refs.sheetEquipment.addEventListener('click', (ev) => {
    const focusBtn = ev.target.closest('[data-focus]');
    if (!focusBtn) return;
    closeSheet();
    const target = focusBtn.dataset.focus;
    requestAnimationFrame(() => {
      if (target === 'j2515') applyView('slits');
      else if (target === 'j2515-head') applyView('head');
      else if (target === 'j2507') applyView('overview');
      else if (target === 'j1202') applyView('source');
    });
  });
  // 键盘
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (!refs.confirmRoot.hidden) { closeConfirm(); return; }
      if (currentSheet) closeSheet();
      return;
    }
    if (currentSheet) return;
    if (ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
    if (!state.installed.measurement) return;
    const keyStep = headInfo().step;
    if (ev.key === 'ArrowLeft') { nudgeReading(-keyStep); ev.preventDefault(); }
    if (ev.key === 'ArrowRight') { nudgeReading(keyStep); ev.preventDefault(); }
    if (ev.key === 'ArrowUp') { nudgeReading(keyStep * 5); ev.preventDefault(); }
    if (ev.key === 'ArrowDown') { nudgeReading(-keyStep * 5); ev.preventDefault(); }
  });
  // 视口尺寸变化
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentSheet === 'principle') principleStudio?.resize();
      if (refs.viewCanvas) refresh();
      drawAlignPad();
    }, 120);
  });
  if (window.ResizeObserver && refs.viewFrame) {
    const ro = new ResizeObserver(() => {
      if (currentSheet) return;
      if (refs.viewCanvas) drawView();
    });
    ro.observe(refs.viewFrame);
  }
}

// ---------------------------------------------------------------------------
// 初始装配、启动
// ---------------------------------------------------------------------------
function cacheRefs() {
  refs = {
    app: $('#app'), loading: $('#loadingScreen'),
    guidedView: $('#guidedView'), freeView: $('#freeView'),
    stepList: $('#stepList'), stepCard: $('#stepCard'), guideFooter: $('#guideFooter'),
    btnPrev: $('#btnPrev'), btnNext: $('#btnNext'), footerProgress: $('#footerProgress'),
    stageStepTitle: $('#stageStepTitle'), stageSub: $('#stageSub'), stageConfig: $('#stageConfig'),
    chipLight: $('#chipLight'), chipD: $('#chipD'), chipL: $('#chipL'), chipPower: $('#chipPower'),
    hoverHint: $('#hoverHint'), toastHost: $('#toastHost'), headStatus: $('#headStatus'),
    consoleScroll: $('#consoleScroll'), consoleSections: $('#consoleSections'),
    viewCanvas: $('#viewCanvas'), viewFrame: $('#viewFrame'), viewBadge: $('#viewBadge'),
    viewCaption: $('#viewCaption'), readoutArea: $('#readoutArea'), conditionCards: $('#conditionCards'),
    readingValue: $('#readingValue'), alignStatus: $('#alignStatus'), readoutHint: $('#readoutHint'),
    readingSlider: $('#readingSlider'), scaleZoomCanvas: $('#scaleZoomCanvas'), scaleBreakdown: $('#scaleBreakdown'),
    recordGrid: $('#recordGrid'), recordA1: $('#recordA1'),
    recordAn: $('#recordAn'), recordA1Val: $('#recordA1Val'), recordAnVal: $('#recordAnVal'),
    btnCenter: $('#btnCenter'), fineButtons: $$('.fine-btn'),
    viewDock: $('#viewDock'), toggleLabels: $('#toggleLabels'), toggleRays: $('#toggleRays'), toggleCutaway: $('#toggleCutaway'),
    stageTools: null,
    overlayRoot: $('#overlayRoot'), overlayBody: $('#overlayBody'), overlayTitle: $('#overlayTitle'),
    overlayEyebrow: $('#overlayEyebrow'), overlayClose: $('.overlay-close'),
    sheetPrinciple: $('#sheetPrinciple'), sheetEquipment: $('#sheetEquipment'), sheetData: $('#sheetData'),
    sheetNotes: $('#sheetNotes'),
    confirmRoot: $('#confirmRoot'), btnReset: $('#btnReset'), btnFullscreen: $('#btnFullscreen'),
    secAssembly: null, secPower: null, secOptics: null, secAlign: null, secMeasurement: null, secMeasureL: null,
    headTypeSwitch: null, headSpecNote: null, lRulerCanvas: null, lRulerWrap: null, lRulerOverlay: null, lReadHint: null, btnSnapRuler: null, btnRecordL: null, lMeasureResult: null,
    voltageGrid: null, filterChips: null, dChips: null, headSwap: null,
    assemblyGrid: null, assemblyNote: null, powerCardTitle: null, powerCardSub: null,
    btnLeads: null, powerSwitchBtn: null, voltageOut: null, lOut: null, btnLengthToggle: null,
    lampDistSlider: null, lensDistSlider: null, lampDistOut: null, lensDistOut: null, lensLampOut: null,
    alignPad: null, alignPadHint: null, lampYOut: null, lampZOut: null, lensYSlider: null, lensYOut: null,
    slitAngleSlider: null, slitAngleOut: null, slitPairCanvas: null, qOverlap: null, qIllum: null, qContrast: null,
    qOverlapVal: null, qIllumVal: null, qContrastVal: null,
    focusSlider: null, focusOut: null, focusHint: null, headRotSlider: null, headRotOut: null, rotateHint: null,
    freeRecords: null
  };
}

function initScene() {
  if (!window.WebGLRenderingContext) {
    throw new Error('当前浏览器不支持 WebGL。');
  }
  scene = new LabScene($('#canvasHost'), sceneCallbacks);
}

function buildInitialUi() {
  cacheRefs();
  buildConsoleSections();
  buildStepList();
  renderFreeView();
  refs.freeRecords = refs.freeView.querySelector('#freeRecords');
  refs.sheetEquipment.innerHTML = '';
  // 原理工作室由 PrincipleStudio 负责渲染
  principleStudio = new PrincipleStudio(refs.sheetPrinciple);
  scene = new LabScene($('#canvasHost'), sceneCallbacks);
  // 加载层淡出期间暂停三维渲染，避免低性能设备在光栅化阶段切页不流畅
  scene.setPaused(true);
  // 初始状态
  state = loadState();
  normalizeState();
  if (!state.maxStep) state.maxStep = state.step;
  applyModeChrome();
  renderStepCard();
  applySectionOpenForStep();
  lastGuideComplete = null;
  // 显示主界面（此时视口已经有真实尺寸）
  refs.app.hidden = false;
  scene.resize();
  refresh({ instant: true });
  scrollConsoleForStep('auto');
  if (state.mode === 'guided') applyView(STEP_META[state.step].view, { instant: true });
  else applyView(state.installed.measurement ? 'head' : 'overview', { instant: true });
  // 等待布局稳定
  requestAnimationFrame(() => {
    scene.resize();
    drawView();
    if (state.mode === 'guided') {
      // 只在未完成的情况下保留最后完成标记，避免刚加载就弹出提示
      lastGuideComplete = stepComplete(state.step, currentDataset());
    }
  });
  // 隐藏加载层；淡出结束后直接移除以避免低端设备上的 CSS 过渡挂起
  setTimeout(() => {
    refs.loading.classList.add('is-hidden');
    scene.setPaused(false);
    setTimeout(() => {
      refs.loading.style.display = 'none';
    }, 900);
  }, 620);
  // 调试/教学接口
  window.DoubleSlitCourseware = {
    version: APP_VERSION,
    getState: () => JSON.parse(JSON.stringify(state)),
    getQuality: () => ({ ...(quality || {}) }),
    getProfileKey: () => currentProfileKey(),
    getScene: () => scene,
    getPrinciple: () => principleStudio,
    actions: {
      setMode, setStep, requestInstall, setFilter, setDoubleSlit, setReading, nudgeReading,
      snapLengthRuler, nudgeSlitAngle, recordReading, togglePower, toggleLeads, setVoltage, concludeExperiment, clearAllRecords,
      ensureFreeReady, openSheet, closeSheet, refresh
    }
  };
}

// 确定 button handlers 在 cacheRefs 后可用
function applyCondition(key) {
  const meta = RECORD_META[key];
  if (!meta) return;
  if (!state.installed.measurement) { toast('请先在“测量头与目镜”中换上测量头。', 'warn'); return; }
  if (!state.installed.double || !state.installed.single) { toast('请先安装双缝座和单缝筒。', 'warn'); return; }
  state.filter = meta.filter;
  state.d = meta.d;
  refresh();
  toast(`已切换：${meta.label}。`, 'info', 1500);
}

// 将若干函数挂到初始化之后（函数声明已提升）
function init() {
  cacheRefs();
  buildInitialUi();
  bindEvents();
  // 初始按钮状态
  // 刷新一次确保绑定完成后的 UI 与状态一致
  refresh();
  typesetMath(refs.app);
}

function showFatal(message) {
  const loading = document.getElementById('loadingScreen');
  if (loading) {
    loading.innerHTML = `<div class="loading-inner"><div class="loading-kicker">OPTICS LAB · 3D</div><h1>无法启动 3D 实验台</h1><p>${message}</p><p style="color:rgba(255,197,110,.75)">请使用支持 WebGL 的 Chromium / Edge / Chrome 浏览器打开。</p></div>`;
  }
}

// 启动
try {
  init();
} catch (err) {
  console.error(err);
  showFatal(err && err.message ? err.message : '初始化过程中出现未知错误。');
}
