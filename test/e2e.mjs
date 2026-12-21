import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const root = process.cwd();
const htmlPath = path.resolve(process.argv[2] || '双缝干涉测波长_3D交互课件.html');
const shots = path.join(root, '_work', 'shots');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox']
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('console', msg => { if (msg.type() === 'error') errors.push('CONSOLE: ' + msg.text()); });
page.on('pageerror', err => errors.push('PAGEERROR: ' + err.message));
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
await page.waitForFunction(() => window.DoubleSlitCourseware?.getState, null, { timeout: 30000 });
await page.waitForTimeout(1200);

const api = async (name, ...args) => page.evaluate(([name, args]) => {
  const a = window.DoubleSlitCourseware.actions;
  if (!(name in a)) throw new Error('missing action ' + name);
  return a[name](...args);
}, [name, args]);
const state = async () => page.evaluate(() => window.DoubleSlitCourseware.getState());
const assert = (cond, msg) => { if (!cond) throw new Error('ASSERT: ' + msg); };
const logState = async (label) => {
  const s = await state();
  console.log(label, JSON.stringify({ step: s.step, mode: s.mode, installed: s.installed, L: s.L, filter: s.filter, d: s.d, lamp: [s.lampSlitMm, s.lampLensMm], offs: [s.lampY, s.lampZ, s.lensY], angle: s.slitAngle, power: s.powerOn, voltage: s.voltage, focus: s.focus, headRot: s.headRot, flags: s.flags }));
};

// step 0
for (const part of ['supports', 'tube', 'extension', 'double', 'single', 'observation']) {
  const ok = await api('requestInstall', part);
  console.log('install', part, ok);
}
await logState('after assembly');
await page.screenshot({ path: path.join(shots, 'step0-assembled.png') });
await api('setStep', 1);

// step 1
for (const part of ['lamp', 'lens']) {
  const ok = await api('requestInstall', part);
  console.log('install', part, ok);
}
await api('toggleLeads');
await api('togglePower');
for (const v of [4, 6, 8, 10, 12]) await api('setVoltage', v);
await logState('after power');
await page.screenshot({ path: path.join(shots, 'step1-powered.png') });
await api('setStep', 2);

// 初始 8°：单缝片应在 3D 中跟着拨杆倾斜，对比度下降；单缝/双缝片本身已建模
await page.waitForTimeout(800);
const slitInitial = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const s = window.DoubleSlitCourseware.getState();
  const V = sc.camera.position.constructor;
  sc.parts.single.updateMatrixWorld(true);
  const pivot = sc.leverMoving.getWorldPosition(new V());
  const handle = sc.leverKnob.getWorldPosition(new V());
  const shortEnd = new V(-0.076, 0, 0).applyMatrix4(sc.leverMoving.matrixWorld);
  return {
    angle: s.slitAngle,
    rotorDeg: sc.singleRotor.rotation.x * 180 / Math.PI,
    targetDeg: sc.singleRotorTarget * 180 / Math.PI,
    leverYawDeg: sc.leverMoving.rotation.y * 180 / Math.PI,
    handleZ: handle.z - pivot.z,
    shortEndZ: shortEnd.z - pivot.z,
    contrast: window.DoubleSlitCourseware.getQuality().contrast,
    singleMask: sc.singleSlitMask?.geometry?.type,
    doubleMaskKeys: Object.keys(sc.doubleSlitMasks || {}),
    guideParentIsSingle: sc.leverGuide?.parent === sc.parts.single,
    maskParentIsRotor: sc.singleSlitMask?.parent === sc.singleRotor,
    leverIsIndependent: sc.leverMoving?.parent !== sc.singleRotor,
    doubleIsFixed: sc.parts.double.rotation.x === 0,
    guidePlateShape: sc.leverGuidePlate?.geometry?.type,
    insetKey: document.querySelector('#slitPairCanvas')?.dataset.drawKey || ''
  };
});
console.log('slit initial', slitInitial);
assert(Math.abs(slitInitial.angle - 8) < 1e-6, '初始夹角应为 8°');
assert(Math.abs(slitInitial.rotorDeg + 8) < 0.35 && Math.abs(slitInitial.targetDeg + 8) < 1e-6,
  '状态 +8°（拨杆手柄向右）对应单缝片转子 −8°，正负号应与拨杆方向约定一致');
