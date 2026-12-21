import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const root = process.cwd();
const htmlPath = path.resolve(process.argv[2] || '双缝干涉测波长_3D交互课件.html');
const shots = path.join(root, '_work', 'ui-shots');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox']
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
const errors = [];
page.on('console', msg => { if (msg.type() === 'error') errors.push('CONSOLE: ' + msg.text()); });
page.on('pageerror', err => errors.push('PAGEERROR: ' + err.message));
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
await page.waitForFunction(() => window.DoubleSlitCourseware?.getState, null, { timeout: 30000 });
await page.waitForTimeout(1000);
const state = () => page.evaluate(() => window.DoubleSlitCourseware.getState());
const api = (name, ...args) => page.evaluate(([name, args]) => window.DoubleSlitCourseware.actions[name](...args), [name, args]);

await api('setMode', 'free');
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 });
await page.waitForTimeout(300);
console.log('free state', await state().then(s => ({ mode: s.mode, power: s.powerOn, v: s.voltage, filter: s.filter, d: s.d, reading: s.reading, obs: s.installed.observation, meas: s.installed.measurement })));

const project = async (key) => page.evaluate((key) => {
  const sc = window.DoubleSlitCourseware.getScene();
  const map = {
    knob: sc.knobGroup, powerSwitch: sc.switchGroup, filter: sc.filterHolderGroup,
    double: sc.parts.double, lever: sc.leverKnob, wheel: sc.wheelGroup, lamp: sc.lampHead,
    lens: sc.lensHead, measurement: sc.parts.measurement, screen: sc.screenMesh
  };
  const obj = map[key];
  if (!obj) return null;
  const V = obj.position.constructor;
  const v = obj.getWorldPosition(new V()).project(sc.camera);
  const c = document.querySelector('.webgl-canvas');
  const r = c.getBoundingClientRect();
  return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height, ndc: [v.x, v.y, v.z] };
}, key);
// 等待一个三维对象在屏幕上的投影稳定（相机补间、器材安装补间结束后再操作）
const stablePoint = async (key, maxMs = 16000) => {
  const start = Date.now();
  let last = null, stableSince = 0;
  while (Date.now() - start < maxMs) {
    const p = await project(key);
    if (!p) return null;
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) {
      if (!stableSince) stableSince = Date.now();
      if (Date.now() - stableSince > 450) return p;
    } else {
      stableSince = 0;
    }
    last = p;
    await page.waitForTimeout(180);
  }
  return last;
};
const hitCheck = async (x, y) => page.evaluate(([x, y]) => {
  const el = document.elementFromPoint(x, y);
  return el ? `${el.tagName}.${el.className}`.slice(0, 80) : null;
}, [x, y]);

// 3D power knob
let p = await stablePoint('knob');
console.log('knob point', p, 'hit', await hitCheck(p.x, p.y));
if (p && p.x > 360 && p.x < 1550) {
  const before = await state();
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(300);
  const after = await state();
  console.log('knob click voltage', before.voltage, '->', after.voltage);
}

// 3D power switch
p = await stablePoint('powerSwitch');
if (p) {
  console.log('switch point', p, 'hit', await hitCheck(p.x, p.y));
  const before = await state();
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(300);
  const after = await state();
  console.log('switch click power', before.powerOn, '->', after.powerOn);
  // turn back on
  if (!after.powerOn) { await page.mouse.click(p.x, p.y); await page.waitForTimeout(200); }
}

