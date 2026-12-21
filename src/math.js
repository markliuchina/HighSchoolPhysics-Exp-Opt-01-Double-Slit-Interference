import katex from 'katex';
import renderMathInElement from 'katex/contrib/auto-render';

/**
 * 在给定 DOM 根节点内把 \( ... \) 与 \[ ... \] 自动排版为 KaTeX 公式。
 * 只在整块静态内容构建完成后调用，避免在拖拽的逐帧刷新中反复排版。
 */
export function typesetMath(root) {
  if (!root) return;
  renderMathInElement(root, {
    delimiters: [
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true },
      { left: '$$', right: '$$', display: true }
    ],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option', 'svg'],
    ignoredClasses: ['no-math', 'katex', 'katex-display', 'katex-mathml'],
    throwOnError: false,
    strict: 'ignore',
    trust: false
  });
}

/** 直接生成一段 KaTeX 公式 HTML，用于动态内容。 */
export function tex(source, display = false, options = {}) {
  return katex.renderToString(source, {
    displayMode: display,
    throwOnError: false,
    strict: 'ignore',
    trust: false,
    ...options
  });
}