assert(Math.abs(slitInitial.leverYawDeg) > 1 && slitInitial.handleZ * slitInitial.shortEndZ < 0,
  '拨杆应绕固定转轴摆动，手柄与单缝短臂应反向移动');
assert(slitInitial.leverIsIndependent, '拨杆应绕独立固定转轴，而不是随单缝片整体绕光轴转');
assert(slitInitial.contrast < 0.6, '8° 时条纹对比度应明显下降');
assert(slitInitial.singleMask === 'CircleGeometry' && slitInitial.doubleMaskKeys.length === 2, '应存在单缝片和两种 d 的双缝片模型');
assert(slitInitial.guideParentIsSingle, '转轴板应固定在单缝组上');
assert(slitInitial.maskParentIsRotor && slitInitial.doubleIsFixed, '单缝片应随转子转动，双缝片应固定');
assert(slitInitial.guidePlateShape === 'ExtrudeGeometry', '转轴板应是带椭圆孔的挤出板');
assert(slitInitial.insetKey.includes('8|'), '操作台单/双缝取向放大示意应同步初始 8°');

// 拨杆处的触屏悬浮按钮：左右两个方向都能点击调节
assert(await page.locator('.lever-nudge').isVisible(), '拨杆处应显示触屏悬浮方向按钮');
await page.locator('.lever-nudge-btn[data-lever-nudge="-1"]').click({ force: true });
await page.waitForTimeout(450);
const nudgeMinus = await page.evaluate(() => ({ angle: window.DoubleSlitCourseware.getState().slitAngle, value: document.querySelector('.lever-nudge-value')?.textContent }));
await page.locator('.lever-nudge-btn[data-lever-nudge="1"]').click({ force: true });
await page.waitForTimeout(450);
const nudgePlus = await page.evaluate(() => ({ angle: window.DoubleSlitCourseware.getState().slitAngle, value: document.querySelector('.lever-nudge-value')?.textContent }));
console.log('lever nudge', nudgeMinus, nudgePlus);
assert(Math.abs(nudgeMinus.angle - 7.5) < 0.06 && nudgeMinus.value.includes('7.5'), '悬浮按钮 ◀ 应把拨杆向负方向调节');
assert(Math.abs(nudgePlus.angle - 8) < 0.06 && nudgePlus.value.includes('8.0'), '悬浮按钮 ▶ 应把拨杆向正方向调节');

// 夹角滑块必须能跨过 0° 进入负角（拨杆手柄向左），而不是只允许 0–+15°
await page.locator('#slitAngleSlider').evaluate(el => { el.value = '-5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(650);
const slitNegative = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  return {
    angle: window.DoubleSlitCourseware.getState().slitAngle,
    targetDeg: sc.singleRotorTarget * 180 / Math.PI,
    out: document.querySelector('#slitAngleOut')?.textContent || '',
    insetKey: document.querySelector('#slitPairCanvas')?.dataset.drawKey || ''
  };
});
console.log('slit negative', slitNegative);
assert(Math.abs(slitNegative.angle + 5) < 1e-6, '夹角滑块应允许负角，实现拨杆双向调节');
assert(Math.abs(slitNegative.targetDeg - 5) < 0.01, '负向状态应驱动单缝片转到相反方向');
assert(slitNegative.out.includes('-5.0°'), '负角读数应带负号');
assert(slitNegative.insetKey.includes('-5|'), '单/双缝取向放大示意应显示负角');