// slits view
await page.locator('#viewDock [data-view="slits"]').click();
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 });
await page.waitForTimeout(300);
p = await stablePoint('filter');
console.log('filter point', p, 'hit', await hitCheck(p.x, p.y));
if (p) {
  const before = await state();
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(300);
  const after = await state();
  console.log('filter click', before.filter, '->', after.filter);
}
p = await stablePoint('double');
console.log('double point', p, 'hit', await hitCheck(p.x, p.y));
if (p) {
  const before = await state();
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(300);
  const after = await state();
  console.log('double click d', before.d, '->', after.d);
}
await page.locator('#viewDock [data-view="lever"]').click();
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 });
await page.waitForTimeout(300);
p = await stablePoint('lever');
console.log('lever point', p, 'hit', await hitCheck(p.x, p.y));
const leverInfo = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const rod = sc.leverMoving.children.find(o => o.isMesh && o.geometry?.type === 'CylinderGeometry' && o.geometry?.parameters?.height > 0.3);
  return {
    visible: sc.leverMoving.visible,
    rodLength: rod?.geometry?.parameters?.height || null,
    guideVisible: sc.leverGuide?.visible
  };
});
console.log('lever geometry', leverInfo);
if (!leverInfo.visible || !leverInfo.guideVisible || !(leverInfo.rodLength > 0.35)) throw new Error('单缝拨杆与固定转轴板应可见且具有长拉杆');
if (p) {
  const before = await state();
  // 按手柄画面弧线的切向拖动：水平/竖直/斜向都能双向调节
  const dragLeverAlongTangent = async (factorDeg) => {
    const start = await stablePoint('lever');
    const tangent = await page.evaluate(() => {
      const sc = window.DoubleSlitCourseware.getScene();
      const a = sc.leverKnobScreenAt(0);
      const b = sc.leverKnobScreenAt(1);
      return { dx: b.x - a.x, dy: b.y - a.y };
    });
    if (!start) return;
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + tangent.dx * factorDeg, start.y + tangent.dy * factorDeg, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(420);
    return tangent;
  };
  const tangentPlus = await dragLeverAlongTangent(4);
  const afterPlus = await state();
  console.log('lever drag +', before.slitAngle, '->', afterPlus.slitAngle, 'tangent', tangentPlus);
  const tangentMinus = await dragLeverAlongTangent(-7);
  const after = await state();
  console.log('lever drag -', afterPlus.slitAngle, '->', after.slitAngle, 'tangent', tangentMinus);
  if (!(afterPlus.slitAngle > before.slitAngle + 0.2)) throw new Error('沿拨杆弧线正向拖动应增大夹角');
  if (!(after.slitAngle < afterPlus.slitAngle - 0.2)) throw new Error('沿拨杆弧线反向拖动应减小夹角');
  if (!(afterPlus.slitAngle > 0.2 && after.slitAngle < -0.2)) throw new Error('拨杆拖动必须能同时进入正向和负向角度');
  const rotor = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    const V = sc.camera.position.constructor;
    sc.parts.single.updateMatrixWorld(true);
    const pivot = sc.leverMoving.getWorldPosition(new V());
    const handle = sc.leverKnob.getWorldPosition(new V());
    const shortEnd = new V(-0.076, 0, 0).applyMatrix4(sc.leverMoving.matrixWorld);
    return {
      rotorDeg: sc.singleRotor.rotation.x * 180 / Math.PI,
      targetDeg: sc.singleRotorTarget * 180 / Math.PI,
      leverYawDeg: sc.leverMoving.rotation.y * 180 / Math.PI,
      handleZ: handle.z - pivot.z,
      shortEndZ: shortEnd.z - pivot.z,
      guideIsRotorParent: sc.leverGuide.parent === sc.singleRotor,
      leverIsRotorChild: sc.leverMoving.parent === sc.singleRotor,
      maskParentIsRotor: sc.singleSlitMask.parent === sc.singleRotor
    };
  });
  console.log('rotor after lever drag', rotor);
  if (Math.abs(rotor.targetDeg + after.slitAngle) > 0.2 || !rotor.maskParentIsRotor || rotor.guideIsRotorParent || rotor.leverIsRotorChild)
    throw new Error('转轴板应固定在单缝筒上，单缝片应随状态转动，拨杆应绕独立固定转轴摆动');
  if (!(Math.abs(rotor.leverYawDeg) > 0.5 && rotor.handleZ * rotor.shortEndZ < 0))
    throw new Error('拨杆手柄与连接单缝的短臂应绕固定转轴反向移动');
}

