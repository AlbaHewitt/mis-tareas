// Iconos de líneas en lugar de emoticonos.
// La app escribe sus textos con emoticonos (⭐, 🔥, 📅…); al pintarse, cada uno se cambia aquí
// por un dibujo de líneas finas del color del texto. En etiquetas de accesibilidad, avisos y menús
// del sistema (donde no cabe un dibujo) el emoticono simplemente se quita.

const P = {
  repeat: '<path d="M4 11a8 8 0 0 1 14-4.5L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.5L4 15M4 20v-5h5"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  flame: '<path d="M12 3c.6 3 3.2 4.6 4.4 6.8A6.2 6.2 0 1 1 6.2 11c.7 1.4 1.7 2.2 2.8 2.4C8.6 9.6 10.2 6 12 3z"/>',
  flag: '<path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  notebook: '<path d="M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 3v18M11.5 8h4"/>',
  book: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
  books: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM15.5 5.2l3.4-.9 3.3 14.8-3.4.9z"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h5"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  pin: '<path d="M12 21s-6-5.4-6-11a6 6 0 0 1 12 0c0 5.6-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  sparkles: '<path d="M11 3l1.7 4.8L17.5 9.5l-4.8 1.7L11 16l-1.7-4.8L4.5 9.5l4.8-1.7zM18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  party: '<path d="M4 20.5l4.3-11.2 6.9 6.9z"/><path d="M13.5 3.5c.6 1.6.1 3.3-1 4.4M20.5 10.5c-1.6-.6-3.3-.1-4.4 1M17 3v2M21 7h-2M19.5 14.5l1 1"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 3h6v3.5H9zM9 12h6M9 16h4"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 3h4M18.5 6.5L20 5"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 4.5 5 5 5 9 0-4 5-4.5 5-9M7 21c0-4.5 5-5 5-9 0 4 5 4.5 5 9"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 15.5l-5-5L6.5 20"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pushpin: '<path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/>',
  sprout: '<path d="M12 21v-9M12 12c0-4-3-6.5-7-6.5 0 4 3 6.5 7 6.5zM12 10c0-3 2.5-5.5 6.5-5.5 0 3-2.5 5.5-6.5 5.5z"/>',
  seed: '<path d="M12 4c4 3 6 7 6 10a6 6 0 0 1-12 0c0-3 2-7 6-10z"/><path d="M12 10v6"/>',
  herb: '<path d="M6 20C6 11 11 5 19 4c0 8-5 14-13 16zM6 20l7.5-8.5"/>',
  potted: '<path d="M7 14h10l-1.5 7h-7zM12 14V9M12 9c0-3-2.5-5-5.5-5 0 3 2.5 5 5.5 5zM12 9c0-3 2.5-5 5.5-5 0 3-2.5 5-5.5 5z"/>',
  tree: '<circle cx="12" cy="9" r="6"/><path d="M12 15v6M9 21h6M12 12l-2.5-2.5M12 13.5l3-3"/>',
  wilted: '<path d="M12 21v-7c0-3 4-4 4-8M16 6c-2.2-.8-4 .3-4 2.2M9 21h6M12 15c-2.2 0-4-1-5-3"/>',
  cake: '<path d="M4 21v-8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8M3 21h18M4 16c2 1.5 3.5 1.5 5.3 0s3.5-1.5 5.4 0 3.5 1.5 5.3 0M12 11V7.5M12 3.5v1"/>',
  cart: '<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  belloff: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4M3 3l18 18"/>',
  gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8c-1.5-3-5-4-5-1.5S10 8 12 8zM12 8c1.5-3 5-4 5-1.5S14 8 12 8z"/>',
  checksq: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
  checkc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  chart: '<path d="M4 20h16M7 20v-6M12 20V8M17 20V11"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  steps: '<path d="M7 4c1.7 0 2.5 1.8 2.5 4S8.5 12 7 12 4.5 10 4.5 8 5.3 4 7 4zM5 15h4v1.5a2 2 0 0 1-4 0zM17 7c1.7 0 2.5 1.8 2.5 4s-1 4-2.5 4-2.5-2-2.5-4 .8-4 2.5-4zM15 18h4v.5a2 2 0 0 1-4 0z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5H8"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  rainbow: '<path d="M3 18a9 9 0 0 1 18 0M6.5 18a5.5 5.5 0 0 1 11 0M10 18a2 2 0 0 1 4 0"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.4-2-.5-1.3.4-2.5 1.8-2.5H18a3 3 0 0 0 3-3A8.6 8.6 0 0 0 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  hash: '<path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8M9.5 18h5"/>',
  mountain: '<path d="M3 20l6.5-11 4 6 2.5-3.5L21 20z"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  grad: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
  medal: '<circle cx="12" cy="15" r="5"/><path d="M8.5 11.5L6 3h4l2 5 2-5h4l-2.5 8.5"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c2 2 5 2 7 0M9 9.5h.01M15 9.5h.01"/>',
  meh: '<circle cx="12" cy="12" r="9"/><path d="M8.5 15h7M9 9.5h.01M15 9.5h.01"/>',
  sad: '<circle cx="12" cy="12" r="9"/><path d="M8.5 16c2-2 5-2 7 0M9 9.5h.01M15 9.5h.01"/>',
  pencil: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
  cup: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  suncloud: '<path d="M8 2.5V4M3.5 7.5H2M4.6 4.1l1 1M11.4 4.1l-1 1M12 8.8A4 4 0 0 0 4.5 9.5"/><path d="M7.5 20a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 17.6 11 4.5 4.5 0 1 1 17 20z"/>',
  cloud: '<path d="M7 19a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 9a5 5 0 0 1-.5 10z"/>',
  fog: '<path d="M4 8h16M3 12h18M5 16h14M8 20h8"/>',
  rain: '<path d="M7 15a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 5a5 5 0 0 1-.5 10z"/><path d="M8 21l1-2.5M12 21l1-2.5M16 21l1-2.5"/>',
  snow: '<path d="M7 15a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 5a5 5 0 0 1-.5 10z"/><path d="M8 19h.01M12 21h.01M16 19h.01M10 22h.01M14 22h.01"/>',
  storm: '<path d="M7 15a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 5a5 5 0 0 1-.5 10z"/><path d="M12.5 13l-2.5 4h4l-2.5 4"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5M5.5 5h13L21 13v6H3v-6z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  printer: '<path d="M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z"/>',
  thought: '<path d="M7 15.5a4 4 0 0 1-1-7.9A5 5 0 0 1 15.5 6a4.5 4.5 0 1 1 1.5 9.5z"/><circle cx="6" cy="19.5" r="1.3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M2.5 12h3M18.5 12h3M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  bag: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sliders: '<path d="M3 6h12.5M20.5 6H21M3 12h3.5M11.5 12H21M3 18h9.5M17.5 18H21"/><circle cx="18" cy="6" r="2.5"/><circle cx="9" cy="12" r="2.5"/><circle cx="15" cy="18" r="2.5"/>',
};
// Qué emoticono es cada icono
const MAP = {
  '⭐': 'star', '🌟': 'star', '🔥': 'flame', '🚩': 'flag', '📁': 'folder', '📂': 'folder', '📓': 'notebook', '📖': 'book', '📚': 'books',
  '📝': 'note', '📄': 'file', '🎬': 'film', '🍿': 'film', '📅': 'cal', '📆': 'cal', '🌙': 'moon', '📍': 'pin', '✨': 'sparkles', '🎉': 'party',
  '📋': 'clipboard', '⏱': 'timer', '⏰': 'timer', '⏳': 'hourglass', '🖼': 'image', '📷': 'camera', '📌': 'pushpin', '🌱': 'sprout', '🌰': 'seed',
  '🌿': 'herb', '🪴': 'potted', '🌳': 'tree', '🥀': 'wilted', '🎂': 'cake', '🛒': 'cart', '🔒': 'lock', '🔔': 'bell', '🔕': 'belloff', '🎁': 'gift',
  '☑': 'checksq', '☐': 'square', '✅': 'checkc', '📊': 'chart', '🚫': 'ban', '🔍': 'search', '🔎': 'search', '🔗': 'link', '💾': 'save', '👟': 'steps',
  '🕘': 'clock', '🕐': 'clock', '👁': 'eye', '🌈': 'rainbow', '🎨': 'palette', '🔟': 'hash', '💯': 'hash', '🏆': 'trophy', '🌋': 'mountain',
  '🧠': 'bulb', '💡': 'bulb', '🎓': 'grad', '🎯': 'target', '👑': 'crown', '🏅': 'medal', '😊': 'smile', '😄': 'smile', '🙂': 'smile',
  '😐': 'meh', '😕': 'sad', '😞': 'sad', '✏': 'pencil', '✍': 'pencil', '☕': 'cup', '☀': 'sun', '🌤': 'suncloud', '⛅': 'suncloud', '☁': 'cloud',
  '🌫': 'fog', '🌦': 'rain', '🌧': 'rain', '🌨': 'snow', '⛈': 'storm', '📥': 'inbox', '👥': 'users', '🗑': 'trash', '🖨': 'printer', '💭': 'thought',
  '⚙': 'gear', '🛍': 'bag',
};
const RX = new RegExp(`(?:${Object.keys(MAP).join('|')})[\\uFE0E\\uFE0F]?`, 'gu');
const has = s => { RX.lastIndex = 0; return RX.test(s); };
const strip = s => s.replace(RX, '').replace(/\s{2,}/g, ' ').trim();
export const icon = (name, cls = '') => `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
const escTxt = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Donde no se toca nada: código para copiar, campos de texto y estilos
const SKIP = 'textarea, script, style, .code, [contenteditable], svg';
const ATTRS = ['aria-label', 'title', 'placeholder'];

function fixText(n) {
  const el = n.parentElement; if (!el || el.closest(SKIP)) return;
  if (el.tagName === 'OPTION' || el.tagName === 'TITLE') { n.data = strip(n.data); return; }
  const t = document.createElement('template');
  t.innerHTML = escTxt(n.data).replace(RX, m => { const k = m.replace(/[︎️]/g, ''); return icon(MAP[k], k === '🚩' ? 'flagic' : ''); });
  n.replaceWith(t.content);
}
function fixAttrs(el) {
  for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v && has(v)) el.setAttribute(a, strip(v)); }
}
export function iconify(root) {
  if (!root) return;
  if (root.nodeType === 3) { if (has(root.data)) fixText(root); return; }
  if (root.nodeType !== 1) return;
  fixAttrs(root);
  root.querySelectorAll?.('[aria-label], [title], [placeholder]').forEach(fixAttrs);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
  while (tw.nextNode()) if (has(tw.currentNode.data)) list.push(tw.currentNode);
  list.forEach(fixText);
}
// Todo lo que se pinta a partir de ahora pasa por aquí
export function startIcons() {
  iconify(document.body);
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') iconify(m.target);
      else if (m.type === 'attributes') fixAttrs(m.target);
      else m.addedNodes.forEach(iconify);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
// Para textos que salen fuera de la página (imágenes, notificaciones…)
export const noEmoji = s => strip(String(s || ''));