// step 2: positions and alignment
await page.locator('#lampDistSlider').evaluate(el => { el.value = '250'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#lensDistSlider').evaluate(el => { el.value = '50'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#lensYSlider').evaluate(el => { el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#slitAngleSlider').evaluate(el => { el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(800);
const slitZero = await page.evaluate(() => ({
  angle: window.DoubleSlitCourseware.getState().slitAngle,
  targetDeg: window.DoubleSlitCourseware.getScene().singleRotorTarget * 180 / Math.PI,
  contrast: window.DoubleSlitCourseware.getQuality().contrast,
  insetKey: document.querySelector('#slitPairCanvas')?.dataset.drawKey || ''
}));
console.log('slit zero', slitZero);
assert(Math.abs(slitZero.targetDeg) < 0.01 && slitZero.contrast > 0.95, '单缝调平行应使单缝片回到 0° 且对比度恢复');
assert(slitZero.insetKey.includes('0|'), '操作台单/双缝取向放大示意应同步 0°');
const pad = page.locator('#alignPad');
await pad.scrollIntoViewIfNeeded();
const box = await pad.boundingBox();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await page.waitForTimeout(500);
await logState('after alignment');
console.log('white label:', await page.locator('#viewBadge').innerText());
await page.screenshot({ path: path.join(shots, 'step2-white.png') });

// 用户反馈场景：灯丝—单缝约 213 mm、透镜—灯丝约 50 mm 时已经能看到清晰像。
// 该真实初调位置必须能通过“调节位置”任务，而不是卡在 250±5 mm。
await page.locator('#lampDistSlider').evaluate(el => { el.value = '213'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#lensDistSlider').evaluate(el => { el.value = '50'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(600);
const s213 = await state();
console.log('213/50', { lampSlit: s213.lampSlitMm, lampLens: s213.lampLensMm, whiteSeen: s213.flags.whiteSeen, nextDisabled: await page.locator('#btnNext').isDisabled() });
assert(Math.abs(s213.lampSlitMm - 213) < 0.6 && Math.abs(s213.lampLensMm - 50) < 0.6, '滑块应能设置约 213/50 mm 的真实初调位置');
assert(await page.locator('#stepCard .task-row[data-task="distance"]').evaluate(el => el.classList.contains('is-done')), '213 mm 初调位置应通过调节位置任务');
assert(s213.flags.whiteSeen, '213/50 mm 且共轴时应有清晰白光像');
assert(s213.lampX - 0.023 >= -0.465 + 0.001 && s213.lensX + 0.023 <= 0.505 - 0.001, '灯座和透镜座在整个调节范围内都留在 J2507 导轨上');
assert(s213.lensX - s213.lampX >= 0.048, '灯座与透镜座保持间隙、不会互相穿插');
// 回到标称位置继续数据步骤
await page.locator('#lampDistSlider').evaluate(el => { el.value = '250'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#lensDistSlider').evaluate(el => { el.value = '50'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(300);
const screenAtL = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const V = sc.camera.position.constructor;
  const p = sc.screenMesh.getWorldPosition(new V());
  return { x: p.x, L: window.DoubleSlitCourseware.getState().L };
});
console.log('observation screen plane', screenAtL);
assert(Math.abs(screenAtL.x - (-0.08 + screenAtL.L / 1000)) < 0.005, '毛玻璃屏屏面应位于双缝到分划板参考面的 L 终点');
await api('setStep', 3);

// step 3
await api('requestInstall', 'measurement');
await api('setFilter', 'red');
await page.locator('#focusSlider').evaluate(el => { el.value = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#headRotSlider').evaluate(el => { el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(400);
await logState('after measurement head');
await page.screenshot({ path: path.join(shots, 'step3-red-head.png') });

// 读数机构切换：游标 0.02 mm ↔ 螺旋测微 0.01 mm，检查数字与放大刻度一致
await api('setReading', 13.98);
await page.waitForTimeout(800);
const readout13 = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const V = sc.camera.position.constructor;
  const s = window.DoubleSlitCourseware.getState();
  const mainCenter = sc.measurementRuler.getWorldPosition(new V());
  const vernCenter = sc.vernierGroup.getWorldPosition(new V());
  const vPlane = [...sc.vernierGroup.children].find(c => c.isMesh && c.geometry?.parameters?.width === 0.049);
  return {
    stateType: s.headType,
    step: s.step,
    reading: s.reading,
    mainWidthMm: sc.measurementRuler.geometry.parameters.width * 1000,
    vernierWidthMm: vPlane ? vPlane.geometry.parameters.width * 1000 : null,
    vernierZeroMm: ((mainCenter.z + 0.035) - (vernCenter.z + 0.0245)) * 1000,
    breakdown: document.querySelector('#scaleBreakdown')?.innerText
  };
});
console.log('vernier readout', readout13);
assert(readout13.stateType === 'vernier' && readout13.reading === 13.98, '游标头数字读数应为 13.98 mm');
assert(Math.abs(readout13.mainWidthMm - 70) < 0.01, '游标头主尺模型长度应为 70 mm');
assert(Math.abs(readout13.vernierWidthMm - 49) < 0.01, '游标模型长度应为 49 mm');
assert(Math.abs(readout13.vernierZeroMm - 13.98) < 0.01, '3D 游标零点位置应与数字读数一致');
assert(readout13.breakdown.includes('13.98'), '读数拆解应显示 13.98 mm');

await page.locator('#headTypeSwitch [data-head-type="micrometer"]').click();
await api('setReading', 13.98);
await page.waitForTimeout(800);
const micro13 = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const s = window.DoubleSlitCourseware.getState();
  return {
    headType: s.headType,
    reading: s.reading,
    vernVisible: sc.measurementVernierGroup.visible,
    microVisible: sc.measurementMicrometerGroup.visible,
    thimbleEdgeMm: (sc.micrometerThimble.position.z + 0.010 - 0.035) * 1000,
    breakdown: document.querySelector('#scaleBreakdown')?.innerText
  };
});
console.log('micrometer readout', micro13);
assert(micro13.headType === 'micrometer' && !micro13.vernVisible && micro13.microVisible, '切换后应显示螺旋测微机构');
assert(micro13.breakdown.includes('13.98') && micro13.breakdown.includes('0.48'), '螺旋测微读数拆解应为 13.5 + 0.48 = 13.98 mm');
assert(Math.abs(micro13.thimbleEdgeMm - (-13.98)) < 0.01, '螺旋测微微分筒边缘位置应与读数一致（零点在左）');
await page.screenshot({ path: path.join(shots, 'head-micrometer.png') });
await page.locator('#headTypeSwitch [data-head-type="vernier"]').click();
await api('setReading', 5.00);

// step 4 length L
await api('setStep', 4);
await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(600);
const rulerBefore = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const V = sc.camera.position.constructor;
  const g = sc.measureRulerGroup;
  const zeroX = g.getWorldPosition(new V()).x - 0.5;
  return {
    visible: g.visible,
    aligned: window.DoubleSlitCourseware.getState().lengthRulerAligned,
    pointerVisible: sc.lRulerPointer.visible,
    length: g.children[0].geometry.parameters.width,
    zeroX,
    groupX: g.position.x,
    rect: document.querySelector('#lRulerCanvas').getBoundingClientRect().toJSON()
  };
});
console.log('L ruler before snap', rulerBefore);
assert(rulerBefore.visible, '引导第 5 步应显示 1 m 钢直尺');
assert(!rulerBefore.aligned, '第 5 步初始钢直尺应先处于未吸附状态');
assert(!rulerBefore.pointerVisible, '未吸附时不显示红色读数参考线');
assert(Math.abs(rulerBefore.length - 1.0) < 1e-6, '钢直尺模型长度应为 1 m');
assert(Math.abs((rulerBefore.zeroX - (-0.08)) + 0.30) < 0.005, '未吸附时直尺零刻度应在双缝刻线面左侧约 300 mm');
assert(rulerBefore.rect.width > 180 && rulerBefore.rect.height > 60, '毫米直尺放大读数窗应有可见尺寸');
await page.screenshot({ path: path.join(shots, 'step4-L-unsnapped.png') });

