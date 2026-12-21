import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const outFile = process.argv[2] || path.join(root, '双缝干涉测波长_3D交互课件.html');
const tmpJs = path.join(root, '_work', 'bundle.js');
await mkdir(path.join(root, '_work'), { recursive: true });

// KaTeX 的 CSS 与数学字体必须内嵌，保证单文件离线可用
async function inlineKatexCss() {
  const cssPath = path.join(root, 'node_modules', 'katex', 'dist', 'katex.min.css');
  let css = await readFile(cssPath, 'utf8');
  const matches = [...css.matchAll(/src:url\(fonts\/([^)]+\.woff2)\) format\("woff2"\),url\(fonts\/[^)]+\.woff\) format\("woff"\),url\(fonts\/[^)]+\.ttf\) format\("truetype"\)/g)];
  for (const m of matches) {
    const fontPath = path.join(root, 'node_modules', 'katex', 'dist', 'fonts', m[1]);
    const b64 = (await readFile(fontPath)).toString('base64');
    const replacement = `src:url(data:font/woff2;base64,${b64}) format("woff2")`;
    css = css.replace(m[0], replacement);
  }
  return css;
}

const katexCss = await inlineKatexCss();
const result = await build({
  entryPoints: [path.join(root, 'src', 'main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: process.env.NODE_ENV !== 'development',
  legalComments: 'none',
  write: false,
  logLevel: 'warning'
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(path.join(root, 'src', 'styles.css'), 'utf8');
const template = await readFile(path.join(root, 'index.template.html'), 'utf8');
const threeLicense = `/*! Three.js r187 (MIT) — https://threejs.org\nOrbitControls / CSS2DRenderer / RoomEnvironment / RoundedBoxGeometry from three/examples.\n*/`;
const thirdPartyLicenses = [
  await readFile(path.join(root, 'node_modules', 'three', 'LICENSE'), 'utf8'),
  await readFile(path.join(root, 'node_modules', 'katex', 'LICENSE'), 'utf8')
].map(text => `/*!\n${text.trim()}\n*/`).join('\n');
const html = template
  .replace('<!--KATEX-->', () => `<style id="katex-style">\n${katexCss}\n</style>`)
  .replace('<!--STYLE-->', () => `<style>\n${css}\n</style>`)
  .replace('<!--SCRIPT-->', () => `<script>\n${threeLicense}\n${thirdPartyLicenses}\n${js}\n</script>`);
await writeFile(outFile, html, 'utf8');
const kb = Buffer.byteLength(html, 'utf8') / 1024;
console.log(`Built ${outFile} (${kb.toFixed(1)} KB)`);
