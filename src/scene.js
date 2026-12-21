import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TEX from './textures.js';
import { drawGroundGlassScreen } from './view.js';
import { FILTERS } from './physics.js';
import { typesetMath } from './math.js';

export const GEOM = {
  TABLE_Y: 0.78,
  RAIL_Y: 0.89,
  AXIS_Y: 1.01,
  // 以分划板/双缝的实体刻线面为光学基准面（1 单位 = 1 m）
  X_DOUBLE: -0.08,          // 双缝刻线面
  X_SINGLE: -0.17,          // 单缝刻线面
  X_SINGLE_CENTER: -0.1242, // 单缝筒中心（单缝刻线在筒前端）
  X_TUBE_CENTER: 0.22,      // 遮光管中心（管长 600 mm，覆盖双缝面到分划板面）
  X_EXT_CENTER: 0.57,       // 100 mm 接长管中心
  X_EXT_END: 0.62,
  X_SCREEN_600: 0.52,
  OBS_SCREEN_OFFSET: 0.0125, // 毛玻璃屏在观察系统组内的局部 X 偏移
  BENCH_CENTER_X: 0.02,
  SUPPORT_MID_X: 0.22,
  RAIL_LEFT: -0.465,
  RAIL_RIGHT: 0.505,
  SLIDER_WIDTH: 0.046,
  DOUBLE_SEAT_OFFSET: 0.0125, // 双缝座局部刻线面偏移
  SINGLE_TUBE_OFFSET: 0.0458, // 单缝筒中心到单缝刻线面偏移
  POWER: new THREE.Vector3(-0.77, 0.78 + 0.045, 0.25)
};

const LOOSE = {
  // 未装配时两只半圆形支架环并排放在一起；标签锚点在组中心，正好位于两环之间。
  supports: { p: [0.63, GEOM.TABLE_Y + 0.021, 0.36], q: [0, 0, 0] },
  tube: { p: [0.15, GEOM.TABLE_Y + 0.022, 0.46], q: [0, 0, 0] },
  extension: { p: [0.57, GEOM.TABLE_Y + 0.024, 0.505], q: [0, 0, 0] },
  double: { p: [-0.035, GEOM.TABLE_Y + 0.035, 0.225], q: [0, 0, 0] },
  single: { p: [0.095, GEOM.TABLE_Y + 0.032, 0.225], q: [0, 0, 0] },
  observation: { p: [0.235, GEOM.TABLE_Y + 0.045, 0.225], q: [0, 0, 0] },
  measurement: { p: [0.385, GEOM.TABLE_Y + 0.064, 0.245], q: [90, 0, 0] },
  lamp: { p: [-0.445, GEOM.TABLE_Y + 0.021, 0.315], q: [0, 0, 0] },
  lens: { p: [-0.315, GEOM.TABLE_Y + 0.021, 0.265], q: [0, 0, 0] }
};

const VIEW_PRESETS = {
  overview: { pos: [-0.06, 2.05, 2.25], target: [0.00, 0.90, 0.08] },
  source: { pos: [-0.64, 1.34, 1.12], target: [-0.39, 1.00, 0.04] },
  slits: { pos: [-0.03, 1.22, 0.82], target: [-0.13, 1.015, 0.03] },
  lever: { pos: [0.14, 1.34, 0.92], target: [0.09, 1.015, 0.015] },
  slitview: { pos: [-0.33, 1.17, 0.32], target: [-0.10, 1.03, 0.0] },
  head: { pos: [1.17, 1.36, 0.45], target: [0.69, 1.01, 0.00] },
  top: { pos: [0.16, 2.40, 1.65], target: [0.22, 0.88, 0.24] },
  bench: { pos: [0.32, 1.45, 1.72], target: [0.02, 0.90, 0.04] }
};

const LABEL_RULES = {
  supports: { text: '半圆形支架环', sub: '2 只', steps: [0] },
  tube: { text: '遮光管', sub: '\\(\\Phi32\\times600\\ \\mathrm{mm}\\)', steps: [0, 1] },
  extension: { text: '接长管', sub: '\\(+100\\ \\mathrm{mm}\\to L=700\\ \\mathrm{mm}\\)', steps: [0, 1] },
  double: { text: '双缝座', sub: '\\(d=0.250/0.200\\ \\mathrm{mm}\\)', steps: [0, 1, 2, 3, 4, 5, 6] },
  single: { text: '单缝筒', sub: '单缝 \\(0.100\\ \\mathrm{mm}\\)', steps: [0, 1, 2, 3, 4, 5, 6] },
  singleSlit: { text: '单缝片', sub: '0.100 mm 缝 · 随拨杆绕光轴转动', steps: [1, 2, 3, 4, 5, 6], cutawayOnly: true, compact: true },
  doubleSlit: { text: '双缝片', sub: 'd=0.250/0.200 mm', steps: [2, 3, 4, 5, 6], cutawayOnly: true, compact: true },
  observation: { text: '毛玻璃屏', sub: '观察系统 · 光屏与目镜', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8], looseFor: [0, 1, 3, 4, 5, 6, 7, 8] },
  measurement: { text: '测量头', sub: '游标 \\(0.02\\ \\mathrm{mm}\\) · \\(0\\text{–}20\\ \\mathrm{mm}\\)', steps: [3, 5, 6, 7, 8], looseFor: [3] },
  reticle: { text: '分划板', sub: '测量头参考面 · \\(L\\) 终点', steps: [3, 4, 5, 6, 7, 8] },
  ruler: { text: '1 m 钢直尺', sub: '点击自动吸附', steps: [4] },
  lever: { text: '拨杆', sub: '长臂手柄与短臂反向 · 带动单缝片', steps: [1, 2, 3] },
  pivot: { text: '转轴', sub: '单缝筒上的固定转轴 · 短臂与手柄反向', steps: [2] },
  lamp: { text: '光源', sub: '\\(12\\ \\mathrm{V}\\) · \\(15\\text{–}24\\ \\mathrm{W}\\)', steps: [1, 2, 3], looseFor: [1] },
  lens: { text: '照明透镜', sub: '\\(f=50\\ \\mathrm{mm}\\)', steps: [1, 2, 3], looseFor: [1] },
  filter: { text: '滤光片', sub: '\\(2\\ \\mathrm{mm}\\) 光学玻璃', steps: [2, 3, 4, 5, 6], requires: 'single' },
  power: { text: 'J1202 学生电源', sub: '\\(2\\text{–}16\\ \\mathrm{V}\\) 八档', steps: 'all' },
  bench: { text: 'J2507 光具座', sub: '\\(0\\text{–}900\\ \\mathrm{mm}\\) 刻度', steps: 'all' }
};

// 屏幕空间有重叠时优先保留的标注（数值越大越重要）
const LABEL_PRIORITY = {
  power: 100, reticle: 97, ruler: 96, measurement: 95, bench: 92, observation: 90, singleSlit: 89, doubleSlit: 87,
  filter: 88, lever: 84, pivot: 82, double: 84, single: 80, lamp: 78, supports: 76, lens: 74, extension: 42, tube: 36
};

const LABEL_ANCHORS = {
  supports: [0, 0.135, 0.0],
  tube: [0.16, 0.055, 0.0],
  extension: [-0.005, -0.028, 0.010],
  double: [0.050, 0.078, 0.0],
  single: [-0.040, 0.040, 0.0],
  singleSlit: [-0.047, -0.024, 0.0],
  doubleSlit: [-0.013, -0.024, 0.0],
  observation: [0.018, 0.060, 0.0],
  measurement: [0.045, 0.078, -0.005],
  reticle: [0.002, 0.044, 0.0],
  ruler: [0.0, 0.024, 0.0],
  lever: [0.414, 0.014, 0.0],
  pivot: [0.028, 0.096, 0.0],
  lamp: [-0.035, 0.092, 0.0],
  lens: [0.035, 0.082, 0.0],
  filter: [-0.075, -0.028, 0.012],
  power: [0.045, 0.074, 0.0],
  bench: [0.36, GEOM.RAIL_Y - 0.030, 0.085]
};

function qx(deg) {
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), deg * Math.PI / 180);
}