// 按用户要求：直接点击 3D 毫米钢直尺，让它自动吸附到双缝刻线面。
const rulerClick = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const g = sc.measureRulerGroup;
  const V = sc.camera.position.constructor;
  const world = g.position.clone().set(-0.24, 0.003, 0).applyMatrix4(g.matrixWorld);
  const p = world.clone().project(sc.camera);
  const rect = sc.renderer.domElement.getBoundingClientRect();
  const x = rect.left + (p.x * 0.5 + 0.5) * rect.width;
  const y = rect.top + (-p.y * 0.5 + 0.5) * rect.height;
  const hit = document.elementFromPoint(x, y);
  return { x, y, hit: hit ? `${hit.tagName}.${hit.className}` : '' };
});
console.log('ruler click target', rulerClick);
assert(rulerClick.hit.includes('webgl-canvas'), '3D 钢直尺应处于可点击画布上');
await page.mouse.click(rulerClick.x, rulerClick.y);
await page.waitForTimeout(1000);
const rulerAfter = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  const V = sc.camera.position.constructor;
  const g = sc.measureRulerGroup;
  const gpos = g.getWorldPosition(new V());
  const pointerX = gpos.x + sc.lRulerPointer.position.x;
  const head = sc.parts.measurement.getWorldPosition(new V());
  return {
    aligned: window.DoubleSlitCourseware.getState().lengthRulerAligned,
    pointerVisible: sc.lRulerPointer.visible,
    zeroX: gpos.x - 0.5,
    pointerX,
    headX: head.x,
    groupX: g.position.x,
    nextDisabled: document.querySelector('#btnNext').disabled,
    hint: document.querySelector('#lReadHint')?.innerText || ''
  };
});
console.log('L ruler after 3D click', rulerAfter);
assert(rulerAfter.aligned === true, '点击 3D 钢直尺后应自动吸附');
assert(rulerAfter.pointerVisible === true, '吸附完成后应显示红色分划板参考线');
assert(Math.abs(rulerAfter.zeroX - (-0.08)) < 0.005, '吸附后钢直尺零刻度应正好在双缝刻线面');
assert(Math.abs(rulerAfter.pointerX - rulerAfter.headX) < 0.005, '吸附后红线应与分划板参考面重合');
assert(Math.abs((rulerAfter.pointerX - rulerAfter.zeroX) - 0.7) < 0.003, 'L=700 mm 时红线应在零刻度右侧 700 mm');
assert(rulerAfter.hint.includes('70.0') && rulerAfter.hint.includes('700.0'), '吸附后应给出 70.0 cm = 700.0 mm 的读数提示');
assert(rulerAfter.nextDisabled === true, '只吸附不记录时还不能进入下一步');
const visibleLabels4 = await page.evaluate(() => [...document.querySelectorAll('.scene-label')]
  .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
  .map(el => el.querySelector('.label-text')?.textContent?.trim() || ''));