// 大屏触屏视角控制：按钮 + 摇杆都要能改变相机；回正恢复预设
const cameraNow = () => page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  return { p: sc.camera.position.toArray(), t: sc.controls.target.toArray(), d: sc.camera.position.distanceTo(sc.controls.target) };
});
const camBefore = await cameraNow();
await page.locator('[data-camera-step="zoom-in"]').click();
await page.waitForTimeout(220);
const camZoom = await cameraNow();
await page.locator('[data-camera-step="orbit-right"]').click();
await page.waitForTimeout(220);
const camOrbit = await cameraNow();
await page.locator('[data-camera-step="pan-right"]').click();
await page.waitForTimeout(220);
const camPan = await cameraNow();
const stickBox = await page.locator('#cameraOrbitStick').boundingBox();
await page.mouse.move(stickBox.x + stickBox.width / 2, stickBox.y + stickBox.height / 2);
await page.mouse.down();
await page.mouse.move(stickBox.x + stickBox.width * 0.8, stickBox.y + stickBox.height / 2, { steps: 5 });
await page.waitForTimeout(450);
await page.mouse.up();
await page.waitForTimeout(250);
const camJoy = await cameraNow();
console.log('camera touch controls', { camBefore, camZoom, camOrbit, camPan, camJoy });
if (!(camZoom.d < camBefore.d - 0.01)) throw new Error('视角摇杆区的放大按钮应拉近相机');
if (!(Math.abs(camOrbit.p[0] - camZoom.p[0]) > 0.001)) throw new Error('视角左/右转按钮应改变相机方位');
if (!(Math.abs(camPan.t[0] - camOrbit.t[0]) > 0.001)) throw new Error('平移按钮应改变观察目标');
if (!(Math.abs(camJoy.p[0] - camPan.p[0]) > 0.001)) throw new Error('转动摇杆应持续改变相机角度');
await page.locator('[data-camera-step="reset"]').click();
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 });
await page.waitForTimeout(300);
console.log('camera pad reset', await cameraNow());

// head view + handwheel
await page.locator('#secMeasurement').evaluate(el => { el.open = true; });
await page.locator('#headSwap [data-head="measurement"]').click();
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 });
await page.waitForTimeout(300);
p = await stablePoint('wheel');
console.log('wheel point', p, 'hit', await hitCheck(p.x, p.y));
if (p) {
  const before = await state();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 35, p.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await state();
  console.log('handwheel drag reading', before.reading, '->', after.reading);
}

// lamp drag in source view
await page.locator('#viewDock [data-view="source"]').click();
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 });
await page.waitForTimeout(300);
p = await stablePoint('lamp');
console.log('lamp point', p, 'hit', await hitCheck(p.x, p.y));
if (p) {
  const before = await state();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 40, p.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await state();
  console.log('lamp drag x', before.lampX.toFixed(4), '->', after.lampX.toFixed(4), 'lampSlit', before.lampSlitMm.toFixed(1), '->', after.lampSlitMm.toFixed(1));
  // 再向右推灯座：如果会碰到透镜，透镜必须联动前移，且两者都不能离开导轨。
  const p2 = await stablePoint('lamp');
  if (p2) {
    const beforePush = await state();
    await page.mouse.move(p2.x, p2.y);
    await page.mouse.down();
    await page.mouse.move(p2.x + 90, p2.y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(450);
    const afterPush = await state();
    console.log('lamp push right', {
      lampSlitMm: beforePush.lampSlitMm.toFixed(1) + ' -> ' + afterPush.lampSlitMm.toFixed(1),
      lampLensMm: beforePush.lampLensMm.toFixed(1) + ' -> ' + afterPush.lampLensMm.toFixed(1),
      gapOk: afterPush.lensX - afterPush.lampX >= 0.048 - 1e-6,
      inRail: afterPush.lampX - 0.023 >= -0.465 + 0.001 && afterPush.lensX + 0.023 <= 0.505 - 0.001
    });
    if (afterPush.lensX - afterPush.lampX < 0.048 - 1e-6) throw new Error('灯座推动后与透镜基座发生穿插');
    if (afterPush.lampX - 0.023 < -0.465 + 0.001 || afterPush.lensX + 0.023 > 0.505 - 0.001) throw new Error('灯座或透镜座离开导轨');
  }
}

// labels/rays/cutaway toggles
await page.locator('#viewDock [data-view="slits"]').click();
await page.waitForTimeout(700);
await page.locator('#toggleCutaway').click();
await page.waitForTimeout(500);
console.log('cutaway', await state().then(s => s.cutaway));
await page.screenshot({ path: path.join(shots, 'interaction-cutaway.png') });
await page.locator('#toggleCutaway').click();
await page.locator('#toggleLabels').click();
await page.waitForTimeout(300);
console.log('labels visible', await state().then(s => s.labelsVisible));
await page.locator('#toggleLabels').click();
console.log('Errors:', errors.slice(0, 10));
await browser.close();