function smoothstep01(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

export class LabScene {
  constructor(host, callbacks = {}) {
    this.host = host;
    this.cb = callbacks;
    this.targets = {};
    this.parts = {};
    this.hitMeshes = [];
    this.labels = {};
    this.clock = new THREE.Clock();
    this.state = null;
    this.profile = null;
    this.viewTween = null;
    this.drag = null;
    this._lastScreenKey = '';
    this._lastWiresKey = '';
    this._lastD = null;
    this._lastFocus = null;
    this._lastPower = null;
    this._lastFilter = null;
    this._lastRaysState = null;
    this._pointerStart = null;
    this._labelsVisible = true;
    this.paused = false;
    this.cameraInput = { orbitX: 0, orbitY: 0, panX: 0, panY: 0 };

    this.initRenderer();
    this.initScene();
    this.materials = this.buildMaterials();
    this.buildEnvironment();
    this.buildTable();
    this.buildBench();
    this.buildPowerSupply();
    this.buildParts();
    this.buildMeasureRuler();
    this.buildRays();
    this.buildLabels();
    this.setupInteractions();
    this.setupResize();
    this.animate = this.animate.bind(this);
    this.raf = requestAnimationFrame(this.animate);
  }

  // -------------------------------------------------------------------------
  // 初始化
  // -------------------------------------------------------------------------
  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'webgl-canvas';
    this.host.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'label-layer';
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.inset = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    this.labelRenderer.domElement.style.overflow = 'hidden';
    this.host.appendChild(this.labelRenderer.domElement);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x061018, 0.055);
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.03, 30);
    this.camera.position.set(...VIEW_PRESETS.overview.pos);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.82;
    this.controls.panSpeed = 0.6;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 0.28;
    this.controls.maxDistance = 4.2;
    this.controls.minPolarAngle = 0.11;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.035;
    this.controls.target.set(...VIEW_PRESETS.overview.target);
    this.controls.addEventListener('start', () => {
      this.viewTween = null;
    });
    this.scene.add(this.camera);
  }

  buildMaterials() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const phys = (o) => new THREE.MeshPhysicalMaterial(o);
    return {
      chrome: std({ color: 0xcbd3d8, metalness: 1.0, roughness: 0.19, envMapIntensity: 1.1 }),
      chromeSatin: std({ color: 0x9da7ad, metalness: 1.0, roughness: 0.36, envMapIntensity: 0.9 }),
      tubeMetal: std({ color: 0x7f8d93, metalness: 0.86, roughness: 0.31, envMapIntensity: 1.0 }),
      tubeInner: std({ color: 0x1d2529, metalness: 0.4, roughness: 0.72, side: THREE.BackSide }),
      bakelite: std({ color: 0x1b1612, metalness: 0.08, roughness: 0.38, envMapIntensity: 0.8 }),
      gunmetal: std({ color: 0x2a3238, metalness: 0.86, roughness: 0.36 }),
      blackPaint: std({ color: 0x0e1317, metalness: 0.48, roughness: 0.43, envMapIntensity: 0.9 }),
      blackPaint2: std({ color: 0x191f23, metalness: 0.55, roughness: 0.38 }),
      blackRubber: std({ color: 0x080a0c, metalness: 0.0, roughness: 0.88 }),
      castIron: std({ color: 0x656c6f, metalness: 0.72, roughness: 0.55 }),
      sliderMetal: std({ color: 0x9ba3a6, metalness: 0.8, roughness: 0.38 }),
      sliderDark: std({ color: 0x4d575d, metalness: 0.75, roughness: 0.44 }),
    // 拨杆固定转轴板：接近视频中的浅灰铝板，避免过强暖色镜面反射
    guideMetal: std({ color: 0x5f696d, metalness: 0.18, roughness: 0.62, envMapIntensity: 0.32 }),
      cream: std({ color: 0xd7d1be, metalness: 0.02, roughness: 0.58 }),
      creamDark: std({ color: 0xbcb6a2, metalness: 0.05, roughness: 0.62 }),
      silver: std({ color: 0xc2c9cd, metalness: 0.92, roughness: 0.26 }),
      whiteCeramic: std({ color: 0xd9d7cc, metalness: 0.0, roughness: 0.4 }),
      brass: std({ color: 0xa4823d, metalness: 0.95, roughness: 0.28 }),
      redMetal: std({ color: 0x8e2e26, metalness: 0.65, roughness: 0.42 }),
      table: std({ color: 0x0d1b22, metalness: 0.28, roughness: 0.42 }),
      tableEdge: std({ color: 0x0a1318, metalness: 0.55, roughness: 0.35 }),
      mat: null,
      floor: std({ color: 0x04090d, metalness: 0.18, roughness: 0.78 }),
      glassBulb: phys({
        color: 0xe3f2ff, metalness: 0.0, roughness: 0.03, clearcoat: 1.0, clearcoatRoughness: 0.03,
        transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide,
        emissive: 0xffc987, emissiveIntensity: 0.0
      }),
      glassLens: phys({
        color: 0xbfe7ff, metalness: 0.0, roughness: 0.02, clearcoat: 1.0, clearcoatRoughness: 0.02,
        transparent: true, opacity: 0.31, depthWrite: false, side: THREE.DoubleSide,
        emissive: 0x183547, emissiveIntensity: 0.22
      }),
      glassFilter: std({
        color: 0xffffff, metalness: 0.0, roughness: 0.08, transparent: true, opacity: 0.58,
        depthWrite: false, side: THREE.DoubleSide, emissive: 0x000000, emissiveIntensity: 0.3
      }),
      glassPlate: std({
        color: 0x111a1f, metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.7,
        depthWrite: false, side: THREE.DoubleSide
      }),
      eyepieceGlass: phys({
        color: 0x12222e, metalness: 0.0, roughness: 0.03, clearcoat: 1, transparent: true,
        opacity: 0.88, emissive: 0x1b3548, emissiveIntensity: 0.35
      })
    };
  }

  buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.66;

    const hemi = new THREE.HemisphereLight(0x8dc4de, 0x071016, 0.62);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff2e2, 2.35);
    key.position.set(-1.45, 3.0, 2.1);
    key.target.position.set(-0.03, 0.90, 0.05);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -1.45;
    key.shadow.camera.right = 1.45;
    key.shadow.camera.top = 1.25;
    key.shadow.camera.bottom = -0.8;
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 6.2;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.015;
    key.shadow.radius = 4;
    this.scene.add(key, key.target);

    const fill = new THREE.DirectionalLight(0x69b8ed, 0.8);
    fill.position.set(1.9, 1.3, -1.2);
    this.scene.add(fill);

    const rim = new THREE.SpotLight(0x8bd8ff, 28, 6, Math.PI / 5.5, 0.82, 1.6);
    rim.position.set(-0.4, 2.8, -1.8);
    rim.target.position.set(-0.1, 1.0, 0.1);
    this.scene.add(rim, rim.target);

    // 地面
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4.0, 64), this.materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 地面上的柔和舞台光晕
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 64),
      new THREE.MeshBasicMaterial({
        color: 0x123949, transparent: true, opacity: 0.23, depthWrite: false
      })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(-0.02, 0.003, 0.05);
    this.scene.add(halo);
  }

  addRoundedBox(parent, w, h, d, radius, material, x = 0, y = 0, z = 0, seg = 3) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, Math.min(radius, w / 2.05, h / 2.05, d / 2.05)), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  addBox(parent, w, h, d, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  addCylinder(parent, rt, rb, h, material, x = 0, y = 0, z = 0, axis = 'y', segments = 32, open = false) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments, 1, open), material);
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  addTorus(parent, radius, tube, material, x = 0, y = 0, z = 0, axis = 'x', arc = Math.PI * 2) {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 40, arc), material);
    if (axis === 'x') mesh.rotation.y = Math.PI / 2;
    if (axis === 'z') { /* default normal +Z */ }
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  addSphere(parent, radius, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 20), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  tagHit(root, hit, drag = null) {
    root.traverse(o => {
      if (!o.isMesh) return;
      o.userData.hit = hit;
      if (drag) o.userData.drag = drag;
      if (!this.hitMeshes.includes(o)) this.hitMeshes.push(o);
    });
  }

  // -------------------------------------------------------------------------
  // 实验桌
  // -------------------------------------------------------------------------
  buildTable() {
    const table = new THREE.Group();
    this.scene.add(table);
    this.tableGroup = table;

    const top = this.addRoundedBox(table, 1.98, 0.04, 1.02, 0.02, this.materials.table, -0.03, GEOM.TABLE_Y - 0.02, 0.10, 4);
    top.receiveShadow = true;
    // 台面边缘装饰条
    this.addBox(table, 1.99, 0.012, 0.012, this.materials.tableEdge, -0.03, GEOM.TABLE_Y - 0.043, 0.612);
    // 工作垫
    this.materials.mat = new THREE.MeshStandardMaterial({
      map: TEX.makeMatTexture(), roughness: 0.62, metalness: 0.16, color: 0xbfd6df
    });
    this.materials.mat.map.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 0.82), this.materials.mat);
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(-0.055, GEOM.TABLE_Y + 0.002, 0.11);
    mat.receiveShadow = true;
    table.add(mat);
    this.mat = mat;

    // 桌腿
    const legMat = this.materials.tableEdge;
    for (const x of [-0.84, 0.78]) {
      for (const z of [-0.28, 0.47]) {
        this.addBox(table, 0.045, GEOM.TABLE_Y - 0.04, 0.045, legMat, x, (GEOM.TABLE_Y - 0.04) / 2, z);
      }
    }
    // 横向拉杆
    this.addBox(table, 1.64, 0.025, 0.025, legMat, -0.03, 0.22, 0.47);
    this.addBox(table, 0.025, 0.025, 0.77, legMat, 0.78, 0.32, 0.095);
    this.addBox(table, 0.025, 0.025, 0.77, legMat, -0.84, 0.32, 0.095);
    // 台面下柔和灯带
    this.addBox(table, 1.9, 0.006, 0.01, new THREE.MeshBasicMaterial({ color: 0x183f50 }), -0.03, GEOM.TABLE_Y - 0.047, 0.605);

    // 桌面铭牌
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.036),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: (() => {
          const c = document.createElement('canvas'); c.width = 1024; c.height = 176;
          const g = c.getContext('2d');
          g.fillStyle = 'rgba(5,16,22,0.78)'; g.fillRect(0, 0, 1024, 176);
          g.strokeStyle = 'rgba(123,190,212,0.45)'; g.lineWidth = 4; g.strokeRect(3, 3, 1018, 170);
          g.fillStyle = 'rgba(203,235,245,0.82)'; g.font = '600 54px "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('光学实验室  ·  OPTICS LAB', 512, 88);
          const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
        })(),
        opacity: 0.88, depthWrite: false
      })
    );
    // 让出实验台前沿的钢直尺位置（钢直尺在第 05 步放到台面前沿）
    plate.position.set(-0.58, GEOM.TABLE_Y + 0.003, 0.585);
    plate.rotation.x = -Math.PI / 2;
    table.add(plate);
  }

  // -------------------------------------------------------------------------
  // J2507 光具座
  // -------------------------------------------------------------------------
  buildBench() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.benchGroup = g;
    const cx = GEOM.BENCH_CENTER_X;
    const railY = GEOM.RAIL_Y;
    const railLen = 0.97;

    // 双圆柱导轨
    for (const z of [-0.032, 0.032]) {
      this.addCylinder(g, 0.008, 0.008, railLen, this.materials.chrome, cx, railY, z, 'x', 36);
      // 端部堵头
      this.addCylinder(g, 0.0105, 0.0105, 0.012, this.materials.blackPaint2, cx - railLen / 2 - 0.004, railY, z, 'x', 24);
      this.addCylinder(g, 0.0105, 0.0105, 0.012, this.materials.blackPaint2, cx + railLen / 2 + 0.004, railY, z, 'x', 24);
    }
    // 端部横梁
    for (const dx of [-0.474, 0.474]) {
      this.addCylinder(g, 0.0055, 0.0055, 0.073, this.materials.chromeSatin, cx + dx, railY, 0, 'z', 24);
    }
    // 支腿
    for (const sign of [-1, 1]) {
      const x = cx + sign * 0.437;
      for (const side of [-1, 1]) {
        const topZ = side * 0.034, topY = railY - 0.018;
        const botZ = side * 0.125, botY = GEOM.TABLE_Y + 0.004;
        const dy = topY - botY, dz = botZ - topZ;
        const len = Math.hypot(dy, dz);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.016, len + 0.012, 0.017), this.materials.castIron);
        leg.position.set(x, (topY + botY) / 2, (topZ + botZ) / 2);
        leg.rotation.x = Math.atan2(dz, dy) * -1;
        leg.castShadow = true; leg.receiveShadow = true;
        g.add(leg);
        // 脚垫
        this.addBox(g, 0.032, 0.008, 0.035, this.materials.blackRubber, x, GEOM.TABLE_Y + 0.006, botZ);
      }
      // 顶部托板
      this.addBox(g, 0.042, 0.018, 0.094, this.materials.castIron, x, railY - 0.021, 0);
      // 下横撑
      this.addBox(g, 0.013, 0.013, 0.18, this.materials.castIron, x, GEOM.TABLE_Y + 0.052, 0.05);
      // 铸铁支腿上的外观螺钉
      for (const side of [-1, 1]) {
        this.addCylinder(g, 0.0055, 0.0055, 0.003, this.materials.blackPaint2, x + sign * 0.010, railY - 0.022, side * 0.033, 'x', 18);
      }
    }

    // 刻度尺
    const scaleTex = TEX.makeBenchScaleTexture();
    scaleTex.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const scale = new THREE.Mesh(
      new THREE.PlaneGeometry(0.90, 0.027),
      new THREE.MeshBasicMaterial({ map: scaleTex, toneMapped: false })
    );
    scale.position.set(cx, railY - 0.041, 0.079);
    g.add(scale);
    this.scalePlane = scale;
    // 刻度尺背板
    this.addBox(g, 0.92, 0.032, 0.005, this.materials.blackPaint, cx, railY - 0.041, 0.0755);
    // 刻度尺两端的固定螺钉
    for (const dx of [-0.452, 0.452]) {
      this.addCylinder(g, 0.0045, 0.0045, 0.006, this.materials.chrome, cx + dx, railY - 0.040, 0.083, 'z', 18);
    }
  }

  // -------------------------------------------------------------------------
  // J1202 学生电源
  // -------------------------------------------------------------------------
  buildPowerSupply() {
    const g = new THREE.Group();
    g.position.copy(GEOM.POWER);
    this.scene.add(g);
    this.powerGroup = g;
    const { width: W, height: H, depth: D } = TEX.PS_LAYOUT;

    // 机箱
    this.addRoundedBox(g, W, H, D, 0.012, this.materials.cream, 0, 0, 0, 4);
    this.addRoundedBox(g, W - 0.012, 0.006, D - 0.010, 0.003, this.materials.creamDark, 0, H / 2 + 0.001, 0, 2);
    // 底部脚垫
    for (const x of [-0.075, 0.075]) for (const z of [-0.045, 0.045]) {
      this.addCylinder(g, 0.008, 0.008, 0.006, this.materials.blackRubber, x, -H / 2 - 0.002, z, 'y', 20);
    }
    // 前面板
    const panelTex = TEX.makePowerPanelTexture();
    panelTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(W - 0.006, H - 0.004),
      new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.54, metalness: 0.04 })
    );
    panel.position.set(0, 0, D / 2 + 0.0006);
    g.add(panel);

    // 电压选择旋钮
    const knob = new THREE.Group();
    knob.position.set(TEX.PS_LAYOUT.knob.x, TEX.PS_LAYOUT.knob.y, D / 2 + 0.004);
    g.add(knob);
    this.knobGroup = knob;
    this.addCylinder(knob, TEX.PS_LAYOUT.knob.radius + 0.004, TEX.PS_LAYOUT.knob.radius + 0.004, 0.004, this.materials.silver, 0, 0, 0.002, 'z', 40);
    const knobBody = this.addCylinder(knob, TEX.PS_LAYOUT.knob.radius, TEX.PS_LAYOUT.knob.radius * 0.98, 0.017, this.materials.blackPaint, 0, 0, 0.010, 'z', 40);
    // 滚花边缘
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rib = this.addBox(knob, 0.0035, 0.0055, 0.013, this.materials.blackPaint2, Math.sin(a) * (TEX.PS_LAYOUT.knob.radius + 0.001), Math.cos(a) * (TEX.PS_LAYOUT.knob.radius + 0.001), 0.008);
      rib.rotation.z = -a;
    }
    this.addCylinder(knob, TEX.PS_LAYOUT.knob.radius * 0.54, TEX.PS_LAYOUT.knob.radius * 0.58, 0.004, this.materials.chromeSatin, 0, 0, 0.0195, 'z', 32);
    const pointer = this.addBox(knob, 0.0028, 0.012, 0.003, new THREE.MeshBasicMaterial({ color: 0xf3ede0 }), 0, TEX.PS_LAYOUT.knob.radius * 0.56, 0.021);
    pointer.castShadow = false;
    this.tagHit(knob, { kind: 'powerVoltage' });

    // LED 指示灯
    this.ledPowerMat = new THREE.MeshStandardMaterial({ color: 0x163a27, emissive: 0x35ff85, emissiveIntensity: 0.0, roughness: 0.35 });
    this.ledFaultMat = new THREE.MeshStandardMaterial({ color: 0x351313, emissive: 0xff3a2a, emissiveIntensity: 0.15, roughness: 0.35 });
    this.addCylinder(g, 0.0032, 0.0032, 0.004, this.ledPowerMat, TEX.PS_LAYOUT.ledPower.x, TEX.PS_LAYOUT.ledPower.y, D / 2 + 0.003, 'z', 24);
    this.addCylinder(g, 0.0032, 0.0032, 0.004, this.ledFaultMat, TEX.PS_LAYOUT.ledFault.x, TEX.PS_LAYOUT.ledFault.y, D / 2 + 0.003, 'z', 24);
    const ledHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.009, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x58ffa2, transparent: true, opacity: 0.0, depthWrite: false })
    );
    ledHalo.position.set(TEX.PS_LAYOUT.ledPower.x, TEX.PS_LAYOUT.ledPower.y, D / 2 + 0.0035);
    g.add(ledHalo);
    this.ledPowerHalo = ledHalo;

    // 电源开关
    const sw = new THREE.Group();
    sw.position.set(TEX.PS_LAYOUT.powerSwitch.x, TEX.PS_LAYOUT.powerSwitch.y, D / 2 + 0.004);
    g.add(sw);
    this.switchGroup = sw;
    this.addBox(sw, 0.020, 0.016, 0.006, this.materials.blackPaint, 0, 0, 0.002);
    const rocker = this.addBox(sw, 0.013, 0.010, 0.009, this.materials.blackPaint2, 0, 0, 0.008);
    rocker.rotation.x = 0.28;
    this.switchRocker = rocker;
    this.addBox(sw, 0.010, 0.0018, 0.004, new THREE.MeshBasicMaterial({ color: 0xff5b4d }), 0, 0.002, 0.0135);
    this.tagHit(sw, { kind: 'powerSwitch' });

    // 香蕉插座（红/黑）
    for (const [key, mat, color] of [['termRed', this.materials.redMetal, 0xd23b30], ['termBlack', this.materials.blackPaint, 0x0e1114]]) {
      const loc = TEX.PS_LAYOUT[key];
      const term = new THREE.Group();
      term.position.set(loc.x, loc.y, D / 2 + 0.004);
      g.add(term);
      this.addCylinder(term, 0.0085, 0.0085, 0.012, mat, 0, 0, 0.006, 'z', 28);
      this.addCylinder(term, 0.0032, 0.0032, 0.025, this.materials.brass, 0, 0, 0.020, 'z', 18);
      this.addSphere(term, 0.0040, this.materials.brass, 0, 0, 0.034);
      this[key] = term;
    }
    // 面板其余部分可点击查看
    const bodyMeshes = [];
    g.traverse(o => { if (o.isMesh) bodyMeshes.push(o); });
    for (const m of bodyMeshes) {
      if (m.userData.hit) continue;
      m.userData.hit = { kind: 'part', part: 'power' };
      if (!this.hitMeshes.includes(m)) this.hitMeshes.push(m);
    }

    // 导线
    this.wireGroup = new THREE.Group();
    this.scene.add(this.wireGroup);
    this.wireRedMat = new THREE.MeshStandardMaterial({ color: 0xb83d32, roughness: 0.62 });
    this.wireBlackMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.65 });
    this.wires = { red: null, black: null };

    // 电源铭牌（供记录）
    this.powerTerminalWorld = {
      red: new THREE.Vector3(GEOM.POWER.x + TEX.PS_LAYOUT.termRed.x, GEOM.POWER.y + TEX.PS_LAYOUT.termRed.y, GEOM.POWER.z + D / 2 + 0.04),
      black: new THREE.Vector3(GEOM.POWER.x + TEX.PS_LAYOUT.termBlack.x, GEOM.POWER.y + TEX.PS_LAYOUT.termBlack.y, GEOM.POWER.z + D / 2 + 0.04)
    };
  }

  // -------------------------------------------------------------------------
  // 光具座上的各个部件
  // -------------------------------------------------------------------------
  makeSliderBase(parent, material = this.materials.sliderMetal) {
    const base = new THREE.Group();
    parent.add(base);
    // J2507 滑块沿光轴方向约 46 mm，避免灯和 50 mm 外的透镜基座互相穿插
    this.addRoundedBox(base, GEOM.SLIDER_WIDTH, 0.028, 0.102, 0.006, material, 0, 0, 0, 2);
    this.addRoundedBox(base, 0.052, 0.008, 0.094, 0.004, this.materials.sliderDark, 0, 0.017, 0, 2);
    // 夹紧螺钉
    this.addCylinder(base, 0.0075, 0.0075, 0.012, this.materials.blackPaint, 0, -0.006, 0.060, 'z', 24);
    this.addCylinder(base, 0.0085, 0.0085, 0.004, this.materials.chrome, 0, -0.006, 0.066, 'z', 24);
    return base;
  }

  makePost(parent, height, radius = 0.0046) {
    const post = this.addCylinder(parent, radius, radius, height, this.materials.chrome, 0, 0.018 + height / 2, 0, 'y', 20);
    this.addCylinder(parent, radius + 0.004, radius + 0.004, 0.012, this.materials.blackPaint, 0, 0.022, 0, 'y', 20);
    return post;
  }

  buildParts() {
    this.buildSupports();
    this.buildTube();
    this.buildExtension();
    this.buildDoubleSlit();
    this.buildSingleSlit();
    this.buildObservation();
    this.buildMeasurement();
    this.buildLamp();
    this.buildLens();
  }

  buildSupports() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.supports = g;
    const cradleY = GEOM.AXIS_Y - GEOM.RAIL_Y; // 0.12
    this.supportUnits = [];
    this.supportUnitTargets = [-0.055, 0.055];
    for (const lx of [-0.055, 0.055]) {
      const unit = new THREE.Group();
      unit.position.x = lx;
      g.add(unit);
      this.supportUnits.push(unit);
      this.makeSliderBase(unit);
      this.makePost(unit, 0.078);
      // 半圆形托环（稍大于遮光管半径 0.016）
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0215, 0.0215, 0.030, 44, 1, true, Math.PI - 0.34, Math.PI + 0.68),
        this.materials.blackPaint
      );
      shell.rotation.z = Math.PI / 2;
      shell.position.set(0, cradleY, 0);
      shell.castShadow = true; shell.receiveShadow = true;
      unit.add(shell);
      // 托环边缘与锁紧螺钉
      for (const sx of [-0.0165, 0.0165]) {
        const rim = this.addTorus(unit, 0.0217, 0.0024, this.materials.blackPaint2, sx, cradleY, 0, 'x', Math.PI + 0.68);
        rim.rotation.z = Math.PI - 0.34;
      }
      this.addCylinder(unit, 0.0055, 0.0055, 0.016, this.materials.chrome, 0, 0.028, 0.018, 'y', 18);
      const clamp = this.addCylinder(unit, 0.008, 0.008, 0.008, this.materials.chrome, 0, cradleY - 0.026, 0, 'x', 24);
      this.addCylinder(unit, 0.0038, 0.0038, 0.030, this.materials.blackPaint, 0, cradleY - 0.036, 0.020, 'y', 16);
    }
    this.partAnchors = this.partAnchors || {};
    this.setupTarget('supports', g, LOOSE.supports);
    this.tagHit(g, { kind: 'part', part: 'supports' });
  }

  buildTube() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.tube = g;
    const mat = this.materials.tubeMetal;
    const tube = this.addCylinder(g, 0.016, 0.016, 0.600, mat, 0, 0, 0, 'x', 48);
    // 内壁（从端口可见一点）
    const inner = this.addCylinder(g, 0.0142, 0.0142, 0.598, this.materials.tubeInner, 0, 0, 0, 'x', 48, true);
    // 环箍
    for (const [x, r, t, mat2] of [[-0.262, 0.0178, 0.010, this.materials.blackPaint], [0.199, 0.0173, 0.010, this.materials.blackPaint], [0.292, 0.018, 0.008, this.materials.blackPaint]]) {
      const ring = this.addTorus(g, r, t / 2, mat2, x, 0, 0, 'x');
    }
    // 管身接缝与装饰
    this.addCylinder(g, 0.0163, 0.0163, 0.006, this.materials.chromeSatin, 0.065, 0, 0, 'x', 40);
    this.addCylinder(g, 0.0163, 0.0163, 0.006, this.materials.chromeSatin, -0.110, 0, 0, 'x', 40);
    // 品牌蚀刻条
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.010),
      new THREE.MeshBasicMaterial({
        map: (() => {
          const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, 1024, 64);
          ctx.fillStyle = 'rgba(227,239,243,0.54)'; ctx.font = '600 34px "Microsoft YaHei", sans-serif'; ctx.textBaseline = 'middle';
          ctx.fillText('J2515  双缝干涉实验仪', 18, 34);
          const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
        })(),
        transparent: true, opacity: 0.75, depthWrite: false
      })
    );
    decal.position.set(0.01, 0.0, 0.0162);
    decal.rotation.y = 0;
    g.add(decal);
    this.tubeMat = mat;
    this.tubeInnerMat = inner.material;
    this.setupTarget('tube', g, LOOSE.tube);
    this.tagHit(g, { kind: 'part', part: 'tube' });
  }

  buildExtension() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.extension = g;
    // 说明书：接长管为胶木（酚醛塑料）管，长 100 mm
    this.addCylinder(g, 0.0166, 0.0166, 0.100, this.materials.bakelite, 0, 0, 0, 'x', 40);
    this.addCylinder(g, 0.0148, 0.0148, 0.098, this.materials.tubeInner, 0, 0, 0, 'x', 40, true);
    this.addTorus(g, 0.0180, 0.0045, this.materials.blackPaint, -0.046, 0, 0, 'x');
    this.addTorus(g, 0.0180, 0.0045, this.materials.blackPaint, 0.046, 0, 0, 'x');
    this.addCylinder(g, 0.0168, 0.0168, 0.006, this.materials.chromeSatin, 0.028, 0, 0, 'x', 40);
    this.setupTarget('extension', g, LOOSE.extension);
    this.tagHit(g, { kind: 'part', part: 'extension' });
  }

  buildDoubleSlit() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.double = g;
    // 外座（剖视时隐藏）；双缝片和读数标记保留
    const shell = new THREE.Group();
    g.add(shell);
    this.doubleShell = shell;
    this.addCylinder(shell, 0.0268, 0.0268, 0.024, this.materials.blackPaint, 0, 0, 0, 'x', 44);
    this.addTorus(shell, 0.0272, 0.0028, this.materials.chromeSatin, -0.012, 0, 0, 'x');
    this.addTorus(shell, 0.0272, 0.0028, this.materials.chromeSatin, 0.012, 0, 0, 'x');
    // 上方双缝片座
    this.addRoundedBox(shell, 0.022, 0.016, 0.034, 0.004, this.materials.blackPaint2, 0.0, 0.028, 0, 2);
    // 双缝玻璃片（竖置，法线沿 X），置于座中
    const plate = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 40), this.materials.glassPlate);
    plate.rotation.y = Math.PI / 2;
    plate.position.set(-0.0125, 0, 0);
    g.add(plate);
    // 双缝片：按真实 d（0.250/0.200 mm）和 1:1 面积比例建模的两条亮缝
    this.doubleSlitMasks = {};
    for (const d of [0.250, 0.200]) {
      const mat = new THREE.MeshBasicMaterial({
        map: TEX.makeDoubleSlitTexture(d), toneMapped: false, side: THREE.DoubleSide
      });
      mat.map.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      const mask = new THREE.Mesh(new THREE.CircleGeometry(0.0118, 64), mat);
      mask.rotation.y = Math.PI / 2;
      mask.position.set(-0.01272, 0, 0);
      mask.visible = false;
      g.add(mask);
      this.doubleSlitMasks[d] = mask;
    }
    // 双缝座标牌
    this.doubleSlitTagMat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true });
    this.doubleSlitTagMat.map = TEX.makeSlitTagTexture(0.250);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.040, 0.0115), this.doubleSlitTagMat);
    tag.position.set(0.0, 0.030, 0.033);
    g.add(tag);
    this.doubleSlitTag = tag;
    // 锁紧手轮
    this.addCylinder(g, 0.0062, 0.0062, 0.011, this.materials.blackPaint, 0.0, -0.032, 0.0, 'y', 20);
    this.addCylinder(g, 0.0085, 0.0085, 0.004, this.materials.chromeSatin, 0.0, -0.039, 0.0, 'y', 20);
    this.setupTarget('double', g, LOOSE.double);
    this.tagHit(g, { kind: 'part', part: 'double' });
  }

  buildSingleSlit() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.single = g;

    // 黑色单缝筒（外壳固定，不随单缝片转动），长度 90 mm，与遮光管同轴
    const shell = new THREE.Group();
    g.add(shell);
    this.singleShell = shell;
    this.addCylinder(shell, 0.0220, 0.0220, 0.090, this.materials.blackPaint, 0, 0, 0, 'x', 44);
    this.addTorus(shell, 0.0223, 0.0028, this.materials.blackPaint2, -0.043, 0, 0, 'x');
    this.addTorus(shell, 0.0223, 0.0028, this.materials.blackPaint2, 0.043, 0, 0, 'x');
    this.addCylinder(shell, 0.0230, 0.0230, 0.008, this.materials.chromeSatin, 0.038, 0, 0, 'x', 40);
    // 前端口固定压环（压在单缝片前）
    this.addTorus(shell, 0.013, 0.003, this.materials.blackPaint2, -0.047, 0, 0, 'x');

    // 单缝片转子：玻璃片、单缝铬版和径向槽摆臂一起绕光轴转动；长拨杆不随转子转
    const rotor = new THREE.Group();
    g.add(rotor);
    this.singleRotor = rotor;
    this.singleRotorTarget = 0;
    const slitPlate = new THREE.Mesh(new THREE.CircleGeometry(0.012, 32), this.materials.glassPlate);
    slitPlate.rotation.y = Math.PI / 2;
    slitPlate.position.set(-0.0458, 0, 0);
    rotor.add(slitPlate);
    // 单缝 1:1 铬版：0.100 mm 亮缝，随转子转动以显示与双缝的相对夹角
    this.singleSlitMaskMat = new THREE.MeshBasicMaterial({
      map: TEX.makeSingleSlitTexture(), toneMapped: false, side: THREE.DoubleSide
    });
    this.singleSlitMaskMat.map.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const slitMask = new THREE.Mesh(new THREE.CircleGeometry(0.0112, 64), this.singleSlitMaskMat);
    slitMask.rotation.y = Math.PI / 2;
    slitMask.position.set(-0.04616, 0, 0);
    rotor.add(slitMask);
    this.singleSlitMask = slitMask;
    // 随转子转动的细压环，便于观察单缝片整体在旋转
    this.addTorus(rotor, 0.0120, 0.0009, this.materials.chromeSatin, -0.04655, 0, 0, 'x');

    // 单缝片转子的径向槽摆臂：转子转动时随之倾斜，槽内穿过拨杆短臂的销
    const BAR_X = -0.0480;
    const roundedSheet = (target, x0, y0, x1, y1, r, reverse = false) => {
      if (!reverse) {
        target.moveTo(x0 + r, y0);
        target.lineTo(x1 - r, y0); target.quadraticCurveTo(x1, y0, x1, y0 + r);
        target.lineTo(x1, y1 - r); target.quadraticCurveTo(x1, y1, x1 - r, y1);
        target.lineTo(x0 + r, y1); target.quadraticCurveTo(x0, y1, x0, y1 - r);
        target.lineTo(x0, y0 + r); target.quadraticCurveTo(x0, y0, x0 + r, y0);
      } else {
        target.moveTo(x0 + r, y1);
        target.lineTo(x1 - r, y1); target.quadraticCurveTo(x1, y1, x1, y1 - r);
        target.lineTo(x1, y0 + r); target.quadraticCurveTo(x1, y0, x1 - r, y0);
        target.lineTo(x0 + r, y0); target.quadraticCurveTo(x0, y0, x0, y0 + r);
        target.lineTo(x0, y1 - r); target.quadraticCurveTo(x0, y1, x0 + r, y1);
      }
      target.closePath();
    };
    const barShape = new THREE.Shape();
    roundedSheet(barShape, -0.0085, 0.018, 0.0085, 0.084, 0.005);
    {
      const hole = new THREE.Path();
      roundedSheet(hole, -0.0032, 0.027, 0.0032, 0.080, 0.003, true);
      barShape.holes.push(hole);
    }
    const barGeo = new THREE.ExtrudeGeometry(barShape, {
      depth: 0.0016, bevelEnabled: true, bevelSize: 0.0003, bevelThickness: 0.0003, bevelSegments: 2, curveSegments: 14
    });
    barGeo.translate(0, 0, -0.0008);
    barGeo.rotateY(Math.PI / 2);
    const crankBar = new THREE.Mesh(barGeo, this.materials.blackPaint2);
    crankBar.position.x = BAR_X;
    crankBar.castShadow = true;
    rotor.add(crankBar);
    this.rotorCrankBar = crankBar;
    // 摆臂下端与单缝片架的小连接块
    this.addBox(rotor, 0.006, 0.014, 0.012, this.materials.blackPaint2, -0.0473, 0.014, 0);

    // 固定在单缝筒后段（双缝一侧）的椭圆孔转轴板：拨杆真正的固定转轴
    const PIVOT_X = 0.0280;
    const LEVER_Y = 0.0610;
    const guide = new THREE.Group();
    g.add(guide);
    this.leverGuide = guide;
    const pivotShape = new THREE.Shape();
    {
      const w = 0.080, h = 0.046, r = 0.010, cy = 0.061;
      roundedSheet(pivotShape, -w / 2, cy - h / 2, w / 2, cy + h / 2, r);
      const hole = new THREE.Path();
      roundedSheet(hole, -0.027, 0.050, 0.027, 0.072, 0.010, true);
      pivotShape.holes.push(hole);
    }
    const pivotGeo = new THREE.ExtrudeGeometry(pivotShape, {
      depth: 0.0018, bevelEnabled: true, bevelSize: 0.0004, bevelThickness: 0.0004, bevelSegments: 2, curveSegments: 18
    });
    pivotGeo.translate(0, 0, -0.0009);
    pivotGeo.rotateY(Math.PI / 2);
    const pivotPlate = new THREE.Mesh(pivotGeo, this.materials.guideMetal);
    pivotPlate.position.x = PIVOT_X;
    pivotPlate.castShadow = true;
    guide.add(pivotPlate);
    this.leverGuidePlate = pivotPlate;
    // 转轴板的固定支座：卡在单缝筒上方
    this.addRoundedBox(guide, 0.011, 0.020, 0.016, 0.003, this.materials.blackPaint2, PIVOT_X, 0.030, 0, 2);
    // 固定转轴（竖向）：长拨杆套在轴上，左右摆动时短臂与手柄反向
    this.addCylinder(guide, 0.0034, 0.0034, 0.044, this.materials.chrome, PIVOT_X, 0.061, 0, 'y', 18);
    this.addSphere(guide, 0.0030, this.materials.chromeSatin, PIVOT_X, 0.084, 0);
    // 板面固定螺钉
    for (const z of [-0.031, 0.031]) {
      this.addCylinder(guide, 0.0027, 0.0027, 0.0026, this.materials.chromeSatin, PIVOT_X - 0.0016, 0.075, z, 'x', 16);
    }
    // 触屏用悬浮方向按钮：固定在转轴板附近，点击一次微调 0.5°；
    // 同时显示有符号角度，便于大屏直接点按。
    const nudgeEl = document.createElement('div');
    nudgeEl.className = 'lever-nudge';
    nudgeEl.innerHTML = '<button type="button" class="lever-nudge-btn" data-lever-nudge="-1" aria-label="拨杆向左，夹角减小" title="拨杆向左（负向）">◀</button>'
      + '<span class="lever-nudge-value">+8.0°</span>'
      + '<button type="button" class="lever-nudge-btn" data-lever-nudge="1" aria-label="拨杆向右，夹角增大" title="拨杆向右（正向）">▶</button>';
    const nudgeObj = new CSS2DObject(nudgeEl);
    nudgeObj.position.set(PIVOT_X, 0.110, 0);
    guide.add(nudgeObj);
    this.leverNudgeObj = nudgeObj;
    this.leverNudgeEl = nudgeEl;
    this.leverNudgeValue = nudgeEl.querySelector('.lever-nudge-value');
    this.leverNudgeButtons = [...nudgeEl.querySelectorAll('[data-lever-nudge]')];
    for (const btn of this.leverNudgeButtons) {
      btn.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); });
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.cb.onLeverNudge?.(Number(btn.dataset.leverNudge) || 0);
      });
    }

    // 长拨杆：短臂在左（单缝侧），长臂/黑球头在右；整体绕固定转轴摆动
    const leverMoving = new THREE.Group();
    leverMoving.position.set(PIVOT_X, LEVER_Y, 0);
    g.add(leverMoving);
    this.leverMoving = leverMoving;
    this.leverGroup = leverMoving;
    this.leverPivotX = PIVOT_X;
    this.leverBarX = BAR_X;
    this.leverPinR = LEVER_Y;
    this.leverPivotToBar = PIVOT_X - BAR_X;
    // 杆从转轴左侧 80 mm 的短臂端伸到右侧球头；短臂端进入摆臂径向槽
    this.addCylinder(leverMoving, 0.0027, 0.0027, 0.494, this.materials.chrome, 0.167, 0, 0, 'x', 20);
    this.leverRod = leverMoving.children[leverMoving.children.length - 1];
    this.addCylinder(leverMoving, 0.0040, 0.0040, 0.010, this.materials.blackPaint2, 0.399, 0, 0, 'x', 20);
    const handle = this.addSphere(leverMoving, 0.0068, this.materials.blackRubber, 0.414, 0, 0);
    this.leverKnob = handle;
    // 短臂端的导向销套（与单缝片摆臂的径向槽配合）
    this.addCylinder(leverMoving, 0.0036, 0.0036, 0.008, this.materials.blackPaint2, -0.076, 0, 0, 'x', 18);
    // 加宽透明命中区，使长杆和球头都容易抓取
    const leverHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.504, 0.020, 0.028),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
    );
    leverHit.position.set(0.167, 0, 0);
    leverHit.userData.hit = { kind: 'part', part: 'single' };
    leverHit.userData.drag = 'slitAngle';
    leverMoving.add(leverHit);
    this.hitMeshes.push(leverHit);
    this.leverHit = leverHit;

    // 滤光片座（夹在单缝筒前端，保持固定）
    const holder = new THREE.Group();
    holder.position.x = -0.061;
    g.add(holder);
    this.filterHolderGroup = holder;
    this.addCylinder(holder, 0.0205, 0.0205, 0.008, this.materials.blackPaint, 0, 0, 0, 'x', 40, true);
    this.addTorus(holder, 0.0206, 0.0022, this.materials.blackPaint2, -0.004, 0, 0, 'x');
    this.addTorus(holder, 0.0206, 0.0022, this.materials.blackPaint2, 0.004, 0, 0, 'x');
    // 滤光片（圆片，厚 2 mm）
    this.filterGlass = this.addCylinder(holder, 0.0165, 0.0165, 0.002, this.materials.glassFilter, 0, 0, 0, 'x', 40);
    this.filterGlass.visible = false;
    // 滤光片提手
    this.addBox(holder, 0.004, 0.014, 0.020, this.materials.blackPaint2, 0.0, 0.022, 0.0);
    // 滤光片点击区包含一块透明辅助面，提高可点击性
    const hitDisc = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 24), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    hitDisc.rotation.y = Math.PI / 2;
    hitDisc.position.set(0.002, 0, 0);
    holder.add(hitDisc);
    // 一个不可见的球形命中区，方便从任意角度点击滤光片座
    const hitBlob = new THREE.Mesh(
      new THREE.SphereGeometry(0.031, 16, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
    );
    hitBlob.position.set(0, 0, 0);
    holder.add(hitBlob);
    this.tagHit(holder, { kind: 'filterCycle' });

    this.setupTarget('single', g, LOOSE.single);
    // 标记整个单缝组（保留滤光片和拨杆的专用标记）
    g.traverse(o => {
      if (!o.isMesh) return;
      if (o.userData.hit) return;
      o.userData.hit = { kind: 'part', part: 'single' };
      if (!this.hitMeshes.includes(o)) this.hitMeshes.push(o);
    });
  }

  buildObservation() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.observation = g;
    // 套在遮光管端部的黑色套环
    this.addCylinder(g, 0.0235, 0.0235, 0.018, this.materials.blackPaint, 0.0, 0, 0, 'x', 44);
    this.addTorus(g, 0.0240, 0.0026, this.materials.chromeSatin, 0.012, 0, 0, 'x');
    // 毛玻璃屏（面向观察者一侧 +X）
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 512; this.screenCanvas.height = 512;
    this.screenTexture = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTexture.colorSpace = THREE.SRGBColorSpace;
    this.screenTexture.anisotropy = 8;
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.screenTexture, side: THREE.DoubleSide, toneMapped: false });
    const screen = new THREE.Mesh(new THREE.CircleGeometry(0.0175, 56), this.screenMat);
    screen.rotation.y = Math.PI / 2;
    screen.position.set(GEOM.OBS_SCREEN_OFFSET, 0, 0);
    g.add(screen);
    this.screenMesh = screen;
    // 屏框
    for (const dx of [0.0105, 0.0145]) {
      this.addTorus(g, 0.0183, 0.0018, this.materials.blackPaint2, dx, 0, 0, 'x');
    }
    // 右侧目镜支管（示意右角观察）
    this.addRoundedBox(g, 0.036, 0.050, 0.032, 0.006, this.materials.blackPaint, 0.032, -0.005, 0.010, 2);
    const eye = new THREE.Group();
    eye.position.set(0.032, -0.007, 0.032);
    g.add(eye);
    this.addCylinder(eye, 0.0175, 0.0185, 0.060, this.materials.blackPaint, 0, 0, 0.030, 'z', 32);
    this.addCylinder(eye, 0.0192, 0.0192, 0.008, this.materials.chromeSatin, 0, 0, 0.051, 'z', 32);
    this.addTorus(eye, 0.0195, 0.0035, this.materials.blackRubber, 0, 0, 0.062, 'z');
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0152, 40), this.materials.eyepieceGlass);
    lens.position.set(0, 0, 0.0615);
    eye.add(lens);
    this.addTorus(eye, 0.0200, 0.0028, this.materials.chromeSatin, 0, 0, 0.032, 'z');
    // 调节手轮
    this.addCylinder(g, 0.015, 0.015, 0.007, this.materials.blackPaint2, 0.058, -0.005, 0.005, 'x', 28);
    this.addCylinder(g, 0.019, 0.019, 0.003, this.materials.chromeSatin, 0.062, -0.005, 0.005, 'x', 28);
    this.setupTarget('observation', g, LOOSE.observation);
    this.tagHit(g, { kind: 'part', part: 'observation' });
  }

  buildMeasurement() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.measurement = g;

    // 套在遮光管端部的黑色套环与滚花转环（绕光轴转动测量头的抓握部）
    this.addCylinder(g, 0.0240, 0.0240, 0.018, this.materials.blackPaint, 0.009, 0, 0, 'x', 48);
    this.addTorus(g, 0.0248, 0.0022, this.materials.chromeSatin, 0.0185, 0, 0, 'x');
    const twistCollar = new THREE.Group();
    twistCollar.position.set(0.024, 0, 0);
    twistCollar.userData.dragPivot = true;
    g.add(twistCollar);
    this.measurementTwist = twistCollar;
    this.addCylinder(twistCollar, 0.0296, 0.0296, 0.016, this.materials.blackPaint2, 0, 0, 0, 'x', 48);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rib = this.addBox(twistCollar, 0.013, 0.0022, 0.0030, this.materials.blackPaint, 0, Math.cos(a) * 0.0302, Math.sin(a) * 0.0302);
      rib.rotation.x = a;
    }
    const indexMark = this.addBox(twistCollar, 0.013, 0.0026, 0.0030, new THREE.MeshBasicMaterial({ color: 0xf1eadb }), 0, 0.0306, 0);
    indexMark.castShadow = false;
    this.tagHit(twistCollar, { kind: 'part', part: 'measurement' }, 'headRot');

    // 主体机箱（J2515 测量头是前方观察的方箱，而不是侧向目镜）
    this.measurementBody = this.addRoundedBox(g, 0.064, 0.082, 0.084, 0.009, this.materials.blackPaint, 0.057, 0, 0, 4);
    // 前面板边框与机箱装饰线
    this.addRoundedBox(g, 0.007, 0.074, 0.076, 0.003, this.materials.blackPaint2, 0.087, 0, 0, 2);
    this.addBox(g, 0.066, 0.0020, 0.086, this.materials.blackPaint2, 0.057, 0.0415, 0);
    // 顶部安装板；两种读数机构装在这块板上，可整体切换
    const vernierAssembly = new THREE.Group();
    g.add(vernierAssembly);
    this.measurementVernierGroup = vernierAssembly;
    this.addRoundedBox(vernierAssembly, 0.032, 0.006, 0.076, 0.0035, this.materials.blackPaint2, 0.054, 0.0435, 0, 3);
    // 主尺 0–70 mm，1 mm 分度；刻度面局部 z 从 -35 mm 到 +35 mm
    const rulerMat = new THREE.MeshBasicMaterial({ map: TEX.makeMeasurementRulerTexture(), toneMapped: false });
    rulerMat.map.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const rulerGeo = new THREE.PlaneGeometry(0.070, 0.017);
    rulerGeo.rotateX(-Math.PI / 2);
    rulerGeo.rotateY(-Math.PI / 2);
    rulerGeo.rotateY(Math.PI); // 让尺面数字在 +X 端观察时正向可读，u→-z
    const ruler = new THREE.Mesh(rulerGeo, rulerMat);
    ruler.position.set(0.0465, 0.0467, 0);
    vernierAssembly.add(ruler);
    this.measurementRuler = ruler;

    // 白色游标尺：50 分度、长 49 mm、每格 0.98 mm；沿 Z 移动
    const vernier = new THREE.Group();
    vernier.position.set(0.0605, 0.0465, 0);
    vernierAssembly.add(vernier);
    this.vernierGroup = vernier;
    // 主尺零点在左侧（局部 z=+35 mm）；游标零点在局部 z=+24.5 mm。
    // 读数增大时游标向右（局部 -z）移动，和下方 2D 放大窗的 0→70 mm 方向一致。
    this.vernierZeroZ = 0.035;
    this.vernierHalfLen = 0.0245;
    const whiteScaleMat = new THREE.MeshStandardMaterial({ color: 0xf1eee3, roughness: 0.38, metalness: 0.08 });
    this.addRoundedBox(vernier, 0.011, 0.0032, 0.049, 0.0015, whiteScaleMat, 0, 0.0018, 0, 2);
    for (const z of [-0.0245, 0.0245]) this.addBox(vernier, 0.0115, 0.0022, 0.0025, this.materials.chromeSatin, 0, 0.0002, z);
    const vMat = new THREE.MeshBasicMaterial({ map: TEX.makeVernierTexture(), toneMapped: false });
    vMat.map.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const vGeo = new THREE.PlaneGeometry(0.049, 0.011);
    vGeo.rotateX(-Math.PI / 2); vGeo.rotateY(-Math.PI / 2); vGeo.rotateY(Math.PI);
    const vPlane = new THREE.Mesh(vGeo, vMat);
    vPlane.position.set(0, 0.0035, 0);
    vernier.add(vPlane);
    // 主尺固定螺钉与锁紧旋钮
    for (const z of [-0.036, 0.036]) this.addCylinder(vernierAssembly, 0.0030, 0.0030, 0.0030, this.materials.chromeSatin, 0.041, 0.048, z, 'y', 18);
    this.addCylinder(vernierAssembly, 0.0065, 0.0075, 0.020, this.materials.chromeSatin, 0.025, 0.054, 0.034, 'y', 24);
    this.addCylinder(vernierAssembly, 0.0086, 0.0086, 0.004, this.materials.blackPaint2, 0.025, 0.065, 0.034, 'y', 24);

    // 螺旋测微读数机构：固定套筒 0–25 mm（0.5 mm 格）+ 可动微分筒（50 分度，0.01 mm）
    const micrometer = new THREE.Group();
    g.add(micrometer);
    this.measurementMicrometerGroup = micrometer;
    this.addRoundedBox(micrometer, 0.032, 0.005, 0.076, 0.003, this.materials.sliderMetal, 0.054, 0.0438, 0, 3);
    this.micrometerAxisY = 0.0575;
    this.micrometerAxisX = 0.054;
    // 套筒机构整体按 2D 读数窗方向布置：0 在左（局部 z=+35 mm），读数向右侧(-z)增大
    this.addCylinder(micrometer, 0.0105, 0.0105, 0.048, this.materials.chromeSatin, this.micrometerAxisX, this.micrometerAxisY, 0.011, 'z', 48);
    this.addCylinder(micrometer, 0.0116, 0.0116, 0.004, this.materials.blackPaint2, this.micrometerAxisX, this.micrometerAxisY, 0.034, 'z', 32);
    this.addCylinder(micrometer, 0.0116, 0.0116, 0.004, this.materials.blackPaint2, this.micrometerAxisX, this.micrometerAxisY, -0.011, 'z', 32);
    const sleeveMat = new THREE.MeshBasicMaterial({ map: TEX.makeMicrometerSleeveTexture(), toneMapped: false });
    sleeveMat.map.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const sleeveGeo = new THREE.PlaneGeometry(0.025, 0.008);
    sleeveGeo.rotateX(-Math.PI / 2); sleeveGeo.rotateY(-Math.PI / 2); sleeveGeo.rotateY(Math.PI);
    const sleevePlane = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleevePlane.position.set(this.micrometerAxisX, this.micrometerAxisY + 0.0107, 0.0225);
    micrometer.add(sleevePlane);
    // 固定套筒上的白色读数基准线（沿 Z 轴，被微分筒盖住的部分不可见）
    const refLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.0008, 0.0008, 0.025),
      new THREE.MeshBasicMaterial({ color: 0xf2e4c0, toneMapped: false })
    );
    refLine.position.set(this.micrometerAxisX, this.micrometerAxisY + 0.0112, 0.0225);
    micrometer.add(refLine);
    // 可动微分筒（整体沿 Z 平移，同时绕 Z 转动）
    const thimble = new THREE.Group();
    micrometer.add(thimble);
    this.micrometerThimble = thimble;
    const tMat = new THREE.MeshStandardMaterial({ map: TEX.makeMicrometerThimbleTexture(), metalness: 0.55, roughness: 0.3 });
    tMat.map.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const tGeo = new THREE.CylinderGeometry(0.0145, 0.0145, 0.020, 64, 1, true);
    tGeo.rotateX(Math.PI / 2);
    const tMesh = new THREE.Mesh(tGeo, tMat);
    thimble.add(tMesh);
    for (const z of [-0.0098, 0.0098]) this.addTorus(thimble, 0.0146, 0.0012, this.materials.chromeSatin, 0, 0, z, 'z');
    // 固定读数基准：微分筒圆周刻度随转动经过这只指针，位置留在微分筒全程覆盖处
    const datum = new THREE.Mesh(
      new THREE.ConeGeometry(0.0022, 0.007, 16),
      new THREE.MeshBasicMaterial({ color: 0xffc66f, toneMapped: false })
    );
    datum.rotation.z = Math.PI;
    datum.position.set(this.micrometerAxisX, this.micrometerAxisY + 0.0145 + 0.0045, 0.015);
    micrometer.add(datum);
    this.micrometerDatum = datum;
    this.micrometerThimble.visible = true;
    micrometer.visible = false;

    // 大目镜筒：朝 +X（观察者从光具座端点沿光轴观察），视场/分划板/调焦环均围绕这条轴
    const eye = new THREE.Group();
    eye.position.set(0.090, -0.006, 0);
    eye.userData.dragPivot = true;
    g.add(eye);
    this.measurementEye = eye;
    this.addCylinder(eye, 0.0232, 0.0246, 0.007, this.materials.blackPaint, 0.002, 0, 0, 'x', 48);
    this.addTorus(eye, 0.0252, 0.0020, this.materials.chromeSatin, 0.006, 0, 0, 'x');
    const barrel = this.addCylinder(eye, 0.0222, 0.0234, 0.055, this.materials.blackPaint, 0.027, 0, 0, 'x', 48);
    // 前部黑色滚花握环（拖动它以绕光轴转动测量头）
    const twistRing = new THREE.Group();
    twistRing.position.set(0.0135, 0, 0);
    eye.add(twistRing);
    this.measurementEyeRing = twistRing;
    this.addCylinder(twistRing, 0.0308, 0.0308, 0.018, this.materials.blackPaint2, 0, 0, 0, 'x', 48);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const rib = this.addBox(twistRing, 0.015, 0.0022, 0.0028, this.materials.blackPaint2, 0, Math.cos(a) * 0.0313, Math.sin(a) * 0.0313);
      rib.rotation.x = a;
    }
    // 顶部象牙色指示线：转动时随环一起移动，便于观察绕光轴的转角
    const ringMark = this.addBox(twistRing, 0.0148, 0.0024, 0.0040, new THREE.MeshBasicMaterial({ color: 0xffe2a6 }), 0, 0.0317, 0);
    ringMark.castShadow = false;
    this.tagHit(twistRing, { kind: 'part', part: 'measurement' }, 'headRot');
    // 调焦环（银黑滚花，旋转调节焦距）
    const focus = new THREE.Group();
    focus.position.set(0.0415, 0, 0);
    eye.add(focus);
    this.focusRing = focus;
    this.addCylinder(focus, 0.0255, 0.0255, 0.011, this.materials.blackPaint, 0, 0, 0, 'x', 48);
    this.addTorus(focus, 0.0259, 0.0011, this.materials.chromeSatin, 0.0054, 0, 0, 'x');
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rib = this.addBox(focus, 0.009, 0.0018, 0.0026, this.materials.blackPaint2, 0, Math.cos(a) * 0.0261, Math.sin(a) * 0.0261);
      rib.rotation.x = a;
    }
    // 目镜眼罩与镜片
    this.addTorus(eye, 0.0258, 0.0040, this.materials.blackRubber, 0.0505, 0, 0, 'x');
    this.addTorus(eye, 0.0248, 0.0020, this.materials.chromeSatin, 0.0475, 0, 0, 'x');
    const eyeLens = new THREE.Mesh(new THREE.CircleGeometry(0.0180, 48), this.materials.eyepieceGlass);
    eyeLens.rotation.y = Math.PI / 2;
    eyeLens.position.set(0.0528, 0, 0);
    eye.add(eyeLens);
    // 整个目镜前端（镜筒、调焦环、眼罩、镜片）都可以作为“沿圆周拧动”的抓握区
    this.tagHit(eye, { kind: 'part', part: 'measurement' }, 'headRot');

    // 右侧手轮（轴沿光轴，位于观察者右侧）：拖动手轮/滑块移动分划板
    const wheel = new THREE.Group();
    wheel.position.set(0.090, -0.010, -0.060);
    g.add(wheel);
    this.wheelGroup = wheel;
    this.addCylinder(wheel, 0.0165, 0.0165, 0.014, this.materials.blackPaint, 0.006, 0, 0, 'x', 32);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const rib = this.addBox(wheel, 0.011, 0.0022, 0.0028, this.materials.blackPaint2, 0.006, Math.cos(a) * 0.0170, Math.sin(a) * 0.0170);
      rib.rotation.x = a;
    }
    this.addCylinder(wheel, 0.0110, 0.0110, 0.004, this.materials.chromeSatin, 0.014, 0, 0, 'x', 32);
    this.addCylinder(wheel, 0.0055, 0.0055, 0.014, this.materials.chrome, 0.021, 0, 0, 'x', 24);
    this.tagHit(wheel, { kind: 'part', part: 'measurement' }, 'reading');

    // 底部调节螺钉
    this.addCylinder(g, 0.006, 0.006, 0.018, this.materials.chrome, 0.054, -0.051, 0.022, 'y', 20);
    this.addCylinder(g, 0.010, 0.010, 0.006, this.materials.blackPaint2, 0.054, -0.062, 0.022, 'y', 24);

    this.setupTarget('measurement', g, LOOSE.measurement);
    g.traverse(o => { if (o.isMesh && !o.userData.hit) { o.userData.hit = { kind: 'part', part: 'measurement' }; if (!this.hitMeshes.includes(o)) this.hitMeshes.push(o); } });
  }

  // -------------------------------------------------------------------------
  // 测量 L 用的 1 m 毫米钢直尺（第 05 步显示）
  // -------------------------------------------------------------------------
  buildMeasureRuler() {
    const g = new THREE.Group();
    const centerX = GEOM.X_DOUBLE + 0.5;
    // 放在实验台前沿，避开托盘中的观察系统/测量头；未吸附时先整体向左错开，点击后滑到双缝刻线面。
    g.position.set(centerX - 0.30, GEOM.TABLE_Y + 0.006, 0.555);
    this.scene.add(g);
    this.measureRulerGroup = g;
    this.measureRulerCenterX = centerX;
    this.measureRulerOffset = 0.30;
    this.measureRulerTargetX = centerX - this.measureRulerOffset;

    const texture = TEX.makeLongRulerTexture();
    texture.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const geo = new THREE.PlaneGeometry(1.0, 0.028);
    geo.rotateX(-Math.PI / 2);
    const face = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    // 与钢尺背板留出 0.7 mm 间隙，避免共面造成的深度闪烁
    face.position.y = 0.0011;
    face.renderOrder = 2;
    g.add(face);
    // 钢尺薄边
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.0012, 0.028),
      new THREE.MeshStandardMaterial({ color: 0x8a9499, roughness: 0.34, metalness: 0.75 })
    );
    back.position.y = -0.0002;
    g.add(back);

    // 分划板参考面：红色游标，吸附后固定在分划板参考面 x 处
    const pointer = new THREE.Group();
    g.add(pointer);
    this.lRulerPointer = pointer;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.0014, 0.012, 0.036),
      new THREE.MeshBasicMaterial({ color: 0xff6557, toneMapped: false })
    );
    blade.position.y = 0.0084;
    pointer.add(blade);
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(0.0045, 0.002, 0.041),
      new THREE.MeshBasicMaterial({ color: 0xff6557, toneMapped: false })
    );
    foot.position.y = 0.0023;
    pointer.add(foot);
    pointer.visible = false;

    // 点击区：整条尺面
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.022, 0.060),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
    );
    hit.position.set(0, 0.009, 0);
    hit.userData.hit = { kind: 'rulerSnap' };
    g.add(hit);
    this.hitMeshes.push(hit);
    this.measureRulerHit = hit;

    g.visible = false;
  }

  buildLamp() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.lamp = g;
    this.makeSliderBase(g);
    this.makePost(g, 0.074);
    // 灯头总成（可上下、左右微调）
    const head = new THREE.Group();
    g.add(head);
    this.lampHead = head;
    const baseY = GEOM.AXIS_Y - GEOM.RAIL_Y;
    head.position.set(0, baseY, 0);
    // 白色陶瓷灯座
    this.addCylinder(head, 0.0155, 0.0175, 0.034, this.materials.whiteCeramic, 0, -0.030, 0, 'y', 32);
    this.addCylinder(head, 0.0130, 0.0155, 0.010, this.materials.blackPaint, 0, -0.010, 0, 'y', 32);
    this.addCylinder(head, 0.0105, 0.0105, 0.010, this.materials.brass, 0, -0.008, 0, 'y', 32);
    // 灯座侧面接线柱
    this.addCylinder(head, 0.004, 0.004, 0.012, this.materials.brass, 0.020, -0.030, 0, 'x', 16);
    this.addSphere(head, 0.0045, this.materials.brass, 0.027, -0.030, 0);
    this.addCylinder(head, 0.004, 0.004, 0.012, this.materials.brass, -0.020, -0.030, 0, 'x', 16);
    this.addSphere(head, 0.0045, this.materials.brass, -0.027, -0.030, 0);

    // 玻璃泡壳（车削成型）
    const pts = [];
    pts.push(new THREE.Vector2(0.006, -0.030));
    pts.push(new THREE.Vector2(0.0095, -0.028));
    pts.push(new THREE.Vector2(0.0125, -0.020));
    pts.push(new THREE.Vector2(0.0155, -0.012));
    pts.push(new THREE.Vector2(0.0205, 0.000));
    pts.push(new THREE.Vector2(0.0228, 0.012));
    pts.push(new THREE.Vector2(0.0218, 0.024));
    pts.push(new THREE.Vector2(0.0180, 0.034));
    pts.push(new THREE.Vector2(0.0110, 0.040));
    pts.push(new THREE.Vector2(0.0050, 0.043));
    pts.push(new THREE.Vector2(0.0, 0.044));
    const bulbGeo = new THREE.LatheGeometry(pts, 36);
    this.bulb = new THREE.Mesh(bulbGeo, this.materials.glassBulb);
    this.bulb.castShadow = false;
    this.bulb.receiveShadow = false;
    head.add(this.bulb);
    // 灯丝（几条微细折线）
    const filamentMat = new THREE.MeshBasicMaterial({ color: 0x3a2a1c });
    this.filamentMat = filamentMat;
    const zig = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      zig.push(new THREE.Vector3((i % 2 ? 1 : -1) * 0.0045 * (1 - t * 0.35), 0.002 + t * 0.021, 0));
    }
    const filamentCurve = new THREE.CatmullRomCurve3(zig);
    this.filament = new THREE.Mesh(new THREE.TubeGeometry(filamentCurve, 36, 0.00035, 5, false), filamentMat);
    head.add(this.filament);
    // 支撑丝
    this.addCylinder(head, 0.00035, 0.00035, 0.018, this.materials.chrome, 0.007, 0.011, 0, 'y', 8);

    // 灯头光晕
    const glowTex = TEX.makeGlowTexture();
    this.bulbGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.bulbGlow = new THREE.Sprite(this.bulbGlowMat);
    this.bulbGlow.position.set(0, 0.006, 0);
    this.bulbGlow.scale.setScalar(0.18);
    head.add(this.bulbGlow);

    // 点光源（照明）
    this.bulbLight = new THREE.PointLight(0xffb766, 0, 1.6, 2);
    this.bulbLight.position.set(0, 0.006, 0);
    head.add(this.bulbLight);

    this.lampGroup = g;
    this.lampBase = new THREE.Group();
    this.setupTarget('lamp', g, LOOSE.lamp);
    this.tagHit(g, { kind: 'part', part: 'lamp' }, 'lampX');
    this.lampWireContacts = [
      new THREE.Vector3(0.027, baseY - 0.030, 0.0),
      new THREE.Vector3(-0.027, baseY - 0.030, 0.0)
    ];
  }

  buildLens() {
    const g = new THREE.Group();
    this.scene.add(g);
    this.parts.lens = g;
    this.makeSliderBase(g);
    this.makePost(g, 0.074);
    const head = new THREE.Group();
    g.add(head);
    this.lensHead = head;
    const baseY = GEOM.AXIS_Y - GEOM.RAIL_Y;
    head.position.set(0, baseY, 0);
    // 镜框
    this.addTorus(head, 0.0168, 0.0032, this.materials.blackPaint, 0, 0, 0, 'x');
    this.addTorus(head, 0.0178, 0.0014, this.materials.chromeSatin, 0, 0, 0, 'x');
    // 双凸透镜
    const h = 0.0133, Rc = 0.052, t0 = 0.0046;
    const lensPts = [];
    const N = 20;
    for (let i = 0; i <= N; i++) {
      const r = h * (i / N);
      const sag = Rc - Math.sqrt(Rc * Rc - r * r);
      lensPts.push(new THREE.Vector2(Math.max(r, 0.0001), t0 / 2 - sag));
    }
    for (let i = N; i >= 0; i--) {
      const r = h * (i / N);
      const sag = Rc - Math.sqrt(Rc * Rc - r * r);
      lensPts.push(new THREE.Vector2(Math.max(r, 0.0001), -(t0 / 2 - sag)));
    }
    const lensGeo = new THREE.LatheGeometry(lensPts, 48);
    lensGeo.rotateZ(Math.PI / 2);
    this.lensGlass = new THREE.Mesh(lensGeo, this.materials.glassLens);
    this.lensGlass.castShadow = false;
    head.add(this.lensGlass);
    // 镜框上的小夹紧螺钉
    this.addCylinder(head, 0.004, 0.004, 0.014, this.materials.chrome, 0, 0.023, 0, 'y', 18);
    this.lensGroup = g;
    this.setupTarget('lens', g, LOOSE.lens);
    this.tagHit(g, { kind: 'part', part: 'lens' }, 'lensX');
  }

  setupTarget(key, group, loose) {
    const t = {
      p: new THREE.Vector3(),
      q: new THREE.Quaternion()
    };
    this.targets[key] = t;
    this.parts[key] = group;
  }

  // -------------------------------------------------------------------------
  // 射线与光轴
  // -------------------------------------------------------------------------
  buildRays() {
    const mat = new THREE.LineBasicMaterial({
      color: 0xffc37b, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.rayMat = mat;
    const count = 5; // 5 条表示光束边缘 / 中心轴的线段
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3 * 2), 3));
    this.rayLines = new THREE.LineSegments(geo, mat);
    this.rayLines.renderOrder = 4;
    this.rayLines.frustumCulled = false;
    this.scene.add(this.rayLines);

    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.62, GEOM.AXIS_Y, 0),
      new THREE.Vector3(0.72, GEOM.AXIS_Y, 0)
    ]);
    this.axisMat = new THREE.LineDashedMaterial({
      color: 0x7dd9ff, transparent: true, opacity: 0.28, dashSize: 0.006, gapSize: 0.010, depthWrite: false
    });
    this.axisLine = new THREE.Line(axisGeo, this.axisMat);
    this.axisLine.computeLineDistances();
    this.scene.add(this.axisLine);
  }

  // -------------------------------------------------------------------------
  // 标注
  // -------------------------------------------------------------------------
  buildLabels() {
    const defs = [
      ['supports', this.parts.supports, LABEL_ANCHORS.supports],
      ['tube', this.parts.tube, LABEL_ANCHORS.tube],
      ['extension', this.parts.extension, LABEL_ANCHORS.extension],
      ['double', this.parts.double, LABEL_ANCHORS.double],
      ['single', this.parts.single, LABEL_ANCHORS.single],
      ['singleSlit', this.singleRotor, LABEL_ANCHORS.singleSlit],
      ['doubleSlit', this.parts.double, LABEL_ANCHORS.doubleSlit],
      ['lever', this.leverMoving, LABEL_ANCHORS.lever],
      ['pivot', this.leverGuide, LABEL_ANCHORS.pivot],
      ['observation', this.parts.observation, LABEL_ANCHORS.observation],
      ['measurement', this.parts.measurement, LABEL_ANCHORS.measurement],
      ['reticle', this.parts.measurement, LABEL_ANCHORS.reticle],
      ['ruler', this.measureRulerGroup, LABEL_ANCHORS.ruler],
      ['lamp', this.parts.lamp, LABEL_ANCHORS.lamp],
      ['lens', this.parts.lens, LABEL_ANCHORS.lens],
      ['filter', this.parts.single, LABEL_ANCHORS.filter],
      ['power', this.powerGroup, LABEL_ANCHORS.power],
      ['bench', this.benchGroup, LABEL_ANCHORS.bench]
    ];
    for (const [key, group, anchor] of defs) {
      const rule = LABEL_RULES[key];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'scene-label';
      el.dataset.part = key;
      el.innerHTML = `<span class="label-dot"></span><span class="label-text">${rule.text}</span>${rule.sub ? `<span class="label-sub">${rule.sub}</span>` : ''}`;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (this.cb.onLabelClick) this.cb.onLabelClick(key);
      });
      el.addEventListener('pointerenter', () => { this._hoverLabelKey = key; });
      el.addEventListener('pointerleave', () => { if (this._hoverLabelKey === key) this._hoverLabelKey = null; });
      typesetMath(el);
      const obj = new CSS2DObject(el);
      obj.position.set(...anchor);
      group.add(obj);
      this.labels[key] = { el, obj, rule, group };
    }
  }

  // -------------------------------------------------------------------------
  // 状态同步
  // -------------------------------------------------------------------------
  sync(state, opts = {}) {
    this.state = state;
    const { instant = false, profile = this.profile } = opts;
    if (profile) this.profile = profile;
    const L = state.L;
    const screenX = GEOM.X_DOUBLE + L / 1000;
    const s = state;

    // 位置目标
    this.setGroupTarget('supports', s.installed.supports ? [GEOM.SUPPORT_MID_X, GEOM.RAIL_Y, 0] : LOOSE.supports.p, s.installed.supports ? [0, 0, 0] : LOOSE.supports.q);
    const supportSpread = s.installed.supports ? 0.19 : 0.055;
    this.supportUnitTargets = [-supportSpread, supportSpread];
    this.setGroupTarget('tube', s.installed.tube ? [GEOM.X_TUBE_CENTER, GEOM.AXIS_Y, 0] : LOOSE.tube.p, s.installed.tube ? [0, 0, 0] : LOOSE.tube.q);
    this.setGroupTarget('extension', s.installed.extension ? [GEOM.X_EXT_CENTER, GEOM.AXIS_Y, 0] : LOOSE.extension.p, s.installed.extension ? [0, 0, 0] : LOOSE.extension.q);
    // 双缝刻线面相对双缝座中心向 -X 偏 12.5 mm；与分划板间距 L 从刻线面起算
    this.setGroupTarget('double', s.installed.double ? [GEOM.X_DOUBLE + GEOM.DOUBLE_SEAT_OFFSET, GEOM.AXIS_Y, 0] : LOOSE.double.p, s.installed.double ? [0, 0, 0] : LOOSE.double.q);
    const singleInstalled = !!s.installed.single;
    // 外壳和滤光片座固定，只有单缝片转子绕光轴旋转；拨杆绕固定在单缝筒上的转轴摆动，短臂经径向槽带动转子。
    this.setGroupTarget('single', singleInstalled ? [GEOM.X_SINGLE_CENTER, GEOM.AXIS_Y, 0] : LOOSE.single.p, singleInstalled ? [0, 0, 0] : LOOSE.single.q);
    // 状态约定：拨杆手柄向右为正、向左为负；单缝片转子的局部转角取相反号，
    // 这样“手柄向右 → 短臂向左 → 单缝片朝对应方向转”在画面与 2D 示意中一致。
    this.singleRotorTarget = -(s.slitAngle || 0) * Math.PI / 180;
    if (this.singleRotor && instant) this.singleRotor.rotation.x = this.singleRotorTarget;
    if (this.leverGuide) this.leverGuide.visible = singleInstalled;
    if (this.leverMoving) {
      this.leverMoving.visible = singleInstalled;
      // 初始/加载时直接同步到与单缝片摆臂槽一致的拨杆偏转
      if (instant) this.leverMoving.rotation.y = this.leverYawForRotor();
    }
    if (this.leverNudgeObj) {
      // 悬浮按钮是操作控件，不随“标注”开关隐藏；只在拨杆相关的引导步骤和自由模式出现
      const showNudge = singleInstalled && (s.mode === 'free' || [1, 2, 3].includes(s.step));
      this.leverNudgeObj.visible = showNudge;
      if (this.leverNudgeEl) this.leverNudgeEl.style.display = showNudge ? '' : 'none';
      if (this.leverNudgeValue) {
        const v = Number(s.slitAngle) || 0;
        this.leverNudgeValue.textContent = `${v > 0.0001 ? '+' : ''}${v.toFixed(1)}°`;
      }
      if (this.leverNudgeButtons) {
        this.leverNudgeButtons[0].disabled = (Number(s.slitAngle) || 0) <= -15;
        this.leverNudgeButtons[1].disabled = (Number(s.slitAngle) || 0) >= 15;
      }
    }
    // 毛玻璃屏的屏面（而非安装环中心）与分划板参考面同处 L 终点，保证两种观察头的 L 物理一致。
    this.setGroupTarget('observation', s.installed.observation ? [screenX - GEOM.OBS_SCREEN_OFFSET, GEOM.AXIS_Y, 0] : LOOSE.observation.p, s.installed.observation ? [0, 0, 0] : LOOSE.observation.q);
    const measInstalled = !!s.installed.measurement;
    this.setGroupTarget('measurement', measInstalled ? [screenX, GEOM.AXIS_Y, 0] : LOOSE.measurement.p, measInstalled ? [s.headRot || 0, 0, 0] : LOOSE.measurement.q);
    this.setGroupTarget('lamp', s.installed.lamp ? [s.lampX, GEOM.RAIL_Y, 0] : LOOSE.lamp.p, s.installed.lamp ? [0, 0, 0] : LOOSE.lamp.q);
    this.setGroupTarget('lens', s.installed.lens ? [s.lensX, GEOM.RAIL_Y, 0] : LOOSE.lens.p, s.installed.lens ? [0, 0, 0] : LOOSE.lens.q);

    // 灯头/透镜位置微调
    const headBaseY = GEOM.AXIS_Y - GEOM.RAIL_Y;
    this.lampHead.position.y = headBaseY + (s.lampY || 0);
    this.lampHead.position.z = s.lampZ || 0;
    this.lensHead.position.y = headBaseY + (s.lensY || 0);
    this.lensHead.position.z = s.lensZ || 0;
    // 单缝管旋转后，内部拨杆位置保持
    // 滤光片
    const f = FILTERS[s.filter] || FILTERS.white;
    const glass = this.filterGlass;
    glass.visible = s.filter !== 'white' && s.filter !== 'none';
    if (glass.visible) {
      glass.material.color.set(f.color);
      glass.material.emissive.set(f.color);
      glass.material.opacity = 0.56;
      glass.material.needsUpdate = true;
    }
    this.filterHolderGroup.visible = s.installed.single;
    // 双缝铭牌
    if (this._lastD !== s.d) {
      const tag = TEX.makeSlitTagTexture(s.d);
      if (this.doubleSlitTagMat.map) this.doubleSlitTagMat.map.dispose();
      this.doubleSlitTagMat.map = tag;
      this.doubleSlitTagMat.needsUpdate = true;
      this._lastD = s.d;
    }
    if (this.doubleSlitMasks) {
      this.doubleSlitMasks[0.250].visible = Math.abs(s.d - 0.250) < 1e-6;
      this.doubleSlitMasks[0.200].visible = Math.abs(s.d - 0.200) < 1e-6;
    }
    // 电源
    const power = !!(s.powerOn && s.leadsConnected && s.installed.lamp);
    this.ledPowerMat.emissiveIntensity = power ? 2.4 : 0.0;
    this.ledPowerMat.color.set(power ? 0x1b5a36 : 0x163a27);
    this.ledPowerHalo.material.opacity = power ? 0.10 : 0.0;
    this.switchRocker.rotation.x = s.powerOn ? -0.32 : 0.28;
    this.knobGroup.rotation.z = -2.35 + (Math.max(0, Math.min(8, (s.voltage - 2) / 2)) / 7) * 4.70;
    // 读数机构：游标头与螺旋测微头共用手轮/目镜，按类型显示对应机构
    const readingClamped = Math.max(0, Math.min(20, s.reading || 0));
    const useMicrometer = s.headType === 'micrometer';
    if (this.measurementVernierGroup) this.measurementVernierGroup.visible = !useMicrometer;
    if (this.measurementMicrometerGroup) this.measurementMicrometerGroup.visible = useMicrometer;
    // 游标零点在主尺上的位置：主尺零刻度 z=+35 mm 起，向右侧(-z)移动读数；
    // 游标尺长 49 mm（50 分度），游标零点在其 +z 端。
    if (this.vernierGroup) {
      this.vernierGroup.position.z = this.vernierZeroZ - readingClamped / 1000 - this.vernierHalfLen;
    }
    if (this.micrometerThimble) {
      // 微分筒读数边缘位于套筒刻度的读数处；0 在左，读数增大时微分筒向右(-z)移动。
      const fracHalf = ((readingClamped / 0.5) % 1 + 1) % 1;
      this.micrometerThimble.position.set(this.micrometerAxisX, this.micrometerAxisY, 0.025 - readingClamped / 1000);
      this.micrometerThimble.rotation.z = fracHalf * Math.PI * 2 - Math.PI;
    }
    this.wheelGroup.rotation.x = -(s.reading || 0) * 0.32;
    // 灯丝与灯泡
    const quality = opts.quality || null;
    const pFactor = power ? Math.pow(Math.min(16, Math.max(0, s.voltage)) / 12, 3.1) : 0;
    this.bulbGlowMat.opacity = power ? Math.min(0.9, 0.16 + 0.74 * pFactor) : 0;
    this.bulbGlow.scale.setScalar(0.13 + 0.11 * pFactor);
    this.bulbLight.intensity = power ? (0.25 + 2.3 * pFactor) : 0;
    this.filamentMat.color.setRGB(power ? (0.85 + 0.15 * pFactor) : 0.16, power ? (0.55 + 0.35 * pFactor) : 0.11, power ? (0.3 + 0.5 * pFactor) : 0.06);
    this.materials.glassBulb.emissiveIntensity = power ? 0.35 + 0.95 * pFactor : 0.0;
    this.materials.glassBulb.opacity = power ? 0.19 : 0.25;
    // 目镜调焦
    this.focusRing.rotation.x = (s.focus || 0) * Math.PI * 1.8;
    // 视场屏
    this.updateScreenTexture(s, quality);
    // 射线
    this.updateRays(s, quality, screenX);
    // 光学部件外观
    this.updateObscuration(s);
    // 标注
    this.updateLabels(s);
    if (this.labels && this.labels.measurement) {
      const sub = this.labels.measurement.el.querySelector('.label-sub');
      const labelKey = useMicrometer ? 'micro' : 'vernier';
      if (sub && this._lastHeadType !== labelKey) {
        this._lastHeadType = labelKey;
        sub.innerHTML = useMicrometer
          ? '螺旋测微 \\(0.01\\ \\mathrm{mm}\\) · \\(0\\text{–}20\\ \\mathrm{mm}\\)'
          : '游标 \\(0.02\\ \\mathrm{mm}\\) · \\(0\\text{–}20\\ \\mathrm{mm}\\)';
        typesetMath(sub);
      }
    }
    // 1 m 钢直尺只在“测量 L”一步或自由探究中显示。
    // 未吸附时整体向左错开；点击吸附后滑到零刻度对准双缝刻线面，红线始终固定在分划板参考面。
    if (this.measureRulerGroup) {
      const showRuler = s.mode === 'free' || (s.mode === 'guided' && s.step === 4);
      this.measureRulerGroup.visible = showRuler;
      const targetX = this.measureRulerCenterX + (s.lengthRulerAligned ? 0 : -this.measureRulerOffset);
      this.measureRulerTargetX = targetX;
      // “吸附”取瞬间到位，避免低帧率设备上读数迟迟不出现；配合右侧读数提示给出即时反馈。
      this.measureRulerGroup.position.x = targetX;
      if (this.lRulerPointer) {
        this.lRulerPointer.position.x = screenX - this.measureRulerGroup.position.x;
        this.lRulerPointer.visible = !!(showRuler && s.lengthRulerAligned);
      }
      // 让 3D 标签在“未吸附/已吸附”之间给出明确提示
      if (this.labels.ruler) {
        const title = this.labels.ruler.el.querySelector('.label-text');
        const want = s.lengthRulerAligned ? '1 m 钢直尺 · 已对准' : '1 m 钢直尺 · 点击吸附';
        if (title && title.textContent !== want) title.textContent = want;
        const sub = this.labels.ruler.el.querySelector('.label-sub');
        const wantSub = s.lengthRulerAligned ? '零刻度已对准双缝刻线面' : '点击自动吸附到双缝刻线面';
        if (sub && sub.textContent !== wantSub) sub.textContent = wantSub;
      }
    }
    // 导线
    this.updateWires(s);

    if (instant) this.snapAll();
    if (opts.fastLamp && this.drag) {
      // 拖动时直接跟手
    }
  }

  // 拨杆支点固定：单缝片摆臂转过 φ 时，短臂销在径向槽中的横向位移为 R·tanφ。
  // 短臂长度 a，则拨杆整体绕竖直转轴的偏转为 atan(R·tanφ/a)；长臂/手柄自然反向。
  leverYawForRotor() {
    if (!this.singleRotor || !this.leverPivotToBar) return 0;
    return Math.atan((this.leverPinR * Math.tan(this.singleRotor.rotation.x)) / this.leverPivotToBar);
  }

  // 当前拨杆手柄投影到屏幕的位置；deltaStateDeg 为状态角增量（正值 = 手柄向右）。
  // 只用于拖动求切向，不提交渲染循环状态；完成后恢复转子/拨杆角度和矩阵。
  leverKnobScreenAt(deltaStateDeg = 0) {
    if (!this.singleRotor || !this.leverMoving || !this.leverKnob) return null;
    const savedRotor = this.singleRotor.rotation.x;
    const savedYaw = this.leverMoving.rotation.y;
    const changed = Math.abs(deltaStateDeg) > 1e-9;
    if (changed) {
      this.singleRotor.rotation.x = savedRotor - deltaStateDeg * Math.PI / 180;
      this.leverMoving.rotation.y = this.leverYawForRotor();
      this.parts.single.updateMatrixWorld(true);
    }
    const world = this.leverKnob.getWorldPosition(new THREE.Vector3());
    const p = world.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const result = {
      x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-p.y * 0.5 + 0.5) * rect.height
    };
    if (changed) {
      this.singleRotor.rotation.x = savedRotor;
      this.leverMoving.rotation.y = savedYaw;
      this.parts.single.updateMatrixWorld(true);
    }
    return result;
  }

  // 大屏触控：虚拟摇杆的持续输入（x 向右、y 向上为正，范围 -1~1）
  setCameraInput(kind, x = 0, y = 0) {
    if (!this.cameraInput) return;
    if (kind === 'orbit') { this.cameraInput.orbitX = x; this.cameraInput.orbitY = y; }
    else if (kind === 'pan') { this.cameraInput.panX = x; this.cameraInput.panY = y; }
    if (Math.abs(x) > 0.001 || Math.abs(y) > 0.001) this.viewTween = null;
  }

  clearCameraInput() {
    if (!this.cameraInput) return;
    this.cameraInput.orbitX = 0; this.cameraInput.orbitY = 0;
    this.cameraInput.panX = 0; this.cameraInput.panY = 0;
  }

  zoomCamera(factor = 1) {
    if (!this.camera || !this.controls) return;
    this.viewTween = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = Math.max(0.001, offset.length());
    const next = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, distance * factor));
    offset.setLength(next);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  nudgeCameraOrbit(dThetaDeg = 0, dPhiDeg = 0) {
    if (!this.camera || !this.controls) return;
    this.viewTween = null;
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += dThetaDeg * Math.PI / 180;
    sph.phi += dPhiDeg * Math.PI / 180;
    sph.phi = Math.max(this.controls.minPolarAngle, Math.min(this.controls.maxPolarAngle, sph.phi));
    offset.setFromSpherical(sph);
    this.camera.position.copy(target).add(offset);
  }

  nudgeCameraPan(ndcX = 0, ndcY = 0) {
    if (!this.camera || !this.controls) return;
    this.viewTween = null;
    const target = this.controls.target;
    const distance = this.camera.position.distanceTo(target);
    const amount = Math.max(0.025, Math.min(0.22, distance * 0.15));
    this.camera.updateMatrixWorld(true);
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const move = right.multiplyScalar(ndcX * amount).add(up.multiplyScalar(ndcY * amount));
    this.camera.position.add(move);
    target.add(move);
  }

  setGroupTarget(key, p, q) {
    const t = this.targets[key];
    if (!t) return;
    t.p.set(p[0], p[1], p[2]);
    t.q.setFromEuler(new THREE.Euler(q[0] * Math.PI / 180, q[1] * Math.PI / 180, q[2] * Math.PI / 180, 'XYZ'));
  }

  snapAll() {
    for (const key of Object.keys(this.targets)) {
      const g = this.parts[key], t = this.targets[key];
      g.position.copy(t.p);
      g.quaternion.copy(t.q);
    }
    if (this.supportUnits && this.supportUnitTargets) {
      this.supportUnits.forEach((unit, i) => { unit.position.x = this.supportUnitTargets[i]; });
    }
  }

  updateScreenTexture(s, quality) {
    if (!quality) return;
    const obsInstalled = !!s.installed.observation;
    if (!obsInstalled) return;
    const contrast = quality.contrast;
    const illum = quality.illumination;
    const key = [s.filter, s.d, s.L, contrast.toFixed(3), illum.toFixed(3), s.powerOn ? 1 : 0].join('|');
    if (key === this._lastScreenKey) return;
    this._lastScreenKey = key;
    drawGroundGlassScreen(this.screenCanvas, this.profile, {
      contrast, illum: Math.min(1, Math.pow(illum, 0.82)), centerOffset: 0, fieldWidth: 32
    });
    this.screenTexture.needsUpdate = true;
  }

  updateObscuration(s) {
    // 剖视模式：遮光管变为半透明，显露出内部光束与结构
    const cut = !!s.cutaway;
    for (const mat of [this.materials.tubeMetal, this.materials.tubeInner]) {
      mat.transparent = cut;
      mat.opacity = cut ? (mat === this.materials.tubeMetal ? 0.20 : 0.10) : 1;
      mat.depthWrite = !cut;
      mat.needsUpdate = true;
    }
    // 打开“剖视”时，除遮光管外再隐去单缝筒、滤光片座和双缝座外壳，露出单缝片、双缝片和拨杆连接
    if (this.singleShell) this.singleShell.visible = !cut;
    if (this.doubleShell) this.doubleShell.visible = !cut;
    if (this.filterHolderGroup) this.filterHolderGroup.visible = !cut;
    // 单缝铬版在剖视时半透明，使后方双缝片的两条缝同时可见
    if (this.singleSlitMaskMat) {
      this.singleSlitMaskMat.transparent = cut;
      this.singleSlitMaskMat.opacity = cut ? 0.52 : 1;
      this.singleSlitMaskMat.depthWrite = !cut;
      this.singleSlitMaskMat.needsUpdate = true;
    }
    this.axisLine.visible = !!s.raysVisible;
    this.rayLines.visible = !!s.powerOn && !!s.leadsConnected && !!s.installed.lamp && !!s.installed.lens && s.raysVisible;
  }

  updateRays(s, quality, screenX) {
    if (!this.rayLines) return;
    const visible = !!s.powerOn && !!s.leadsConnected && !!s.installed.lamp && !!s.installed.lens && !!s.raysVisible;
    this.rayLines.visible = visible;
    this.axisLine.visible = !!s.raysVisible;
    if (!visible) return;
    const A = GEOM.AXIS_Y;
    const lampX = s.lampX, lensX = s.lensX, slitX = GEOM.X_SINGLE;
    const lampY = A + (s.lampY || 0), lampZ = s.lampZ || 0;
    const lensY = A + (s.lensY || 0), lensZ = s.lensZ || 0;
    const lensR = 0.0155, slitR = 0.008;
    // 三段光束的上下边缘
    const pts = [
      // 灯丝 -> 透镜
      lampX, lampY, lampZ, lensX, lensY + lensR, lensZ,
      lampX, lampY, lampZ, lensX, lensY - lensR, lensZ,
      // 透镜 -> 单缝
      lensX, lensY + lensR, lensZ, slitX, A + slitR, 0,
      lensX, lensY - lensR, lensZ, slitX, A - slitR, 0,
      // 单缝 -> 双缝 -> 屏（中心轴）
      slitX, A, 0, screenX, A, 0
    ];
    const attr = this.rayLines.geometry.attributes.position;
    attr.array.set(pts);
    attr.needsUpdate = true;
    this.rayLines.geometry.setDrawRange(0, 10);
    // 颜色随滤光片变化（仅作为可视化提示）
    const col = new THREE.Color(FILTERS[s.filter]?.color || '#ffc37b');
    this.rayMat.color.copy(col).lerp(new THREE.Color(0xffd49a), 0.35);
    this.rayMat.opacity = 0.28 + 0.15 * Math.min(1, quality ? quality.power : 0);
    this.rayLines.geometry.computeBoundingSphere();
  }

  updateWires(s) {
    const show = !!s.leadsConnected && !!s.installed.lamp;
    if (!show) {
      if (this.wireGroup) this.wireGroup.visible = false;
      this._lastWiresKey = '';
      return;
    }
    this.wireGroup.visible = true;
    const lampBase = this.lampGroup.position;
    const lampHeadY = GEOM.AXIS_Y - GEOM.RAIL_Y;
    const lampOffsetY = s.lampY || 0;
    const lampOffsetZ = s.lampZ || 0;
    const startZ = GEOM.POWER.z + TEX.PS_LAYOUT.depth / 2 + 0.043;
    const startRed = new THREE.Vector3(GEOM.POWER.x + TEX.PS_LAYOUT.termRed.x, GEOM.POWER.y + TEX.PS_LAYOUT.termRed.y, startZ);
    const startBlack = new THREE.Vector3(GEOM.POWER.x + TEX.PS_LAYOUT.termBlack.x, GEOM.POWER.y + TEX.PS_LAYOUT.termBlack.y, startZ);
    // 红、黑两根导线分别接到灯泡两侧的接线柱；交换左右端可避免两根线在空中交叉
    const endRed = new THREE.Vector3(lampBase.x - 0.027, lampBase.y + lampHeadY - 0.030 + lampOffsetY, lampOffsetZ + 0.010);
    const endBlack = new THREE.Vector3(lampBase.x + 0.027, lampBase.y + lampHeadY - 0.030 + lampOffsetY, lampOffsetZ + 0.010);
    const key = [lampBase.x.toFixed(3), lampOffsetY.toFixed(3), lampOffsetZ.toFixed(3), s.powerOn ? 1 : 0].join('|');
    if (key === this._lastWiresKey) return;
    this._lastWiresKey = key;

    // 导线全程保持在台面以上：端子 → 自然下垂到台面 → 沿器材前方走线 → 从正面弯上灯头接线柱。
    const floorY = GEOM.TABLE_Y + 0.0085; // 台面/胶垫表面以上约 4–6 mm，避免穿模
    const buildCurve = (start, end, lane) => {
      const zExtra = lane * 0.012;
      const xMidA = start.x + (end.x - start.x) * 0.28;
      const xMidB = start.x + (end.x - start.x) * 0.62;
      const pts = [
        start.clone().add(new THREE.Vector3(0, 0.001, 0.010)),
        start.clone().add(new THREE.Vector3(0.004, -0.002, 0.032)),
        new THREE.Vector3(start.x + 0.014, floorY, startZ + 0.060 + lane * 0.005),
        new THREE.Vector3(xMidA, floorY + 0.002, 0.365 + zExtra),
        new THREE.Vector3(xMidB, floorY + 0.001, 0.305 + zExtra),
        new THREE.Vector3(end.x - 0.062, floorY + 0.006, 0.230 + zExtra),
        new THREE.Vector3(end.x - 0.024, floorY + 0.050, 0.150 + zExtra),
        new THREE.Vector3(end.x - 0.006, 0.920 + lampOffsetY, 0.090 + zExtra),
        new THREE.Vector3(end.x, end.y - 0.030, 0.050 + zExtra),
        end
      ];
      return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    };
    const curves = [
      ['red', buildCurve(startRed, endRed, 0), this.wireRedMat],
      ['black', buildCurve(startBlack, endBlack, 1), this.wireBlackMat]
    ];
    for (const [key, curve, mat] of curves) {
      const old = this.wires[key];
      if (old) { this.wireGroup.remove(old); old.geometry.dispose(); }
      const geom = new THREE.TubeGeometry(curve, 84, 0.0027, 8, false);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.wireGroup.add(mesh);
      this.wires[key] = mesh;
    }
  }

  updateLabels(s) {
    if (s.labelsVisible === false) {
      for (const k of Object.keys(this.labels)) {
        this.labels[k].obj.visible = false;
        this.labels[k].el.style.display = 'none';
      }
      return;
    }
    for (const key of Object.keys(this.labels)) {
      const { el, obj, rule } = this.labels[key];
      let show = true;
      if (s.labelsVisible === false) show = false;
      else if (rule.steps !== 'all') {
        if (s.mode === 'guided') show = rule.steps.includes(s.step);
        else show = true;
      }
      if (show && s.mode === 'guided') {
        if (key === 'power' || key === 'bench') { /* 常显 */ }
        else if (key === 'filter') show = !!s.installed.single;
        else if (key === 'lever') show = !!s.installed.single;
        else if (key === 'ruler') show = s.step === 4;
        else if (key === 'reticle') show = !!s.installed.measurement;
        else if (key === 'pivot') show = !!s.installed.single;
        else if (key === 'singleSlit') show = !!s.installed.single;
        else if (key === 'doubleSlit') show = !!s.installed.double;
        else if (key === 'observation') show = !!s.installed.observation || !!(rule.looseFor && rule.looseFor.includes(s.step));
        else {
          const installed = !!s.installed[key];
          if (key === 'measurement') show = installed || (rule.looseFor && rule.looseFor.includes(s.step));
          else show = installed || !!(rule.looseFor && rule.looseFor.includes(s.step)) || (rule.steps.includes(0) && s.step === 0);
        }
      }
      if (show && s.mode === 'free') {
        if (key === 'power' || key === 'bench') show = true;
        else if (key === 'filter') show = !!s.installed.single;
        else if (key === 'ruler') show = true;
        else if (key === 'reticle') show = !!s.installed.measurement;
        else if (key === 'lever') show = !!s.installed.single;
        else if (key === 'pivot') show = !!s.installed.single;
        else if (key === 'singleSlit') show = !!s.installed.single;
        else if (key === 'doubleSlit') show = !!s.installed.double;
        else if (key === 'observation') show = true;
        else show = !!s.installed[key] || key === 'supports' || key === 'tube';
      }
      // 单/双缝片只在剖视时标注，避免常规视图标签过密
      if (rule.cutawayOnly && !s.cutaway) show = false;
      if (key === 'filter' && s.cutaway) show = false;
      obj.visible = show;
      el.style.display = show ? '' : 'none';
      el.classList.toggle('label-compact', key === 'power' || key === 'bench' || !!rule.compact);
    }
  }

  // -------------------------------------------------------------------------
  // 交互
  // -------------------------------------------------------------------------
  rayFromEvent(ev) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer = this.pointer || new THREE.Vector2();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster = this.raycaster || new THREE.Raycaster();
    this.raycaster.setFromCamera(this.pointer, this.camera);
    // Raycaster 不会跳过 visible=false 的对象；这里按祖先链过滤，避免隐藏的拨杆/量角机构抢命中。
    return this.raycaster.intersectObjects(this.hitMeshes, false).filter(hit => {
      let o = hit.object;
      while (o) {
        if (o.visible === false) return false;
        o = o.parent;
      }
      return true;
    });
  }

  setupInteractions() {
    const el = this.renderer.domElement;
    this._onPointerDownCapture = (ev) => {
      if (ev.button !== 0) return;
      const hits = this.rayFromEvent(ev);
      if (!hits.length) return;
      const obj = hits[0].object;
      const drag = obj.userData.drag;
      if (!drag) return;
      if ((drag === 'lampX' && !(this.state && this.state.installed.lamp)) ||
          (drag === 'lensX' && !(this.state && this.state.installed.lens)) ||
          (drag === 'slitAngle' && !(this.state && this.state.installed.single)) ||
          (drag === 'reading' && !(this.state && this.state.installed.measurement)) ||
          (drag === 'headRot' && !(this.state && this.state.installed.measurement))) return;
      this._suppressClick = true;
      ev.stopImmediatePropagation();
      ev.preventDefault();
      this.controls.enabled = false;
      el.setPointerCapture?.(ev.pointerId);
      this.drag = {
        kind: drag,
        pointerId: ev.pointerId,
        startX: ev.clientX,
        lastX: ev.clientX,
        startY: ev.clientY,
        lastY: ev.clientY,
        startReading: this.state?.reading ?? 5,
        startAngle: this.state?.slitAngle ?? 0
      };
      if (drag === 'headRot') {
        // 沿圆环拧动：记录转轴/目镜在屏幕上的投影中心与起始极角
        let pivot = hits[0].object;
        while (pivot && !pivot.userData?.dragPivot) pivot = pivot.parent;
        const centerWorld = (pivot || this.parts.measurement).getWorldPosition(new THREE.Vector3());
        const projected = centerWorld.clone().project(this.camera);
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.drag.centerX = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
        this.drag.centerY = rect.top + (-projected.y * 0.5 + 0.5) * rect.height;
        this.drag.lastAngle = Math.atan2(ev.clientY - this.drag.centerY, ev.clientX - this.drag.centerX);
      }
      if (drag === 'lampX' || drag === 'lensX') {
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        dir.y = 0;
        if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
        dir.normalize();
        const originX = this.state ? (drag === 'lampX' ? this.state.lampX : this.state.lensX) : 0;
        this.drag.planeNormal = dir.clone();
        this.drag.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(dir, new THREE.Vector3(originX, GEOM.RAIL_Y + 0.06, 0));
      }
      // 取消相机飞行
      this.viewTween = null;
    };
    el.addEventListener('pointerdown', this._onPointerDownCapture, true);

    this._onPointerMove = (ev) => {
      if (this.drag) {
        this.handleDragMove(ev);
        return;
      }
      // 悬停检测（节流）
      if (this._hoverRaf) return;
      this._hoverRaf = requestAnimationFrame(() => {
        this._hoverRaf = 0;
        if (!this.state) return;
        const hits = this.rayFromEvent(ev);
        let cursor = 'default';
        let text = '';
        if (hits.length) {
          const d = hits[0].object.userData;
          if (d.drag) {
            const kind = d.drag;
            const ok = !((kind === 'lampX' && !this.state.installed.lamp) ||
              (kind === 'lensX' && !this.state.installed.lens) ||
              (kind === 'slitAngle' && !this.state.installed.single) ||
              (kind === 'reading' && !this.state.installed.measurement) ||
              (kind === 'headRot' && !this.state.installed.measurement));
            if (ok) {
              cursor = 'grab';
              text = kind === 'slitAngle' ? '沿拨杆手柄弧线拖动（上下/左右均可）：手柄与短臂绕固定转轴反向；也可点 ◀ / ▶ 悬浮按钮'
                : kind === 'reading' ? '拖动手轮：移动分划板并读取位置'
                : kind === 'headRot' ? '按住目镜外环沿圆周拖动：绕光轴转动测量头，使分划线与条纹平行'
                : kind === 'lampX' ? '拖动光源：沿光具座调节灯丝位置' : '拖动透镜：沿光具座调节透镜位置';
            }
          }
          if (cursor === 'default') {
            const kind = d.hit?.kind;
            cursor = 'pointer';
            if (kind === 'powerVoltage') text = '点击旋钮：切换电压档位';
            else if (kind === 'powerSwitch') text = '点击开关：接通 / 断开电源';
            else if (kind === 'filterCycle') text = '点击滤光片座：切换滤光片';
            else if (kind === 'rulerSnap') text = '点击钢直尺：自动吸附到双缝刻线面';
            else if (kind === 'part') {
              const part = d.hit.part;
              if (!this.state.installed[part] && part !== 'power') text = '点击：把该器材安装到实验台上';
              else if (part === 'double') text = '点击：在 d = 0.250 / 0.200 mm 之间换用双缝';
              else if (part === 'power') text = 'J1202 学生电源';
              else text = '点击查看该器材';
              if (d.drag) cursor = 'grab';
            }
          }
        }
        el.style.cursor = cursor;
        if (this.cb.onHover) this.cb.onHover(text || null);
      });
    };
    window.addEventListener('pointermove', this._onPointerMove);

    this._onPointerUp = (ev) => {
      if (!this.drag) return;
      const kind = this.drag.kind;
      this.drag = null;
      this.controls.enabled = true;
      try { el.releasePointerCapture?.(ev.pointerId); } catch (e) {}
      el.style.cursor = 'grab';
      if (this.cb.onDragEnd) this.cb.onDragEnd(kind);
    };
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);

    el.addEventListener('click', (ev) => {
      if (this._suppressClick) { this._suppressClick = false; return; }
      const hits = this.rayFromEvent(ev);
      if (!hits.length) return;
      const d = hits[0].object.userData;
      if (!d.hit) return;
      const h = d.hit;
      if (h.kind === 'powerVoltage') { this.cb.onPowerVoltage?.(); return; }
      if (h.kind === 'powerSwitch') { this.cb.onPowerSwitch?.(); return; }
      if (h.kind === 'filterCycle') { this.cb.onFilterCycle?.(); return; }
      if (h.kind === 'rulerSnap') { this.cb.onRulerSnap?.(); return; }
      if (h.kind === 'part') {
        if (h.part === 'power') { this.cb.onPartClick?.('power', true); return; }
        this.cb.onPartClick?.(h.part, !!(this.state && this.state.installed[h.part]));
      }
    });
    el.addEventListener('contextmenu', e => e.preventDefault());

    // 双击舞台空白返回概览
    el.addEventListener('dblclick', (ev) => {
      const hits = this.rayFromEvent(ev);
      if (!hits.length) {
        if (this.cb.onResetView) this.cb.onResetView();
        else this.setView('overview');
      }
    });
  }

  handleDragMove(ev) {
    if (!this.drag) return;
    const dx = ev.clientX - this.drag.lastX;
    const dy = ev.clientY - this.drag.lastY;
    this.drag.lastX = ev.clientX;
    this.drag.lastY = ev.clientY;
    if (this.drag.kind === 'reading') {
      const cur = this.state ? this.state.reading : 5;
      const next = cur - dx * 0.012;
      this.cb.onDrag?.('reading', next);
    } else if (this.drag.kind === 'slitAngle') {
      const cur = this.state ? this.state.slitAngle : 0;
      // 拨杆绕竖直转轴摆动，画面中手柄可能沿水平、竖直或斜向走弧线；
      // 用“手柄状态 +1° 的屏幕投影切向”投影指针位移，使任何视角下沿手柄弧线拖动都能双向调节。
      const p0 = this.leverKnobScreenAt(0);
      const p1 = this.leverKnobScreenAt(1);
      if (p0 && p1) {
        const tx = p1.x - p0.x;
        const ty = p1.y - p0.y;
        const len2 = tx * tx + ty * ty;
        if (len2 > 0.25) {
          const deltaDeg = (dx * tx + dy * ty) / len2;
          this.cb.onDrag?.('slitAngle', cur + deltaDeg);
        } else {
          // 极少数端视方向手柄路径退化，退回水平拖动
          this.cb.onDrag?.('slitAngle', cur + dx * 0.24);
        }
      } else {
        this.cb.onDrag?.('slitAngle', cur + dx * 0.24);
      }
    } else if (this.drag.kind === 'headRot') {
      // 按鼠标绕圆环中心的极角变化来转动测量头，而不是简单的左右拖动
      const angle = Math.atan2(ev.clientY - this.drag.centerY, ev.clientX - this.drag.centerX);
      let d = angle - this.drag.lastAngle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.drag.lastAngle = angle;
      const cur = this.state ? this.state.headRot : 0;
      // 屏幕坐标 y 向下；顺时针拖动（极角增大）时三维绕 +X 的画面转向为逆时针，需要取反
      this.cb.onDrag?.('headRot', cur - d * 180 / Math.PI);
    } else if (this.drag.kind === 'lampX' || this.drag.kind === 'lensX') {
      this.rayFromEvent(ev);
      if (!this.raycaster.ray || !this.drag.plane) return;
      const hit = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.drag.plane, hit)) return;
      // 将交点投影回 X 轴
      this.cb.onDrag?.(this.drag.kind, hit.x);
    }
  }

  // -------------------------------------------------------------------------
  // 视角
  // -------------------------------------------------------------------------
  setView(name, opts = {}) {
    const preset = VIEW_PRESETS[name] || VIEW_PRESETS.overview;
    const tar = new THREE.Vector3(...preset.target);
    const pos = new THREE.Vector3(...preset.pos);
    // 测量头/观察系统在 L 改变时会沿光轴移动，测量头视角跟着平移
    if (name === 'head' && this.state) {
      const dx = this.state.L / 1000 - 0.7;
      tar.x += dx; pos.x += dx;
    }
    // 窄舞台时按比例后退，避免关键器材被侧栏或画面边缘裁掉
    const aspect = this.camera.aspect || 1.19;
    const fit = Math.max(1, Math.min(1.32, 1.17 / aspect));
    if (fit > 1.001) pos.sub(tar).multiplyScalar(fit).add(tar);
    if (opts.instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(tar);
      this.controls.update();
      this.viewTween = null;
      return;
    }
    this.viewTween = {
      t0: performance.now(),
      dur: opts.duration || 760,
      fromPos: this.camera.position.clone(),
      toPos: pos,
      fromTarget: this.controls.target.clone(),
      toTarget: tar
    };
  }

  focusPart(part) {
    const map = {
      power: 'source', lamp: 'source', lens: 'source', filter: 'source',
      double: 'slits', single: 'slits', tube: 'overview', extension: 'overview',
      supports: 'bench', observation: 'head', measurement: 'head', bench: 'overview'
    };
    this.setView(map[part] || 'overview');
  }

  setLabelsVisible(v) {
    this._labelsVisible = v;
  }

  // -------------------------------------------------------------------------
  // 尺寸与渲染循环
  // -------------------------------------------------------------------------
  setupResize() {
    this.resize = this.resize.bind(this);
    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(this.resize);
      this._ro.observe(this.host);
    }
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (w < 2 || h < 2) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setPaused(paused) {
    this.paused = !!paused;
    if (!this.paused) this.clock.getDelta();
  }

  animate() {
    this.raf = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    // 打开弹层时暂停三维渲染，把 GPU/CPU 留给原理动画与数据面板
    if (this.paused) return;
    // 相机飞行
    if (this.viewTween) {
      const tw = this.viewTween;
      const u = (performance.now() - tw.t0) / tw.dur;
      const e = smoothstep01(u);
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
      this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
      if (u >= 1) this.viewTween = null;
    }
    // 部件移动
    const alpha = 1 - Math.exp(-dt * 13.0);
    for (const key of Object.keys(this.targets)) {
      const g = this.parts[key], t = this.targets[key];
      if (!g) continue;
      let a = alpha;
      if (this.drag && ((this.drag.kind === 'lampX' && key === 'lamp') || (this.drag.kind === 'lensX' && key === 'lens'))) a = 1;
      g.position.lerp(t.p, a);
      g.quaternion.slerp(t.q, a);
    }
    if (this.supportUnits && this.supportUnitTargets) {
      this.supportUnits.forEach((unit, i) => {
        const targetX = this.supportUnitTargets[i];
        unit.position.x += (targetX - unit.position.x) * alpha;
      });
    }
    // 单缝片转子平滑转动；拨杆绕固定转轴反向摆动，短臂始终落在转子径向槽内
    if (this.singleRotor) {
      this.singleRotor.rotation.x += (this.singleRotorTarget - this.singleRotor.rotation.x) * alpha;
      if (this.leverMoving) this.leverMoving.rotation.y = this.leverYawForRotor();
    }
    // 触控摇杆：持续调整视角（相机围绕目标点转动 / 沿画面平移）
    const ci = this.cameraInput;
    if (ci && (Math.abs(ci.orbitX) + Math.abs(ci.orbitY) + Math.abs(ci.panX) + Math.abs(ci.panY) > 0.001)) {
      this.viewTween = null;
      const target = this.controls.target;
      const offset = this.camera.position.clone().sub(target);
      if (Math.abs(ci.orbitX) + Math.abs(ci.orbitY) > 0.001) {
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= ci.orbitX * 1.45 * dt;
        sph.phi -= ci.orbitY * 1.15 * dt;
        sph.phi = Math.max(this.controls.minPolarAngle, Math.min(this.controls.maxPolarAngle, sph.phi));
        offset.setFromSpherical(sph);
        this.camera.position.copy(target).add(offset);
      }
      if (Math.abs(ci.panX) + Math.abs(ci.panY) > 0.001) {
        this.camera.updateMatrixWorld(true);
        const panDist = this.camera.position.distanceTo(target);
        const speed = Math.max(0.16, Math.min(1.05, panDist * 0.82)) * dt;
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
        const move = right.multiplyScalar(ci.panX * speed).add(up.multiplyScalar(ci.panY * speed));
        this.camera.position.add(move);
        target.add(move);
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    this.declutterLabels();
  }

  // CSS2D 标注没有自动避让：同一帧按屏幕矩形检测重叠，优先保留重要器材的标签。
  declutterLabels() {
    const items = [];
    for (const key of Object.keys(this.labels)) {
      const entry = this.labels[key];
      const el = entry.el;
      if (!entry.obj.visible) { el.style.visibility = ''; continue; }
      el.style.visibility = '';
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      items.push({
        key, el,
        priority: (this._hoverLabelKey === key ? 10000 : 0) + (LABEL_PRIORITY[key] || 50),
        rect: { left: r.left - 4, right: r.right + 4, top: r.top - 2, bottom: r.bottom + 2 }
      });
    }
    items.sort((a, b) => b.priority - a.priority);
    const placed = [];
    for (const item of items) {
      const r = item.rect;
      let overlap = false;
      for (const p of placed) {
        if (!(r.right < p.left || r.left > p.right || r.bottom < p.top || r.top > p.bottom)) { overlap = true; break; }
      }
      if (overlap) item.el.style.visibility = 'hidden';
      else placed.push(r);
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('resize', this.resize);
    this._ro?.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.envRT) this.envRT.dispose();
  }
}