console.log('step4 visible labels', visibleLabels4);
assert(visibleLabels4.some(t => t.includes('分划板')), '第 5 步应在空间中标出分划板');
assert(visibleLabels4.some(t => t.includes('毛玻璃')), '第 5 步应在空间中标出已取下的毛玻璃屏');
assert(visibleLabels4.some(t => t.includes('钢直尺')), '第 5 步应在空间中标出 1 m 钢直尺');
assert(visibleLabels4.some(t => t.includes('双缝座')) && visibleLabels4.some(t => t.includes('单缝筒')), 'L 测量步骤应保留双缝/单缝空间标注');
await page.screenshot({ path: path.join(shots, 'step4-L-reading.png') });

const rulerPointerVisibleOnCanvas = await page.locator('#lRulerWrap.is-unsnapped').count();
assert(rulerPointerVisibleOnCanvas === 0, '吸附后放大读数窗应切换为可读状态');
await page.locator('#btnRecordL').click();
await page.waitForTimeout(350);
await logState('after L measurement');
await page.screenshot({ path: path.join(shots, 'step4-L.png') });
const lengthStep = await page.evaluate(() => ({
  step: window.DoubleSlitCourseware.getState().step,
  measuredL: window.DoubleSlitCourseware.getState().measuredL,
  lengthRulerAligned: window.DoubleSlitCourseware.getState().lengthRulerAligned,
  nextDisabled: document.querySelector('#btnNext').disabled
}));
console.log('length step', lengthStep);
assert(lengthStep.measuredL === 700, '记录后 measuredL 应为 700 mm');
assert(lengthStep.nextDisabled === false, '记录 L 后下一步应解锁');
await api('setStep', 5);

