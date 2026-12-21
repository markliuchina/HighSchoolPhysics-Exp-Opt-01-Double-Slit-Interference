import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
await mkdir(path.join(root, '_work'), { recursive: true });
const htmlPath = path.resolve(process.argv[2] || '双缝干涉测波长_3D交互课件.html');
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox']
});

let failures = 0;
const check = (name, cond, detail = '') => {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

async function ready(page) {
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.DoubleSlitCourseware?.getState, null, { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('#loadingScreen')?.style.display === 'none', null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(900);
}

async function openSheet(page, sheet) {
  const btn = page.locator(`.nav-btn[data-sheet="${sheet}"]`);
  if (await btn.count()) await btn.click();
  else await page.evaluate(s => window.DoubleSlitCourseware.actions.openSheet(s), sheet);
  await page.waitForTimeout(350);
}

function visibleLabelRects() {
  return [...document.querySelectorAll('.scene-label')]
    .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
    .map(el => el.getBoundingClientRect());
}
function overlapCount(rects) {
  let n = 0;
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (!(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom)) n++;
  }
  return n;
}
function rawTexText(rootSelector) {
  const root = document.querySelector(rootSelector);
  if (!root) return '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const bad = [];
  let n;
  while ((n = walker.nextNode())) {
    const parent = n.parentElement;
    if (!parent) continue;
    if (parent.closest('.katex-mathml, annotation, script, style, code, pre, textarea, option, svg')) continue;
    const t = n.nodeValue || '';
    if (t.includes('\\(') || t.includes('\\[')) bad.push(t.trim().slice(0, 80));
  }
  return bad.join(' | ');
}

// ---------------------------------------------------------------- 1920 visual
{
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });

  await ready(page);
  const init = await page.evaluate(() => ({
    consoleWidth: document.querySelector('#controlPanel').clientWidth,
    stageWidth: document.querySelector('#stage').clientWidth,
    stepMath: document.querySelectorAll('#stepCard .katex').length,
    chipMath: document.querySelectorAll('#chipL .katex').length,
    labelMath: document.querySelectorAll('.scene-label .katex').length,
    katexErrors: document.querySelectorAll('.katex-error').length,
    raw: (function () {
      const root = document.querySelector('#stepCard');
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const bad = [];
      let n;
      while ((n = walker.nextNode())) if ((n.nodeValue || '').includes('\\(') || (n.nodeValue || '').includes('\\[')) bad.push(n.nodeValue.trim().slice(0, 40));
      return bad.join(' | ');
    })(),
    docW: document.documentElement.scrollWidth
  }));
  check('1920 右侧操作台宽度至少 440px', init.consoleWidth >= 440, `实际 ${init.consoleWidth}px`);
  check('1920 初始步骤卡公式已排版', init.stepMath > 3, `${init.stepMath} 个 KaTeX`);
  check('1920 顶部参数标签已用数学排版', init.chipMath > 0, `${init.chipMath} 个 KaTeX`);
  check('1920 3D 器材标签已含数学排版', init.labelMath > 0, `${init.labelMath} 个 KaTeX`);
  check('1920 初始步骤卡无未渲染的 TeX 定界符', !init.raw, init.raw);
  check('1920 无 KaTeX 报错节点', init.katexErrors === 0, String(init.katexErrors));
  check('1920 页面无横向溢出', init.docW <= 1920, `${init.docW}px`);

  // 未装配时两只半圆形支架环必须成组相邻，标签居中在两环之间
  const supportInfo = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    const V = sc.parts.supports.position.constructor;
    const units = sc.supportUnits.map(u => u.getWorldPosition(new V()));
    const label = sc.labels.supports;
    const anchor = label.obj.getWorldPosition(new V());
    return {
      a: [units[0].x, units[0].z], b: [units[1].x, units[1].z],
      anchorX: anchor.x,
      text: label.el.textContent || '',
      visible: label.el.offsetParent !== null,
      rulerVisible: !!sc.measureRulerGroup?.visible
    };
  });
  check('1920 未装配的两只半圆形支架环成组相邻放置', Math.hypot(supportInfo.a[0] - supportInfo.b[0], supportInfo.a[1] - supportInfo.b[1]) < 0.18,
    `两支架中心距 ${Math.hypot(supportInfo.a[0] - supportInfo.b[0], supportInfo.a[1] - supportInfo.b[1]).toFixed(3)} m`);
  check('1920 支架环标签位于两个支架环中间', supportInfo.visible && supportInfo.text.includes('半圆形支架环')
    && Math.abs((supportInfo.a[0] + supportInfo.b[0]) / 2 - supportInfo.anchorX) < 0.006,
    `中心 x=${((supportInfo.a[0] + supportInfo.b[0]) / 2).toFixed(3)} m，标签锚点 x=${supportInfo.anchorX.toFixed(3)} m`);
  check('1920 未到测量 L 的步骤时不显示 1 m 钢直尺', supportInfo.rulerVisible === false);

  await page.evaluate(() => window.DoubleSlitCourseware.actions.setMode('free'));
  await page.waitForTimeout(250);
  const freeToastMath = await page.evaluate(() => document.querySelectorAll('#toastHost .katex').length);
  // 进入自由模式会一次性安装所有器材；等各部件补间、相机和标签避让稳定后再检查
  await page.waitForFunction(() => {
    const titles = [...document.querySelectorAll('.scene-label')]
      .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
      .map(el => el.querySelector('.label-text')?.textContent || '');
    return titles.some(t => t.includes('毛玻璃')) && titles.some(t => t.includes('钢直尺'));
  }, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(350);
  const free = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    let minY = 99, maxY = -99;
    for (const m of Object.values(sc.wires)) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const labels = [...document.querySelectorAll('.scene-label')]
      .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
      .map(el => el.getBoundingClientRect());
    let overlaps = 0;
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i], b = labels[j];
      if (!(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom)) overlaps++;
    }
    const rg = sc.measureRulerGroup;
    const face = [...rg.children].find(o => o.isMesh && o.material?.map && o.geometry?.type === 'PlaneGeometry');
    const back = [...rg.children].find(o => o.isMesh && o.geometry?.type === 'BoxGeometry');
    const labelTitles = [...document.querySelectorAll('.scene-label')]
      .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
      .map(el => el.querySelector('.label-text')?.textContent?.trim() || '');
    return {
      minY, maxY, labels: labels.length, overlaps,
      toastMath: document.querySelectorAll('#toastHost .katex').length,
      labelTitles,
      rulerFaceGapMm: face && back ? (face.position.y - (back.position.y + back.geometry.parameters.height / 2)) * 1000 : null,
      rulerZ: rg.position.z,
      rulerVisible: rg.visible
    };
  });
  // 光具座台面网格在 y≈0.782m；导线管体的最低点必须高于台面。
  check('1920 红黑导线未穿入实验台面', free.minY > 0.782, `最低 y=${free.minY.toFixed(4)}m > 0.782m`);
  check('1920 3D 标签互不重叠', free.overlaps === 0, `可见 ${free.labels} 个，重叠 ${free.overlaps} 对`);
  check('1920 自由模式提示中的公式已排版', freeToastMath > 0, `${freeToastMath} 个 KaTeX`);
  check('1920 钢直尺刻度面与背板留有防闪烁间隙', free.rulerFaceGapMm > 0.2, `间隙 ${free.rulerFaceGapMm?.toFixed(2)} mm`);
  check('1920 钢直尺放在实验台前沿、不压在托盘器材上', free.rulerVisible && free.rulerZ > 0.5, `直尺 z=${free.rulerZ?.toFixed(3)} m`);
  check('1920 空间标签包含毛玻璃屏和钢直尺', free.labelTitles.some(t => t.includes('毛玻璃')) && free.labelTitles.some(t => t.includes('钢直尺')), free.labelTitles.join(' / '));

  // 大屏触控：两块摇杆、步进/缩放/回正按钮、拨杆处悬浮按钮都要在舞台内可用
  const touchInfo = await page.evaluate(() => {
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right }; };
    const stage = rect('#stage');
    const pad = rect('#touchCamera');
    const dock = rect('#viewDock');
    const nudge = rect('.lever-nudge');
    const nudgeVisible = !!document.querySelector('.lever-nudge') && document.querySelector('.lever-nudge').getBoundingClientRect().height > 20;
    return {
      stage, pad, dock, nudge, nudgeVisible,
      sticks: document.querySelectorAll('[data-camera-stick]').length,
      stepButtons: document.querySelectorAll('[data-camera-step]').length,
      nudgeButtons: document.querySelectorAll('[data-lever-nudge]').length,
      collapsed: document.querySelector('#touchCamera')?.classList.contains('is-collapsed'),
      padInsideStage: pad && stage && pad.x >= stage.x - 1 && pad.y >= stage.y - 1 && pad.bottom <= stage.bottom + 1 && pad.right <= stage.right + 1,
      padClearsDock: pad && dock && !(pad.bottom > dock.y + 1 && pad.y < dock.bottom && pad.x < dock.right && pad.right > dock.x)
    };
  });
  console.log('touch controls', touchInfo);
  check('1920 触屏视角控制含双摇杆和完整步进按钮', touchInfo.sticks === 2 && touchInfo.stepButtons >= 9
    && touchInfo.collapsed === false && touchInfo.padInsideStage, `摇杆 ${touchInfo.sticks}，按钮 ${touchInfo.stepButtons}`);
  check('1920 视角控制不遮挡底部预设视角条', touchInfo.padClearsDock, '面板与视角条无交叠');
  check('1920 拨杆处提供左右悬浮调节按钮', touchInfo.nudgeVisible && touchInfo.nudgeButtons === 2,
    `nudge ${touchInfo.nudgeVisible ? '可见' : '不可见'}，按钮 ${touchInfo.nudgeButtons}`);

  // 拨杆与转轴标注在“拨杆”视角中应可读；在总览中它们让位于更高优先级的双缝/管身标签。
  await page.locator('#viewDock [data-view="lever"]').click();
  await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(450);
  const leverLabels = await page.evaluate(() => [...document.querySelectorAll('.scene-label')]
    .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
    .map(el => el.querySelector('.label-text')?.textContent?.trim() || ''));
  check('1920 拨杆视角显示拨杆与转轴标注', leverLabels.some(t => t === '拨杆') && leverLabels.some(t => t === '转轴'), leverLabels.join(' / '));

  // “缝片”视角：自动剖视，单缝片/双缝片和固定转轴同时可见
  await page.locator('#viewDock [data-view="slitview"]').click();
  await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
  const slitViewInfo = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    const active = [...document.querySelectorAll('#viewDock .view-chip.is-active')].map(b => b.textContent.trim());
    const titles = [...document.querySelectorAll('.scene-label')]
      .filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
      .map(el => el.querySelector('.label-text')?.textContent?.trim() || '');
    const inset = document.querySelector('#slitPairCanvas');
    return {
      cutaway: window.DoubleSlitCourseware.getState().cutaway,
      active,
      titles,
      filterHolder: sc.filterHolderGroup.visible,
      singleShell: sc.singleShell.visible,
      doubleShell: sc.doubleShell.visible,
      singleMask: sc.singleSlitMask.material.map ? 'mapped' : 'none',
      doubleMasks: Object.values(sc.doubleSlitMasks).filter(m => m.visible).length,
      guideHoleShapes: sc.leverGuidePlate.geometry.parameters ? 'extrude' : 'other',
      insetKey: inset?.dataset.drawKey || '',
      insetWidth: inset?.width || 0,
      guideParentIsSingle: sc.leverGuide.parent === sc.parts.single,
      rotorParentIsSingle: sc.singleRotor.parent === sc.parts.single
    };
  });
  console.log('slit view', slitViewInfo);
  check('1920 “缝片”视角自动剖视', slitViewInfo.cutaway === true && slitViewInfo.active.includes('缝片')
    && slitViewInfo.filterHolder === false && slitViewInfo.singleShell === false && slitViewInfo.doubleShell === false);
  check('1920 剖视显示单缝片与双缝片模型', slitViewInfo.singleMask === 'mapped' && slitViewInfo.doubleMasks === 1
    && slitViewInfo.rotorParentIsSingle && slitViewInfo.guideParentIsSingle, `可见双缝片 ${slitViewInfo.doubleMasks} 个`);
  check('1920 缝片剖视同时标注单缝片、双缝片和拨杆', ['单缝片', '双缝片', '拨杆', '转轴'].every(t => slitViewInfo.titles.includes(t)), slitViewInfo.titles.join(' / '));
  check('1920 单/双缝取向放大示意已绘制', slitViewInfo.insetWidth > 100 && slitViewInfo.insetKey.length > 0, slitViewInfo.insetKey);
  await page.screenshot({ path: path.join(root, '_work', 'visual-slitview.png') });
  // 离开“缝片”视角后，自动打开的剖视应自动恢复
  await page.locator('#viewDock [data-view="lever"]').click();
  await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(350);
  const afterSlitView = await page.evaluate(() => ({
    cutaway: window.DoubleSlitCourseware.getState().cutaway,
    filterHolder: window.DoubleSlitCourseware.getScene().filterHolderGroup.visible
  }));
  check('1920 离开缝片视角后自动恢复剖视', afterSlitView.cutaway === false && afterSlitView.filterHolder === true);

  // 测量头：换头、调转角、切测量头视角，然后沿目镜外环做圆周拖动。
  await page.locator('#secMeasurement').evaluate(el => { el.open = true; });
  await page.locator('#headSwap [data-head="measurement"]').click();
  await page.waitForTimeout(1200);

  // 游标头：主尺/游标长度和 3D 零点必须与数字读数完全一致
  await page.locator('#readingSlider').evaluate(el => {
    el.value = '13.98';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(1600);
  const vernierInfo = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    const V = sc.camera.position.constructor;
    const s = window.DoubleSlitCourseware.getState();
    const mainCenter = sc.measurementRuler.getWorldPosition(new V());
    const vernCenter = sc.vernierGroup.getWorldPosition(new V());
    const whitePlane = [...sc.vernierGroup.children].find(c => c.isMesh && c.geometry?.parameters?.width === 0.049);
    const canvas = document.querySelector('#scaleZoomCanvas');
    return {
      reading: s.reading,
      mainWidthMm: sc.measurementRuler.geometry.parameters.width * 1000,
      vernierWidthMm: whitePlane ? whitePlane.geometry.parameters.width * 1000 : null,
      vernierZeroMm: ((mainCenter.z + 0.035) - (vernCenter.z + 0.0245)) * 1000,
      breakdown: document.querySelector('#scaleBreakdown')?.innerText || '',
      canvas: [canvas?.clientWidth, canvas?.clientHeight],
      microAssemblies: [sc.measurementVernierGroup.visible, sc.measurementMicrometerGroup.visible]
    };
  });
  check('1920 游标头数字读数为 13.98 mm', vernierInfo.reading === 13.98, String(vernierInfo.reading));
  check('1920 游标头主尺模型长 70 mm、游标长 49 mm（1:1）', Math.abs(vernierInfo.mainWidthMm - 70) < 0.01 && Math.abs(vernierInfo.vernierWidthMm - 49) < 0.01,
    `主尺 ${vernierInfo.mainWidthMm} mm，游标 ${vernierInfo.vernierWidthMm} mm`);
  check('1920 3D 游标零点位置与数字读数一致', Math.abs(vernierInfo.vernierZeroMm - 13.98) < 0.01,
    `模型零点 ${vernierInfo.vernierZeroMm.toFixed(3)} mm`);
  check('1920 读数放大窗显示且拆解式一致', vernierInfo.canvas[0] > 180 && vernierInfo.breakdown.includes('13.98') && vernierInfo.breakdown.includes('0.98'),
    vernierInfo.breakdown.replace(/\s+/g, ' ').slice(0, 110));
  check('1920 游标头切换前只显示游标机构', vernierInfo.microAssemblies[0] === true && vernierInfo.microAssemblies[1] === false);

  await page.locator('#headTypeSwitch [data-head-type="micrometer"]').click();
  await page.locator('#readingSlider').evaluate(el => {
    el.value = '13.98';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(1600);
  const microInfo = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    const s = window.DoubleSlitCourseware.getState();
    return {
      headType: s.headType,
      reading: s.reading,
      assemblies: [sc.measurementVernierGroup.visible, sc.measurementMicrometerGroup.visible],
      thimbleEdgeMm: (sc.micrometerThimble.position.z + 0.010 - 0.035) * 1000,
      datumVisible: !!sc.micrometerDatum?.visible,
      breakdown: document.querySelector('#scaleBreakdown')?.innerText || '',
      sliderStep: document.querySelector('#readingSlider')?.step,
      fineLabels: [...document.querySelectorAll('.fine-btn[data-delta]')].map(b => b.textContent.trim()),
      labelSub: sc.labels.measurement.el.querySelector('.label-sub')?.textContent || ''
    };
  });
  check('1920 切换按钮可切到螺旋测微头', microInfo.headType === 'micrometer' && microInfo.reading === 13.98);
  check('1920 螺旋测微头切换后只显示螺旋测微机构', microInfo.assemblies[0] === false && microInfo.assemblies[1] === true);
  check('1920 螺旋测微拆解式与数字读数一致', microInfo.breakdown.includes('13.98') && microInfo.breakdown.includes('0.48') && microInfo.breakdown.includes('13.5'),
    microInfo.breakdown.replace(/\s+/g, ' ').slice(0, 120));
  check('1920 微分筒边缘位置与 13.98 mm 读数一致', Math.abs(microInfo.thimbleEdgeMm - (-13.98)) < 0.01,
    `边缘距零点 ${microInfo.thimbleEdgeMm.toFixed(2)} mm（0 在左，向右侧增大 13.98 mm）`);
  check('1920 螺旋测微头有固定读数基准指针', microInfo.datumVisible === true);
  check('1920 切到螺旋测微头后读数步长和微调按钮同步为 0.01 mm', microInfo.sliderStep === '0.01'
    && microInfo.fineLabels.includes('+0.01') && microInfo.fineLabels.includes('−0.01'), `step=${microInfo.sliderStep}，按钮 ${microInfo.fineLabels.join('/')}`);
  check('1920 测量头 3D 标签同步显示螺旋测微 0.01 mm', microInfo.labelSub.includes('螺旋测微') && microInfo.labelSub.includes('0.01'));
  await page.screenshot({ path: path.join(root, '_work', 'visual-micrometer.png') });
  await page.locator('#headTypeSwitch [data-head-type="vernier"]').click();

  await page.locator('#headRotSlider').evaluate(el => {
    el.value = '8';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(250);
  await page.locator('#viewDock [data-view="head"]').click();
  await page.waitForFunction(() => !window.DoubleSlitCourseware.getScene().viewTween, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const vernierView = await page.evaluate(() => {
    const sc = window.DoubleSlitCourseware.getScene();
    const V = sc.camera.position.constructor;
    const rect = sc.renderer.domElement.getBoundingClientRect();
    const mainCenter = sc.measurementRuler.getWorldPosition(new V());
    const vernCenter = sc.vernierGroup.getWorldPosition(new V());
    const project = (z) => {
      const p = new V(mainCenter.x, mainCenter.y, z).project(sc.camera);
      return { x: rect.left + (p.x * 0.5 + 0.5) * rect.width };
    };
    return {
      main0X: project(mainCenter.z + 0.035).x,
      main70X: project(mainCenter.z - 0.035).x,
      vernier0X: project(vernCenter.z + 0.0245).x,
      reading: window.DoubleSlitCourseware.getState().reading
    };
  });
  console.log('vernier view', vernierView);
  check('1920 测量头主尺和游标零点都在左端', vernierView.main0X < vernierView.main70X
    && vernierView.vernier0X > vernierView.main0X && vernierView.vernier0X < vernierView.main70X,
    `主尺0 x=${vernierView.main0X.toFixed(0)}，游标0 x=${vernierView.vernier0X.toFixed(0)}，主尺70 x=${vernierView.main70X.toFixed(0)}`);
  const drag = await page.evaluate(() => {
    const api = window.DoubleSlitCourseware, sc = api.getScene();
    const V = sc.camera.position.constructor;
    const ringWorld = sc.measurementEye.localToWorld(new V(0.0135, 0.006, 0.028));
    const centerWorld = sc.measurementEye.getWorldPosition(new V());
    const r = sc.renderer.domElement.getBoundingClientRect();
    const proj = w => {
      const p = w.clone().project(sc.camera);
      return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
    };
    return { ring: proj(ringWorld), center: proj(centerWorld), before: api.getState().headRot };
  });
  const { ring, center } = drag;
  const a0 = Math.atan2(ring.y - center.y, ring.x - center.x);
  const radius = Math.hypot(ring.x - center.x, ring.y - center.y);
  await page.mouse.move(ring.x, ring.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    const a = a0 + (i / 8) * (Math.PI * 18 / 180);
    await page.mouse.move(center.x + Math.cos(a) * radius, center.y + Math.sin(a) * radius);
    await page.waitForTimeout(50);
  }
  await page.mouse.up();
  await page.waitForTimeout(350);
  const after = await page.evaluate(() => window.DoubleSlitCourseware.getState().headRot);
  check('1920 沿目镜外环圆周拖动可改变测量头转角', after < drag.before - 5,
    `${drag.before}° → ${after}°（顺时针拖动，转角减小，沿光轴转动）`);
  await page.screenshot({ path: path.join(root, '_work', 'visual-head-drag.png') });

  // 打开数据处理，核对公式卡和表头中的 KaTeX
  await openSheet(page, 'data');
  const data = await page.evaluate(() => ({
    active: !!document.querySelector('#sheetData.is-active'),
    formulaMath: document.querySelectorAll('#sheetData .formula-card .katex').length,
    headerMath: document.querySelectorAll('#sheetData .data-table th .katex').length,
    dialogOpacity: getComputedStyle(document.querySelector('.overlay-dialog')).opacity
  }));
  check('1920 数据处理弹层可见', data.active && Number(data.dialogOpacity) === 1, `opacity ${data.dialogOpacity}`);
  check('1920 数据处理公式卡已用数学排版', data.formulaMath > 0, `${data.formulaMath} 个 KaTeX`);
  check('1920 数据处理表头已用数学排版', data.headerMath > 0, `${data.headerMath} 个 KaTeX`);
  await page.locator('.overlay-close').click();
  await page.waitForTimeout(200);

  // 原理演示：确认弹层和画布都呈现
  await openSheet(page, 'principle');
  await page.waitForTimeout(700);
  const principle = await page.evaluate(() => ({
    active: !!document.querySelector('#sheetPrinciple.is-active'),
    dialogOpacity: getComputedStyle(document.querySelector('.overlay-dialog')).opacity,
    canvas: (() => { const c = document.querySelector('#principleCanvas'); return c ? { w: c.width, h: c.height } : null; })(),
    math: document.querySelectorAll('#sheetPrinciple .katex').length
  }));
  check('1920 原理演示弹层与画布已显示', principle.active && Number(principle.dialogOpacity) === 1 && !!principle.canvas?.w,
    `canvas ${principle.canvas?.w}×${principle.canvas?.h}`);
  check('1920 原理演示公式已排版', principle.math > 10, `${principle.math} 个 KaTeX`);
  await page.screenshot({ path: path.join(root, '_work', 'visual-principle.png') });
  await page.locator('.overlay-close').click();

  check('1920 全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' ; '));
  await page.close();
}

// ---------------------------------------------------------------- 1366 layout
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await ready(page);
  const init = await page.evaluate(() => ({
    docW: document.documentElement.scrollWidth,
    consoleW: document.querySelector('#controlPanel').clientWidth,
    stageW: document.querySelector('#stage').clientWidth,
    labels: [...document.querySelectorAll('.scene-label')].filter(el => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden').map(el => el.getBoundingClientRect()),
    raw: (function () {
      const root = document.querySelector('#stepCard');
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const bad = [];
      let n;
      while ((n = walker.nextNode())) if ((n.nodeValue || '').includes('\\(') || (n.nodeValue || '').includes('\\[')) bad.push(n.nodeValue.trim().slice(0, 40));
      return bad.join(' | ');
    })()
  }));
  check('1366 页面无横向溢出', init.docW <= 1366, `${init.docW}px`);
  check('1366 右侧操作台保持宽版', init.consoleW >= 370, `${init.consoleW}px`);
  check('1366 步骤卡公式已渲染', !init.raw, init.raw);
  check('1366 3D 标签互不重叠', overlapCount(init.labels) === 0, `可见 ${init.labels.length} 个`);

  for (const sheet of ['principle', 'equipment', 'data', 'notes']) {
    await openSheet(page, sheet);
    const info = await page.evaluate(() => {
      const active = document.querySelector('.sheet.is-active');
      const dialog = document.querySelector('.overlay-dialog');
      const body = document.querySelector('#overlayBody');
      return {
        sheet: active?.dataset.sheet,
        visible: !!active,
        dialogOpacity: getComputedStyle(dialog).opacity,
        bodyOverflow: body.scrollWidth - body.clientWidth,
        dialogW: dialog.clientWidth,
        katexErrors: document.querySelectorAll('.katex-error').length,
        katex: document.querySelectorAll('.sheet.is-active .katex').length
      };
    });
    check(`1366 ${sheet} 弹层无横向溢出且已排版`, info.visible && Number(info.dialogOpacity) === 1 && info.bodyOverflow <= 1 && info.katexErrors === 0,
      `body 溢出 ${info.bodyOverflow}px，KaTeX ${info.katex} 个`);
    await page.locator('.overlay-close').click();
    await page.waitForTimeout(150);
  }
  check('1366 全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' ; '));
  await page.close();
}

await browser.close();
if (failures) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nVisual / layout checks passed.');
