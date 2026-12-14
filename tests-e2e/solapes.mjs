// Busca textos y botones que se pisan en la pantalla (o en la hoja abierta).
// Mide el texto de verdad (no la caja entera) y no cuenta lo que pasa por debajo de las barras fijas.
export async function findOverlaps(page, scope = 'body') {
  return page.evaluate(scope => {
    const root = document.querySelector(scope); if (!root) return [];
    const vis = el => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05 || e.hidden) return false; } return true; };
    const fixedOf = el => { for (let e = el; e; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return e; } return null; };
    // Lo que se ve de una caja: recortada por los padres que esconden lo que se sale
    const clip = (el, r, self = false) => { let { left: l, top: t, right: ri, bottom: b } = r;
      for (let e = self ? el : el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e);
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const c = e.getBoundingClientRect(); l = Math.max(l, c.left); t = Math.max(t, c.top); ri = Math.min(ri, c.right); b = Math.min(b, c.bottom); } }
      return ri - l > 1 && b - t > 1 ? { l, t, r: ri, b } : null; };
    const items = [];
    const CTRL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [data-act], [data-dact]';
    root.querySelectorAll(CTRL).forEach(el => { if (!vis(el) || el.closest('[aria-hidden=true]') || el.closest('details:not([open]) > :not(summary)')) return; const r = clip(el, el.getBoundingClientRect()); if (r) items.push({ el, r, kind: 'ctrl' }); });
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    // El texto, línea a línea (también el de dentro de los botones: dos textos de un mismo botón tampoco deben pisarse)
    for (let n; (n = tw.nextNode());) { if (!n.data.trim()) continue; const el = n.parentElement; if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'OPTION'].includes(el.tagName) || !vis(el) || el.closest('details:not([open]) > :not(summary)')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      // Si el texto va en una pastilla con fondo o borde (un número, una etiqueta), cuenta la pastilla entera
      const cs = getComputedStyle(el), pill = !el.matches(CTRL) && (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent' || parseFloat(cs.borderTopWidth) > 0) && el.getBoundingClientRect().height < 60;
      const rects = pill ? [el.getBoundingClientRect()] : [...rg.getClientRects()];
      for (const b of rects) { if (b.width < 2 || b.height < 2) continue; const r = clip(el, b, true); if (r) items.push({ el, r, kind: 'text', text: n.data.trim(), node: n, pill }); } }
    const name = it => { const e = it.el; const id = e.id ? '#' + e.id : ''; const cls = typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${id}${cls} «${(it.text || e.getAttribute('aria-label') || e.textContent || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 40)}»`; };
    const out = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const A = items[i], B = items[j];
      if (A.node && A.node === B.node) continue; // dos líneas del mismo texto
      if (A.kind === 'text' && B.kind === 'text' ? false : (A.el === B.el || A.el.contains(B.el) || B.el.contains(A.el))) continue;
      if (A.kind === 'text' && B.kind === 'text' && (A.el === B.el || (A.pill && A.el.contains(B.el)) || (B.pill && B.el.contains(A.el)))) continue;
      if (fixedOf(A.el) !== fixedOf(B.el)) continue;
      const w = Math.min(A.r.r, B.r.r) - Math.max(A.r.l, B.r.l), h = Math.min(A.r.b, B.r.b) - Math.max(A.r.t, B.r.t);
      if (w > 2 && h > 2) out.push(`${name(A)}  ⟷  ${name(B)}  (${Math.round(w)}×${Math.round(h)})`);
    }
    return [...new Set(out)];
  }, scope);
}