// step 5 red
await api('setReading', 6.80);
await page.locator('#recordA1').click();
await api('setReading', 12.20);
await page.locator('#recordAn').click();
await api('setDoubleSlit', 0.2);
const doubleMasks = await page.evaluate(() => {
  const sc = window.DoubleSlitCourseware.getScene();
  return { d25: sc.doubleSlitMasks[0.25].visible, d20: sc.doubleSlitMasks[0.2].visible };
});
console.log('double masks at d=0.200', doubleMasks);
assert(doubleMasks.d20 && !doubleMasks.d25, '3D 双缝片应随 d 切换为 0.200 mm 的两条缝');
await api('setReading', 7.24);
await page.locator('#recordA1').click();
await api('setReading', 13.98);
await page.locator('#recordAn').click();
await logState('after red records');
await page.screenshot({ path: path.join(shots, 'step5-red-done.png') });
await api('setStep', 6);

// step 6 blue
await api('setFilter', 'blue');
await api('setDoubleSlit', 0.25);
await api('setReading', 6.20);
await page.locator('#recordA1').click();
await api('setReading', 9.82);
await page.locator('#recordAn').click();
await api('setDoubleSlit', 0.2);
await api('setReading', 6.50);
await page.locator('#recordA1').click();
await api('setReading', 11.02);
await page.locator('#recordAn').click();
await logState('after blue records');
await page.screenshot({ path: path.join(shots, 'step6-blue-done.png') });
await api('setStep', 7);
await page.screenshot({ path: path.join(shots, 'step7-data-step.png') });

// data sheet and conclusion
await page.locator('.nav-btn[data-sheet="data"]').click();
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(shots, 'data-sheet.png') });
const conclude = page.locator('#sheetData [data-action="conclude"]');
console.log('conclude disabled', await conclude.isDisabled());
await conclude.click();
await page.waitForTimeout(300);
await api('closeSheet');
await api('setStep', 8);

// notes + quiz
await page.locator('.nav-btn[data-sheet="notes"]').click();
await page.waitForTimeout(400);
const answers = [0, 1, 0, 0, 1];
for (let qi = 0; qi < answers.length; qi++) {
  await page.locator(`#sheetNotes .quiz-option[data-quiz-q="${qi}"][data-quiz-o="${answers[qi]}"]`).click();
}
await page.locator('#quizSubmit').click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(shots, 'notes-quiz.png') });
await api('closeSheet');
await page.waitForTimeout(400);
const fin = await state();
console.log('FINAL', JSON.stringify({ step: fin.step, maxStep: fin.maxStep, flags: fin.flags, quiz: fin.quiz, records: fin.records }, null, 2));
console.log('DATA complete?', await page.locator('#stepCard .task-row.is-done').count(), 'of', await page.locator('#stepCard .task-row').count());
console.log('Errors:', errors.slice(0, 20));
await browser.close();

