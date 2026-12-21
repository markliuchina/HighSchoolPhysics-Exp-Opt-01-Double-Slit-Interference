import {
  wavelengthToRGB, linearToSrgb, fringeSpacingMm, buildFringeProfile, sinc
} from './physics.js';
import { makePatternStrip } from './view.js';
import { typesetMath, tex } from './math.js';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function rgba([r, g, b], a) {
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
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

export class PrincipleStudio {
  constructor(root) {
    this.root = root;
    this.visible = false;
    this.raf = 0;
    this.playing = true;
    this.lam = 642;
    this.d = 0.25;
    this.L = 700;
    this.white = false;
    this.selectedX = 0.9; // mm
    this.time = 0;
    this.lastTs = 0;
    this.whiteProfile = null;
    this.whiteProfileKey = '';
    this.dragging = false;
    this.loop = this.loop.bind(this);
    this.buildDom();
    this.bind();
  }

  buildDom() {
    this.root.innerHTML = `
      <div class="principle-layout">
        <section class="principle-visual">
          <div class="principal-head">
            <div>
              <span class="eyebrow">Wave Optics · 相干叠加</span>
              <h3>从两列波到一条公式</h3>
            </div>
            <div class="principle-legend">
              <span><i class="lg-dot lg-s1"></i>\\(S_1\\) 波源</span>
              <span><i class="lg-dot lg-s2"></i>\\(S_2\\) 波源</span>
              <span><i class="lg-line"></i>光程差 \\(\\Delta r\\)</span>
            </div>
          </div>
          <div class="principle-canvas-wrap">
            <canvas id="principleCanvas"></canvas>
            <div class="principle-watermark" id="pWatermark"></div>
            <div class="canvas-badge">示意图 · 波的横向尺度已放大</div>
          </div>
          <div class="principle-controls">
            <div class="p-slider-row">
              <label><span>波长 \\(\\lambda\\)</span><output id="pLamOut">642 nm</output></label>
              <input id="pLam" class="range" type="range" min="400" max="700" step="1" value="642" aria-label="波长">
              <div class="p-mini-chips">
                <button type="button" class="mini-chip p-chip-red" data-lam="642">红光 \\(642\\,\\mathrm{nm}\\)</button>
                <button type="button" class="mini-chip p-chip-green" data-lam="535">绿光 \\(535\\,\\mathrm{nm}\\)</button>
                <button type="button" class="mini-chip p-chip-blue" data-lam="430">蓝光 \\(430\\,\\mathrm{nm}\\)</button>
              </div>
            </div>
            <div class="p-slider-row">
              <label><span>双缝间距 \\(d\\)</span><output id="pDOut">0.250 mm</output></label>
              <input id="pD" class="range amber" type="range" min="0.10" max="0.40" step="0.005" value="0.25" aria-label="双缝间距">
              <div class="p-mini-chips">
                <button type="button" class="mini-chip" data-d="0.25">\\(d = 0.250\\,\\mathrm{mm}\\)</button>
                <button type="button" class="mini-chip" data-d="0.20">\\(d = 0.200\\,\\mathrm{mm}\\)</button>
              </div>
            </div>
            <div class="p-slider-row">
              <label><span>双缝到屏 \\(L\\)</span><output id="pLOut">700 mm</output></label>
              <input id="pL" class="range amber" type="range" min="500" max="1000" step="10" value="700" aria-label="双缝到屏距离">
              <div class="p-mini-chips">
                <button type="button" class="mini-chip" id="pWhiteBtn">光屏预览：单色光</button>
                <button type="button" class="mini-chip" id="pPauseBtn">暂停波纹</button>
              </div>
            </div>
          </div>
        </section>
        <aside class="principle-notes">
          <h3>定量关系</h3>
          <ol class="derivation">
            <li><b>同相相干光源</b><span>光通过单缝后照亮双缝，\\(S_1\\)、\\(S_2\\) 成为同相的相干光源。</span></li>
            <li><b>光程差</b><span>到 \\(P\\) 点的路程差 \\(\\Delta r = r_2 - r_1\\)。小角度下 \\(\\Delta r \\approx d\\sin\\theta \\approx \\frac{d\\,x}{L}\\)。</span></li>
            <li><b>明暗条件</b><span>亮纹：\\(\\Delta r = k\\lambda\\)；暗纹：\\(\\Delta r = (2k+1)\\frac{\\lambda}{2}\\)。</span></li>
            <li><b>条纹间距</b><span>相邻亮纹中心间距 \\(\\Delta x = \\frac{L\\lambda}{d}\\)，因此 \\(\\lambda = \\frac{d\\,\\Delta x}{L}\\)。</span></li>
          </ol>
          <div class="p-live">
            <div class="p-live-main">
              <span>相邻亮纹间距 \\(\\Delta x\\)</span>
              <strong id="pDxOut">1.798 mm</strong>
            </div>
            <div class="p-live-grid">
              <div><span>\\(P\\) 点位置 \\(x\\)</span><b id="pXOut">+0.90 mm</b></div>
              <div><span>光程差 \\(\\Delta r\\)</span><b id="pDrOut">0.00 nm</b></div>
              <div><span>\\(\\Delta r/\\lambda\\)</span><b id="pQOut">0.00</b></div>
              <div><span>相对光强 \\(I/I_0\\)</span><b id="pIOut">0.00</b></div>
            </div>
            <div id="pVerdict" class="p-verdict">过渡区</div>
          </div>
          <div class="p-tip">
            <span class="tip-mark">↕</span>
            <span>用鼠标拖动光屏上的亮点 P，观察光程差如何随位置变化；也可直接拖动下方“光屏正视”中的同一位置。</span>
          </div>
          <div class="p-formula-big" id="pBigFormula"></div>
        </aside>
      </div>
    `;
    this.root.querySelector('#pBigFormula').innerHTML = tex('\\lambda = \\dfrac{d\\,\\Delta x}{L}', true);
    typesetMath(this.root);
    this.watermark = this.root.querySelector('#pWatermark');
    this.canvas = this.root.querySelector('#principleCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.lamInput = this.root.querySelector('#pLam');
    this.dInput = this.root.querySelector('#pD');
    this.LInput = this.root.querySelector('#pL');
    this.lamOut = this.root.querySelector('#pLamOut');
    this.dOut = this.root.querySelector('#pDOut');
    this.LOut = this.root.querySelector('#pLOut');
    this.dxOut = this.root.querySelector('#pDxOut');
    this.xOut = this.root.querySelector('#pXOut');
    this.drOut = this.root.querySelector('#pDrOut');
    this.qOut = this.root.querySelector('#pQOut');
    this.iOut = this.root.querySelector('#pIOut');
    this.verdict = this.root.querySelector('#pVerdict');
    this.whiteBtn = this.root.querySelector('#pWhiteBtn');
    this.pauseBtn = this.root.querySelector('#pPauseBtn');
  }

  bind() {
    this.lamInput.addEventListener('input', () => {
      this.lam = +this.lamInput.value;
      this.white = false;
      this.updateOutputs();
      this.requestDraw(true);
    });
    this.dInput.addEventListener('input', () => {
      this.d = +this.dInput.value;
      this.updateOutputs();
      this.requestDraw(true);
    });
    this.LInput.addEventListener('input', () => {
      this.L = +this.LInput.value;
      this.updateOutputs();
      this.requestDraw(true);
    });
    this.root.querySelectorAll('[data-lam]').forEach(b => b.addEventListener('click', () => {
      this.lam = +b.dataset.lam; this.white = false;
      this.lamInput.value = this.lam;
      this.updateOutputs(); this.requestDraw(true);
    }));
    this.root.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => {
      this.d = +b.dataset.d; this.dInput.value = this.d;
      this.updateOutputs(); this.requestDraw(true);
    }));
    this.whiteBtn.addEventListener('click', () => {
      this.white = !this.white;
      this.whiteBtn.textContent = this.white ? '光屏预览：白光' : '光屏预览：单色光';
      this.whiteBtn.classList.toggle('is-on', this.white);
      this.requestDraw(true);
    });
    this.pauseBtn.addEventListener('click', () => {
      this.playing = !this.playing;
      this.pauseBtn.textContent = this.playing ? '暂停波纹' : '继续波纹';
      this.pauseBtn.classList.toggle('is-on', !this.playing);
    });

    const canvas = this.canvas;
    const setXFromEvent = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
      const layout = this.layout || this.computeLayout(rect.width, rect.height);
      const inStrip = y >= layout.stripY - 10 && y <= layout.stripY + layout.stripH + 12;
      const inScreen = Math.abs(x - layout.screenX) < 34;
      if (!this.dragging) {
        if (inStrip) {
          this.dragging = 'strip';
        } else if (inScreen || (x > layout.barrierX + 30 && Math.abs(y - (layout.cy - (this.selectedX / 15) * layout.screenHalf)) < 40)) {
          this.dragging = 'screen';
        } else return false;
        canvas.setPointerCapture?.(ev.pointerId);
      }
      if (this.dragging === 'strip') {
        const t = clamp((x - layout.stripX) / layout.stripW, 0, 1);
        this.selectedX = (t * 2 - 1) * 15;
      } else {
        const t = clamp((layout.cy - y) / layout.screenHalf, -1, 1);
        this.selectedX = t * 15;
      }
      this.updateOutputs();
      this.requestDraw(true);
      return true;
    };
    canvas.addEventListener('pointerdown', (ev) => {
      // 清理可能残留的上一次拖动监听
      if (this._dragMove) window.removeEventListener('pointermove', this._dragMove);
      if (this._dragUp) {
        window.removeEventListener('pointerup', this._dragUp);
        window.removeEventListener('pointercancel', this._dragUp);
      }
      this.dragging = false;
      if (setXFromEvent(ev)) {
        ev.preventDefault();
        const move = (e2) => {
          if (!this.dragging) return;
          const rect = canvas.getBoundingClientRect();
          const x = e2.clientX - rect.left, y = e2.clientY - rect.top;
          const layout = this.layout;
          if (this.dragging === 'strip') {
            this.selectedX = (clamp((x - layout.stripX) / layout.stripW, 0, 1) * 2 - 1) * 15;
          } else {
            this.selectedX = clamp((layout.cy - y) / layout.screenHalf, -1, 1) * 15;
          }
          this.updateOutputs();
          this.requestDraw(true);
        };
        const up = () => {
          this.dragging = false;
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          this._dragMove = null;
          this._dragUp = null;
        };
        this._dragMove = move;
        this._dragUp = up;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      }
    });
    this.whiteBtn.classList.remove('is-on');
    this.updateOutputs();
  }

  show() {
    this.visible = true;
    this.resize();
    this.updateOutputs(true);
    this.lastTs = performance.now();
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  hide() {
    this.visible = false;
    if (this._dragUp) this._dragUp();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resize(redraw = true) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(rect.width * dpr), H = Math.round(rect.height * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W; this.canvas.height = H;
    }
    this.dpr = dpr;
    this.cssW = rect.width; this.cssH = rect.height;
    this.layout = this.computeLayout(rect.width, rect.height);
    if (redraw) this.requestDraw(true);
  }

  computeLayout(w, h) {
    const mainH = h * 0.735;
    const barrierX = Math.max(112, w * 0.175);
    const screenX = w - 74;
    const cy = mainH * 0.49;
    const screenHalf = mainH * 0.40;
    const stripX = 48, stripW = w - 96;
    const stripY = mainH + 42, stripH = Math.max(68, h - stripY - 24);
    return { w, h, mainH, barrierX, screenX, cy, screenHalf, stripX, stripW, stripY, stripH };
  }

  updateOutputs(initial = false) {
    if (!this.lamInput) return;
    this.lam = clamp(this.lam, 400, 700);
    this.d = clamp(this.d, 0.1, 0.4);
    this.L = clamp(this.L, 500, 1000);
    this.lamInput.value = this.lam;
    this.dInput.value = this.d;
    this.LInput.value = this.L;
    this.lamOut.textContent = `${Math.round(this.lam)} nm`;
    this.dOut.textContent = `${this.d.toFixed(3)} mm`;
    this.LOut.textContent = `${Math.round(this.L)} mm`;
    const dx = (this.lam * 1e-6) * this.L / this.d;
    this.dxOut.textContent = `${dx.toFixed(3)} mm`;
    const xm = this.selectedX * 1e-3;
    const dm = this.d * 1e-3;
    const Lm = this.L * 1e-3;
    const lamM = this.lam * 1e-9;
    const r1 = Math.hypot(Lm, xm - dm / 2);
    const r2 = Math.hypot(Lm, xm + dm / 2);
    const dr = Math.abs(r2 - r1);
    const q = dr / lamM;
    const intensity = Math.pow(Math.cos(Math.PI * q), 2);
    this.xOut.textContent = `${this.selectedX >= 0 ? '+' : ''}${this.selectedX.toFixed(2)} mm`;
    this.drOut.textContent = `${(dr * 1e9).toFixed(1)} nm`;
    this.qOut.textContent = q.toFixed(2);
    this.iOut.textContent = intensity.toFixed(2);
    // 画布左上角的参数水印改用标准数学公式排版
    const wmKey = `${Math.round(this.lam)}|${this.d.toFixed(3)}|${Math.round(this.L)}`;
    if (this._wmKey !== wmKey && this.watermark) {
      this._wmKey = wmKey;
      this.watermark.innerHTML = tex(
        `\\lambda = ${Math.round(this.lam)}\\ \\mathrm{nm}\\qquad d = ${this.d.toFixed(3)}\\ \\mathrm{mm}\\qquad L = ${Math.round(this.L)}\\ \\mathrm{mm}`,
        false
      );
    }
    // 判定
    let verdictHtml, verdictPlain, verdictKey, cls;
    const nearest = Math.round(q);
    const darkDist = Math.abs(q - (Math.floor(q) + 0.5));
    if (Math.abs(q - nearest) < 0.12) {
      cls = 'bright';
      verdictKey = `bright:${nearest}`;
      verdictHtml = `亮纹 · 接近 \\(\\Delta r = ${nearest === 0 ? '0' : `${nearest}\\lambda`}\\)`;
      verdictPlain = `亮纹 · 接近 Δr = ${nearest}λ`;
    } else if (darkDist < 0.12) {
      cls = 'dark';
      verdictKey = 'dark';
      verdictHtml = '暗纹 · 接近 \\(\\Delta r = (2k+1)\\frac{\\lambda}{2}\\)';
      verdictPlain = '暗纹 · 接近 Δr = (2k+1)λ/2';
    } else {
      cls = 'mid';
      verdictKey = 'mid';
      verdictHtml = verdictPlain = '过渡区 · 光强介于明暗之间';
    }
    if (this._verdictKey !== verdictKey) {
      this._verdictKey = verdictKey;
      this.verdict.innerHTML = verdictHtml;
      typesetMath(this.verdict);
      this.verdict.title = verdictPlain;
    }
    this.verdict.dataset.kind = cls;
    // 画布 & 侧栏
  }

  requestDraw(now = true) {
    if (!this.visible) return;
    if (now) this.draw(performance.now());
    else if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  loop(ts) {
    if (!this.visible) { this.raf = 0; return; }
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (ts - (this.lastTs || ts)) / 1000);
    this.lastTs = ts;
    if (this.playing) this.time += dt;
    this.draw(ts);
  }

  getWhiteProfile() {
    const key = `${this.d}|${this.L}`;
    if (this.whiteProfile && this.whiteProfileKey === key) return this.whiteProfile;
    this.whiteProfile = buildFringeProfile({ filter: 'white', d: this.d, L: this.L });
    this.whiteProfileKey = key;
    return this.whiteProfile;
  }

  draw(ts) {
    if (!this.visible) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2) return;
    if (!this.layout || Math.abs(this.layout.w - rect.width) > 1 || Math.abs(this.layout.h - rect.height) > 1) {
      this.resize(false);
      if (!this.layout) return;
    }
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    const L = this.layout;
    const W = L.w, H = L.h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 背景
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#071822');
    bg.addColorStop(0.55, '#08141c');
    bg.addColorStop(1, '#050d13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // 淡网格
    ctx.save();
    ctx.strokeStyle = 'rgba(89,148,171,0.055)';
    ctx.lineWidth = 1;
    for (let x = 40; x < W; x += 42) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, L.mainH); ctx.stroke(); }
    for (let y = 20; y < L.mainH; y += 42) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.restore();

    const [cr, cg, cb] = wavelengthToRGB(this.lam);
    const color = [cr, cg, cb];
    const { barrierX, screenX, cy, screenHalf } = L;
    const visLam = 14 + ((this.lam - 400) / 300) * 13;
    const dv = 18 + ((this.d - 0.10) / 0.30) * 34;
    const sy1 = cy - dv / 2, sy2 = cy + dv / 2;
    const maxR = Math.hypot(screenX - barrierX, screenHalf + dv) + 12;

    // 入射平面波
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, barrierX - 14, L.mainH); ctx.clip();
    const waveFronts = 14;
    const phaseIn = (this.time * 38) % visLam;
    for (let n = 0; n < waveFronts; n++) {
      const x = barrierX - 20 - n * visLam - phaseIn;
      if (x < -visLam) continue;
      const alpha = 0.10 + 0.18 * (1 - n / waveFronts);
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, L.mainH - 22); ctx.stroke();
    }
    ctx.restore();

    // 双缝屏
    ctx.save();
    ctx.fillStyle = '#11222b';
    ctx.strokeStyle = 'rgba(120,167,184,0.35)';
    ctx.lineWidth = 1.3;
    ctx.fillRect(barrierX - 9, 22, 18, L.mainH - 44);
    ctx.strokeRect(barrierX - 9, 22, 18, L.mainH - 44);
    // 两条缝
    for (const yy of [sy1, sy2]) {
      const grd = ctx.createLinearGradient(barrierX - 12, 0, barrierX + 12, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.5, rgba(color, 0.9));
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(barrierX - 12, yy - 4.5, 24, 9);
      ctx.fillStyle = '#061014';
      ctx.fillRect(barrierX - 6.2, yy - 2.2, 12.4, 4.4);
    }
    ctx.restore();

    // 圆弧波前（示意）
    ctx.save();
    ctx.beginPath();
    ctx.rect(barrierX + 9, 0, screenX - barrierX - 9, L.mainH);
    ctx.clip();
    const phaseW = (this.time * 58) % visLam;
    const nStep = 1;
    for (let s = 0; s < 2; s++) {
      const ox = barrierX, oy = s === 0 ? sy1 : sy2;
      for (let n = 0; n < 70; n++) {
        const r = phaseW + n * visLam;
        if (r > maxR) break;
        const alpha = (s === 0 ? 0.36 : 0.24) * (1 - r / maxR) + 0.025;
        ctx.strokeStyle = rgba(color, alpha);
        ctx.lineWidth = s === 0 ? 1.25 : 1.0;
        ctx.beginPath();
        ctx.arc(ox, oy, r, -Math.PI / 2.15, Math.PI / 2.15);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 光屏
    ctx.save();
    ctx.fillStyle = '#d9e3e6';
    ctx.globalAlpha = 0.22;
    ctx.fillRect(screenX - 3, cy - screenHalf - 8, 6, screenHalf * 2 + 16);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(204,232,241,0.68)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(screenX, cy - screenHalf - 8);
    ctx.lineTo(screenX, cy + screenHalf + 8);
    ctx.stroke();
    ctx.restore();

    // 光屏上的光强（侧视截面）
    ctx.save();
    ctx.beginPath();
    ctx.rect(screenX + 5, cy - screenHalf - 8, 18, screenHalf * 2 + 16);
    ctx.clip();
    const step = 1.6;
    if (this.white) this.ensureWhiteSideColors();
    for (let yy = cy - screenHalf - 8; yy <= cy + screenHalf + 8; yy += step) {
      const xmm = ((cy - yy) / screenHalf) * 15;
      if (this.white && this._sideColors) {
        ctx.fillStyle = this.whiteSideColorAt(xmm);
      } else {
        const intensity = this.fringeIntensity(xmm, this.lam, this.d, this.L);
        const env = this.envelopeMm(xmm, this.lam, this.d, this.L);
        ctx.fillStyle = rgba(color, clamp(0.06 + intensity * env * 0.95, 0, 1));
      }
      ctx.fillRect(screenX + 5, yy, 18, step + 0.5);
    }
    ctx.restore();

    // 光程差光线
    const px = screenX - 3;
    const py = cy - (this.selectedX / 15) * screenHalf;
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = 'rgba(255,205,120,0.84)';
    ctx.beginPath(); ctx.moveTo(barrierX, sy1); ctx.lineTo(px, py); ctx.stroke();
    ctx.strokeStyle = 'rgba(130,215,255,0.84)';
    ctx.beginPath(); ctx.moveTo(barrierX, sy2); ctx.lineTo(px, py); ctx.stroke();
    ctx.restore();
    // P 点
    ctx.save();
    ctx.fillStyle = '#fff7dc';
    ctx.strokeStyle = 'rgba(255,210,120,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(3,10,14,0.82)';
    ctx.beginPath(); ctx.arc(px, py, 3.6, 0, Math.PI * 2); ctx.fill();
    // P 标签
    ctx.fillStyle = 'rgba(232,248,255,0.95)';
    ctx.font = '700 20px "Bahnschrift", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('P', px + 12, py - 10);
    ctx.textAlign = 'right';
    ctx.font = '500 15px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(190,225,238,0.75)';
    ctx.fillText('光屏', px - 14, cy - screenHalf - 16);
    ctx.fillStyle = 'rgba(202,232,243,0.82)';
    ctx.font = '700 19px "Bahnschrift", "Microsoft YaHei", sans-serif';
    ctx.fillText('S₁', barrierX - 27, sy1 - 8);
    ctx.fillText('S₂', barrierX - 27, sy2 + 21);

    // d 与 L 的尺寸标记
    this.drawDim(ctx, barrierX - 36, sy1, sy2, 'd', '#d7edf5', 0.6);
    this.drawDimH(ctx, barrierX + 30, screenX - 45, cy + screenHalf + 24, 'L', '#d7edf5', 0.52);
    ctx.restore();

    // 底部“光屏正视”条纹
    this.drawStrip(ctx, L, color);

  }

  drawDim(ctx, x, y1, y2, label, color, alpha = 0.6) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 6, y1); ctx.lineTo(x + 6, y1); ctx.moveTo(x - 6, y2); ctx.lineTo(x + 6, y2);
    ctx.moveTo(x, y1); ctx.lineTo(x, y2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(216,240,248,0.88)';
    ctx.font = 'italic 700 20px "Times New Roman", serif';
    ctx.textAlign = 'right';
    ctx.fillText(label, x - 12, (y1 + y2) / 2 + 7);
    ctx.restore();
  }

  drawDimH(ctx, x1, x2, y, label, color, alpha = 0.6) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, y); ctx.lineTo(x2, y);
    ctx.moveTo(x1, y - 5); ctx.lineTo(x1, y + 5);
    ctx.moveTo(x2, y - 5); ctx.lineTo(x2, y + 5);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(216,240,248,0.88)';
    ctx.font = 'italic 700 20px "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, (x1 + x2) / 2, y - 9);
    ctx.restore();
  }

  fringeIntensity(xmm, lam, d, L) {
    const lamMm = lam * 1e-6;
    const theta = Math.atan(xmm / L);
    const phase = 2 * Math.PI * d * Math.sin(theta) / lamMm;
    return 0.5 * (1 + Math.cos(phase));
  }

  envelopeMm(xmm, lam, d, L) {
    const lamMm = lam * 1e-6;
    const theta = Math.atan(xmm / L);
    const b = d >= 0.225 ? 0.040 : 0.032;
    const beta = Math.PI * b * Math.sin(theta) / lamMm;
    return sinc(beta) ** 2;
  }

  getWhiteStrip(fieldWidth) {
    const profile = this.getWhiteProfile();
    if (!profile) return null;
    return makePatternStrip(profile, 0.95, 1, 0, fieldWidth, 900);
  }

  ensureWhiteSideColors() {
    this.getWhiteProfile();
    const key = this.whiteProfileKey;
    if (this._sideColors && this._sideColorsKey === key) return;
    const strip = makePatternStrip(this.getWhiteProfile(), 0.95, 1, 0, 30, 900);
    if (!strip) { this._sideColors = null; return; }
    this._sideColors = strip.getContext('2d').getImageData(0, 0, strip.width, 1).data;
    this._sideColorsKey = this.whiteProfileKey;
  }

  whiteSideColorAt(xmm) {
    const data = this._sideColors;
    if (!data) return 'rgb(255,255,255)';
    const t = clamp((xmm + 15) / 30, 0, 1);
    const n = data.length / 4;
    const i = Math.min(n - 1, Math.max(0, Math.floor(t * n)));
    return `rgb(${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]})`;
  }

  drawStrip(ctx, L, color) {
    const { stripX, stripY, stripW, stripH } = L;
    ctx.save();
    // 面板
    roundRectPath(ctx, stripX, stripY, stripW, stripH, 14);
    ctx.fillStyle = 'rgba(3,9,13,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(111,170,191,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // 标签
    ctx.fillStyle = 'rgba(164,204,218,0.7)';
    ctx.font = '600 15px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(this.white ? '光屏正视 · 白光' : '光屏正视 · 单色光', stripX + 18, stripY - 13);
    ctx.textAlign = 'right';
    ctx.fillText('白色标记 = 当前 P 点位置', stripX + stripW - 18, stripY - 13);
    // 条纹
    const innerX = stripX + 16, innerW = stripW - 32;
    const innerY = stripY + 16, innerH = stripH - 42;
    ctx.save();
    roundRectPath(ctx, innerX, innerY, innerW, innerH, 8);
    ctx.clip();
    ctx.fillStyle = '#010405';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    if (this.white) {
      const strip = this.getWhiteStrip(30);
      if (strip) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(strip, 0, 0, strip.width, 1, innerX, innerY, innerW, innerH);
      }
    } else {
      const dataW = Math.max(1, Math.round(innerW));
      const data = ctx.createImageData(dataW, 1);
      const c255 = wavelengthToRGB(this.lam);
      for (let i = 0; i < dataW; i++) {
        const xmm = ((i + 0.5) / dataW * 2 - 1) * 15;
        const intensity = this.fringeIntensity(xmm, this.lam, this.d, this.L) * this.envelopeMm(xmm, this.lam, this.d, this.L);
        const v = clamp(0.02 + intensity * 1.05, 0, 1.16);
        data.data[i * 4] = Math.min(255, c255[0] * v);
        data.data[i * 4 + 1] = Math.min(255, c255[1] * v);
        data.data[i * 4 + 2] = Math.min(255, c255[2] * v);
        data.data[i * 4 + 3] = 255;
      }
      const tmp = document.createElement('canvas');
      tmp.width = dataW; tmp.height = 1;
      tmp.getContext('2d').putImageData(data, 0, 0);
      ctx.imageSmoothingEnabled = true;
      // 1px 高的色带按目标窗口的宽度和位置精确绘制
      ctx.drawImage(tmp, 0, 0, tmp.width, 1, innerX, innerY, innerW, innerH);
    }
    // 暗角
    const vg = ctx.createLinearGradient(0, innerY, 0, innerY + innerH);
    vg.addColorStop(0, 'rgba(0,0,0,0.35)');
    vg.addColorStop(0.2, 'rgba(0,0,0,0)');
    vg.addColorStop(0.8, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.restore();
    // P 标记
    const markerX = innerX + clamp((this.selectedX + 15) / 30, 0, 1) * innerW;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,243,214,0.8)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(markerX, innerY - 4); ctx.lineTo(markerX, innerY + innerH + 4); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff4d4';
    ctx.beginPath();
    ctx.moveTo(markerX, innerY - 1);
    ctx.lineTo(markerX - 5, innerY - 9);
    ctx.lineTo(markerX + 5, innerY - 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(204,233,243,0.65)';
    // P 点的具体数值在右侧“定量关系”面板中以数学排版显示，画布只保留位置标记
    ctx.font = 'italic 700 16px "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText('P', markerX, innerY + innerH + 21);
    ctx.restore();
    // 零级位置提示
    const zeroX = innerX + (0 + 15) / 30 * innerW;
    ctx.save();
    ctx.strokeStyle = 'rgba(180,216,229,0.32)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(zeroX, innerY); ctx.lineTo(zeroX, innerY + innerH); ctx.stroke();
    ctx.setLineDash([]);
    if (this.white) {
      // 零级白光提示放在条纹上方内缘，避免与 P 标签重叠
      const t = '中央白色零级亮纹';
      ctx.font = '600 14px "Microsoft YaHei", sans-serif';
      const tw = ctx.measureText(t).width;
      ctx.fillStyle = 'rgba(4,11,15,0.78)';
      roundRectPath(ctx, zeroX - tw / 2 - 10, innerY + 6, tw + 20, 25, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,246,223,0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(t, zeroX, innerY + 24);
    }
    ctx.restore();
    ctx.restore();
  }
}
