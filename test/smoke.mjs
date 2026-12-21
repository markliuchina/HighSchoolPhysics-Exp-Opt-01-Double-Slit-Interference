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
await page.waitForFunction(() => window.DoubleSlitCourseware?.getState, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2500);
console.log('Title:', await page.title());
console.log('Ready:', await page.evaluate(() => !!window.DoubleSlitCourseware));
if (await page.evaluate(() => !!window.DoubleSlitCourseware)) {
  console.log('State:', await page.evaluate(() => JSON.stringify(window.DoubleSlitCourseware.getState())));
}
console.log('Errors:', errors.slice(0, 20));
await page.screenshot({ path: path.join(shots, 'initial.png'), fullPage: false });
await browser.close();

