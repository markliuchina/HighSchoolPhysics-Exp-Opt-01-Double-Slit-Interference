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
const clickInstall = async (part) => {
  const btn = page.locator(`#assemblyGrid [data-install="${part}"]`);
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await page.waitForTimeout(80);
};
const setSlider = async (sel, value) => {
  await page.locator(sel).evaluate((el, value) => {
    el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await page.waitForTimeout(160);
};

// Step 0 via actual buttons
for (const part of ['supports', 'tube', 'extension', 'double', 'single', 'observation']) await clickInstall(part);
console.log('step0 next disabled?', await page.locator('#btnNext').isDisabled());
console.log('step0 tasks done', await page.locator('#stepCard .task-row.is-done').count());
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 1
await clickInstall('lamp');
await clickInstall('lens');
await page.locator('#btnLeads').click();
await page.locator('#powerSwitchBtn').click();
for (const v of [4, 6, 8, 10, 12]) await page.locator(`#voltageGrid [data-v="${v}"]`).click();
console.log('step1 after power', await state().then(s => ({ power: s.powerOn, v: s.voltage, leads: s.leadsConnected, startedLow: s.flags.lampStartedLow })), 'next disabled', await page.locator('#btnNext').isDisabled());
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 2
await page.locator('#consoleSections #secAlign').evaluate(el => { el.open = true; });
await setSlider('#lampDistSlider', 250);
await setSlider('#lensDistSlider', 50);
await setSlider('#lensYSlider', 0);
await setSlider('#slitAngleSlider', 0);
const pad = page.locator('#alignPad');
await pad.scrollIntoViewIfNeeded();
const box = await pad.boundingBox();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await page.waitForTimeout(500);
console.log('step2', await state().then(s => ({ lamp: [s.lampSlitMm, s.lampLensMm], offs: [s.lampY, s.lampZ, s.lensY], angle: s.slitAngle, white: s.flags.whiteSeen })), 'next disabled', await page.locator('#btnNext').isDisabled());
await page.screenshot({ path: path.join(shots, 'ui-step2.png') });
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 3
await page.locator('#secOptics').evaluate(el => { el.open = true; });
await page.locator('#filterChips [data-filter="red"]').click();
await page.locator('#secMeasurement').evaluate(el => { el.open = true; });
await page.locator('#headSwap [data-head="measurement"]').click();
await page.waitForTimeout(250);
await setSlider('#focusSlider', 1);
await setSlider('#headRotSlider', 0);
console.log('step3', await state().then(s => ({ filter: s.filter, meas: s.installed.measurement, obs: s.installed.observation, focus: s.focus, rot: s.headRot, redSeen: s.flags.redSeen })), 'next disabled', await page.locator('#btnNext').isDisabled());
await page.locator('#btnNext').click();
await page.waitForTimeout(900);

// Step 4: 用毫米直尺测量并记录双缝到分划板的距离 L
const s4 = await state();
console.log('step4 length', { step: s4.step, L: s4.L, measuredL: s4.measuredL, aligned: s4.lengthRulerAligned, nextDisabled: await page.locator('#btnNext').isDisabled() });
await page.locator('#btnSnapRuler').click();
await page.waitForTimeout(1000);
const s4a = await state();
console.log('step4 snapped', { aligned: s4a.lengthRulerAligned, nextDisabled: await page.locator('#btnNext').isDisabled(), hint: await page.locator('#lReadHint').innerText() });
await page.locator('#btnRecordL').click();
await page.waitForTimeout(350);
const s4b = await state();
console.log('step4 recorded', { measuredL: s4b.measuredL, nextDisabled: await page.locator('#btnNext').isDisabled() });
await page.screenshot({ path: path.join(shots, 'ui-step4-length.png') });
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 5 helper
const record = async (reading, which) => {
  await setSlider('#readingSlider', reading);
  const btn = page.locator(which === 'a1' ? '#recordA1' : '#recordAn');
  await btn.waitFor({ state: 'visible' });
  await page.waitForFunction(([which]) => {
    const el = document.querySelector(which === 'a1' ? '#recordA1' : '#recordAn');
    return el && !el.disabled;
  }, [which], { timeout: 5000 });
  console.log('record enabled', reading, which);
  await btn.click();
  await page.waitForTimeout(200);
};
await record(6.80, 'a1');
await record(12.20, 'an');
await page.locator('#conditionCards [data-condition="red_020"]').click();
await page.waitForTimeout(150);
await record(7.24, 'a1');
await record(13.98, 'an');
console.log('step5 red', await state().then(s => s.records), 'next disabled', await page.locator('#btnNext').isDisabled());
await page.screenshot({ path: path.join(shots, 'ui-step5-red.png') });
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 6
await page.locator('#conditionCards [data-condition="blue_025"]').click();
await page.waitForTimeout(200);
await record(6.20, 'a1');
await record(9.82, 'an');
await page.locator('#conditionCards [data-condition="blue_020"]').click();
await page.waitForTimeout(200);
await record(6.50, 'a1');
await record(11.02, 'an');
console.log('step6 blue', await state().then(s => s.records), 'next disabled', await page.locator('#btnNext').isDisabled());
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 7 -> data
await page.locator('#guidedView .step-action-btn[data-action="open-data"]').click();
await page.waitForTimeout(500);
await page.locator('#sheetData [data-action="conclude"]').click();
await page.waitForTimeout(300);
await page.locator('#overlayBody').evaluate(el => { el.scrollTop = 0; });
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(shots, 'ui-data-top.png') });
await page.locator('.overlay-close').click();
await page.waitForTimeout(300);
console.log('step7 next disabled', await page.locator('#btnNext').isDisabled());
await page.locator('#btnNext').click();
await page.waitForTimeout(500);

// Step 8
await page.locator('#guidedView .step-action-btn[data-action="open-notes"]').click();
await page.waitForTimeout(500);
for (let qi = 0; qi < 5; qi++) await page.locator(`#sheetNotes .quiz-option[data-quiz-q="${qi}"]`).nth([0, 1, 0, 0, 1][qi]).click();
await page.locator('#quizSubmit').click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(shots, 'ui-notes.png') });
await page.locator('.overlay-close').click();
await page.waitForTimeout(400);
console.log('final next text', await page.locator('#btnNext').innerText(), 'disabled', await page.locator('#btnNext').isDisabled());
console.log('final step tasks', await page.locator('#stepCard .task-row.is-done').count(), await page.locator('#stepCard .task-row').count());
await page.screenshot({ path: path.join(shots, 'ui-final.png') });

// free mode check
await page.locator('.mode-btn[data-mode="free"]').click();
await page.waitForTimeout(600);
console.log('free', await state().then(s => ({ mode: s.mode, power: s.powerOn, heads: [s.installed.observation, s.installed.measurement] })));
await page.screenshot({ path: path.join(shots, 'ui-free.png') });
await page.locator('.mode-btn[data-mode="guided"]').click();
await page.waitForTimeout(500);

// reload persistence
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.DoubleSlitCourseware?.getState, null, { timeout: 30000 });
await page.waitForTimeout(800);
console.log('after reload', await state().then(s => ({ step: s.step, done: s.flags.notesRead, quiz: s.quiz.submitted, avg: s.records.red_020.a1 })));
console.log('Errors:', errors.slice(0, 10));
await browser.close();

