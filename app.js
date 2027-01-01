import { firebaseConfig } from './config.js';
import { startIcons, noEmoji, icon } from './iconos.js';
import { parseQuick, fold } from './parse.js';
import { toICS, googleURL } from './cal.js';
import { parseICS, parseCSV, rowsToTasks, linesToTitles, toCSV } from './io.js';
import { DAY_ORDER, DAY_LETTER, MONTHS_SHORT, normTag, pad, isoDate, todayISO, parseISO, addDays, dim, mondayOf, toMin, uid, esc, cap, monthDate, stepDate, nextDate, alignStart, friendlyDate, longDate, repeatLabel, durationMin, isLate, isLoop, loopInfo, loopEvery, loopText, habitOK, PERIODIC, periodStart, periodCount, prevPeriod, applies, habitStreak, habitBest, wakeTarget, fmtDur, judgeSleep, nowHM, isoWeek, SHOP_SECS, shopSection, shopKey, miles, yearTotal, daysOfYear, yearBig, yearFact, yearSquares } from './logic.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const COLORS = ['violeta', 'naranja', 'verde', 'azul', 'gris', 'rosa', 'rojo', 'amarillo', 'turquesa', 'marron'];
const DEFAULT_CATS = [
  { id: 'evento', name: 'Evento', color: 'violeta' }, { id: 'entreno', name: 'Entreno', color: 'naranja' },
  { id: 'casa', name: 'Casa', color: 'verde' }, { id: 'estudio', name: 'Estudio', color: 'azul' },
  { id: 'trabajo', name: 'Trabajo', color: 'gris' }, { id: 'personal', name: 'Personal', color: 'rosa' },
  { id: 'cumple', name: 'Cumpleaños', color: 'amarillo' },
];
const NO_CAT = { id: '', name: 'Sin categoría', color: 'gris' };
const VIEWS = { hoy: 'Hoy', semana: 'Agenda', habitos: 'Hábitos', proximas: 'Próximas', sinfecha: 'Listas', hechas: 'Progreso' };
const TICK = c => `<svg viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3 3 7-7"/></svg>`;
const $ = s => document.querySelector(s);

let tasks = [];
// Proyectos, lista de la compra y notas
let projects = [], shop = [], notes = [], trash = [], goals = [], wraps = [];
let cats = DEFAULT_CATS;
let habits = [];
let stats = { focus: {} };
let templates = [];
// Ajustes extra guardados en la nube: ánimo, filtros y jardín
let extra = { mood: {}, filters: [], garden: [], prefs: {} };
// Secciones que se pueden apagar en Ajustes → Ayuda y secciones
const SECTIONS = [
  ['temporizador', 'Temporizador', 'Botón para concentrarte en una tarea'],
];
// Ánimo, diario, jardín, puntos y premios, niveles y estimado vs real ya no existen en la app
const GONE = ['animo', 'diario', 'jardin', 'recompensas', 'logros', 'estimado'];
const on = id => !GONE.includes(id) && !(extra.prefs?.off || []).includes(id);
let monthOffset = 0, calSel = null, sinfechaMode = 'sinfecha', activeFilter = null;
let loaded = false;
let view = 'hoy';
let catFilter = null;
let query = '';
let showDone = false;
let catBarOpen = (() => { try { return localStorage.getItem('cat-bar') === '1'; } catch { return false; } })();
let selectedDay = null;
// Estado del formulario de tarea
let formFlag = false, formCd = false, formKind = 'tarea', formDone = false;
// Tarea (algo que haces, con el tiempo que te llevará) o evento (algo que pasa a una hora exacta, como en Google Calendar).
// Las antiguas sin tipo: son evento si su categoría es Evento.
const kindOf = t => t.kind === 'evento' || (!t.kind && t.cat === 'evento') ? 'evento' : 'tarea';
const fmtMin = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const DURS = [15, 30, 45, 60, 90, 120, 180, 240];
// ---------- Menús como los del iPhone: se abren junto al botón, con ✓ en lo elegido ----------
function iosMenu(anchor, items, onPick) {
  closeMenu();
  const back = document.createElement('div'); back.className = 'iosmenu-back';
  const m = document.createElement('div'); m.className = 'iosmenu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map(it => it.sep ? '<div class="sep"></div>' : it.head ? `<div class="mh">${esc(it.head)}</div>`
    : `<button type="button" role="menuitemradio" aria-checked="${!!it.on}" data-mv="${esc(it.value)}"><span class="mck">${it.on ? '✓' : ''}</span><span>${esc(it.label)}</span>${it.color !== undefined ? `<span class="dot${it.color ? '' : ' none'}"${it.color ? ` style="background:${it.color}"` : ''}></span>` : '<span></span>'}</button>`).join('');
  document.body.append(back, m);
  const r = anchor.getBoundingClientRect(), W = innerWidth, H = innerHeight, mw = m.offsetWidth, mh = m.offsetHeight;
  const left = Math.max(12, Math.min(r.left, W - mw - 12)), below = r.bottom + 6 + mh <= H - 12;
  m.style.left = left + 'px'; m.style.top = (below ? r.bottom + 6 : Math.max(12, r.top - 6 - mh)) + 'px';
  m.style.transformOrigin = `${r.left + r.width / 2 - left}px ${below ? 0 : mh}px`;
  back.addEventListener('click', closeMenu);
  m.addEventListener('click', e => { const b = e.target.closest('[data-mv]'); if (!b) return; closeMenu(); onPick(b.dataset.mv); });
  (m.querySelector('[aria-checked=true]') || m.querySelector('button'))?.focus({ preventScroll: true });
}
function closeMenu() { document.querySelectorAll('.iosmenu, .iosmenu-back').forEach(x => x.remove()); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.iosmenu')) { e.stopPropagation(); closeMenu(); } }, true);
let editingId = null, formCat = 'personal', formDays = [], formParts = [], formNoDate = false, splitDays = [1, 2, 3, 4, 5], formSomeday = false, formTonight = false;

document.documentElement.dataset.v = '63';
// Safari del iPhone solo enseña el estado "pulsado" (:active) si la página escucha los toques
document.addEventListener('touchstart', () => {}, { passive: true });
// Safari a veces ofrece la tarjeta o la dirección en campos que no tienen nada que ver (p. ej. la lista de la compra):
// todo campo de texto sin un autocompletado propio (correo, contraseña, nombre) se marca para que no lo haga
const noAutofill = root => root.querySelectorAll?.('input:not([autocomplete]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([type=range]):not([type=hidden]), textarea:not([autocomplete])').forEach(i => i.setAttribute('autocomplete', 'off'));
noAutofill(document);
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && (n.matches?.('input, textarea') ? noAutofill(n.parentNode || n) : noAutofill(n))))).observe(document.body, { childList: true, subtree: true });
// ---------- Registro de errores (se ve en Ajustes → Ayuda) ----------
const EKEY = 'mis-tareas-errores';
function logError(msg, where) {
  try {
    const list = JSON.parse(localStorage.getItem(EKEY) || '[]');
    list.push({ at: new Date().toISOString(), msg: String(msg).slice(0, 400), where: String(where || '').slice(0, 200), v: document.documentElement.dataset.v || '' });
    localStorage.setItem(EKEY, JSON.stringify(list.slice(-30)));
  } catch {}
}
window.addEventListener('error', e => logError(e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}`));
window.addEventListener('unhandledrejection', e => logError(e.reason?.message || e.reason, e.reason?.code || 'promesa'));

// ---------- Que no parezca una web ----------
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => { if (!e.target.closest('input, textarea, .code')) e.preventDefault(); });

// ---------- Apariencia (por dispositivo) ----------
const ACCENTS = {
  azul: { l: ['#2747c9', '#e4e9fb', '#ffffff'], d: ['#8ea2ff', '#232b52', '#10143a'] },
  violeta: { l: ['#6741d9', '#ece5ff', '#ffffff'], d: ['#b197fc', '#2d2550', '#170f33'] },
  verde: { l: ['#2b8a3e', '#e3f4e7', '#ffffff'], d: ['#69db7c', '#1f3a26', '#0b1f10'] },
  turquesa: { l: ['#0b7285', '#dff3f6', '#ffffff'], d: ['#66d9e8', '#173a40', '#062126'] },
  rosa: { l: ['#c2255c', '#fde6ee', '#ffffff'], d: ['#faa2c1', '#4a2232', '#2b0a17'] },
  naranja: { l: ['#c4510a', '#fff0e3', '#ffffff'], d: ['#ffa94d', '#44301c', '#2a1503'] },
};
let look = { theme: 'auto', accent: 'azul' };
try { look = { ...look, ...JSON.parse(localStorage.getItem('mis-tareas-look')) }; } catch {}
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const root = document.documentElement;
  if (look.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = look.theme;
  const dark = look.theme === 'dark' || (look.theme === 'auto' && darkMQ.matches);
  const [a, soft, ink] = (ACCENTS[look.accent] || ACCENTS.azul)[dark ? 'd' : 'l'];
  root.style.setProperty('--accent', a); root.style.setProperty('--accent-soft', soft); root.style.setProperty('--accent-ink', ink);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', dark ? '#121413' : '#ffffff'));
}
applyLook();
darkMQ.addEventListener?.('change', applyLook);

// ---------- Utilidades ----------
const catOf = id => cats.find(c => c.id === id) || NO_CAT;
const colorVar = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : `var(--k-${COLORS.includes(c) ? c : 'gris'})`;
const children = id => tasks.filter(x => x.parentId === id);
// ---------- Un color y unas siglas por asignatura ----------
// Asignatura = tarea de Estudio con partes. Lo suelto de Estudio que la nombra ("Examen de Cálculo III") toma su color
// (sin verde, que es el de los hábitos, ni rojo, que es lo atrasado y los exámenes)
const SUBJ_COLORS = ['azul', 'naranja', 'turquesa', 'violeta', 'rosa', 'amarillo', 'marron'];
let subjCache = null;
const isStudyTask = t => t.cat === 'estudio' || /^estudio/i.test(catOf(t.cat).name || '');
function subjectMap() {
  if (subjCache) return subjCache;
  const pars = new Set(tasks.map(t => t.parentId).filter(Boolean)), names = new Map();
  tasks.forEach(t => { if (!t.parentId && pars.has(t.id) && isStudyTask(t)) names.set(fold(t.title).trim(), t.title); });
  const used = new Set(), map = new Map();
  [...names.keys()].sort().forEach(k => {
    let i = [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % SUBJ_COLORS.length;
    if (used.size === SUBJ_COLORS.length) used.clear();
    while (used.has(i)) i = (i + 1) % SUBJ_COLORS.length;
    used.add(i); map.set(k, { name: names.get(k), color: colorVar(SUBJ_COLORS[i]), rx: new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])') });
  });
  return (subjCache = map);
}
function subjectOf(t) {
  const root = (t.parentId && tasks.find(p => p.id === t.parentId)) || t; if (!isStudyTask(root)) return null;
  const k = fold(root.title).trim(), m = subjectMap(); if (m.has(k)) return m.get(k);
  let best = null, len = 0; m.forEach((v, n) => { if (n.length > len && v.rx.test(k)) { best = v; len = n.length; } });
  return best;
}
const taskColor = t => subjectOf(t)?.color || colorVar(catOf(t.cat).color);
const isExam = t => !t.parentId && /^examen(es)?\b/i.test(t.title || '') && !children(t.id).length;
// "Cálculo III" → CA3, "Lenguajes" → LEN, "AED" → AED
function siglas(text) {
  const w = fold(text).toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(x => x && !/^(DE|DEL|LA|EL|LAS|LOS|Y|A|EN|AL|CON|PARA)$/.test(x)); if (!w.length) return '·';
  const last = w.length > 1 ? w[w.length - 1] : '', num = { I: '1', II: '2', III: '3', IV: '4', V: '5' }[last] || (/^\d$/.test(last) ? last : '');
  return num ? w[0].slice(0, 2) + num : w[0].slice(0, 3);
}
const taskSig = t => isExam(t) ? 'EXA' : siglas(subjectOf(t)?.name || (t.parentId && tasks.find(p => p.id === t.parentId)?.title) || t.title);
const progressOf = id => { const ch = children(id); return { done: ch.filter(c => c.done).length, total: ch.length }; };

function clean(t) {
  const num = v => v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
  return {
    title: String(t.title || '').slice(0, 300), cat: String(t.cat ?? 'personal'), kind: ['tarea', 'evento'].includes(t.kind) ? t.kind : '',
    date: t.date || '', time: t.date ? (t.time || '') : '', endTime: t.date && t.time ? (t.endTime || '') : '',
    prio: t.prio || 'normal', repeat: t.date ? (t.repeat || '') : '',
    days: Array.isArray(t.days) ? [...new Set(t.days.filter(d => d >= 0 && d <= 6))].sort() : [],
    monthDay: num(t.monthDay), until: t.until || '',
    every: Math.max(1, Math.min(365, Math.round(Number(t.every)) || 1)), nth: [1, 2, 3, 4, -1].includes(Number(t.nth)) ? Number(t.nth) : null,
    nthDay: t.nthDay === null || t.nthDay === undefined || t.nthDay === '' ? null : Math.max(0, Math.min(6, Number(t.nthDay))), anchor: /^\d{4}-\d{2}-\d{2}$/.test(t.anchor || '') ? t.anchor : '',
    notes: String(t.notes || ''), done: !!t.done, doneAt: t.doneAt || null, created: t.created || Date.now(), spawned: !!t.spawned,
    remind: num(t.remind), minutes: Number(t.minutes) > 0 ? Math.min(480, Math.round(Number(t.minutes))) : null,
    parentId: t.parentId || '', order: Number(t.order) || 0, loc: String(t.loc || '').slice(0, 200), inbox: !!t.inbox && !t.date,
    someday: !!t.someday && !t.date, tonight: !!t.tonight && !!t.date,
    tags: Array.isArray(t.tags) ? [...new Set(t.tags.map(normTag).filter(Boolean))].slice(0, 10) : [],
    cd: !!t.cd && !!t.date, flag: !!t.flag, project: String(t.project || '').slice(0, 60), status: t.status === 'doing' && !t.done ? 'doing' : '',
    born: Number(t.born) >= 1900 && Number(t.born) <= 2100 ? Math.round(Number(t.born)) : null,
    links: cleanLinks(t.links), photos: Array.isArray(t.photos) ? t.photos.map(String).slice(0, 20) : [],
    loop: num(t.loop) === null ? null : Math.max(0, Math.min(400, Math.round(Number(t.loop)))), loopId: String(t.loopId || '').slice(0, 60), nextId: String(t.nextId || '').slice(0, 60), loopLast: /^\d{4}-\d{2}-\d{2}$/.test(t.loopLast || '') ? t.loopLast : '',
    loopLog: t.loopLog && typeof t.loopLog === 'object' ? Object.fromEntries(Object.entries(t.loopLog).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number(v) >= 0).sort().slice(-800)) : {},
    streak: Number(t.streak) || 0, best: Number(t.best) || 0,
    history: Array.isArray(t.history) ? t.history.filter(d => typeof d === 'string').slice(-120) : [],
    ptsDay: t.ptsDay || '', focus: Number(t.focus) || 0,
    gcal: t.gcal && t.gcal.id ? { id: String(t.gcal.id), updated: String(t.gcal.updated || '') } : null,
    focusLog: t.focusLog && typeof t.focusLog === 'object' ? Object.fromEntries(Object.entries(t.focusLog).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number(v) > 0).sort().slice(-120)) : {},
  };
}
function cleanHabit(h) {
  const log = {};
  Object.entries(h.log || {}).sort().slice(-1200).forEach(([k, v]) => { if (/^\d{4}-\d{2}-\d{2}$/.test(k) && [1, -1].includes(Number(v))) log[k] = Number(v); });
  const kind = ['quit', 'sleep', 'routine'].includes(h.kind) ? h.kind : 'build';
  const hm = (v, d) => /^\d{2}:\d{2}$/.test(v || '') ? v : d;
  const out = {
    name: String(h.name || '').slice(0, 80), kind,
    freq: kind === 'build' && PERIODIC.includes(h.freq) ? h.freq : 'daily',
    target: Math.min(h.freq === 'yearly' ? 366 : h.freq === 'monthly' ? 31 : 7, Math.max(1, Number(h.target) || (h.freq === 'weekly' ? 3 : 1))),
    minutes: Number(h.minutes) > 0 ? Math.min(240, Math.round(Number(h.minutes))) : 10,
    order: Number(h.order) || Date.now(), log,
  };
  if (kind === 'build' && ['daily', 'weekly', 'monthly'].includes(out.freq) && hm(h.time)) out.time = h.time;
  // Semanal en días concretos (p. ej. L X V): las veces por semana son esos días
  if (kind === 'build' && out.freq === 'weekly' && Array.isArray(h.days)) { const ds = [...new Set(h.days.map(Number))].filter(d => d >= 0 && d <= 6); if (ds.length) { out.days = ds; out.target = ds.length; } }
  // Mensual en días concretos del mes (p. ej. el 1 y el 15): las veces al mes son esos días
  if (kind === 'build' && out.freq === 'monthly' && Array.isArray(h.mdays)) { const ds = [...new Set(h.mdays.map(Number))].filter(d => d >= 1 && d <= 31).sort((a, b) => a - b); if (ds.length) { out.mdays = ds; out.target = ds.length; } }
  // Lo que se apunta cada vez: una cantidad (20 flexiones) o minutos (unit "min"). whole = de un toque se apunta lo normal; si no, se va sumando hasta llegar
  if (kind === 'build' && Number(h.qty) >= 1) {
    const counts = {}; Object.entries(h.counts || {}).sort().slice(-1200).forEach(([k, v]) => { if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number(v) >= 0) counts[k] = Math.round(Number(v)); });
    Object.assign(out, { qty: Math.min(1e6, Math.round(Number(h.qty))), unit: String(h.unit || '').slice(0, 20), counts });
    if (h.whole) out.whole = true;
  }
  if (kind === 'sleep') {
    const nights = {};
    Object.entries(h.nights || {}).sort().slice(-400).forEach(([k, v]) => { if (log[k] !== undefined && v && hm(v.bed) && hm(v.wake)) nights[k] = { bed: v.bed, wake: v.wake }; });
    Object.assign(out, { bed: hm(h.bed, '23:30'), wakeWk: hm(h.wakeWk, '07:15'), wakeWe: hm(h.wakeWe, '08:15'),
      hours: Math.min(12, Math.max(4, Number(h.hours) || 7.5)), tol: Math.min(60, Math.max(0, Number(h.tol ?? 15))), nights });
  }
  if (kind === 'routine') {
    const steps = (Array.isArray(h.steps) ? h.steps : []).filter(s => s && s.text)
      .map(s => ({ id: String(s.id || Math.random().toString(36).slice(2, 9)), time: /^\d{2}:\d{2}$/.test(s.time || '') ? s.time : '', text: String(s.text).slice(0, 120) })).sort(byStep).slice(0, 30);
    const ids = new Set(steps.map(s => s.id)), stepsDone = {};
    Object.entries(h.stepsDone || {}).sort().slice(-120).forEach(([k, v]) => { if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v)) stepsDone[k] = v.filter(x => ids.has(x)); });
    Object.assign(out, { steps, stepsDone, days: Array.isArray(h.days) ? h.days.filter(d => d >= 0 && d <= 6) : [] });
  }
  return out;
}

// ---------- Almacenamiento ----------
const LKEY = 'mis-tareas-v1', LCATS = 'mis-tareas-cats', LHAB = 'mis-tareas-habitos', LSTATS = 'mis-tareas-puntos', LTPL = 'mis-tareas-plantillas';
// Estanterías: libros y películas comparten forma (título, autor o dirección, categoría, estado, nota…)
const SHELF = {
  books: { coll: 'books', lkey: 'mis-tareas-libros', sheet: '#booksSheet', body: '#booksBody', who: 'Autor', whoPh: 'Autor', num: 'pages', numLabel: 'Páginas', numPh: 'Páginas', unit: 'págs.',
    st: { want: 'Quiero leer', reading: 'Leyendo', read: 'Leídos' }, addSt: [['want', 'Quiero leer'], ['reading', 'Lo estoy leyendo'], ['read', 'Ya lo leí']],
    editSt: [['want', 'Quiero leer'], ['reading', 'Leyendo'], ['read', 'Leído']], one: 'libro', add: 'Añadir un libro', emptyWant: 'Apunta aquí los libros que te apetece leer.',
    numF: { '': 'Todas', s: 'Menos de 200', m: '200 a 400', l: 'Más de 400', x: 'Sin páginas' }, genrePh: 'Categoría (novela, ensayo, fantasía…)' },
  movies: { coll: 'movies', lkey: 'mis-tareas-pelis', sheet: '#moviesSheet', body: '#moviesBody', who: 'Dirección', whoPh: 'Dirección', num: 'year', numLabel: 'Año', numPh: 'Año', unit: '',
    st: { want: 'Quiero ver', read: 'Vistas' }, addSt: [['want', 'Quiero verla'], ['read', 'Ya la vi']],
    editSt: [['want', 'Quiero verla'], ['read', 'Vista']], one: 'película', add: 'Añadir una película', emptyWant: 'Apunta aquí las películas que te apetece ver.',
    numF: { '': 'Todos', old: 'Antes de 1970', '1970': 'Años 70', '1980': 'Años 80', '1990': 'Años 90', '2000': 'Años 2000', '2010': 'Años 2010', '2020': 'Desde 2020', x: 'Sin año' }, genrePh: 'Categoría (drama, ciencia ficción, terror…)' },
};
const shelfView = k => { try { return localStorage.getItem('shelf-view-' + k) || 'list'; } catch { return 'list'; } };
const shelf = { books: { items: [], f: { q: '', author: '', genre: '', num: '', sort: 'title' }, open: null, addSt: 'want' },
  movies: { items: [], f: { q: '', author: '', genre: '', num: '', sort: 'title' }, open: null, addSt: 'want' } };
function cleanItem(kind, b) {
  const n = (v, max) => Number(v) > 0 ? Math.min(max, Math.round(Number(v))) : null;
  const sts = Object.keys(SHELF[kind].st), day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
  const out = { title: String(b.title || '').slice(0, 200), author: String(b.author || '').slice(0, 120), genre: String(b.genre || '').slice(0, 60),
    status: sts.includes(b.status) ? b.status : 'want', rating: [1, 2, 3, 4, 5].includes(Number(b.rating)) ? Number(b.rating) : null,
    notes: String(b.notes || '').slice(0, 1000), started: day(b.started), finished: day(b.finished), order: Number(b.order) || Date.now() };
  if (kind === 'books') { out.pages = n(b.pages, 20000); out.page = out.pages ? Math.min(out.pages, n(b.page, 20000) || 0) : (n(b.page, 20000) || 0); }
  out.year = n(b.year, 2100) >= (kind === 'books' ? 1 : 1880) ? n(b.year, 2100) : null;
  out.looked = !!b.looked;
  out.cover = /^https:\/\/(covers\.openlibrary\.org|upload\.wikimedia\.org)\//.test(b.cover || '') ? String(b.cover).slice(0, 400) : '';
  out.cl = !!b.cl;
  return out;
}
// --- Proyectos, compra y notas ---
const LINK_KINDS = ['note', 'task', 'proj', 'books', 'movies'];
function cleanLinks(l) { return (Array.isArray(l) ? l : []).filter(x => x && LINK_KINDS.includes(x.k) && x.id).map(x => ({ k: x.k, id: String(x.id).slice(0, 80) })).slice(0, 30); }
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const cleanProject = p => ({ name: String(p.name || '').slice(0, 80), color: COLORS.includes(p.color) ? p.color : 'azul', notes: String(p.notes || '').slice(0, 4000), due: isDay(p.due) ? p.due : '', cd: !!p.cd && isDay(p.due), done: !!p.done, order: Number(p.order) || Date.now(), created: Number(p.created) || Date.now() });
const cleanShop = s => ({ name: String(s.name || '').slice(0, 100), sec: String(s.sec || 'otros').slice(0, 40), done: !!s.done, order: Number(s.order) || Date.now() });
const cleanNote = n => ({ title: String(n.title || '').slice(0, 200), body: String(n.body || '').slice(0, 20000), folder: String(n.folder || '').slice(0, 40), pinned: !!n.pinned,
  created: Number(n.created) || Date.now(), updated: Number(n.updated) || Date.now(), photos: (Array.isArray(n.photos) ? n.photos : []).map(String).slice(0, 30),
  project: String(n.project || '').slice(0, 60), links: cleanLinks(n.links), journal: isDay(n.journal) ? n.journal : '', locked: !!n.locked });
const cleanTrash = r => ({ kind: ['task', 'note', 'proj', 'habit'].includes(r.kind) ? r.kind : 'task', title: String(r.title || '').slice(0, 200), at: Number(r.at) || Date.now(), data: String(r.data || '').slice(0, 900000) });
const cleanGoal = g => ({ title: String(g.title || '').slice(0, 120), kind: ['manual', 'books', 'movies', 'habit', 'tag', 'projects'].includes(g.kind) ? g.kind : 'manual', target: Math.max(1, Math.min(1e7, Number(g.target) || 1)),
  unit: String(g.unit || '').slice(0, 20), cur: Math.max(0, Math.min(1e7, Number(g.cur) || 0)), ref: String(g.ref || '').slice(0, 80), projects: (Array.isArray(g.projects) ? g.projects : []).map(String).slice(0, 30),
  year: Number(g.year) || new Date().getFullYear(), order: Number(g.order) || Date.now() });
// Tu año en números: cada cosa guarda su total de cada año (veces, o minutos si es tiempo)
function byStep(a, b) { return (a.time || '99').localeCompare(b.time || '99'); }
const cleanWrap = w => ({ title: String(w.title || '').slice(0, 60), kind: w.kind === 'tiempo' ? 'tiempo' : 'veces', unit: String(w.unit || '').slice(0, 20), order: Number(w.order) || Date.now(), src: String(w.src || '').slice(0, 80), off: !!w.off,
  log: Object.fromEntries(Object.entries(w.log && typeof w.log === 'object' ? w.log : {}).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && Number(v) > 0).map(([k, v]) => [k, Number(v)])),
  y: Object.fromEntries(Object.entries(w.y && typeof w.y === 'object' ? w.y : {}).filter(([k, v]) => /^\d{4}$/.test(k) && Number(v) > 0).map(([k, v]) => [k, Math.min(1e8, Number(v))])) });
const ROWS = { projects: [() => projects, v => { projects = v; }, cleanProject], shop: [() => shop, v => { shop = v; }, cleanShop], notes: [() => notes, v => { notes = v; }, cleanNote], trash: [() => trash, v => { trash = v; }, cleanTrash], goals: [() => goals, v => { goals = v; }, cleanGoal], wraps: [() => wraps, v => { wraps = v; }, cleanWrap] };
// La compra, si está compartida, vive en shared/<código>/shop en vez de en tu cuenta
let shopCode = null;
const rowRef = (coll, id) => coll === 'shop' && shopCode ? store.fb.doc(store.fb.db, 'shared', shopCode, 'shop', id) : store.ref(coll, id);
function saveRow(coll, row) {
  const [get, , cl] = ROWS[coll], l = get(), i = l.findIndex(x => x.id === row.id), { id, ...rest } = row, clean = { id, ...cl(rest) };
  if (i >= 0) l[i] = clean; else l.push(clean);
  (store.fb ? store.fb.setDoc(rowRef(coll, id), cl(rest)) : Promise.resolve(local('mis-tareas-' + coll, l))).catch(writeFailed);
}
function dropRow(coll, id) {
  const [get, set] = ROWS[coll]; set(get().filter(x => x.id !== id));
  (store.fb ? store.fb.deleteDoc(rowRef(coll, id)) : Promise.resolve(local('mis-tareas-' + coll, get()))).catch(writeFailed);
}
const normTemplates = l => (Array.isArray(l) ? l : []).filter(x => x && x.name && x.task).slice(0, 50);
const local = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const store = {
  fb: null, uid: null, user: null, authLib: null,
  ref(...p) { return this.fb.doc(this.fb.db, 'users', this.uid, ...p); },
  async put(t) { if (!this.fb) return local(LKEY, tasks); return this.fb.setDoc(this.ref('tasks', t.id), clean(t)); },
  async remove(id) { if (!this.fb) return local(LKEY, tasks); return this.fb.deleteDoc(this.ref('tasks', id)); },
  async putMany(list) {
    if (!this.fb) { list.forEach(t => { const i = tasks.findIndex(x => x.id === t.id); if (i >= 0) tasks[i] = t; else tasks.push(t); }); return local(LKEY, tasks); }
    for (let i = 0; i < list.length; i += 400) {
      const b = this.fb.writeBatch(this.fb.db);
      list.slice(i, i + 400).forEach(t => b.set(this.ref('tasks', t.id), clean(t)));
      await b.commit();
    }
  },
  async saveCats(list) { cats = list; if (!this.fb) return local(LCATS, list); return this.fb.setDoc(this.ref('settings', 'categories'), { list, urg: true, v2: true }); },
  async putHabit(h) { if (!this.fb) return local(LHAB, habits); const { id, ...rest } = h; return this.fb.setDoc(this.ref('habits', id), cleanHabit(rest)); },
  async removeHabit(id) { if (!this.fb) return local(LHAB, habits); return this.fb.deleteDoc(this.ref('habits', id)); },
  async setHabitDay(h, day, val) {
    if (!this.fb) return local(LHAB, habits);
    return this.fb.setDoc(this.ref('habits', h.id), { log: { [day]: val === null ? this.fb.deleteField() : val } }, { merge: true });
  },
  async setRoutineDay(h, day, ids, val) {
    if (!this.fb) return local(LHAB, habits);
    return this.fb.setDoc(this.ref('habits', h.id), { stepsDone: { [day]: ids }, log: { [day]: val === null ? this.fb.deleteField() : val } }, { merge: true });
  },
  async setHabitCount(h, day, n, val) {
    if (!this.fb) return local(LHAB, habits);
    return this.fb.setDoc(this.ref('habits', h.id), { counts: { [day]: n }, log: { [day]: val === null ? this.fb.deleteField() : val } }, { merge: true });
  },
  async setSleep(h, day, val, night) {
    if (!this.fb) return local(LHAB, habits);
    const del = this.fb.deleteField();
    return this.fb.setDoc(this.ref('habits', h.id), { log: { [day]: val === null ? del : val }, nights: { [day]: val === null ? del : night } }, { merge: true });
  },
  async saveExtra(key) {
    if (!this.fb) return local('mis-tareas-' + key, extra[key]);
    const val = key === 'mood' ? { days: extra.mood } : key === 'filters' ? { list: extra.filters } : key === 'prefs' ? { value: extra.prefs } : { plants: extra.garden.slice(-600) };
    return this.fb.setDoc(this.ref('settings', key), structuredClone(val));
  },
  async putItem(kind, b) { if (!this.fb) return local(SHELF[kind].lkey, shelf[kind].items); const { id, ...rest } = b; return this.fb.setDoc(this.ref(SHELF[kind].coll, id), cleanItem(kind, rest)); },
  async removeItem(kind, id) { if (!this.fb) return local(SHELF[kind].lkey, shelf[kind].items); return this.fb.deleteDoc(this.ref(SHELF[kind].coll, id)); },
  async saveTemplates() { if (!this.fb) return local(LTPL, templates); return this.fb.setDoc(this.ref('settings', 'templates'), { list: structuredClone(templates) }); },
  async addFocus(min, day) { if (!this.fb) return local(LSTATS, stats); return this.fb.setDoc(this.ref('settings', 'stats'), { focus: { [day]: this.fb.increment(min) } }, { merge: true }); },
};
function setSync(kind, text) { $('#sync').className = 'sync ' + kind; $('#syncText').textContent = text; $('#sync').hidden = kind === 'ok'; }
function writeFailed(e) { setSync('warn', 'No se guardó el último cambio'); logError(e?.message || 'Fallo al guardar', e?.code || 'guardar'); }
const configured = firebaseConfig && firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith('PEGA');

async function initStore() {
  if (!configured) {
    const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
    tasks = get(LKEY, []); cats = get(LCATS, DEFAULT_CATS);
    habits = get(LHAB, []).map(h => ({ id: h.id, ...cleanHabit(h) })).filter(h => h.kind !== 'sleep');
    stats = { focus: {}, ...get(LSTATS, {}) };
    templates = normTemplates(get(LTPL, []));
    for (const k in SHELF) shelf[k].items = get(SHELF[k].lkey, []).map(b => ({ id: b.id, ...cleanItem(k, b) }));
    extra = { mood: get('mis-tareas-mood', {}), filters: get('mis-tareas-filters', []), garden: get('mis-tareas-garden', []), prefs: get('mis-tareas-prefs', {}) };
    for (const k in ROWS) ROWS[k][1](get('mis-tareas-' + k, []).map(r => ({ id: r.id, ...ROWS[k][2](r) })));
    loaded = true;
    setSync('warn', 'Solo en este dispositivo');
    $('#accountInfo').textContent = 'La sincronización no está configurada. Las tareas se guardan solo en este dispositivo.';
    document.querySelectorAll('[data-cloud]').forEach(b => b.hidden = true);
    migrate(); rollRepeats(); render(); emptyStudy();
    return;
  }
  const [{ initializeApp }, auth, fs] = await Promise.all([
    import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const a = auth.getAuth(app);
  await auth.setPersistence(a, auth.indexedDBLocalPersistence).catch(() => {});
  let db;
  try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch { db = fs.getFirestore(app); }
  store.authLib = auth;
  let unsubs = [];
  setupLogin(a, auth); setupAccount(); setupSiri();

  auth.onAuthStateChanged(a, user => {
    unsubs.forEach(u => u()); unsubs = [];
    if (!user) {
      store.fb = null; store.user = null; tasks = []; salud = {}; for (const k in shelf) shelf[k].items = []; cats = DEFAULT_CATS; habits = []; stats = { focus: {} }; extra = { mood: {}, filters: [], garden: [], prefs: {} }; projects = []; shop = []; notes = []; trash = []; goals = []; wraps = []; trashChecked = false; cloudTasks = cloudPrefs = studyBusy = false; fileCache.clear(); loaded = false;
      $('#login').hidden = false; $('#logoutBtn').hidden = true;
      render(); return;
    }
    $('#login').hidden = true; $('#logoutBtn').hidden = false;
    store.fb = { db, ...fs }; store.uid = user.uid; store.user = user;
    showAccount();
    setSync('', 'Conectando…');
    const slow = setTimeout(() => { if (!loaded) setSync('warn', 'Sin conexión'); }, 10000);
    unsubs.push(fs.onSnapshot(fs.collection(db, 'users', user.uid, 'tasks'), { includeMetadataChanges: true }, snap => {
      tasks = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      loaded = true; clearTimeout(slow);
      if (snap.metadata.fromCache) setSync('warn', 'Sin conexión · se sincroniza al volver');
      else setSync('ok', snap.metadata.hasPendingWrites ? 'Guardando…' : 'Sincronizado');
      adoptSiriTasks(); migrate(); if (!snap.metadata.fromCache) { rollRepeats(); cloudTasks = true; }
      render(); emptyStudy();
    }, () => { clearTimeout(slow); loaded = true; setSync('warn', 'No se pudo sincronizar'); render(); }));
    unsubs.push(fs.onSnapshot(store.ref('settings', 'categories'), snap => {
      const list = snap.exists() ? snap.data().list : null;
      cats = Array.isArray(list) ? list : DEFAULT_CATS;
      // Una sola vez: "Urgente" pasa a ser la bandera 🚩 (las tareas se marcan solas) y llega la categoría Cumpleaños
      if (Array.isArray(list) && !snap.data().v2 && !snap.metadata.fromCache) {
        let l = list.filter(c => c.id !== 'urgente'); if (!l.some(c => c.id === 'cumple')) l = [...l, { id: 'cumple', name: 'Cumpleaños', color: 'amarillo' }];
        store.saveCats(l).catch(() => {});
      }
      render(); if (!$('#catSheet').hidden) renderCatSheet();
    }, () => {}));
    unsubs.push(fs.onSnapshot(fs.collection(db, 'users', user.uid, 'habits'), snap => {
      habits = snap.docs.map(d => ({ id: d.id, ...cleanHabit(d.data()) })).filter(h => h.kind !== 'sleep'); render();
    }, () => {}));
    unsubs.push(fs.onSnapshot(store.ref('settings', 'stats'), snap => {
      const d = snap.exists() ? snap.data() : {};
      stats = { focus: d.focus && typeof d.focus === 'object' ? d.focus : {} };
      render();
    }, () => {}));
    for (const [key, field] of [['mood', 'days'], ['filters', 'list'], ['garden', 'plants'], ['prefs', 'value']]) {
      unsubs.push(fs.onSnapshot(store.ref('settings', key), snap => {
        const v = snap.exists() ? snap.data()[field] : null;
        extra[key] = key === 'mood' || key === 'prefs' ? (v && typeof v === 'object' ? v : {}) : (Array.isArray(v) ? v : []);
        if (key === 'prefs' && !snap.metadata.fromCache) { cloudPrefs = true; maybeWelcome(!snap.exists()); emptyStudy(); }
        render(); if (key === 'filters' && !$('#filterSheet').hidden) renderFilterSheet();
      }, () => {}));
    }
    for (const k in SHELF) unsubs.push(fs.onSnapshot(fs.collection(db, 'users', user.uid, SHELF[k].coll), snap => {
      shelf[k].items = snap.docs.map(d => ({ id: d.id, ...cleanItem(k, d.data()) }));
      if (!$(SHELF[k].sheet).hidden && !document.activeElement?.closest?.(SHELF[k].sheet)) renderShelf(k);
    }, () => {}));
    // La compra se escucha aparte: cambia de sitio al compartirla o al dejar de hacerlo
    const subShop = () => {
      shopUnsub?.(); shop = [];
      const col = shopCode ? fs.collection(db, 'shared', shopCode, 'shop') : fs.collection(db, 'users', user.uid, 'shop');
      shopUnsub = fs.onSnapshot(col, snap => { shop = snap.docs.map(d => ({ id: d.id, ...cleanShop(d.data()) })); render(); }, e => { logError(e.message, 'compra compartida'); if (shopCode) setSync('warn', 'No se pudo abrir la compra compartida'); });
    };
    unsubs.push(() => { shopUnsub?.(); shopUnsub = null; shopCode = null; });
    unsubs.push(fs.onSnapshot(store.ref('settings', 'shopshare'), snap => {
      const c = snap.exists() ? snap.data().code || null : null;
      if (c !== shopCode || !shopUnsub) { shopCode = c; subShop(); }
      if (!$('#shareSheet').hidden) renderShare();
      if (pendingJoin && !snap.metadata.fromCache) { view = 'sinfecha'; listSel = 'compra'; render(); renderShare(pendingJoin); openSheet('#shareSheet'); pendingJoin = null; }
    }, () => {}));
    for (const k in ROWS) if (k !== 'shop') unsubs.push(fs.onSnapshot(fs.collection(db, 'users', user.uid, k), snap => {
      ROWS[k][1](snap.docs.map(d => ({ id: d.id, ...ROWS[k][2](d.data()) })));
      if (k === 'trash' && !snap.metadata.fromCache) autoPurge();
      if (k !== 'notes' || !$('#noteSheet').classList.contains('show')) render();
    }, () => {}));
    unsubs.push(fs.onSnapshot(store.ref('settings', 'templates'), snap => {
      templates = normTemplates(snap.exists() ? snap.data().list : []);
    }, () => {}));
    unsubs.push(fs.onSnapshot(store.ref('settings', 'siri'), snap => { siriKey = snap.exists() ? snap.data().key : null; renderSiri(); }, () => {}));
    unsubs.push(fs.onSnapshot(fs.collection(db, 'users', user.uid, 'salud'), snap => { salud = Object.fromEntries(snap.docs.map(d => [d.id, cleanSalud(d.data())])); render(); }, () => {}));
  });
  $('#logoutBtn').addEventListener('click', () => { closeSheets(); auth.signOut(a); });
}

// Las tareas que llegan desde Siri traen solo el texto dictado: aquí se interpretan y se completan.
const adopting = new Set();
function adoptSiriTasks() {
  tasks.filter(t => t.siriKey !== undefined && !adopting.has(t.id)).forEach(t => {
    adopting.add(t.id);
    const p = parseQuick(t.title, cats);
    const full = { id: t.id, title: p.title, cat: p.cat || guessCat(p.title) || (cats[0]?.id ?? ''), flag: !!p.prio, date: p.date ?? todayISO(), time: p.time || '', endTime: p.endTime || '',
      prio: p.prio || 'normal', repeat: p.repeat || '', days: p.days || [], every: p.every || 1, nth: p.nth || null, nthDay: p.nthDay ?? null, notes: typeof t.notes === 'string' ? t.notes.slice(0, 2000) : '', done: false, created: Date.now() };
    alignStart(full);
    Object.keys(t).forEach(k => delete t[k]); Object.assign(t, full);
    store.put(full).catch(writeFailed);
  });
}

// Repeticiones: si una tarea que se repite se quedó sin hacer, se mueve al siguiente día que le toca (hoy o después)
function rollRepeats() {
  const today = todayISO(), fixes = [];
  tasks.forEach(t => {
    if (!t.repeat || t.done || !t.date || t.date >= today || t.parentId || t.siriKey !== undefined) return;
    if (t.date === addDays(today, -1) && new Date().getHours() < 6) return; // de madrugada aún puedes marcar lo de ayer
    let d = t.date, g = 0;
    while (d < today && g++ < 2000) d = stepDate(t, d);
    if (t.until && d > t.until) return;
    t.date = d; t.streak = 0; fixes.push(t);
  });
  if (fixes.length) store.putMany(fixes).catch(writeFailed);
}
setInterval(() => { if (loaded) rollRepeats(); }, 10 * 60000);
// Arreglos automáticos de datos antiguos (solo tocan lo que lo necesita)
const migrated = new Set();
function migrate() {
  const fixes = [];
  tasks.forEach(t => {
    if (migrated.has(t.id) || t.siriKey !== undefined) return;
    migrated.add(t.id);
    const n = (t.notes || '').trim(); let ch = null, m;
    // Horas en las notas ("20:00–23:00") → hora de inicio y fin
    if ((m = n.match(/^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})$/)) && t.date) {
      ch = { time: t.time || `${pad(+m[1])}:${m[2]}`, endTime: `${pad(+m[3])}:${m[4]}`, notes: '' };
    } else if ((m = n.match(/^Sale de (.+?) a las (\d{1,2}):(\d{2}), llega a las (\d{1,2}):(\d{2})$/)) && t.date) {
      ch = { time: t.time || `${pad(+m[2])}:${m[3]}`, endTime: `${pad(+m[4])}:${m[5]}`, notes: `Sale de ${m[1]}` };
    } else if ((m = n.match(/^(\d+)\s*min$/i)) && !t.date) {
      ch = { minutes: +m[1], notes: '' }; // minutos de Rotación de la casa
    }
    // Los antiguos "pasos" pasan a ser partes de la tarea
    if (Array.isArray(t.subtasks) && t.subtasks.length) {
      t.subtasks.forEach((s, i) => {
        const part = { id: t.id + '-p' + i, title: s.text, cat: t.cat, date: '', done: !!s.done, doneAt: s.done ? Date.now() : null, parentId: t.id, created: (t.created || Date.now()) + i + 1 };
        tasks.push(part); fixes.push(part); migrated.add(part.id);
      });
      ch = { ...(ch || {}), subtasks: [] };
    }
    if (t.rota) ch = { ...(ch || {}), rota: '' };
    // Arreglo de la v25: sin elegir categoría, las tareas nuevas caían en Cumpleaños (y se repetían cada año)
    if (t.cat === 'cumple' && !t.born && (t.created || 0) >= 1794945600000 && !/cumple|aniversario|santo/i.test(t.title || '')) {
      const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null;
      ch = { ...(ch || {}), cat: guessCat(par ? par.title : t.title) || (cats.some(c => c.id === 'personal') ? 'personal' : ''), ...(t.repeat === 'anual' && (t.every || 1) === 1 ? { repeat: '' } : {}) };
    }
    if (t.inbox || t.someday) ch = { ...(ch || {}), inbox: false, someday: false };
    // Bloques del plan de estudio ("Algorítmica (2 h): …"): su tiempo
    if (!t.minutes && !t.time && (m = (t.title || '').match(/^[^()]{2,40} \((\d{1,2}) h\): /))) ch = { ...(ch || {}), minutes: Math.min(480, Number(m[1]) * 60) };
    if (t.cat === 'urgente') { const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null; ch = { ...(ch || {}), flag: !t.parentId, cat: guessCat(par ? par.title : t.title) || '' }; }
    if (ch) { Object.assign(t, ch); delete t.subtasks; delete t.rota; fixes.push(t); }
  });
  splitStudy(fixes);
  if (fixes.length) store.putMany(fixes).catch(writeFailed);
}
// Una sola vez: Estudio se vacía (se lleva en papel). Todo va a la papelera (30 días), los exámenes y clases aparte de lo demás.
// Espera a tener de la nube las tareas y los ajustes, y no toca lo que venga de Google Calendar (volvería a entrar solo)
const STUDY_BEFORE = 1798651437366;
let cloudTasks = false, cloudPrefs = false, studyBusy = false;
async function emptyStudy() {
  if (studyBusy || !loaded || extra.prefs?.estudioVacio || (store.fb && !(cloudTasks && cloudPrefs))) return;
  studyBusy = true;
  try {
    const roots = tasks.filter(t => !t.parentId && t.siriKey === undefined && !t.gcal && isStudyTask(t) && (t.created || 0) < STUDY_BEFORE), ids = new Set(roots.map(t => t.id));
    const gone = tasks.filter(t => ids.has(t.id) || ids.has(t.parentId)), fixed = gone.filter(t => !t.parentId && (kindOf(t) === 'evento' || t.repeat) && !children(t.id).length);
    const days = [...new Set(gone.filter(t => t.done && !children(t.id).length).map(t => t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : '')).filter(Boolean))].sort();
    const rows = [], put = (title, list) => { for (let i = 0; i < list.length; i += 300) rows.push({ id: 'x' + uid() + rows.length, kind: 'task', title, at: Date.now(), data: JSON.stringify(list.slice(i, i + 300)) }); };
    put(`Estudio: exámenes y clases (${fixed.length})`, fixed); put(`Estudio: tareas (${gone.length - fixed.length})`, gone.filter(t => !fixed.includes(t)));
    // Primero la papelera; solo cuando está guardada se quitan de la lista
    if (store.fb) for (const { id, ...row } of rows) await store.fb.setDoc(rowRef('trash', id), cleanTrash(row));
    rows.forEach(x => { if (!trash.some(y => y.id === x.id)) trash.push(x); });
    if (!store.fb) local('mis-tareas-trash', trash);
    extra.prefs = { ...extra.prefs, estudioVacio: true, ...(days.length ? { diasEstudio: days } : {}) };
    await store.saveExtra('prefs');
    const out = new Set(gone.map(t => t.id)); tasks = tasks.filter(t => !out.has(t.id));
    await Promise.all([...out].map(id => store.remove(id)));
    render(); if (gone.length) showToast(`Estudio vacío: ${gone.length} ${gone.length === 1 ? 'tarea' : 'tareas'} a la papelera`);
  } catch (e) { writeFailed(e); studyBusy = false; }
}
// Una sola vez (lo que ya había el 8 de diciembre de 2026): lo de Estudio de más de una hora se parte en bloques de 1 h, el mismo día y seguidos
const SPLIT_BEFORE = 1796757600000;
function splitStudy(fixes) {
  const isStudy = t => t.cat === 'estudio' || /^estudio/i.test(catOf(t.cat).name || '');
  const parents = new Set(tasks.map(x => x.parentId).filter(Boolean));
  tasks.slice().forEach(t => {
    if (t.done || t.repeat || t.kind === 'evento' || t.siriKey !== undefined || !isStudy(t) || !t.created || t.created >= SPLIT_BEFORE || parents.has(t.id)) return;
    const min = durationMin(t) || Number(t.minutes) || 0, n = Math.min(8, Math.round(min / 60));
    if (n < 2 || tasks.some(x => x.id === t.id + '-h2')) return;
    const title = t.title || '';
    let pre = '', rest = title, m;
    if ((m = title.match(/^\d+\s*h\s*·\s*/))) { pre = '1 h · '; rest = title.slice(m[0].length); }
    else if ((m = title.match(/^([^()]{2,40}) \(\d{1,2} h\): /))) { pre = `${m[1]} (1 h): `; rest = title.slice(m[0].length); }
    // Si el título trae tantos temas (separados por ";") como horas, cada hora se queda con el suyo
    const segs = rest.split(/;\s+/).map(x => x.trim()).filter(Boolean);
    const name = i => segs.length === n ? pre + cap(segs[i]) : `${pre}${rest} (${i + 1}/${n})`;
    for (let i = 1; i < n; i++) {
      const { photos, links, notes, ...base } = t;
      const piece = { ...base, id: t.id + '-h' + (i + 1), title: name(i), minutes: 60, notes: '', created: (t.created || Date.now()) + i / 1000 };
      if (typeof t.order === 'number') piece.order = t.order + i / 100;
      if (t.time) { piece.time = hhmm(toMin(t.time) + i * 60); piece.endTime = hhmm(toMin(t.time) + (i + 1) * 60); }
      tasks.push(piece); fixes.push(piece); migrated.add(piece.id);
    }
    Object.assign(t, { title: name(0), minutes: 60 });
    if (t.time) t.endTime = hhmm(toMin(t.time) + 60);
    if (!fixes.includes(t)) fixes.push(t);
  });
}

// ---------- Acceso ----------
// Google siempre pregunta con qué cuenta entrar (si no, entra sola con la última y puede ser otra)
const googleProvider = lib => { const p = new lib.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
function setupLogin(a, auth) {
  const err = m => { $('#loginErr').textContent = m; $('#loginErr').hidden = !m; };
  const creds = () => [$('#email').value.trim(), $('#password').value];
  $('#loginForm').addEventListener('submit', async e => { e.preventDefault(); err(''); try { await auth.signInWithEmailAndPassword(a, ...creds()); } catch (x) { err(authMsg(x)); } });
  $('#signupBtn').addEventListener('click', async () => {
    err(''); if (!$('#loginForm').reportValidity()) return;
    try { const r = await auth.createUserWithEmailAndPassword(a, ...creds()); auth.sendEmailVerification(r.user).catch(() => {}); } catch (x) { err(authMsg(x)); }
  });
  $('#googleLogin').addEventListener('click', async () => {
    err('');
    try { await auth.signInWithPopup(a, googleProvider(auth)); }
    catch (x) { err(x.code === 'auth/popup-blocked' || x.code === 'auth/operation-not-supported-in-this-environment' ? 'En la app del iPhone Google no puede abrir su ventana. Entra con tu correo, o prueba desde Safari.' : authMsg(x)); }
  });
  $('#resetBtn').addEventListener('click', async () => {
    const email = $('#email').value.trim();
    if (!email) return err('Escribe tu correo y vuelve a pulsar.');
    try { await auth.sendPasswordResetEmail(a, email); err('Te he enviado un correo para cambiar la contraseña.'); } catch (x) { err(authMsg(x)); }
  });
}
const authMsg = e => ({
  'auth/invalid-credential': 'Correo o contraseña incorrectos.', 'auth/wrong-password': 'La contraseña no es correcta.',
  'auth/user-not-found': 'No hay ninguna cuenta con ese correo. Pulsa “Crear cuenta”.',
  'auth/email-already-in-use': 'Ya existe una cuenta con ese correo.',
  'auth/weak-password': 'La contraseña tiene que tener al menos 6 caracteres.',
  'auth/invalid-email': 'Ese correo no parece válido.', 'auth/network-request-failed': 'No hay conexión. Prueba otra vez cuando tengas internet.',
  'auth/too-many-requests': 'Demasiados intentos. Espera un momento y vuelve a probar.',
  'auth/current-password': 'La contraseña actual no es correcta.',
  'auth/popup-closed-by-user': 'Has cerrado la ventana de Google antes de terminar.',
  'auth/cancelled-popup-request': 'Has cerrado la ventana de Google antes de terminar.',
  'auth/account-exists-with-different-credential': 'Ya tienes cuenta con ese correo: entra con tu contraseña y vincula Google en Ajustes (la rueda de arriba) → Cuenta.',
  'auth/provider-already-linked': 'Tu cuenta de Google ya estaba vinculada.',
  'auth/popup-blocked': 'No se pudo abrir la ventana de Google. En la app del iPhone hazlo desde Safari o el ordenador.',
  'auth/operation-not-supported-in-this-environment': 'En la app del iPhone Google no puede abrir su ventana. Hazlo desde Safari o el ordenador.',
  'auth/user-mismatch': 'Elige en Google la misma cuenta con la que has entrado.',
  'auth/requires-recent-login': 'Por seguridad, cierra sesión, vuelve a entrar y repite el cambio.',
  'auth/operation-not-allowed': 'Firebase no permite este cambio ahora mismo. Revisa la configuración de Authentication.',
})[e.code] || 'No se pudo completar. Inténtalo otra vez.';

// ---------- Cuenta ----------
function showAccount() {
  const u = store.user; if (!u) return;
  $('#accountInfo').textContent = 'Sesión iniciada como ' + u.email;
  $('#hello').textContent = u.displayName ? `Hola, ${u.displayName}` : 'Ajustes';
  $('#accEmail').textContent = u.email;
  $('#accName').textContent = u.displayName || 'Sin nombre'; $('#accName').classList.toggle('empty', !u.displayName);
  if (document.activeElement !== $('#nameInput')) $('#nameInput').value = u.displayName || '';
  const hasGoogle = u.providerData.some(p => p.providerId === 'google.com'), hasPass = u.providerData.some(p => p.providerId === 'password');
  $('#verifyInfo').textContent = u.emailVerified ? '✓ Tu correo está verificado.' : 'Tu correo aún no está verificado: verifícalo para poder recuperar la cuenta si olvidas la contraseña.';
  $('#verifyBtn').hidden = u.emailVerified;
  $('#googleInfo').textContent = hasGoogle ? '✓ Tu cuenta de Google está vinculada: puedes entrar con Google.' : 'Vincula tu cuenta de Google para poder entrar también con ella (en el ordenador o en Safari).';
  $('#googleLink').hidden = hasGoogle;
  // El correo se puede cambiar siempre: con contraseña, o confirmando con Google si entras solo con Google
  $('#accPassRow').hidden = !hasPass; if (!hasPass) $('#passForm').hidden = true;
  $('#emailPass').hidden = !hasPass; $('#emailPass').required = hasPass;
  $('#emailGoogleHint').hidden = hasPass;
}
function setupAccount() {
  const say = (el, text, ok) => { el.textContent = text; el.className = ok ? 'okmsg' : 'err'; el.hidden = !text; };
  $('#verifyBtn').addEventListener('click', async () => {
    try { await store.authLib.sendEmailVerification(store.user); say($('#secMsg'), `Te he enviado un correo a ${store.user.email}. Pulsa el enlace y vuelve a abrir la app.`, true); }
    catch (x) { say($('#secMsg'), authMsg(x)); }
  });
  $('#googleLink').addEventListener('click', async () => {
    try { await store.authLib.linkWithPopup(store.user, googleProvider(store.authLib)); await store.user.reload(); showAccount(); say($('#secMsg'), 'Cuenta de Google vinculada.', true); }
    catch (x) { say($('#secMsg'), x.code === 'auth/credential-already-in-use' ? 'Esa cuenta de Google ya se usa en otra cuenta de la app.' : x.code === 'auth/popup-blocked' ? 'El navegador bloqueó la ventana de Google. Hazlo desde el ordenador o desde Safari.' : authMsg(x)); }
  });
  const reauth = async pass => {
    const { EmailAuthProvider, reauthenticateWithCredential } = store.authLib;
    try { await reauthenticateWithCredential(store.user, EmailAuthProvider.credential(store.user.email, pass)); }
    catch (x) { if (['auth/invalid-credential', 'auth/wrong-password', 'auth/invalid-login-credentials'].includes(x.code)) throw { code: 'auth/current-password' }; throw x; }
  };
  $('#nameForm').addEventListener('submit', async e => {
    e.preventDefault();
    try { await store.authLib.updateProfile(store.user, { displayName: $('#nameInput').value.trim() }); showAccount(); $('#nameForm').hidden = true; document.querySelectorAll('[data-acc]').forEach(x => x.classList.remove('on')); }
    catch (x) { say($('#nameMsg'), authMsg(x)); }
  });
  $('#emailForm').addEventListener('submit', async e => {
    e.preventDefault(); const msg = $('#emailMsg'); say(msg, '');
    const email = $('#newEmail').value.trim();
    try {
      if (store.user.providerData.some(p => p.providerId === 'password')) await reauth($('#emailPass').value);
      else await store.authLib.reauthenticateWithPopup(store.user, googleProvider(store.authLib));
      await store.authLib.verifyBeforeUpdateEmail(store.user, email);
      $('#emailForm').reset();
      say(msg, `Te he enviado un correo a ${email}. El cambio se hace cuando pulses el enlace. Después tendrás que volver a entrar con el correo nuevo.`, true);
    } catch (x) { say(msg, authMsg(x)); }
  });
  $('#passForm').addEventListener('submit', async e => {
    e.preventDefault(); const msg = $('#passMsg'); say(msg, '');
    try { await reauth($('#oldPass').value); await store.authLib.updatePassword(store.user, $('#newPass').value); $('#passForm').reset(); say(msg, 'Contraseña cambiada.', true); }
    catch (x) { say(msg, authMsg(x)); }
  });
}

// ---------- Salud: pasos y sueño que manda un atajo desde la app Salud ----------
// Cada día es un documento users/<uid>/salud/<AAAA-MM-DD> con textos: pasos, acostarse y levantarse.
let salud = {};
function numSalud(v) {
  v = String(v ?? '').trim();
  v = /^\d{1,3}([.,]\d{3})+$/.test(v) ? v.replace(/[.,]/g, '') : v.replace(',', '.'); // 8.234 (miles) u 8234,0
  const n = Math.round(parseFloat(v)); return Number.isFinite(n) && n >= 0 ? n : null;
}
const hmSalud = v => { const m = String(v ?? '').trim().match(/^(\d{1,2})[:.h](\d{2})/); return m && +m[1] < 24 ? pad(+m[1]) + ':' + m[2] : ''; };
const cleanSalud = d => ({ pasos: numSalud(d.pasos), bed: hmSalud(d.acostarse), wake: hmSalud(d.levantarse) });
// Lo de hoy se apunta solo: los hábitos de pasos y la noche de la rutina de sueño (si aún no la apuntaste)
function applySalud() {
  const d = todayISO(), s = salud[d]; if (!s || !loaded || !habits.length) return;
  const sig = d + JSON.stringify(s); if (lsGet('salud-hecho') === sig) return; lsSet('salud-hecho', sig);
  if (s.pasos !== null) habits.filter(h => h.kind === 'build' && /paso/i.test(`${h.name} ${h.unit || ''}`)).forEach(h => {
    if (h.qty) { if (s.pasos > countOf(h)) setCount(h.id, s.pasos); return; }
    const goal = Number((String(h.name).match(/\d[\d.]*/)?.[0] || '').replace(/\./g, '')) || 10000;
    if (s.pasos >= goal && h.log[d] !== 1) setHabit(h.id, 1);
  });
}
// En Progreso: los pasos de los últimos 7 días (solo si llegan datos)
function saludHTML() {
  const today = todayISO(), days = [...Array(7)].map((_, i) => addDays(today, i - 6)), v = days.map(d => salud[d]?.pasos ?? null), have = v.filter(x => x !== null);
  if (!have.length) return '';
  const max = Math.max(1, ...have), avg = Math.round(have.reduce((a, b) => a + b, 0) / have.length), k = n => n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + 'k' : String(n);
  return `<section class="summary"><div class="rato-head"><h2>👟 Pasos</h2><span class="hint">${avg.toLocaleString('es-ES')} al día de media</span></div>
    <div class="weekbars">${days.map((d, i) => `<div class="wb ${d === today ? 'today' : ''}"><span class="v">${v[i] === null ? '' : k(v[i])}</span><div class="col"><i style="height:${(v[i] || 0) / max * 100}%"></i></div><span>${DAY_LETTER[parseISO(d).getDay()]}</span></div>`).join('')}</div></section>`;
}

// ---------- Siri ----------
let siriKey = null, widgetSrc = '';
function setupSiri() {
  const newKey = () => { const a = new Uint8Array(18); crypto.getRandomValues(a); return [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 28); };
  $('#siriOn').addEventListener('click', () => store.fb.setDoc(store.ref('settings', 'siri'), { key: newKey() }).catch(writeFailed));
  let armed = null;
  $('#siriRotate').addEventListener('click', () => {
    const b = $('#siriRotate');
    if (!armed) { b.textContent = 'Toca otra vez: el atajo actual dejará de funcionar'; armed = setTimeout(() => { armed = null; b.textContent = 'Cambiar clave'; }, 4000); return; }
    clearTimeout(armed); armed = null; b.textContent = 'Cambiar clave';
    // El resumen público de la clave vieja se borra
    if (siriKey) store.fb.deleteDoc(store.fb.doc(store.fb.db, 'siri', siriKey)).catch(() => {});
    lastSummary = '';
    store.fb.setDoc(store.ref('settings', 'siri'), { key: newKey() }).catch(writeFailed);
  });
  document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    const el = $('#' + b.dataset.copy);
    try { await navigator.clipboard.writeText(el.textContent); $('#copyMsg').textContent = 'Copiado. Pégalo en Atajos.'; }
    catch { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); $('#copyMsg').textContent = 'Seleccionado: mantén pulsado y elige Copiar.'; }
    $('#copyMsg').hidden = false;
  }));
}
// Resumen del día para el atajo "¿Qué tengo hoy?". Se guarda en siri/<clave>, que solo
// se puede leer sabiendo la clave (no se pueden listar) y solo lo escribe la dueña.
let lastSummary = '', summaryTimer = null;
function daySummary(d) {
  const today = todayISO(), list = tasks.filter(t => !t.done && t.date === d && !children(t.id).length).sort(sortTasks);
  const name = parseISO(d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const timed = list.filter(t => t.time).map(t => `a las ${t.time}, ${t.title}`), untimed = list.filter(t => !t.time).map(t => t.title);
  let s = `${d === today ? 'Hoy' : 'Mañana'}, ${name}. ` + (list.length ? `Tienes ${list.length} ${list.length === 1 ? 'tarea' : 'tareas'}. ` : 'No tienes tareas. ');
  if (timed.length) s += cap(timed.join('; ')) + '. ';
  if (untimed.length) s += `Sin hora: ${untimed.join(', ')}. `;
  if (d === today) {
    const late = tasks.filter(isLate).length; if (late) s += `Y ${late} ${late === 1 ? 'atrasada' : 'atrasadas'}. `;
    const hp = habits.filter(h => !habitDoneToday(h)).length; if (hp) s += `Te ${hp === 1 ? 'queda 1 hábito' : `quedan ${hp} hábitos`}. `;
  }
  return s.trim();
}
// ---------- Widget (Scriptable): la lista de hoy y de mañana, junto al resumen de Siri ----------
// Va como texto JSON en siri/<clave>.widget; lo lee widget.js. Colores en hexadecimal (los claros).
const K_HEX = { violeta: '#7048e8', naranja: '#d9480f', verde: '#2b8a3e', azul: '#1971c2', gris: '#5c6670', rosa: '#c2255c', rojo: '#e03131', amarillo: '#e8a400', turquesa: '#0c8599', marron: '#8d5a3b' };
const hexOf = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : K_HEX[c] || K_HEX.gris;
// Cada tarea: [inicio, fin, título, color, hecha (0/1), bandera (0/1)]
function widgetDay(d) {
  return tasks.filter(t => t.date === d && !children(t.id).length).sort(sortTasks).slice(0, 30).map(t => {
    const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null;
    return [t.time || '', t.time ? t.endTime || '' : '', (par ? `${par.title}: ${t.title}` : t.title).slice(0, 80), hexOf(catOf(t.cat).color), t.done ? 1 : 0, t.flag || par?.flag ? 1 : 0];
  });
}
function widgetData() {
  const today = todayISO(), tomorrow = addDays(today, 1);
  return JSON.stringify({ v: 1, hoy: today, dias: { [today]: widgetDay(today), [tomorrow]: widgetDay(tomorrow) },
    atrasadas: tasks.filter(t => isLate(t) && !children(t.id).length).length, habitos: habits.filter(h => !habitDoneToday(h)).map(h => h.name.slice(0, 40)).slice(0, 12) });
}
function publishSummary() {
  if (!store.fb || !siriKey || !loaded) return;
  clearTimeout(summaryTimer);
  summaryTimer = setTimeout(() => {
    const today = todayISO(), body = { uid: store.uid, fecha: today, hoy: daySummary(today), manana: daySummary(addDays(today, 1)), widget: widgetData() };
    const sig = JSON.stringify(body); if (sig === lastSummary) return; lastSummary = sig;
    store.fb.setDoc(store.fb.doc(store.fb.db, 'siri', siriKey), { ...body, actualizado: new Date().toISOString() }).catch(e => { lastSummary = ''; logError(e.message, 'resumen Siri'); });
  }, 3000);
}
function renderSiri() {
  $('#siriOff').hidden = !!siriKey; $('#siriSetup').hidden = !siriKey;
  if (!siriKey || !store.uid) return;
  $('#siriReadUrl').textContent = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/siri/${siriKey}?key=${firebaseConfig.apiKey}`;
  publishSummary();
  $('#siriUrl').textContent = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/users/${store.uid}/tasks?key=${firebaseConfig.apiKey}`;
  $('#siriBody').textContent = `{"fields":{"title":{"stringValue":"DICTADO"},"siriKey":{"stringValue":"${siriKey}"}}}`;
  // El programa del widget, con tu clave y tu proyecto ya puestos (se trae una vez y queda listo para copiar)
  if (!widgetSrc) fetch('widget.js', { cache: 'no-cache' }).then(r => r.ok ? r.text() : Promise.reject(new Error(r.status))).then(t => { widgetSrc = t; renderSiri(); }).catch(e => { $('#widgetCode').textContent = 'No se pudo cargar. Comprueba la conexión.'; logError(e.message, 'widget'); });
  else $('#widgetCode').textContent = widgetSrc.replaceAll('%%CLAVE%%', siriKey).replaceAll('%%PROYECTO%%', firebaseConfig.projectId).replaceAll('%%API%%', firebaseConfig.apiKey).replaceAll('%%APP%%', new URL('./', location.href).href);
  $('#siriShareBody').textContent = `{"fields":{"title":{"stringValue":"QUE"},"notes":{"stringValue":"ENLACE"},"siriKey":{"stringValue":"${siriKey}"}}}`;
  $('#saludUrl').textContent = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/users/${store.uid}/salud/FECHA?key=${firebaseConfig.apiKey}`;
  $('#saludBody').textContent = `{"fields":{"pasos":{"stringValue":"PASOS"},"acostarse":{"stringValue":"ACOSTARSE"},"levantarse":{"stringValue":"LEVANTARSE"},"siriKey":{"stringValue":"${siriKey}"}}}`;
}

// ---------- Hojas ----------
let sheetToken = 0;
function openSheet(id) {
  closeSheets(true);
  const s = $(id), scrim = $('#scrim'), token = ++sheetToken;
  s.hidden = false; scrim.hidden = false; s.scrollTop = 0;
  void s.offsetHeight;
  if (token === sheetToken) { s.classList.add('show'); scrim.classList.add('show'); }
}
function closeSheets(instant) {
  if (noteDraft && $('#noteSheet').classList.contains('show')) saveNote(true);
  sheetToken++;
  const wasShelf = !!document.querySelector('#booksSheet.show, #moviesSheet.show');
  document.querySelectorAll('.sheet.show').forEach(s => {
    s.classList.remove('show');
    instant ? (s.hidden = true) : setTimeout(() => { if (!s.classList.contains('show')) s.hidden = true; }, 260);
  });
  const scrim = $('#scrim'); scrim.classList.remove('show');
  instant ? (scrim.hidden = true) : setTimeout(() => { if (!scrim.classList.contains('show')) scrim.hidden = true; }, 260);
  document.activeElement?.blur?.();
  if (wasShelf) render();
}
$('#scrim').addEventListener('click', () => closeSheets());
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeSheets()));
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => openSheet(b.dataset.back || '#menuSheet')));
$('#openPrefs').addEventListener('click', () => openSheet('#prefSheet'));
$('#openSections').addEventListener('click', () => { renderHelp(); applySimple(); openSheet('#secSheet'); });
$('#secProg').addEventListener('click', () => { renderProgSheet(); openSheet('#progSheet'); });
$('#openBooks')?.addEventListener('click', () => { shelf.books.open = null; shelf.books.adding = false; renderShelf('books'); openSheet('#booksSheet'); });
$('#openMovies')?.addEventListener('click', () => { shelf.movies.open = null; shelf.movies.adding = false; renderShelf('movies'); openSheet('#moviesSheet'); });
// Cuenta: el lápiz de cada dato abre su formulario
document.querySelectorAll('[data-acc]').forEach(b => b.addEventListener('click', () => {
  const f = $('#' + b.dataset.acc), show = f.hidden;
  ['#nameForm', '#emailForm', '#passForm'].forEach(x => $(x).hidden = true);
  document.querySelectorAll('[data-acc]').forEach(x => x.classList.remove('on'));
  f.hidden = !show; b.classList.toggle('on', show);
  if (show) f.querySelector('input')?.focus();
}));
$('#menuBtn').addEventListener('click', () => { showAccount(); openSheet('#menuSheet'); });
$('#openAccount').addEventListener('click', () => { showAccount(); ['#nameMsg', '#emailMsg', '#passMsg'].forEach(s => $(s).hidden = true); ['#nameForm', '#emailForm', '#passForm'].forEach(s => $(s).hidden = true); document.querySelectorAll('[data-acc]').forEach(x => x.classList.remove('on')); openSheet('#accountSheet'); });
$('#openCats').addEventListener('click', () => { renderCatSheet(); openSheet('#catSheet'); });
$('#widgetCopy').addEventListener('click', () => { const b = $('#widgetCopy'); setTimeout(() => { b.textContent = 'Copiado ✓ Ahora pégalo en Scriptable'; setTimeout(() => { b.textContent = 'Copiar el programa del widget'; }, 4000); }, 50); });
$('#openSiri').addEventListener('click', () => { renderSiri(); $('#copyMsg').hidden = true; openSheet('#siriSheet'); });
// En ordenador, al pulsar un botón de fecha/hora se abre el selector
document.addEventListener('click', e => {
  const b = e.target.closest('.pickbtn'); if (!b || e.target.tagName === 'INPUT') return;
  const i = b.querySelector('input'); try { i?.showPicker?.(); } catch { i?.focus(); }
});

// ---------- Categorías ----------
let catDelArmed = null;
function renderCatSheet() {
  const counts = {}; tasks.forEach(t => { counts[t.cat] = (counts[t.cat] || 0) + 1; });
  $('#catList').innerHTML = cats.map((c, i) => `<div class="catrow" data-i="${i}">
      <button type="button" class="swatch" data-cact="color" style="background:${colorVar(c.color)}" aria-label="Cambiar color de ${esc(c.name)}"></button>
      <input class="inp" type="text" value="${esc(c.name)}" data-cact="name" maxlength="30" aria-label="Nombre de la categoría">
      <button type="button" class="x" data-cact="up" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button type="button" class="x" data-cact="down" aria-label="Bajar" ${i === cats.length - 1 ? 'disabled' : ''}>↓</button>
      <button type="button" class="x ${catDelArmed === c.id ? 'confirm' : ''}" data-cact="del" aria-label="Borrar ${esc(c.name)}">${catDelArmed === c.id ? (counts[c.id] ? `¿Borrar? ${counts[c.id]} tareas quedarán sin categoría` : '¿Borrar?') : '✕'}</button>
    </div>`).join('') || '<p class="hint">No tienes categorías. Añade una abajo.</p>';
}
$('#catList').addEventListener('click', e => {
  const b = e.target.closest('[data-cact]'); if (!b || b.dataset.cact === 'name') return;
  const i = +b.closest('.catrow').dataset.i, list = cats.map(c => ({ ...c })), c = list[i];
  if (b.dataset.cact !== 'del') catDelArmed = null;
  if (b.dataset.cact === 'color') c.color = COLORS[(COLORS.indexOf(c.color) + 1) % COLORS.length];
  if (b.dataset.cact === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  if (b.dataset.cact === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
  if (b.dataset.cact === 'del') {
    if (catDelArmed !== c.id) { catDelArmed = c.id; renderCatSheet(); return; }
    catDelArmed = null; list.splice(i, 1);
    if (catFilter === c.id) catFilter = null;
  }
  store.saveCats(list).catch(writeFailed); renderCatSheet(); render();
});
$('#catList').addEventListener('change', e => {
  if (e.target.dataset.cact !== 'name') return;
  const i = +e.target.closest('.catrow').dataset.i, name = e.target.value.trim();
  if (!name) { e.target.value = cats[i].name; return; }
  const list = cats.map(c => ({ ...c })); list[i].name = name;
  store.saveCats(list).catch(writeFailed); render();
});
$('#catAdd').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#catNew').value.trim(); if (!name) return;
  const used = cats.map(c => c.color);
  store.saveCats([...cats, { id: 'c' + uid(), name, color: COLORS.find(c => !used.includes(c)) || COLORS[cats.length % COLORS.length] }]).catch(writeFailed);
  $('#catNew').value = ''; renderCatSheet(); render();
});

// ---------- Formulario de tarea ----------
function renderCatChips() {
  const c = cats.find(x => x.id === formCat);
  $('#catText').textContent = c ? c.name : 'Sin categoría';
  $('#catDot').className = 'dot' + (c ? '' : ' none'); $('#catDot').style.background = c ? colorVar(c.color) : '';
  $('#formCatBtn').dataset.cat = formCat;
  $('#flagBtn').setAttribute('aria-pressed', formFlag); $('#flagBtn').hidden = formKind === 'evento';
  $('#bornField').hidden = formCat !== 'cumple';
}
const dayChips = (sel, attr) => DAY_ORDER.map(d => `<button type="button" class="chip" ${attr}="${d}" aria-pressed="${sel.includes(d)}">${DAY_LETTER[d]}</button>`).join('');
function renderWhen() {
  const date = $('#date').value, rep = $('#repeat').value;
  $('#noDateBtn').setAttribute('aria-pressed', formNoDate);
  $('#dateBtn').classList.toggle('off', formNoDate);
  $('#dateText').textContent = formNoDate ? 'Sin fecha' : (date ? longDate(date) : 'Elige un día');
  $('#dateLabel').textContent = rep && !formNoDate ? 'Fecha (empieza)' : 'Fecha';
  const ev = formKind === 'evento', mins = Number($('#minutes').value) || 0;
  document.querySelectorAll('#kindSeg [data-kind]').forEach(b => b.setAttribute('aria-selected', b.dataset.kind === formKind));
  $('#kindHint').textContent = ev ? 'A una hora exacta: una clase, una cita, un examen.' : 'Algo que haces tú: pon cuánto te llevará.';
  $('#sheetTitle').textContent = editingId ? (tasks.find(x => x.id === editingId)?.parentId ? 'Editar parte' : ev ? 'Editar evento' : 'Editar tarea') : ev ? 'Nuevo evento' : 'Nueva tarea';
  $('#deleteBtn').textContent = ev ? 'Borrar evento' : 'Borrar tarea';
  $('#noDateBtn').hidden = ev;
  { const hasParts = formParts.length > 0 || !!children(editingId || '').length, can = !formNoDate && date && date <= todayISO() && !rep && !hasParts;
    if (!can) formDone = editingId ? !!tasks.find(x => x.id === editingId)?.done && formDone : false;
    $('#doneTgl').hidden = !can; $('#doneTgl').setAttribute('aria-pressed', formDone);
    $('#doneTgl').lastChild.textContent = date < todayISO() ? (formDone ? 'Hecha ese día' : 'Ya la hice ese día') : (formDone ? 'Hecha' : 'Ya la hice'); }
  $('#timeRow').hidden = false;
  $('#timeCell').hidden = formNoDate;
  $('#endCell').hidden = !ev; $('#durBtn').hidden = ev;
  $('#timeLabel').textContent = ev ? 'Empieza' : 'Hora (si quieres)';
  $('#durText').textContent = mins ? fmtMin(mins) + ($('#time').value ? ` · hasta las ${hhmm(toMin($('#time').value) + mins)}` : '') : 'Sin estimar';
  $('#partsField').hidden = ev || !!tasks.find(x => x.id === editingId)?.parentId;
  $('#timeText').textContent = $('#time').value || '—';
  $('#endText').textContent = $('#endTime').value || '—';
  $('#endTime').disabled = !$('#time').value;
  $('#endTime').closest('.pickbtn').classList.toggle('off', !$('#time').value);
  $('#clearTimes').hidden = formNoDate || !$('#time').value;
  $('#somedayBtn').hidden = true;
  $('#tonightBtn').hidden = ev || formNoDate || date !== todayISO(); $('#tonightBtn').setAttribute('aria-pressed', formTonight);
  $('#cdBtn').hidden = formNoDate || !date || date <= todayISO(); $('#cdBtn').setAttribute('aria-pressed', formCd);
  // Sin fecha no hay prioridad, repetición ni aviso: salen al ponerle un día
  // (salvo que vuelva al hacerla: eso no necesita día)
  $('#repeatField').hidden = ev && formNoDate;
  $('#repeat').disabled = formParts.length > 0;
  [...$('#repeat').options].forEach(o => { o.disabled = o.value === 'vuelve' ? ev : !!o.value && formNoDate; });
  if (formParts.length || $('#repeat').selectedOptions[0]?.disabled) $('#repeat').value = '';
  const r = $('#repeat').value, vu = r === 'vuelve';
  $('#repeatOpts').hidden = !r || vu; $('#loopOpts').hidden = !vu;
  if (vu) {
    $('#loopChips').innerHTML = [[3, '3 días'], [7, 'Una semana'], [14, '2 semanas'], [30, 'Un mes'], [90, '3 meses'], [0, 'Cuando haga falta']].map(([v, l]) => `<button type="button" class="chip" data-loop="${v}" aria-pressed="${formLoop === v}">${l}</button>`).join('');
    $('#loopNRow').hidden = formLoop === 0; if (document.activeElement !== $('#loopN')) $('#loopN').value = formLoop || '';
    $('#loopLastText').textContent = $('#loopLast').value ? longDate($('#loopLast').value) : 'No me acuerdo';
  }
  const n = Math.max(1, Number($('#every').value) || 1), U = { diario: ['día', 'días'], dias: ['semana', 'semanas'], semanal: ['semana', 'semanas'], mensual: ['mes', 'meses'], anual: ['año', 'años'] }[r] || ['', ''];
  $('#everyUnit').textContent = n === 1 ? U[0] : U[1];
  $('#everyHint').textContent = r === 'dias' ? (n === 2 ? 'Una semana sí y otra no.' : n === 1 ? 'Pon 2 para una semana sí y otra no.' : '') : '';
  $('#mMode').hidden = r !== 'mensual';
  document.querySelectorAll('#mMode [data-mm]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mm === formMonthMode));
  $('#nthField').hidden = r !== 'mensual' || formMonthMode !== 'nth';
  $('#daysRow').hidden = r !== 'dias';
  if (r === 'dias') $('#daysRow').innerHTML = dayChips(formDays, 'data-day');
  $('#monthDayField').hidden = r !== 'mensual' || formMonthMode !== 'day';
  $('#startText').textContent = date ? longDate(date) : '—';
  $('#untilText').textContent = $('#until').value ? longDate($('#until').value) : 'Nunca';
  $('#clearUntil').hidden = !$('#until').value;
}
function renderMonthDay() {
  const md = $('#monthDay').value;
  $('#monthDay').innerHTML = [...Array(31)].map((_, i) => `<option value="${i + 1}">El día ${i + 1}</option>`).join('') + '<option value="-1">El último día del mes</option>';
  $('#monthDay').value = md || String(parseISO($('#date').value || todayISO()).getDate());
}
function renderDetected() {
  if (editingId) { $('#detected').hidden = true; return; }
  const p = parseQuick($('#title').value, cats), bits = [];
  if (p.date) bits.push(friendlyDate(p.date));
  if (p.time) bits.push(p.time + (p.endTime ? '–' + p.endTime : ''));
  if (p.minutes) bits.push('⏱ ' + fmtMin(p.minutes));
  if (p.cat) bits.push('#' + catOf(p.cat).name);
  if (p.prio) bits.push('🚩');
  if (p.repeat) bits.push('↻ ' + repeatLabel({ ...p, date: p.date || $('#date').value }));
  const html = bits.map(b => `<span>${esc(b)}</span>`);
  // En el modo rápido, también la categoría que se pondrá si no escribes ninguna (en gris)
  if ($('#taskSheet').classList.contains('qmode') && !p.cat && formCat) html.push(`<span class="soft">#${esc(catOf(formCat).name)}</span>`);
  $('#detected').innerHTML = html.join('');
  $('#detected').hidden = !html.length;
  renderQuickRow(p);
}
// Botones del modo rápido: marcan lo que se va a guardar (si escribes una fecha, gana lo escrito)
function renderQuickRow(p = parseQuick($('#title').value, cats)) {
  const d = p.date || (formNoDate ? '' : $('#date').value), today = todayISO();
  const sel = { hoy: d === today, manana: d === addDays(today, 1), none: !d, flag: formFlag || !!p.prio };
  document.querySelectorAll('#quickRow [data-q]').forEach(b => { if (b.dataset.q in sel) b.setAttribute('aria-pressed', sel[b.dataset.q]); });
}
$('#quickRow').addEventListener('click', e => {
  const q = e.target.closest('[data-q]')?.dataset.q; if (!q) return;
  if (q === 'flag') formFlag = !formFlag;
  else if (q === 'none') formNoDate = true;
  else if (q === 'hoy' || q === 'manana') { formNoDate = false; $('#date').value = q === 'hoy' ? todayISO() : addDays(todayISO(), 1); }
  else if (q === 'more') return showFullForm();
  renderCatChips(); renderWhen(); renderDetected(); $('#title').focus();
});
// Al pedir más detalles, lo que habías escrito ("mañana a las 8…") pasa a los campos para que no se contradigan
function showFullForm() {
  const p = parseQuick($('#title').value, cats);
  if (p.title) $('#title').value = p.title;
  if (p.date) { $('#date').value = p.date; formNoDate = false; }
  if (p.time) { $('#time').value = p.time; $('#endTime').value = p.endTime || hhmm(toMin(p.time) + 60); if (formNoDate) { formNoDate = false; $('#date').value = todayISO(); }
    if (p.endTime) formKind = 'evento'; else if (!Number($('#minutes').value) && !p.minutes) $('#minutes').value = 60; }
  if (p.minutes && !p.endTime) $('#minutes').value = p.minutes;
  if ((p.cat || formCat) === 'evento' && $('#time').value) formKind = 'evento';
  if (p.cat) { formCat = p.cat; formCatTouched = true; }
  if (p.prio) formFlag = true;
  if (p.tags?.length) $('#tags').value = [...new Set([...readTags(), ...p.tags.map(normTag)])].join(', ');
  if (p.repeat) { $('#repeat').value = p.repeat; formDays = p.days || []; $('#every').value = p.every || 1; if (p.nth) { formMonthMode = 'nth'; $('#nth').value = String(p.nth); $('#nthDay').value = String(p.nthDay); } }
  $('#taskSheet').classList.remove('qmode');
  renderMonthDay(); renderCatChips(); renderWhen(); renderDetected();
}
let formCatTouched = false;
// Si no eliges categoría, se adivina por las palabras (gym → Entreno, estudiar → Estudio, limpiar → Casa…)
const CAT_WORDS = [['cumple', /\bcumple/i], ['entreno', /\b(gym|gimnasio|entren|correr|running|pesas|yoga|pilates|nadar|piscina|crossfit|spinning|bici|futbol|fútbol|padel|pádel|caminar)/i],
  ['estudio', /\b(estudi|examen|repas|tema \d|apuntes|deberes|practica|práctica|entrega|clase de|leer el tema|ejercicios)/i],
  ['casa', /\b(limpi|lavar|lavadora|tender|planchar|cocinar|compra|super|barrer|fregar|aspir|ordenar|regar|basura|cama|baño)/i],
  ['trabajo', /\b(reuni|informe|cliente|oficina|presentaci|jefe|proyecto del trabajo|llamada de trabajo)/i],
  ['evento', /\b(boda|cena con|comida con|quedar|quedada|concierto|cine|fiesta|viaje|vuelo)/i]];
const guessCat = title => { const c = CAT_WORDS.find(([id, rx]) => rx.test(title) && cats.some(x => x.id === id)); return c ? c[0] : ''; };
$('#formCatBtn').addEventListener('click', e => iosMenu(e.currentTarget, [{ head: 'Categoría' }, ...cats.map(c => ({ value: c.id, label: c.name, color: colorVar(c.color), on: c.id === formCat })), { sep: true }, { value: '', label: 'Sin categoría', color: '', on: formCat === '' }], v => {
  formCat = v; formCatTouched = true; if (formCat === 'cumple' && !formNoDate && !$('#repeat').value) { $('#repeat').value = 'anual'; } renderCatChips(); renderWhen();
}));
// Tarea o evento
function setKind(k) {
  if (k === formKind) return;
  formKind = k;
  const s = $('#time').value, en = $('#endTime').value;
  if (k === 'evento') {
    if (formNoDate) { formNoDate = false; if (!$('#date').value) $('#date').value = todayISO(); }
    if (!s) { const n = new Date(); $('#time').value = hhmm(Math.min(23 * 60, (n.getHours() + 1) * 60)); }
    $('#endTime').value = hhmm(toMin($('#time').value) + (Number($('#minutes').value) || (s && en ? durationMin({ date: 'x', time: s, endTime: en }) : 60)));
  } else if (s && en) $('#minutes').value = durationMin({ date: 'x', time: s, endTime: en }) || 60;
  renderCatChips(); renderWhen();
}
$('#kindSeg').addEventListener('click', e => { const b = e.target.closest('[data-kind]'); if (b) setKind(b.dataset.kind); });
// Lo que te llevará una tarea (con hora, también marca cuándo acaba)
$('#durBtn').addEventListener('click', e => {
  const cur = Number($('#minutes').value) || 0;
  iosMenu(e.currentTarget, [{ head: 'Tiempo que te llevará' }, ...[...new Set([...DURS, ...(cur ? [cur] : [])])].sort((a, b) => a - b).map(m => ({ value: String(m), label: fmtMin(m), on: m === cur })), { sep: true }, { value: '', label: 'Sin estimar', on: !cur }], v => {
    $('#minutes').value = v; if ($('#time').value) $('#endTime').value = hhmm(toMin($('#time').value) + (Number(v) || 60)); renderWhen();
  });
});
$('#flagBtn').addEventListener('click', () => { formFlag = !formFlag; renderCatChips(); });
// Apuntar algo que ya hiciste (hoy o un día pasado): cuenta en ese día y a esa hora
$('#doneTgl').addEventListener('click', () => { formDone = !formDone; renderWhen(); });
$('#date').addEventListener('change', () => { if ($('#date').value) formNoDate = false; renderMonthDay(); renderWhen(); });
$('#noDateBtn').addEventListener('click', () => {
  formNoDate = !formNoDate;
  if (!formNoDate && !$('#date').value) $('#date').value = todayISO();
  renderWhen();
});
let formPrevStart = '';
$('#time').addEventListener('focus', () => { formPrevStart = $('#time').value; });
$('#time').addEventListener('change', () => {
  // La hora de fin, por defecto una hora después; si ya había una, se mueve con el inicio
  const s = $('#time').value, en = $('#endTime').value;
  if (s && (!en || toMin(en) <= toMin(s))) $('#endTime').value = hhmm(toMin(s) + (en && formPrevStart && toMin(en) > toMin(formPrevStart) ? toMin(en) - toMin(formPrevStart) : 60));
  else if (s && en && formPrevStart && toMin(en) > toMin(formPrevStart)) $('#endTime').value = hhmm(toMin(en) + toMin(s) - toMin(formPrevStart));
  if (s && formKind === 'tarea') { if (!Number($('#minutes').value)) $('#minutes').value = 60; $('#endTime').value = hhmm(toMin(s) + Number($('#minutes').value)); }
  formPrevStart = s; renderWhen();
});
$('#somedayBtn').addEventListener('click', () => { formSomeday = !formSomeday; renderWhen(); });
$('#tonightBtn').addEventListener('click', () => { formTonight = !formTonight; renderWhen(); });
$('#cdBtn').addEventListener('click', () => { formCd = !formCd; renderWhen(); });
const readTags = () => $('#tags').value.split(/[,\s]+/).map(normTag).filter(Boolean);
$('#endTime').addEventListener('change', renderWhen);
$('#clearTimes').addEventListener('click', () => { $('#time').value = ''; $('#endTime').value = ''; renderWhen(); });
$('#repeat').addEventListener('change', () => {
  if ($('#repeat').value === 'dias' && !formDays.length) formDays = [parseISO($('#date').value || todayISO()).getDay()];
  if ($('#repeat').value === 'mensual') renderMonthDay();
  renderWhen();
});
$('#daysRow').addEventListener('click', e => {
  const b = e.target.closest('[data-day]'); if (!b) return;
  const d = +b.dataset.day; formDays = formDays.includes(d) ? formDays.filter(x => x !== d) : [...formDays, d]; renderWhen();
});
$('#until').addEventListener('change', renderWhen);
let formMonthMode = 'day';
$('#every').addEventListener('input', renderWhen);
$('#loopChips').addEventListener('click', e => { const b = e.target.closest('[data-loop]'); if (b) { formLoop = +b.dataset.loop; renderWhen(); } });
$('#loopN').addEventListener('input', () => { formLoop = Math.max(1, Math.min(400, Math.round(Number($('#loopN').value)) || 7)); renderWhen(); });
$('#loopLast').addEventListener('change', () => { if ($('#loopLast').value > todayISO()) $('#loopLast').value = todayISO(); renderWhen(); });
$('#mMode').addEventListener('click', e => { const b = e.target.closest('[data-mm]'); if (b) { formMonthMode = b.dataset.mm; renderWhen(); } });
$('#clearUntil').addEventListener('click', () => { $('#until').value = ''; renderWhen(); });
$('#title').addEventListener('input', renderDetected);

// --- Partes ---
function renderParts() {
  const done = formParts.filter(p => p.done).length;
  $('#partsCount').textContent = formParts.length ? `· ${done}/${formParts.length} (${Math.round(done / formParts.length * 100)}%)` : '';
  $('#partList').innerHTML = formParts.map((p, i) => `<div class="partrow" data-i="${i}">
    <span class="grip" data-pact="grip" aria-label="Arrastra para cambiar el orden">⋮⋮</span>
    <button type="button" class="box" data-pact="toggle" aria-pressed="${p.done}" aria-label="Hecha">${TICK('var(--accent-ink)')}</button>
    <input class="inp" type="text" value="${esc(p.title)}" data-pact="title" aria-label="Parte">
    <label class="pickbtn"><span>${p.date ? friendlyDate(p.date) : 'Sin fecha'}</span><input type="date" value="${p.date}" data-pact="date" aria-label="Día de la parte"></label>
    <button type="button" class="x" data-pact="del" aria-label="Quitar parte">✕</button></div>`).join('');
  $('#partsHint').hidden = !formParts.length;
  $('#splitDays').innerHTML = dayChips(splitDays, 'data-sday');
  $('#splitFromText').textContent = $('#splitFrom').value ? longDate($('#splitFrom').value) : 'Hoy';
  $('#splitToText').textContent = $('#splitTo').value ? longDate($('#splitTo').value) : 'Una por día';
  renderWhen();
}
$('#splitTo').addEventListener('change', renderParts);
// Al abrir "Repartir", si la tarea tiene fecha (un examen), propone terminar el día antes
$('#splitBox').addEventListener('toggle', () => {
  if (!$('#splitBox').open || $('#splitTo').value || formNoDate || !$('#date').value || $('#date').value <= todayISO()) return;
  $('#splitTo').value = addDays($('#date').value, -1); renderParts();
});
// Arrastrar las partes por el asa para cambiar el orden
let partDrag = null;
$('#partList').addEventListener('pointerdown', e => {
  const g = e.target.closest('[data-pact=grip]'); if (!g) return;
  e.preventDefault(); partDrag = { i: +g.closest('.partrow').dataset.i };
  g.closest('.partrow').classList.add('dragging');
  try { $('#partList').setPointerCapture(e.pointerId); } catch {}
});
$('#partList').addEventListener('pointermove', e => {
  if (!partDrag) return; e.preventDefault();
  const rows = [...$('#partList').querySelectorAll('.partrow')];
  const j = rows.filter((r, k) => k !== partDrag.i && e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2).length;
  if (j !== partDrag.i) { const [it] = formParts.splice(partDrag.i, 1); formParts.splice(j, 0, it); partDrag.i = j; renderParts(); $('#partList').querySelectorAll('.partrow')[j]?.classList.add('dragging'); }
});
const endPartDrag = () => { if (partDrag) { partDrag = null; renderParts(); } };
$('#partList').addEventListener('pointerup', endPartDrag);
$('#partList').addEventListener('pointercancel', endPartDrag);
function addPart(title, date) { formParts.push({ id: (editingId || 'nuevo') + '-' + uid(), title, date: date || '', done: false, isNew: true }); }
$('#partAdd').addEventListener('click', () => {
  const t = $('#partNew').value.trim(); if (!t) return;
  const last = formParts.map(p => p.date).filter(Boolean).sort().pop();
  addPart(t, last ? addDays(last, 1) : ''); $('#partNew').value = ''; renderParts();
});
$('#partNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#partAdd').click(); } });
$('#partList').addEventListener('click', e => {
  const b = e.target.closest('[data-pact]'); if (!b || b.tagName === 'INPUT') return;
  const i = +b.closest('.partrow').dataset.i;
  if (b.dataset.pact === 'toggle') formParts[i].done = !formParts[i].done;
  if (b.dataset.pact === 'del') formParts.splice(i, 1);
  renderParts();
});
$('#partList').addEventListener('input', e => {
  const i = +e.target.closest('.partrow')?.dataset.i;
  if (e.target.dataset.pact === 'title') formParts[i].title = e.target.value;
});
$('#partList').addEventListener('change', e => { if (e.target.dataset.pact === 'date') { formParts[+e.target.closest('.partrow').dataset.i].date = e.target.value; renderParts(); } });
$('#splitDays').addEventListener('click', e => {
  const b = e.target.closest('[data-sday]'); if (!b) return;
  const d = +b.dataset.sday; splitDays = splitDays.includes(d) ? splitDays.filter(x => x !== d) : [...splitDays, d]; renderParts();
});
$('#splitFrom').addEventListener('change', renderParts);
$('#splitGo').addEventListener('click', () => {
  const n = Math.max(1, Math.min(60, Number($('#splitN').value) || 0));
  const base = $('#splitName').value.trim() || $('#title').value.trim() || 'Parte';
  const from = $('#splitFrom').value || todayISO(), to = $('#splitTo').value;
  const ok = d => !splitDays.length || splitDays.includes(parseISO(d).getDay());
  const start = formParts.length;
  if (to && to >= from) {
    // Reparte las n partes de forma pareja entre los días disponibles hasta la fecha límite
    const avail = []; for (let d = from, g = 0; d <= to && g < 800; d = addDays(d, 1), g++) if (ok(d)) avail.push(d);
    if (!avail.length) { $('#splitHint').textContent = 'No hay ningún día elegido entre esas fechas.'; return; }
    for (let i = 0; i < n; i++) addPart(`${base} ${start + i + 1}`, avail[Math.floor(i * avail.length / n)]);
  } else {
    let d = from, made = 0, guard = 0;
    while (made < n && guard++ < 500) { if (ok(d)) { made++; addPart(`${base} ${start + made}`, d); } d = addDays(d, 1); }
  }
  $('#splitBox').open = false; renderParts();
});

function openForm(id, preset) {
  const t = id ? tasks.find(x => x.id === id) : null;
  editingId = t ? t.id : null; formCatTouched = !!t;
  $('#title').value = t ? t.title : '';
  // Una tarea nueva empieza vacía: sin categoría, sin fecha y sin tiempo; solo lleva lo que tú le pongas
  // (o lo que ya indica dónde la creas: el hueco que tocas en la Agenda o la categoría que estás filtrando)
  formCat = t ? (t.cat ?? '') : (preset?.cat || (catFilter && cats.some(c => c.id === catFilter) ? catFilter : ''));
  const inLists = !t && view === 'sinfecha' && !query, lk = inLists ? (listSel || '') : '';
  formNoDate = t ? !t.date : !preset?.date;
  formKind = t ? kindOf(t) : 'tarea';
  formSomeday = false;
  formFlag = t ? !!t.flag : (lk === 'flag' || !!preset?.flag);
  formDone = t ? !!t.done : false;
  formCd = t ? !!t.cd : false;
  formTonight = t ? !!t.tonight : false;
  $('#tags').value = t ? (t.tags || []).join(', ') : lk.startsWith('t:') ? lk.slice(2) : '';
  $('#proj').innerHTML = projOptions(t ? t.project : lk.startsWith('p:') ? lk.slice(2) : (preset?.project || ''));
  $('#born').value = t && t.born ? t.born : '';
  $('#date').value = t ? (t.date || todayISO()) : preset?.date || (view === 'semana' ? (calMode === 'mes' ? agendaSel : calSel) || todayISO() : todayISO());
  $('#time').value = t ? (t.time || '') : (preset?.time || '');
  $('#endTime').value = t ? (t.endTime || '') : (preset?.end || (preset?.time ? hhmm(toMin(preset.time) + 60) : ''));
  $('#loc').value = t ? (t.loc || '') : '';
  $('#prio').value = t ? (t.prio || 'normal') : 'normal';
  [...$('#repeat').options].forEach(o => { o.disabled = false; });
  $('#repeat').value = t ? (isLoop(t) ? 'vuelve' : t.repeat || '') : preset?.loop !== undefined ? 'vuelve' : '';
  formLoop = t && isLoop(t) ? t.loop : preset?.loop ?? 7; $('#loopLast').value = t && isLoop(t) ? loopInfo(t).last : '';
  formDays = t && Array.isArray(t.days) ? [...t.days] : [];
  $('#monthDay').value = '';
  renderMonthDay();
  if (t && t.monthDay) $('#monthDay').value = String(t.monthDay);
  $('#until').value = t ? (t.until || '') : '';
  $('#every').value = t && t.every > 1 ? t.every : 1;
  formMonthMode = t && t.nth ? 'nth' : 'day';
  { const base = parseISO((t && t.date) || todayISO()); $('#nth').value = String(t && t.nth ? t.nth : Math.min(4, Math.ceil(base.getDate() / 7))); $('#nthDay').value = String(t && t.nthDay !== null && t.nthDay !== undefined ? t.nthDay : base.getDay()); }
  $('#minutes').value = t ? (t.minutes || (formKind === 'tarea' && durationMin(t)) || '') : '';
  $('#remind').value = t && t.remind !== null && t.remind !== undefined ? String(t.remind) : '';
  $('#notes').value = t ? (t.notes || '') : '';
  formParts = t ? children(t.id).sort(sortParts).map(c => ({ id: c.id, title: c.title, date: c.date || '', done: !!c.done, time: c.time || '', endTime: c.endTime || '' })) : [];
  formPrevStart = t ? (t.time || '') : '';
  $('#partsField').open = formParts.length > 0;
  $('#splitFrom').value = ''; $('#splitTo').value = ''; $('#splitName').value = ''; $('#splitBox').open = false; $('#partNew').value = '';
  $('#taskSheet').classList.toggle('qmode', !t && preset?.loop === undefined);
  $('#submitBtn').textContent = t ? 'Guardar' : 'Añadir';
  $('#deleteBtn').hidden = !t;
  $('#calRow').hidden = !(t && t.date);
  renderCatChips(); renderParts(); renderDetected();
  // Ubicación, aviso y notas: solo salen en las tareas que ya los tenían, para poder cambiarlos o quitarlos
  $('#loc').hidden = !$('#loc').value; $('#notes').hidden = !$('#notes').value; $('#remindField').hidden = $('#remind').value === '';
  openSheet('#taskSheet');
  if (!t) setTimeout(() => $('#title').focus(), 60);
}
$('#fab').addEventListener('click', () => {
  if (query) return openForm(null);
  if (view === 'habitos') return openHabit(null);
  if (view === 'sinfecha' && listSel === 'compra') { $('#listAddText')?.focus(); return; }
  if (view === 'sinfecha' && listSel === 'vuelven') return newLoop();
  if (view === 'sinfecha' && listSel === 'estudio') return openForm(null, { cat: studyCat()?.id || '' });
  openForm(null);
});
$('#taskSheet').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('#title').value.trim();
  if (!title) { $('#title').focus(); return; }
  const pend = $('#partNew').value.trim(); if (pend) addPart(pend, '');
  const data = {
    title, cat: formCat, date: formNoDate ? '' : ($('#date').value || todayISO()),
    time: $('#time').value, endTime: $('#time').value ? $('#endTime').value : '',
    prio: $('#prio').value, repeat: $('#repeat').value, days: $('#repeat').value === 'dias' ? formDays : [],
    monthDay: $('#repeat').value === 'mensual' && formMonthMode === 'day' ? Number($('#monthDay').value) : null, until: $('#repeat').value ? $('#until').value : '',
    every: $('#repeat').value ? Math.max(1, Number($('#every').value) || 1) : 1,
    nth: $('#repeat').value === 'mensual' && formMonthMode === 'nth' ? Number($('#nth').value) : null,
    nthDay: $('#repeat').value === 'mensual' && formMonthMode === 'nth' ? Number($('#nthDay').value) : null,
    kind: formKind, minutes: formKind === 'tarea' && Number($('#minutes').value) > 0 ? Number($('#minutes').value) : null,
    remind: formNoDate || $('#remind').value === '' ? null : Number($('#remind').value), notes: $('#notes').value.trim(), inbox: false, loc: $('#loc').value.trim(),
    tags: readTags(), someday: formNoDate && formSomeday, tonight: !formNoDate && formTonight,
    flag: formFlag, cd: formCd, project: $('#proj').value, born: formCat === 'cumple' && $('#born').value ? Number($('#born').value) : null,
  };
  if (!editingId) {
    const p = parseQuick(title, cats);
    data.title = p.title;
    if (p.date) { data.date = p.date; formNoDate = false; }
    if (p.time) { data.time = p.time; data.endTime = p.endTime || data.endTime || $('#endTime').value; if (!data.date) data.date = todayISO(); }
    if (p.cat) data.cat = p.cat;
    if (p.prio) data.flag = true;
    if (p.minutes && data.kind === 'tarea' && !data.minutes) data.minutes = p.minutes;
    if (p.tags) data.tags = [...new Set([...data.tags, ...p.tags.map(normTag)])];
    if (p.repeat && !formParts.length) { data.repeat = p.repeat; data.days = p.days || []; data.every = p.every || 1; data.nth = p.nth || null; data.nthDay = p.nthDay ?? null; data.monthDay = null; }
  }
  data.loop = null; data.loopLast = '';
  if (data.repeat === 'vuelve') Object.assign(data, { repeat: '', every: 1, until: '', loop: formLoop, loopLast: $('#loopLast').value });
  if (data.cat === 'cumple' && data.date && !data.repeat && !formParts.length) data.repeat = 'anual';
  if (!data.date) { data.time = ''; data.endTime = ''; data.repeat = ''; }
  if (data.kind === 'tarea' && data.time) data.endTime = hhmm(toMin(data.time) + (data.minutes || durationMin(data) || 60));
  if (data.kind === 'evento' && !data.date) data.date = todayISO();
  if (data.time && !data.endTime) data.endTime = hhmm(toMin(data.time) + 60);
  if (data.kind === 'evento') data.flag = false;
  if (data.repeat === 'dias' && !data.days.length) data.repeat = 'semanal';
  // La semana de referencia (para "una semana sí y otra no") se mantiene si no cambias la repetición
  { const old = editingId && tasks.find(x => x.id === editingId); data.anchor = old && old.anchor && old.repeat === data.repeat && (old.every || 1) === data.every && String(old.days) === String(data.days) ? old.anchor : ''; }
  alignStart(data);
  let t;
  if (editingId) { t = tasks.find(x => x.id === editingId); if (!t) return closeSheets(); Object.assign(t, data); }
  else { t = { id: uid(), done: false, created: Date.now(), ...data }; tasks.push(t); }
  if (t.done && !formDone) setDone(t, false);
  else if (t.done && (t.ptsDay !== doneDayOf(t) || t.doneAt !== doneAtOf(t))) { setDone(t, false); setDone(t, true); }
  else if (!t.done && formDone && !formParts.length) setDone(t, true);
  const isNew = !editingId, back = t.done && isLoop(t) ? loopBack(t) : null;
  store.put(t).catch(writeFailed);
  saveParts(t);
  closeSheets();
  if (isNew) {
    const when = t.date ? `${friendlyDate(t.date).toLowerCase()}${t.time ? ', ' + t.time : ''}` : isLoop(t) ? 'en Listas, Cada cierto tiempo' : 'sin fecha, en Listas';
    showToast(t.done ? `Apuntada como hecha: ${when}` : `Añadida: ${when}`, () => { const gone = [t, ...(back ? [back] : []), ...children(t.id)]; tasks = tasks.filter(x => !gone.includes(x)); gone.forEach(g => store.remove(g.id).catch(writeFailed)); });
  }
  render();
});
// Guarda las partes como tareas propias, ligadas a la tarea principal
function saveParts(parent) {
  const existing = children(parent.id), keep = new Set(formParts.map(p => p.id)), writes = [];
  existing.filter(c => !keep.has(c.id)).forEach(c => { tasks = tasks.filter(x => x.id !== c.id); store.remove(c.id).catch(writeFailed); });
  formParts.forEach((p, i) => {
    let c = tasks.find(x => x.id === p.id);
    const id = p.isNew ? parent.id + '-' + uid() : p.id;
    if (!c) { c = { id, created: Date.now() + i, done: false }; tasks.push(c); }
    const was = !!c.done;
    Object.assign(c, { title: p.title.trim() || `Parte ${i + 1}`, date: p.date, cat: parent.cat, parentId: parent.id, prio: parent.prio, project: parent.project || '', order: i });
    if (!p.date) { c.time = ''; c.endTime = ''; }
    if (p.done !== was) setDone(c, p.done);
    writes.push(c);
  });
  if (writes.length) store.putMany(writes).catch(writeFailed);
}
$('#deleteBtn').addEventListener('click', () => { const id = editingId; closeSheets(); remove(id); });


// ---------- Calendario ----------
$('#calIOS').addEventListener('click', async () => {
  const t = tasks.find(x => x.id === editingId); if (!t || !t.date) return;
  const name = (t.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'tarea') + '.ics';
  const file = new File([toICS(t)], name, { type: 'text/calendar' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('#calGoogle').addEventListener('click', () => { const t = tasks.find(x => x.id === editingId); if (t && t.date) window.open(googleURL(t), '_blank', 'noopener'); });

// ---------- Temporizador de estudio ----------
// El estado se guarda en el dispositivo, así sigue contando aunque cierres la app un rato
const TKEY = 'mis-tareas-timer';
let tm = null, tmTick = null, tmAudio = null, tmLock = null;
const tmSave = () => { try { tm ? localStorage.setItem(TKEY, JSON.stringify(tm)) : localStorage.removeItem(TKEY); } catch {} };
const tmElapsed = () => tm ? Date.now() - tm.start - tm.paused - (tm.pausedAt ? Date.now() - tm.pausedAt : 0) : 0;
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
function beep() {
  try { const o = tmAudio.createOscillator(), g = tmAudio.createGain(); o.frequency.value = 880; g.gain.value = .15; o.connect(g); g.connect(tmAudio.destination); o.start(); o.stop(tmAudio.currentTime + .4); } catch {}
  navigator.vibrate?.([200, 100, 200]);
}
function creditFocus(min) {
  if (!tm || min <= 0) return;
  const t = tasks.find(x => x.id === tm.taskId), d = todayISO();
  tm.total = (tm.total || 0) + min;
  if (t) { t.focus = (t.focus || 0) + min; t.focusLog = { ...(t.focusLog || {}), [d]: (t.focusLog?.[d] || 0) + min }; store.put(t).catch(writeFailed); }
  stats.focus[d] = (stats.focus[d] || 0) + min; store.addFocus(min, d).catch(writeFailed);
}
function openTimer(id) {
  const t = tasks.find(x => x.id === id); if (!t) return;
  closeSheets(true);
  if (!tm || tm.taskId !== id) { if (tm) stopTimer(false); tm = { taskId: id, title: t.title, mode: '25/5', phase: 'idle', round: 1, start: 0, paused: 0, pausedAt: null, total: 0 }; }
  showTimer();
}
function showTimer() {
  $('#timer').hidden = false; drawTimer();
  clearInterval(tmTick); tmTick = setInterval(drawTimer, 500);
}
function lens() { const [f, b] = tm.mode === 'free' ? [0, 0] : tm.mode.split('/').map(Number); return { f: f * 60000, b: (tm.round % 4 === 0 && f === 25 ? 15 : b) * 60000 }; }
function drawTimer() {
  if (!tm) return;
  const L = lens(), el = tmElapsed();
  // Cambios de fase (también los que pasaron con la app cerrada)
  let guard = 0;
  // (espera a que estén cargadas las tareas para no perder los minutos)
  while (loaded && (store.fb || !configured) && tm.mode !== 'free' && !tm.pausedAt && tm.phase !== 'idle' && guard++ < 50) {
    const len = tm.phase === 'focus' ? L.f : lens().b, e = tmElapsed();
    if (e < len) break;
    if (tm.phase === 'focus') { creditFocus(Math.round(len / 60000)); tm.phase = 'break'; }
    else { tm.phase = 'focus'; tm.round++; }
    tm.start = Date.now() - (e - len); tm.paused = 0; tmSave(); beep();
  }
  const running = tm.phase !== 'idle';
  const len = tm.phase === 'break' ? lens().b : L.f;
  $('#timer').classList.toggle('break', tm.phase === 'break');
  $('#timer').classList.toggle('paused', !!tm.pausedAt);
  $('#tmTask').textContent = tm.title;
  $('#tmPhase').textContent = !running ? 'Elige cómo quieres concentrarte' : tm.phase === 'break' ? `Descanso${tm.round % 4 === 0 && tm.mode === '25/5' ? ' largo' : ''}` : tm.mode === 'free' ? 'Concentración libre' : `Concentración · ronda ${tm.round}`;
  $('#tmClock').textContent = !running ? (tm.mode === 'free' ? '00:00' : mmss(L.f)) : tm.mode === 'free' ? mmss(el) : mmss(len - tmElapsed());
  const cur = tm.phase === 'focus' ? Math.floor(tmElapsed() / 60000) : 0;
  const tot = (tm.total || 0) + (tm.mode === 'free' ? Math.floor(el / 60000) : cur);
  const t = tasks.find(x => x.id === tm.taskId);
  $('#tmTotal').textContent = running ? `Hoy en esta tarea: ${fmtDur(tot) || '0 min'} · total ${fmtDur((t?.focus || 0) + (tm.mode === 'free' ? Math.floor(el / 60000) : cur)) || '0 min'}` : (t?.focus ? `Llevas ${fmtDur(t.focus)} en esta tarea. Cada minuto concentrada suma 1 ⭐.` : 'Cada minuto concentrada suma 1 ⭐.');
  document.querySelectorAll('#tmModes [data-tm]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tm === tm.mode));
  $('#tmModes').hidden = running; $('#tmStart').hidden = running; $('#tmRun').hidden = !running; $('#tmDone').hidden = !running;
  $('#tmPause').textContent = tm.pausedAt ? 'Seguir' : 'Pausa';
  $('#tmClose').textContent = running ? 'Seguir en segundo plano' : 'Cerrar';
}
async function wake(on) {
  try { if (on && !tmLock && navigator.wakeLock) tmLock = await navigator.wakeLock.request('screen'); else if (!on && tmLock) { await tmLock.release(); tmLock = null; } } catch { tmLock = null; }
}
function stopTimer(complete) {
  if (!tm) return;
  if (tm.phase === 'focus') {
    const min = Math.floor(tmElapsed() / 60000);
    creditFocus(min);
  }
  const total = tm.total || 0, id = tm.taskId, title = tm.title;
  tm = null; tmSave(); clearInterval(tmTick); wake(false);
  $('#timer').hidden = true;
  if (complete) { const t = tasks.find(x => x.id === id); if (t && !t.done) toggle(id); }
  else if (total) showToast(`⏱ ${fmtDur(total)} en ${title}`);
  render();
}
$('#tmModes').addEventListener('click', e => { const b = e.target.closest('[data-tm]'); if (b && tm) { tm.mode = b.dataset.tm; drawTimer(); } });
$('#tmStart').addEventListener('click', () => {
  try { tmAudio ||= new (window.AudioContext || window.webkitAudioContext)(); tmAudio.resume?.(); } catch {}
  tm.phase = 'focus'; tm.start = Date.now(); tm.paused = 0; tm.pausedAt = null; tmSave(); wake(true); drawTimer();
});
$('#tmPause').addEventListener('click', () => {
  if (tm.pausedAt) { tm.paused += Date.now() - tm.pausedAt; tm.pausedAt = null; wake(true); } else { tm.pausedAt = Date.now(); wake(false); }
  tmSave(); drawTimer();
});
$('#tmStop').addEventListener('click', () => stopTimer(false));
$('#tmDone').addEventListener('click', () => stopTimer(true));
$('#tmClose').addEventListener('click', () => { if (tm && tm.phase === 'idle') tm = null; tmSave(); clearInterval(tmTick); $('#timer').hidden = true; render(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && tm && tm.phase !== 'idle' && !tm.pausedAt) wake(true); });
// Si había un temporizador en marcha, vuelve a aparecer al abrir la app
try { const saved = JSON.parse(localStorage.getItem(TKEY)); if (saved && saved.phase !== 'idle') { tm = saved; setTimeout(showTimer, 0); } } catch {}
const timerBannerHTML = () => tm && tm.phase !== 'idle' && $('#timer').hidden
  ? `<div class="banner"><span>⏱ ${esc(tm.title)} · ${tm.pausedAt ? 'en pausa' : tm.phase === 'break' ? 'descanso' : 'concentrándote'}</span><button class="btn primary small" data-act="timer" data-id="${tm.taskId}">Volver</button></div>` : '';

// ---------- Completar, deshacer y borrar ----------
// Marca una tarea como hecha o pendiente
// Una tarea de un día pasado (p. ej. de ayer, marcada pasada la medianoche) cuenta como hecha en su día.
// Si la hiciste de verdad hoy, muévela antes a hoy.
const doneDayOf = t => t.date && t.date < todayISO() ? t.date : todayISO();
// Cuándo se hizo: ahora si es de hoy; si es de otro día, a la hora en que acaba (o empieza) la tarea, o al final del día
const doneAtOf = t => { const day = doneDayOf(t); if (day === todayISO()) return t.done && t.doneAt && isoDate(new Date(t.doneAt)) === day ? t.doneAt : Date.now(); const hm = t.endTime || t.time; return parseISO(day).getTime() + (hm ? toMin(hm) : 23 * 60 + 59) * 60000; };
// Lo que marcas hoy (aunque fuera de otro día) sigue a la vista en Hoy hasta mañana
const tickedToday = new Set();
function setDone(t, done) {
  if (!!t.done === done) return;
  if (done) tickedToday.add(todayISO() + '|' + t.id); else tickedToday.delete(todayISO() + '|' + t.id);
  const day = doneDayOf(t);
  t.done = done; t.doneAt = done ? doneAtOf(t) : null;
  t.ptsDay = done ? day : ''; // el día en que cuenta como hecha
}
let undoAction = null, toastTimer = null;
function showToast(text, action) {
  undoAction = action || null;
  $('#toastText').textContent = text;
  $('#toastUndo').hidden = !action; $('#toastUndo').textContent = 'Deshacer';
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; undoAction = null; }, 4500);
}
$('#toastUndo').addEventListener('click', () => { const a = undoAction; undoAction = null; $('#toast').hidden = true; a?.(); render(); });
const snapshot = list => list.map(t => structuredClone(t));
function restore(snaps) {
  snaps.forEach(s => {
    const t = tasks.find(x => x.id === s.id);
    if (t) { Object.keys(t).forEach(k => delete t[k]); Object.assign(t, s); } else tasks.push(s);
  });
  store.putMany(snaps).catch(writeFailed);
}
// Al hacer una que vuelve: queda hecha ese día y se pone otra igual, sin fecha, contando desde hoy
function loopBack(t) {
  if (t.nextId && tasks.some(x => x.id === t.nextId)) return null;
  const { id: _i, done, doneAt, spawned, ptsDay, nextId, focusLog, focus, time, endTime, remind, tonight, cd, status, ...rest } = structuredClone(t), day = t.ptsDay || todayISO();
  const nx = { ...rest, id: uid(), done: false, created: Date.now(), date: '', loopId: t.loopId || t.id, loopLog: { ...(t.loopLog || {}), [day]: (Number(t.loopLog?.[day]) || 0) + (Number(t.focusLog?.[day]) || Number(t.minutes) || 0) } };
  t.loopId = nx.loopId; t.nextId = nx.id; tasks.push(nx); store.put(nx).catch(writeFailed);
  return nx;
}
function toggle(id) {
  const t = tasks.find(x => x.id === id); if (!t) return;
  const parent = t.parentId ? tasks.find(x => x.id === t.parentId) : null;
  const before = snapshot([t, ...(parent ? [parent] : [])]);
  const created = [];
  const nowDone = !t.done;
  // La que vuelve al hacerla cuenta en el día en que la haces, aunque tuviera otro puesto
  if (nowDone && isLoop(t) && t.date !== todayISO()) { t.date = todayISO(); t.time = ''; t.endTime = ''; }
  setDone(t, nowDone);
  let msg = nowDone ? `Hecha${t.ptsDay && t.ptsDay !== todayISO() ? ` (${friendlyDate(t.ptsDay).toLowerCase()})` : ''}: ${t.title}` : `Pendiente otra vez: ${t.title}`;
  if (nowDone && isLoop(t)) { const nx = loopBack(t); if (nx) { created.push(nx.id); const i = loopInfo(nx); msg += i.next ? ` · vuelve a tocar hacia el ${parseISO(i.next).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}` : ' · sigue en tu lista'; } }
  else if (!nowDone && isLoop(t) && t.nextId) {
    // Si la desmarcas, la que se había vuelto a poner se quita (si ya la hiciste otra vez, esta deja de volver)
    const nx = tasks.find(x => x.id === t.nextId); t.nextId = '';
    if (nx && !nx.done) { before.push(...snapshot([nx])); tasks = tasks.filter(x => x !== nx); store.remove(nx.id).catch(writeFailed); t.date = ''; } else if (nx) t.loop = null;
  }
  if (nowDone && t.repeat && !t.spawned) {
    t.spawned = true;
    t.streak = (t.streak || 0) + 1; t.best = Math.max(t.best || 0, t.streak);
    t.history = [...(t.history || []), t.ptsDay || todayISO()].slice(-120);
    const nd = nextDate(t);
    if (nd) {
      const { id: _i, done, doneAt, spawned, pts, points, ptsDay, ...rest } = t;
      const next = { ...rest, id: uid(), done: false, created: Date.now(), date: nd };
      tasks.push(next); created.push(next.id); store.put(next).catch(writeFailed);
      msg += `${t.streak >= 2 ? ` · 🔥 ${t.streak}` : ''} · siguiente ${friendlyDate(nd).toLowerCase()}`;
    } else msg += ' · era la última repetición';
  }
  // La tarea principal se completa sola cuando terminas todas sus partes
  if (parent) {
    const pr = progressOf(parent.id);
    if (pr.total && pr.done === pr.total && !parent.done) { setDone(parent, true); store.put(parent).catch(writeFailed); msg = `¡Terminaste ${parent.title}! ${pr.done}/${pr.total}`; }
    else if (!nowDone && parent.done) { setDone(parent, false); store.put(parent).catch(writeFailed); }
    else if (nowDone) msg = `${t.title} · ${pr.done}/${pr.total} de ${parent.title}`;
  }
  store.put(t).catch(writeFailed);
  navigator.vibrate?.(10);
  showToast(msg, () => {
    // Deshacer: vuelve todo como estaba (incluida la siguiente repetición)
    created.forEach(cid => { tasks = tasks.filter(x => x.id !== cid); store.remove(cid).catch(writeFailed); });
    restore(before);
  });
  render();
}
// Si se repite, pregunta: solo esta (pasa a la siguiente fecha) o todas (se borra la serie)
let repDelId = null;
function remove(id, all) {
  const t = tasks.find(x => x.id === id); if (!t) return;
  if (!all && t.repeat && !t.done && t.date) {
    const nd = nextDate(t);
    if (nd) {
      repDelId = id; render();
      $('#repDelTxt').textContent = `“${t.title}” · ${repeatLabel(t)}. Si borras solo esta, la siguiente es ${friendlyDate(nd).toLowerCase()}.`;
      $('#repDelOne').textContent = `Borrar solo la de ${friendlyDate(t.date).toLowerCase()}`;
      openSheet('#repDelSheet'); return;
    }
  }
  const gone = [t, ...children(t.id)];
  tasks = tasks.filter(x => !gone.includes(x));
  gone.forEach(g => store.remove(g.id).catch(writeFailed));
  const snaps = snapshot(gone), tid = toTrash('task', t.title, snaps);
  showToast(gone.length > 1 ? `Borrada: ${t.title} y sus ${gone.length - 1} partes` : `Borrada: ${t.title}`, () => { restore(snaps); dropRow('trash', tid); });
  render();
}
function skipOccurrence(t) {
  const nd = nextDate(t); if (!nd) { remove(t.id, true); return; }
  const snaps = snapshot([t]), was = t.date;
  t.date = nd; t.inbox = false; t.someday = false; store.put(t).catch(writeFailed);
  showToast(`Quitada la de ${friendlyDate(was).toLowerCase()} · la siguiente es ${friendlyDate(nd).toLowerCase()}`, () => { restore(snaps); store.put(tasks.find(x => x.id === t.id)).catch(writeFailed); });
  render();
}
$('#repDelOne').addEventListener('click', () => { const t = tasks.find(x => x.id === repDelId); closeSheets(); if (t) skipOccurrence(t); });
$('#repDelAll').addEventListener('click', () => { const id = repDelId; closeSheets(); remove(id, true); });
let clearArmed = null;
$('#clearDone').addEventListener('click', () => {
  const done = tasks.filter(x => x.done && !x.parentId);
  if (!done.length) return;
  if (!clearArmed) { $('#clearDone').textContent = `Toca otra vez para borrar ${done.length}`; clearArmed = setTimeout(() => { clearArmed = null; render(); }, 4000); return; }
  clearTimeout(clearArmed); clearArmed = null;
  const gone = done.flatMap(t => [t, ...children(t.id)]);
  tasks = tasks.filter(x => !gone.includes(x));
  gone.forEach(t => store.remove(t.id).catch(writeFailed));
  const snaps = snapshot(gone), tid = toTrash('task', `${done.length} tarea${done.length === 1 ? '' : 's'} hecha${done.length === 1 ? '' : 's'}`, snaps);
  showToast(`${done.length} borrada${done.length === 1 ? '' : 's'}`, () => { restore(snaps); dropRow('trash', tid); });
  render();
});

// ---------- Deslizar para completar / borrar ----------
let swipe = null, suppressClick = false;
const SW_MAX = 120, SW_GO = 90;
$('#list').addEventListener('pointerdown', e => {
  const li = e.target.closest('li.task'); if (!li || !li.dataset.id || e.button > 0) return;
  swipe = { li, row: li.querySelector('.row'), x: e.clientX, y: e.clientY, dx: 0, active: false, id: li.dataset.id };
});
$('#list').addEventListener('pointermove', e => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (!swipe.active) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe = null; return; }
    if (Math.abs(dx) < 12) return;
    swipe.active = true; swipe.li.classList.remove('snap');
    try { swipe.li.setPointerCapture(e.pointerId); } catch {}
  }
  swipe.dx = Math.max(-SW_MAX, Math.min(SW_MAX, dx));
  swipe.row.style.transform = `translateX(${swipe.dx}px)`;
  swipe.li.classList.toggle('sw-right', swipe.dx > 0);
  swipe.li.classList.toggle('sw-left', swipe.dx < 0);
});
const endSwipe = () => {
  if (!swipe) return;
  const s = swipe; swipe = null;
  if (!s.active) return;
  suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
  try { localStorage.setItem('tip-swipe', '1'); } catch {}
  s.li.classList.add('snap');
  if (s.dx >= SW_GO) { s.row.style.transform = 'translateX(100%)'; setTimeout(() => toggle(s.id), 160); }
  else if (s.dx <= -SW_GO) { s.row.style.transform = 'translateX(-100%)'; setTimeout(() => remove(s.id), 160); }
  else { s.row.style.transform = ''; setTimeout(() => s.li.classList.remove('sw-right', 'sw-left'), 200); }
};
$('#list').addEventListener('pointerup', endSwipe);
$('#list').addEventListener('pointercancel', endSwipe);

// ---------- Buscar ----------
$('#searchBtn').addEventListener('click', () => {
  const on = $('#searchBar').hidden;
  $('#searchBar').hidden = !on; $('#searchBtn').setAttribute('aria-pressed', on);
  if (on) $('#searchInput').focus(); else { $('#searchInput').value = ''; query = ''; render(); }
});
$('#searchInput').addEventListener('input', () => { query = $('#searchInput').value.trim(); render(); });
const matches = (t, q) => q.startsWith('@') ? (t.tags || []).some(g => g.startsWith(normTag(q))) : fold([t.title, t.notes, ...(t.tags || [])].join(' ')).includes(fold(q));

// ---------- Copias ----------
// Copia completa: tareas, hábitos, categorías y plantillas.
// En el iPhone se abre el menú Compartir: elige "Guardar en Archivos" o Google Drive.
async function exportBackup(full) {
  const name = `mis-tareas-copia${full ? '-completa' : ''}-${todayISO()}.json`;
  const data = { app: 'mis-tareas', version: 2, exported: new Date().toISOString(),
    tasks: tasks.map(t => ({ id: t.id, ...clean(t) })), habits, cats, stats, templates, books: shelf.books.items, movies: shelf.movies.items, projects, shop, notes, goals, wraps };
  if (full) {
    const ids = [...new Set([...notes.flatMap(n => n.photos), ...tasks.flatMap(t => t.photos || [])])];
    data.files = {}; for (const id of ids) { const d = await getFile(id); if (d) data.files[id] = d; }
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const done = () => { try { localStorage.setItem('last-backup', String(Date.now())); } catch {} render(); };
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Copia de Mis Tareas' }); done(); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000); done();
}
$('#exportBtn')?.addEventListener('click', () => exportBackup());
// Recordatorio semanal de copia
function backupBannerHTML() {
  if (!tasks.length) return '';
  let last = 0; try { last = Number(localStorage.getItem('last-backup')) || 0; } catch {}
  if (!last) { try { localStorage.setItem('last-backup', String(Date.now())); } catch {} return ''; } // empieza a contar desde hoy
  const days = Math.floor((Date.now() - last) / 864e5);
  return days >= 7 ? `<div class="banner"><span>Hace ${days} días de tu última copia de seguridad</span><button class="btn primary small" data-act="backup">Guardar</button></div>` : '';
}
$('#importBtn')?.addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) importJSONText(await f.text(), $('#importInfo')); });
async function importJSONText(text, info = $('#ioInfo') || $('#importInfo')) {
  try {
    const data = JSON.parse(text);
    // Copia completa de la app
    if (data && data.app === 'mis-tareas' && Array.isArray(data.tasks)) {
      const list = data.tasks.filter(x => x && x.title).map(x => ({ ...x, id: String(x.id || uid()).replace(/[^\w.~:@+-]/g, '_') }));
      list.forEach(x => { const i = tasks.findIndex(t => t.id === x.id); if (i >= 0) tasks[i] = x; else tasks.push(x); });
      await store.putMany(list);
      (data.habits || []).forEach(h => { if (!h?.id) return; const c = { id: h.id, ...cleanHabit(h) }; const i = habits.findIndex(x => x.id === c.id); if (i >= 0) habits[i] = c; else habits.push(c); store.putHabit(c).catch(writeFailed); });
      if (Array.isArray(data.cats) && data.cats.length) await store.saveCats(data.cats).catch(writeFailed);
      if (Array.isArray(data.templates)) { templates = normTemplates(data.templates); store.saveTemplates().catch(writeFailed); }
      let nShelf = 0;
      for (const k in SHELF) (data[k] || []).forEach(b => { if (!b?.id || !b.title) return; nShelf++; saveItem(k, { id: String(b.id).replace(/[^\w.~:@+-]/g, '_'), ...cleanItem(k, b) }); });
      for (const k in ROWS) (Array.isArray(data[k]) ? data[k] : []).forEach(r => { if (r?.id) saveRow(k, { ...r, id: String(r.id).replace(/[^\w.~:@+-]/g, '_') }); });
      if (data.files && typeof data.files === 'object') for (const [fid, d] of Object.entries(data.files)) if (/^f[\w-]+$/.test(fid) && typeof d === 'string' && d.startsWith('data:image/')) await putFileAt(fid, d).catch(() => {});
      info.textContent = list.length || (data.habits || []).length || !nShelf ? `Copia restaurada: ${list.length} tareas y ${(data.habits || []).length} hábitos${nShelf ? `, y ${nShelf} libros y películas` : ''}. Los puntos no se tocan para no sumarlos dos veces.` : `Listo: ${(data.books || []).length} libros y ${(data.movies || []).length} películas añadidos.`;
      render(); return;
    }
    // Un archivo de hábitos o rutinas: {"habits":[…]}
    if (data && !Array.isArray(data) && Array.isArray(data.habits)) {
      const base = Date.now(), list = data.habits.filter(h => h && h.name && (habits.some(x => x.id === h.id) || !habits.some(x => fold(x.name) === fold(h.name)))).map((h, i) => ({ id: String(h.id || 'h' + uid()).replace(/[^\w.~:@+-]/g, '_'), ...cleanHabit({ ...h, order: h.order || base + i }) }));
      list.forEach(h => { const i = habits.findIndex(x => x.id === h.id); if (i >= 0) habits[i] = h; else habits.push(h); store.putHabit(h).catch(writeFailed); });
      const skipped = data.habits.length - list.length;
      info.textContent = `Listo: ${list.length} ${list.length === 1 ? 'hábito importado' : 'hábitos o rutinas importados'}${skipped ? ` (${skipped} ya los tenías)` : ''}. Míralos en la pestaña Hábitos.`;
      render(); return;
    }
    if (!Array.isArray(data)) throw 0;
    const list = data.filter(x => x && x.title).map(x => ({ ...x, id: String(x.id || uid()).replace(/[^\w.~:@+-]/g, '_') }));
    list.forEach(x => migrated.delete(x.id));
    info.textContent = `Importando ${list.length} tareas…`;
    list.forEach(x => { const i = tasks.findIndex(t => t.id === x.id); if (i >= 0) tasks[i] = x; else tasks.push(x); });
    migrate();
    await store.putMany(list.map(x => tasks.find(t => t.id === x.id)));
    info.textContent = `Listo: ${list.length} tareas importadas.`;
    render();
  } catch { info.textContent = 'Ese archivo no es una copia de Mis Tareas.'; }
}

// ---------- Hábitos ----------
// --- Rutina de sueño: se apunta cada mañana; la noche cuenta en el día en que te levantas ---
function saveSleep(id, bed, wake) {
  const h = habits.find(x => x.id === id); if (!h || !bed || !wake) return;
  const d = todayISO(), prev = h.log[d], r = judgeSleep(h, d, bed, wake), next = r.ok ? 1 : -1;
  h.log[d] = next; h.nights[d] = { bed, wake }; sleepEdit = null;
  store.setSleep(h, d, next, { bed, wake }).catch(writeFailed);
  const s = habitStreak(h);
  showToast(r.ok ? `Rutina de sueño cumplida · ${fmtDur(r.slept)}${s >= 2 ? ` · 🔥 ${s} noches` : ''}` : `Esta noche no: ${r.fails.join(', ')}`);
  render();
}
function clearSleep(id) {
  const h = habits.find(x => x.id === id); if (!h) return;
  const d = todayISO();
  delete h.log[d]; delete h.nights[d]; store.setSleep(h, d, null).catch(writeFailed); render();
}
const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
const SLIDERS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h12.5M20.5 6H21M3 12h3.5M11.5 12H21M3 18h9.5M17.5 18H21"/><circle cx="18" cy="6" r="2.5"/><circle cx="9" cy="12" r="2.5"/><circle cx="15" cy="18" r="2.5"/></svg>';
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const trashBtn = t => `<button class="sqbtn danger" type="button" data-dact="del" data-id="${t.id}" aria-label="Borrar ${esc(t.title)}" title="Borrar">${TRASH}</button>`;
// Al lado de cada tarea: editar y el menú de más cosas
// Concentrarme: a un toque desde la propia fila
const focusBtn = (id, a = 'act') => { const t = tasks.find(x => x.id === id); return t && on('temporizador') && !t.done && kindOf(t) !== 'evento' && !children(id).length ? `<button type="button" class="tbtn2 tfoc" data-${a}="timer" data-id="${id}" aria-label="Concentrarme en ${esc(t.title)}" title="Concentrarme">${icon('timer')}</button>` : ''; };
const rowActs = (id, title) => `<span class="tacts">${focusBtn(id)}<button type="button" class="tbtn2" data-act="tedit" data-id="${id}" aria-label="Editar ${esc(title)}" title="Editar">${SLIDERS}</button><button type="button" class="tbtn2" data-act="tmenu" data-id="${id}" aria-label="Más cosas de ${esc(title)}">${DOTS}</button></span>`;
// Iconos de línea del menú Más (todos del mismo tamaño y grosor)
const CTXI = Object.fromEntries(Object.entries({
  play: '<path d="M8 5.5v13l10.5-6.5z"/>', pause: '<path d="M9 5v14M15 5v14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
  photo: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
  draw: '<path d="M4 18c3-6 5.5-9 7.5-9 2.5 0 .5 6 3 6 1.5 0 3-2 5.5-5"/>',
  move: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 13h6M12.5 10.5L15 13l-2.5 2.5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l2.8-2.8a4.5 4.5 0 0 0-6.4-6.4L11.5 6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-2.8 2.8a4.5 4.5 0 0 0 6.4 6.4l1.3-1.2"/>',
}).map(([k, d]) => [k, `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`]));
const PENCIL_OLD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
// Editar siempre con el mismo icono (los deslizadores), como en las tareas
const PENCIL = SLIDERS;
const editBtn = (act, label, id = '', open = false) => `<button class="iconbtn${open ? ' on' : ''}" data-act="${act}"${id ? ` data-id="${id}"` : ''} aria-label="${label}" aria-pressed="${open}">${PENCIL}</button>`;
let sleepEdit = null;
// Rutina de sueño en Progreso: solo estadísticas; con el lápiz cambias la noche de hoy
const hm2 = m => m == null ? '—' : `${Math.floor(m / 60)}h${pad(m % 60)}m`;
// El gráfico del sueño empieza mostrando lo último; al deslizar, la media es la de las noches que se ven
let sFromRight = 0; // se mantiene dónde lo dejaste al volver a pintar
let wFromRight = 0;
function fitSleepCharts() {
  document.querySelectorAll('#list .sscroll').forEach(sc => { sc.scrollLeft = sc.scrollWidth - sc.clientWidth - sFromRight; sleepMedia(sc); });
  document.querySelectorAll('#list .wkscroll').forEach(sc => {
    sc.style.scrollSnapType = 'none';
    if (sc.dataset.ym && sc.dataset.ym !== lastWkYm) { lastWkYm = sc.dataset.ym; const k = sc.children[+sc.dataset.start || 0]; sc.scrollLeft = k ? k.offsetLeft - sc.children[0].offsetLeft : 0; wFromRight = sc.scrollWidth - sc.clientWidth - sc.scrollLeft; }
    else sc.scrollLeft = sc.scrollWidth - sc.clientWidth - wFromRight;
    sc.style.scrollSnapType = ''; });
}
function sleepMedia(sc) {
  const a = sc.scrollLeft - 6, b = sc.scrollLeft + sc.clientWidth + 6;
  const v = [...sc.querySelectorAll('circle[data-m]')].filter(c => { const x = +c.getAttribute('cx'); return x >= a && x <= b; }).map(c => +c.dataset.m);
  const out = sc.closest('.summary')?.querySelector('[data-smedia]');
  if (out && v.length) out.textContent = hm2(Math.round(v.reduce((t, x) => t + x, 0) / v.length));
}
$('#list').addEventListener('toggle', e => { const r = e.target.dataset?.r; if (r && e.target.classList.contains('rsteps')) { try { localStorage.setItem('rt-' + r, e.target.open ? '1' : '0'); } catch {} const sm = e.target.querySelector('summary'); if (sm) sm.textContent = e.target.open ? 'Ocultar pasos' : `Ver los ${e.target.querySelectorAll('li').length} pasos`; } }, true);
$('#list').addEventListener('scroll', e => { if (e.target.classList?.contains('wkscroll')) wFromRight = e.target.scrollWidth - e.target.clientWidth - e.target.scrollLeft; }, true);
$('#list').addEventListener('scroll', e => { const sc = e.target; if (!sc.classList?.contains('sscroll')) return; sFromRight = sc.scrollWidth - sc.clientWidth - sc.scrollLeft; sleepMedia(sc); }, true);
function sleepProgHTML(h) {
  const d = todayISO(), n = h.nights[d], s = habitStreak(h), b = habitBest(h);
  const r = n ? judgeSleep(h, d, n.bed, n.wake) : null, open = sleepEdit === h.id;
  // Desde la primera noche apuntada (como poco 2 semanas, como mucho un año); se desliza hacia atrás
  const first = Object.keys(h.nights).sort()[0] || d;
  let n0 = Math.round((parseISO(d) - parseISO(first)) / 864e5); n0 = Math.max(13, Math.min(365, n0));
  const days = [...Array(n0 + 1)].map((_, i) => addDays(d, i - n0));
  const nights = days.map(x => { const v = h.nights[x]; return v ? { d: x, ...v, ...judgeSleep(h, x, v.bed, v.wake) } : { d: x }; });
  const logged = nights.filter(x => x.bed), min = h.hours * 60;
  let body = '';
  if (logged.length) {
    const last14 = logged.filter(x => x.d > addDays(d, -14)), avg = l => l.length ? Math.round(l.reduce((t, x) => t + x.slept, 0) / l.length) : null;
    // Gráfico: un punto por noche (verde si llegaste a tu mínimo, rojo si no), unidos en orden
    const STEP = 22, PADL = 12, H = 160, T = 10, B = 34, W = PADL * 2 + (days.length - 1) * STEP;
    const lo = Math.floor(Math.min(min - 60, ...logged.map(x => x.slept)) / 60) * 60, hi = Math.ceil(Math.max(min + 60, ...logged.map(x => x.slept)) / 60) * 60;
    const X = k => PADL + k * STEP, Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const pts = nights.map((x, k) => x.bed ? { x: X(k), y: Y(x.slept), x0: x } : null).filter(Boolean);
    let grid = '', axis = '';
    for (let v = lo; v <= hi; v += 60) { grid += `<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="sg"/>`; axis += `<text x="26" y="${Y(v) + 3.5}" text-anchor="end" class="st">${v / 60}h</text>`; }
    const labels = nights.map((x, k) => { const dt = parseISO(x.d), day = dt.getDate(); return `<text x="${X(k)}" y="${H - 20}" text-anchor="middle" class="st${x.d === d ? ' today' : ''}">${DAY_LETTER[dt.getDay()]}</text><text x="${X(k)}" y="${H - 6}" text-anchor="middle" class="st sm${x.d === d ? ' today' : ''}">${day === 1 ? MONTHS_SHORT[dt.getMonth()].toLowerCase() : day}</text>`; }).join('');
    body = `<p class="smedia">Media: <b data-smedia>${hm2(avg(last14) ?? avg(logged))}</b></p>
      <div class="swrap"><svg class="saxis" width="30" height="${H}" viewBox="0 0 30 ${H}" aria-hidden="true">${axis}</svg>
      <div class="sscroll"><svg class="schart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Horas dormidas cada noche">${grid}
        <line x1="0" x2="${W}" y1="${Y(min)}" y2="${Y(min)}" class="smin"/>
        ${pts.length > 1 ? `<polyline points="${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')}" class="sl"/>` : ''}
        ${pts.map(q => `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="4.5" class="${q.x0.slept >= min ? 'ok' : 'bad'}" data-m="${q.x0.slept}"><title>${q.x0.bed}–${q.x0.wake} · ${fmtDur(q.x0.slept)}</title></circle>`).join('')}
        ${labels}</svg></div></div>`;
  } else body = '<p class="hint">Todavía no has apuntado ninguna noche. Se apunta cada mañana en Hoy.</p>';
  return `<section class="summary"><div class="rato-head"><div class="ttl"><h2>🌙 ${esc(h.name)}</h2>${editBtn('sledit', 'Cambiar la noche de hoy', h.id, open)}</div><span class="hint">${s ? `🔥 ${s}` : ''}${b > s ? ` · récord ${b}` : ''}</span></div>
    ${open ? `<div class="editbox"><span class="label">Hoy</span><div class="sleeplog" data-sid="${h.id}">
        <label class="pickbtn tbtn"><span class="label">Anoche me acosté</span><span>${n ? n.bed : h.bed}</span><input type="time" data-sl="bed" value="${n ? n.bed : h.bed}" aria-label="Hora a la que te acostaste"></label>
        <label class="pickbtn tbtn"><span class="label">Hoy me levanté</span><span>${n ? n.wake : wakeTarget(h, d)}</span><input type="time" data-sl="wake" value="${n ? n.wake : wakeTarget(h, d)}" aria-label="Hora a la que te levantaste"></label>
        <button class="btn primary" data-act="slsave" data-id="${h.id}">Guardar</button></div>
      ${r ? `<div class="sleepres ${r.ok ? 'ok' : 'bad'}">${r.ok ? `✓ Cumplida · dormiste ${fmtDur(r.slept)}` : `✗ ${cap(r.fails.join(', '))}`} <button class="btn ghost small" data-act="slclear" data-id="${h.id}">Borrar</button></div>` : ''}</div>` : ''}
    ${body}</section>`;
}
// --- Rutinas: pasos con hora que se marcan cada día ---
// Cada paso vale los minutos hasta el siguiente (máx. 60); el último, 10
// La hora de los pasos es opcional: si ninguno la tiene, la rutina es de «a cualquier hora»
const stepTimes = h => h.steps.filter(s => s.time).map(s => s.time);
const rtFree = h => !stepTimes(h).length;
const stepsToday = h => h.stepsDone[todayISO()] || [];
function toggleStep(hid, sid) {
  const h = habits.find(x => x.id === hid); if (!h) return;
  const d = todayISO(), done = new Set(stepsToday(h)), i = h.steps.findIndex(s => s.id === sid); if (i < 0) return;
  const was = done.has(sid);
  was ? done.delete(sid) : done.add(sid);
  const ids = h.steps.map(s => s.id).filter(x => done.has(x)), all = ids.length === h.steps.length;
  const prevAll = h.log[d] === 1;
  h.stepsDone[d] = ids; if (all) h.log[d] = 1; else delete h.log[d];
  store.setRoutineDay(h, d, ids, all ? 1 : null).catch(writeFailed);
  if (!was) {
    navigator.vibrate?.(10);
    const s = habitStreak(h);
    showToast(all && !prevAll ? `¡${h.name} completa! · ${ids.length}/${h.steps.length}${s >= 2 ? ` · 🔥 ${s} días` : ''}` : `${h.steps[i].text} · ${ids.length}/${h.steps.length}`, () => toggleStep(hid, sid));
  }
  render();
}
// Los pasos de una rutina, cada uno con sus botones (en Hoy, en Hábitos y en la ficha)
function stepRows(h, a = 'act') {
  const done = new Set(stepsToday(h)), now = toMin(nowHM()), at = (k, st) => `data-${a}="${k}" data-id="${h.id}" data-step="${st.id}"`;
  return `<div class="xsub">${h.steps.map((st, i) => { const nx = h.steps[i + 1], ok = done.has(st.id), cur = !ok && !!st.time && toMin(st.time) <= now && (!nx?.time || now < toMin(nx.time)), n = esc(st.text);
    return `<div class="xrow sub rst${ok ? ' done' : ''}${cur ? ' cur' : ''}"><button class="ck${ok ? ' on' : ''}" style="--c:var(--accent)" ${at('rstep', st)} aria-pressed="${ok}" aria-label="${ok ? 'Marcar como pendiente' : 'Completar'}: ${n}">${TICK('var(--surface)')}</button><span class="xb" ${at('rstep', st)}><b>${st.time ? `<span class="tm">${st.time}</span>` : ''}${n}</b></span><span class="tacts"><button type="button" class="tbtn2" ${at('stepedit', st)} aria-label="Editar ${n}" title="Editar">${SLIDERS}</button><button type="button" class="tbtn2" ${at('stepmenu', st)} aria-label="Más cosas de ${n}">${DOTS}</button></span></div>`; }).join('')}
    <div class="rt-foot"><button type="button" data-${a}="stepedit" data-id="${h.id}" data-step="">+ Paso</button><button type="button" data-${a}="hedit" data-id="${h.id}">Editar rutina</button></div></div>`;
}
// Cambia los pasos y rehace lo de hoy (si con los que quedan está todo hecho, el día cuenta)
function saveSteps(h, steps) {
  const d = todayISO(), ids = new Set(steps.map(s => s.id)); h.steps = steps.sort(byStep);
  if (h.stepsDone[d]) { h.stepsDone[d] = h.stepsDone[d].filter(x => ids.has(x)); if (h.stepsDone[d].length === steps.length) h.log[d] = 1; else delete h.log[d]; }
  store.putHabit(h).catch(writeFailed); render();
}
function delStep(h, sid) {
  if (h.steps.length < 2) { showToast('Es el único paso: para quitarlo, borra la rutina'); return; }
  const before = structuredClone(h), st = h.steps.find(s => s.id === sid); saveSteps(h, h.steps.filter(s => s.id !== sid));
  showToast(`Borrado: ${st.text}`, () => { Object.assign(h, before); if (before.log[todayISO()] === undefined) delete h.log[todayISO()]; store.putHabit(h).catch(writeFailed); });
}
let stepEd = null;
function openStep(hid, sid) {
  const h = habits.find(x => x.id === hid), st = h?.steps.find(s => s.id === sid); if (!h) return;
  stepEd = [hid, st ? sid : '']; $('#stepTitle').textContent = st ? 'Editar paso' : 'Nuevo paso'; $('#stepText').value = st ? st.text : '';
  $('#stepTime').value = st ? st.time : stepTimes(h).pop() || ''; stepTimeTxt(); $('#stepDel').hidden = !st; openSheet('#stepSheet');
}
const stepTimeTxt = () => { const v = $('#stepTime').value; $('#stepTimeText').textContent = v || 'Sin hora'; $('#stepNoTime').hidden = !v; };
$('#stepTime').addEventListener('change', stepTimeTxt);
$('#stepNoTime').addEventListener('click', () => { $('#stepTime').value = ''; stepTimeTxt(); });
$('#stepSheet').addEventListener('submit', e => {
  e.preventDefault(); const h = habits.find(x => x.id === stepEd?.[0]), text = $('#stepText').value.trim(), time = $('#stepTime').value; if (!h) return closeSheets(); if (!text) { $('#stepText').focus(); return; }
  closeSheets(); saveSteps(h, stepEd[1] ? h.steps.map(s => s.id === stepEd[1] ? { ...s, text, time } : s) : [...h.steps, { id: uid(), text, time }]);
});
$('#stepDel').addEventListener('click', () => { const h = habits.find(x => x.id === stepEd?.[0]); closeSheets(); if (h) delStep(h, stepEd[1]); });
const rtOpen = id => { try { return localStorage.getItem('rt-' + id) === '1'; } catch { return false; } };
let habOrdering = false;
const habGroup = h => h.kind === 'build' ? 'b:' + h.freq : h.kind;
const moveBtns = h => `<span class="hmove"><button type="button" class="iconbtn sm" data-act="hmove" data-id="${h.id}" data-dir="-1" aria-label="Subir ${esc(h.name)}">↑</button><button type="button" class="iconbtn sm" data-act="hmove" data-id="${h.id}" data-dir="1" aria-label="Bajar ${esc(h.name)}">↓</button></span>`;
function moveHabit(id, dir) {
  const h = habits.find(x => x.id === id); if (!h) return;
  const group = sortedHabits().filter(x => habGroup(x) === habGroup(h)), i = group.indexOf(h), j = i + dir;
  if (j < 0 || j >= group.length) return;
  [group[i], group[j]] = [group[j], group[i]];
  // Reparte los números de orden del grupo en el nuevo orden y guarda los que cambian
  const slots = group.map(x => x.order).sort((p, q) => p - q);
  group.forEach((x, k) => { const o = slots[k] === slots[k - 1] ? slots[k - 1] + 1 : slots[k]; slots[k] = o; if (x.order !== o) { x.order = o; store.putHabit(x).catch(writeFailed); } });
  render();
}
function routineRowHTML(h) {
  const today = todayISO(), done = new Set(stepsToday(h)), s = habitStreak(h), b = habitBest(h), now = toMin(nowHM());
  const on = applies(h, today);
  const daysTxt = h.days?.length && h.days.length < 7 ? DAY_ORDER.filter(d => h.days.includes(d)).map(d => DAY_LETTER[d]).join(' ') : 'Todos los días';
  return `<div class="hab routine" style="--c:var(--accent)">
    <div class="hb"><div class="n">${habOrdering ? esc(h.name) + moveBtns(h) : `<button class="hname" data-act="hedit" data-id="${h.id}" aria-label="Editar ${esc(h.name)}">${esc(h.name)} <span class="m">${done.size} de ${h.steps.length}</span></button>`}</div>
      <div class="m">${daysTxt} · ${rtFree(h) ? 'A cualquier hora' : `${stepTimes(h)[0]}–${stepTimes(h).pop()}`} · ${s ? `🔥 ${s} ${s === 1 ? 'día' : 'días'}` : 'Sin racha todavía'}${b > s ? ` · récord ${b}` : ''}</div>
      ${on ? `<details class="rsteps" data-r="${h.id}"${rtOpen(h.id) ? ' open' : ''}><summary>${rtOpen(h.id) ? 'Ocultar pasos' : `Ver los ${h.steps.length} pasos`}</summary>${stepRows(h)}</details>` : '<p class="hint">Hoy no toca.</p>'}
    </div></div>`;
}
// Mientras miras Hoy, se actualiza cada minuto
setInterval(() => {
  if (view === 'hoy' && !query && !document.querySelector('.sheet.show') && $('#timer').hidden && !document.activeElement?.matches?.('input, textarea')) {
    const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y;
  }
}, 60000);
const SLEEP_DEFAULT = { name: 'Rutina de sueño', kind: 'sleep', minutes: 20, bed: '23:30', wakeWk: '07:15', wakeWe: '08:15', hours: 7.5, tol: 15 };
const habitDoneToday = h => h.kind === 'routine' ? (h.log[todayISO()] === 1 || !applies(h, todayISO())) : (h.kind === 'quit' || h.kind === 'sleep') ? h.log[todayISO()] !== undefined
  : PERIODIC.includes(h.freq) ? (habitOK(h, todayISO()) || periodCount(h, periodStart(h, todayISO())) >= h.target) : habitOK(h, todayISO());
// Un hábito con hora sale en Hoy y en la Agenda: cada día si es diario; si es semanal, solo sus días
// Los días que le tocan a un hábito: semanal con días elegidos, o mensual con días del mes (el 31 cuenta como el último en meses cortos)
const mdayOf = d => { const x = parseISO(d), last = dim(x.getFullYear(), x.getMonth()); return x.getDate() === last ? [x.getDate(), ...Array.from({ length: 31 - last }, (_, i) => last + i + 1)] : [x.getDate()]; };
const habitDue = (h, d) => h.kind !== 'build' ? true : h.freq === 'weekly' && h.days?.length ? h.days.includes(parseISO(d).getDay()) : h.freq === 'monthly' && h.mdays?.length ? mdayOf(d).some(n => h.mdays.includes(n)) : true;
const habitAt = (h, d) => h.kind === 'build' && !!h.time && (h.freq === 'daily' || ((h.freq === 'weekly' && !!h.days?.length) || (h.freq === 'monthly' && !!h.mdays?.length)) && habitDue(h, d));
const habDays = h => h.freq === 'monthly' && h.mdays?.length ? 'día' + (h.mdays.length > 1 ? 's ' : ' ') + h.mdays.join(', ') : h.days?.length ? DAY_ORDER.filter(d => h.days.includes(d)).map(d => DAY_LETTER[d]).join(' ') : '';
const sortedHabits = () => [...habits].sort((a, b) => a.order - b.order);
function setHabit(id, val) {
  const h = habits.find(x => x.id === id); if (!h) return;
  const d = todayISO(), prev = h.log[d], next = prev === val ? null : val;
  if (next === null) delete h.log[d]; else h.log[d] = next;
  store.setHabitDay(h, d, next).catch(writeFailed);
  if (next === 1) {
    navigator.vibrate?.(10);
    const s = habitStreak(h);
    showToast(`Hecho: ${h.name}${s >= 2 ? ` · 🔥 ${s} ${PUNIT[h.freq]?.[1] || 'días'}` : ''}`, () => setHabit(id, 1));
  }
  render();
}
function dotsHTML(h) {
  const mon = mondayOf(todayISO()), today = todayISO();
  // Si solo le tocan algunos días, salen solo esos, cada uno en su sitio de la semana
  const list = DAY_ORDER.map((wd, i) => [wd, addDays(mon, i), i + 1]).filter(([, d]) => h.freq !== 'weekly' || habitDue(h, d));
  return `<div class="dots wk">${list.map(([wd, d, col]) => { const v = h.log[d]; return `<i style="grid-column:${col}" class="${v === 1 ? 'on' : v === -1 ? 'bad' : d > today ? 'off' : d < today ? 'past' : ''}">${DAY_LETTER[wd]}</i>`; }).join('')}</div>`;
}
// Mensual en días concretos: los días de este mes que le tocan
function mdotsHTML(h) {
  const today = todayISO(), m1 = today.slice(0, 8), x = parseISO(today), last = dim(x.getFullYear(), x.getMonth());
  const days = [...new Set(h.mdays.map(n => Math.min(n, last)))];
  return `<div class="dots hmdays" style="grid-template-columns:repeat(${Math.min(7, days.length)},20px)">${days.map(n => { const d = m1 + pad(n), v = h.log[d]; return `<i class="${v === 1 ? 'on' : d > today ? 'off' : d < today ? 'past' : ''}">${n}</i>`; }).join('')}</div>`;
}
const PUNIT = { weekly: ['semana', 'semanas', 'esta semana'], monthly: ['mes', 'meses', 'este mes'], yearly: ['año', 'años', 'este año'] };
// Para los de cada mes o cada año: los últimos meses o años, en verde los cumplidos
function periodDotsHTML(h) {
  let st = periodStart(h, todayISO()); const list = [];
  for (let i = 0; i < (h.freq === 'yearly' ? 4 : 6); i++) { list.unshift(st); st = prevPeriod(h, st); }
  return `<div class="dots pdots">${list.map((p, i) => `<i class="${periodCount(h, p) >= h.target ? 'on' : i === list.length - 1 ? '' : 'past'}">${h.freq === 'yearly' ? p.slice(0, 4) : MONTHS_SHORT[+p.slice(5, 7) - 1]}</i>`).join('')}</div>`;
}
// Una fila: el círculo, el nombre (se toca para editarlo) con cómo va, y sus días a la derecha
function habitRowHTML(h) {
  const s = habitStreak(h), today = todayISO(), v = h.log[today], ok = v === 1, P = PUNIT[h.freq], quit = h.kind === 'quit', qty = counted(h), nHoy = qty ? countOf(h) : 0, ajus = qty && !habOrdering && (!h.whole || openGroups.has('amt-' + h.id));
  const how = quit ? (v === -1 ? 'hoy has caído' : s ? `${s} ${P ? P[s === 1 ? 0 : 1] : s === 1 ? 'día' : 'días'} sin caer` : 'empieza hoy')
    : P ? `${periodCount(h, periodStart(h, today))} de ${h.target} ${P[2]}${s > 1 ? ` · ${s} ${P[1]} ${h.freq === 'weekly' ? 'seguidas' : 'seguidos'}` : ''}`
    : ok ? `hecho${s > 1 ? `, ${s} seguidos` : ''}` : s ? (s === 1 ? '1 día' : `${s} días seguidos`) : 'sin empezar';
  const days = habOrdering ? moveBtns(h) : h.freq === 'monthly' && h.mdays?.length ? mdotsHTML(h) : h.freq === 'monthly' || h.freq === 'yearly' ? periodDotsHTML(h) : dotsHTML(h);
  return `<div class="hab hd ${h.kind}" style="--c:${quit ? 'var(--k-turquesa)' : 'var(--k-verde)'}">
    <button class="hcheck ${ok ? 'on' : ''}" data-act="hok" data-id="${h.id}" aria-pressed="${ok}" aria-label="${quit ? 'Hoy lo he evitado' : 'Hecho hoy'}: ${esc(h.name)}"><span>${TICK('var(--surface)')}</span></button>
    <div class="hb"><button class="hname" data-act="hedit" data-id="${h.id}" aria-label="Editar ${esc(h.name)}">${esc(h.name)}<small>${h.time ? h.time + ' · ' : ''}${how}</small></button>${quit && !habOrdering ? `<button class="hfall${v === -1 ? ' on' : ''}" data-act="hbad" data-id="${h.id}" aria-pressed="${v === -1}">${v === -1 ? 'No he caído' : 'He caído'}</button>` : ''}${qty && h.whole && !habOrdering ? `<button class="hamt" data-act="gopen" data-key="amt-${h.id}" aria-expanded="${ajus}" aria-label="Cambiar cuánto: ${esc(h.name)}">${esc(amtTxt(h, nHoy || h.qty))}${nHoy ? ' hoy' : ''} ${icon('pencil')}</button>` : ''}</div>${days}${ajus ? countHTML(h) : ''}</div>`;
}
function habitsViewHTML() {
  const today = todayISO(), all = sortedHabits(), due = all.filter(h => habitDue(h, today) && applies(h, today)), nOk = due.filter(habitDoneToday).length;
  let html = '';
  if (!all.length) {
    return html + `<div class="empty"><strong>Aún no tienes hábitos</strong><span>Crea los que quieres cumplir y los que quieres dejar.</span>
      <button class="btn primary" data-act="hseed" style="margin-top:10px">Añadir hábitos de ejemplo</button>
      <span class="hint">Leer, 15' de silencio, estirar, 10.000 pasos, meditar, inglés, limpiar fotos · y dejar pantallas antes de dormir y scrollear de más</span></div>`;
  }
  const fold2 = (k, title, n, inner) => `<h2 class="group"><span>${title}</span></h2>${inner}`;
  const showHabDone = lsGet('hab-done') !== '0';
  const isDone = h => h.kind === 'routine' ? applies(h, today) && h.steps.length && stepsToday(h).length === h.steps.length : (h.kind === 'build' || h.kind === 'quit') && habitDoneToday(h);
  const nDone = all.filter(isDone).length, vis = l => habOrdering ? l : showHabDone ? [...l].sort((a, b) => !!isDone(a) - !!isDone(b)) : l.filter(h => !isDone(h));
  const bar = habOrdering ? '<div class="hbar"><button class="btn primary small" data-act="horder">Listo</button></div>'
    : `<div class="hbar"><button class="hnew" data-act="hnew">${icon('plus')} Nuevo hábito</button><button class="btn ghost small" data-act="horder">Ordenar</button>${nDone ? `<button class="btn ghost small" data-act="habdone">${showHabDone ? 'Ocultar hechos' : `Ver hechos (${nDone})`}</button>` : ''}</div>`;
  if (habOrdering) html += bar + '<p class="hint" style="margin:0 2px 6px">Usa las flechas para cambiar el orden dentro de cada grupo.</p>';
  const sec = (title, list, k) => (list = vis(list)).length ? fold2(k, title, list.length, `<div class="habs">${list.map(habitRowHTML).join('')}</div>`) : '';
  const routines = vis(all.filter(h => h.kind === 'routine'));
  if (routines.length) html += fold2('rutinas', 'Rutinas', routines.length, `<div class="habs">${routines.map(routineRowHTML).join('')}</div>`);
  const bld = all.filter(h => h.kind === 'build');
  if (habOrdering) [['Cada día', 'daily', 'dia'], ['Cada semana', 'weekly', 'semana'], ['Cada mes', 'monthly', 'mes'], ['Cada año', 'yearly', 'ano']].forEach(([t, f, k]) => { html += sec(t, bld.filter(h => h.freq === f), k); });
  else html += sec('Hoy tocan', bld.filter(h => due.includes(h)), 'tocan') + sec('Otros días', bld.filter(h => !due.includes(h)), 'otros');
  html += sec('Para dejar', all.filter(h => h.kind === 'quit'), 'dejar');
  return habOrdering ? html : html + habMonthHTML(all) + bar;
}
// El mes de un vistazo: una fila por hábito y un cuadradito por día (solo los días que le tocan)
function habMonthHTML(all) {
  const today = todayISO(), x = parseISO(today), n = dim(x.getFullYear(), x.getMonth()), days = [...Array(n)].map((_, i) => today.slice(0, 8) + pad(i + 1));
  const list = all.filter(h => (h.kind === 'build' && !['monthly', 'yearly'].includes(h.freq)) || h.kind === 'quit'); if (!list.length) return '';
  const upto = days.filter(d => d <= today), k = upto.length, cols = k <= 16 ? Math.max(k, 7) : 16; // de la mitad del mes en adelante, en dos filas
  const cls = (h, d) => { const v = h.log[d]; return v === 1 ? 'on' : v === -1 ? 'bad' : !habitDue(h, d) ? 'no' : ''; };
  return `<h2 class="group plain"><span>${cap(x.toLocaleDateString('es-ES', { month: 'long' }))}</span><span>${k > 1 ? `del 1 al ${k}` : 'día 1'}</span></h2><div class="hmonth" style="--n:${cols}">${list.map(h => `<div class="hmr" style="--c:${h.kind === 'quit' ? 'var(--k-turquesa)' : 'var(--k-verde)'}"><span>${esc(h.name)}</span><span class="hmc" role="img" aria-label="${upto.filter(d => h.log[d] === 1).length} días hechos este mes">${upto.map(d => `<i class="${cls(h, d)}"></i>`).join('')}</span></div>`).join('')}</div>`;
}
const SEED_HABITS = [
  { name: 'Leer', kind: 'build', freq: 'daily', minutes: 20 }, { name: "15' de silencio", kind: 'build', freq: 'daily', minutes: 15 },
  { name: 'Estirar por las mañanas', kind: 'build', freq: 'daily', minutes: 10 }, { name: '10.000 pasos', kind: 'build', freq: 'daily', minutes: 30 },
  { name: 'Meditar', kind: 'build', freq: 'daily', minutes: 10 }, { name: 'Estudiar inglés', kind: 'build', freq: 'daily', minutes: 20 },
  { name: 'Limpieza de fotos', kind: 'build', freq: 'daily', minutes: 5 },
  { name: 'Pantallas antes de dormir', kind: 'quit', freq: 'daily', minutes: 15 }, { name: 'Scrollear de más', kind: 'quit', freq: 'daily', minutes: 15 },
];
function seedHabits() {
  const base = Date.now();
  const have = new Set(habits.map(x => fold(x.name)));
  SEED_HABITS.filter(s => !have.has(fold(s.name))).forEach((s, i) => { const h = { id: 'h' + uid(), ...cleanHabit({ ...s, order: base + i }) }; habits.push(h); store.putHabit(h).catch(writeFailed); });
  render();
}
let editingHabit = null, hKind = 'build', hFreq = 'daily', hDelArmed = false;
let formLoop = 7; // cada cuántos días vuelve, más o menos
let hMeas = 'no', hWhole = true; // qué se apunta en cada hábito
function renderHabitChips() {
  document.querySelectorAll('#hKind [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === hKind));
  document.querySelectorAll('#hFreq [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === hFreq));
  $('#hFreqField').hidden = hKind !== 'build';
  $('#hTargetField').hidden = hKind !== 'build' || !PERIODIC.includes(hFreq);
  $('#hTargetLabel').textContent = `Veces ${hFreq === 'monthly' ? 'al mes' : hFreq === 'yearly' ? 'al año' : 'por semana'}`;
  $('#hTarget').max = hFreq === 'yearly' ? 366 : hFreq === 'monthly' ? 31 : 7;
  $('#hSleepFields').hidden = hKind !== 'sleep';
  $('#hRoutineFields').hidden = hKind !== 'routine';
  if (hKind === 'routine') renderSteps();
  const ms = hKind === 'build', prev = habits.find(x => x.id === editingHabit), old = prev ? pastDays(prev).length : 0;
  $('#hMeasField').hidden = !ms; $('#hQtyField').hidden = !ms || hMeas === 'no'; $('#hUnitF').hidden = hMeas === 'min'; $('#hWholeField').hidden = !ms || hMeas === 'no';
  $('#hMeas').innerHTML = [['no', 'Solo si lo hago'], ['cant', 'Una cantidad'], ['min', 'Minutos']].map(([k, l]) => `<button type="button" class="chip" data-meas="${k}" aria-pressed="${hMeas === k}">${l}</button>`).join('');
  $('#hWhole').innerHTML = [['1', 'Lo apunto de una vez'], ['', 'Voy sumando hasta llegar']].map(([k, l]) => `<button type="button" class="chip" data-whole="${k}" aria-pressed="${!!k === hWhole}">${l}</button>`).join('');
  $('#hQtyL').textContent = !hWhole ? (hMeas === 'min' ? 'Minutos en total' : 'Cuántos en total') : hMeas === 'min' ? 'Minutos que sueles hacer' : 'Cuántos sueles hacer'; $('#hQty').placeholder = hMeas === 'min' ? '15' : '20';
  $('#hPastF').hidden = !ms || hMeas === 'no' || !old; $('#hPastT').textContent = `Ya lo has marcado ${old} ${old === 1 ? 'día' : 'días'}: contar esa cantidad también en ${old === 1 ? 'ese día' : 'esos días'}`;
  $('#hTimeField').hidden = $('#hTimeHint').hidden = hKind !== 'build' || !['daily', 'weekly', 'monthly'].includes(hFreq);
  const wk = hKind === 'build' && hFreq === 'weekly', mo = hKind === 'build' && hFreq === 'monthly';
  $('#hMDaysField').hidden = !mo;
  $('#hMDays').innerHTML = Array.from({ length: 31 }, (_, i) => `<button type="button" class="chip" data-mday="${i + 1}" aria-pressed="${hMDays.includes(i + 1)}">${i + 1}</button>`).join('');
  if (mo && hMDays.length) $('#hTargetField').hidden = true;
  $('#hWDaysField').hidden = !wk;
  $('#hWDays').innerHTML = DAY_ORDER.map(d => `<button type="button" class="chip" data-wday="${d}" aria-pressed="${hWDays.includes(d)}">${DAY_LETTER[d]}</button>`).join('');
  if (wk && hWDays.length) $('#hTargetField').hidden = true;
  $('#hTimeHint').textContent = mo ? (hMDays.length ? 'Con hora, sale en Hoy y en la Agenda esos días del mes en su hueco.' : 'Elige los días del mes para que salga en Hoy y en la Agenda a esa hora.') : wk ? (hWDays.length ? 'Con hora, sale en Hoy y en la Agenda esos días en su hueco.' : 'Elige los días para que salga en Hoy y en la Agenda a esa hora.') : 'Con hora, sale en Hoy y en la Agenda en su hueco, y lo marcas desde ahí.';
  $('#hTimeText').textContent = $('#hTime').value || 'Sin hora'; $('#hTimeClear').hidden = !$('#hTime').value;
  $('#hMinField').hidden = hKind !== 'build' || hMeas === 'min';
  ['hBed', 'hWakeWk', 'hWakeWe'].forEach(k => { $('#' + k + 'Text').textContent = $('#' + k).value || '—'; });
}
['hBed', 'hWakeWk', 'hWakeWe', 'hTime'].forEach(k => $('#' + k).addEventListener('change', renderHabitChips));
$('#hTimeClear').addEventListener('click', () => { $('#hTime').value = ''; renderHabitChips(); });
let hSteps = [], hRTime = true, hRDays = [], hWDays = [], hMDays = [];
$('#hMDays').addEventListener('click', e => { const b = e.target.closest('[data-mday]'); if (!b) return; const d = +b.dataset.mday; hMDays = hMDays.includes(d) ? hMDays.filter(x => x !== d) : [...hMDays, d]; renderHabitChips(); });
$('#hWDays').addEventListener('click', e => { const b = e.target.closest('[data-wday]'); if (!b) return; const d = +b.dataset.wday; hWDays = hWDays.includes(d) ? hWDays.filter(x => x !== d) : [...hWDays, d]; renderHabitChips(); });
function renderSteps() {
  $('#hRDays').innerHTML = DAY_ORDER.map(d => `<button type="button" class="chip" data-rday="${d}" aria-pressed="${hRDays.includes(d)}">${DAY_LETTER[d]}</button>`).join('');
  $('#hRTime').innerHTML = [['1', 'A una hora'], ['', 'A cualquier hora']].map(([v, l]) => `<button type="button" class="chip" data-rt="${v}" aria-pressed="${hRTime === !!v}">${l}</button>`).join('');
  $('#hSteps').innerHTML = hSteps.map((s, i) => `<div class="steprow${hRTime ? '' : ' free'}" data-i="${i}">
    <label class="pickbtn"${hRTime ? '' : ' hidden'}><span>${s.time || '—'}</span><input type="time" value="${s.time}" data-st="time" aria-label="Hora del paso"></label>
    <input class="inp" type="text" value="${esc(s.text)}" data-st="text" placeholder="Qué haces" aria-label="Paso">
    <button type="button" class="x" data-st="del" aria-label="Quitar paso">✕</button></div>`).join('');
}
$('#hRDays').addEventListener('click', e => { const b = e.target.closest('[data-rday]'); if (!b) return; const d = +b.dataset.rday; hRDays = hRDays.includes(d) ? hRDays.filter(x => x !== d) : [...hRDays, d]; renderSteps(); });
$('#hRTime').addEventListener('click', e => { const b = e.target.closest('[data-rt]'); if (b) { hRTime = !!b.dataset.rt; renderSteps(); } });
$('#hStepAdd').addEventListener('click', () => {
  const last = hSteps[hSteps.length - 1]?.time;
  const t = last ? (() => { const m = Math.min(toMin(last) + 30, 1439); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; })() : '08:00';
  hSteps.push({ id: Math.random().toString(36).slice(2, 9), time: hRTime ? t : '', text: '' }); renderSteps();
  $('#hSteps').lastElementChild?.querySelector('[data-st=text]')?.focus();
});
$('#hSteps').addEventListener('input', e => { const r = e.target.closest('.steprow'); if (r && e.target.dataset.st === 'text') hSteps[+r.dataset.i].text = e.target.value; });
$('#hSteps').addEventListener('change', e => { const r = e.target.closest('.steprow'); if (r && e.target.dataset.st === 'time') { hSteps[+r.dataset.i].time = e.target.value; renderSteps(); } });
$('#hSteps').addEventListener('click', e => { const b = e.target.closest('[data-st=del]'); if (b) { hSteps.splice(+b.closest('.steprow').dataset.i, 1); renderSteps(); } });
function openHabit(id) {
  const h = id ? habits.find(x => x.id === id) : null;
  editingHabit = h ? h.id : null; hKind = h ? h.kind : 'build'; hFreq = h ? h.freq : 'daily';
  $('#hName').value = h ? h.name : ''; $('#hTarget').value = h ? h.target : 3; $('#hMin').value = h ? h.minutes : 10;
  hMeas = h && counted(h) ? isMin(h) ? 'min' : 'cant' : 'no'; hWhole = !h || !counted(h) || !!h.whole;
  $('#hQty').value = h && counted(h) ? h.qty : ''; $('#hUnit').value = h && counted(h) && !isMin(h) ? h.unit : ''; $('#hPast').checked = true; $('#hTime').value = h?.time || '';
  const sl = h && h.kind === 'sleep' ? h : SLEEP_DEFAULT;
  $('#hBed').value = sl.bed; $('#hWakeWk').value = sl.wakeWk; $('#hWakeWe').value = sl.wakeWe; $('#hHours').value = sl.hours; $('#hTol').value = sl.tol;
  hSteps = h && h.kind === 'routine' ? h.steps.map(s => ({ ...s })) : []; hRTime = !(h && h.kind === 'routine' && h.steps.length && rtFree(h));
  hRDays = h && h.kind === 'routine' && h.days?.length ? [...h.days] : [1, 2, 3, 4, 5, 6, 0];
  hWDays = h && h.kind === 'build' && h.freq === 'weekly' ? [...(h.days || [])] : [];
  hMDays = h && h.kind === 'build' && h.freq === 'monthly' ? [...(h.mdays || [])] : [];
  $('#habitTitle').textContent = h ? 'Editar hábito' : 'Nuevo hábito';
  $('#hSave').textContent = h ? 'Guardar' : 'Crear hábito';
  $('#hToLoop').hidden = !h || h.kind !== 'build' || !['weekly', 'monthly'].includes(h.freq); $('#hDelete').hidden = !h; $('#hDelete').textContent = 'Borrar hábito'; hDelArmed = false;
  // Solo se sugieren los hábitos que aún no tienes (y la rutina de sueño, si no tienes una)
  const have = new Set(habits.map(x => fold(x.name)));
  const sug = SEED_HABITS.map((s, i) => [s, i]).filter(([s]) => !have.has(fold(s.name)));
  $('#hSuggest').innerHTML = sug.map(([s, i]) => `<button type="button" class="chip" data-i="${i}">${s.kind === 'quit' ? '🚫 ' : ''}${esc(s.name)}</button>`).join('');
  $('#hSuggest').hidden = true; // sin sugerencias: cada uno apunta sus propios hábitos
  document.querySelector('#hKind [data-v=sleep]').hidden = true;
  renderHabitChips(); openSheet('#habitSheet');
  if (!h) setTimeout(() => $('#hName').focus(), 60);
}
$('#hKind').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { hKind = b.dataset.v; renderHabitChips(); } });
$('#hMeas').addEventListener('click', e => { const b = e.target.closest('[data-meas]'); if (b) { hMeas = b.dataset.meas; renderHabitChips(); if (hMeas !== 'no') $('#hQty').focus(); } });
$('#hWhole').addEventListener('click', e => { const b = e.target.closest('[data-whole]'); if (b) { hWhole = !!b.dataset.whole; renderHabitChips(); } });
// Días ya marcados que no tienen cantidad
const pastDays = h => Object.keys(h.log || {}).filter(d => h.log[d] === 1 && !(h.counts?.[d] >= 0));
const fillPast = h => { pastDays(h).forEach(d => { (h.counts ||= {})[d] = h.qty; }); };
$('#hFreq').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { hFreq = b.dataset.v; renderHabitChips(); } });
$('#hSuggest').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b) return;
  const s = SEED_HABITS[+b.dataset.i]; $('#hName').value = s.name; hKind = s.kind; hFreq = s.freq; $('#hMin').value = s.minutes; renderHabitChips();
});
$('#habitSheet').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#hName').value.trim(); if (!name) { $('#hName').focus(); return; }
  const data = { name, kind: hKind, freq: hFreq, target: Number($('#hTarget').value) || (hFreq === 'weekly' ? 3 : 1), minutes: Number($('#hMin').value) || 10, qty: hKind === 'build' && hMeas !== 'no' ? Math.round(Number($('#hQty').value)) || 0 : 0, unit: hMeas === 'min' ? 'min' : $('#hUnit').value.trim(), whole: hWhole, time: $('#hTime').value, days: hKind === 'build' && hFreq === 'weekly' ? hWDays : [], mdays: hKind === 'build' && hFreq === 'monthly' ? hMDays : [] };
  if (hKind === 'build' && hMeas !== 'no' && data.qty < 1) { $('#hQty').focus(); return; }
  if (data.unit === 'min' && data.qty) data.minutes = Math.min(240, data.qty);
  if (hKind === 'routine') {
    const steps = hSteps.filter(s => s.text.trim()).map(s => ({ ...s, time: hRTime ? s.time : '', text: s.text.trim() }));
    if (!steps.length) { $('#hStepAdd').focus(); return; }
    Object.assign(data, { steps, days: hRDays.length === 7 ? [] : hRDays });
  }
  if (hKind === 'sleep') Object.assign(data, { bed: $('#hBed').value, wakeWk: $('#hWakeWk').value, wakeWe: $('#hWakeWe').value, hours: Number($('#hHours').value), tol: Number($('#hTol').value) });
  let h = editingHabit ? habits.find(x => x.id === editingHabit) : null;
  if (h) { const c = cleanHabit({ ...h, ...data }); if (!(c.qty >= 1)) { delete h.qty; delete h.unit; delete h.counts; } if (!c.whole) delete h.whole; if (!c.time) delete h.time; if (h.kind === 'build' && !c.days) delete h.days; if (!c.mdays) delete h.mdays; Object.assign(h, c); if (counted(h) && $('#hPast').checked) fillPast(h); }
  else { h = { id: 'h' + uid(), ...cleanHabit({ ...data, order: Date.now() }) }; habits.push(h); }
  store.putHabit(h).catch(writeFailed); closeSheets(); render();
});
// Un hábito de casa (la aspiradora) pasa a ser una tarea que vuelve al hacerla, con todo lo que llevaba
$('#hToLoop').addEventListener('click', () => {
  const h = habits.find(x => x.id === editingHabit); if (!h) return;
  const log = Object.fromEntries(Object.entries(h.log || {}).filter(e => e[1] === 1).map(([d]) => [d, counted(h) && isMin(h) ? countOf(h, d) : 0]));
  const t = { id: uid(), title: h.name, cat: cats.find(c => c.id === 'casa' || /^casa$/i.test(c.name))?.id || '', kind: 'tarea', date: '', done: false, created: Date.now(), minutes: counted(h) && isMin(h) ? h.qty : null, loop: Math.max(1, Math.round((h.freq === 'weekly' ? 7 : 30) / (h.target || 1))), loopLog: log, loopLast: '' };
  const w = wraps.find(x => x.src === 'h:' + h.id); if (w) saveRow('wraps', { ...w, src: 'l:' + t.id });
  tasks.push(t); store.put(t).catch(writeFailed); habits = habits.filter(x => x !== h); toTrash('habit', h.name, h); store.removeHabit(h.id).catch(writeFailed);
  closeSheets(); view = 'sinfecha'; listSel = 'vuelven'; $('#scroller').scrollTop = 0; render(); showToast(`${h.name} ya es una tarea que vuelve al hacerla`);
});
$('#hDelete').addEventListener('click', () => {
  if (!hDelArmed) { hDelArmed = true; $('#hDelete').textContent = 'Toca otra vez: se borra con todo su historial'; return; }
  const id = editingHabit, h = habits.find(x => x.id === id); habits = habits.filter(x => x.id !== id);
  if (h) toTrash('habit', h.name, h);
  store.removeHabit(id).catch(writeFailed); closeSheets(); render(); if (h) showToast(`Hábito borrado: ${h.name} (está en la papelera 30 días)`);
});

// ---------- Progreso ----------
function buildProgress() {
  const today = todayISO(), tot = {}, area = {};
  const add = (key, d, due, done) => { for (const m of [tot, (area[key] ||= {})]) { const e = (m[d] ||= { due: 0, done: 0 }); e.due += due; e.done += done; } };
  tasks.forEach(t => {
    if (children(t.id).length) return; // la tarea grande cuenta a través de sus partes
    const key = 'c:' + (t.cat || ''), w = 1;
    if (t.date && t.date <= today) add(key, t.date, w, t.done ? w : 0);
    else if (t.done && t.doneAt) add(key, isoDate(new Date(t.doneAt)), w, w);
  });
  habits.forEach(h => {
    const key = 'h:' + h.id;
    const w = 1;
    if (PERIODIC.includes(h.freq)) { Object.keys(h.log).forEach(d => { if (h.log[d] === 1 && d <= today) add(key, d, w, w); }); return; }
    if (h.kind === 'routine') {
      // Cada paso cuenta: hacer 6 de 8 pasos ese día = 75 %
      let d = isoDate(new Date(h.order)), n = 0;
      while (d <= today && n++ < 800) { if (applies(h, d) && h.steps.length) { const dn = new Set(h.stepsDone[d] || []); add(key, d, h.steps.length, h.steps.filter(st => dn.has(st.id)).length); } d = addDays(d, 1); }
      return;
    }
    const start = isoDate(new Date(h.order)), first = Object.keys(h.log).sort()[0];
    let d = first && first < start ? first : start, n = 0;
    while (d <= today && n++ < 800) { add(key, d, w, h.log[d] === 1 ? w : 0); d = addDays(d, 1); }
  });
  return { tot, area, types: dayTypes() };
}
// Qué tipos de cosas hiciste cada día: una por categoría con algo hecho, más los hábitos y las rutinas. Con cinco, el cuadradito va al máximo
const TYPES_MAX = 5;
function dayTypes() {
  const T = {}, add = (d, k) => { if (d) (T[d] ||= new Set()).add(k); };
  tasks.forEach(t => { if (!t.done || children(t.id).length) return;
    const c = (t.parentId && tasks.find(p => p.id === t.parentId)?.cat) || t.cat || '';
    add(t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : ''), 'c:' + (cats.some(x => x.id === c) ? c : '')); });
  habits.forEach(h => {
    if (h.kind === 'routine') Object.entries(h.stepsDone || {}).forEach(([d, l]) => { if (l?.length) add(d, 'rutinas'); });
    else Object.entries(h.log || {}).forEach(([d, v]) => { if (v === 1) add(d, 'habitos'); });
  });
  (extra.prefs?.diasEstudio || []).forEach(d => add(d, 'c:estudio')); // lo estudiado antes de vaciar Estudio
  return T;
}
const typeName = k => k === 'habitos' ? 'Hábitos' : k === 'rutinas' ? 'Rutinas' : k === 'c:' ? 'Otras tareas' : catOf(k.slice(2)).name;
const typeN = (T, d) => Math.min(TYPES_MAX, T[d]?.size || 0);
const tipos = n => `${n} ${n === 1 ? 'tipo' : 'tipos'}`;
const level = e => { if (!e || !e.due) return -1; const r = Math.min(1, e.done / e.due); return r === 0 ? 0 : r <= .25 ? 1 : r <= .5 ? 2 : r < 1 ? 3 : 4; };
const cell = (e, d, today) => `<i class="lv${level(e)}${d > today ? ' fut' : ''}${d === selectedDay ? ' sel' : ''}" data-act="yday" data-d="${d}"></i>`;
function weekPanelHTML(mon, T) {
  const today = todayISO(), week = [...Array(7)].map((_, i) => addDays(mon, i)), sun = addDays(mon, 6), cur = mon === mondayOf(today);
  const doneWeek = tasks.filter(t => t.done && t.doneAt && (d => d >= mon && d <= sun)(isoDate(new Date(t.doneAt))));
  const all = new Set(week.flatMap(d => [...(T[d] || [])]));
  const byCatCount = {}; doneWeek.forEach(t => { const k = cats.some(c => c.id === t.cat) ? t.cat : ''; byCatCount[k] = (byCatCount[k] || 0) + 1; });
  const catKeys = Object.keys(byCatCount), showCats = catKeys.length > 1 || (catKeys.length === 1 && catKeys[0]);
  const maxC = Math.max(1, ...Object.values(byCatCount));
  const f = d => parseISO(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const focus = week.reduce((s, d) => s + (Number(stats.focus?.[d]) || 0), 0);
  return `<div class="wkpanel"><p class="wktitle">${cur ? 'Esta semana' : `Semana del ${f(mon)} al ${f(sun)}`}</p>
    <div class="kpis"><div class="kpi"><b>${all.size}</b><span>tipos de cosas</span></div><div class="kpi"><b>${week.filter(d => T[d]).length}</b><span>días con algo hecho</span></div><div class="kpi"><b>${doneWeek.length}</b><span>tareas hechas</span></div></div>
    <div class="weekbars">${week.map((d, i) => { const p = T[d]?.size || 0; return `<div class="wb ${d === today ? 'today' : ''}"><span class="v">${p || ''}</span><div class="col"><i style="height:${typeN(T, d) / TYPES_MAX * 100}%"></i></div><span>${DAY_LETTER[DAY_ORDER[i]]}</span></div>`; }).join('')}</div>
    ${focus ? `<p class="hint">⏱ ${fmtDur(focus)} de concentración</p>` : ''}
    ${showCats ? `<div class="catbars">${Object.entries(byCatCount).sort((a, b) => b[1] - a[1]).map(([id, n]) => { const c = catOf(id); return `<div class="catbar" style="--c:${colorVar(c.color)}"><span>${esc(id ? c.name : 'Otras')}</span><div class="bar"><i style="width:${n / maxC * 100}%"></i></div><span>${n}</span></div>`; }).join('')}</div>` : ''}
  </div>`;
}
// --- Tu progreso: el año entero en cuadraditos (un día cada uno); al tocar un mes, debajo sus semanas ---
let progYM = null, lastWkYm = '';
function progCalHTML(p) {
  const today = todayISO(), ym = progYM || today.slice(0, 7), y = Number(ym.slice(0, 4)), T = p.types, first0 = Object.keys(T).sort()[0] || today;
  let rows = '';
  for (let m = 0; m < 12; m++) {
    const k = `${y}-${pad(m + 1)}`;
    rows += `<button type="button" class="ml${k === ym ? ' on' : ''}" data-act="pmonth" data-ym="${k}" aria-label="Ver las semanas de ${MONTHS_SHORT[m]}">${MONTHS_SHORT[m]}</button>`;
    for (let day = 1; day <= 31; day++) { if (day > dim(y, m)) { rows += '<i class="na"></i>'; continue; } const d = `${k}-${pad(day)}`; rows += `<i class="lv${d < first0 || d > today ? -1 : typeN(T, d)}${d > today ? ' fut' : ''}${d === selectedDay ? ' sel' : ''}" data-act="yday" data-d="${d}"></i>`; }
  }
  // Cuántos días llegaste al máximo y la racha de días seguidos con algo hecho
  const yDays = Object.keys(T).filter(d => d.startsWith(String(y)) && d <= today), full = yDays.filter(d => typeN(T, d) === TYPES_MAX).length;
  const endD = `${y}-12-31` < today ? `${y}-12-31` : today;
  let streak = 0; for (let d = T[endD] ? endD : addDays(endD, -1); T[d] && streak < 400; d = addDays(d, -1)) streak++;
  let detail = `Más color, más tipos de cosas ese día (deporte, estudio, casa, hábitos, rutinas…).${full ? ` ${full} ${full === 1 ? 'día' : 'días'} al máximo.` : ''}${streak > 1 ? ` 🔥 ${streak} días seguidos.` : ''}`;
  if (selectedDay && selectedDay.startsWith(String(y))) { const l = [...(T[selectedDay] || [])]; detail = `${cap(parseISO(selectedDay).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}: ${l.length ? `${tipos(l.length)} · ${l.map(k => esc(typeName(k))).join(', ')}` : 'nada apuntado'}`; }
  return `<section class="summary"><div class="rato-head"><h2><button type="button" class="pyear" data-act="pyear" data-d="-1" aria-label="Año anterior">‹</button>${y}<button type="button" class="pyear" data-act="pyear" data-d="1" aria-label="Año siguiente"${y >= Number(today.slice(0, 4)) ? ' disabled' : ''}>›</button></h2></div>
    <div class="yinfo"><span><b>${yDays.length} ${yDays.length === 1 ? 'día' : 'días'}</b> con algo hecho</span><span class="legend">0 ${[0, 1, 2, 3, 4, 5].map(n => `<i class="lv${n}"></i>`).join('')} ${TYPES_MAX}+ tipos</span></div>
    <div class="year">${rows}</div><p class="hint" id="dayDetail">${detail}</p></section>`;
}
// Las semanas del mes elegido arriba, en el año
function weeksHTML(p) {
  const today = todayISO(), ym = progYM || today.slice(0, 7), y = Number(ym.slice(0, 4));
  const first = `${ym}-01`, last = `${ym}-${pad(dim(y, Number(ym.slice(5)) - 1))}`, mons = [];
  for (let d = mondayOf(first); d <= last; d = addDays(d, 7)) mons.push(d);
  const curI = Math.max(0, mons.findIndex(m => today >= m && today <= addDays(m, 6)));
  return `<section class="summary"><p class="wktitle">${cap(parseISO(first).toLocaleDateString('es-ES', { month: 'long' }))}, semana a semana</p><div class="wkscroll" data-ym="${ym}" data-start="${mons[curI] && today.startsWith(ym) ? curI : 0}">${mons.map(m => weekPanelHTML(m, p.types)).join('')}</div>${mons.length > 1 ? '<p class="hint wkhint">Desliza para ver todas las semanas · toca un mes del año para cambiar</p>' : ''}</section>`;
}
let areasEdit = false;
function areasHTML(p) {
  const today = todayISO(), now = parseISO(today), y = now.getFullYear(), m = now.getMonth(), n = dim(y, m);
  const days = [...Array(n)].map((_, i) => `${y}-${pad(m + 1)}-${pad(i + 1)}`);
  if (!tasks.some(t => t.done) && !habits.some(h => Object.keys(h.log || {}).length)) return '';
  const off = new Set(extra.prefs?.areasOff || []);
  const AC = progPrefs().areaColor;
  const row = (key, label, color, map) => {
    if (off.has(key)) return '';
    if (AC[key]) color = colorVar(AC[key]);
    const past = days.filter(d => d <= today && map?.[d]?.due); if (!past.length) return '';
    const pct = Math.round(past.reduce((s, d) => s + Math.min(1, map[d].done / map[d].due), 0) / past.length * 100);
    return `<div class="area" style="--g:${color}"><div class="an"><span>${esc(label)}</span><span>${pct}%</span></div><div class="acells" style="--n:${n}">${days.map(d => cell(map?.[d], d, today)).join('')}</div></div>`;
  };
  const allH = {};
  habits.forEach(h => Object.entries(p.area['h:' + h.id] || {}).forEach(([d, e]) => { const a = (allH[d] ||= { due: 0, done: 0 }); a.due += e.due; a.done += e.done; }));
  const rows = [['all', 'Todos los hábitos', 'var(--k-verde)', allH],
    ...cats.map(c => ['c:' + c.id, c.name, colorVar(c.color), p.area['c:' + c.id]])];
  const html = rows.map(r => row(...r)).join('');
  const pick = areasEdit ? `<div class="editbox"><span class="label">Qué apartados ver</span><div class="areapick">${rows.map(([key, label, color]) => `<label class="chk"><input type="checkbox" data-area="${esc(key)}" ${off.has(key) ? '' : 'checked'}><span class="dot" style="background:${color}"></span>${esc(label)}</label>`).join('')}</div></div>` : '';
  return `<section class="summary"><div class="rato-head"><div class="ttl"><h2>Por apartado</h2>${editBtn('areasedit', 'Elegir qué apartados ver', '', areasEdit)}</div><span class="hint">este mes</span></div>${pick}<div class="areas">${html || '<p class="hint">Nada que mostrar todavía. Con el lápiz eliges qué apartados ver.</p>'}</div></section>`;
}
$('#list').addEventListener('change', e => {
  const k = e.target.dataset?.area; if (k === undefined) return;
  const off = new Set(extra.prefs?.areasOff || []);
  e.target.checked ? off.delete(k) : off.add(k);
  extra.prefs = { ...extra.prefs, areasOff: [...off] }; store.saveExtra('prefs').catch(writeFailed); render();
});
// Concentración por asignatura: las partes cuentan para su tarea grande (p. ej. "Examen Geometría")
// ---------- Progreso a tu gusto: orden, qué apartados se ven y su color ----------
const PCARDS = [
  ['wrap', 'Tu año en números', null, () => wrapHTML()],
  ['progreso', 'El año', null, p => progCalHTML(p)],
  ['tiempo', 'Tiempo dedicado', null, () => timeHTML()],
  ['semanas', 'Semana a semana', null, p => weeksHTML(p)],
  ['pasos', 'Pasos (de la app Salud)', null, () => saludHTML()],
  ['apartados', 'Por apartado', null, p => areasHTML(p)],
  ['metas', 'Metas del año', null, () => goalsHTML()],
];
const progPrefs = () => ({ order: [], off: [], color: {}, mode: {}, areaColor: {}, levels: {}, ...(extra.prefs?.prog || {}) });
// Qué apartados tienen escala de colores (pueden ir en tonos o en arcoíris)
const PMODES = ['progreso', 'apartados'];
const RAINBOW = ['#e03131', '#f76707', '#f59f00', '#37b24d', '#1c7ed6', '#4263eb', '#ae3ec9'];
// Qué es cada nivel en cada apartado (para elegir su color uno a uno)
const TYPE_LV = ['Nada', '1 tipo', '2 tipos', '3 tipos', '4 tipos', '5 o más'];
const LEVELS = { progreso: TYPE_LV, semana: ['L', 'M', 'X', 'J', 'V', 'S', 'D'], animo: ['Muy mal', 'Regular', 'Normal', 'Bien', 'Genial'], mes: TYPE_LV, apartados: ['Nada', 'Poco', 'La mitad', 'Casi todo', 'Todo'] };
const levelCols = (P, id) => LEVELS[id].map((_, i) => (P.levels?.[id] || [])[i] || RAINBOW[i]);
function progOrder() {
  const o = [...new Set(progPrefs().order.map(id => ['semana', 'mes', 'ano'].includes(id) ? 'progreso' : id))].filter(id => PCARDS.some(c => c[0] === id));
  // Lo que aún no has colocado va al final, menos Tu año en números, que empieza arriba
  const rest = PCARDS.map(c => c[0]).filter(id => !o.includes(id));
  return [...rest.filter(id => id === 'wrap'), ...o, ...rest.filter(id => id !== 'wrap')].map(id => PCARDS.find(c => c[0] === id));
}
const cardOn = c => !progPrefs().off.includes(c[0]) && (!c[2] || on(c[2]));
function saveProg(p) { extra.prefs = { ...extra.prefs, prog: p }; store.saveExtra('prefs').catch(writeFailed); render(); if (!$('#progSheet').hidden) renderProgSheet(); }
// ¿Hay algo que contar? (si no, Progreso no enseña paneles llenos de ceros)
const hasProgress = () => Object.keys(salud).length > 0 || tasks.some(t => t.done) || !!extra.prefs?.diasEstudio?.length || habits.some(h => Object.keys(h.log || {}).length) || goals.length > 0 || wraps.length > 0;
function progresoHTML() {
  const P = progPrefs(), p = buildProgress();
  const cards = progOrder().filter(cardOn).map(c => {
    const k = c[0] === 'progreso' && !P.color.progreso && !P.mode.progreso ? 'mes' : c[0], lk = k === 'mes' && !P.levels?.progreso ? 'mes' : c[0];
    const col = c[0] === 'apartados' ? '' : P.color[k] || (k === 'semanas' ? P.color.progreso || P.color.mes : ''), mode = P.mode[k] || 'shade', inner = c[3](p); if (!inner) return '';
    const vars = [col ? `--pc:${colorVar(col)};--g:${colorVar(col)};--accent:${colorVar(col)}` : '', mode === 'custom' && LEVELS[lk] ? levelCols(P, lk).map((v, i) => `--l${i}:${v}`).join(';') : ''].filter(Boolean).join(';');
    return [c[0], `<div class="pcard" data-pc="${c[0]}" data-mode="${mode}"${vars ? ` style="${vars}"` : ''}>${inner}</div>`];
  }).filter(Boolean);
  if (innerWidth < 1000) return cards.map(x => x[1]).join('');
  // En el ordenador, dos columnas: el año y sus semanas a la derecha, lo demás a la izquierda
  const side = right => `<div>${cards.filter(x => ['progreso', 'semanas'].includes(x[0]) === right).map(x => x[1]).join('')}</div>`;
  return `<div class="prog2">${side(false)}${side(true)}</div>`;
}
const MORE_COLORS = ['#000000', '#495057', '#adb5bd', '#ffc9c9', '#ff8787', '#c92a2a', '#ffd8a8', '#e8590c', '#ffec99', '#f08c00', '#d8f5a2', '#5c940d', '#96f2d7', '#087f5b', '#a5d8ff', '#1864ab', '#bac8ff', '#364fc7', '#eebefa', '#862e9c', '#fcc2d7', '#a61e4d'];
const palette = (sel, attr) => `<div class="pcols"><button type="button" class="pcol auto${sel ? '' : ' on'}" ${attr}="" aria-label="Color normal">A</button>${[...COLORS, ...MORE_COLORS].map(k => `<button type="button" class="pcol${sel === k ? ' on' : ''}" ${attr}="${k}" style="background:${colorVar(k)}" aria-label="${k}"></button>`).join('')}<label class="pcol pick${sel && /^#/.test(sel) && !MORE_COLORS.includes(sel) ? ' on' : ''}" title="Otro color" style="${sel && /^#/.test(sel) ? `background:${sel}` : ''}">＋<input type="color" ${attr}-x value="${/^#/.test(sel || '') ? sel : '#4263eb'}" aria-label="Elegir otro color"></label></div>`;
// Las filas de "Por apartado" (todos los hábitos, cada categoría y cada hábito), cada una con su color
const areaRows = () => [['all', 'Todos los hábitos', 'verde'], ...cats.map(c => ['c:' + c.id, c.name, c.color])];
function renderProgSheet() {
  const P = progPrefs(), list = progOrder();
  $('#progBody').innerHTML = `<p class="hint">Arrastra ⋮⋮ para ordenar, apaga lo que no quieras ver y elige cómo se colorea cada apartado.</p>
    <div class="plist">${list.map(c => { const id = c[0], mode = P.mode[id] || 'shade';
      return `<div class="prow${cardOn(c) ? '' : ' off'}" data-pc="${id}">
        <div class="prow1"><span class="grip" data-pgrip aria-label="Arrastra para ordenar">⋮⋮</span><b>${c[1]}</b><button type="button" class="iconbtn sm" data-pmove="-1" aria-label="Subir">↑</button><button type="button" class="iconbtn sm" data-pmove="1" aria-label="Bajar">↓</button><button type="button" class="switch" role="switch" aria-checked="${cardOn(c)}" data-ptog="${id}" aria-label="Ver ${c[1]}"></button></div>
        ${PMODES.includes(id) ? `<div class="chips pmodes">${[['shade', 'Claro → oscuro'], ['rev', 'Oscuro → claro'], ['rainbow', '🌈 Arcoíris'], ['custom', '🎨 A mi gusto']].map(([v, l]) => `<button type="button" class="chip" aria-pressed="${mode === v}" data-pmode="${v}">${l}</button>`).join('')}</div>
          ${mode === 'custom' ? `<div class="plevels">${LEVELS[id].map((l, i) => `<label class="plev"><input type="color" data-plev="${i}" value="${levelCols(P, id)[i]}" aria-label="Color de ${l}"><span>${l}</span></label>`).join('')}</div>` : ''}` : ''}
        ${id === 'apartados' ? `<details class="arow-cols"><summary>Color de cada apartado</summary>${areaRows().map(([k, label, def]) => `<div class="arowc" data-ak="${esc(k)}"><span class="dot" style="background:${colorVar(P.areaColor[k] || def)}"></span><span>${esc(label)}</span>${palette(P.areaColor[k] || '', 'data-acol')}</div>`).join('')}</details>`
          : (mode === 'rainbow' || mode === 'custom') && PMODES.includes(id) ? '' : palette(P.color[id] || '', 'data-pcol')}</div>`; }).join('')}</div>`;
}
$('#openProg')?.addEventListener('click', () => { renderProgSheet(); openSheet('#progSheet'); });
$('#progBody').addEventListener('click', e => {
  const t = e.target.closest('[data-ptog]'), c = e.target.closest('button[data-pcol]'), m = e.target.closest('[data-pmode]'), ac = e.target.closest('button[data-acol]'), mv = e.target.closest('[data-pmove]');
  if (!t && !c && !m && !ac && !mv) return;
  const P = progPrefs(), id = e.target.closest('[data-pc]').dataset.pc;
  if (mv) { const ids = progOrder().map(x => x[0]), i = ids.indexOf(id), j = Math.max(0, Math.min(ids.length - 1, i + Number(mv.dataset.pmove))); ids.splice(i, 1); ids.splice(j, 0, id); P.order = ids; saveProg(P); return; }
  if (t) {
    const card = PCARDS.find(x => x[0] === id), vis = cardOn(card);
    P.off = vis ? [...new Set([...P.off, id])] : P.off.filter(x => x !== id);
    // Si estaba apagado en Secciones, encenderlo aquí también lo enciende allí
    if (!vis && card[2] && !on(card[2])) extra.prefs = { ...extra.prefs, off: (extra.prefs.off || []).filter(x => x !== card[2]) };
  } else if (m) P.mode = { ...P.mode, [id]: m.dataset.pmode };
  else if (ac) { const k = ac.closest('[data-ak]').dataset.ak; P.areaColor = { ...P.areaColor }; if (ac.dataset.acol) P.areaColor[k] = ac.dataset.acol; else delete P.areaColor[k]; }
  else { P.color = { ...P.color }; if (c.dataset.pcol) P.color[id] = c.dataset.pcol; else delete P.color[id]; }
  P.order = progOrder().map(x => x[0]);
  const open = !!$('#progBody .arow-cols')?.open;
  saveProg(P);
  if (open) $('#progBody .arow-cols').open = true;
});
// Ordenar arrastrando el asa
let progDrag = null;
// Colores elegidos con el selector del sistema (cualquier color) y colores de cada nivel
$('#progBody').addEventListener('change', e => {
  const el = e.target, row = el.closest('[data-pc]'); if (!row) return;
  const P = progPrefs(), id = row.dataset.pc;
  if (el.dataset.plev !== undefined) { const l = levelCols(P, id); l[+el.dataset.plev] = el.value; P.levels = { ...P.levels, [id]: l }; }
  else if (el.hasAttribute('data-pcol-x')) P.color = { ...P.color, [id]: el.value };
  else if (el.hasAttribute('data-acol-x')) { const k = el.closest('[data-ak]').dataset.ak; P.areaColor = { ...P.areaColor, [k]: el.value }; }
  else return;
  const open = !!$('#progBody .arow-cols')?.open; saveProg(P); if (open) $('#progBody .arow-cols').open = true;
});
$('#progBody').addEventListener('pointerdown', e => {
  const g = e.target.closest('[data-pgrip]'); if (!g) return;
  e.preventDefault(); progDrag = { id: g.closest('[data-pc]').dataset.pc };
  g.closest('.prow').classList.add('dragging');
  try { $('#progBody').setPointerCapture(e.pointerId); } catch {}
});
$('#progBody').addEventListener('pointermove', e => {
  if (!progDrag) return; e.preventDefault();
  const rows = [...$('#progBody').querySelectorAll('.prow')], me = rows.find(r => r.dataset.pc === progDrag.id);
  const j = rows.filter(r => r !== me && e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2).length, i = rows.indexOf(me);
  if (j !== i) { const ids = rows.map(r => r.dataset.pc); ids.splice(i, 1); ids.splice(j, 0, progDrag.id); const box = $('#progBody .plist'); ids.forEach(id => box.append(rows.find(r => r.dataset.pc === id))); }
});
const endProgDrag = () => { if (!progDrag) return; progDrag = null; const P = progPrefs(); P.order = [...$('#progBody').querySelectorAll('.prow')].map(r => r.dataset.pc); saveProg(P); };
$('#progBody').addEventListener('pointerup', endProgDrag);
$('#progBody').addEventListener('pointercancel', endProgDrag);
// ---------- Ánimo y energía ----------
const MOODS = ['😞', '😕', '😐', '🙂', '😄'], MOOD_TXT = ['Muy mal', 'Regular', 'Normal', 'Bien', 'Genial'];
function moodCardHTML() {
  const d = todayISO(), m = extra.mood[d] || {};
  return `<div class="mood"><span class="label">Hoy · ${m.m ? MOOD_TXT[m.m - 1] : 'sin apuntar'}</span>
    <div class="moodrow">${MOODS.map((e, i) => `<button class="${m.m === i + 1 ? 'on' : ''}" data-act="mood" data-k="m" data-v="${i + 1}" aria-label="${MOOD_TXT[i]}">${e}</button>`).join('')}</div>
    <span class="label">Energía</span>
    <div class="moodrow energy">${[1, 2, 3, 4, 5].map(v => `<button class="${m.e === v ? 'on' : ''}" data-act="mood" data-k="e" data-v="${v}" aria-label="Energía ${v}">${'▮'.repeat(v)}</button>`).join('')}</div>
    <input class="inp" type="text" id="moodNote" value="${esc(m.n || '')}" placeholder="Una nota del día (opcional)" maxlength="140" aria-label="Nota del día"></div>`;
}
function setMood(k, v) {
  const d = todayISO(), cur = { ...(extra.mood[d] || {}) };
  cur[k] = cur[k] === v ? undefined : v;
  if (!cur.m && !cur.e && !cur.n) delete extra.mood[d]; else extra.mood[d] = Object.fromEntries(Object.entries(cur).filter(([, x]) => x !== undefined));
  store.saveExtra('mood').catch(writeFailed); render();
}
$('#list').addEventListener('change', e => {
  if (e.target.id !== 'moodNote') return;
  const d = todayISO(), n = e.target.value.trim(), cur = { ...(extra.mood[d] || {}) };
  if (n) cur.n = n; else delete cur.n;
  if (Object.keys(cur).length) extra.mood[d] = cur; else delete extra.mood[d];
  store.saveExtra('mood').catch(writeFailed);
});
// ¿Qué tal hoy? en Progreso: el año en cuadraditos (más claro = mejor día) y cómo cambia según duermes, entrenas o cumples
let moodEdit = false, moodSel = null;
function moodProgHTML() {
  const today = todayISO(), y = parseISO(today).getFullYear(), m = extra.mood;
  if (!Object.keys(m || {}).length) return '';
  let rows = '';
  for (let mo = 0; mo < 12; mo++) {
    rows += `<span class="ml">${MONTHS_SHORT[mo]}</span>`;
    for (let day = 1; day <= 31; day++) {
      if (day > dim(y, mo)) { rows += '<i class="na"></i>'; continue; }
      const d = `${y}-${pad(mo + 1)}-${pad(day)}`, v = m[d]?.m;
      rows += `<i class="mo${v || 0}${d > today ? ' fut' : ''}${d === moodSel ? ' sel' : ''}" data-act="moodday" data-d="${d}"></i>`;
    }
  }
  const days = Object.keys(m).filter(d => m[d].m).sort(), last30 = days.filter(d => d > addDays(today, -30));
  const avg = (l, k) => { const v = l.filter(d => m[d][k]); return v.length ? v.reduce((t, d) => t + m[d][k], 0) / v.length : null; };
  const fmt = v => `${MOODS[Math.round(v) - 1]} ${v.toFixed(1)}`;
  let detail = 'Toca un cuadrado para ver ese día.';
  if (moodSel) { const x = m[moodSel] || {}; detail = `${cap(parseISO(moodSel).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}: ${x.m ? `${MOODS[x.m - 1]} ${MOOD_TXT[x.m - 1]}` : 'sin apuntar'}${x.e ? ` · energía ${x.e}/5` : ''}${x.n ? ` · “${esc(x.n)}”` : ''}`; }
  const sleepH = habits.find(h => h.kind === 'sleep');
  const trained = d => tasks.some(t => t.done && t.cat === 'entreno' && ((t.doneAt && isoDate(new Date(t.doneAt)) === d) || t.date === d));
  const pairs = days.length < 3 ? [] : [
    ['Durmiendo bien', sleepH ? d => sleepH.log[d] === 1 : null],
    ['Con entreno', d => trained(d)],
  ].filter(([, f]) => f).map(([label, f]) => {
    const yes = days.filter(f), no = days.filter(d => !f(d));
    return yes.length >= 2 && no.length >= 2 ? { label, a: avg(yes, 'm'), b: avg(no, 'm') } : null;
  }).filter(Boolean);
  const am = avg(last30, 'm'), ae = avg(last30, 'e');
  return `<section class="summary"><div class="rato-head"><div class="ttl"><h2>¿Qué tal hoy?</h2>${editBtn('moodedit', 'Cambiar lo de hoy', '', moodEdit)}</div><span class="legend">Mejor <i class="mo5"></i><i class="mo4"></i><i class="mo3"></i><i class="mo2"></i><i class="mo1"></i> Peor</span></div>
    ${moodEdit ? `<div class="editbox">${moodCardHTML()}</div>` : ''}
    <div class="kpis"><div class="kpi"><b>${am ? fmt(am) : '—'}</b><span>ánimo (30 días)</span></div><div class="kpi"><b>${ae ? ae.toFixed(1) : '—'}</b><span>energía (30 días)</span></div><div class="kpi"><b>${last30.length}</b><span>días apuntados</span></div></div>
    <div class="year mood">${rows}</div><p class="hint">${detail}</p>
    ${pairs.length ? `<div class="sublist">${pairs.map(x => `<div class="rwhist"><span>${x.label}</span><span>${fmt(x.a)} · si no, ${fmt(x.b)}</span></div>`).join('')}</div>` : ''}
  </section>`;
}

// ---------- Google Calendar ----------
// Permisos mínimos: leer tus calendarios y gestionar solo el calendario que crea la app ("Mis Tareas")
const GSCOPES = 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.app.created';
const gopt = () => ({ import: true, skipGrey: true, export: true, ...(extra.prefs.gcal || {}) });
let gBusy = false, gcalMsg = '', gAuto = false;
const gToken = () => { try { const t = JSON.parse(localStorage.getItem('gcal-token')); return t && t.exp > Date.now() + 60000 ? t.t : null; } catch { return null; } };
const loadGIS = () => window.google?.accounts?.oauth2 ? Promise.resolve() : new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar Google. ¿Tienes conexión?')); document.head.appendChild(s);
});
async function getToken(interactive) {
  const t = gToken(); if (t || !interactive) return t;
  if (!firebaseConfig.googleClientId) throw new Error('Falta configurar el permiso de Google para esta app.');
  await loadGIS();
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({
      client_id: firebaseConfig.googleClientId, scope: GSCOPES,
      callback: r => {
        if (r.error) return rej(new Error(r.error === 'access_denied' ? 'No diste permiso a Google Calendar.' : (r.error_description || r.error)));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...GSCOPES.split(' '))) return rej(new Error('Hace falta marcar los dos permisos de calendario.'));
        try { localStorage.setItem('gcal-token', JSON.stringify({ t: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 })); } catch {}
        res(r.access_token);
      },
      error_callback: e => rej(new Error(e.type === 'popup_closed' ? 'Has cerrado la ventana de Google.' : e.type === 'popup_failed_to_open' ? 'El navegador no dejó abrir la ventana de Google.' : (e.message || e.type))),
    });
    c.requestAccessToken();
  });
}
async function gapi(token, path, opts = {}) {
  const r = await fetch('https://www.googleapis.com/calendar/v3' + path, { ...opts, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } });
  if (r.status === 401) { try { localStorage.removeItem('gcal-token'); } catch {} throw new Error('El permiso de Google ha caducado: pulsa Sincronizar otra vez.'); }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || 'Google respondió con un error ' + r.status); e.status = r.status; throw e; }
  return j;
}
const gLocal = ev => { if (ev.date) return { date: ev.date, time: '' }; const d = new Date(ev.dateTime); return { date: isoDate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }; };
const toRFC = d => { const o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-'; return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${s}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`; };
async function gList(token, cal, q) {
  const out = []; let pt = '';
  do { const j = await gapi(token, `/calendars/${encodeURIComponent(cal)}/events?maxResults=250${q}${pt ? '&pageToken=' + pt : ''}`); out.push(...(j.items || [])); pt = j.nextPageToken || ''; } while (pt && out.length < 2000);
  return out;
}
async function syncGcal(interactive) {
  if (gBusy || !store.fb) return;
  const o = gopt(); let token;
  try { token = await getToken(interactive); } catch (e) { setGcalStatus('✗ ' + e.message); logError(e.message, 'Google Calendar'); return; }
  if (!token) return;
  gBusy = true; setGcalStatus('Sincronizando…');
  try {
    const today = todayISO(), from = addDays(today, -7), to = addDays(today, 90);
    const range = `&timeMin=${encodeURIComponent(new Date(from + 'T00:00:00').toISOString())}&timeMax=${encodeURIComponent(new Date(to + 'T23:59:59').toISOString())}`;
    let got = 0, gone = 0, sent = 0;
    if (o.import) {
      const items = (await gList(token, 'primary', '&singleEvents=true&orderBy=startTime' + range)).filter(ev =>
        ev.status !== 'cancelled' && ev.start && !(o.skipGrey && ev.colorId === '8') && !ev.extendedProperties?.private?.misTareas);
      const ids = new Set(items.map(ev => ev.id)), writes = [];
      for (const ev of items) {
        const id = 'g-' + ev.id.replace(/[^\w-]/g, '_').slice(0, 120), s = gLocal(ev.start), e = gLocal(ev.end || ev.start);
        // Busca la tarea de este evento, o una que ya importé a mano (mismo título y día) para no duplicar
        let t = tasks.find(x => x.gcal?.id === ev.id) || tasks.find(x => !x.gcal && !x.parentId && x.date === s.date && fold(x.title) === fold(ev.summary || ''));
        if (t && t.gcal?.updated === ev.updated) continue;
        const exam = /examen|entrega|parcial|^ex\.? /.test(fold(ev.summary || ''));
        const data = { title: (ev.summary || '(sin título)').slice(0, 300), date: s.date, time: s.time, endTime: s.time && e.date === s.date ? e.time : '', gcal: { id: ev.id, updated: ev.updated } };
        if (!t) { t = { id, cat: exam ? 'estudio' : 'evento', prio: exam ? 'alta' : 'normal', flag: !!exam, notes: '', loc: ev.location || '', done: false, created: Date.now(), ...data }; tasks.push(t); }
        else Object.assign(t, data);
        writes.push(t); got++;
      }
      // Un evento borrado en Google se quita de la app (si no lo habías completado)
      tasks.filter(t => t.gcal?.id && !t.done && t.date >= from && t.date <= to && !ids.has(t.gcal.id)).forEach(t => { tasks = tasks.filter(x => x !== t); store.remove(t.id).catch(writeFailed); gone++; });
      if (writes.length) await store.putMany(writes);
    }
    if (o.export) {
      let cal = o.calId;
      if (cal) { try { await gapi(token, `/calendars/${encodeURIComponent(cal)}`); } catch (e) { if (e.status === 404 || e.status === 403) cal = null; else throw e; } }
      if (!cal) { cal = (await gapi(token, '/calendars', { method: 'POST', body: JSON.stringify({ summary: 'Mis Tareas', timeZone: 'Europe/Madrid', description: 'Tareas con hora de la app Mis Tareas' }) })).id; saveGopt({ calId: cal }); }
      const byTask = new Map((await gList(token, cal, `&timeMin=${encodeURIComponent(new Date(addDays(today, -1) + 'T00:00:00').toISOString())}`)).filter(ev => ev.extendedProperties?.private?.taskId).map(ev => [ev.extendedProperties.private.taskId, ev]));
      const want = tasks.filter(t => !t.done && t.date && t.time && !t.gcal && t.date >= addDays(today, -1) && t.date <= to);
      for (const t of want) {
        const st = new Date(`${t.date}T${t.time}:00`), en = new Date(st.getTime() + (durationMin(t) || 60) * 60000);
        const body = { summary: t.title, description: t.notes || '', start: { dateTime: toRFC(st), timeZone: 'Europe/Madrid' }, end: { dateTime: toRFC(en), timeZone: 'Europe/Madrid' },
          reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: t.remind !== null && t.remind !== undefined ? Number(t.remind) : 10 }] },
          extendedProperties: { private: { taskId: t.id, misTareas: '1' } } };
        const ex = byTask.get(t.id); byTask.delete(t.id);
        if (ex && ex.summary === body.summary && new Date(ex.start?.dateTime).getTime() === st.getTime() && new Date(ex.end?.dateTime).getTime() === en.getTime() && (ex.description || '') === body.description) continue;
        await gapi(token, `/calendars/${encodeURIComponent(cal)}/events${ex ? '/' + ex.id : ''}`, { method: ex ? 'PATCH' : 'POST', body: JSON.stringify(body) });
        sent++;
      }
      // Lo que ya no está pendiente con hora (hecho, borrado, sin hora) sale del calendario
      for (const ev of byTask.values()) await gapi(token, `/calendars/${encodeURIComponent(cal)}/events/${ev.id}`, { method: 'DELETE' }).catch(() => {});
    }
    saveGopt({ last: Date.now() });
    setGcalStatus(`✓ Sincronizado: ${got} ${got === 1 ? 'evento actualizado' : 'eventos actualizados'}${gone ? `, ${gone} quitados` : ''}${o.export ? `, ${sent} ${sent === 1 ? 'tarea enviada' : 'tareas enviadas'}` : ''}.`);
    render();
  } catch (e) { setGcalStatus('✗ ' + e.message); logError(e.message, 'Google Calendar'); }
  finally { gBusy = false; if (!$('#gcalSheet').hidden) renderGcal(); }
}
function saveGopt(p) { extra.prefs = { ...extra.prefs, gcal: { ...gopt(), ...p } }; store.saveExtra('prefs').catch(writeFailed); }
function setGcalStatus(s) { gcalMsg = s; if (!$('#gcalSheet').hidden) renderGcal(); }
function renderGcal() {
  const o = gopt(), conn = !!o.last;
  document.querySelectorAll('[data-gopt]').forEach(b => b.setAttribute('aria-checked', !!o[b.dataset.gopt]));
  $('#gcalStatus').textContent = gcalMsg || (conn ? `Última sincronización: ${new Date(o.last).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : firebaseConfig.googleClientId ? 'Aún no está conectado.' : 'Falta configurar el permiso de Google para esta app.');
  $('#gcalSync').textContent = gBusy ? 'Sincronizando…' : conn ? 'Sincronizar ahora' : 'Conectar y sincronizar';
  $('#gcalSync').disabled = gBusy || !firebaseConfig.googleClientId;
  $('#gcalOff').hidden = !conn;
}
$('#openGcal').addEventListener('click', () => { gcalMsg = ''; renderGcal(); openSheet('#gcalSheet'); });
$('#gcalSync').addEventListener('click', () => syncGcal(true));
document.querySelectorAll('[data-gopt]').forEach(b => b.addEventListener('click', () => { saveGopt({ [b.dataset.gopt]: !gopt()[b.dataset.gopt] }); renderGcal(); }));
$('#gcalOff').addEventListener('click', () => {
  const t = gToken(); if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
  try { localStorage.removeItem('gcal-token'); } catch {}
  saveGopt({ last: 0 }); gcalMsg = 'Desconectado. Las tareas que ya trajiste se quedan en la app.'; renderGcal();
});
// Al abrir la app, si el permiso de la última hora sigue valiendo, sincroniza sola (como mucho cada 10 min)
function autoGcal() {
  if (gAuto || !loaded || !store.fb || !gToken()) return;
  gAuto = true;
  if (Date.now() - (gopt().last || 0) > 10 * 60000) syncGcal(false);
}

// ---------- Ayuda, secciones y bienvenida ----------
function renderHelp() {
  $('#sectionList').innerHTML = SECTIONS.map(([id, n, d]) => `<div class="secrow"><span><b>${n}</b><small>${d}</small></span><button type="button" class="switch" role="switch" aria-checked="${on(id)}" data-sec="${id}" aria-label="${n}"></button></div>`).join('');
  let errs = []; try { errs = JSON.parse(localStorage.getItem(EKEY) || '[]'); } catch {}
  $('#errInfo').textContent = errs.length ? `${errs.length} errores guardados en este dispositivo. Si algo falla, copia el registro y pásamelo.` : 'No hay errores. ¡Todo bien!';
  $('#errList').hidden = !errs.length;
  $('#errList').textContent = errs.slice().reverse().map(e => `${e.at.slice(0, 16).replace('T', ' ')} · ${e.msg} (${e.where})`).join('\n');
  $('#appVersion').textContent = `Versión ${document.documentElement.dataset.v || ''} · ${navigator.onLine ? 'con conexión' : 'sin conexión'}`;
}
$('#openHelp').addEventListener('click', () => { renderHelp(); openSheet('#helpSheet'); });
$('#sectionList').addEventListener('click', e => {
  const b = e.target.closest('[data-sec]'); if (!b) return;
  const off = new Set(extra.prefs.off || []); off.has(b.dataset.sec) ? off.delete(b.dataset.sec) : off.add(b.dataset.sec);
  extra.prefs = { ...extra.prefs, off: [...off] }; store.saveExtra('prefs').catch(writeFailed); renderHelp(); render();
});
$('#errCopy').addEventListener('click', async () => {
  const t = $('#errList').textContent || 'Sin errores';
  try { await navigator.clipboard.writeText(t); $('#errInfo').textContent = 'Copiado.'; } catch { const r = document.createRange(); r.selectNodeContents($('#errList')); getSelection().removeAllRanges(); getSelection().addRange(r); }
});
$('#errClear').addEventListener('click', () => { try { localStorage.removeItem(EKEY); } catch {} renderHelp(); });
$('#showWelcome').addEventListener('click', () => openSheet('#welcomeSheet'));
$('#welcomeDone').addEventListener('click', () => { extra.prefs = { ...extra.prefs, welcomed: true }; store.saveExtra('prefs').catch(writeFailed); closeSheets(); });
// La bienvenida sale una vez por cuenta (y no a quien ya tenía tareas antes de esta versión)
let welcomeChecked = false;
function maybeWelcome(isNew) {
  if (welcomeChecked || extra.prefs.welcomed) return; welcomeChecked = true;
  if (!isNew || tasks.length > 3) { extra.prefs = { ...extra.prefs, welcomed: true }; store.saveExtra('prefs').catch(writeFailed); return; }
  setTimeout(() => { if (!document.querySelector('.sheet.show')) openSheet('#welcomeSheet'); }, 800);
}

function renderLook() {
  document.querySelectorAll('#lookTheme [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === look.theme));
  $('#lookAccent').innerHTML = Object.entries(ACCENTS).map(([k, v]) =>
    `<button type="button" class="chip" data-v="${k}" aria-pressed="${look.accent === k}"><span class="dot" style="background:${v.l[0]};width:14px;height:14px"></span>${cap(k)}</button>`).join('');
}
const saveLook = () => { try { localStorage.setItem('mis-tareas-look', JSON.stringify(look)); } catch {} applyLook(); renderLook(); };
$('#openLook').addEventListener('click', () => { renderLook(); openSheet('#lookSheet'); });
$('#lookTheme').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { look.theme = b.dataset.v; saveLook(); } });
$('#lookAccent').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { look.accent = b.dataset.v; saveLook(); } });

// ---------- Libros y películas: lo que quiero leer o ver, lo que estoy leyendo y lo terminado ----------
// Por defecto, orden alfabético por título; se busca y se filtra por autor (o dirección), categoría y páginas (o año)
const sortKey = v => (v || '').replace(/^[^\p{L}\p{N}]+/u, '');
const bcmp = (x, z) => sortKey(x).localeCompare(sortKey(z), 'es', { sensitivity: 'base', numeric: true });
const STAR = n => '★'.repeat(n) + '☆'.repeat(5 - n);
function saveItem(kind, b) {
  const l = shelf[kind].items, i = l.findIndex(x => x.id === b.id); if (i >= 0) l[i] = b; else l.push(b);
  store.putItem(kind, b).catch(writeFailed);
}
function numOK(kind, b, f) {
  if (!f) return true;
  if (kind === 'books') return f === 'x' ? !b.pages : !b.pages ? false : f === 's' ? b.pages < 200 : f === 'm' ? b.pages <= 400 : b.pages > 400;
  if (f === 'x') return !b.year; if (!b.year) return false;
  return f === 'old' ? b.year < 1970 : f === '2020' ? b.year >= 2020 : b.year >= +f && b.year < +f + 10;
}
function itemMatch(kind, b) {
  const F = shelf[kind].f, q = fold(F.q.trim());
  return (!q || fold(`${b.title} ${b.author} ${b.genre} ${b.notes} ${b.year || ''}`).includes(q))
    && (!F.author || b.author === F.author) && (!F.genre || b.genre === F.genre) && numOK(kind, b, F.num);
}
function itemSort(kind, list) {
  const s = shelf[kind].f.sort, k = SHELF[kind].num;
  return list.sort((x, z) => s === 'author' ? bcmp(x.author || '￿', z.author || '￿') || bcmp(x.title, z.title)
    : s === 'num' ? (x[k] || 1e9) - (z[k] || 1e9) || bcmp(x.title, z.title)
    : s === 'recent' ? z.order - x.order : bcmp(x.title, z.title));
}
const itemSub = (kind, b) => [b.author, b.genre, kind === 'books' && b.year ? b.year : '', b[SHELF[kind].num] ? `${b[SHELF[kind].num]}${SHELF[kind].unit ? ' ' + SHELF[kind].unit : ''}` : ''].filter(Boolean).join(' · ');
// La portada pequeña al lado de cada libro o película (si aún no hay, un hueco del mismo tamaño)
const bthumb = b => b.cover ? `<img class="bthumb" src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-bact="edit" onerror="this.replaceWith(Object.assign(document.createElement('span'), { className: 'bthumb ph' }))">` : '<span class="bthumb ph" data-bact="edit"></span>';
function itemEditHTML(kind, b) {
  const C = SHELF[kind];
  return `<div class="editbox" data-bid="${b.id}">
    <input class="inp" type="text" data-bf="title" value="${esc(b.title)}" placeholder="Título" aria-label="Título">
    <div class="grid2"><input class="inp" type="text" data-bf="author" value="${esc(b.author)}" placeholder="${C.whoPh}" aria-label="${C.who}" list="${kind}Who"><input class="inp" type="number" inputmode="numeric" data-bf="${C.num}" value="${b[C.num] || ''}" placeholder="${C.numPh}" aria-label="${C.numLabel}"></div>
    <div class="${kind === 'books' ? 'grid2' : ''}"><input class="inp" type="text" data-bf="genre" value="${esc(b.genre)}" placeholder="${C.genrePh}" aria-label="Categoría" list="${kind}Genres">${kind === 'books' ? `<input class="inp" type="number" inputmode="numeric" data-bf="year" value="${b.year || ''}" placeholder="Año" aria-label="Año">` : ''}</div>
    <div class="bcover">${b.cover ? `<img src="${esc(b.cover)}" alt="Portada" referrerpolicy="no-referrer">` : '<span class="bthumb ph"></span>'}<div class="bcbtns"><button type="button" class="btn small" data-bact="othercover"${coverBusy === b.id ? ' disabled' : ''}>${coverBusy === b.id ? 'Buscando…' : b.cover ? 'Buscar otra portada' : 'Buscar portada'}</button>${b.cover ? '<button type="button" class="btn ghost small" data-bact="nocover">Quitar la portada</button>' : ''}</div></div>
    <button type="button" class="btn ghost small" data-bact="lookup">✨ Buscar los datos que faltan</button>
    <div class="chips">${C.editSt.map(([v, l]) => `<button type="button" class="chip ${b.status === v ? 'on' : ''}" data-bact="status" data-v="${v}">${l}</button>`).join('')}</div>
    ${b.status === 'read' ? `<div class="stars" aria-label="Valoración">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${(b.rating || 0) >= n ? 'on' : ''}" data-bact="rate" data-v="${n}" aria-label="${n} estrellas">★</button>`).join('')}</div>` : ''}
    <textarea class="inp" data-bf="notes" placeholder="Notas, citas, quién te lo recomendó…" aria-label="Notas">${esc(b.notes)}</textarea>
    ${linksHTML([], { k: kind, id: b.id }).replace(/data-unlink[^>]*>✕<\/button>/g, '>')}
    <div class="grid2"><button type="button" class="btn danger small" data-bact="del">Borrar</button><button type="button" class="btn primary small" data-bact="close">Listo</button></div></div>`;
}
function renderShelf(kind) {
  const C = SHELF[kind], S = shelf[kind], F = S.f, items = S.items;
  if (!S.tab || !C.st[S.tab]) S.tab = 'want';
  const uniq = k => [...new Set(items.map(b => b[k]).filter(Boolean))].sort(bcmp);
  const authors = uniq('author'), genres = uniq('genre');
  if (F.author && !authors.includes(F.author)) F.author = '';
  if (F.genre && !genres.includes(F.genre)) F.genre = '';
  const sel = (k, label, opts) => `<label class="field"><span class="label">${label}</span><select class="inp" data-bfil="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}"${F[k] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const active = ['author', 'genre', 'num'].filter(k => F[k]).length;
  const missing = items.filter(b => needsLookup(kind, b)).length;
  const tabs = Object.entries(C.st).map(([st, label]) => `<button type="button" class="seg ${S.tab === st ? 'on' : ''}" data-bact="tab" data-v="${st}">${label}<span>${items.filter(b => b.status === st).length}</span></button>`).join('');
  $(C.body).innerHTML = `${S.adding ? `<form class="box-card" data-shelfadd autocomplete="off">
      <input class="inp" type="text" data-add="title" placeholder="${C.add}" aria-label="Título" maxlength="200">
      <div class="grid2"><input class="inp" type="text" data-add="author" placeholder="${C.whoPh} (opcional)" aria-label="${C.who}" list="${kind}Who"><input class="inp" type="number" inputmode="numeric" data-add="${C.num}" placeholder="${C.numPh}" aria-label="${C.numLabel}"></div>
      <input class="inp" type="text" data-add="genre" placeholder="Categoría (opcional)" aria-label="Categoría" list="${kind}Genres">
      <div class="chips">${C.addSt.map(([v, l]) => `<button type="button" class="chip ${S.addSt === v ? 'on' : ''}" data-bact="addst" data-v="${v}">${l}</button>`).join('')}</div>
      <p class="hint">Lo que dejes vacío (${C.who.toLowerCase()}, año y categoría) lo busco yo.</p>
      <div class="grid2"><button class="btn" type="button" data-bact="canceladd">Cancelar</button><button class="btn primary" type="submit">Añadir</button></div></form>` : ''}
    <datalist id="${kind}Who">${authors.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="${kind}Genres">${genres.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div class="segs">${tabs}</div>
    ${items.length > 1 && S.tab !== 'reading' ? `<div class="segs mini shelfview"><button type="button" class="seg ${shelfView(kind) === 'list' ? 'on' : ''}" data-bact="view" data-v="list">☰ Lista</button><button type="button" class="seg ${shelfView(kind) === 'covers' ? 'on' : ''}" data-bact="view" data-v="covers">▦ Portadas</button></div>` : ''}
    ${items.length ? `<div class="bfilter">${items.length >= 6 || F.q || active ? `
      <input class="inp" type="search" data-search value="${esc(F.q)}" placeholder="🔍 Buscar por título, ${C.who.toLowerCase()} o categoría" aria-label="Buscar">
      <details class="box-card"${active ? ' open' : ''}><summary>Filtros y orden${active ? ` · ${active}` : ''}</summary>
        <div class="grid2">${sel('author', C.who, [['', 'Todos'], ...authors.map(x => [x, x])])}${sel('genre', 'Categoría', [['', 'Todas'], ...genres.map(x => [x, x])])}</div>
        <div class="grid2">${sel('num', C.numLabel, Object.entries(C.numF))}${sel('sort', 'Ordenar por', [['title', 'Título (A–Z)'], ['author', C.who], ['num', C.numLabel], ['recent', 'Añadidos hace poco']])}</div>
        ${active ? '<button type="button" class="btn ghost small" data-bact="clearf">Quitar filtros</button>' : ''}
      </details>` : ''}
      ${missing ? `<button type="button" class="btn ghost small" data-bact="fillall" ${lookupRun[kind] ? 'disabled' : ''}>${lookupRun[kind] ? `✨ Buscando… ${lookupRun[kind]}` : `✨ Completar los datos que faltan (${missing})`}</button>` : ''}</div>` : ''}
    <div class="shelflists"></div>
    ${S.adding ? '' : `<button type="button" class="shelffab" data-bact="fab" aria-label="${C.add}">+</button>`}`;
  renderShelfLists(kind);
  if (S.adding) $(C.body).querySelector('[data-add=title]')?.focus();
}
function renderShelfLists(kind) {
  const C = SHELF[kind], S = shelf[kind], F = S.f, y = todayISO().slice(0, 4);
  const filtering = F.q.trim() || F.author || F.genre || F.num;
  const list = itemSort(kind, S.items.filter(b => b.status === S.tab && itemMatch(kind, b)));
  const box = $(C.body).querySelector('.shelflists');
  if (!list.length) { box.innerHTML = `<p class="hint">${filtering ? 'Nada coincide con la búsqueda.' : S.tab === 'want' ? C.emptyWant : S.tab === 'reading' ? 'Nada ahora mismo. Empieza uno de “Quiero leer”.' : 'Todavía nada. Cuando termines uno, aparecerá aquí.'}</p>`; return; }
  let h = '';
  if (S.tab !== 'reading' && shelfView(kind) === 'covers') {
    const ob = S.open ? S.items.find(b => b.id === S.open) : null;
    box.innerHTML = (ob ? `<div class="covedit">${itemEditHTML(kind, ob)}</div>` : '') + `<div class="covers">${list.map(b => `<button type="button" class="cov${S.open === b.id ? ' on' : ''}" data-bid="${b.id}" data-bact="edit">${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="cph">${esc(b.title)}</span><b>${esc(b.title)}</b><small>${esc(b.author || '')}${b.rating ? ' · ' + '★'.repeat(b.rating) : ''}</small></button>`).join('')}</div>`;
    return;
  }
  if (S.tab === 'reading') h = `<div class="books">${list.map(b => {
    const pct = b.pages ? Math.round(b.page / b.pages * 100) : null;
    return `<div class="book reading" data-bid="${b.id}">
      <div class="bhead">${bthumb(b)}<span><b>${esc(b.title)}</b><small>${esc(itemSub(kind, b))}${b.started ? ` · desde ${friendlyDate(b.started).toLowerCase()}` : ''}</small></span><button type="button" class="iconbtn" data-bact="edit" aria-label="Editar ${esc(b.title)}">${PENCIL}</button></div>
      ${b.pages ? `<div class="bbar"><i style="width:${pct}%"></i></div>` : ''}
      <div class="bpage"><span>Página</span><input class="inp" type="number" inputmode="numeric" data-bf="page" value="${b.page || ''}" placeholder="0" aria-label="Página por la que vas"><span>${b.pages ? `de ${b.pages} · ${pct}%` : ''}</span><button type="button" class="btn small" data-bact="plus">+10</button></div>
      <button type="button" class="btn primary small" data-bact="finish">✓ Lo he terminado</button>
      ${S.open === b.id ? itemEditHTML(kind, b) : ''}</div>`;
  }).join('')}</div>`;
  else if (S.tab === 'want') {
    const btn = kind === 'books' ? '<button type="button" class="btn small" data-bact="start">Empezar</button>' : '<button type="button" class="btn small" data-bact="finish">✓ Vista</button>';
    h = `<div class="books">${list.map(b => `<div data-bid="${b.id}"><div class="brow">${bthumb(b)}<span data-bact="edit"><b>${esc(b.title)}</b><small>${esc(itemSub(kind, b)) || '&nbsp;'}</small></span>${btn}</div>${S.open === b.id ? itemEditHTML(kind, b) : ''}</div>`).join('')}</div>`;
  } else {
    const thisYear = S.items.filter(b => b.status === 'read' && (b.finished || '').startsWith(y)).length;
    h = `${thisYear && !filtering ? `<p class="hint">${thisYear} en ${y}</p>` : ''}<div class="books">${list.map(b => `<div data-bid="${b.id}"><div class="brow">${bthumb(b)}<span data-bact="edit"><b>${esc(b.title)}</b><small>${esc(itemSub(kind, b))}${b.finished ? `${itemSub(kind, b) ? ' · ' : ''}${parseISO(b.finished).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })}` : ''}</small></span>${b.rating ? `<span class="stars ro" aria-label="${b.rating} de 5">${STAR(b.rating)}</span>` : '<span></span>'}</div>${S.open === b.id ? itemEditHTML(kind, b) : ''}</div>`).join('')}</div>`;
  }
  box.innerHTML = h;
}
// --- Buscar los datos que faltan: libros en Open Library y películas en Wikidata (solo se envía el título) ---
const BOOK_G = [[/science fiction|ciencia ficci|dystopi/i, 'Ciencia ficción'], [/classic|cl[aá]sic|nobel|literatura (espa|latino|rusa|francesa)|spanish literature|colombian|russian literature/i, 'Clásicos'], [/fantasy fiction|epic fantasy|romance fiction|love stor|romantasy/i, 'Fantasía y romance'], [/poetry|poes|poemas/i, 'Poesía'],
  [/\bplays?\b|teatro|drama \(/i, 'Teatro'], [/mytholog|mitolog/i, 'Mitología'], [/autobiograph|biograph|memoir|biograf/i, 'Biografías y autobiografías'],
  [/invest|finance|financ|money|dinero|wealth|stock|bolsa/i, 'Inversión y finanzas'], [/business|management|leadership|negocio|liderazgo|sales|selling|negotiat|marketing/i, 'Negocios y liderazgo'],
  [/psycholog|psicolog/i, 'Psicología'], [/self-help|self help|success|personal development|autoayuda|motivation|habit|superaci/i, 'Desarrollo personal'],
  [/philosoph|filosof|stoic/i, 'Filosofía'], [/spiritual|religio|meditat|espiritual|mystic|esoter/i, 'Espiritualidad'], [/mathemat|matem/i, 'Matemáticas'],
  [/physics|astronom|science|cosmolog|biolog|ciencia|f[ií]sica/i, 'Ciencia'], [/history|histor/i, 'Historia'], [/politic|pol[ií]tica|sociolog/i, 'Política y sociedad'],
  [/health|nutrition|fitness|diet|salud|bodybuild/i, 'Salud y deporte'], [/fiction|novel|ficci/i, 'Novela']];
const MOVIE_G = [[/animaci|animat|anime/i, 'Animación'], [/ciencia ficci|science fiction/i, 'Ciencia ficción'], [/terror|horror/i, 'Terror'], [/b[eé]lic|war film|guerra/i, 'Bélica'],
  [/musical/i, 'Musical'], [/comedia rom|romantic comedy/i, 'Comedia romántica'], [/rom[aá]ntic|romance/i, 'Romance'], [/thriller|suspense|suspens/i, 'Thriller'],
  [/crim|gangster|g[aá]ngster|mafia|polic/i, 'Crimen'], [/hist[oó]ric|biogr|biopic|[eé]poca/i, 'Histórica'], [/fantas/i, 'Fantasía'], [/aventura|adventure/i, 'Aventuras'],
  [/acci[oó]n|action|superh/i, 'Acción'], [/comedia|comedy/i, 'Comedia'], [/drama/i, 'Drama']];
const pickGenre = (map, texts) => { const all = texts.join(' | '); for (const [rx, g] of map) if (rx.test(all)) return g; return ''; };
const needsLookup = (kind, b) => !b.looked && (!b.author || !b.year || !b.genre || (kind === 'books' && !b.pages));
const lookupRun = {};
async function findBook(b) {
  const q = new URLSearchParams({ q: `${b.title} ${b.author || ''}`.trim(), fields: 'title,author_name,first_publish_year,subject,number_of_pages_median,cover_i', limit: '5' });
  const r = await fetch('https://openlibrary.org/search.json?' + q); if (!r.ok) throw new Error('openlibrary ' + r.status);
  const docs = (await r.json()).docs || [], d = docs.find(x => x.author_name?.length) || docs[0]; if (!d) return {};
  const cv = (d.cover_i ? d : docs.find(x => x.cover_i))?.cover_i;
  return { author: d.author_name?.[0] || '', year: d.first_publish_year || null, pages: d.number_of_pages_median || null, genre: pickGenre(BOOK_G, d.subject || []), cover: cv ? `https://covers.openlibrary.org/b/id/${cv}-M.jpg` : '' };
}
async function wdApi(p) { const r = await fetch('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ format: 'json', origin: '*', ...p })); if (!r.ok) throw new Error('wikidata ' + r.status); return r.json(); }
async function findMovie(b) {
  const s = await wdApi({ action: 'wbsearchentities', search: b.title.replace(/\s*\(saga\)\s*$/i, ''), language: 'es', uselang: 'es', type: 'item', limit: '8' });
  const hit = (s.search || []).find(x => /pel[ií]cula|film/i.test(x.description || '')); if (!hit) return {};
  const ent = (await wdApi({ action: 'wbgetentities', ids: hit.id, props: 'claims|sitelinks' })).entities[hit.id], e = ent.claims || {};
  const ids = k => (e[k] || []).map(c => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
  const years = (e.P577 || []).map(c => parseInt(String(c.mainsnak?.datavalue?.value?.time || '').slice(1, 5))).filter(Boolean);
  const dir = ids('P57').slice(0, 2), gen = ids('P136').slice(0, 8), want = [...dir, ...gen];
  const lab = want.length ? (await wdApi({ action: 'wbgetentities', ids: want.join('|'), props: 'labels', languages: 'es|mul|en' })).entities : {};
  const L = id => lab[id]?.labels?.es?.value || lab[id]?.labels?.mul?.value || lab[id]?.labels?.en?.value || '';
  let cover = '';
  for (const lang of ['en', 'es']) { const t = ent.sitelinks?.[lang + 'wiki']?.title; if (t && !cover) cover = await wikiThumb(t, lang).catch(() => ''); }
  return { author: dir.map(L).filter(Boolean).join(' y '), year: years.length ? Math.min(...years) : null, genre: pickGenre(MOVIE_G, gen.map(L)), cover };
}
async function wikiThumb(title, lang) {
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', titles: title, prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '320', pilicense: 'any', format: 'json', origin: '*' }));
  if (!r.ok) return '';
  const p = Object.values((await r.json()).query?.pages || {})[0];
  return /^https:\/\/upload\.wikimedia\.org\//.test(p?.thumbnail?.source || '') ? p.thumbnail.source : '';
}
// Todas las portadas que encuentro para un libro o una película (para poder elegir otra)
async function coverOptions(kind, b) {
  if (kind === 'books') {
    const q = new URLSearchParams({ q: `${b.title} ${b.author || ''}`.trim(), fields: 'cover_i,edition_count', limit: '15' });
    const r = await fetch('https://openlibrary.org/search.json?' + q); if (!r.ok) throw new Error('openlibrary ' + r.status);
    return [...new Set(((await r.json()).docs || []).map(d => d.cover_i).filter(Boolean))].map(id => `https://covers.openlibrary.org/b/id/${id}-M.jpg`);
  }
  const out = [], f = await findMovie(b).catch(() => ({})); if (f.cover) out.push(f.cover);
  for (const [lang, t] of [['es', b.title], ['en', b.title], ['es', `${b.title} (película)`], ['en', `${b.title} (film)`]]) { const u = await wikiThumb(t, lang).catch(() => ''); if (u) out.push(u); }
  return [...new Set(out)];
}
let coverBusy = null;
const coverSeen = {};
async function otherCover(kind, b) {
  coverBusy = b.id; renderShelf(kind);
  try {
    const opts = await coverOptions(kind, b), seen = coverSeen[b.id] ||= new Set(b.cover ? [b.cover] : []);
    let next = opts.find(u => !seen.has(u));
    if (!next && opts.length) { seen.clear(); if (b.cover) seen.add(b.cover); next = opts.find(u => u !== b.cover); }
    const cur = shelf[kind].items.find(x => x.id === b.id) || b;
    if (next) { seen.add(next); saveItem(kind, { ...cur, cover: next, cl: true }); showToast(opts.length > 1 ? `Portada ${[...opts].indexOf(next) + 1} de ${opts.length}` : 'Solo he encontrado esta portada'); }
    else showToast(b.cover ? 'No he encontrado otra portada' : 'No he encontrado ninguna portada');
  } catch (e) { logError(e.message, 'portadas'); showToast('No se pudo buscar ahora (¿sin conexión?)'); }
  coverBusy = null; if (!$(SHELF[kind].sheet).hidden) renderShelf(kind);
}
// Portadas que faltan: se buscan solas al abrir Libros o Películas
const needsCover = b => !b.cover && !b.cl;
async function fillCovers(kind, quiet = false) {
  if (lookupRun[kind]) return;
  const list = shelf[kind].items.filter(needsCover); let n = 0, got = 0, fails = 0;
  for (const b of list) {
    lookupRun[kind] = `${++n}/${list.length}`; if (!$(SHELF[kind].sheet).hidden) renderShelf(kind);
    try { const f = await (kind === 'books' ? findBook(b) : findMovie(b)), cur = shelf[kind].items.find(x => x.id === b.id) || b; if (f.cover) got++; saveItem(kind, { ...cur, cover: cur.cover || f.cover || '', cl: true }); }
    catch (e) { fails++; logError(e.message, 'portadas'); if (fails > 4) break; }
    await new Promise(r => setTimeout(r, 300));
  }
  lookupRun[kind] = ''; if (!$(SHELF[kind].sheet).hidden) renderShelf(kind);
  if (!quiet) showToast(fails > 4 ? 'No se pudo buscar ahora (¿sin conexión?). Prueba más tarde.' : `Portadas encontradas: ${got} de ${n}`);
  else if (got) showToast(`${got === 1 ? 'He puesto 1 portada' : `He puesto ${got} portadas`}`);
}
const autoCovers = kind => { if (navigator.onLine !== false && shelf[kind].items.some(needsCover)) fillCovers(kind, true); };
// Rellena solo lo que está vacío; devuelve qué ha completado
async function lookupItem(kind, b) {
  const found = await (kind === 'books' ? findBook(b) : findMovie(b));
  const cur = shelf[kind].items.find(x => x.id === b.id) || b, upd = { ...cur, looked: true }, got = [];
  if (!cur.author && found.author) { upd.author = found.author; got.push(SHELF[kind].who.toLowerCase()); }
  if (!cur.year && found.year) { upd.year = found.year; got.push('año'); }
  if (!cur.genre && found.genre) { upd.genre = found.genre; got.push('categoría'); }
  if (kind === 'books' && !cur.pages && found.pages) { upd.pages = found.pages; got.push('páginas'); }
  if (!cur.cover && found.cover) { upd.cover = found.cover; got.push('portada'); }
  upd.cl = true;
  saveItem(kind, upd);
  return got;
}
async function fillAll(kind) {
  if (lookupRun[kind]) return;
  const list = shelf[kind].items.filter(b => needsLookup(kind, b)); let n = 0, fails = 0;
  for (const b of list) {
    lookupRun[kind] = `${++n}/${list.length}`; if (!$(SHELF[kind].sheet).hidden) renderShelf(kind);
    try { await lookupItem(kind, b); } catch (e) { fails++; logError(e.message, 'buscar datos'); if (fails > 4) break; }
    await new Promise(r => setTimeout(r, 350));
  }
  lookupRun[kind] = ''; if (!$(SHELF[kind].sheet).hidden) renderShelf(kind);
  showToast(fails > 4 ? 'No se pudo buscar ahora (¿sin conexión?). Prueba más tarde.' : `Datos buscados para ${n} ${kind === 'books' ? 'libros' : 'películas'}`);
}
for (const kind in SHELF) {
  const body = $(SHELF[kind].body), S = shelf[kind];
  body.addEventListener('input', e => { if (e.target.matches('[data-search]')) { S.f.q = e.target.value; renderShelfLists(kind); } });
  body.addEventListener('change', e => {
    const k = e.target.dataset.bfil; if (k) { S.f[k] = e.target.value; renderShelf(kind); return; }
    const f = e.target.dataset.bf; if (!f) return;
    const b = S.items.find(x => x.id === e.target.closest('[data-bid]')?.dataset.bid); if (!b) return;
    const v = e.target.value.trim();
    if (f === 'title' && !v) { e.target.value = b.title; return; }
    saveItem(kind, { ...b, [f]: ['pages', 'page', 'year'].includes(f) ? Number(v) || 0 : v });
    if (['page', 'pages', 'year', 'author', 'genre', 'title'].includes(f)) renderShelf(kind);
  });
  body.addEventListener('click', e => {
    const el = e.target.closest('[data-bact]'); if (!el) return;
    const act = el.dataset.bact;
    if (act === 'clearf') { S.f = { ...S.f, author: '', genre: '', num: '' }; renderShelf(kind); return; }
    if (act === 'tab') { S.tab = el.dataset.v; S.open = null; renderShelf(kind); return; }
    if (act === 'fab') { S.adding = true; S.addSt = S.tab; renderShelf(kind); $(SHELF[kind].sheet).scrollTop = 0; return; }
    if (act === 'canceladd') { S.adding = false; renderShelf(kind); return; }
    if (act === 'fillall') { fillAll(kind); return; }
    if (act === 'fillcovers') { fillCovers(kind); return; }
    if (act === 'othercover' || act === 'nocover') { const b = S.items.find(x => x.id === el.closest('[data-bid]')?.dataset.bid); if (!b) return; if (act === 'nocover') { saveItem(kind, { ...b, cover: '', cl: true }); renderShelf(kind); } else otherCover(kind, b); return; }
    if (act === 'view') { lsSet('shelf-view-' + kind, el.dataset.v); S.open = null; renderShelf(kind); return; }
    if (act === 'addst') { S.addSt = el.dataset.v; body.querySelectorAll('[data-bact=addst]').forEach(c => c.classList.toggle('on', c === el)); return; }
    const b = S.items.find(x => x.id === el.closest('[data-bid]')?.dataset.bid); if (!b) return;
    const today = todayISO();
    if (act === 'edit') { S.open = S.open === b.id ? null : b.id; if (S.open && shelfView(kind) === 'covers') setTimeout(() => $(SHELF[kind].body).querySelector('.covedit')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30); }
    else if (act === 'close') S.open = null;
    else if (act === 'lookup') { el.disabled = true; el.textContent = '✨ Buscando…'; lookupItem(kind, { ...b, looked: false }).then(got => { showToast(got.length ? `Completado: ${got.join(', ')}` : 'No he encontrado más datos'); renderShelf(kind); }).catch(() => { showToast('No se pudo buscar ahora. Prueba más tarde.'); renderShelf(kind); }); return; }
    else if (act === 'start') { saveItem(kind, { ...b, status: 'reading', started: today }); showToast(`📖 Empiezas “${b.title}”`); }
    else if (act === 'plus') saveItem(kind, { ...b, page: b.pages ? Math.min(b.pages, (b.page || 0) + 10) : (b.page || 0) + 10 });
    else if (act === 'finish') { saveItem(kind, { ...b, status: 'read', finished: today, ...(kind === 'books' ? { page: b.pages || b.page } : {}) }); S.open = b.id; showToast(kind === 'books' ? '🎉 ¡Terminado! Ponle nota si quieres' : '🍿 ¡Vista! Ponle nota si quieres'); }
    else if (act === 'status') { const st = el.dataset.v; saveItem(kind, { ...b, status: st, started: st !== 'want' ? (b.started || today) : b.started, finished: st === 'read' ? (b.finished || today) : '' }); }
    else if (act === 'rate') saveItem(kind, { ...b, rating: b.rating === Number(el.dataset.v) ? null : Number(el.dataset.v) });
    else if (act === 'del') { S.items = S.items.filter(x => x.id !== b.id); store.removeItem(kind, b.id).catch(writeFailed); S.open = null; showToast(`Borrado “${b.title}”`, () => { saveItem(kind, b); renderShelf(kind); }); }
    renderShelf(kind);
  });
  body.addEventListener('submit', e => {
    if (!e.target.matches('[data-shelfadd]')) return;
    e.preventDefault();
    const val = k => e.target.querySelector(`[data-add=${k}]`)?.value.trim() || '';
    const title = val('title'); if (!title) { e.target.querySelector('[data-add=title]').focus(); return; }
    const today = todayISO(), st = S.addSt, C = SHELF[kind];
    const item = { id: kind[0] + uid(), ...cleanItem(kind, { title, author: val('author'), genre: val('genre'), [C.num]: val(C.num), status: st, started: st !== 'want' ? today : '', finished: st === 'read' ? today : '', order: Date.now() }) };
    saveItem(kind, item);
    S.adding = false; S.tab = st; renderShelf(kind);
    // Lo que no has rellenado lo busco
    if (needsLookup(kind, item) || !item.cover) lookupItem(kind, item).then(got => { if (got.length) showToast(`“${title}”: completado ${got.join(', ')}`); if (!$(C.sheet).hidden) renderShelf(kind); }).catch(() => {});
  });
}

// ---------- Agenda ----------
// --- Planificar mi día: eliges qué harás hoy y ves si cabe en tus horas libres ---
const estMin = t => durationMin(t) || (Number(t.minutes) > 0 ? Number(t.minutes) : 30);
// Ocurrencias de las tareas que se repiten en un rango de días (sin crear tareas)
function ghostsIn(byCat, from, to) {
  const g = {};
  tasks.filter(t => byCat(t) && t.repeat && !t.done && t.date).forEach(t => {
    let d = t.date, n = 0;
    while (n++ < 400) { d = stepDate(t, d); if (d > to || (t.until && d > t.until)) break; if (d >= from) (g[d] ||= []).push(t); }
  });
  return g;
}
// --- Calendario del mes ---
// ---------- Calendario: día, varios días, mes, año y lista (como un calendario de verdad) ----------
// La Agenda es Semana o Mes; el día se abre tocándolo en el mes (Lista, 3 días y Año ya no existen)
let calMode = (() => { try { const m = localStorage.getItem('cal-mode'); return ['semana', 'mes'].includes(m) ? m : (innerWidth >= 820 ? 'semana' : 'mes'); } catch { return 'mes'; } })();
const CAL_MODES = [['semana', 'Semana'], ['mes', 'Mes']];
const lsNum = (k, d) => { try { const v = Number(localStorage.getItem(k)); return v > 0 ? v : d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
// La semana son 7 días; lo que mide cada hora se cambia pellizcando a lo alto
let calN = 7, calPX = Math.min(160, Math.max(24, lsNum('cal-px2', 56)));
const calDate = () => calSel || (monthOffset ? monthDate(todayISO(), monthOffset, 1) : todayISO());
const calPrefs = () => ({ weekNums: innerWidth >= 820, noWeekend: false, ...(extra.prefs?.cal || {}) });
const isWE = d => [0, 6].includes(parseISO(d).getDay());
function gridDays() {
  if (calMode === 'dia') return [calDate()];
  if (calN >= 7) { const mon = mondayOf(calDate()), w = [...Array(7)].map((_, i) => addDays(mon, i)); return calPrefs().noWeekend ? w.filter(d => !isWE(d)) : w; }
  return [...Array(calN)].map((_, i) => addDays(calDate(), i));
}
const ageOn = (t, d) => t.born && d ? Number(d.slice(0, 4)) - t.born : null;
// Lo de un día: tareas (sin las grandes con partes), repeticiones futuras y rutinas
function calDayItems(byCat, d) {
  const today = todayISO(), gh = ghostsIn(byCat, d, d)[d] || [];
  const list = [...tasks.filter(t => byCat(t) && t.date === d && (!children(t.id).length || (t.time && !t.parentId))), ...gh.map(t => ({ ...t, ghost: true }))];
  const timed = [], allDay = [];
  list.forEach(t => {
    const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null, age = ageOn(t, d);
    const it = { id: t.id, title: (t.cat === 'cumple' ? '🎂 ' : '') + (par ? par.title : t.title) + (age ? ` (${age})` : ''), sub: par ? t.title : '', color: taskColor(t), sig: taskSig(t), exam: isExam(t), done: !!t.done && !t.ghost, ghost: !!t.ghost, loc: t.loc || '', flag: !!t.flag };
    if (!t.time) { allDay.push(it); return; }
    const s = toMin(t.time); let e = t.endTime ? toMin(t.endTime) : s + 60; if (e <= s) e += 1440;
    timed.push({ ...it, s, e });
  });
  habits.filter(h => h.kind === 'routine' && applies(h, d) && !rtFree(h)).forEach(h => {
    const s = toMin(stepTimes(h)[0]), last = toMin(stepTimes(h).pop());
    timed.push({ id: h.id, routine: true, title: h.name, sub: '', color: 'var(--accent)', s, e: Math.max(s + 30, last + 30), done: d === today && stepsToday(h).length === h.steps.length });
  });
  habits.filter(h => habitAt(h, d)).forEach(h => {
    const s = toMin(h.time);
    timed.push({ id: h.id, habit: true, title: h.name, sub: '', color: 'var(--k-verde)', s, e: s + Math.max(30, Math.min(h.minutes || 30, 240)), done: habitOK(h, d) });
  });
  return { timed: timed.sort((a, b) => a.s - b.s || a.e - b.e), allDay };
}
// Solo comparten ancho las cosas que coinciden entre sí; el resto del día sigue a todo lo ancho
const laneIt = items => { let group = [], ends = [], until = -1;
  const close = () => { group.forEach(i => { i.nl = ends.length; }); group = []; ends = []; };
  [...items].sort((a, b) => a.s - b.s).forEach(i => { if (i.s >= until) close();
    let l = ends.findIndex(e => e <= i.s); if (l < 0) { l = ends.length; ends.push(0); } ends[l] = i.e; i.lane = l; group.push(i); until = Math.max(until, i.e); });
  close(); };
// En la semana del móvil caben pocas letras: "Clase de Algorítmica" → "Algorítmica", "Examen de Cálculo III: tema 2" → "Examen Cálculo III"
const corto = t => { const a = String(t).split(/:| · | - /)[0].replace(/^(clases?|prácticas?|tutorías?) (de |del )?/i, '').split(/\s+/).filter(w => !/^(de|del|la|el|los|las|con|y|en|a|al|un|una|para|por)$/i.test(w)).join(' '); return cap(a) || t; };
// En una sola línea: la letra se encoge para que quepa la palabra y, si ni así, van las siglas
const oneLine = (i, w, h) => { const t = corto(i.title).match(/^\S+(?: (?:[IVX]+|\d+)(?=\s|$))?/)[0], fs = Math.min(15, (w - 5) / (t.length * .36)); return fs >= 11 ? [t, fs] : h >= 24 ? [corto(i.title), 12, 1] : [i.sig || siglas(i.title), 14]; };
const calBlock = (i, top, compact, slim) => { const nl = i.nl || 1, hpx = Math.max(18, (i.e - i.s) / 60 * calPX - 2), drag = !i.ghost && !i.routine && !i.habit, one = slim && nl === 1 && hpx < 28 ? oneLine(i, slim, hpx) : null;
  return `<button class="cblk${i.done ? ' done' : ''}${i.ghost ? ' ghost' : ''}${(i.e - i.s) / 60 * calPX < 34 ? ' short' : (i.e - i.s) / 60 * calPX < 84 ? ' mid' : ''}${i.exam ? ' exam' : ''}${slim ? ' slim' : ''}${slim && hpx < 28 ? one?.[2] ? ' two' : ' one' : ''}${i.past ? ' past' : ''}" title="${esc(i.title)}" aria-label="${esc([i.title, i.sub, hhmm(i.s)].filter(Boolean).join(', '))}" style="top:${top(i.s)}px;height:${Math.max(18, (i.e - i.s) / 60 * calPX - 2)}px;left:calc(100% * ${i.lane / nl} + 1px);width:calc(100% / ${nl} - ${slim ? 3 : 5}px);--c:${i.color}${slim ? `;--ln:${Math.max(1, Math.floor(hpx / 14))}${one ? `;--fs:${one[1].toFixed(1)}px` : ''}` : ''}" data-act="${i.routine ? 'rdetails' : i.habit ? 'hedit' : 'details'}" data-id="${i.id}"${drag ? ` data-cdrag="${i.id}" data-s="${i.s}" data-e="${i.e}"` : ''}>
  ${drag ? '<i class="cres t" data-ch="t"></i>' : ''}<b>${slim ? esc(nl > 1 ? i.sig || siglas(i.title) : one ? one[0] : corto(i.title)) : `${i.flag ? '🚩 ' : ''}${esc(i.title)}`}</b>${!slim && i.sub ? `<small>${esc(i.sub)}</small>` : ''}${slim ? '' : `<small class="ctime">${hhmm(i.s)}${!compact && i.loc ? ' · 📍 ' + esc(i.loc) : ''}</small>`}${drag ? '<i class="cres b" data-ch="b"></i>' : ''}</button>`; };
const wxTxt = (w, short) => w ? `<small class="wx" title="${w.max}° / ${w.min}°">${w.i}${short ? '' : ` ${w.max}°<span>/${w.min}°</span>`}</small>` : '';
// Sin hora: las partes de una misma tarea ese día van juntas en una que se despliega
const calGroups = new Set();
function allChips(list, d, multi) {
  const chip = (i, cls = '') => `<button class="cchip${cls}${i.done ? ' done' : ''}${i.ghost ? ' ghost' : ''}" style="--c:${i.color}" title="${esc(i.title)}" data-act="details" data-id="${i.id}"${i.ghost ? '' : ` data-cdrag="${i.id}" data-allday="1"`}>${(i.flag ? '🚩 ' : '') + esc(cls ? i.sub || i.title : i.title)}${!multi && !cls && i.sub ? ` · <small>${esc(i.sub)}</small>` : ''}</button>`;
  const byPar = new Map();
  list.forEach(i => { const p = !i.ghost && tasks.find(t => t.id === i.id)?.parentId; if (p) { if (!byPar.has(p)) byPar.set(p, []); byPar.get(p).push(i); } });
  const done = new Set();
  return list.map(i => {
    const p = !i.ghost && tasks.find(t => t.id === i.id)?.parentId, ms = p ? byPar.get(p) : null;
    if (!ms || ms.length < 2) return chip(i);
    if (done.has(p)) return ''; done.add(p);
    const k = d + '|' + p, open = calGroups.has(k), n = ms.filter(m => m.done).length;
    return `<button class="cchip cgrp${n === ms.length ? ' done' : ''}${open ? ' open' : ''}" style="--c:${i.color}" data-act="calgrp" data-d="${d}" data-k="${k}" aria-expanded="${open}" aria-label="${esc(i.title)}: ${ms.length} partes"><b>${multi ? ms.length : `${n}/${ms.length}`}</b> ${esc(i.title)}</button>` + (open ? ms.map(m => chip(m, ' cpart')).join('') : '');
  }).join('');
}
// Rejilla de horas (arriba lo que tiene hora; debajo, lo que no)
let calTog = ''; // en el móvil, el botón "6 sin hora" va arriba, junto a Semana y Mes
function calGridHTML(byCat, days) {
  const today = todayISO(), now = toMin(nowHM()), data = days.map(d => calDayItems(byCat, d)), all = data.flatMap(x => x.timed), narrow = days.length > 3 && innerWidth < 820;
  // En el móvil, la semana va de la primera a la última hora con algo y cabe entera en la pantalla (si no la has ampliado tú)
  const startH = Math.min(narrow ? 9 : 7, ...all.map(i => Math.floor(i.s / 60))), endH = Math.min(24, Math.max(narrow ? 21 : 23, ...all.map(i => Math.ceil(i.e / 60))));
  if (!lsGet('cal-px2')) calPX = narrow ? Math.max(28, Math.min(60, Math.floor(($('nav.tabbar').getBoundingClientRect().top - $('#list').getBoundingClientRect().top - $('#scroller').scrollTop - 205) / (endH - startH)))) : 56;
  const PX = calPX;
  const top = m => (m - startH * 60) / 60 * PX, H = (endH - startH) * PX, multi = days.length > 1, compact = days.length > 3;
  // Hoy va más ancho, con el nombre entero de cada cosa; los demás días, estrechos
  const wide = narrow && days.includes(today) ? today : '', wfr = innerWidth < 350 ? 2.6 : 3.2;
  const cols1 = wide ? days.map(d => d === wide ? `minmax(0, ${wfr}fr)` : 'minmax(0, 1fr)').join(' ') : `repeat(${days.length}, minmax(0, 1fr))`;
  const slimW = (innerWidth - 64) / (wide ? days.length - 1 + wfr : days.length);
  const head = multi ? `<div class="cg-head"><span></span>${days.map(d => { const x = parseISO(d); return `<button class="cg-day${d === today ? ' today' : ''}${d === wide ? ' wide' : ''}" data-act="calgo" data-d="${d}" aria-label="Ver el ${x.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' })}">${d === wide ? `<b>${cap(x.toLocaleDateString('es-ES', { weekday: 'long' }))} ${x.getDate()}</b>` : `<span>${DAY_LETTER[x.getDay()]}</span><b>${x.getDate()}</b>`}${wxTxt(wxOf(d), compact)}</button>`; }).join('')}</div>` : '';
  // En la semana, lo que no tiene hora va plegado (cada día dice cuántas) para que se vea la tabla de horas; se despliega con un botón
  const nAll = data.reduce((n, x) => n + x.allDay.length, 0), allOpen = !multi || lsGet('cal-allday') === '1';
  const togBtn = `<button class="cg-lbl cg-tog${allOpen ? ' open' : ''}" data-act="calall" aria-expanded="${allOpen}" aria-label="${allOpen ? 'Ocultar' : 'Ver'} las ${nAll} tareas sin hora">${narrow ? `<b>${nAll}</b> sin hora` : `Sin hora<b>${nAll}</b>`}</button>`;
  calTog = narrow && nAll ? togBtn : '';
  const lbl = narrow ? '<span></span>' : multi && nAll ? togBtn : '<span class="cg-lbl">Sin hora</span>';
  const allDay = narrow && allOpen && nAll ? `<div class="cg-all list">${data.map((x, k) => x.allDay.length ? `<div class="cg-allcol" data-d="${days[k]}"><b class="cg-dl">${DAY_LETTER[parseISO(days[k]).getDay()]} ${parseISO(days[k]).getDate()}</b><div class="cg-chips">${allChips(x.allDay, days[k], false)}</div></div>` : '').join('')}</div>`
    : `<div class="cg-all${allOpen ? '' : ' shut'}">${lbl}${data.map((x, k) => `<div class="cg-allcol" data-d="${days[k]}">${!allOpen ? (x.allDay.length ? `<button class="cg-cnt" data-act="calall" aria-label="${x.allDay.length} sin hora">${x.allDay.length}</button>` : '') : allChips(x.allDay, days[k], multi)}</div>`).join('')}</div>`;
  let hours = ''; for (let h = startH; h <= endH; h++) hours += `<div class="tl2h" style="top:${(h - startH) * PX}px"><span>${narrow ? h % 24 : pad(h % 24) + ':00'}</span></div>`;
  const cols = days.map((d, k) => { const t = data[k].timed; laneIt(t); t.forEach(i => { i.past = d < today || (d === today && i.e <= now); });
    return `<div class="cg-col${d === today ? ' today' : ''}" data-d="${d}" data-sh="${startH}">${d === today && now >= startH * 60 && now <= endH * 60 ? `<div class="tl2now" style="top:${top(now)}px;left:0"></div>` : ''}${t.map(i => calBlock(i, top, compact, narrow && d !== wide && slimW)).join('')}</div>`; }).join('');
  return `<div class="cgrid${multi ? ' week' : ''}${compact ? ' compact' : ''}${narrow ? ' narrow' : ''}" style="--n:${days.length};--cols:${cols1}">${head}${data.some(x => x.allDay.length) ? allDay : allDay.replace('class="cg-all"', 'class="cg-all empty"')}<div class="cg-body" style="height:${H}px">${hours}<div class="cg-cols">${cols}</div></div></div>`;
}
function calendarHTML(byCat) {
  const d = calDate(), x = parseISO(d), days = calMode === 'dia' || calMode === 'semana' ? gridDays() : [];
  const fmt = (v, o) => parseISO(v).toLocaleDateString('es-ES', o), wk = calPrefs().weekNums;
  const title = calMode === 'dia' ? `${cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}${wxTxt(wxOf(d))}`
    : calMode === 'semana' ? `${fmt(days[0], { day: 'numeric', month: 'short' })} – ${fmt(days[days.length - 1], { day: 'numeric', month: 'short', year: 'numeric' })}${wk && calN >= 7 ? ` <small class="wkn">S${isoWeek(days[0])}</small>` : ''}`
    : '';
  let html = `<div class="calbar"><div class="segs">${CAL_MODES.map(([m, l]) => `<button type="button" class="seg ${calMode === m ? 'on' : ''}" data-act="calmode" data-m="${m}">${l}</button>`).join('')}</div>%%SINHORA%%<button class="btn small" data-act="caltoday">Hoy</button></div>`;
  if (calMode === 'mes') return html.replace('%%SINHORA%%', '') + monthCalHTML(byCat);
  if (calMode === 'dia') html += `<div class="lhead"><button class="btn ghost small calback" data-act="calmonth" data-d="${d}">‹ ${cap(x.toLocaleDateString('es-ES', { month: 'long' }))}</button><b>${cap(x.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }))}</b></div>`;
  html += `<div class="weeknav"><button class="iconbtn" data-act="calprev" aria-label="Anterior">‹</button><strong>${title}</strong><button class="iconbtn" data-act="calnext" aria-label="Siguiente">›</button></div>`;
  const grid = calGridHTML(byCat, days); html = html.replace('%%SINHORA%%', () => calTog);
  return html + grid + `<p class="hint" style="text-align:center">${calMode === 'semana' && innerWidth < 820 ? 'Toca el nombre de un día para verlo entero · ' : ''}Toca un hueco para apuntar algo, o mantén pulsado y arrastra para elegir las horas · mantén pulsada una tarea para moverla (o suéltala sin moverla para ver más opciones) · pellizca hacia arriba o abajo para ver las horas más grandes o más pequeñas</p>`;
}
function calNav(n) {
  const d = calDate();
  if (calMode === 'mes') { monthOffset += n; calSel = null; }
  else if (calMode === 'dia') calSel = addDays(d, n);
  else calSel = addDays(d, 7 * n);
  if (calMode !== 'mes') syncMonth();
  render();
}
// El mes que se ve sigue al día elegido
function syncMonth() { const a = parseISO(calSel || todayISO()), t = parseISO(todayISO()); monthOffset = (a.getFullYear() - t.getFullYear()) * 12 + a.getMonth() - t.getMonth(); }
// Pellizcar a lo ancho ya no cambia cuántos días se ven (la semana siempre son 7)
function setCalN() { return false; }
// Zoom de las horas, dejando quieto lo que está bajo los dedos
function zoomHours(px, y) {
  px = Math.round(Math.min(160, Math.max(24, px))); if (px === calPX) return;
  const body = $('#list .cg-body'), yy = y ?? innerHeight / 2, off = body ? (yy - body.getBoundingClientRect().top) / calPX : 0;
  calPX = px; lsSet('cal-px2', px); render();
  const nb = $('#list .cg-body'); if (nb) $('#scroller').scrollTop += nb.getBoundingClientRect().top + off * calPX - yy;
}
// Tocar un hueco del día o de la semana: nueva tarea a esa hora
$('#list').addEventListener('click', e => {
  if (suppressClick) return;
  const col = e.target.closest('.cg-col'); if (!col || e.target.closest('.cblk')) return;
  const r = col.getBoundingClientRect(), m = Math.floor((+col.dataset.sh * 60 + (e.clientY - r.top) / calPX * 60) / 30) * 30;
  openForm(null, { date: col.dataset.d, time: hhmm(Math.max(0, Math.min(1410, m))) });
});
// --- Mantener pulsado en la Agenda ---
// · Una tarea con hora: se mueve (de hora y de día; o arriba, a "Sin hora"). Sus bordes cambian lo que dura.
// · Una tarea sin hora: se arrastra a la rejilla para darle hora.
// · Un hueco: se arrastra para elegir de qué hora a qué hora es lo nuevo.
// · Si sueltas sin mover: menú con más opciones.
let cDrag = null, cPress = null, cMoved = false, cSel = null, pinch = null, pinchEnd = 0;
const CSNAP = 15;
const minAt = (col, y) => +col.dataset.sh * 60 + (y - col.getBoundingClientRect().top) / calPX * 60;
const snapM = m => Math.round(m / CSNAP) * CSNAP;
const colAt = (x, y) => [...document.querySelectorAll('#list .cg-col')].find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right && (y === undefined || (y >= r.top && y <= r.bottom)); });
const allColAt = (x, y) => [...document.querySelectorAll('#list .cg-allcol')].find(c => { const r = c.closest('.cg-all').getBoundingClientRect(), rc = c.getBoundingClientRect(); const v = c.parentElement.classList.contains('list') ? rc : r; return x >= rc.left - 1 && x < rc.right + 1 && y >= v.top && y <= v.bottom; });
function cBegin(p) {
  const el = p.blk || p.chip, t = tasks.find(x => x.id === el.dataset.cdrag); if (!t) return;
  navigator.vibrate?.(12); calSwipe = null;
  if (p.chip) {
    const r = el.getBoundingClientRect(), ghost = el.cloneNode(true);
    ghost.classList.add('cfloat'); ghost.style.cssText += `;left:${r.left}px;top:${r.top}px;width:${Math.max(120, r.width)}px`;
    document.body.append(ghost); el.classList.add('lifted');
    cDrag = { chip: el, ghost, t, mode: 'new', x0: p.x, y0: p.y, dx: p.x - r.left, dy: p.y - r.top, held: p.held };
    return;
  }
  const col = el.closest('.cg-col');
  cDrag = { el, t, mode: p.mode || 'm', x0: p.x, y0: p.y, s0: +el.dataset.s, e0: +el.dataset.e, col, d0: col.dataset.d, sh: +col.dataset.sh, held: p.held };
  el.classList.add('dragging'); el.style.left = '0'; el.style.width = 'calc(100% - 2px)';
}
function selBegin(p) {
  navigator.vibrate?.(12); calSwipe = null;
  const m0 = Math.max(0, Math.min(1425, Math.floor(minAt(p.col, p.y) / CSNAP) * CSNAP)), el = document.createElement('div');
  el.className = 'csel'; p.col.append(el);
  cSel = { col: p.col, m0, s: m0, e: Math.min(1440, m0 + 60), el, moved: false };
  selPaint();
}
function selPaint() { const c = cSel, sh = +c.col.dataset.sh; c.el.style.top = (c.s - sh * 60) / 60 * calPX + 'px'; c.el.style.height = (c.e - c.s) / 60 * calPX + 'px'; c.el.textContent = `${hhmm(c.s)}–${hhmm(c.e % 1440)}`; }
$('#list').addEventListener('pointerdown', e => {
  if (view !== 'semana' || e.button > 0 || pinch || !e.isPrimary) return;
  const blk = e.target.closest('.cblk[data-cdrag]'), chip = e.target.closest('.cchip[data-cdrag]'), col = !blk && !chip && e.target.closest('.cg-col');
  if (blk && e.target.dataset.ch) { e.preventDefault(); cBegin({ blk, mode: e.target.dataset.ch, x: e.clientX, y: e.clientY }); return; }
  if (!blk && !chip && !col) return;
  const p = { blk, chip, col, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' };
  p.timer = setTimeout(() => { if (cPress !== p) return; cPress = null; p.held = true; col ? selBegin(p) : cBegin(p); }, HOLD_MS);
  cPress = p;
});
document.addEventListener('touchmove', e => { if (cDrag || cSel || pinch) e.preventDefault(); }, { passive: false });
document.addEventListener('pointermove', e => {
  if (cPress && Math.hypot(e.clientX - cPress.x, e.clientY - cPress.y) > 8) {
    const p = cPress; clearTimeout(p.timer); cPress = null;
    // Con ratón no hace falta mantener: arrastrar ya mueve o elige las horas
    if (p.mouse) p.col ? selBegin(p) : cBegin(p);
  }
  if (cSel) {
    e.preventDefault(); tlAutoScroll(e.clientY);
    const c = cSel, m = Math.max(0, Math.min(1440, snapM(minAt(c.col, e.clientY))));
    if (Math.abs(m - c.m0) >= CSNAP) c.moved = true;
    if (c.moved) { c.s = Math.min(c.m0, m); c.e = Math.max(c.m0 + CSNAP, m); }
    selPaint(); return;
  }
  const d = cDrag; if (!d) return;
  e.preventDefault(); tlAutoScroll(e.clientY);
  if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) d.moved = true;
  const all = $('#list .cg-all');
  if (d.mode === 'new') {
    d.ghost.style.left = e.clientX - d.dx + 'px'; d.ghost.style.top = e.clientY - d.dy + 'px';
    const c = colAt(e.clientX, e.clientY);
    document.querySelectorAll('#list .cg-col.drop').forEach(x => x !== c && x.classList.remove('drop')); c?.classList.add('drop');
    d.ghost.dataset.t = c ? hhmm(Math.max(0, Math.min(1380, snapM(minAt(c, e.clientY))))) : '';
    return;
  }
  const toAll = d.mode === 'm' ? allColAt(e.clientX, e.clientY) : null;
  all?.classList.toggle('drop', !!toAll); d.toAll = toAll || null;
  const dm = Math.round((e.clientY - d.y0) / calPX * 60 / CSNAP) * CSNAP, len = d.e0 - d.s0;
  let s = d.s0, en = d.e0;
  if (d.mode === 'm') {
    s = Math.max(0, Math.min(1440 - len, d.s0 + dm)); en = s + len;
    const c = colAt(e.clientX); if (c && c !== d.col) { c.append(d.el); d.col = c; }
  } else if (d.mode === 't') s = Math.max(0, Math.min(d.e0 - CSNAP, d.s0 + dm));
  else en = Math.min(1440, Math.max(d.s0 + CSNAP, d.e0 + dm));
  d.s = s; d.e = en;
  d.el.style.top = (s - d.sh * 60) / 60 * calPX + 'px';
  d.el.style.height = Math.max(18, (en - s) / 60 * calPX - 2) + 'px';
  d.el.classList.toggle('leaving', !!toAll);
  const tm = d.el.querySelector('.ctime'); if (tm) tm.textContent = toAll ? 'Sin hora' : `${hhmm(s)}–${hhmm(en % 1440)}`;
}, { passive: false });
const quiet = () => { cMoved = true; suppressClick = true; setTimeout(() => { cMoved = false; suppressClick = false; }, 90); };
function moveTaskTo(t, ch) {
  const prev = { date: t.date, time: t.time, endTime: t.endTime };
  Object.assign(t, ch); if (t.date) { t.inbox = false; t.someday = false; }
  store.put(t).catch(writeFailed);
  const dl = t.date !== prev.date ? ` · ${cap(parseISO(t.date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }))}` : '';
  showToast(`${t.title}: ${t.time ? `${t.time}–${t.endTime}` : 'sin hora'}${dl}`, () => { const cur = tasks.find(x => x.id === t.id) || t; Object.assign(cur, prev); store.put(cur).catch(writeFailed); });
  render();
}
function cDrop(e, cancel) {
  if (cPress) { clearTimeout(cPress.timer); cPress = null; return; } // toque corto: detalles (o nueva tarea en un hueco)
  if (cSel) {
    const c = cSel; cSel = null; c.el.remove(); quiet();
    if (!cancel) openForm(null, { date: c.col.dataset.d, time: hhmm(c.s), end: hhmm(c.e % 1440 || 1439) });
    return;
  }
  const d = cDrag; if (!d) return; cDrag = null; quiet();
  $('#list .cg-all')?.classList.remove('drop');
  if (d.mode === 'new') {
    d.ghost.remove(); d.chip.classList.remove('lifted'); document.querySelectorAll('#list .cg-col.drop').forEach(x => x.classList.remove('drop'));
    if (cancel) return;
    if (!d.moved) { if (d.held) setTimeout(() => openCtx(d.t.id), 60); return; }
    const c = colAt(e.clientX, e.clientY), a = !c && allColAt(e.clientX, e.clientY);
    if (c) { const s = Math.max(0, Math.min(1380, snapM(minAt(c, e.clientY)))); moveTaskTo(d.t, { date: c.dataset.d, time: hhmm(s), endTime: hhmm(s + 60) }); }
    else if (a && a.dataset.d !== d.t.date) moveTaskTo(d.t, { date: a.dataset.d });
    return;
  }
  d.el.classList.remove('dragging', 'leaving');
  if (cancel) { render(); return; }
  if (!d.moved) { render(); if (d.held && d.mode === 'm') setTimeout(() => openCtx(d.t.id), 60); return; }
  if (d.toAll) { moveTaskTo(d.t, { date: d.toAll.dataset.d, time: '', endTime: '' }); return; }
  const date = d.col.dataset.d;
  if (d.s === undefined || (d.s === d.s0 && d.e === d.e0 && date === d.d0)) { render(); return; }
  moveTaskTo(d.t, { date, time: hhmm(d.s), endTime: d.e >= 1440 ? '23:59' : hhmm(d.e) });
}
document.addEventListener('pointerup', e => cDrop(e, false));
document.addEventListener('pointercancel', e => cDrop(e, true));
// Pellizcar a lo alto: lo que mide cada hora
$('#list').addEventListener('touchstart', e => {
  if (view !== 'semana' || !['dia', 'semana'].includes(calMode) || e.touches.length !== 2 || !e.target.closest('.cgrid')) return;
  const [a, b] = e.touches;
  if (cPress) { clearTimeout(cPress.timer); cPress = null; }
  if (cSel) { cSel.el.remove(); cSel = null; }
  calSwipe = null;
  pinch = { dx: Math.max(40, Math.abs(a.clientX - b.clientX)), dy: Math.max(40, Math.abs(a.clientY - b.clientY)), n: calMode === 'dia' ? 1 : calN, px: calPX, axis: null, tgts: [...new Set([...e.touches].map(t => t.target).concat(e.target))] };
  // Los dedos siguen mandando sus eventos al elemento donde empezaron, aunque se repinte la Agenda: se escuchan ahí
  pinch.tgts.forEach(t => { t.addEventListener('touchmove', pinchMove, { passive: false }); t.addEventListener('touchend', pinchStop); t.addEventListener('touchcancel', pinchStop); });
}, { passive: true });
let pinchTimer = 0, pinchNext = null;
function pinchMove(e) {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches, rx = Math.abs(a.clientX - b.clientX) / pinch.dx, ry = Math.abs(a.clientY - b.clientY) / pinch.dy;
  if (!pinch.axis) { const lx = Math.abs(Math.log(rx || 1)), ly = Math.abs(Math.log(ry || 1)); if (Math.max(lx, ly) < 0.12) return; pinch.axis = lx >= ly ? 'x' : 'y'; }
  pinchNext = { rx, ry, my: (a.clientY + b.clientY) / 2 };
  if (!pinchTimer) pinchTimer = setTimeout(pinchApply, 30);
}
function pinchApply() {
  pinchTimer = 0; const q = pinchNext; if (!pinch || !q) return;
  if (pinch.axis === 'x') { if (setCalN(Math.max(1, Math.min(7, Math.round(pinch.n / Math.max(0.1, q.rx)))))) render(); }
  else if (pinch.axis === 'y') zoomHours(pinch.px * q.ry, q.my);
}
function pinchStop(e) {
  if (!pinch || e.touches.length >= 2) return;
  if (pinchTimer) { clearTimeout(pinchTimer); pinchApply(); }
  pinch.tgts.forEach(t => { t.removeEventListener('touchmove', pinchMove); t.removeEventListener('touchend', pinchStop); t.removeEventListener('touchcancel', pinchStop); });
  pinch = null; pinchNext = null; pinchEnd = Date.now(); quiet();
}
// En el ordenador (o con el trackpad del iPad): pellizcar en el trackpad = Ctrl + rueda
$('#list').addEventListener('wheel', e => {
  if (!e.ctrlKey || view !== 'semana' || !e.target.closest('.cgrid')) return;
  e.preventDefault(); zoomHours(calPX * Math.exp(Math.max(-0.25, Math.min(0.25, -e.deltaY / 150))), e.clientY);
}, { passive: false });
// Deslizar a los lados para cambiar de día, semana, mes o año
let calSwipe = null;
$('#list').addEventListener('pointerdown', e => { if (view === 'semana' && e.isPrimary && !e.target.closest('li.task, input, .wkscroll, .sscroll, .cres')) calSwipe = { x: e.clientX, y: e.clientY, t: Date.now() }; });
$('#list').addEventListener('pointerup', e => {
  const s = calSwipe; calSwipe = null; if (!s || view !== 'semana' || cDrag || cSel || cMoved || pinch || Date.now() - pinchEnd < 400) return;
  const dx = e.clientX - s.x, dy = e.clientY - s.y;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - s.t < 800) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 60); calNav(dx < 0 ? 1 : -1); }
});


let agendaSel = null;
function monthCalHTML(byCat) {
  const today = todayISO(), base = parseISO(today), y = base.getFullYear(), m = base.getMonth() + monthOffset;
  const first = new Date(y, m, 1), n = dim(first.getFullYear(), first.getMonth());
  const ym = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`, from = `${ym}-01`, to = `${ym}-${pad(n)}`;
  const gh = ghostsIn(byCat, from, to), lead = (first.getDay() + 6) % 7;
  const sel = calSel && calSel.startsWith(ym) ? calSel : (monthOffset === 0 ? today : from);
  agendaSel = sel;
  const dayTasks = d => tasks.filter(t => byCat(t) && t.date === d).concat(gh[d] || []);
  const cellL = [], wk = calPrefs().weekNums;
  for (let i = 0; i < lead; i++) cellL.push('<span></span>');
  for (let day = 1; day <= n; day++) {
    const d = `${ym}-${pad(day)}`, list = dayTasks(d), late = list.some(t => !t.done && d < today), w = wxOf(d);
    const dots = [...new Set(list.map(taskColor))].slice(0, list.length > 4 ? 3 : 4).map(c => `<i style="background:${c}"></i>`).join('');
    cellL.push(`<button class="mcell ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''} ${late ? 'late' : ''}" data-act="calday" data-d="${d}"><span>${day}</span>${w ? `<span class="mwx">${w.i}</span>` : ''}<span class="mdots">${dots}${list.length > 4 ? `<em>${list.length}</em>` : ''}</span></button>`);
  }
  let cells = '';
  for (let i = 0; i < cellL.length; i += 7) cells += (wk ? `<i class="wn">${isoWeek(addDays(from, i - lead))}</i>` : '') + cellL.slice(i, i + 7).join('');
  const selReal = tasks.filter(t => byCat(t) && t.date === sel && (!t.done || showDone)).sort(sortTasks), selGh = gh[sel] || [];
  const title = cap(first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }));
  return `<div class="weeknav"><button class="iconbtn" data-act="mprev" aria-label="Mes anterior">‹</button><strong>${title}</strong><button class="iconbtn" data-act="mnext" aria-label="Mes siguiente">›</button></div>
    <div class="mcal${calPrefs().weekNums ? ' wk' : ''}">${calPrefs().weekNums ? '<b></b>' : ''}<b>L</b><b>M</b><b>X</b><b>J</b><b>V</b><b>S</b><b>D</b>${cells}</div>
    <h2 class="group"><span>${cap(parseISO(sel).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}${wxTxt(wxOf(sel))}</span><button class="btn ghost small" data-act="calgo" data-d="${sel}">Ver el día ›</button></h2>
    ${selReal.length ? `<ul class="list">${listItemsHTML(selReal)}</ul>` : ''}
    ${selGh.length ? `<div style="display:grid;gap:6px;margin-top:6px">${selGh.map(t => `<button class="ghost" data-act="edit" data-id="${t.id}"><span class="dot" style="background:${taskColor(t)}"></span><span><b>${esc(t.title)}</b>${t.time ? ' · ' + t.time : ''}</span><span>↻</span></button>`).join('')}</div>` : ''}
    ${!selReal.length && !selGh.length ? '<p class="free">Nada este día</p>' : ''}`;
}
// --- Matriz de prioridades (urgente = vence en 2 días o antes; importante = prioridad alta) ---

// ---------- Detalles: al tocar una tarea se ve; con el lápiz se edita ----------
let detailId = null, detailRoutine = null;
function openDetails(id) { detailId = id; detailRoutine = null; renderDetails(); openSheet('#detailSheet'); }
function openRoutineDetails(hid) { detailRoutine = hid; detailId = null; renderDetails(); openSheet('#detailSheet'); }
let dLaterOpen = null;
$('#detailBody')?.addEventListener('toggle', e => { const d = e.target; if (d.classList?.contains('dlater')) dLaterOpen = d.open ? d.dataset.root : null; }, true);
function renderDetails() {
  const body = $('#detailBody'); if (!body) return;
  if (detailRoutine) {
    const h = habits.find(x => x.id === detailRoutine); if (!h) return closeSheets();
    const done = new Set(stepsToday(h)), now = toMin(nowHM());
    $('#detailTitle').textContent = h.name;
    body.innerHTML = `<p class="hint">${done.size}/${h.steps.length} pasos hoy</p>
      ${stepRows(h, 'dact')}`;
    return;
  }
  const t = tasks.find(x => x.id === detailId); if (!t) return closeSheets();
  const root = detailRoot(), parts = children(root.id).sort(sortParts), proj = root.project ? projects.find(p => p.id === root.project) : null;
  const c = catOf(root.cat), pr = progressOf(root.id);
  // Las partes hasta ese día (y las sin fecha) a la vista; las de días posteriores, plegadas
  const ref = [todayISO(), t.date || '', t.parentId ? '' : root.date || ''].sort().pop();
  let soon = parts.filter(p => !p.date || p.date <= ref), later = parts.filter(p => p.date && p.date > ref);
  if (!soon.length) { soon = later.slice(0, 1); later = later.slice(1); }
  const partLis = list => list.map(p => `<li class="${p.done ? 'done' : ''} ${p.id === t.id && t.parentId ? 'me' : ''}" style="--c:${taskColor(root)}"><button class="check" data-dact="toggle" data-id="${p.id}" aria-label="${p.done ? 'Marcar como pendiente' : 'Completar'}: ${esc(p.title)}">${TICK('var(--surface)')}</button>
        <span><b>${esc(p.title)}</b><small>${p.date ? friendlyDate(p.date) : 'Sin fecha'}${p.time ? ' · ' + p.time : ''}</small></span>
        <span class="tacts">${focusBtn(p.id, 'dact')}<button type="button" class="tbtn2" data-dact="edit" data-id="${p.id}" aria-label="Editar ${esc(p.title)}" title="Editar">${SLIDERS}</button><button type="button" class="tbtn2" data-dact="pmore" data-id="${p.id}" aria-label="Más cosas de ${esc(p.title)}" title="Más">${DOTS}</button></span></li>`).join('');
  $('#detailTitle').textContent = root.title;
  const when = t.date ? `${longDate(t.date)}${t.time ? ` · ${t.time}${t.endTime ? '–' + t.endTime : ''}` : ''}` : 'Sin fecha';
  const facts = [
    cats.some(x => x.id === root.cat) ? `<span class="catn"><span class="dot" style="background:${colorVar(c.color)}"></span>${esc(c.name)}</span>` : '',
    parts.length ? '' : `<span>📅 ${esc(when)}</span>`,
    root.flag ? '<span class="flag">🚩 Con bandera</span>' : '',
    t.status === 'doing' && !t.done ? '<span class="doing">▶ Haciendo</span>' : '',
    root.repeat ? `<span>↻ ${repeatLabel(root)}</span>` : '',
    isLoop(root) && !root.done ? `<span>↻ ${esc(loopText(root))}</span>` : '',
    isLoop(root) && !root.done && Object.keys(root.loopLog || {}).length ? `<span>Últimas veces: ${Object.keys(root.loopLog).sort().slice(-4).reverse().map(d => parseISO(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })).join(', ')}</span>` : '',
    ageOn(root, t.date) ? `<span>🎂 cumple ${ageOn(root, t.date)}</span>` : '',
    proj ? `<button type="button" class="projchip" data-golink="proj" data-id="${proj.id}">📁 ${esc(proj.name)}</button>` : '',
    (t.loc || root.loc) ? `<a class="dloc" href="https://maps.apple.com/?q=${encodeURIComponent(t.loc || root.loc)}" target="_blank" rel="noopener">📍 ${esc(t.loc || root.loc)}</a>` : '',
  ].filter(Boolean).join('');
  body.innerHTML = `<div class="dfacts">${facts}</div>
    ${root.notes ? `<p class="dnotes">${esc(root.notes)}</p>` : ''}
    ${parts.length ? `<div class="dprog"><span class="pbar"><i style="width:${pr.total ? pr.done / pr.total * 100 : 0}%"></i></span>${pr.done}/${pr.total} partes</div>
      <ul class="dparts">${partLis(soon)}</ul>${later.length ? `<details class="dlater"${dLaterOpen === root.id ? ' open' : ''} data-root="${root.id}"><summary>Más adelante <span>${later.length}</span></summary><ul class="dparts">${partLis(later)}</ul></details>` : ''}`
      : `<div class="donerow"><button class="btn primary block" type="button" data-dact="toggle" data-id="${t.id}">${t.done ? 'Marcar como pendiente' : '✓ Hecha'}</button>${trashBtn(t)}</div>${on('temporizador') && !t.done && kindOf(t) !== 'evento' ? `<button class="btn block" type="button" data-dact="timer" data-id="${t.id}">⏱ Concentrarme</button>` : ''}`}
    ${photosHTML(root.photos || [], `data-ptask="${root.id}"`)}
    ${linksHTML(root.links, { k: 'task', id: root.id })}
    <div class="${parts.length ? 'donerow three' : 'grid2'}"><button class="btn iconly" type="button" data-dact="edit" data-id="${root.id}" aria-label="Editar" title="Editar">${SLIDERS}</button><button class="btn iconly" type="button" data-dact="more" data-id="${t.id}" aria-label="Más" title="Más">${DOTS}</button>${parts.length ? trashBtn(t) : ''}</div>`;
  hydrateImgs(body);
}
const detailRoot = () => { const t = tasks.find(x => x.id === detailId); return t ? (t.parentId ? tasks.find(p => p.id === t.parentId) || t : t) : null; };
$('#detailBody').addEventListener('change', e => { const id = e.target.dataset.dphoto; if (id) { addPhotos(e.target.files, { kind: 'task', id }); e.target.value = ''; } });
$('#detailBody').addEventListener('click', e => {
  const el = e.target.closest('[data-dact]'); if (!el) return;
  const { dact, id } = el.dataset;
  // El botón grande de Hecha cierra la ficha; las casillas de las partes la dejan abierta
  if (dact === 'toggle') { const big = !!el.closest('.donerow'), was = tasks.find(x => x.id === id)?.done; toggle(id); if (big && !was) closeSheets(); else renderDetails(); }
  else if (dact === 'rstep') { toggleStep(id, el.dataset.step); renderDetails(); }
  else if (dact === 'stepedit') openStep(id, el.dataset.step);
  else if (dact === 'stepmenu') openStepCtx(id, el.dataset.step);
  else if (dact === 'edit') openForm(id);
  else if (dact === 'hedit') openHabit(id);
  else if (dact === 'move') { const t = tasks.find(x => x.id === id); if (t) { closeSheets(); moveTasks([t], el.dataset.to); } }
  else if (dact === 'timer') { closeSheets(); openTimer(id); }
  else if (dact === 'flag') { const t = tasks.find(x => x.id === id); if (t) { setFlag(t, !t.flag); renderDetails(); } }
  else if (dact === 'doing') { const t = tasks.find(x => x.id === id); if (t) { setStatus(t, t.status === 'doing' ? '' : 'doing'); renderDetails(); } }
  else if (dact === 'dup') { closeSheets(); duplicateTask(id); }
  else if (dact === 'more') openCtx(id, true);
  else if (dact === 'pmore') openCtx(id);
  else if (dact === 'del') { closeSheets(); remove(id); }
  else if (dact === 'draw') openDraw(null, async data => { const fid = await putFile(data, 'draw'); setPhotoList({ kind: 'task', id }, [...photoList({ kind: 'task', id }), fid]); renderDetails(); });
  else if (dact === 'link') openLinkPicker({ k: 'task', id });
  else if (dact === 'tag') { closeSheets(); searchTag(el.dataset.t); }
});
// Marcar varias partes a la vez (el círculo de un grupo): si están todas hechas, vuelven a pendientes
function toggleMany(ids) {
  const list = ids.map(id => tasks.find(x => x.id === id)).filter(Boolean); if (!list.length) return;
  if (list.length === 1) return toggle(list[0].id);
  const parent = list[0].parentId ? tasks.find(x => x.id === list[0].parentId) : null;
  const before = snapshot([...list, ...(parent ? [parent] : [])]);
  const allDone = list.every(t => t.done);
  list.forEach(t => setDone(t, !allDone));
  let msg = allDone ? `${list.length} partes pendientes otra vez` : `Hechas ${list.length} partes`;
  if (parent) {
    const pr = progressOf(parent.id);
    if (pr.total && pr.done === pr.total && !parent.done) { setDone(parent, true); msg = `¡Terminaste ${parent.title}! ${pr.done}/${pr.total}`; }
    else if (allDone && parent.done) setDone(parent, false);
  }
  store.putMany([...list, ...(parent ? [parent] : [])]).catch(writeFailed);
  navigator.vibrate?.(10);
  showToast(msg, () => restore(before));
  render();
}
// Rutina: el círculo marca todos los pasos (o los desmarca si ya estaban todos)
function toggleRoutineAll(hid) {
  const h = habits.find(x => x.id === hid); if (!h) return;
  const done = new Set(stepsToday(h)), all = done.size === h.steps.length;
  h.steps.forEach(st => { if (all ? done.has(st.id) : !done.has(st.id)) toggleStep(hid, st.id); });
}
// --- Listas: las partes de una misma tarea en un mismo día salen juntas y se despliegan ---
function listItemsHTML(list) {
  const seen = new Set(), out = [], inList = new Set(list.map(x => x.id));
  list.forEach(x => {
    if (seen.has(x.id)) return;
    // Una tarea con partes en esta misma lista: sale como un grupo desplegable con ellas dentro
    const own = !x.parentId ? list.filter(y => y.parentId === x.id) : [];
    if (own.length) { own.forEach(y => seen.add(y.id)); out.push(nestHTML(x, own.sort(sortParts))); return; }
    if (!x.parentId) { out.push(taskHTML(x)); return; }
    if (inList.has(x.parentId)) return;
    const k = x.parentId + '|' + (x.date || '');
    if (seen.has(k)) return; seen.add(k);
    const ms = list.filter(y => y.parentId === x.parentId && (y.date || '') === (x.date || ''));
    out.push(ms.length > 1 ? groupHTML(tasks.find(p => p.id === x.parentId), ms.sort(sortParts), k) : taskHTML(x));
  });
  return out.join('');
}
function groupHTML(parent, ms, k, whole) {
  if (!parent) return ms.map(taskHTML).join('');
  const c = taskColor(parent), key = 'l' + k, open = openGroups.has(key), allDone = ms.every(m => m.done), pr = progressOf(parent.id);
  const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
  return `<li class="task tgroup ${allDone ? 'done' : ''}" data-gid="${parent.id}" style="--c:${c}">
    <div class="row">
      <button class="check" data-act="gtoggle" data-ids="${ms.map(m => m.id).join(',')}" aria-label="Completar las ${ms.length} partes">${TICK('var(--surface)')}</button>
      <div class="body" ${whole ? `data-act="details" data-id="${parent.id}"` : `data-act="gopen" data-key="${key}"`}><div class="t">${esc(parent.title)}</div><div class="meta">${cats.some(x => x.id === parent.cat) ? `<span class="catn" title="${esc(catOf(parent.cat).name)}"><span class="dot" style="background:${c}"></span></span>` : ''}${whole ? '' : `<span>${ms.filter(m => m.done).length}/${ms.length} partes hoy</span>`}<span class="prog"><span class="pbar"><i style="width:${pct}%"></i></span>${pr.done}/${pr.total} · ${pct}%</span></div></div>
      <button class="more chev${open ? ' open' : ''}" data-act="gopen" data-key="${key}" aria-label="Ver las partes" aria-expanded="${open}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>
    ${open ? `<ul class="gparts">${ms.map(m => `<li class="${m.done ? 'done' : ''}"><button class="check" data-act="toggle" data-id="${m.id}" aria-label="Completar: ${esc(m.title)}">${TICK('var(--surface)')}</button><span data-act="details" data-id="${m.id}">${esc(m.title)}${m.time ? `<small>${m.time}${m.endTime ? '–' + m.endTime : ''}</small>` : ''}</span>${rowActs(m.id, m.title)}</li>`).join('')}</ul>` : ''}
  </li>`;
}

// ---------- Hoy: línea de horas ----------
let hoyEdit = false;
const HOUR_PX = 56;
const openGroups = new Set(); // grupos de partes desplegados (como en Recordatorios)
// Las partes de una tarea que tocan un día: las de ese día y las atrasadas sin hacer (o hechas hoy)
const doneOnDay = (c, d) => !!c.done && ((!!c.doneAt && isoDate(new Date(c.doneAt)) === d) || tickedToday.has(d + '|' + c.id));
const dueParts = (pid, d) => children(pid).filter(c => c.date && (c.date === d || (c.date < d && (!c.done || doneOnDay(c, d))))).sort(sortParts);
const sortParts = (a, b) => (a.order || 0) - (b.order || 0) || (a.date || '9999').localeCompare(b.date || '9999') || (a.created || 0) - (b.created || 0);
// Lo de hoy: las partes de una misma tarea a la misma hora (o sin hora) salen juntas como una sola
function hoyItems(edit) {
  const today = todayISO(), items = [], extras = [], free = [], units = new Map(), taken = new Set();
  const place = (it, t) => {
    if (!t.time) { extras.push(it); return; }
    const s = toMin(t.time); let e = t.endTime ? toMin(t.endTime) : s + 60; if (e <= s) e += 1440;
    items.push({ ...it, s, e });
  };
  // Una tarea con partes puesta hoy (con o sin hora): sale ella, con dentro solo sus partes de hoy y las atrasadas
  tasks.filter(p => !p.parentId && p.date === today && children(p.id).length && !(edit && p.done)).sort(sortParts).forEach(p => {
    const ms = dueParts(p.id, today).filter(x => !(edit && x.done)), pr = progressOf(p.id), done = ms.every(x => x.done), more = done && pr.done < pr.total;
    ms.forEach(x => taken.add(x.id));
    place({ key: 'hs' + p.id, ids: ms.map(x => x.id), move: [p.id], id: p.id, members: ms, multi: ms.length > 0, more, color: taskColor(p), title: p.title,
      sub: more ? (ms.length ? `Lo de hoy, hecho · ${pr.done}/${pr.total}` : `Nada pendiente hoy · ${pr.done}/${pr.total}`) : ms.length ? `${ms.filter(x => x.done).length}/${ms.length} partes` : '✓ Terminada', done, flag: !!p.flag }, p);
  });
  tasks.filter(t => t.date === today && !children(t.id).length && !taken.has(t.id) && !(edit && t.done)).sort(sortParts).forEach(t => {
    const k = t.parentId ? `p|${t.parentId}|${t.time || ''}|${t.endTime || ''}` : 't|' + t.id;
    if (!units.has(k)) units.set(k, []); units.get(k).push(t);
  });
  units.forEach((ms, k) => {
    const t = ms[0], par = t.parentId ? tasks.find(p => p.id === t.parentId) : null, own = ms.map(x => x.id);
    // Lo atrasado de esa misma tarea va dentro de su grupo de hoy (lo de días posteriores, no)
    if (par) dueParts(par.id, today).filter(x => x.date < today && !taken.has(x.id) && !(edit && x.done)).forEach(x => { taken.add(x.id); ms.push(x); });
    ms.sort(sortParts);
    own.forEach(id => taken.add(id));
    const multi = ms.length > 1 || (!!par && par.date === today), done = ms.every(x => x.done), pr = par ? progressOf(par.id) : null;
    // Si lo de hoy está hecho pero a la tarea aún le quedan partes, no se tacha entera
    const more = !!pr && done && pr.done < pr.total;
    const it = { key: 'h' + k, ids: ms.map(x => x.id), move: own, id: t.id, members: ms, multi, more, color: taskColor(t),
      title: par ? par.title : t.title, sub: par ? (more ? `Lo de hoy, hecho · ${pr.done}/${pr.total}` : multi ? `${ms.filter(x => x.done).length}/${ms.length} partes` : t.title) : '', done, flag: ms.some(x => x.flag || par?.flag) };
    place(it, t);
  });
  // Los hábitos con hora salen en su hueco, como una tarea más (se marcan desde ahí)
  habits.filter(h => habitAt(h, today)).forEach(h => {
    if (edit) return; const s = toMin(h.time);
    items.push({ s, e: s + Math.max(30, Math.min(h.minutes || 30, 240)), habit: h.id, id: h.id, title: h.name, sub: 'Hábito', color: 'var(--k-verde)', done: habitOK(h, today) });
  });
  // Cada rutina es un solo bloque con su nombre; sus pasos se ven al tocarla
  habits.filter(h => h.kind === 'routine' && applies(h, today) && h.steps.length).forEach(h => {
    const done = new Set(stepsToday(h)), fr = rtFree(h), s = fr ? 0 : toMin(stepTimes(h)[0]), last = fr ? 0 : toMin(stepTimes(h).pop());
    let e = last + 30; if (e <= s) e += 1440;
    if (fr && edit) return;
    (fr ? free : items).push({ s, e, key: 'rt' + h.id, routine: h.id, id: h.id, title: h.name, sub: `${done.size}/${h.steps.length} pasos`, color: 'var(--accent)', done: done.size === h.steps.length });
  });
  return { items: items.sort((a, b) => a.s - b.s || a.e - b.e), extras, free, late: tasks.filter(t => isLate(t) && !children(t.id).length && !taken.has(t.id)).sort(sortTasks) };
}
const ckBtn = it => `<button class="ck${it.done ? ' on' : ''}" style="--c:${it.color}" ${it.routine ? `data-act="rall" data-id="${it.routine}"` : it.habit ? `data-act="hok" data-id="${it.habit}"` : `data-act="gtoggle" data-ids="${it.ids.join(',')}"`} aria-label="${it.done ? 'Marcar como pendiente' : 'Completar'}: ${esc(it.title)}">${TICK('var(--surface)')}</button>`;
const itemText = (it, when = '') => `<b>${it.flag && !it.done ? '<span class="flagmark" aria-label="Con bandera">🚩</span>' : ''}${esc(it.title)}${it.sub || when ? `<small class="tsub">${esc([it.sub, when].filter(Boolean).join(' · '))}</small>` : ''}</b>`;
function hoyHTML() {
  const now = toMin(nowHM()), { items, extras, free, late } = hoyItems(hoyEdit);
  const w = wxOf(todayISO());
  let html = (w && !hoyEdit ? `<div class="wxline">${w.i} <b>${w.max}°</b> / ${w.min}° · ${esc(calPrefs().wx.name)}</div>` : '') + (hoyEdit ? '' : countdownHTML()) + timerBannerHTML() + backupBannerHTML() + (hoyEdit ? '' : birthdayHTML() + monthBannerHTML() + closeBannerHTML());
  if (hoyEdit) return html + hoyEditHTML(items, extras);
  const wide = innerWidth >= 820, any = items.length + extras.length;
  // Organizar solo sirve si hay algo sin hora por colocar; Editar (arrastrar para cambiar las horas), si hay algo en el día
  const acts = any ? `<span class="hoyacts">${extras.some(i => !i.done) ? '<button class="btn small" data-act="organize">✨ Organizar</button>' : ''}<button class="btn small" data-act="hoyedit">${icon('sliders')} Editar</button></span>` : '';
  const line = items.length ? dayListHTML(items, now) : '';
  const empty = !any && !free.length ? `<div class="empty"><strong>Nada para hoy</strong><span>Pulsa + y escríbelo como lo dirías: “mañana a las 8 correr” o “llamar al médico el lunes”.</span></div>` : '';
  const row = (it, cls) => {
    const open = it.multi && openGroups.has(it.key);
    return `<div class="xrow ${cls}${it.more ? ' more' : ''}">${ckBtn(it)}<span class="xb" data-act="${it.multi ? 'gopen' : 'details'}" data-id="${it.id}" data-key="${it.key || ''}">${itemText(it)}</span>${it.multi ? `<button class="chev${open ? ' open' : ''}" data-act="gopen" data-key="${it.key}" aria-label="Ver las partes" aria-expanded="${open}">›</button>` : rowActs(it.id, it.title)}</div>
      ${open ? subRows(it) : ''}`;
  };
  // Debajo de las horas: lo que no tiene hora (primero lo que lleva bandera, que no se esconde nunca, y lo de otros días) y los hábitos
  const flagged = extras.filter(x => x.flag && !x.done), rest = extras.filter(x => !flagged.includes(x)).sort((a, b) => a.done - b.done);
  const lateRow = t => { const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null; return row({ ids: [t.id], id: t.id, title: par ? par.title : t.title, sub: `${par ? t.title + ' · ' : ''}${lateTxt(t.date)}`, color: taskColor(t), done: false }, 'late'); };
  const rows = [...flagged.map(x => row(x, 'flagged')), ...late.map(lateRow), ...rest.map(x => row(x, x.done ? 'done' : ''))];
  const max = Math.max(6, flagged.length), more = rows.length > max + 1, all = openGroups.has('hoy-mas'), lb = openGroups.has('hoy-late');
  const lateBar = late.length > 1 ? (lb ? '<div class="latebar"><button class="chip" data-act="mvlate" data-to="hoy">Todas a hoy</button><button class="chip" data-act="mvlate" data-to="manana">A mañana</button><button class="chip" data-act="mvlate" data-to="none">Sin fecha</button></div>'
    : `<button class="btn small" data-act="gopen" data-key="hoy-late">Mover las ${late.length} de otros días</button>`) : '';
  const loose = rows.length ? `<h2 class="group"><span>Sin hora</span>${acts}</h2><div class="xlist">${(more && !all ? rows.slice(0, max) : rows).join('')}</div>${more || lateBar ? `<div class="hoymore">${more ? `<button class="btn small" data-act="gopen" data-key="hoy-mas" aria-expanded="${all}">${all ? 'Ver menos' : `Ver las ${rows.length}`}</button>` : ''}${lateBar}</div>` : ''}` : '';
  const due = habits.filter(h => (h.kind === 'quit' || h.kind === 'build') && habitToday(h)), nOk = due.filter(habitDoneToday).length;
  // Los que tienen hora ya salen arriba, en su hueco. Si son muchos, solo los que faltan
  let hs = due.filter(h => !habitAt(h, todayISO())); if (hs.length > 6) hs = hs.filter(h => !habitDoneToday(h));
  const habs = due.length ? `<h2 class="group"><span>Hábitos</span><button class="btn small" data-act="gohabits">${nOk} de ${due.length} ›</button></h2>${hs.length ? `<div class="hoyhabs">${hs.map(h => { const ok = habitDoneToday(h);
    return `<button type="button" class="hh1${ok ? ' on' : ''}" data-act="hok" data-id="${h.id}" aria-pressed="${ok}" aria-label="${ok ? 'Hecho' : 'Marcar'}: ${esc(h.name)}"><span class="ck${ok ? ' on' : ''}" style="--c:var(--k-verde)">${TICK('var(--surface)')}</span><span>${esc(h.name)}${!counted(h) ? '' : h.whole ? (countOf(h) ? ` · ${esc(amtTxt(h, countOf(h)))}` : '') : ` ${countOf(h)}/${h.qty}`}</span></button>`; }).join('')}</div>` : ''}` : '';
  const lo = tasks.filter(loopDue).sort(loopSort), toca = lo.length ? `<h2 class="group"><span>Ya toca</span><button class="btn small" data-act="lsel" data-k="vuelven">${lo.length > 3 ? `Ver las ${lo.length}` : 'Ver todo'} ›</button></h2><div class="vlist">${lo.slice(0, 3).map(loopRow).join('')}</div>` : '';
  const rts = free.length ? `<h2 class="group"><span>Rutinas</span></h2><div class="xlist">${free.sort((a, b) => a.done - b.done).map(i => { const op = openGroups.has(i.key); return `<div class="xrow rtrow${i.done ? ' done' : ''}">${ckBtn(i)}<span class="xb" data-act="gopen" data-key="${i.key}">${itemText(i)}</span><button class="chev${op ? ' open' : ''}" data-act="gopen" data-key="${i.key}" aria-label="Ver los pasos" aria-expanded="${op}">›</button></div>${op ? stepRows(habits.find(x => x.id === i.routine)) : ''}`; }).join('')}</div>` : '';
  const side = rts + loose + toca + habs + yearBtnHTML(), foot = acts && !loose ? `<div class="hoymore end">${acts}</div>` : '';
  if (wide && items.length) return html + `<div class="hoygrid"><div class="hoymain">${line}${foot}</div>${side ? `<div class="hoyside">${side}</div>` : ''}</div>`;
  return html + `<div class="hoygrid"><div class="hoymain">${line}${foot}${empty}${side}</div></div>`;
}
const lateTxt = d => { const n = Math.round((parseISO(todayISO()) - parseISO(d)) / 864e5); return n === 1 ? 'de ayer' : n < 7 ? `del ${parseISO(d).toLocaleDateString('es-ES', { weekday: 'long' })}` : `del ${parseISO(d).getDate()} ${MONTHS_SHORT[parseISO(d).getMonth()].toLowerCase()}`; };
// El día en una lista: cada cosa con su hora, y los huecos resumidos en una línea (se tocan para poner algo ahí)
function dayListHTML(items, now) {
  const old = items.filter(i => i.done && i.e <= now), fold = old.length > 1, openOld = openGroups.has('hoy-antes');
  let h = '<div class="hlist">', prev = 0;
  if (fold) h += `<button class="hold" data-act="gopen" data-key="hoy-antes" aria-expanded="${openOld}"><span>${old.length} hechas antes</span><span class="chev${openOld ? ' open' : ''}">›</span></button>`;
  items.forEach(i => {
    const from = Math.max(prev, now, 420), free = i.s - from; prev = Math.max(prev, i.e);
    if (fold && !openOld && old.includes(i)) return;
    if (free >= 30) h += `<button class="hgap" data-act="gapadd" data-s="${Math.ceil(from / 5) * 5}" data-e="${i.s}" aria-label="Poner algo en este hueco de ${fmtDur(free)}"><span class="dots3"></span><span>${from === now ? 'Ahora, ' : ''}${fmtDur(free)} libres</span>${icon('plus')}</button>`;
    const st = i.done ? 'done' : i.e <= now ? 'past' : i.s <= now ? 'now' : '', open = (i.multi || i.routine) && openGroups.has(i.key);
    const when = st === 'now' ? `quedan ${fmtDur(i.e - now)}` : st === 'past' ? `terminó ${hhmm(i.e)}` : st === 'done' ? '' : fmtDur(i.e - i.s);
    h += `<div class="hli ${st}${i.more ? ' more' : ''}" style="--c:${i.color}"><span class="hh">${hhmm(i.s)}</span>${ckBtn(i)}<span class="tlb" data-act="${i.habit ? 'hedit' : i.multi || i.routine ? 'gopen' : 'details'}" data-id="${i.id}" data-key="${i.key || ''}">${itemText(i, when)}${st === 'now' ? `<span class="hpro"><i style="width:${Math.round((now - i.s) / (i.e - i.s) * 100)}%"></i></span>` : ''}</span>${i.multi || i.routine ? `<button class="chev${open ? ' open' : ''}" data-act="gopen" data-key="${i.key}" aria-label="${i.routine ? 'Ver los pasos' : 'Ver las partes'}" aria-expanded="${open}">›</button>` : i.habit ? '' : focusBtn(i.id)}</div>`;
    if (open) h += i.routine ? stepRows(habits.find(x => x.id === i.routine)) : subRows(i);
  });
  return h + '</div>';
}
const subRows = it => `<div class="xsub">${it.members.map(m => `<div class="xrow sub ${m.done ? 'done' : ''}">${ckBtn({ ids: [m.id], color: it.color, done: m.done, title: m.title })}<span class="xb" data-act="details" data-id="${m.id}"><b>${esc(m.title)}${m.date && m.date < todayISO() ? `<small class="tsub">era ${friendlyDate(m.date).toLowerCase()}</small>` : ''}</b></span>${rowActs(m.id, m.title)}</div>`).join('')}</div>`;
// Lo que queda hoy, contado igual en la pantalla y en el número de la pestaña: tareas (un grupo cuenta como una) y lo atrasado; los hábitos van aparte
const hoyPending = ({ items, extras, late }) => items.filter(i => !i.done && !i.habit && !i.routine).length + extras.filter(i => !i.done).length + late.length;
// Hábitos que tocan hoy de verdad: los de "3 veces por semana" sin días fijos no se dan por pendientes
const habitToday = h => habitDue(h, todayISO()) && applies(h, todayISO()) && (h.kind === 'quit' || h.freq === 'daily' || (h.freq === 'weekly' && !!h.days?.length) || (h.freq === 'monthly' && !!h.mdays?.length));
// La línea de horas: cada hora mide lo mismo. En modo editar: tocar = cambiar la hora; mantener = arrastrar.
let tlStartH = 7;
function timelineHTML(items, now, edit) {
  const nowH = Math.max(0, Math.floor(now / 60) - 1);
  // Si lo siguiente está lejos, la línea empieza justo antes (y arriba pone hasta cuándo estás libre)
  const firstH = Math.min(...items.map(i => Math.floor(i.s / 60))), gap = !edit && firstH - nowH > 2;
  const startH = edit ? Math.min(7, firstH) : gap ? firstH - 1 : Math.min(nowH, firstH);
  const endH = Math.min(26, Math.max(edit ? 23 : Math.max(Math.floor(now / 60) + 2, 21), ...items.map(i => Math.ceil(i.e / 60))));
  tlStartH = startH;
  const top = m => (m - startH * 60) / 60 * HOUR_PX;
  laneIt(items);
  let html = (gap ? `<p class="tlfree">☕ Libre hasta las ${pad(firstH % 24)}:${pad(Math.min(...items.map(i => i.s)) % 60)}</p>` : '') + `<div class="tl2${edit ? ' editing' : ''}" style="height:${(endH - startH) * HOUR_PX}px">`;
  for (let h = startH; h <= endH; h++) html += `<div class="tl2h" style="top:${(h - startH) * HOUR_PX}px"><span>${pad(h % 24)}:00</span></div>`;
  if (now >= startH * 60 && now <= endH * 60) html += `<div class="tl2now" style="top:${top(now)}px"></div>`;
  html += items.map(i => {
    const st = i.done ? 'done' : i.e <= now ? 'past' : i.s <= now ? 'now' : '';
    const h = Math.max(22, (i.e - i.s) / 60 * HOUR_PX - 3);
    const pos = `top:${top(i.s) + 1}px;height:${h}px;left:calc(3.4em + (100% - 3.4em) * ${i.lane / i.nl});width:calc((100% - 3.4em) / ${i.nl} - 4px)`;
    if (edit) {
      const drag = !i.routine && !i.habit;
      return `<div class="tl2i ${drag ? 'drag' : 'fixed'}${h < 44 ? ' short' : ''}" style="${pos}"${drag ? ` data-drag="${(i.move || i.ids).join(',')}" data-s="${i.s}" data-e="${i.e}"` : ''}>
        ${drag ? '<span class="hdl t" data-h="t"></span>' : ''}<span class="dot" style="background:${i.color}"></span>${itemText(i)}<small class="tlt">${hhmm(i.s)}–${hhmm(i.e)}</small>${drag ? '<span class="hdl b" data-h="b"></span>' : ''}</div>`;
    }
    return `<div class="tl2i ${st}${i.more ? ' more' : ''}${h < 44 ? ' short' : ''}" style="${pos};--c:${i.color}">${ckBtn(i)}<span class="tlb" data-act="${i.routine ? 'rdetails' : i.habit ? 'hedit' : 'details'}" data-id="${i.id}">${itemText(i, st === 'now' ? `hasta las ${hhmm(i.e)}` : st === 'past' ? 'terminó a las ' + hhmm(i.e) : `${hhmm(i.s)}–${hhmm(i.e)}`)}</span></div>`;
  }).join('') + '</div>';
  return html;
}
const hhmm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
// Modo editar: solo lo que falta por hacer. Arriba, traer tareas sin fecha; las que no tienen hora, para arrastrar a la línea.
function hoyEditHTML(items, extras) {
  const loose = extras.filter(x => !x.done);
  return `<div class="hoyhead"><b>Editar hoy</b><button class="btn primary small" data-act="hoysave">Guardar</button></div>
    <button class="btn block" type="button" data-act="organize" style="margin-bottom:8px">✨ Organizar: darles hora o traer de Sin fecha</button>
    <p class="hint" style="margin:0 2px 8px">Toca una tarea para cambiar su hora. Mantén pulsado y arrastra para moverla; tira de su borde de arriba o de abajo para alargarla o acortarla. Para quitarle la hora, arrástrala a “Quitar hora”.</p>
    ${loose.length ? `<h2 class="group"><span>Sin hora</span><span>${loose.length}</span></h2><div class="xchips">${loose.map(x => `<span class="xchip" data-xdrag="${(x.move || x.ids).join(',')}"><span class="dot" style="background:${x.color}"></span>${esc(x.title)}${x.sub ? ` · <small>${esc(x.sub)}</small>` : ''}</span>`).join('')}</div>` : ''}
    ${timelineHTML(items, toMin(nowHM()), true)}`;
}
// --- Arrastrar (manteniendo pulsado) y tocar para cambiar la hora ---
let tlDrag = null, tlPress = null;
const SNAP = 5, HOLD_MS = 380;
const idsOf = s => String(s || '').split(',').filter(Boolean);
function setTimes(ids, time, end) {
  const list = ids.map(id => tasks.find(x => x.id === id)).filter(Boolean);
  list.forEach(t => { t.time = time; t.endTime = time ? end : ''; });
  if (list.length) store.putMany(list).catch(writeFailed);
}
function outZone(show) {
  let z = $('#tlOut');
  if (show && !z) { z = document.createElement('div'); z.id = 'tlOut'; z.textContent = '⤒ Suelta aquí para quitar la hora'; document.body.append(z); }
  if (!show && z) z.remove();
}
const overOut = (x, y) => { const z = $('#tlOut'); if (!z) return false; const r = z.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
function beginDrag(p) {
  const line = $('#list .tl2'); if (!line) return;
  navigator.vibrate?.(12);
  if (p.blk) {
    tlDrag = { el: p.blk, ids: idsOf(p.blk.dataset.drag), mode: p.mode || 'm', y0: p.y, s0: +p.blk.dataset.s, e0: +p.blk.dataset.e, line };
    p.blk.classList.add('dragging');
  } else {
    const r = p.chip.getBoundingClientRect(), ghost = p.chip.cloneNode(true);
    ghost.className = 'xchip ghost'; ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px`;
    document.body.append(ghost);
    tlDrag = { chip: p.chip, ghost, ids: idsOf(p.chip.dataset.xdrag), mode: 'new', dx: p.x - r.left, dy: p.y - r.top, line };
    p.chip.classList.add('lifted');
  }
  outZone(tlDrag.mode === 'm');
}
$('#list').addEventListener('pointerdown', e => {
  if (!hoyEdit || e.button > 0) return;
  const blk = e.target.closest('.tl2i[data-drag]'), chip = e.target.closest('[data-xdrag]');
  if (!blk && !chip) return;
  // Los bordes se arrastran al momento; el resto, manteniendo pulsado
  if (blk && e.target.dataset.h) { e.preventDefault(); beginDrag({ blk, mode: e.target.dataset.h, x: e.clientX, y: e.clientY }); return; }
  const p = { blk, chip, x: e.clientX, y: e.clientY };
  p.timer = setTimeout(() => { if (tlPress === p) { tlPress = null; beginDrag(p); } }, HOLD_MS);
  tlPress = p;
});
function tlMinuteAt(y, line) {
  const r = line.getBoundingClientRect();
  return Math.round((tlStartH * 60 + (y - r.top) / HOUR_PX * 60) / SNAP) * SNAP;
}
function tlAutoScroll(y) {
  const sc = $('#scroller') || document.scrollingElement;
  if (y < 90) sc.scrollBy(0, -12); else if (y > innerHeight - 110) sc.scrollBy(0, 12);
}
document.addEventListener('touchmove', e => { if (tlDrag || progDrag || partDrag) e.preventDefault(); }, { passive: false });
document.addEventListener('pointermove', e => {
  if (tlPress && Math.hypot(e.clientX - tlPress.x, e.clientY - tlPress.y) > 8) { clearTimeout(tlPress.timer); tlPress = null; }
  const d = tlDrag; if (!d) return;
  e.preventDefault(); tlAutoScroll(e.clientY);
  const out = overOut(e.clientX, e.clientY); $('#tlOut')?.classList.toggle('hot', out);
  if (d.mode === 'new') {
    d.ghost.style.left = e.clientX - d.dx + 'px'; d.ghost.style.top = e.clientY - d.dy + 'px';
    const r = d.line.getBoundingClientRect(), over = e.clientY >= r.top && e.clientY <= r.bottom;
    d.line.classList.toggle('drop', over);
    d.ghost.dataset.t = over ? hhmm(Math.max(0, tlMinuteAt(e.clientY - d.dy, d.line))) : '';
    return;
  }
  const dm = Math.round((e.clientY - d.y0) / HOUR_PX * 60 / SNAP) * SNAP;
  let s = d.s0, en = d.e0;
  if (d.mode === 'm') { s = Math.max(0, Math.min(1440 - (d.e0 - d.s0), d.s0 + dm)); en = s + (d.e0 - d.s0); }
  else if (d.mode === 't') s = Math.max(0, Math.min(d.e0 - SNAP * 3, d.s0 + dm));
  else en = Math.min(1440, Math.max(d.s0 + SNAP * 3, d.e0 + dm));
  d.s = s; d.e = en;
  d.el.style.top = (s - tlStartH * 60) / 60 * HOUR_PX + 1 + 'px';
  d.el.style.height = Math.max(22, (en - s) / 60 * HOUR_PX - 3) + 'px';
  d.el.querySelector('.tlt').textContent = `${hhmm(s)}–${hhmm(en)}`;
  d.el.classList.toggle('leaving', out);
}, { passive: false });
function tlDrop(e, cancel) {
  if (tlPress) {
    // Toque corto: cambiar la hora a mano
    const p = tlPress; tlPress = null; clearTimeout(p.timer);
    if (!cancel) openTimeSheet(idsOf((p.blk || p.chip).dataset.drag || (p.blk || p.chip).dataset.xdrag));
    return;
  }
  const d = tlDrag; if (!d) return; tlDrag = null;
  const out = !cancel && overOut(e.clientX, e.clientY); outZone(false);
  if (d.mode === 'new') {
    d.ghost.remove(); d.chip.classList.remove('lifted'); d.line.classList.remove('drop');
    const r = d.line.getBoundingClientRect();
    if (cancel || e.clientY < r.top || e.clientY > r.bottom) return;
    const s = Math.max(0, Math.min(1380, tlMinuteAt(e.clientY - d.dy, d.line)));
    setTimes(d.ids, hhmm(s), hhmm(s + 60));
  } else {
    d.el.classList.remove('dragging', 'leaving');
    if (out) { setTimes(d.ids, '', ''); showToast('Hora quitada: vuelve a “Sin hora”'); render(); return; }
    if (cancel || d.s === undefined || (d.s === d.s0 && d.e === d.e0)) return;
    setTimes(d.ids, hhmm(d.s), d.e >= 1440 ? '23:59' : hhmm(d.e));
  }
  render();
}
document.addEventListener('pointerup', e => tlDrop(e, false));
document.addEventListener('pointercancel', e => tlDrop(e, true));
// Hoja para la hora: solo se guarda al pulsar ✓
let tsIds = [];
function openTimeSheet(ids) {
  const list = ids.map(id => tasks.find(x => x.id === id)).filter(Boolean); if (!list.length) return;
  tsIds = ids; const t = list[0], par = t.parentId ? tasks.find(p => p.id === t.parentId) : null;
  $('#tsTitle').textContent = par ? `${par.title} · ${list.length > 1 ? list.length + ' partes' : t.title}` : t.title;
  $('#tsStart').value = t.time || ''; $('#tsEnd').value = t.endTime || (t.time ? hhmm(toMin(t.time) + 60) : '');
  $('#tsOut').hidden = !t.time; renderTimeSheet(); openSheet('#timeSheet');
}
function renderTimeSheet() { $('#tsStartT').textContent = $('#tsStart').value || '—'; $('#tsEndT').textContent = $('#tsEnd').value || '—'; }
let tsPrev = '';
$('#tsStart').addEventListener('focus', () => { tsPrev = $('#tsStart').value; });
$('#tsStart').addEventListener('change', () => {
  const s = $('#tsStart').value, en = $('#tsEnd').value;
  if (s && (!en || (tsPrev && toMin(en) <= toMin(tsPrev)) || toMin(en) <= toMin(s))) $('#tsEnd').value = hhmm(toMin(s) + 60);
  else if (s && tsPrev && en) $('#tsEnd').value = hhmm(toMin(en) + toMin(s) - toMin(tsPrev));
  tsPrev = s; renderTimeSheet();
});
$('#tsEnd').addEventListener('change', renderTimeSheet);
$('#tsOK').addEventListener('click', () => {
  const s = $('#tsStart').value; setTimes(tsIds, s, s ? ($('#tsEnd').value || hhmm(toMin(s) + 60)) : '');
  closeSheets(); render();
});
$('#tsOut').addEventListener('click', () => { setTimes(tsIds, '', ''); closeSheets(); render(); });

// ---------- El tiempo (Open-Meteo: sin cuenta; solo se envía la ciudad elegida o unas coordenadas aproximadas) ----------
const WX_ICON = c => c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '🌨️' : c <= 82 ? '🌧️' : c <= 86 ? '🌨️' : '⛈️';
let wx = (() => { try { return JSON.parse(localStorage.getItem('mis-tareas-wx')) || null; } catch { return null; } })(), wxBusy = false;
function wxOf(d) {
  const p = calPrefs().wx; if (!p || !wx || wx.key !== `${p.lat},${p.lon}`) return null;
  const v = wx.days?.[d]; return v ? { i: WX_ICON(v[0]), max: Math.round(v[1]), min: Math.round(v[2]) } : null;
}
async function wxRefresh(force) {
  const p = calPrefs().wx; if (!p || wxBusy || !navigator.onLine) return;
  const key = `${p.lat},${p.lon}`;
  if (!force && wx && wx.key === key && Date.now() - wx.at < 3 * 3600e3) return;
  wxBusy = true;
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: p.lat, longitude: p.lon, daily: 'weather_code,temperature_2m_max,temperature_2m_min', timezone: 'auto', forecast_days: '16' }));
    if (!r.ok) throw new Error('tiempo ' + r.status);
    const j = await r.json(), days = {};
    (j.daily?.time || []).forEach((d, i) => { days[d] = [j.daily.weather_code[i], j.daily.temperature_2m_max[i], j.daily.temperature_2m_min[i]]; });
    wx = { key, at: Date.now(), days }; lsSet('mis-tareas-wx', JSON.stringify(wx));
    render();
  } catch (e) { logError(e.message, 'tiempo'); } finally { wxBusy = false; }
}
function setCalPref(ch) { extra.prefs = { ...extra.prefs, cal: { ...calPrefs(), ...ch } }; store.saveExtra('prefs').catch(writeFailed); }
// Ajustes del calendario: números de semana, fin de semana y el tiempo
let wxFound = [], wxMsg = '';
function renderCalPrefs() {
  const P = calPrefs(), sw = (k, name, desc) => `<div class="secrow"><span><b>${name}</b><small>${desc}</small></span><button type="button" class="switch" role="switch" aria-checked="${!!P[k]}" data-cp="${k}" aria-label="${name}"></button></div>`;
  $('#calPrefBody').innerHTML = `${sw('weekNums', 'Números de semana', 'En la Semana y en el Mes (S47…)')}${sw('noWeekend', 'Ocultar el fin de semana', 'La vista Semana enseña de lunes a viernes')}
    <h4>El tiempo</h4>
    ${P.wx ? `<div class="secrow"><span><b>📍 ${esc(P.wx.name)}</b><small>Sale en Hoy y en la Agenda (16 días)</small></span><button type="button" class="btn ghost small" data-cp="wxdel">Quitar</button></div>` : '<p class="hint">Elige tu ciudad y verás el tiempo de cada día en Hoy y en la Agenda. Solo se envía la ciudad (o tu zona aproximada) a Open-Meteo.</p>'}
    <form class="partadd" id="wxForm"><input class="inp" type="search" id="wxCity" placeholder="Ciudad, p. ej. Madrid" autocomplete="off" enterkeyhint="search"><button class="btn" type="submit">Buscar</button></form>
    ${wxFound.map((c, i) => `<button type="button" class="btn ghost block" data-cp="wxpick" data-i="${i}">${esc([c.name, c.admin1, c.country].filter(Boolean).join(', '))}</button>`).join('')}
    ${wxMsg ? `<p class="hint">${esc(wxMsg)}</p>` : ''}
    <button type="button" class="btn ghost block" data-cp="wxgeo">📍 Usar mi ubicación</button>
    <h4>Atajos de teclado</h4>
    <p class="hint">Con un teclado (iPad u ordenador): <b>T</b> hoy · <b>← →</b> antes / después · <b>N</b> nueva · <b>D S M A L</b> día, semana, mes, año, lista · <b>+ −</b> horas más grandes o más pequeñas · <b>1–6</b> pestañas · <b>/</b> buscar · <b>Esc</b> cerrar.</p>`;
}
$('#calPrefBody').addEventListener('click', e => {
  const b = e.target.closest('[data-cp]'); if (!b) return;
  const k = b.dataset.cp, P = calPrefs();
  if (k === 'weekNums' || k === 'noWeekend') setCalPref({ [k]: !P[k] });
  else if (k === 'wxdel') { setCalPref({ wx: null }); wx = null; }
  else if (k === 'wxpick') { const c = wxFound[+b.dataset.i]; if (c) { setCalPref({ wx: { name: c.name, lat: +c.latitude.toFixed(2), lon: +c.longitude.toFixed(2) } }); wxFound = []; wxMsg = ''; wxRefresh(true); } }
  else if (k === 'wxgeo') {
    if (!navigator.geolocation) { wxMsg = 'Este dispositivo no deja usar la ubicación.'; renderCalPrefs(); return; }
    wxMsg = 'Buscando dónde estás…'; renderCalPrefs();
    navigator.geolocation.getCurrentPosition(pos => { setCalPref({ wx: { name: 'Mi zona', lat: +pos.coords.latitude.toFixed(2), lon: +pos.coords.longitude.toFixed(2) } }); wxMsg = ''; wxRefresh(true); renderCalPrefs(); render(); },
      () => { wxMsg = 'No se pudo usar la ubicación. Escribe tu ciudad.'; renderCalPrefs(); }, { maximumAge: 3600e3, timeout: 15000 });
    return;
  }
  renderCalPrefs(); render();
});
$('#calPrefBody').addEventListener('submit', async e => {
  if (e.target.id !== 'wxForm') return; e.preventDefault();
  const q = $('#wxCity').value.trim(); if (!q) return;
  wxMsg = 'Buscando…'; renderCalPrefs();
  try {
    const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: q, count: '5', language: 'es', format: 'json' }));
    wxFound = r.ok ? ((await r.json()).results || []) : []; wxMsg = wxFound.length ? 'Elige la tuya:' : 'No la encuentro. Prueba con otro nombre.';
  } catch { wxFound = []; wxMsg = 'Sin conexión. Prueba más tarde.'; }
  renderCalPrefs();
});
$('#openCalPrefs').addEventListener('click', () => { wxFound = []; wxMsg = ''; renderCalPrefs(); openSheet('#calPrefSheet'); });

// ---------- Mini calendario del menú lateral (iPad y ordenador) ----------
let miniOff = 0;
function miniCalHTML() {
  const t = parseISO(todayISO()), first = new Date(t.getFullYear(), t.getMonth() + miniOff, 1), y = first.getFullYear(), m = first.getMonth(), n = dim(y, m), lead = (first.getDay() + 6) % 7;
  const today = todayISO(), sel = view === 'semana' && !query ? calDate() : '', ym = `${y}-${pad(m + 1)}`;
  const busy = new Set(tasks.filter(x => !x.done && x.date && x.date.startsWith(ym)).map(x => x.date));
  let cells = '<span></span>'.repeat(lead);
  for (let day = 1; day <= n; day++) { const d = `${ym}-${pad(day)}`; cells += `<button type="button" class="${d === today ? 'today' : ''}${d === sel ? ' sel' : ''}${busy.has(d) ? ' busy' : ''}" data-mini="${d}">${day}</button>`; }
  return `<div class="mmhead"><button type="button" data-mini="prev" aria-label="Mes anterior">‹</button><b>${cap(first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))}</b><button type="button" data-mini="next" aria-label="Mes siguiente">›</button></div><div class="mmgrid">${'LMXJVSD'.split('').map(c => `<i>${c}</i>`).join('')}${cells}</div>`;
}
$('#miniCal').addEventListener('click', e => {
  const b = e.target.closest('[data-mini]'); if (!b) return;
  const v = b.dataset.mini;
  if (v === 'prev' || v === 'next') { miniOff += v === 'next' ? 1 : -1; $('#miniCal').innerHTML = miniCalHTML(); return; }
  if (query) { query = ''; $('#searchInput').value = ''; $('#searchBar').hidden = true; $('#searchBtn').setAttribute('aria-pressed', 'false'); }
  view = 'semana'; activeFilter = null; calSel = v; calMode = 'dia'; syncMonth(); $('#scroller').scrollTop = 0; render();
});

// ---------- Atajos de teclado (iPad con teclado u ordenador) ----------
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tg = e.target;
  if (tg.closest?.('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') tg.blur(); return; }
  if (!$('#wrapView').hidden) { if (e.key === 'Escape') closeWrap(); else if (['ArrowRight', ' ', 'Enter'].includes(e.key) && !tg.closest?.('button')) { e.preventDefault(); wrapGo(1); } else if (e.key === 'ArrowLeft') wrapGo(-1); return; }
  if (!$('#drawPad').hidden) return;
  if (!$('#photoView').hidden) { if (e.key === 'Escape') closeViewer(); return; }
  const sheetOpen = document.querySelector('.sheet.show');
  if (e.key === 'Escape') { if (sheetOpen) closeSheets(); return; }
  if (sheetOpen || !$('#login').hidden || !loaded) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const go = v => { if (query) { query = ''; $('#searchInput').value = ''; $('#searchBar').hidden = true; } view = v; activeFilter = null; showDone = false; $('#scroller').scrollTop = 0; render(); };
  const agenda = m => { view = 'semana'; activeFilter = null; calMode = m; lsSet('cal-mode', m); if (m === 'mes') syncMonth(); render(); };
  if (k === 't') { if (view === 'semana') { calSel = null; monthOffset = 0; render(); } else go('hoy'); }
  else if (k === 'ArrowLeft' || k === 'ArrowRight') { if (view !== 'semana') return; calNav(k === 'ArrowRight' ? 1 : -1); }
  else if (k === 'n') { view === 'habitos' ? openHabit(null) : $('#fab').click(); }
  else if ('sm'.includes(k) && k.length === 1) agenda({ s: 'semana', m: 'mes' }[k]);
  else if (/^[1-5]$/.test(k)) go(['hoy', 'semana', 'habitos', 'sinfecha', 'hechas'][+k - 1]);
  else if (k === '/') $('#searchBtn').click();
  else if (k === '+' || k === '=') { if (view === 'semana') zoomHours(calPX * 1.2); }
  else if (k === '-') { if (view === 'semana') zoomHours(calPX / 1.2); }
  else return;
  e.preventDefault();
});

// ---------- Cumpleaños: la edad y el aviso del día antes ----------
function birthdayHTML() {
  const today = todayISO(), tm = addDays(today, 1), out = [], seen = new Set(), isB = t => t.cat === 'cumple';
  [today, tm].forEach(d => {
    [...tasks.filter(t => isB(t) && t.date === d), ...(ghostsIn(isB, d, d)[d] || [])].forEach(t => {
      const k = t.id + d; if (seen.has(k)) return; seen.add(k);
      const age = ageOn(t, d); out.push(`${d === today ? 'Hoy' : 'Mañana'}: ${t.title}${age ? ` (${age})` : ''}`);
    });
  });
  return out.length ? `<div class="banner bday"><span>🎂 ${out.map(esc).join(' · ')}</span></div>` : '';
}

// ---------- Bandera y "Haciendo" ----------
function setFlag(t, v) {
  const s = snapshot([t]); t.flag = v; store.put(t).catch(writeFailed);
  showToast(v ? `🚩 ${t.title}` : `Sin bandera: ${t.title}`, () => restore(s)); render();
}
function setStatus(t, st) {
  if (st === 'done') { if (!t.done) { t.status = ''; toggle(t.id); } return; }
  if (t.done) { t.status = st; toggle(t.id); return; }
  const s = snapshot([t]); t.status = st; store.put(t).catch(writeFailed);
  showToast(st === 'doing' ? `▶ Haciendo: ${t.title}` : `Por hacer: ${t.title}`, () => restore(s)); render();
}

// ---------- Duplicar y copiar a otro día ----------
function duplicateTask(id, date) {
  const t = tasks.find(x => x.id === id); if (!t) return;
  const base = ({ id: _i, done, doneAt, spawned, pts, points, ptsDay, history, streak, best, gcal, focus, focusLog, siriKey, ...rest }) => structuredClone(rest);
  const shift = date && t.date ? Math.round((parseISO(date) - parseISO(t.date)) / 864e5) : 0;
  const copy = { ...base(t), id: uid(), done: false, created: Date.now(), date: date || t.date, status: '', photos: [] };
  copy.loopLog = {}; copy.loopId = ''; copy.nextId = '';
  if (!copy.date) { copy.time = ''; copy.endTime = ''; copy.repeat = ''; }
  else { copy.inbox = false; copy.someday = false; }
  alignStart(copy);
  const made = [copy];
  if (!t.parentId) children(t.id).forEach((c, i) => made.push({ ...base(c), id: copy.id + '-' + uid(), parentId: copy.id, done: false, created: Date.now() + i + 1, date: c.date ? addDays(c.date, shift) : '', photos: [] }));
  tasks.push(...made); store.putMany(made).catch(writeFailed);
  showToast(`Copiada: ${t.title}${copy.date && copy.date !== t.date ? ' → ' + friendlyDate(copy.date).toLowerCase() : ''}`, () => {
    const ids = new Set(made.map(m => m.id)); tasks = tasks.filter(x => !ids.has(x.id)); made.forEach(m => store.remove(m.id).catch(writeFailed));
  });
  render();
}

// ---------- Menú al mantener pulsada una tarea ----------
let ctxId = null, ctxFromDetail = false, ctxMove = false, ctxStep = null, projFor = null;
// Desde la ficha la papelera ya está a la vista; desde la fila (⋯ o mantener pulsado), Borrar va al final del menú
function openCtx(id, fromDetail = false) { if (!tasks.some(x => x.id === id)) return; ctxId = id; ctxFromDetail = fromDetail; ctxMove = false; ctxStep = null; renderCtx(); openSheet('#ctxSheet'); }
function renderCtx() {
  const t = tasks.find(x => x.id === ctxId); if (!t) return closeSheets();
  const b = (a, icon, label, cls = '') => `<button type="button" class="${cls}" data-ctx="${a}"><span class="mi">${CTXI[icon]}</span>${label}</button>`;
  $('#ctxTitle').textContent = ctxMove ? 'Mover a…' : t.title;
  if (ctxMove) {
    const cur = ((t.parentId && tasks.find(p => p.id === t.parentId)) || t).project || '', li = (id, name, c) => `<button type="button" data-ctx="to" data-p="${id}" aria-pressed="${cur === id}"><span class="mi"><span class="dot" style="background:${c}"></span></span>${esc(name)}${cur === id ? '<span class="go">✓</span>' : ''}</button>`;
    $('#ctxBody').innerHTML = projects.filter(p => !p.done || p.id === cur).sort((a, b) => a.order - b.order).map(p => li(p.id, p.name, colorVar(p.color))).join('') + (cur ? li('', 'Sacarla del proyecto', 'var(--border)') : '') + b('tonew', 'plus', 'Nuevo proyecto');
    return;
  }
  $('#ctxBody').innerHTML = [
    t.status === 'doing' && !t.done ? b('stop', 'pause', 'Ya no la estoy haciendo') : '',
    b('move', 'move', 'Mover a un proyecto'),
    b('dup', 'copy', 'Duplicar'),
    ctxFromDetail ? '' : b('del', 'trash', 'Borrar', 'danger'),
  ].join('');
}
// Llevar una tarea (con sus partes) a un proyecto, o sacarla
function moveToProject(t, pid) {
  const list = [t, ...children(t.id)], s = snapshot(list), p = projects.find(x => x.id === pid); if ((t.project || '') === pid) return;
  list.forEach(x => { x.project = pid; }); store.putMany(list).catch(writeFailed);
  showToast(p ? `Movida a ${p.name}` : 'Ya no está en ningún proyecto', () => restore(s)); render();
}
// ⋯ de un paso de una rutina
function openStepCtx(hid, sid) {
  const h = habits.find(x => x.id === hid), st = h?.steps.find(x => x.id === sid); if (!st) return;
  ctxId = null; ctxStep = [hid, sid]; $('#ctxTitle').textContent = st.text;
  $('#ctxBody').innerHTML = `${!st.time && h.steps.findIndex(s => !s.time) < h.steps.indexOf(st) ? `<button type="button" data-ctx="sup"><span class="mi">${CTXI.up}</span>Ponerlo antes</button>` : ''}<button type="button" data-ctx="sdup"><span class="mi">${CTXI.copy}</span>Duplicar</button><button type="button" class="danger" data-ctx="sdel"><span class="mi">${CTXI.trash}</span>Borrar</button>`;
  openSheet('#ctxSheet');
}
$('#ctxBody').addEventListener('click', e => {
  const sb = ctxStep && e.target.closest('[data-ctx]');
  if (sb) { const [hid, sid] = ctxStep, h = habits.find(x => x.id === hid), st = h?.steps.find(x => x.id === sid); closeSheets(); if (!st) return;
    if (sb.dataset.ctx === 'sup') { const l = [...h.steps], i = l.indexOf(st); [l[i - 1], l[i]] = [l[i], l[i - 1]]; saveSteps(h, l); }
    else if (sb.dataset.ctx === 'sdel') delStep(h, sid); else { saveSteps(h, [...h.steps, { ...st, id: uid() }]); showToast(`Copiado: ${st.text}`); } return; }
  const lab = e.target.closest('.ctxdate');
  if (lab) { const i = lab.querySelector('input'); if (e.target.tagName !== 'INPUT' && i.type === 'date') { try { i.showPicker(); } catch { i.focus(); } } return; }
  const b = e.target.closest('[data-ctx]'); if (!b) return;
  const t = tasks.find(x => x.id === ctxId); if (!t) return;
  const a = b.dataset.ctx;
  const root = t.parentId ? tasks.find(p => p.id === t.parentId) || t : t;
  if (a === 'edit') { openForm(t.id); return; }
  if (a === 'move') { ctxMove = true; renderCtx(); return; }
  if (a === 'to') { closeSheets(); moveToProject(root, b.dataset.p); return; }
  if (a === 'tonew') { openProject(null); projFor = root.id; return; }
  if (a === 'draw') { closeSheets(); openDraw(null, async data => { const fid = await putFile(data, 'draw'); setPhotoList({ kind: 'task', id: root.id }, [...photoList({ kind: 'task', id: root.id }), fid]); }); return; }
  closeSheets();
  if (a === 'stop') { setStatus(t, ''); return; }
  if (a.startsWith('mv-')) { moveTasks([t], a.slice(3)); return; }
  if (a === 'done') toggle(t.id);
  else if (a === 'flag') setFlag(t, !t.flag);
  else if (a === 'doing') setStatus(t, t.status === 'doing' ? '' : 'doing');
  else if (a === 'dup') duplicateTask(t.id);
  else if (a === 'del') remove(t.id);
});
$('#ctxBody').addEventListener('change', e => {
  const k = e.target.dataset.ctxd; if (!k || !e.target.value) return;
  const t = tasks.find(x => x.id === ctxId); if (!t) return;
  closeSheets();
  if (k === 'copy') duplicateTask(t.id, e.target.value);
  else if (e.target.value !== t.date) moveTaskTo(t, { date: e.target.value });
});

// ---------- Mantener pulsado en las listas: menú; arrastrando, al Mes (cambia el día) o encima de otra tarea (se mete dentro) ----------
let lpPress = null, lift = null;
const liftRow = t => t?.closest('li.task[data-id]:not(.tgroup), #list .xrow:has(> .xb[data-act=details][data-id])');
const rowId = el => el.dataset.id || el.dataset.gid || el.querySelector(':scope > .xb[data-id]')?.dataset.id;
$('#list').addEventListener('pointerdown', e => {
  if (e.button > 0 || hoyEdit || !e.isPrimary) return;
  const el = liftRow(e.target); if (!el || e.target.closest('.check, .ck, input, .tacts')) return;
  const p = { el, id: rowId(el), x: e.clientX, y: e.clientY };
  p.timer = setTimeout(() => { if (lpPress === p) { lpPress = null; liftBegin(p); } }, HOLD_MS + 60);
  lpPress = p;
});
function liftBegin(p) {
  swipe = null; navigator.vibrate?.(12);
  p.el.classList.add('held');
  lift = { ...p, moved: false, month: view === 'semana' && calMode === 'mes' };
  const r = p.el.getBoundingClientRect(), g = document.createElement('div');
  g.className = 'liftghost'; g.textContent = tasks.find(x => x.id === p.id)?.title || '';
  g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${Math.min(r.width, 280)}px`;
  document.body.append(g); lift.ghost = g; lift.dx = p.x - r.left; lift.dy = p.y - r.top;
  // Una parte se puede sacar: soltándola fuera de su grupo o en esta franja
  const t = tasks.find(x => x.id === p.id), par = t?.parentId && !lift.month ? tasks.find(x => x.id === t.parentId) : null;
  if (par) { const z = document.createElement('div'); z.id = 'liftOut'; z.textContent = `⤴ Suéltala aquí (o fuera de «${par.title}») para sacarla`; document.body.append(z); lift.out = z; lift.parent = par.id; }
}
// Dónde se suelta: en el Mes, un día; en una lista, otra tarea (no ella misma ni una de sus partes)
function liftTarget(x, y) {
  const el = document.elementFromPoint(x, y); if (!el) return null;
  if (lift?.month) return el.closest('.mcell');
  if (el.closest('#liftOut')) return null;
  const row = el.closest('#list li.task[data-id], #list li.tgroup[data-gid], #list .xrow:has(> .xb[data-id]), #list .xsub');
  if (!row) return null;
  if (row === lift?.el || row.classList.contains('xsub')) return 'self';
  const id = rowId(row), t = tasks.find(z => z.id === id), root = t?.parentId ? tasks.find(z => z.id === t.parentId) || t : t;
  // Encima de su propia tarea o de otra parte de ella: se queda donde está
  if (root && lift?.parent && root.id === lift.parent) return 'self';
  return root && root.id !== lift?.id && root.parentId !== lift?.id ? row : 'self';
}
document.addEventListener('touchmove', e => { if (lift?.ghost) e.preventDefault(); }, { passive: false });
document.addEventListener('pointermove', e => {
  if (lpPress && Math.hypot(e.clientX - lpPress.x, e.clientY - lpPress.y) > 8) { clearTimeout(lpPress.timer); lpPress = null; }
  if (!lift?.ghost) return;
  e.preventDefault();
  if (Math.hypot(e.clientX - lift.x, e.clientY - lift.y) > 6) lift.moved = true;
  lift.ghost.style.left = e.clientX - lift.dx + 'px'; lift.ghost.style.top = e.clientY - lift.dy + 'px';
  tlAutoScroll(e.clientY);
  const tg = lift.moved ? liftTarget(e.clientX, e.clientY) : null;
  const row = typeof tg === 'string' ? null : tg;
  document.querySelectorAll('#list .drop').forEach(x => x !== row && x.classList.remove('drop')); row?.classList.add('drop');
  lift.out?.classList.toggle('on', lift.moved && tg === null);
}, { passive: false });
function liftEnd(e, cancel) {
  if (lpPress) { clearTimeout(lpPress.timer); lpPress = null; return; }
  const L = lift; if (!L) return;
  const tg = !cancel && L.moved ? liftTarget(e.clientX, e.clientY) : null; lift = null;
  L.el.classList.remove('held'); L.ghost?.remove(); L.out?.remove(); document.querySelectorAll('#list .drop').forEach(x => x.classList.remove('drop'));
  quiet(); if (cancel) return;
  const t = tasks.find(x => x.id === L.id); if (!t) return;
  if (!L.moved) { setTimeout(() => openCtx(t.id), 60); return; }
  if (tg === 'self') return;
  if (!tg) { if (L.parent && t.parentId === L.parent) unnestTask(t); return; }
  if (L.month) { if (tg.dataset.d && tg.dataset.d !== t.date) { calSel = tg.dataset.d; moveTaskTo(t, { date: tg.dataset.d }); } return; }
  nestTask(t, tasks.find(x => x.id === rowId(tg)));
}
// Una tarea soltada encima de otra pasa a ser una de sus partes (con sus propias partes, si las tenía)
function nestTask(t, target) {
  const root = target?.parentId ? tasks.find(x => x.id === target.parentId) || target : target;
  if (!root || root.id === t.id || root.parentId === t.id) return;
  const kids = children(t.id), moved = [t, ...kids], snaps = snapshot([...moved, root]);
  let order = Math.max(-1, ...children(root.id).map(c => Number(c.order) || 0)) + 1;
  moved.forEach(x => Object.assign(x, { parentId: root.id, order: order++, date: root.date || '', inbox: false, someday: false, project: root.project || '', cat: root.cat || x.cat }));
  if (root.done && moved.some(x => !x.done)) setDone(root, false);
  store.putMany(moved.concat(root)).catch(writeFailed);
  openGroups.add('lp' + root.id); openGroups.add(`hp|${root.id}|${t.time || ''}|${t.endTime || ''}`);
  const n = children(root.id).length;
  showToast(`${t.title} → dentro de ${root.title} (${n} ${n === 1 ? 'parte' : 'partes'})`, () => { restore(snaps); store.putMany(snaps).catch(writeFailed); });
  render();
}
// Sacar una parte: vuelve a ser una tarea suelta (con su fecha, si la tiene)
function unnestTask(t) {
  const par = tasks.find(x => x.id === t.parentId), snaps = snapshot([t, ...(par ? [par] : [])]);
  t.parentId = ''; delete t.order;
  const writes = [t];
  // Si la grande se había dado por hecha y ya no le quedan partes, sigue como estaba; si le quedan y todas están hechas, se completa
  if (par) { const pr = progressOf(par.id); if (pr.total && pr.done === pr.total && !par.done) { setDone(par, true); writes.push(par); } }
  store.putMany(writes).catch(writeFailed);
  showToast(`${t.title} ya no está dentro de ${par ? par.title : 'la otra'}`, () => { restore(snaps); });
  render();
}
document.addEventListener('pointerup', e => liftEnd(e, false));
document.addEventListener('pointercancel', e => liftEnd(e, true));

// ---------- Listas: sin fecha, con bandera, algún día, compra, proyectos, listas inteligentes y etiquetas ----------
let listSel = null;
try { localStorage.removeItem('mis-tareas-boards'); } catch {}
// Sin fecha de verdad: ni la suya, ni la de sus partes pendientes, ni la de la tarea en la que está metida
const noDate = t => !t.date && !children(t.id).some(c => c.date && (!c.done || t.done)) && !(t.parentId && tasks.find(p => p.id === t.parentId)?.date);
function listHit(k, t) {
  if (k === 'sinfecha') return noDate(t) && !t.inbox && !t.someday && !(isLoop(t) && !t.done);
  if (k === 'vuelven') return isLoop(t) && !t.done && !t.parentId;
  if (k === 'someday') return !t.date && !!t.someday;
  if (k === 'flag') return !!t.flag;
  if (k === 'estudio') return !t.parentId && isStudyTask(t);
  if (k.startsWith('p:')) return t.project === k.slice(2);
  if (k.startsWith('t:')) return (t.tags || []).includes(k.slice(2));
  if (k.startsWith('f:')) { const f = extra.filters.find(x => x.id === k.slice(2)); return !!f && filterHit(f, t); }
  return false;
}
function listTitle(k) {
  if (!k) return 'Listas';
  if (k === 'proyectos') return 'Proyectos'; if (k === 'mias') return 'Mis listas'; if (k === 'vuelven') return 'Cada cierto tiempo'; if (k === 'sinfecha') return 'Sin fecha'; if (k === 'someday') return 'Algún día'; if (k === 'flag') return 'Con bandera'; if (k === 'estudio') return 'Estudio'; if (k === 'compra') return 'Compra';
  if (k.startsWith('p:')) return projects.find(p => p.id === k.slice(2))?.name || 'Proyecto';
  if (k.startsWith('t:')) return '@' + k.slice(2);
  if (k.startsWith('f:')) return extra.filters.find(x => x.id === k.slice(2))?.name || 'Lista';
  return 'Listas';
}
const projStats = id => { const r = tasks.filter(t => t.project === id && !t.parentId); return { done: r.filter(t => t.done).length, total: r.length }; };
const dueTxt = d => { const n = Math.round((parseISO(d) - parseISO(todayISO())) / 864e5); return n === 0 ? 'es hoy' : n === 1 ? 'mañana' : n > 0 ? `faltan ${n} días` : `hace ${-n} días`; };
function projCardHTML(p) {
  const s = projStats(p.id), pct = s.total ? Math.round(s.done / s.total * 100) : 0, nn = 0;
  return `<button class="pcard2${p.done ? ' done' : ''}" data-act="lsel" data-k="p:${p.id}" style="--c:${colorVar(p.color)}"><b>${esc(p.name)}</b>
    <small>${[p.due && !p.done ? `📅 ${dueTxt(p.due)}` : '', `${s.done}/${s.total} tareas`, nn ? `${nn} ${nn === 1 ? 'nota' : 'notas'}` : ''].filter(Boolean).join(' · ')}</small>
    <span class="pbar"><i style="width:${pct}%"></i></span></button>`;
}
const studyCat = () => cats.find(c => c.id === 'estudio' || /^estudio/i.test(c.name));
const newLoop = () => openForm(null, { cat: cats.find(c => c.id === 'casa' || /^casa$/i.test(c.name))?.id || '', loop: 7 });
function listasHubHTML(byCat) {
  const n = k => tasks.filter(t => !t.done && byCat(t) && listHit(k, t)).length;
  const tile = (attrs, ic, name, cnt, c, cls = '') => `<button class="ltile ${cls}" ${attrs}${c ? ` style="--c:${c}"` : ''}><span class="lt1"><span class="li">${ic}</span><b>${cnt || ''}</b></span><span class="ln">${name}</span></button>`;
  // Lo que no tiene fecha, a la vista: las tres primeras y el total
  const hit = tasks.filter(t => !t.done && byCat(t) && listHit('sinfecha', t)), ids = new Set(hit.map(t => t.id)), roots = hit.filter(t => !t.parentId || !ids.has(t.parentId)).sort(sortTasks);
  let h = `<section class="lbig"><button class="lbh" data-act="lsel" data-k="sinfecha"><span>Sin fecha</span><b>${roots.length || ''} ›</b></button>${roots.slice(0, 3).map(t => `<div class="lbrow"><span class="lbt" data-act="details" data-id="${t.id}">${esc(t.title)}</span>${ckBtn({ ids: [t.id], color: 'var(--accent-ink)', done: false, title: t.title }).replace('data-act="gtoggle"', `data-act="toggle" data-id="${t.id}"`)}</div>`).join('') || '<p>Nada suelto. Aquí sale lo que apuntes sin día.</p>'}</section>`;
  const sc = studyCat();
  const nv = tasks.filter(t => byCat(t) && loopDue(t)).length;
  h += `<div class="ltiles">${tile('data-act="lsel" data-k="proyectos"', icon('folder'), 'Proyectos', projects.filter(p => !p.done).length, 'var(--k-violeta)')}${tile('data-act="lsel" data-k="mias"', icon('clipboard'), 'Mis listas', extra.filters.length, 'var(--k-azul)')}${tile('data-act="lsel" data-k="vuelven"', icon('repeat'), 'Cada cierto tiempo', nv, 'var(--k-turquesa)')}${tile('data-act="lsel" data-k="flag"', '🚩', 'Con bandera', n('flag'), '', 'red')}${tile('data-act="lsel" data-k="compra"', '🛒', 'Compra', shop.filter(s => !s.done).length, 'var(--k-verde)')}${tile('data-act="shelf" data-k="books"', '📚', 'Libros', shelf.books.items.filter(b => b.status !== 'read').length, 'var(--k-naranja)')}${tile('data-act="shelf" data-k="movies"', '🎬', 'Películas', shelf.movies.items.filter(b => b.status !== 'read').length, 'var(--k-rosa)')}${sc ? tile('data-act="lsel" data-k="estudio"', '🎓', 'Estudio', n('estudio'), colorVar(sc.color)) : ''}</div>`;
  return h;
}
// Los proyectos y las listas que has creado: cada cosa en su página, con su botón de crear dentro
function misProyectosHTML() {
  const ps = projects.filter(p => !p.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.order - b.order), doneP = projects.filter(p => p.done);
  return `<button class="hnew" data-act="pnew">${icon('plus')} Nuevo proyecto</button>${ps.length ? `<div class="plist">${ps.map(projCardHTML).join('')}</div>` : '<p class="hint">Un proyecto junta las tareas de algo grande: una mudanza, un viaje.</p>'}`
    + (doneP.length ? `<details class="box-card"><summary>Proyectos terminados (${doneP.length})</summary><div class="plist">${doneP.map(projCardHTML).join('')}</div></details>` : '');
}
function misListasHTML() {
  return `<button class="hnew" data-act="fnew">${icon('plus')} Nueva lista</button>${extra.filters.length ? `<div class="ltiles">${extra.filters.map(f => `<button class="ltile" data-act="lsel" data-k="f:${f.id}" style="--c:var(--k-azul)"><span class="lt1"><span class="li">${icon('clipboard')}</span><b>${tasks.filter(t => filterMatch(f, t)).length || ''}</b></span><span class="ln">${esc(f.name)}</span></button>`).join('')}</div>` : '<p class="hint">Una lista se rellena sola, por ejemplo con lo de Casa que lleva bandera.</p>'}`;
}
// Lo que vuelve al hacerlo, ordenado por lo que más toca
const loopDue = t => isLoop(t) && !t.done && !t.date && !t.parentId && loopInfo(t).due;
const loopSort = (a, b) => { const x = loopInfo(a), y = loopInfo(b); return (y.ratio ?? -1) - (x.ratio ?? -1) || (y.days ?? 9999) - (x.days ?? 9999) || a.title.localeCompare(b.title, 'es'); };
function loopRow(t) {
  const i = loopInfo(t), pct = i.ratio === null ? 0 : Math.min(100, Math.round(i.ratio * 100));
  return `<div class="vrow${i.due ? ' due' : ''}" style="--c:${taskColor(t)}">${ckBtn({ ids: [t.id], color: taskColor(t), done: false, title: t.title })}<button class="vb" data-act="details" data-id="${t.id}"><span>${esc(t.title)}</span><small>${t.date ? `puesta para ${friendlyDate(t.date).toLowerCase()} · ` : ''}${esc(loopText(t))}</small>${i.ratio === null ? '' : `<span class="vbar"><i style="width:${pct}%"></i></span>`}</button>${rowActs(t.id, t.title)}</div>`;
}
function loopsHTML(byCat) {
  const L = tasks.filter(t => byCat(t) && listHit('vuelven', t)).sort(loopSort), G = [['Ya toca', []], ['Pronto', []], ['Más adelante', []], ['Cuando haga falta', []]];
  L.forEach(t => { const i = loopInfo(t); G[i.ratio === null ? 3 : i.due ? 0 : i.ratio >= .7 ? 1 : 2][1].push(t); });
  return L.length ? G.filter(g => g[1].length).map(([n, l]) => `<h2 class="group"><span>${n}</span><span>${l.length}</span></h2><div class="vlist">${l.map(loopRow).join('')}</div>`).join('')
    : '<div class="empty"><strong>Lo que se hace cada cierto tiempo</strong><span>La aspiradora, las sábanas, regar… Al tacharlas quedan hechas ese día y vuelven aquí, contando desde la última vez.</span></div>';
}
// Estudio: una fila por asignatura o examen, con lo que llevas hecho
function studyHTML(byCat) {
  const subs = tasks.filter(t => !t.done && byCat(t) && listHit('estudio', t)).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.title.localeCompare(b.title, 'es'));
  return subs.length ? `<div class="lrows">${subs.map(t => { const pr = progressOf(t.id);
    return `<button class="lrow subj" data-act="details" data-id="${t.id}" style="--c:${taskColor(t)}"><span class="dot" style="background:var(--c)"></span><span>${esc(t.title)}</span>${pr.total ? `<span class="pbar"><i style="width:${pr.done / pr.total * 100}%"></i></span><small>${pr.done} de ${pr.total}</small>` : `<small class="when">${t.date ? friendlyDate(t.date) : 'Sin fecha'}</small>`}</button>`; }).join('')}</div>`
    : '<div class="empty"><strong>Vacío</strong><span>Aquí saldrá lo que añadas con la categoría Estudio.</span></div>';
}
function listViewHTML(byCat) {
  const k = listSel;
  const head = () => `<div class="lhead"><button class="btn ghost small" data-act="lback">‹ ${k.startsWith('p:') ? 'Proyectos' : /^[ft]:/.test(k) ? 'Mis listas' : 'Listas'}</button><b>${esc(listTitle(k))}</b></div>`;
  if (k === 'proyectos') return { html: head() + misProyectosHTML(), count: 0, doneCount: 0 };
  if (k === 'mias') return { html: head() + misListasHTML(), count: 0, doneCount: 0 };
  if (k === 'compra') return { html: head() + shopHTML(), count: 0, doneCount: 0 };
  if (k === 'estudio') return { html: head() + studyHTML(byCat) + '<button class="btn ghost" data-act="studynew" style="margin-top:10px">+ Añadir</button>', count: 0, doneCount: 0 };
  if (k === 'vuelven') return { html: head() + loopsHTML(byCat) + '<button class="hnew" data-act="loopnew">' + icon('plus') + ' Añadir</button>', count: 0, doneCount: 0 };
  const p = k.startsWith('p:') ? projects.find(x => x.id === k.slice(2)) : null;
  if (k.startsWith('p:') && !p) { listSel = null; return { html: listasHubHTML(byCat), count: 0, doneCount: 0 }; }
  const hit = tasks.filter(t => byCat(t) && listHit(k, t));
  const pend = hit.filter(t => !t.done).sort(sortTasks), done = hit.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  let html = head() + (p ? projHeadHTML(p) : '');
  {
    if (!pend.length) html += `<div class="empty"><strong>${p ? 'Sin tareas pendientes' : 'Nada por aquí'}</strong><span>Pulsa + para añadir una.</span></div>`;
    else html += k === 'sinfecha' || k === 'someday' ? `<ul class="list">${listItemsHTML(pend)}</ul>` : groupedOrFlat(pend);
    if (showDone && done.length) html += `<h2 class="group"><span>Hechas</span><span>${done.length}</span></h2><ul class="list">${done.slice(0, 50).map(taskHTML).join('')}</ul>`;
  }
  return { html, count: pend.length, doneCount: done.length };
}
function projHeadHTML(p) {
  const s = projStats(p.id), pct = s.total ? Math.round(s.done / s.total * 100) : 0;
  return `<div class="phead" style="--c:${colorVar(p.color)}"><div class="pht"><b>${p.done ? '✓ ' : ''}${esc(p.name)}</b><button class="iconbtn" data-act="pedit" data-id="${p.id}" aria-label="Editar proyecto">${PENCIL}</button></div>
    ${p.due ? `<small>📅 ${longDate(p.due)}${p.done ? '' : ' · ' + dueTxt(p.due)}</small>` : ''}
    <div class="dprog"><span class="pbar"><i style="width:${pct}%"></i></span>${s.done}/${s.total} tareas · ${pct}%</div>
    ${p.notes ? `<p class="dnotes">${esc(p.notes)}</p>` : ''}</div>`;
}
// --- Proyectos ---
let projId = null, projColor = 'azul', projDelArmed = false;
function openProject(id) {
  const p = id ? projects.find(x => x.id === id) : null;
  projFor = null; projId = p ? p.id : null; projColor = p ? p.color : COLORS[projects.length % COLORS.length]; projDelArmed = false;
  $('#projTitle').textContent = p ? 'Editar proyecto' : 'Nuevo proyecto';
  $('#projName').value = p ? p.name : ''; $('#projDue').value = p ? p.due : ''; $('#projNotes').value = p ? p.notes : ''; $('#projCd').checked = !!p?.cd;
  $('#projDone').hidden = !p; $('#projDone').textContent = p?.done ? 'Volver a abrirlo' : '✓ Proyecto terminado';
  $('#projDel').hidden = !p; $('#projDel').textContent = 'Borrar proyecto';
  renderProjForm(); openSheet('#projSheet');
  if (!p) setTimeout(() => $('#projName').focus(), 60);
}
function renderProjForm() {
  $('#projColors').innerHTML = COLORS.map(c => `<button type="button" class="swatch${projColor === c ? ' on' : ''}" data-pc="${c}" style="background:${colorVar(c)}" aria-label="${c}"></button>`).join('');
  $('#projDueText').textContent = $('#projDue').value ? longDate($('#projDue').value) : 'Sin fecha límite';
}
$('#projColors').addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (b) { projColor = b.dataset.pc; renderProjForm(); } });
$('#projDue').addEventListener('change', renderProjForm);
$('#projSheet').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#projName').value.trim(); if (!name) { $('#projName').focus(); return; }
  const old = projId ? projects.find(x => x.id === projId) : null;
  const p = { ...(old || { id: 'p' + uid(), created: Date.now(), order: Date.now(), done: false }), name, color: projColor, due: $('#projDue').value, notes: $('#projNotes').value.trim(), cd: $('#projCd').checked };
  saveRow('projects', p); closeSheets();
  const mv = !old && projFor && tasks.find(t => t.id === projFor); projFor = null;
  if (mv) { moveToProject(mv, p.id); return; }
  if (!old) { view = 'sinfecha'; listSel = 'p:' + p.id; $('#scroller').scrollTop = 0; }
  render();
});
$('#projDone').addEventListener('click', () => { const p = projects.find(x => x.id === projId); if (!p) return; saveRow('projects', { ...p, done: !p.done }); closeSheets(); showToast(p.done ? `Abierto otra vez: ${p.name}` : `🎉 ¡Proyecto terminado! ${p.name}`); render(); });
$('#projDel').addEventListener('click', () => {
  const p = projects.find(x => x.id === projId); if (!p) return;
  if (!projDelArmed) { projDelArmed = true; $('#projDel').textContent = 'Toca otra vez: las tareas y notas se quedan, solo sin proyecto'; return; }
  const tl = tasks.filter(t => t.project === p.id), nl = notes.filter(n => n.project === p.id), ts = snapshot(tl);
  tl.forEach(t => { t.project = ''; }); if (tl.length) store.putMany(tl).catch(writeFailed);
  nl.forEach(n => saveRow('notes', { ...n, project: '' }));
  dropRow('projects', p.id); closeSheets(); if (listSel === 'p:' + p.id) listSel = null;
  const tid = toTrash('proj', p.name, { p, tasks: tl.map(t => t.id), notes: nl.map(n => n.id) });
  showToast(`Proyecto borrado: ${p.name}`, () => { saveRow('projects', p); restore(ts); nl.forEach(n => saveRow('notes', n)); dropRow('trash', tid); });
  render();
});
function projOptions(sel) { return `<option value="">Sin proyecto</option>` + projects.filter(p => !p.done || p.id === sel).map(p => `<option value="${p.id}"${p.id === sel ? ' selected' : ''}>📁 ${esc(p.name)}</option>`).join(''); }

// --- Compra ---
let shopEdit = null, shopSecsEdit = false;
// Apartados de la compra: los de siempre o los tuyos (les cambias el nombre, los quitas, añades y ordenas)
const shopSecs = () => { const l = extra.prefs?.shopSecs; return Array.isArray(l) && l.length ? l : SHOP_SECS.map(([k, , n]) => [k, n]); };
const shopFallback = () => { const l = shopSecs(); return (l.find(x => x[0] === 'otros') || l[l.length - 1])[0]; };
const secOf = s => shopSecs().some(x => x[0] === s.sec) ? s.sec : shopFallback();
const pickSec = (name, learned) => { const k = shopSection(name, learned); return shopSecs().some(x => x[0] === k) ? k : shopFallback(); };
function saveShopSecs(l) { extra.prefs = { ...extra.prefs, shopSecs: l }; store.saveExtra('prefs').catch(writeFailed); render(); }
const shopRowHTML = s => `<div class="shoprow${s.done ? ' done' : ''}" style="--c:var(--accent)"><button class="check" data-act="shoptoggle" data-id="${s.id}" aria-label="${s.done ? 'Sacar del carro' : 'Al carro'}: ${esc(s.name)}">${TICK('var(--surface)')}</button><span class="sn" data-act="shopedit" data-id="${s.id}">${esc(s.name)}</span></div>`
  + (shopEdit === s.id ? `<div class="shopedit"><input class="inp" type="text" data-shopname="${s.id}" value="${esc(s.name)}" maxlength="100" aria-label="Nombre" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" enterkeyhint="done"><span class="label">¿En qué apartado va?</span><div class="chips wrap">${shopSecs().map(([k, n]) => `<button type="button" class="chip ${secOf(s) === k ? 'on' : ''}" data-act="shopsec" data-id="${s.id}" data-sec="${esc(k)}">${esc(n)}</button>`).join('')}</div><button type="button" class="btn danger small" data-act="shopdel" data-id="${s.id}">Quitar de la lista</button></div>` : '');
function shopSecsHTML() {
  const l = shopSecs();
  return `<div class="editbox shopsecs"><span class="label">Apartados de la compra</span>
    ${l.map(([k, n], i) => `<div class="secedit"><input class="inp" type="text" data-secname="${esc(k)}" value="${esc(n)}" maxlength="40" aria-label="Nombre del apartado" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" enterkeyhint="done"><button type="button" class="iconbtn sm" data-act="secmove" data-k="${esc(k)}" data-d="-1" aria-label="Subir ${esc(n)}"${i ? '' : ' disabled'}>↑</button><button type="button" class="iconbtn sm" data-act="secmove" data-k="${esc(k)}" data-d="1" aria-label="Bajar ${esc(n)}"${i < l.length - 1 ? '' : ' disabled'}>↓</button>${l.length > 1 ? `<button type="button" class="sqbtn danger" data-act="secdel" data-k="${esc(k)}" aria-label="Quitar el apartado ${esc(n)}">${TRASH}</button>` : ''}</div>`).join('')}
    <form class="quick" id="secAddForm"><input class="inp" type="text" id="secAddText" placeholder="Nuevo apartado (p. ej. Farmacia)" maxlength="40" aria-label="Nuevo apartado" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" enterkeyhint="done"><button class="btn primary" type="submit" aria-label="Añadir apartado">+</button></form>
    <div class="secfoot"><button type="button" class="btn ghost small" data-act="secreset">Volver a los de siempre</button><button type="button" class="btn primary small" data-act="shopsecs">Listo</button></div></div>`;
}
function shopHTML() {
  const pend = shop.filter(s => !s.done), done = shop.filter(s => s.done);
  let h = `<div class="chips" style="margin:0 0 8px"><button class="chip" data-act="shopsecs" aria-pressed="${shopSecsEdit}">Apartados</button>${store.fb ? `<button class="chip" data-act="shopshare" aria-pressed="${!!shopCode}">${shopCode ? 'Compartida' : 'Compartir'}</button>` : ''}</div>${shopSecsEdit ? shopSecsHTML() : ''}<form class="quick" id="listAddForm"><input class="inp" type="text" id="listAddText" placeholder="Añadir… (varias con comas: leche, pan, huevos)" aria-label="Añadir a la lista" name="nota-lista" autocomplete="off" autocorrect="on" data-1p-ignore data-lpignore="true" data-form-type="other" enterkeyhint="done"><button class="btn primary" type="submit">+</button></form>`;
  if (!shop.length) return h + '<div class="empty"><strong>La lista está vacía</strong><span>Escribe lo que necesitas y lo ordeno por apartados del súper. Toca una cosa para cambiarle el nombre o el apartado.</span></div>';
  shopSecs().forEach(([sec, name]) => {
    const l = pend.filter(s => secOf(s) === sec).sort((a, b) => a.order - b.order); if (!l.length) return;
    h += `<h2 class="group"><span>${esc(name)}</span><span>${l.length}</span></h2><div class="shoplist">${l.map(shopRowHTML).join('')}</div>`;
  });
  if (!pend.length) h += '<p class="hint" style="text-align:center;margin:10px 0">¡Lo tienes todo!</p>';
  if (done.length) h += `<h2 class="group"><span>En el carro</span><button class="btn ghost small" data-act="shopclear">Vaciar (${done.length})</button></h2><div class="shoplist">${done.sort((a, b) => a.order - b.order).map(shopRowHTML).join('')}</div>`;
  return h;
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'secAddForm') return;
  e.preventDefault();
  const n = $('#secAddText').value.trim(); if (!n) return;
  saveShopSecs([...shopSecs(), ['u' + uid(), n.slice(0, 40)]]); $('#secAddText')?.focus();
});
// Cambiar el nombre de un apartado o de una cosa de la lista
$('#list').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-secname], [data-shopname]')) { e.preventDefault(); e.target.blur(); } });
$('#list').addEventListener('change', e => {
  const k = e.target.dataset?.secname, sid = e.target.dataset?.shopname;
  if (k !== undefined) { const v = e.target.value.trim(); if (v) saveShopSecs(shopSecs().map(x => x[0] === k ? [k, v.slice(0, 40)] : x)); else render(); }
  else if (sid) { const s = shop.find(x => x.id === sid), v = e.target.value.trim(); if (s && v && v !== s.name) { saveRow('shop', { ...s, name: v.slice(0, 100) }); shopEdit = null; } render(); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'listAddForm') return;
  e.preventDefault();
  const names = $('#listAddText').value.split(/[,\n;]+/).map(s => s.trim()).filter(Boolean); if (!names.length) return;
  const learned = extra.prefs.shopMap || {}, have = new Set(shop.filter(s => !s.done).map(s => shopKey(s.name))); let added = 0;
  names.forEach((name, i) => {
    const old = shop.find(s => s.done && shopKey(s.name) === shopKey(name));
    if (have.has(shopKey(name))) return;
    if (old) { saveRow('shop', { ...old, done: false, order: Date.now() + i }); added++; return; }
    saveRow('shop', { id: 's' + uid(), name: cap(name), sec: pickSec(name, learned), done: false, order: Date.now() + i }); added++;
  });
  $('#listAddText').value = ''; if (!added) showToast('Ya estaba en la lista');
  render(); $('#listAddText')?.focus();
});

// ---------- Compartir la compra ----------
// Un código secreto (como el de Siri) es la lista: quien lo tiene puede unirse. Cada uno sigue con su cuenta.
let shopUnsub = null, pendingJoin = (() => { try { const c = new URLSearchParams(location.search).get('compra'); if (c) history.replaceState(null, '', location.pathname); return c && /^[a-z0-9]{20,40}$/.test(c) ? c : null; } catch { return null; } })();
let leaveArmed = null;
const shareLink = () => `${location.origin}${location.pathname}?compra=${shopCode}`;
function renderShare(prefill = '') {
  const b = $('#shareBody');
  if (shopCode) {
    b.innerHTML = `<p class="hint">Esta lista de la compra está <b>compartida</b>: lo que añade o marca cualquiera lo veis todos al momento.</p>
      <button class="btn primary block" type="button" data-sh="send">Invitar a alguien</button>
      <div class="copyrow"><span class="label">Código de la lista</span><div class="code" id="shareCode">${esc(shopCode)}</div><button class="btn small" type="button" data-sh="copy">Copiar enlace</button></div>
      <p class="hint">Quien abra el enlace (con su propia cuenta de Mis Tareas) se une a la lista. No ve nada más tuyo.</p>
      <button class="btn danger block" type="button" data-sh="leave">${leaveArmed ? 'Toca otra vez: te quedas con una copia y sales' : 'Dejar de compartir'}</button>
      <p class="okmsg" id="shareMsg" hidden></p>`;
  } else {
    b.innerHTML = `<p class="hint">Comparte la compra con quien la hace contigo: los dos veis la misma lista y, cuando uno marca algo, al otro le sale en el carro.</p>
      <button class="btn primary block" type="button" data-sh="new">Compartir mi lista</button>
      <h4>¿Te han invitado?</h4>
      <div class="partadd"><input class="inp" type="text" id="shareJoin" placeholder="Pega el código o el enlace" value="${esc(prefill)}" autocomplete="off" aria-label="Código de la lista"><button class="btn" type="button" data-sh="join">Unirme</button></div>
      <p class="hint">Lo que ya tengas en tu lista se pasa a la compartida.</p>
      <p class="okmsg" id="shareMsg" hidden></p>`;
  }
}
const shareMsg = t => { const m = $('#shareMsg'); if (m) { m.textContent = t; m.hidden = false; } };
// Pasa las cosas de la lista actual a otra (la compartida o la tuya)
async function moveShopTo(items, ref) { for (const it of items) { const { id, ...rest } = it; await store.fb.setDoc(ref(id), cleanShop(rest)); } }
async function useShop(code, items) {
  const fs = store.fb, mine = id => fs.doc(fs.db, 'users', store.uid, 'shop', id), shared = id => fs.doc(fs.db, 'shared', code, 'shop', id);
  await moveShopTo(items, shared);
  await fs.setDoc(store.ref('settings', 'shopshare'), { code });
  for (const it of items) await fs.deleteDoc(mine(it.id)).catch(() => {});
}
$('#shareBody').addEventListener('click', async e => {
  const a = e.target.closest('[data-sh]')?.dataset.sh; if (!a || !store.fb) return;
  const fs = store.fb;
  try {
    if (a === 'new') {
      const r = new Uint8Array(18); crypto.getRandomValues(r); const code = [...r].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 24);
      await fs.setDoc(fs.doc(fs.db, 'shared', code), { owner: store.uid, members: [store.uid], creada: new Date().toISOString() });
      await useShop(code, shop.slice());
      showToast('Lista compartida: ahora invita a alguien');
    } else if (a === 'join') {
      const raw = $('#shareJoin').value.trim(), code = (raw.match(/compra=([a-z0-9]+)/) || [, raw])[1].toLowerCase();
      if (!/^[a-z0-9]{20,40}$/.test(code)) return shareMsg('Ese código no parece correcto. Pega el enlace entero que te pasaron.');
      await fs.updateDoc(fs.doc(fs.db, 'shared', code), { members: fs.arrayUnion(store.uid) });
      await useShop(code, shop.filter(s => !s.done));
      showToast('¡Ya compartís la lista de la compra!');
    } else if (a === 'copy' || a === 'send') {
      const text = `Únete a mi lista de la compra en Mis Tareas: ${shareLink()}`;
      if (a === 'send' && navigator.share) { try { await navigator.share({ title: 'Lista de la compra', text }); } catch {} return; }
      try { await navigator.clipboard.writeText(shareLink()); shareMsg('Enlace copiado. Pásaselo por WhatsApp o por donde quieras.'); } catch { shareMsg(shareLink()); }
    } else if (a === 'leave') {
      if (!leaveArmed) { leaveArmed = setTimeout(() => { leaveArmed = null; renderShare(); }, 4000); return renderShare(); }
      clearTimeout(leaveArmed); leaveArmed = null;
      const code = shopCode, items = shop.slice();
      await moveShopTo(items, id => fs.doc(fs.db, 'users', store.uid, 'shop', id));
      await fs.deleteDoc(store.ref('settings', 'shopshare'));
      await fs.updateDoc(fs.doc(fs.db, 'shared', code), { members: fs.arrayRemove(store.uid) }).catch(() => {});
      showToast('Ya no compartes la compra. Te has quedado con una copia.');
    }
  } catch (err) {
    logError(err.message, 'compartir compra');
    shareMsg(a === 'join' ? 'No encuentro esa lista. Revisa el código o pide que te lo vuelvan a pasar.' : 'No se pudo hacer. Comprueba la conexión y vuelve a intentarlo.');
  }
});

// ---------- Tarjeta de nota (en Notas y en los proyectos) ----------
const noteLines = body => String(body || '').split('\n').map(l => l.replace(/^\[ \] ?/, '☐ ').replace(/^\[x\] ?/i, '☑ ')).filter(l => l.trim());
const noteName0 = n => n.journal ? `Diario · ${cap(parseISO(n.journal).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}` : (n.title || noteLines(n.body)[0] || 'Nota sin título');
const noteName = n => noteName0(n);
function noteCardHTML(n) {
  if (n.locked) return `<button class="ncard locked" data-act="nopen" data-id="${n.id}"><b>🔒 ${esc(noteName(n))}</b><span class="nprev">Nota privada · se abre con Face ID</span><small>${new Date(n.updated).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}${n.folder ? ' · 📁 ' + esc(n.folder) : ''}</small></button>`;
  const lines = noteLines(n.body).slice(n.title || n.journal ? 0 : 1, (n.title || n.journal ? 0 : 1) + 4), p = n.project ? projects.find(x => x.id === n.project) : null;
  const when = new Date(n.updated).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  return `<button class="ncard${n.journal ? ' journal' : ''}" data-act="nopen" data-id="${n.id}">${n.photos[0] ? `<img data-file="${n.photos[0]}" alt="">` : ''}
    <b>${n.pinned ? '📌 ' : n.journal ? '📓 ' : ''}${esc(noteName(n))}</b>${lines.length ? `<span class="nprev">${lines.map(esc).join('<br>')}</span>` : ''}
    <small>${[when, n.folder ? '📁 ' + esc(n.folder) : '', p ? esc(p.name) : '', n.photos.length > 1 ? `🖼 ${n.photos.length}` : ''].filter(Boolean).join(' · ')}</small></button>`;
}

// ---------- Fotos y dibujos: se guardan aparte (en "files") y se cargan cuando hacen falta ----------
const fileCache = new Map();
async function putFile(data, kind) {
  const id = 'f' + uid(); fileCache.set(id, data);
  if (store.fb) await store.fb.setDoc(store.ref('files', id), { data, kind, created: Date.now() });
  else { try { localStorage.setItem('mis-tareas-file-' + id, data); } catch {} }
  return id;
}
async function putFileAt(id, data) {
  fileCache.set(id, data);
  if (store.fb) await store.fb.setDoc(store.ref('files', id), { data, kind: 'photo', created: Date.now() });
  else { try { localStorage.setItem('mis-tareas-file-' + id, data); } catch {} }
}
async function getFile(id) {
  if (fileCache.has(id)) return fileCache.get(id);
  let d = null;
  try { if (store.fb) { const s = await store.fb.getDoc(store.ref('files', id)); d = s.exists() ? s.data().data : null; } else d = localStorage.getItem('mis-tareas-file-' + id); }
  catch (e) { logError(e.message, 'foto'); }
  if (d) fileCache.set(id, d);
  return d;
}
function delFile(id) { fileCache.delete(id); (store.fb ? store.fb.deleteDoc(store.ref('files', id)) : Promise.resolve(localStorage.removeItem('mis-tareas-file-' + id))).catch(() => {}); }
function hydrateImgs(root) { (root || document).querySelectorAll('img[data-file]:not([src])').forEach(async img => { const d = await getFile(img.dataset.file); if (d) img.src = d; else img.classList.add('missing'); }); }
// Achica la foto (máx. 1400 px) para que quepa y cargue rápido
async function imageToData(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo abrir la foto')); i.src = url; });
    let s = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), q = 0.78;
    for (let k = 0; k < 7; k++) {
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q); if (d.length < 900000) return d;
      s *= 0.8; q = Math.max(0.5, q - 0.07);
    }
    throw new Error('La foto es demasiado grande');
  } finally { URL.revokeObjectURL(url); }
}
// Dónde van las fotos: la nota que estás editando o una tarea
function photoList(ctx) { return ctx.kind === 'note' ? (noteDraft?.photos || []) : (tasks.find(t => t.id === ctx.id)?.photos || []); }
function setPhotoList(ctx, list) {
  if (ctx.kind === 'note') { if (!noteDraft) return; noteDraft.photos = list; renderNotePhotos(); saveNote(); }
  else { const t = tasks.find(x => x.id === ctx.id); if (!t) return; t.photos = list; store.put(t).catch(writeFailed); render(); }
}
async function addPhotos(files, ctx) {
  const list = [...files].filter(f => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)); if (!list.length) return;
  showToast(list.length > 1 ? `Guardando ${list.length} fotos…` : 'Guardando la foto…');
  for (const f of list) {
    try { const data = await imageToData(f), id = await putFile(data, 'photo'); setPhotoList(ctx, [...photoList(ctx), id]); }
    catch (e) { logError(e.message, 'foto'); showToast(e.message || 'No se pudo guardar la foto'); return; }
  }
  showToast(list.length > 1 ? `${list.length} fotos guardadas` : 'Foto guardada');
}
const photosHTML = (ids, ctxAttr) => ids.length ? `<div class="nphotos">${ids.map(id => `<button type="button" class="nphoto" data-photo="${id}" ${ctxAttr}><img data-file="${id}" alt="Foto"></button>`).join('')}</div>` : '';
// --- Ver una foto en grande ---
let viewer = null;
async function openViewer(id, ctx) {
  viewer = { id, ctx }; const v = $('#photoView');
  $('#pvImg').removeAttribute('src'); v.hidden = false; $('#pvDel').textContent = 'Borrar';
  const d = await getFile(id); if (viewer?.id === id && d) $('#pvImg').src = d;
}
function closeViewer() { $('#photoView').hidden = true; viewer = null; }
$('#pvClose').addEventListener('click', closeViewer);
$('#pvDel').addEventListener('click', () => {
  if (!viewer) return;
  if ($('#pvDel').textContent === 'Borrar') { $('#pvDel').textContent = '¿Seguro? Toca otra vez'; return; }
  const { id, ctx } = viewer; setPhotoList(ctx, photoList(ctx).filter(x => x !== id)); delFile(id); closeViewer();
});
$('#pvDraw').addEventListener('click', async () => {
  if (!viewer) return; const { id, ctx } = viewer, d = await getFile(id); closeViewer();
  openDraw(d, async nd => { const nid = await putFile(nd, 'draw'); setPhotoList(ctx, photoList(ctx).map(x => x === id ? nid : x)); delFile(id); });
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-photo]'); if (!b) return;
  openViewer(b.dataset.photo, b.dataset.ptask ? { kind: 'task', id: b.dataset.ptask } : { kind: 'note' });
});

// ---------- Dibujar (con el Apple Pencil o con el dedo) ----------
const DRAW_COLORS = ['#1b1e1c', '#2747c9', '#c92a2a', '#2b8a3e', '#e8590c', 'rgba(255,212,59,.45)'];
const DRAW_SIZES = [2, 4, 8];
let draw = null;
function openDraw(bgData, onSave) {
  draw = { strokes: [], cur: null, color: DRAW_COLORS[0], size: 4, eraser: false, bg: null, onSave, pen: false };
  $('#drawPad').hidden = false; document.body.classList.add('drawing');
  sizeCanvas();
  if (bgData) { const i = new Image(); i.onload = () => { if (draw) { draw.bg = i; redraw(); } }; i.src = bgData; }
  renderDrawTools(); redraw();
}
function closeDraw() { $('#drawPad').hidden = true; document.body.classList.remove('drawing'); draw = null; }
function sizeCanvas() {
  const c = $('#drawCanvas'), r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); Object.assign(draw, { dpr, w: r.width, h: r.height });
}
function renderDrawTools() {
  $('#drawColors').innerHTML = DRAW_COLORS.map((c, i) => `<button type="button" class="dcol${!draw.eraser && draw.color === c ? ' on' : ''}" data-dc="${i}" style="background:${c}" aria-label="${i === 5 ? 'Rotulador' : 'Color'}"></button>`).join('');
  $('#drawSizes').innerHTML = DRAW_SIZES.map(s => `<button type="button" class="dsz${draw.size === s ? ' on' : ''}" data-ds="${s}" aria-label="Grosor ${s}"><i style="width:${s + 3}px;height:${s + 3}px"></i></button>`).join('');
  $('#drawEraser').setAttribute('aria-pressed', draw.eraser);
}
function paintStroke(g, s) {
  const p = s.pts; if (!p.length) return;
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = s.color;
  if (p.length === 1) { g.fillStyle = s.color; g.beginPath(); g.arc(p[0].x, p[0].y, s.size * (0.5 + p[0].p) / 2, 0, 7); g.fill(); return; }
  for (let i = 1; i < p.length; i++) { g.lineWidth = s.size * (0.5 + p[i].p); g.beginPath(); g.moveTo(p[i - 1].x, p[i - 1].y); g.lineTo(p[i].x, p[i].y); g.stroke(); }
}
function redraw() {
  if (!draw) return;
  const g = $('#drawCanvas').getContext('2d');
  g.setTransform(draw.dpr, 0, 0, draw.dpr, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, draw.w, draw.h);
  if (draw.bg) { const b = draw.bg, s = Math.min(draw.w / b.naturalWidth, draw.h / b.naturalHeight); g.drawImage(b, (draw.w - b.naturalWidth * s) / 2, (draw.h - b.naturalHeight * s) / 2, b.naturalWidth * s, b.naturalHeight * s); }
  draw.strokes.forEach(s => paintStroke(g, s)); if (draw.cur) paintStroke(g, draw.cur);
}
const drawPt = e => { const r = $('#drawCanvas').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pointerType === 'pen' ? Math.max(0.1, e.pressure || 0.5) : 0.5 }; };
// La goma borra trazos enteros (la foto de debajo no se toca)
function eraseAt(pt) { const r = 12; const n = draw.strokes.length; draw.strokes = draw.strokes.filter(s => !s.pts.some(q => Math.hypot(q.x - pt.x, q.y - pt.y) < r + s.size)); if (draw.strokes.length !== n) redraw(); }
$('#drawCanvas').addEventListener('pointerdown', e => {
  if (!draw) return;
  if (e.pointerType === 'pen') draw.pen = true; else if (draw.pen && e.pointerType === 'touch') return; // con el Pencil, la mano no pinta
  e.preventDefault(); try { e.target.setPointerCapture(e.pointerId); } catch {}
  const pt = drawPt(e);
  if (draw.eraser) { draw.erasing = e.pointerId; eraseAt(pt); return; }
  draw.cur = { color: draw.color, size: draw.size, pts: [pt], id: e.pointerId }; redraw();
});
$('#drawCanvas').addEventListener('pointermove', e => {
  if (!draw) return;
  if (draw.erasing === e.pointerId) { (e.getCoalescedEvents?.() || [e]).forEach(x => eraseAt(drawPt(x))); return; }
  const s = draw.cur; if (!s || s.id !== e.pointerId) return;
  const g = $('#drawCanvas').getContext('2d'); g.setTransform(draw.dpr, 0, 0, draw.dpr, 0, 0);
  (e.getCoalescedEvents?.() || [e]).forEach(x => { s.pts.push(drawPt(x)); paintStroke(g, { ...s, pts: s.pts.slice(-2) }); });
});
const drawUp = e => { if (!draw) return; if (draw.erasing === e.pointerId) { draw.erasing = null; return; } if (draw.cur && draw.cur.id === e.pointerId) { draw.strokes.push(draw.cur); draw.cur = null; } };
$('#drawCanvas').addEventListener('pointerup', drawUp);
$('#drawCanvas').addEventListener('pointercancel', drawUp);
$('#drawColors').addEventListener('click', e => { const b = e.target.closest('[data-dc]'); if (!b) return; draw.color = DRAW_COLORS[+b.dataset.dc]; draw.eraser = false; if (+b.dataset.dc === 5 && draw.size < 8) draw.size = 8; renderDrawTools(); });
$('#drawSizes').addEventListener('click', e => { const b = e.target.closest('[data-ds]'); if (!b) return; draw.size = +b.dataset.ds; renderDrawTools(); });
$('#drawEraser').addEventListener('click', () => { draw.eraser = !draw.eraser; renderDrawTools(); });
$('#drawUndo').addEventListener('click', () => { draw.strokes.pop(); redraw(); });
$('#drawClear').addEventListener('click', () => { if (!draw.strokes.length) return; draw.cleared = draw.strokes; draw.strokes = []; redraw(); });
$('#drawCancel').addEventListener('click', () => { if (draw && draw.strokes.length && $('#drawCancel').textContent === 'Cancelar') { $('#drawCancel').textContent = '¿Descartar?'; setTimeout(() => { $('#drawCancel').textContent = 'Cancelar'; }, 2500); return; } $('#drawCancel').textContent = 'Cancelar'; closeDraw(); });
$('#drawSave').addEventListener('click', async () => {
  if (!draw) return;
  if (!draw.strokes.length && !draw.bg) { closeDraw(); return; }
  // Sin foto debajo, se recorta a lo dibujado (con un poco de margen)
  const src = $('#drawCanvas'), D = draw.dpr; let bx = 0, by = 0, bw = src.width, bh = src.height;
  if (!draw.bg) {
    const pts = draw.strokes.flatMap(st => st.pts.map(q => [q.x, q.y, st.size])), pad = 24;
    const x0 = Math.max(0, Math.min(...pts.map(q => q[0] - q[2])) - pad), y0 = Math.max(0, Math.min(...pts.map(q => q[1] - q[2])) - pad);
    const x1 = Math.min(draw.w, Math.max(...pts.map(q => q[0] + q[2])) + pad), y1 = Math.min(draw.h, Math.max(...pts.map(q => q[1] + q[2])) + pad);
    const cw = Math.max(200, x1 - x0), ch = Math.max(160, y1 - y0);
    bx = Math.round(Math.max(0, Math.min(x0, draw.w - cw)) * D); by = Math.round(Math.max(0, Math.min(y0, draw.h - ch)) * D); bw = Math.round(Math.min(cw, draw.w) * D); bh = Math.round(Math.min(ch, draw.h) * D);
  }
  const s = Math.min(1, 1600 / bw), c = document.createElement('canvas');
  c.width = Math.round(bw * s); c.height = Math.round(bh * s); c.getContext('2d').drawImage(src, bx, by, bw, bh, 0, 0, c.width, c.height);
  let data = c.toDataURL('image/png'); if (data.length > 900000) data = c.toDataURL('image/jpeg', 0.85);
  const cb = draw.onSave; closeDraw();
  try { await cb(data); showToast('Dibujo guardado'); } catch (e) { logError(e.message, 'dibujo'); showToast('No se pudo guardar el dibujo'); }
});
addEventListener('resize', () => { if (draw) { sizeCanvas(); redraw(); } });

// ---------- Notas ----------
let noteFolder = '', noteQuery = '', folderAdding = false;
const noteFolders = () => [...new Set([...(extra.prefs.noteFolders || []), ...notes.map(n => n.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'es'));
const journalOf = d => notes.find(n => n.journal === d);
const JOURNAL_TPL = '¿Qué ha ido bien hoy?\n\n\n¿Qué podría haber ido mejor?\n\n\nAlgo que agradezco:\n\n\nMañana quiero:\n';
const journalEmpty = n => n.journal && n.body.trim() === JOURNAL_TPL.trim();
function openJournal(d) { const n = journalOf(d); if (n) openNote(n.id); else openNote(null, { id: 'j' + d, journal: d, body: JOURNAL_TPL }); }
function notesViewHTML() {
  const today = todayISO(), jt = journalOf(today), folders = noteFolders(), q = fold(noteQuery.trim());
  let h = `<div class="nbar"><input class="inp" type="search" id="noteSearch" placeholder="🔍 Buscar en las notas" value="${esc(noteQuery)}" autocomplete="off" aria-label="Buscar en las notas"></div>`;
  if (on('diario') && !q) h += `<button class="hableft" data-act="journal" data-d="${today}"><span>📓</span><span><b>Diario de hoy</b><small>${jt && !journalEmpty(jt) ? 'Ya has escrito hoy · toca para seguir' : '¿Qué tal ha ido el día?'}</small></span><span class="go">›</span></button>`;
  h += `<div class="chips nfold">${[['', 'Todas'], ['📌', '📌 Fijadas'], ...(on('diario') ? [['📓', '📓 Diario']] : []), ...folders.map(f => [f, '📁 ' + f])].map(([v, l]) => `<button class="chip" data-act="nfolder" data-v="${esc(v)}" aria-pressed="${noteFolder === v}">${esc(l)}</button>`).join('')}<button class="chip edit" data-act="nnewfolder">+ Carpeta</button></div>`;
  if (folderAdding) h += `<form class="partadd" id="folderForm"><input class="inp" type="text" id="folderInput" placeholder="Nombre de la carpeta" maxlength="40" autocomplete="off"><button class="btn primary" type="submit">Crear</button></form>`;
  let list = notes.filter(n => noteFolder === '📓' ? n.journal : noteFolder === '📌' ? n.pinned : noteFolder ? n.folder === noteFolder : true)
    .filter(n => !q || fold(`${n.title} ${n.locked ? '' : n.body} ${n.folder}`).includes(q))
    .filter(n => !journalEmpty(n));
  list.sort(noteFolder === '📓' ? (a, b) => b.journal.localeCompare(a.journal) : (a, b) => (b.pinned - a.pinned) || b.updated - a.updated);
  if (!list.length) h += `<div class="empty"><strong>${q ? `Nada con “${esc(noteQuery)}”` : noteFolder === '📓' ? 'Aún no has escrito en el diario' : 'Aún no hay notas'}</strong><span>${q ? '' : 'Pulsa + para escribir una. Puedes poner listas con casillas, fotos y dibujos.'}</span></div>`;
  else h += `<div class="ngrid">${list.map(noteCardHTML).join('')}</div>`;
  if (noteFolder && !'📌📓'.includes(noteFolder) && !list.length) h += `<button class="btn ghost block" data-act="ndelfolder">Quitar la carpeta “${esc(noteFolder)}”</button>`;
  return h;
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'folderForm') return; e.preventDefault();
  const name = $('#folderInput').value.trim().slice(0, 40); folderAdding = false;
  if (name) { extra.prefs = { ...extra.prefs, noteFolders: [...new Set([...(extra.prefs.noteFolders || []), name])] }; store.saveExtra('prefs').catch(writeFailed); noteFolder = name; }
  render();
});
document.addEventListener('input', e => { if (e.target.id === 'noteSearch') { noteQuery = e.target.value; render(); } });
// --- Editor: bloques de texto y casillas ---
let noteDraft = null, nBlocks = [], noteTimer = null, nFocus = 0, noteDelArmed = false;
const parseBlocks = body => {
  const out = [];
  String(body || '').split('\n').forEach(line => {
    const m = line.match(/^\[( |x)\] ?(.*)$/i);
    if (m) out.push({ t: 'check', on: m[1].toLowerCase() === 'x', v: m[2] });
    else { const last = out[out.length - 1]; if (last && last.t === 'text') last.v += '\n' + line; else out.push({ t: 'text', v: line }); }
  });
  if (!out.length || out[out.length - 1].t === 'check') out.push({ t: 'text', v: '' });
  return out;
};
const serializeBlocks = bl => bl.map(b => b.t === 'check' ? `[${b.on ? 'x' : ' '}] ${b.v.replace(/\n/g, ' ')}` : b.v).join('\n');
function openNote(id, preset = {}) {
  let n = id ? notes.find(x => x.id === id) : null;
  if (!n) n = { id: preset.id || 'n' + uid(), ...cleanNote({ folder: preset.journal ? '' : preset.folder ?? (noteFolder && !'📌📓'.includes(noteFolder) && view === 'notas' ? noteFolder : ''), project: preset.project || '', journal: preset.journal || '', body: preset.body || '', title: '' }) };
  noteDraft = structuredClone(n); nBlocks = parseBlocks(n.body); nFocus = 0; noteDelArmed = false;
  $('#noteTitle').value = n.title; $('#noteTitle').hidden = !!n.journal;
  const folders = noteFolders();
  $('#noteFolder').innerHTML = `<option value="">Sin carpeta</option>${folders.map(f => `<option value="${esc(f)}">📁 ${esc(f)}</option>`).join('')}`; $('#noteFolder').value = n.folder;
  $('#noteProj').innerHTML = projOptions(n.project);
  $('#noteFolder').closest('.grid2').hidden = !!n.journal;
  $('#noteMore').hidden = true; $('#noteMoreBtn').setAttribute('aria-expanded', 'false');
  renderNoteMeta(); renderNoteBlocks(); renderNotePhotos(); renderNoteLinks();
  openSheet('#noteSheet');
  if (!id && !n.journal) setTimeout(() => $('#noteTitle').focus(), 80);
}
function renderNoteMeta() {
  const n = noteDraft, md = n.journal ? extra.mood[n.journal] : null;
  $('#noteMeta').innerHTML = n.journal ? `📓 <b>${cap(parseISO(n.journal).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</b>${md?.m ? ` · ánimo ${'●'.repeat(md.m)}${'○'.repeat(Math.max(0, 5 - md.m))}` : ''}` : (notes.some(x => x.id === n.id) ? `Editada ${new Date(n.updated).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Nota nueva');
  $('#notePin').setAttribute('aria-pressed', !!n.pinned); $('#notePin').classList.toggle('on', !!n.pinned);
  $('#noteDel').textContent = noteDelArmed ? '¿Seguro? Toca otra vez para borrarla' : '🗑 Borrar la nota';
  $('#noteLock').setAttribute('aria-pressed', !!n.locked); $('#noteLock').classList.toggle('on', !!n.locked); $('#noteLock').textContent = n.locked ? '🔒 Privada (se abre con Face ID) · quitar' : '🔒 Hacerla privada (Face ID)';
  $('#notePrivTag').hidden = !n.locked;
  const checks = nBlocks.some(b => b.t === 'check'); $('#noteReset').hidden = !checks; $('#noteCopy').hidden = !checks;
}
const autosize = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
function renderNoteBlocks(focusI, atEnd = true) {
  if (noteDraft) { const checks = nBlocks.some(b => b.t === 'check'); $('#noteReset').hidden = !checks; $('#noteCopy').hidden = !checks; }
  $('#noteBlocks').innerHTML = nBlocks.map((b, i) => b.t === 'check'
    ? `<div class="nb-c${b.on ? ' on' : ''}" data-i="${i}"><button type="button" class="nbx" data-nb="tick" aria-pressed="${b.on}" aria-label="Hecho">${TICK('var(--surface)')}</button><input class="nb-ci" data-nb="v" value="${esc(b.v)}" enterkeyhint="next" aria-label="Elemento de la lista"></div>`
    : `<textarea class="nb-t" data-nb="v" data-i="${i}" rows="1" placeholder="${nBlocks.length === 1 ? 'Escribe aquí…' : ''}" aria-label="Texto">${esc(b.v)}</textarea>`).join('');
  $('#noteBlocks').querySelectorAll('textarea').forEach(autosize);
  if (focusI !== undefined) { const el = $('#noteBlocks').querySelector(`[data-i="${focusI}"]`); const f = el?.matches('textarea') ? el : el?.querySelector('input'); if (f) { f.focus(); const L = atEnd ? f.value.length : 0; try { f.setSelectionRange(L, L); } catch {} } }
}
const blockI = el => +el.closest('[data-i]').dataset.i;
$('#noteBlocks').addEventListener('focusin', e => { if (e.target.closest('[data-i]')) nFocus = blockI(e.target); });
$('#noteBlocks').addEventListener('input', e => { if (e.target.dataset.nb !== 'v') return; nBlocks[blockI(e.target)].v = e.target.value; if (e.target.matches('textarea')) autosize(e.target); scheduleNoteSave(); });
$('#noteBlocks').addEventListener('click', e => { const b = e.target.closest('[data-nb=tick]'); if (!b) return; const i = blockI(b); nBlocks[i].on = !nBlocks[i].on; renderNoteBlocks(); scheduleNoteSave(); });
$('#noteBlocks').addEventListener('keydown', e => {
  const el = e.target; if (el.dataset.nb !== 'v') return;
  const i = blockI(el), b = nBlocks[i];
  if (b.t === 'check' && e.key === 'Enter') {
    e.preventDefault();
    if (!b.v.trim()) { nBlocks[i] = { t: 'text', v: '' }; if (nBlocks[i + 1]?.t === 'text' && !nBlocks[i + 1].v) nBlocks.splice(i + 1, 1); renderNoteBlocks(i); }
    else { nBlocks.splice(i + 1, 0, { t: 'check', on: false, v: '' }); renderNoteBlocks(i + 1); }
    scheduleNoteSave();
  } else if (e.key === 'Backspace' && !el.value && i > 0) {
    e.preventDefault(); nBlocks.splice(i, 1); renderNoteBlocks(i - 1); scheduleNoteSave();
  }
});
$('#noteCheck').addEventListener('click', () => {
  const i = Math.min(nFocus, nBlocks.length - 1), b = nBlocks[i];
  if (b && b.t === 'text' && !b.v.trim()) { nBlocks[i] = { t: 'check', on: false, v: '' }; if (i === nBlocks.length - 1) nBlocks.push({ t: 'text', v: '' }); renderNoteBlocks(i); }
  else { nBlocks.splice(i + 1, 0, { t: 'check', on: false, v: '' }); renderNoteBlocks(i + 1); }
  scheduleNoteSave();
});
function renderNotePhotos() { $('#notePhotos').innerHTML = photosHTML(noteDraft?.photos || [], ''); hydrateImgs($('#notePhotos')); }
function scheduleNoteSave() { clearTimeout(noteTimer); noteTimer = setTimeout(() => saveNote(), 700); }
function saveNote(final) {
  clearTimeout(noteTimer); if (!noteDraft) return;
  const n = noteDraft;
  n.title = $('#noteTitle').value.trim(); n.body = serializeBlocks(nBlocks).replace(/\n+$/, '\n'); n.folder = $('#noteFolder').value; n.project = $('#noteProj').value;
  const exists = notes.find(x => x.id === n.id);
  const empty = !n.title && !n.body.trim() && !n.photos.length && !n.links.length;
  if (empty || (journalEmpty(n) && !n.photos.length && !n.links.length)) { if (final && exists) dropRow('notes', n.id); return; }
  const same = exists && ['title', 'body', 'folder', 'project', 'pinned'].every(k => exists[k] === n[k]) && String(exists.photos) === String(n.photos) && JSON.stringify(exists.links) === JSON.stringify(n.links);
  if (same) return;
  n.updated = Date.now(); saveRow('notes', structuredClone(n));
}
$('#noteTitle').addEventListener('input', scheduleNoteSave);
$('#noteFolder').addEventListener('change', () => saveNote());
$('#noteProj').addEventListener('change', () => saveNote());
$('#noteDone').addEventListener('click', () => { closeSheets(); render(); });
$('#noteLock').addEventListener('click', async () => {
  if (!noteDraft) return;
  if (!noteDraft.locked && !(await faceUnlock())) return;
  noteDraft.locked = !noteDraft.locked; renderNoteMeta(); saveNote(); showToast(noteDraft.locked ? '🔒 Nota privada: se abrirá con Face ID' : 'La nota ya no es privada');
});
$('#noteReset').addEventListener('click', resetChecks);
$('#noteMoreBtn').addEventListener('click', () => { const m = $('#noteMore'); m.hidden = !m.hidden; $('#noteMoreBtn').setAttribute('aria-expanded', String(!m.hidden)); });
$('#noteCopy').addEventListener('click', copyNote);
$('#notePin').addEventListener('click', () => { noteDraft.pinned = !noteDraft.pinned; renderNoteMeta(); saveNote(); });
$('#noteDel').addEventListener('click', () => {
  if (!noteDelArmed) { noteDelArmed = true; renderNoteMeta(); setTimeout(() => { noteDelArmed = false; if (noteDraft) renderNoteMeta(); }, 3000); return; }
  const n = notes.find(x => x.id === noteDraft.id), files = [...noteDraft.photos]; noteDraft = null; closeSheets();
  if (!n) { files.forEach(delFile); render(); return; }
  dropRow('notes', n.id); const tid = toTrash('note', noteName(n), n);
  showToast(`Nota borrada: ${noteName(n)}`, () => { saveRow('notes', n); dropRow('trash', tid); });
  render();
});
$('#notePhotoIn').addEventListener('change', e => { addPhotos(e.target.files, { kind: 'note' }); e.target.value = ''; });
$('#noteDraw').addEventListener('click', () => openDraw(null, async data => { const id = await putFile(data, 'draw'); setPhotoList({ kind: 'note' }, [...photoList({ kind: 'note' }), id]); }));
$('#noteLink').addEventListener('click', () => { saveNote(); openLinkPicker({ k: 'note', id: noteDraft.id }); });
function renderNoteLinks() { $('#noteLinks').innerHTML = linksHTML(noteDraft.links, { k: 'note', id: noteDraft.id }); }

// ---------- Enlaces entre notas, tareas, proyectos, libros y películas ----------
const LINK_ICON = { note: '📝', task: '☑️', proj: '📁', books: '📚', movies: '🎬' };
function linkTarget(k, id) {
  if (k === 'note') return null;
  if (k === 'task') return tasks.find(x => x.id === id)?.title;
  if (k === 'proj') return projects.find(x => x.id === id)?.name;
  return shelf[k]?.items.find(x => x.id === id)?.title;
}
const backlinks = (k, id) => [...tasks.filter(t => (t.links || []).some(l => l.k === k && l.id === id)).map(t => ({ k: 'task', id: t.id }))];
function linksHTML(links, src) {
  const out = (links || []).map(l => ({ ...l, t: linkTarget(l.k, l.id) })).filter(l => l.t), back = src ? backlinks(src.k, src.id).map(l => ({ ...l, t: linkTarget(l.k, l.id) })).filter(l => l.t && !out.some(o => o.k === l.k && o.id === l.id)) : [];
  if (!out.length && !back.length) return '';
  const chip = (l, rm) => `<span class="lchip"><button type="button" data-golink="${l.k}" data-id="${l.id}">${LINK_ICON[l.k]} ${esc(l.t)}</button>${rm ? `<button type="button" class="x" data-unlink="${l.k}" data-id="${l.id}" aria-label="Quitar enlace">✕</button>` : ''}</span>`;
  return `${out.length ? `<div class="links"><span class="label">🔗 Enlaces</span>${out.map(l => chip(l, !!src)).join('')}</div>` : ''}${back.length ? `<div class="links"><span class="label">Enlazado desde</span>${back.map(l => chip(l, false)).join('')}</div>` : ''}`;
}
let linkSrc = null;
function openLinkPicker(src) { linkSrc = src; $('#linkSearch').value = ''; renderLinkResults(); openSheet('#linkSheet'); setTimeout(() => $('#linkSearch').focus(), 80); }
function linkCands(q) {
  const f = s => !q || fold(s || '').includes(fold(q)), out = [], cur = linkSrc ? (linkSrc.k === 'note' ? noteDraft?.links : tasks.find(t => t.id === linkSrc.id)?.links) || [] : [];
  const add = (k, id, t, sub) => { if (linkSrc && k === linkSrc.k && id === linkSrc.id) return; if (cur.some(l => l.k === k && l.id === id)) return; out.push({ k, id, t, sub }); };
  projects.filter(p => f(p.name)).forEach(p => add('proj', p.id, p.name, p.done ? 'terminado' : 'proyecto'));
  tasks.filter(t => !t.parentId && (!t.done || q) && f(t.title)).sort(sortTasks).forEach(t => add('task', t.id, t.title, t.date ? friendlyDate(t.date) : 'sin fecha'));
  for (const k of ['books', 'movies']) shelf[k].items.filter(b => f(`${b.title} ${b.author}`)).forEach(b => add(k, b.id, b.title, b.author));
  return out.slice(0, 40);
}
function renderLinkResults() {
  const l = linkCands($('#linkSearch').value.trim());
  $('#linkResults').innerHTML = l.length ? l.map(x => `<button type="button" class="lrow" data-pick="${x.k}" data-id="${x.id}"><span class="li">${LINK_ICON[x.k]}</span><span>${esc(x.t)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`).join('') : '<p class="hint">No encuentro nada con eso.</p>';
}
$('#linkSearch').addEventListener('input', renderLinkResults);
function backFromLinks() { if (linkSrc?.k === 'note' && noteDraft) { openSheet('#noteSheet'); renderNoteLinks(); } else if (linkSrc?.k === 'task') openDetails(linkSrc.id); else closeSheets(); }
$('#linkBack').addEventListener('click', backFromLinks);
$('#linkResults').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (!b || !linkSrc) return;
  const l = { k: b.dataset.pick, id: b.dataset.id };
  if (linkSrc.k === 'note') { noteDraft.links = [...noteDraft.links, l]; saveNote(); }
  else { const t = tasks.find(x => x.id === linkSrc.id); if (t) { t.links = [...(t.links || []), l]; store.put(t).catch(writeFailed); } }
  backFromLinks();
});
function openLink(k, id) {
  if (k === 'note') { if (noteDraft && $('#noteSheet').classList.contains('show')) saveNote(); openNoteSafe(id); }
  else if (k === 'task') openDetails(id);
  else if (k === 'proj') { closeSheets(); if (query) { query = ''; $('#searchInput').value = ''; $('#searchBar').hidden = true; } view = 'sinfecha'; listSel = 'p:' + id; $('#scroller').scrollTop = 0; render(); }
  else { const S = shelf[k], b = S.items.find(x => x.id === id); if (!b) return; S.tab = b.status; S.open = id; S.adding = false; renderShelf(k); openSheet(SHELF[k].sheet); autoCovers(k); }
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-golink]'); if (g) { e.stopPropagation(); openLink(g.dataset.golink, g.dataset.id); return; }
  const u = e.target.closest('[data-unlink]'); if (!u) return;
  const k = u.dataset.unlink, id = u.dataset.id, keep = l => !(l.k === k && l.id === id);
  if (u.closest('#noteSheet')) { noteDraft.links = noteDraft.links.filter(keep); renderNoteLinks(); saveNote(); }
  else if (u.closest('#detailSheet')) { const t = tasks.find(x => x.id === (detailRoot()?.id)); if (t) { t.links = (t.links || []).filter(keep); store.put(t).catch(writeFailed); renderDetails(); } }
}, true);

// ---------- Papelera: lo borrado se guarda 30 días ----------
const TRASH_DAYS = 30;
function toTrash(kind, title, data) {
  const id = 'x' + uid();
  saveRow('trash', { id, kind, title: String(title || '').slice(0, 200), at: Date.now(), data: JSON.stringify(data) });
  return id;
}
const trashData = r => { try { return JSON.parse(r.data); } catch { return null; } };
const TRASH_ICON = { task: '☑️', note: '📝', proj: '📁', habit: '🔥' };
function restoreTrash(r) {
  const d = trashData(r); if (!d) return;
  if (r.kind === 'task') { const list = d.filter(x => x?.id && !tasks.some(t => t.id === x.id)); tasks.push(...list); store.putMany(list).catch(writeFailed); }
  else if (r.kind === 'note') saveRow('notes', d);
  else if (r.kind === 'habit') { if (!habits.some(h => h.id === d.id)) { habits.push(d); store.putHabit(d).catch(writeFailed); } }
  else if (r.kind === 'proj') {
    saveRow('projects', d.p);
    const tl = tasks.filter(t => d.tasks.includes(t.id) && !t.project); tl.forEach(t => { t.project = d.p.id; }); if (tl.length) store.putMany(tl).catch(writeFailed);
    notes.filter(n => d.notes.includes(n.id) && !n.project).forEach(n => saveRow('notes', { ...n, project: d.p.id }));
  }
  dropRow('trash', r.id);
}
// Al borrar del todo: también sus fotos y dibujos
function purgeTrash(r) {
  const d = trashData(r);
  if (d && r.kind === 'note') (d.photos || []).forEach(delFile);
  if (d && r.kind === 'task') d.forEach(t => (t.photos || []).forEach(delFile));
  dropRow('trash', r.id);
}
let trashChecked = false;
function autoPurge() {
  if (trashChecked || !trash.length) return; trashChecked = true;
  const lim = Date.now() - TRASH_DAYS * 864e5; trash.filter(r => r.at < lim).forEach(purgeTrash);
}
let trashArmed = null;
function renderTrash() {
  const list = [...trash].sort((a, b) => b.at - a.at), day = 864e5;
  $('#trashBody').innerHTML = list.length ? `<div class="lrows">${list.map(r => { const ago = Math.floor((Date.now() - r.at) / day), left = Math.max(0, TRASH_DAYS - ago);
    return `<div class="trow"><span class="li">${TRASH_ICON[r.kind] || '•'}</span><span><b>${esc(r.title || 'Sin título')}</b><small>${ago === 0 ? 'hoy' : ago === 1 ? 'ayer' : `hace ${ago} días`} · se borra del todo en ${left} ${left === 1 ? 'día' : 'días'}</small></span>
      <button type="button" class="btn small" data-tr="back" data-id="${r.id}">Recuperar</button><button type="button" class="x${trashArmed === r.id ? ' confirm' : ''}" data-tr="del" data-id="${r.id}" aria-label="Borrar del todo">${trashArmed === r.id ? '¿Seguro?' : '✕'}</button></div>`; }).join('')}</div>
    <button type="button" class="btn danger block" data-tr="all">${trashArmed === 'all' ? `Toca otra vez para borrar ${list.length} del todo` : 'Vaciar la papelera'}</button>`
    : '<p class="hint">La papelera está vacía. Lo que borres (tareas, notas, proyectos y hábitos) se queda aquí 30 días por si lo quieres recuperar.</p>';
}
$('#trashBody').addEventListener('click', e => {
  const b = e.target.closest('[data-tr]'); if (!b) return;
  const r = trash.find(x => x.id === b.dataset.id);
  if (b.dataset.tr === 'back' && r) { restoreTrash(r); showToast(`Recuperado: ${r.title}`); trashArmed = null; }
  else if (b.dataset.tr === 'del' && r) { if (trashArmed !== r.id) trashArmed = r.id; else { purgeTrash(r); trashArmed = null; } }
  else if (b.dataset.tr === 'all') { if (trashArmed !== 'all') trashArmed = 'all'; else { [...trash].forEach(purgeTrash); trashArmed = null; } }
  renderTrash(); render();
});
$('#openTrash').addEventListener('click', () => { trashArmed = null; renderTrash(); openSheet('#trashSheet'); });

// ---------- Organizar mi día: coloca lo que no tiene hora en tus huecos libres ----------
let orgPlan = null, orgExtra = new Set();
function bedLimit() { const s = habits.find(h => h.kind === 'sleep'); return s ? Math.min(23 * 60 + 30, Math.max(18 * 60, toMin(s.bed) - 30)) : 22 * 60; }
// Desde cuándo: hoy, desde ahora; mañana, desde que te levantas (según tu rutina de sueño) o desde las 8
function orgStart(day) {
  if (day === todayISO()) return Math.max(8 * 60, Math.ceil((toMin(nowHM()) + 5) / 15) * 15);
  const s = habits.find(h => h.kind === 'sleep'), we = [0, 6].includes(parseISO(day).getDay());
  return s ? Math.ceil((toMin(we ? s.wakeWe : s.wakeWk) + 30) / 15) * 15 : 8 * 60;
}
function buildOrg(day) {
  const start = orgStart(day), end = bedLimit();
  const busy = calDayItems(() => true, day).timed.map(i => [i.s, i.e]).sort((a, b) => a[0] - b[0]);
  const cands = tasks.filter(t => !t.done && !t.time && !children(t.id).length && ((t.date && t.date <= day) || orgExtra.has(t.id)))
    .sort((a, b) => (b.flag ? 1 : 0) - (a.flag ? 1 : 0) || (a.date && a.date < day ? 0 : 1) - (b.date && b.date < day ? 0 : 1) || (a.created || 0) - (b.created || 0));
  const placed = [], left = [];
  cands.forEach(t => {
    const len = Math.max(15, Math.ceil(estMin(t) / 15) * 15); let s = start, ok = false;
    for (let g = 0; g < 200 && s + len <= end; g++) {
      const clash = [...busy, ...placed.map(p => [p.s, p.e])].find(([a, b]) => s < b && s + len > a);
      if (!clash) { ok = true; break; } s = Math.ceil(clash[1] / 5) * 5;
    }
    if (ok) placed.push({ id: t.id, s, e: s + len, on: true }); else left.push(t.id);
  });
  return { day, start, end, placed, left };
}
function openOrg(day) { orgExtra = new Set(); const today = todayISO(); day = day || (orgStart(today) + 30 <= bedLimit() ? today : addDays(today, 1)); orgPlan = buildOrg(day); renderOrg(); openSheet('#orgSheet'); }
function renderOrg() {
  const P = orgPlan, T = id => tasks.find(t => t.id === id);
  const today = todayISO(), isT = P.day === today;
  const nd = tasks.filter(t => !t.done && !t.date && !t.parentId && !children(t.id).length && !(isLoop(t) && !loopInfo(t).due) && !orgExtra.has(t.id)).sort(sortTasks).slice(0, 30);
  const nOn = P.placed.filter(p => p.on).length;
  $('#orgBody').innerHTML = `<div class="sheet-head"><h3>Organizar mi día</h3><button type="button" class="btn ghost" data-org="close">Cerrar</button></div>
    <div class="segs"><button type="button" class="seg ${isT ? 'on' : ''}" data-org="day" data-d="${today}">Hoy</button><button type="button" class="seg ${isT ? '' : 'on'}" data-org="day" data-d="${addDays(today, 1)}">Mañana</button></div>
    <p class="hint orghint">En tus huecos libres de ${hhmm(P.start)} a ${hhmm(P.end)}${isT ? '' : ' (con lo que quede de hoy)'}, primero lo importante. Toca una para quitarla o ponerla.</p>
    ${P.start >= P.end ? `<p class="err">Ya no queda tiempo ${isT ? 'hoy. Prueba con Mañana.' : 'ese día.'}</p>` : ''}
    ${P.placed.length ? `<div class="sublist orglist">${P.placed.map(p => { const t = T(p.id); return t ? `<button type="button" class="planrow ${p.on ? 'on' : ''}" data-org="pick" data-id="${p.id}" style="--c:${colorVar(catOf(t.cat).color)}"><span class="ptime"><b>${hhmm(p.s)}</b><small>${hhmm(p.e)}</small></span><span class="ptxt"><b>${t.flag ? '🚩 ' : ''}${esc(t.title)}</b><small>${fmtDur(p.e - p.s)}${!t.date ? ' · de Sin fecha' : t.date < P.day ? ' · era ' + friendlyDate(t.date).toLowerCase() : ''}</small></span><span class="box">${TICK('var(--surface)')}</span></button>` : ''; }).join('')}</div>` : (P.left.length ? '' : `<p class="hint">No tienes nada sin hora para ${isT ? 'hoy' : 'mañana'}. ¡Día despejado!</p>`)}
    ${P.left.length ? `<details class="orgmore"><summary>No caben ${isT ? 'hoy' : 'mañana'} <span>${P.left.length}</span></summary><div class="sublist">${P.left.map(id => { const t = T(id); return t ? `<div class="orgleft"><span>${esc(t.title)}</span><small>${fmtDur(estMin(t))}</small></div>` : ''; }).join('')}</div>
      <label class="checkrow"><input type="checkbox" id="orgLeft" checked> Pasarlas ${isT ? 'a mañana' : 'al día siguiente'}</label></details>` : ''}
    ${nd.length ? `<details class="orgmore"><summary>Añadir de Sin fecha <span>${nd.length}</span></summary><div class="sublist">${nd.map(t => `<button type="button" class="orgadd" data-org="add" data-id="${t.id}"><span class="plus">+</span><span>${t.flag ? '🚩 ' : ''}${esc(t.title)}</span></button>`).join('')}</div></details>` : ''}
    ${P.placed.length ? `<div class="orgfoot"><button type="button" class="btn primary block" data-org="go"${nOn ? '' : ' disabled'}>${nOn ? 'Así está bien' : 'Elige alguna'}</button></div>` : ''}`;
}
$('#orgBody').addEventListener('click', e => {
  const b = e.target.closest('[data-org]'); if (!b) return;
  if (b.dataset.org === 'close') { closeSheets(); return; }
  if (b.dataset.org === 'day') { orgPlan = buildOrg(b.dataset.d); renderOrg(); return; }
  if (b.dataset.org === 'add') { orgExtra.add(b.dataset.id); orgPlan = buildOrg(orgPlan.day); renderOrg(); return; }
  if (b.dataset.org === 'pick') { const p = orgPlan.placed.find(x => x.id === b.dataset.id); if (p) p.on = !p.on; renderOrg(); return; }
  const day = orgPlan.day, sel = orgPlan.placed.filter(p => p.on), move = $('#orgLeft')?.checked ? orgPlan.left.filter(id => tasks.find(t => t.id === id)?.date) : [];
  const list = [...sel.map(p => p.id), ...move].map(id => tasks.find(t => t.id === id)).filter(Boolean), snaps = snapshot(list);
  sel.forEach(p => { const t = tasks.find(x => x.id === p.id); if (t) Object.assign(t, { date: day, time: hhmm(p.s), endTime: hhmm(p.e), inbox: false, someday: false }); });
  move.forEach(id => { const t = tasks.find(x => x.id === id); if (t) t.date = addDays(day, 1); });
  store.putMany(list).catch(writeFailed); closeSheets(); render();
  showToast(`${day === todayISO() ? 'Hoy' : 'Mañana'} organizado: ${sel.length} con hora${move.length ? ` · ${move.length} al día siguiente` : ''}`, () => restore(snaps));
});

// ---------- Cerrar el día: lo hecho, lo pendiente, los hábitos, el ánimo y el diario ----------
const closedToday = () => { try { return localStorage.getItem('closed-' + todayISO()) === '1'; } catch { return false; } };
function closeBannerHTML() {
  if (new Date().getHours() < 19 || closedToday() || hoyEdit) return '';
  return `<div class="banner"><span>🌙 ¿Cerramos el día?<small class="bsub">Lo que queda y tus hábitos</small></span><button class="btn primary small" data-act="closeday">Cerrar el día</button></div>`;
}
function renderCloseDay() {
  const today = todayISO(), doneT = tasks.filter(t => t.done && t.doneAt && isoDate(new Date(t.doneAt)) === today && !children(t.id).length);
  const pend = tasks.filter(t => !t.done && t.date && t.date <= today && !children(t.id).length).sort(sortTasks);
  const habLeft = habits.filter(h => (h.kind === 'quit' || (h.kind === 'build' && h.freq === 'daily')) && !habitDoneToday(h));
  const m = extra.mood[today] || {}, nT = dayTypes()[today]?.size || 0, j = journalOf(today);
  $('#closeBody').innerHTML = `<div class="sheet-head"><h3>Cerrar el día</h3><button type="button" class="btn ghost" data-cd="close">Cerrar</button></div>
    <div class="kpis"><div class="kpi"><b>${doneT.length}</b><span>hechas hoy</span></div><div class="kpi"><b>${nT}</b><span>${nT === 1 ? 'tipo' : 'tipos'} de cosas</span></div><div class="kpi"><b>${pend.length}</b><span>pendientes</span></div></div>
    ${doneT.length ? `<p class="hint">✓ ${doneT.slice(0, 8).map(t => esc(t.title)).join(' · ')}${doneT.length > 8 ? ` y ${doneT.length - 8} más` : ''}</p>` : ''}
    <h4>Lo que queda</h4>
    ${pend.length ? `<div class="latebar"><button class="chip" data-cd="allnext">Todo a mañana</button></div><div class="sublist">${pend.map(t => { const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null;
      return `<div class="revrow"><div class="n">${esc(par ? par.title + ' · ' + t.title : t.title)}</div><div class="m">${t.date < today ? 'era ' + friendlyDate(t.date).toLowerCase() : t.time ? t.time : 'hoy'}</div>
      <div class="chips"><button class="chip" data-cd="done" data-id="${t.id}">✓ Hecha</button><button class="chip" data-cd="next" data-id="${t.id}">Mañana</button><label class="chip ctxdate2">Otro día<input type="date" data-cdd="${t.id}" aria-label="Otro día"></label><button class="chip" data-cd="none" data-id="${t.id}">Sin fecha</button></div></div>`; }).join('')}</div>` : '<p class="hint">Nada pendiente. ¡Día redondo! 🎉</p>'}
    ${habLeft.length ? `<h4>Hábitos de hoy</h4><div class="chips wrap">${habLeft.map(h => `<button class="chip" data-cd="hab" data-id="${h.id}">${h.kind === 'quit' ? '🚫 ' : ''}${esc(h.name)} ✓</button>`).join('')}</div>` : ''}
    ${new Date().getDay() === 0 ? nextWeekHTML() : ''}
    <button type="button" class="btn primary block" data-cd="finish">🌙 Día cerrado</button>`;
}
// La semana que viene (los domingos, al cerrar el día)
function nextWeekHTML() {
  const mon = addDays(mondayOf(todayISO()), 7), days = [...Array(7)].map((_, i) => addDays(mon, i)), sun = days[6];
  const gh = ghostsIn(() => true, mon, sun), n = d => tasks.filter(t => !t.done && t.date === d && !children(t.id).length).length + (gh[d] || []).length;
  const big = tasks.filter(t => !t.done && t.date >= mon && t.date <= sun && (t.flag || t.cd || children(t.id).length)).sort(sortTasks);
  return `<h4>La semana que viene</h4><div class="nextweek">${days.map(d => `<div><span>${DAY_LETTER[parseISO(d).getDay()]} ${parseISO(d).getDate()}</span><b>${n(d)}</b></div>`).join('')}</div>
    ${big.length ? `<p class="hint">Importante: ${big.slice(0, 5).map(t => `${esc(t.title)} (${friendlyDate(t.date).toLowerCase()})`).join(' · ')}</p>` : ''}
    <button type="button" class="btn block" data-cd="orgnext">✨ Organizar el lunes</button>`;
}
function openCloseDay() { renderCloseDay(); openSheet('#closeSheet'); }
$('#closeBody').addEventListener('click', e => {
  const b = e.target.closest('[data-cd]'); if (!b) return;
  const a = b.dataset.cd, t = b.dataset.id ? tasks.find(x => x.id === b.dataset.id) : null;
  if (a === 'close') { closeSheets(); return; }
  if (a === 'finish') { lsSet('closed-' + todayISO(), '1'); closeSheets(); showToast('🌙 Día cerrado. ¡Buen descanso!'); render(); return; }
  if (a === 'journal') { openJournal(todayISO()); return; }
  if (a === 'orgnext') { const mon = addDays(mondayOf(todayISO()), 7); orgExtra = new Set(); orgPlan = buildOrg(mon); renderOrg(); openSheet('#orgSheet'); return; }
  if (a === 'done' && t) toggle(t.id);
  else if ((a === 'next' || a === 'none') && t) moveTasks([t], a === 'next' ? 'manana' : 'none');
  else if (a === 'allnext') moveTasks(tasks.filter(x => !x.done && x.date && x.date <= todayISO() && !children(x.id).length), 'manana');
  else if (a === 'hab') setHabit(b.dataset.id, 1);
  else if (a === 'mood') setMood('m', Number(b.dataset.v));
  renderCloseDay();
});
$('#closeBody').addEventListener('change', e => {
  const id = e.target.dataset.cdd; if (!id || !e.target.value) return;
  const t = tasks.find(x => x.id === id); if (t) moveTaskTo(t, { date: e.target.value }); renderCloseDay();
});

// ---------- Cuentas atrás en Hoy ----------
function countdownHTML() {
  const today = todayISO();
  const l = [...tasks.filter(t => t.cd && !t.done && t.date && t.date >= today).map(t => ({ d: t.date, name: t.title, id: t.id })),
    ...projects.filter(p => p.cd && !p.done && p.due && p.due >= today).map(p => ({ d: p.due, name: p.name, proj: p.id }))].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 6);
  if (!l.length) return '';
  return `<div class="cdowns">${l.map(x => { const n = Math.round((parseISO(x.d) - parseISO(today)) / 864e5);
    return `<button class="cdown${n <= 3 ? ' soon' : ''}" ${x.proj ? `data-golink="proj" data-id="${x.proj}"` : `data-act="details" data-id="${x.id}"`}><b>${n === 0 ? '¡Hoy!' : n === 1 ? 'Mañana' : n}</b>${n > 1 ? '<small>días</small>' : ''}<span>${esc(x.name)}</span></button>`; }).join('')}</div>`;
}

// ---------- Hábitos que se cuentan (8 vasos de agua, 10.000 pasos…) ----------
const counted = h => h.kind === 'build' && h.qty >= 1;
const isMin = h => /^min(utos?)?$/i.test(h.unit || '');
// "20 flexiones", "15 min", "3 de 8 vasos"
const amtTxt = (h, n) => isMin(h) ? fmtDur(n) : `${miles(n)}${h.unit ? ' ' + h.unit : ''}`;
const countOf = (h, d = todayISO()) => Number(h.counts?.[d]) || 0;
function setCount(id, n) {
  const h = habits.find(x => x.id === id); if (!h) return;
  const d = todayISO(), prev = countOf(h, d); n = Math.max(0, Math.min(1e6, Math.round(n)));
  if (n === prev) return;
  h.counts = { ...(h.counts || {}), [d]: n };
  const was = h.log[d] === 1, now = h.whole ? n > 0 : n >= h.qty;
  if (now && !was) { h.log[d] = 1; navigator.vibrate?.(10); showToast(`Hecho: ${h.name} · ${amtTxt(h, n)}`, () => setCount(id, prev)); }
  else if (!now && was) { delete h.log[d]; }
  store.setHabitCount(h, d, n, now ? 1 : null).catch(writeFailed);
  render();
}
const cStep = h => h.qty >= 1000 ? Math.round(h.qty / 10) : h.whole && isMin(h) ? 5 : 1;
// El círculo: de un toque apunta lo normal (o suma uno); si ya estaba, lo quita
function tapHabit(id) {
  const h = habits.find(x => x.id === id); if (!h) return;
  if (!counted(h)) return setHabit(id, 1);
  setCount(id, h.log[todayISO()] === 1 ? 0 : h.whole ? h.qty : countOf(h) + cStep(h));
}
function countHTML(h) {
  const n = countOf(h), pct = Math.min(100, n / h.qty * 100), step = cStep(h);
  return `<div class="hcount"><button class="hcb" data-act="hcount" data-id="${h.id}" data-d="-${step}" aria-label="Quitar ${step}">−</button>
    <label class="hcv"><input type="number" inputmode="numeric" min="0" value="${n}" data-hcount="${h.id}" aria-label="Cuántos llevas hoy"><small>${h.whole ? '' : `/ ${h.qty.toLocaleString('es-ES')} `}${esc(h.unit || '')}</small></label>
    <button class="hcb plus" data-act="hcount" data-id="${h.id}" data-d="${step}" aria-label="Añadir ${step}">+${step === 1 ? '' : step.toLocaleString('es-ES')}</button>
    <span class="hcbar"><i style="width:${pct}%"></i></span></div>`;
}

// ---------- Metas del año ----------
const GOAL_KINDS = [['manual', 'Contar a mano'], ['books', 'Libros leídos'], ['movies', 'Películas vistas'], ['habit', 'Días de un hábito'], ['tag', 'Tareas hechas con una etiqueta'], ['projects', 'Terminar proyectos']];
function goalProgress(g) {
  const y = String(g.year), inY = d => (d || '').startsWith(y);
  if (g.kind === 'books' || g.kind === 'movies') return shelf[g.kind].items.filter(b => b.status === 'read' && inY(b.finished)).length;
  if (g.kind === 'habit') { const h = habits.find(x => x.id === g.ref); return h ? Object.entries(h.log).filter(([d, v]) => v === 1 && inY(d)).length : 0; }
  if (g.kind === 'tag') return tasks.filter(t => t.done && (t.tags || []).includes(g.ref) && inY(t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : ''))).length;
  if (g.kind === 'projects') return projects.filter(p => g.projects.includes(p.id) && p.done).length;
  return g.cur || 0;
}
const goalTarget = g => g.kind === 'projects' ? Math.max(1, g.projects.length) : Math.max(1, g.target);
function goalsHTML() {
  const y = new Date().getFullYear(), list = goals.filter(g => g.year === y).sort((a, b) => a.order - b.order);
  // El ritmo se mide desde que creaste la meta (o desde el 1 de enero) hasta fin de año
  const yEnd = +new Date(y + 1, 0, 1), partOf = g => { const st = Math.max(+new Date(y, 0, 1), Math.min(g.order || 0, Date.now())); return yEnd > st ? Math.min(1, Math.max(0, (Date.now() - st) / (yEnd - st))) : 1; };
  return `<section class="summary"><div class="rato-head"><h2>Metas de ${y}</h2><button class="btn ghost small" data-act="goalnew">+ Meta</button></div>
    ${list.length ? `<div class="goals">${list.map(g => { const v = goalProgress(g), T = goalTarget(g), pct = Math.min(100, Math.round(v / T * 100)), dayPart = partOf(g), want = T * dayPart;
      const pace = v >= T ? '🎉 ¡Conseguida!' : v >= Math.floor(want) ? 'vas bien' : `vas ${Math.ceil(want - v)} por detrás`;
      return `<div class="goal"><button class="gname" data-act="goaledit" data-id="${g.id}"><b>${esc(g.title)}</b><small>${v.toLocaleString('es-ES')} de ${T.toLocaleString('es-ES')}${g.unit ? ' ' + esc(g.unit) : ''} · ${pace}</small></button>
        ${g.kind === 'manual' ? `<span class="gbtns"><button class="hcb" data-act="goalstep" data-id="${g.id}" data-d="-1" aria-label="Quitar uno">−</button><button class="hcb plus" data-act="goalstep" data-id="${g.id}" data-d="1" aria-label="Sumar uno">+</button></span>` : ''}
        <span class="gbar"><i style="width:${pct}%"></i><em style="left:${Math.min(100, dayPart * 100)}%"></em></span></div>`; }).join('')}</div><p class="hint">La rayita marca dónde deberías ir a estas alturas (desde que creaste la meta hasta fin de año).</p>`
      : '<p class="hint">Por ejemplo, leer 20 libros o ir al gimnasio 150 días.</p>'}</section>`;
}
let goalId = null, goalKind = 'manual', goalProjs = [], goalDelArmed = false;
function openGoalSheet(id) {
  const g = id ? goals.find(x => x.id === id) : null;
  goalId = g ? g.id : null; goalKind = g ? g.kind : 'manual'; goalProjs = g ? [...g.projects] : []; goalDelArmed = false;
  $('#mgTitle').textContent = g ? 'Editar meta' : 'Nueva meta'; $('#mgName').value = g ? g.title : ''; $('#mgTarget').value = g ? g.target : '';
  $('#mgUnit').value = g ? g.unit : ''; $('#mgCur').value = g ? g.cur : 0; $('#mgDel').hidden = !g; $('#mgDel').textContent = 'Borrar meta';
  renderGoalForm(g); openSheet('#metaSheet'); if (!g) setTimeout(() => $('#mgName').focus(), 60);
}
function renderGoalForm(g) {
  $('#mgKinds').innerHTML = GOAL_KINDS.filter(k => k[0] !== 'tag' || goalKind === 'tag').map(([k, l]) => `<button type="button" class="chip" aria-pressed="${goalKind === k}" data-gk="${k}">${l}</button>`).join('');
  $('#mgRefField').hidden = !['habit', 'tag'].includes(goalKind);
  if (goalKind === 'habit') $('#mgRef').innerHTML = habits.filter(h => h.kind !== 'routine').map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('') || '<option value="">No tienes hábitos</option>';
  if (goalKind === 'tag') $('#mgRef').innerHTML = [...new Set(tasks.flatMap(t => t.tags || []))].sort().map(x => `<option value="${esc(x)}">@${esc(x)}</option>`).join('') || '<option value="">No tienes etiquetas</option>';
  const cur = g || goals.find(x => x.id === goalId); if (cur && cur.ref) $('#mgRef').value = cur.ref;
  $('#mgProjField').hidden = goalKind !== 'projects';
  $('#mgProjs').innerHTML = projects.map(p => `<button type="button" class="chip" aria-pressed="${goalProjs.includes(p.id)}" data-gp="${p.id}">📁 ${esc(p.name)}</button>`).join('') || '<p class="hint">Aún no tienes proyectos.</p>';
  $('#mgTargetField').hidden = goalKind === 'projects';
  $('#mgCurField').hidden = goalKind !== 'manual';
  $('#mgUnit').placeholder = { books: 'libros', movies: 'películas', habit: 'días', tag: 'tareas' }[goalKind] || 'km, euros, veces…';
}
$('#mgKinds').addEventListener('click', e => { const b = e.target.closest('[data-gk]'); if (!b) return; goalKind = b.dataset.gk; if (!$('#mgUnit').value || ['libros', 'películas', 'días', 'tareas'].includes($('#mgUnit').value)) $('#mgUnit').value = { books: 'libros', movies: 'películas', habit: 'días', tag: 'tareas' }[goalKind] || ''; renderGoalForm(); });
$('#mgProjs').addEventListener('click', e => { const b = e.target.closest('[data-gp]'); if (!b) return; const id = b.dataset.gp; goalProjs = goalProjs.includes(id) ? goalProjs.filter(x => x !== id) : [...goalProjs, id]; renderGoalForm(); });
$('#metaSheet').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('#mgName').value.trim(); if (!title) { $('#mgName').focus(); return; }
  const old = goalId ? goals.find(x => x.id === goalId) : null;
  saveRow('goals', { ...(old || { id: 'g' + uid(), year: new Date().getFullYear(), order: Date.now() }), title, kind: goalKind, target: Number($('#mgTarget').value) || 1, unit: $('#mgUnit').value.trim(), cur: Number($('#mgCur').value) || 0, ref: $('#mgRef').value || '', projects: goalProjs });
  closeSheets(); render();
});
$('#mgDel').addEventListener('click', () => {
  if (!goalDelArmed) { goalDelArmed = true; $('#mgDel').textContent = 'Toca otra vez para borrarla'; return; }
  const g = goals.find(x => x.id === goalId); if (g) { dropRow('goals', g.id); showToast(`Meta borrada: ${g.title}`, () => saveRow('goals', g)); }
  closeSheets(); render();
});

// ---------- Tu año en números (al estilo del resumen del año de las apps de música) ----------
let wrapY = null, wrapId = null, wrapSrc = '', wrapKind = 'veces', wrapMode = 'total', wrapPer = 'semana', wrapDel = false;
const thisYear = () => Number(todayISO().slice(0, 4));
// En enero se abre por el año que acaba de terminar
let yearBack = false; // se abrió desde Hoy: siempre este año
const wrapYear = () => yearBack ? thisYear() : wrapY || (todayISO().slice(5, 7) === '01' ? thisYear() - 1 : thisYear());
const wrapDays = y => y === thisYear() ? Math.max(1, Math.round((parseISO(todayISO()) - parseISO(`${y}-01-01`)) / 864e5) + 1) : daysOfYear(y);
// Lo estudiado cada día (temporizador y tareas de Estudio)
function studyDays(y) {
  const sc = studyCat(), m = {}; if (!sc) return m;
  tasks.forEach(t => { if (children(t.id).length) return; const r = t.parentId ? tasks.find(p => p.id === t.parentId) || t : t; if (r.cat !== sc.id) return;
    const f = Object.entries(t.focusLog || {}).filter(([d]) => d.startsWith(y)); if (f.length) f.forEach(([d, v]) => { m[d] = (m[d] || 0) + v; }); else { const n = spentOn(t, y); if (n) m[doneDay(t)] = (m[doneDay(t)] || 0) + n; } });
  return m;
}
const isStudyHab = h => /^estudi(ar|o)$/.test(fold(h.name || '').trim());
const sumOf = o => Object.values(o).reduce((a, b) => a + b, 0);
// Una tarea que vuelve y un hábito con el mismo nombre son la misma cosa: no se cuenta dos veces
const loopOf = h => tasks.find(t => isLoop(t) && !t.done && fold(t.title).trim() === fold(h.name || '').trim());
// Cuánto suma un hábito en un año: sus cantidades, sus minutos o los días que lo has hecho
function habitYear(h, y) {
  const inY = ([d]) => d.startsWith(y), lp = Object.entries(loopOf(h)?.loopLog || {}).filter(inY);
  if (!counted(h)) return { kind: 'veces', unit: '', n: new Set([...Object.entries(h.log || {}).filter(e => inY(e) && e[1] === 1), ...lp].map(e => e[0])).size };
  const c = Object.fromEntries(Object.entries(h.counts || {}).filter(inY));
  if (isMin(h)) lp.forEach(([d, v]) => { c[d] = Math.max(c[d] || 0, v); });
  // Si además usas el temporizador para estudiar, de cada día vale lo que más
  if (isMin(h) && isStudyHab(h)) Object.entries(studyDays(y)).forEach(([d, v]) => { c[d] = Math.max(c[d] || 0, v); });
  return { kind: isMin(h) ? 'tiempo' : 'veces', unit: isMin(h) ? '' : h.unit, n: sumOf(c) };
}
// Todo lo de un año: lo que se suma solo (hábitos y estudio, más lo que añadas de antes) y lo apuntado a mano
function wrapRows(year, all) {
  const y = String(year), out = [], used = new Set();
  const auto = (src, title, a, order) => { const w = wraps.find(x => x.src === src), extra = w && w.kind === a.kind ? w.y[y] || 0 : 0; if (w) used.add(w.id); if ((a.n + extra > 0 && !w?.off) || all) out.push({ id: src, src, w, title, kind: a.kind, unit: a.unit, auto: a.n, n: a.n + extra, order }); };
  const hs = habits.filter(h => h.kind === 'build').sort((a, b) => a.order - b.order);
  hs.forEach((h, i) => auto('h:' + h.id, h.name, habitYear(h, y), i));
  tasks.filter(t => isLoop(t) && !t.done && !t.parentId && !hs.some(h => loopOf(h) === t)).forEach((t, i) => {
    const v = Object.entries(t.loopLog || {}).filter(([d]) => d.startsWith(y)).map(e => e[1]), m = v.reduce((a, b) => a + b, 0);
    auto('l:' + (t.loopId || t.id), t.title, m ? { kind: 'tiempo', unit: '', n: m } : { kind: t.minutes ? 'tiempo' : 'veces', unit: '', n: t.minutes ? 0 : v.length }, 500 + i);
  });
  if (studyCat() && !hs.some(h => isStudyHab(h) && counted(h) && isMin(h))) auto('c:estudio', 'Estudiar', { kind: 'tiempo', unit: '', n: sumOf(studyDays(y)) }, 900);
  wraps.forEach(w => { if (!used.has(w.id) && (w.y[y] || all)) out.push({ id: w.id, w, title: w.title, kind: w.kind, unit: w.unit, auto: 0, n: w.y[y] || 0, order: 1000 + w.order }); });
  return out.sort((a, b) => a.order - b.order);
}
const wrapUnit = (w, n) => w.kind === 'tiempo' ? '' : w.unit || (n === 1 ? 'vez' : 'veces');
// "Flexiones: 3.650 flexiones" sobra: si se llama igual, solo el número
const wrapUnit1 = (w, n) => w.unit && fold(w.unit) === fold(w.title) ? '' : wrapUnit(w, n);
// La hoja que se abre desde Hoy: todo lo que cuentas, con un botón para sumar. No hace falta que sea un hábito
let yearAsk = null; // la fila que tiene abierto el hueco para escribir cuánto
function yearList() { const rows = wrapRows(thisYear(), true).filter(r => !r.w?.off && !(r.src === 'c:estudio' && !r.n && !r.w)); return [...rows.filter(r => !r.src), ...rows.filter(r => r.src)]; }
const yearBtnHTML = () => { const n = wraps.filter(w => w.log?.[todayISO()]).length, ls = yearList().slice(0, 3).map(r => r.title); return `<button class="wstart" data-act="yearopen"><span><b>Tu año en números</b><small>${n ? `Hoy has sumado en ${n === 1 ? '1 cosa' : `${n} cosas`}` : ls.length ? esc(ls.join(', ')) : 'Flexiones, duchas, aspiradora…'}</small></span>${icon('plus')}</button>`; };
function renderYear() {
  const d = todayISO(), y = thisYear(), rows = yearList(); $('#yearTitle').textContent = `Tu ${y} en números`;
  $('#yearBody').innerHTML = (rows.map(r => {
    const h = r.src?.startsWith('h:') ? habits.find(x => 'h:' + x.id === r.src) : null, lp = r.src?.startsWith('l:'), ask = yearAsk === r.id, ok = !!h && habitDoneToday(h), one = h && !counted(h), hoy = h ? (counted(h) ? countOf(h) : 0) : r.w?.log?.[d] || 0, amt = n => `${yearBig(r.kind, n)}${r.kind === 'tiempo' ? '' : ' ' + wrapUnit(r, n)}`;
    return `<div class="yitem"><div class="yrow"><button type="button" class="yn" data-y="edit" data-id="${r.id}" aria-label="Editar ${esc(r.title)}">${esc(r.title)}<small><b>${esc(amt(r.n))}</b>${hoy ? ` · hoy ${esc(amt(hoy))}` : h && habitDoneToday(h) ? ' · hoy, hecho' : lp ? ' · se suma al hacer la tarea' : ''}</small></button>${lp ? '' : one ? `<span class="yck"><button type="button" class="ck${ok ? ' on' : ''}" style="--c:var(--k-verde)" data-y="one" data-id="${r.id}" aria-pressed="${ok}" aria-label="${ok ? 'Quitar lo de hoy' : 'Hecho hoy'}: ${esc(r.title)}">${TICK('var(--surface)')}</button></span>` : `<button type="button" class="yadd${ask ? ' open' : ''}" data-y="add" data-id="${r.id}" aria-expanded="${ask}" aria-label="${ask ? 'Cerrar' : 'Apuntar'}: ${esc(r.title)}">${icon(ask ? 'x' : 'plus')}</button>`}</div>${ask ? `<form class="yform" data-id="${r.id}" novalidate><input class="inp" type="number" inputmode="decimal" min="0" step="any" aria-label="${r.kind === 'tiempo' ? 'Minutos' : 'Cuántas'}" placeholder="${r.kind === 'tiempo' ? 'Minutos' : 'Cuántas'}">${hoy ? '<button type="submit" class="btn" value="-1">Restar</button>' : ''}<button type="submit" class="btn primary" value="1">Sumar</button></form>` : ''}${h ? `<button type="button" class="yfree" data-y="free" data-id="${r.id}">Quitarlo de hábitos y solo contarlo</button>` : ''}</div>`;
  }).join('') || '<p class="hint">Añade lo que quieras contar este año. Lo sumas aquí el día que lo hagas, sin que sea un hábito.</p>')
    + `<button type="button" class="hnew" data-y="new">${icon('plus')} Añadir algo que contar</button>${starterList().length ? '<button type="button" class="hnew" data-y="start">Elegir de una lista: ducha, aspiradora, flexiones…</button>' : ''}${rows.some(r => r.n) ? '<button type="button" class="hnew" data-y="play">Ver mi año a pantalla completa ›</button>' : ''}`;
}
function openYear() { yearBack = true; yearAsk = null; renderYear(); openSheet('#yearSheet'); }
function yearAdd(id, n) {
  const r = wrapRows(thisYear(), true).find(x => x.id === id), d = todayISO(), y = String(thisYear()); if (!r || !n) return;
  if (r.src?.startsWith('h:')) { const hid = r.src.slice(2), h = habits.find(x => x.id === hid); if (counted(h)) setCount(hid, countOf(h) + n); else setHabit(hid, 1); return; }
  const w = r.w || { id: 'w' + uid(), order: Date.now(), title: r.title, kind: r.kind, unit: r.unit, src: r.src, y: {} }, was = w.log?.[d] || 0; n = Math.max(n, -was); // solo se quita de lo de hoy
  saveRow('wraps', { ...w, kind: r.kind, y: { ...w.y, [y]: Math.max(0, (w.y?.[y] || 0) + n) }, log: { ...w.log, [d]: was + n } });
}
$('#yearBody').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.yform input')) { e.preventDefault(); const f = e.target.form; f.requestSubmit(f.querySelector('[value="1"]')); } });
$('#yearBody').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, i = f.querySelector('input'), v = Math.max(0, Number(String(i.value).replace(',', '.')) || 0); if (!v) { i.focus(); return; }
  const n = v * (e.submitter?.value === '-1' ? -1 : 1); yearAsk = null; yearAdd(f.dataset.id, n); render(); renderYear();
});
// Un hábito que solo se quería contar: pasa a la cuenta del año con todo lo que llevaba y sale de Hábitos
function freeHabit(h) {
  const w = wraps.find(x => x.src === 'h:' + h.id), ys = [...new Set([...Object.keys(h.log || {}), ...Object.keys(h.counts || {})].map(d => d.slice(0, 4)).concat(Object.keys(w?.y || {})))], a = habitYear(h, thisYear()), study = a.kind === 'tiempo' && isStudyHab(h) && !!studyCat(), d = todayISO();
  const sw = study ? wraps.find(x => x.src === 'c:estudio') : null, y = { ...(sw?.y || {}) };
  ys.forEach(k => { y[k] = (y[k] || 0) + Math.max(0, habitYear(h, k).n - (study ? sumOf(studyDays(k)) : 0)) + (w?.kind === a.kind ? w.y[k] || 0 : 0); });
  const nw = { ...(w || { id: 'w' + uid(), order: Date.now() }), title: h.name, kind: a.kind, unit: a.unit, src: study ? 'c:estudio' : '', off: false, y, log: h.log?.[d] === 1 || countOf(h) ? { [d]: counted(h) ? countOf(h) : 1 } : {} };
  if (sw && sw.id !== nw.id) dropRow('wraps', sw.id);
  saveRow('wraps', nw); habits = habits.filter(x => x !== h); store.removeHabit(h.id).catch(writeFailed); render(); renderYear();
  showToast(`${h.name} ya no es un hábito, solo se cuenta`, () => { habits.push(h); store.putHabit(h).catch(writeFailed); if (w) saveRow('wraps', w); else dropRow('wraps', nw.id); if (sw && sw.id !== nw.id) saveRow('wraps', sw); render(); if ($('#yearSheet').classList.contains('show')) renderYear(); });
}
$('#yearBody').addEventListener('click', e => {
  const b = e.target.closest('[data-y]'); if (!b) return; const k = b.dataset.y, id = b.dataset.id;
  if (k === 'add') { yearAsk = yearAsk === id ? null : id; renderYear(); $('#yearBody .yform input')?.focus(); }
  else if (k === 'one') { yearAdd(id, 1); render(); renderYear(); }
  else if (k === 'free') { const h = habits.find(x => 'h:' + x.id === id); if (h) freeHabit(h); }
  else if (k === 'edit') openWrapSheet(id); else if (k === 'new') openWrapSheet(null); else if (k === 'start') openStarter();
  else if (k === 'play') { closeSheets(); openWrap(); }
});
function wrapHTML() {
  yearBack = false;
  const y = wrapYear(), rows = wrapRows(y), other = wraps.filter(w => w.off || (!w.y[y] && !rows.some(r => r.w === w) && !w.src)).sort((a, b) => a.order - b.order), miss = starterList().length, show = rows.length || wrapAuto(y).length;
  return `<section class="summary"><div class="rato-head"><h2>Tu año en números</h2><span class="wyear"><button type="button" class="pyear" data-act="wrapyear" data-d="-1" aria-label="Año anterior">‹</button>${y}<button type="button" class="pyear" data-act="wrapyear" data-d="1" aria-label="Año siguiente"${y >= thisYear() ? ' disabled' : ''}>›</button></span></div>
    ${show ? `<button class="wplay" data-act="wrapplay"><span><b>Mi ${y}</b><small>Verlo a pantalla completa</small></span><span class="wgo" aria-hidden="true">›</span></button>` : ''}
    ${rows.map(w => `<div class="wrow"><button class="wname" data-act="wrapedit" data-id="${w.id}" aria-label="Editar ${esc(w.title)}"><span>${esc(w.title)}</span><b>${yearBig(w.kind, w.n)}${wrapUnit1(w, w.n) ? ` <small>${esc(wrapUnit1(w, w.n))}</small>` : ''}</b></button>${w.src || w.w?.src ? '<span class="wauto" aria-hidden="true"></span>' : `<button class="iconbtn" data-act="wrapadd" data-id="${w.id}" aria-label="Sumar a ${esc(w.title)}">${icon('plus')}</button>`}</div>`).join('')
      || `<p class="hint">Lo que sumes en Hoy, en «Tu año en números», y lo que marcas en Hábitos sale aquí.</p>`}
    ${miss ? `<button class="wstart" data-act="wrapstart"><span><b>Preparar lo que quiero contar</b><small>Ducha, aspiradora, estudiar, flexiones…</small></span>${icon('plus')}</button>` : ''}
    ${other.length ? `<div class="chips wrap wother">${other.map(w => `<button class="chip" data-act="${w.off ? 'wrapshow' : 'wrapedit'}" data-id="${w.id}">+ ${esc(w.title)}</button>`).join('')}</div>` : ''}
    <button class="hnew" data-act="wrapnew">${icon('plus')} Añadir algo de ${y}</button></section>`;
}
// Lo que la app ya sabe de ese año, sin que apuntes nada
const doneDay = t => t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : '') || t.date || '';
const spentOn = (t, y) => Object.entries(t.focusLog || {}).filter(([d]) => d.startsWith(y)).reduce((s, [, v]) => s + v, 0) || (t.done && doneDay(t).startsWith(y) ? durationMin(t) || Number(t.minutes) || 0 : 0);
function wrapAuto(year) {
  const y = String(year), out = [], T = dayTypes(), today = todayISO(), days = Object.keys(T).filter(d => d.startsWith(y) && d <= today), leaf = tasks.filter(t => !children(t.id).length);
  if (days.length) out.push({ id: 'dias', title: 'Días con algo hecho', big: miles(days.length), unit: days.length === 1 ? 'día' : 'días', fact: `De los ${wrapDays(year)} ${year === thisYear() ? 'que van de año' : 'del año'}.`, days: new Set(days) });
  const done = leaf.filter(t => t.done && doneDay(t).startsWith(y)).length;
  if (done) out.push({ id: 'tareas', title: 'Tareas hechas', big: miles(done), unit: done === 1 ? 'tarea' : 'tareas', fact: yearFact('veces', done, '', wrapDays(year)), sq: yearSquares('veces', done) });
  const by = {}; leaf.forEach(t => { const m = spentOn(t, y); if (m) { const r = t.parentId ? tasks.find(p => p.id === t.parentId) || t : t; by[r.cat || ''] = (by[r.cat || ''] || 0) + m; } });
  const top = Object.entries(by).filter(([c]) => c).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 60 && top[0] !== studyCat()?.id) out.push({ id: 'tiempo', title: `Lo que más tiempo te ha llevado: ${catOf(top[0]).name}`, big: yearBig('tiempo', top[1]), unit: '', fact: yearFact('tiempo', top[1]), sq: yearSquares('tiempo', top[1]) });
  const hab = habits.filter(h => h.kind === 'quit').map(h => [h.name, Object.entries(h.log || {}).filter(([d, v]) => v === 1 && d.startsWith(y)).length]).sort((a, b) => b[1] - a[1])[0];
  if (hab && hab[1] >= 5) out.push({ id: 'habito', title: `Sin caer: ${hab[0]}`, big: miles(hab[1]), unit: 'días', fact: '', sq: yearSquares('veces', hab[1]) });
  [['books', 'Libros leídos', 'libro', 'libros'], ['movies', 'Películas vistas', 'película', 'películas']].forEach(([k, title, one, many]) => { const l = shelf[k].items.filter(b => b.status === 'read' && (b.finished || '').startsWith(y)); if (l.length) out.push({ id: k, title, big: String(l.length), unit: l.length === 1 ? one : many, fact: (k === 'books' && l.some(b => b.pages) ? `${miles(l.reduce((s, b) => s + (b.pages || 0), 0))} páginas. ` : '') + l.slice(0, 3).map(b => b.title).join(', ') + (l.length > 3 ? '…' : ''), sq: yearSquares('veces', l.length) }); });
  return out;
}
// Si algo con ese nombre ya está en tus tareas o hábitos, se puede usar lo que salga de ahí
function wrapFound(name, y) {
  const stem = s => fold(s).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3 && !/^(para|pasar|hacer|limpiar|poner|este|esta|todo|toda|veces|tiempo|horas)$/.test(w)).map(w => w.replace(/(es|s)$/, '')), ws = stem(name); if (!ws.length) return null;
  const hit = s => { const l = stem(s); return ws.every(w => l.some(x => x === w)); }, ys = String(y);
  const ts = tasks.filter(t => t.done && doneDay(t).startsWith(ys) && hit(t.title)), hd = habits.filter(h => hit(h.name || '')).reduce((s, h) => s + Object.entries(h.log || {}).filter(([d, v]) => v === 1 && d.startsWith(ys)).length, 0);
  const hb = habits.find(h => h.kind === 'build' && hit(h.name || '')); if (hb) return { hab: hb };
  const veces = ts.length + hd, min = ts.reduce((s, t) => s + spentOn(t, ys), 0);
  return veces ? { veces, min } : null;
}
function openWrapSheet(id, mode) {
  const y = wrapYear(), it = id ? wrapRows(y, true).find(r => r.id === id) : null, w = it?.src ? it : it?.w || null, cur = it ? it.n - it.auto : 0;
  wrapSrc = it?.src || ''; wrapId = it?.w?.id || null; wrapKind = w ? w.kind : 'veces'; wrapMode = mode || 'total'; wrapPer = 'semana'; wrapDel = false;
  $('#wpTitle').textContent = w ? w.title : `Algo de ${y}`; $('#wpName').value = w ? w.title : ''; $('#wpUnit').value = w ? w.unit : '';
  $('#wpN').value = cur && wrapKind === 'veces' && wrapMode !== 'suma' ? cur : ''; $('#wpH').value = cur && wrapKind === 'tiempo' && wrapMode !== 'suma' ? Math.floor(cur / 60) || '' : ''; $('#wpM').value = cur && wrapKind === 'tiempo' && wrapMode !== 'suma' ? Math.round(cur % 60) || '' : '';
  $('#wpEach').value = ''; $('#wpTimes').value = ''; $('#wpMonths').value = y === thisYear() ? Number(todayISO().slice(5, 7)) : 12;
  $('#wpDel').hidden = !w; $('#wpDel').textContent = wrapSrc ? 'No enseñarlo en mi año' : 'Borrar'; $('#wpMsg').hidden = true;
  renderWrapForm(); openSheet('#wrapSheet');
  if (!wrapSrc) setTimeout(() => (w ? wrapKind === 'tiempo' ? $('#wpH') : $('#wpN') : $('#wpName')).focus(), 60);
}
const wpVal = id => Math.max(0, Number(String($(id).value).replace(',', '.')) || 0);
const wrapAmount = () => wrapMode === 'calc' ? yearTotal(wrapKind === 'tiempo' ? wpVal('#wpEach') : wpVal('#wpEach') || 1, wpVal('#wpTimes'), wrapPer, wpVal('#wpMonths') || 1) : wrapKind === 'tiempo' ? wpVal('#wpH') * 60 + wpVal('#wpM') : wpVal('#wpN');
function renderWrapForm() {
  const y = wrapYear(), w = wraps.find(x => x.id === wrapId), cur = w && w.kind === wrapKind ? w.y[y] || 0 : 0, time = wrapKind === 'tiempo', calc = wrapMode === 'calc', chip = (k, v, l, on) => `<button type="button" class="chip" aria-pressed="${on}" data-${k}="${v}">${l}</button>`;
  if ((!cur || wrapSrc) && wrapMode === 'suma') wrapMode = 'total';
  const src = wrapSrc ? wrapRows(y, true).find(r => r.id === wrapSrc) : null;
  $('#wpName').hidden = $('#wpKindsF').hidden = !!src; $('#wpSrc').hidden = !src;
  if (src) $('#wpSrc').innerHTML = `<b>${src.auto ? `${esc(yearBig(src.kind, src.auto))}${wrapUnit(src, src.auto) ? ' ' + esc(wrapUnit(src, src.auto)) : ''}` : 'Todavía nada'}</b><span>${wrapSrc === 'c:estudio' ? 'Se suma solo con el temporizador y las tareas de Estudio.' : wrapSrc.startsWith('l:') ? 'Se suma solo cada vez que haces la tarea.' : 'Se suma solo cada vez que marcas el hábito.'} Si hiciste más antes de empezar a apuntarlo, añádelo aquí.</span>`;
  $('#wpKinds').innerHTML = chip('wk', 'veces', 'En veces', !time) + chip('wk', 'tiempo', 'En tiempo', time);
  $('#wpModes').innerHTML = (cur && !src ? chip('wm', 'suma', 'Sumar', wrapMode === 'suma') : '') + chip('wm', 'total', src ? 'Lo de antes' : `El total de ${y}`, wrapMode === 'total') + chip('wm', 'calc', 'Calcularlo', calc);
  $('#wpPers').innerHTML = [['dia', 'al día'], ['semana', 'a la semana'], ['mes', 'al mes'], ['total', 'en total']].map(([k, l]) => chip('wp', k, l, wrapPer === k)).join('');
  $('#wpUnitF').hidden = time || !!src; $('#wpNF').hidden = calc || time; $('#wpTF').hidden = calc || !time; $('#wpCalc').hidden = !calc; $('#wpMonthsF').hidden = wrapPer === 'total';
  $('#wpEachL').textContent = time ? 'Minutos cada vez' : 'Cuántas cada vez'; $('#wpEach').placeholder = time ? '20' : '15';
  const n = wrapAmount(), sum = wrapMode === 'suma' ? cur + n : n, unit = time ? '' : ' ' + ($('#wpUnit').value.trim() || 'veces');
  $('#wpOut').textContent = calc ? (n ? `En ${y}, más o menos ${yearBig(wrapKind, n)}${unit}` : '') : wrapMode === 'suma' ? `Llevas ${yearBig(wrapKind, cur)}${unit}${n ? ` y pasarás a ${yearBig(wrapKind, sum)}` : ''}` : '';
  const f0 = src ? null : wrapFound($('#wpName').value, y), f = f0?.hab ? null : f0, v = f && (time ? f.min : f.veces);
  $('#wpFound').hidden = !v || (v === n && wrapMode === 'total'); if (v) { $('#wpFound').dataset.v = v; $('#wpFound').innerHTML = `<span>En tus tareas y hábitos de ${y} sale ${yearBig(wrapKind, v)}${time ? '' : v === 1 ? ' vez' : ' veces'}</span><b>Usarlo</b>`; }
  if (f0?.hab) { $('#wpFound').hidden = false; $('#wpFound').dataset.v = ''; $('#wpFound').dataset.h = f0.hab.id; $('#wpFound').innerHTML = `<span>Ya tienes el hábito «${esc(f0.hab.name)}», que se suma solo</span><b>Unirlos</b>`; } else delete $('#wpFound').dataset.h;
}
$('#wrapSheet').addEventListener('input', () => { $('#wpMsg').hidden = true; renderWrapForm(); });
$('#wrapSheet').addEventListener('click', e => {
  const b = e.target.closest('[data-wk], [data-wm], [data-wp]');
  if (b) { if (b.dataset.wk) wrapKind = b.dataset.wk; if (b.dataset.wm) { wrapMode = b.dataset.wm; if (wrapMode === 'suma') ['#wpN', '#wpH', '#wpM'].forEach(i => { $(i).value = ''; }); } if (b.dataset.wp) wrapPer = b.dataset.wp; renderWrapForm(); return; }
  if (e.target.closest('#wpFound') && $('#wpFound').dataset.h) { const h = habits.find(x => x.id === $('#wpFound').dataset.h); if (h) { const k = counted(h) && isMin(h) ? 'tiempo' : 'veces'; wrapSrc = 'h:' + h.id; if (k !== wrapKind) ['#wpN', '#wpH', '#wpM'].forEach(i => { $(i).value = ''; }); wrapKind = k; $('#wpTitle').textContent = h.name; $('#wpName').value = h.name; renderWrapForm(); } return; }
  if (e.target.closest('#wpFound')) { const v = Number($('#wpFound').dataset.v); wrapMode = 'total'; if (wrapKind === 'tiempo') { $('#wpH').value = Math.floor(v / 60) || ''; $('#wpM').value = v % 60 || ''; } else $('#wpN').value = v; renderWrapForm(); }
});
$('#wrapSheet').addEventListener('submit', e => {
  e.preventDefault();
  const title = cap($('#wpName').value.trim()), n = wrapAmount(), y = wrapYear(), old = wraps.find(x => x.id === wrapId) || (wrapSrc && wraps.find(x => x.src === wrapSrc));
  if (!title) { $('#wpName').focus(); return; }
  const same = old && old.kind === wrapKind, base = wrapMode === 'suma' && same ? old.y[y] || 0 : 0;
  // Si cambia de veces a tiempo (o al revés), lo de otros años ya no vale
  saveRow('wraps', { ...(old || { id: 'w' + uid(), order: Date.now() }), title, kind: wrapKind, unit: $('#wpUnit').value.trim(), src: wrapSrc, off: false, log: same ? old.log : {}, y: { ...(same ? old.y : {}), [y]: base + n } });
  closeSheets(); render(); if (yearBack) openYear(); else if (!wrapSrc) showToast(`${title}: ${yearBig(wrapKind, base + n)} en ${y}`, old ? () => saveRow('wraps', old) : null);
});
$('#wpDel').addEventListener('click', () => {
  if (wrapSrc) { const it = wrapRows(wrapYear(), true).find(r => r.id === wrapSrc), old = it?.w; closeSheets(); if (it) { saveRow('wraps', { ...(old || { id: 'w' + uid(), order: Date.now(), src: it.src, y: {} }), title: it.title, kind: it.kind, unit: it.unit, off: true }); showToast(`${it.title} ya no sale en tu año`); } render(); if (yearBack) openYear(); return; }
  if (!wrapDel) { wrapDel = true; $('#wpDel').textContent = 'Toca otra vez para borrarlo'; return; }
  const w = wraps.find(x => x.id === wrapId); closeSheets(); if (w) { dropRow('wraps', w.id); showToast(`Borrado: ${w.title}`, () => { saveRow('wraps', w); render(); }); } render(); if (yearBack) openYear();
});
// Lo que se pidió contar, listo para crear de una vez (si ya existe sin cantidad, se le añade)
const STARTER = [['Ducha', /^duch/, ''], ['Pasar la aspiradora', /aspirador/, 'min'], ['Estudiar', /^estudi(ar|o)$/, 'min'], ['Flexiones', /flexion/, 'flexiones'], ['Sentadillas', /sentadilla/, 'sentadillas'], ['Dominadas', /dominada/, 'dominadas'], ['Leer', /^leer\b/, 'páginas']];
const starterList = () => extra.prefs?.contarListo ? [] : STARTER.map(([name, re, unit]) => ({ name, re, unit })).filter(s => !(s.name === 'Estudiar' && studyCat()) && !wrapRows(thisYear(), true).some(r => s.re.test(fold(r.title).trim())));
function openStarter() {
  $('#startBody').innerHTML = starterList().map((s, i) => `<div class="strow"><label class="chk"><input type="checkbox" data-st="${i}" checked><span>${esc(s.name)}</span></label><span class="stn"><span>${esc(s.unit === 'min' ? 'en minutos' : s.unit || 'veces')}</span></span></div>`).join('');
  openSheet('#startSheet');
}
$('#startSheet').addEventListener('submit', e => {
  e.preventDefault(); const base = Date.now();
  starterList().map((s, i) => [s, i]).filter(([, i]) => document.querySelector(`[data-st="${i}"]`)?.checked).forEach(([s, i]) => {
    const min = s.unit === 'min';
    saveRow('wraps', { id: 'w' + uid(), order: base + i, title: s.name, kind: min ? 'tiempo' : 'veces', unit: min ? '' : s.unit, y: {} });
  });
  startDone(); openYear();
});
function startDone() { extra.prefs = { ...extra.prefs, contarListo: true }; store.saveExtra('prefs').catch(writeFailed); closeSheets(); render(); }
$('#startNo').addEventListener('click', startDone);
// Las pantallas: una por cosa, con un número enorme y un cuadradito por cada tanto
const WCOLS = [['#2747c9', '#ffffff'], ['#ffd23f', '#1b1e1c'], ['#b3261e', '#ffffff'], ['#bfe8c9', '#12351d'], ['#46377d', '#ffffff'], ['#ff9f6b', '#2b1206'], ['#14532d', '#ffffff'], ['#f5b8cf', '#3d0f22']];
let wrapS = [], wrapI = 0, wrapBack = null;
function wrapSlides(y) {
  const mine = wrapRows(y).map(w => ({ id: w.id, title: w.title, big: yearBig(w.kind, w.n), unit: wrapUnit1(w, w.n), fact: yearFact(w.kind, w.n, w.unit, wrapDays(y)), sq: yearSquares(w.kind, w.n), tu: wrapUnit(w, w.n) })), auto = wrapAuto(y);
  return [{ id: 'ini' }, ...auto.slice(0, 1), ...mine, ...auto.slice(1), { id: 'fin', list: [...mine, ...auto] }];
}
function openWrap() {
  wrapS = wrapSlides(wrapYear()); wrapI = 0; wrapBack = document.activeElement; $('#wrapView').hidden = false; drawWrap(); $('#wrapView').focus();
}
function closeWrap() { $('#wrapView').hidden = true; wrapBack?.focus?.({ preventScroll: true }); }
function wrapGo(d) { const n = wrapI + d; if (n < 0 || n >= wrapS.length) return; wrapI = n; drawWrap(); }
function drawWrap() {
  const y = wrapYear(), s = wrapS[wrapI], [bg, ink] = WCOLS[wrapI % WCOLS.length], v = $('#wrapView');
  v.style.setProperty('--wb', bg); v.style.setProperty('--wi', ink);
  const bars = `<div class="wbars" aria-hidden="true">${wrapS.map((_, i) => `<i class="${i <= wrapI ? 'on' : ''}"></i>`).join('')}</div>`;
  let body;
  if (s.id === 'ini') body = `<div class="wini"><span>Mi</span><b>${y}</b><span>en números</span></div>`;
  else if (s.id === 'fin') body = `<h2>Mi ${y}</h2><ul class="wsum">${s.list.slice(0, 9).map(x => `<li><span>${esc(x.title.split(': ').pop())}</span><b>${esc(x.big)}${x.unit ? ` <small>${esc(x.unit)}</small>` : ''}</b></li>`).join('')}</ul><div class="wend"><button type="button" class="wbtn" data-w="image">Guardar como imagen</button><button type="button" class="wbtn line" data-w="again">Verlo otra vez</button></div>`;
  else {
    const L = s.big.length, size = L <= 2 ? 190 : L <= 3 ? 160 : L <= 5 ? 120 : L <= 7 ? 88 : 64;
    const sq = s.days ? [...Array(daysOfYear(y))].map((_, i) => `<i class="${s.days.has(addDays(`${y}-01-01`, i)) ? '' : 'no'}"></i>`).join('') : [...Array(s.sq.n)].map((_, i) => `<i style="--i:${i}"></i>`).join('');
    body = `<div class="wtop"><h2>${esc(s.title)}</h2><p class="wbig" style="--fs:min(${size}px, ${Math.round(165 / L)}vw)">${esc(s.big)}</p>${s.unit ? `<p class="wunit">${esc(s.unit)}</p>` : ''}${s.fact ? `<p class="wfact">${esc(s.fact)}</p>` : ''}</div>
      <div class="wsq${s.days ? ' yr' : s.sq.n <= 30 ? ' lg' : ''}" aria-hidden="true">${sq}</div><p class="wcap">${s.days ? 'Cada cuadrado es un día del año' : s.sq.each === 1 ? '' : `Cada cuadrado: ${s.sq.label}${s.tu || s.unit ? ' ' + esc(s.tu || s.unit) : ''}`}</p>`;
  }
  v.innerHTML = `${bars}<button type="button" class="wx" data-w="close" aria-label="Cerrar">${icon('x')}</button><div class="wslide ${s.id === 'fin' ? 'fin' : ''}" aria-live="polite">${body}</div>${wrapI === 0 ? '<p class="whint">Toca para seguir</p>' : ''}<button type="button" class="wprev" data-w="prev" aria-label="Anterior"${wrapI ? '' : ' disabled'}></button><button type="button" class="wnext" data-w="next" aria-label="Siguiente"${wrapI < wrapS.length - 1 ? '' : ' disabled'}></button>`;
}
$('#wrapView').addEventListener('click', e => {
  const a = e.target.closest('[data-w]')?.dataset.w;
  if (a === 'close') closeWrap(); else if (a === 'prev') wrapGo(-1); else if (a === 'next') wrapGo(1); else if (a === 'again') { wrapI = 0; drawWrap(); } else if (a === 'image') wrapImage();
});
// La imagen (del tamaño de una historia) con todo el año
async function wrapImage() {
  const y = wrapYear(), list = wrapS[wrapS.length - 1].list, W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), F = s => `700 ${s}px "Bricolage Grotesque", system-ui, sans-serif`, B = s => `400 ${s}px "Atkinson Hyperlegible", system-ui, sans-serif`;
  try { await Promise.all([document.fonts.load(F(40)), document.fonts.load(B(40))]); } catch {}
  g.fillStyle = WCOLS[0][0]; g.fillRect(0, 0, W, H); g.fillStyle = '#fff';
  g.font = F(64); g.fillText('Mi', 90, 210); g.font = F(300); g.fillText(String(y), 74, 460); g.font = F(64); g.fillText('en números', 90, 560);
  const rows = list.slice(0, 8), h = Math.min(150, 1120 / Math.max(1, rows.length)); let yy = 660;
  const fit = (t, f, s, w) => { do g.font = f(s); while (g.measureText(t).width > w && (s -= 2) > 22); let x = t; while (g.measureText(x).width > w && x.length > 3) x = x.slice(0, -2).trimEnd() + '…'; return x; };
  rows.forEach((x, i) => {
    const [bg, ink] = WCOLS[i % (WCOLS.length - 1) + 1]; g.fillStyle = bg; roundRect(g, 70, yy, W - 140, h - 14, 34); g.fill(); g.fillStyle = ink; g.textBaseline = 'middle'; const my = yy + (h - 14) / 2 + 3;
    g.textAlign = 'right'; const v = fit(noEmoji(`${x.big}${x.unit ? ' ' + x.unit : ''}`), F, 54, 440); g.fillText(v, W - 110, my); const vw = g.measureText(v).width;
    g.textAlign = 'left'; g.fillText(fit(noEmoji(x.title.split(': ').pop()), B, 40, W - 140 - 110 - vw), 110, my); g.textBaseline = 'alphabetic'; yy += h;
  });
  g.fillStyle = '#fff'; g.font = B(32); g.fillText('Mis Tareas', 90, H - 70);
  saveFile(`mi-${y}.png`, await new Promise(r => c.toBlob(r, 'image/png')));
}

// ---------- Tiempo por categoría y por proyecto ----------
let timeRange = 'semana';
function timeHTML() {
  const today = todayISO(), from = timeRange === 'semana' ? mondayOf(today) : today.slice(0, 8) + '01', inR = d => d && d >= from && d <= today;
  const byCat = {}, byProj = {}, bySubj = {};
  tasks.forEach(t => {
    if (children(t.id).length) return;
    let m = Object.entries(t.focusLog || {}).filter(([d]) => inR(d)).reduce((s, [, v]) => s + v, 0);
    const dd = t.done ? (t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : '')) : '';
    if (!m && t.done && inR(dd)) m = durationMin(t) || Number(t.minutes) || 0;
    if (!m) return;
    const root = t.parentId ? tasks.find(p => p.id === t.parentId) || t : t;
    const ck = cats.some(c => c.id === root.cat) ? root.cat : '';
    byCat[ck] = (byCat[ck] || 0) + m;
    const su = subjectOf(root); if (su) { const x = (bySubj[su.name] ||= { m: 0, color: su.color }); x.m += m; }
    if (root.project) byProj[root.project] = (byProj[root.project] || 0) + m;
  });
  if (!Object.keys(byCat).length && timeRange === 'semana' && !tasks.some(t => (t.done && (t.ptsDay || '') >= today.slice(0, 8) + '01' && (durationMin(t) || t.minutes)) || Object.keys(t.focusLog || {}).some(d => d >= today.slice(0, 8) + '01'))) return '';
  const cl = Object.entries(byCat).sort((a, b) => b[1] - a[1]), pl = Object.entries(byProj).sort((a, b) => b[1] - a[1]), sl = Object.entries(bySubj).sort((a, b) => b[1].m - a[1].m), tot = cl.reduce((s, x) => s + x[1], 0), max = Math.max(1, ...cl.map(x => x[1]), ...pl.map(x => x[1]));
  const row = (name, m, col) => `<div class="focusrow"><span>${esc(name)}</span><span>${fmtDur(m)}</span><div class="bar"><i style="width:${m / max * 100}%;background:${col}"></i></div></div>`;
  return `<section class="summary"><div class="rato-head"><h2>Tiempo dedicado</h2><div class="segs mini"><button type="button" class="seg ${timeRange === 'semana' ? 'on' : ''}" data-act="trange" data-v="semana">Semana</button><button type="button" class="seg ${timeRange === 'mes' ? 'on' : ''}" data-act="trange" data-v="mes">Mes</button></div></div>
    ${tot ? `<p class="bignum">${fmtDur(tot)}</p><p class="hint">${timeRange === 'semana' ? 'Esta semana' : 'Este mes'}. Cuenta las horas de lo que has hecho y el temporizador.</p>${cl.length > 1 || cl[0][0] ? `<div class="focusrows">${cl.map(([c, m]) => row(c ? catOf(c).name : 'Otras', m, colorVar(catOf(c).color))).join('')}</div>` : ''}
      ${sl.length ? `<h3 class="subh">Por asignatura</h3><div class="focusrows">${sl.map(([n, x]) => row(n, x.m, x.color)).join('')}</div>` : ''}
      ${pl.length ? `<span class="label" style="display:block;margin-top:10px">Por proyecto</span><div class="focusrows">${pl.map(([p, m]) => { const pr = projects.find(x => x.id === p); return pr ? row('📁 ' + pr.name, m, colorVar(pr.color)) : ''; }).join('')}</div>` : ''}`
      : `<p class="hint">Aún no hay tiempo apuntado ${timeRange === 'semana' ? 'esta semana' : 'este mes'}. Se cuenta con las horas de inicio y fin de lo que completas y con el temporizador.</p>`}</section>`;
}

// ---------- Búsqueda en todo ----------
function searchAllHTML(q) {
  const f = s => fold(s || '').includes(fold(q)), out = [];
  if (q.startsWith('@')) return '';
  const ps = projects.filter(p => f(p.name) || f(p.notes));
  if (ps.length) out.push(`<h2 class="group"><span>Proyectos</span><span>${ps.length}</span></h2><div class="plist">${ps.map(projCardHTML).join('')}</div>`);
  for (const [k, name, icon] of [['books', 'Libros', '📚'], ['movies', 'Películas', '🎬']]) {
    const l = shelf[k].items.filter(b => f(`${b.title} ${b.author} ${b.genre} ${b.notes}`));
    if (l.length) out.push(`<h2 class="group"><span>${name}</span><span>${l.length}</span></h2><div class="lrows">${l.slice(0, 10).map(b => `<button class="lrow" data-golink="${k}" data-id="${b.id}"><span class="li">${icon}</span><span>${esc(b.title)}<small>${esc([b.author, SHELF[k].st[b.status]].filter(Boolean).join(' · '))}</small></span><span class="go">›</span></button>`).join('')}</div>`);
  }
  const sh = shop.filter(s => !s.done && f(s.name));
  if (sh.length) out.push(`<h2 class="group"><span>En la compra</span><span>${sh.length}</span></h2><div class="lrows">${sh.map(s => `<button class="lrow" data-act="lsel" data-k="compra" data-go="sinfecha"><span class="li">🛒</span><span>${esc(s.name)}</span><span class="go">›</span></button>`).join('')}</div>`);
  const hs = habits.filter(h => f(h.name));
  if (hs.length) out.push(`<h2 class="group"><span>Hábitos</span><span>${hs.length}</span></h2><div class="lrows">${hs.map(h => `<button class="lrow" data-act="hedit" data-id="${h.id}"><span class="li">🔥</span><span>${esc(h.name)}</span><span class="go">›</span></button>`).join('')}</div>`);
  return out.join('');
}

// ---------- Notas privadas con Face ID (o Touch ID / el código del dispositivo) ----------
// Es un candado en este dispositivo: la nota sigue guardada en tu cuenta como las demás.
const LOCK_KEY = 'mis-tareas-lock-cred';
let unlockedUntil = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) unlockedUntil = 0; });
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function faceUnlock(reset) {
  if (!reset && Date.now() < unlockedUntil) return true;
  if (!window.PublicKeyCredential || !navigator.credentials?.create) { showToast('Este dispositivo no permite Face ID en la web'); return false; }
  let ids = []; try { ids = reset ? [] : JSON.parse(localStorage.getItem(LOCK_KEY) || '[]'); } catch {}
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  try {
    if (!ids.length) {
      if (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.() === false) { showToast('Este dispositivo no tiene Face ID, Touch ID ni código para la web'); return false; }
      const cred = await navigator.credentials.create({ publicKey: { challenge, rp: { name: 'Mis Tareas' },
        user: { id: new TextEncoder().encode(String(store.uid || 'local').slice(0, 60)), name: 'Notas privadas', displayName: 'Notas privadas' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
      lsSet(LOCK_KEY, JSON.stringify([b64u(cred.rawId)]));
    } else {
      await navigator.credentials.get({ publicKey: { challenge, allowCredentials: ids.map(id => ({ type: 'public-key', id: unb64u(id), transports: ['internal'] })), userVerification: 'required', timeout: 60000 } });
    }
    unlockedUntil = Date.now() + 5 * 60000; return true;
  } catch (e) {
    if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') logError(e.message, 'face id');
    showToast('No se ha podido comprobar que eres tú'); return false;
  }
}
async function openNoteSafe(id) {
  const n = notes.find(x => x.id === id);
  if (n?.locked && !(await faceUnlock())) return;
  openNote(id);
}

// ---------- Listas reutilizables ----------
function resetChecks() { nBlocks.forEach(b => { if (b.t === 'check') b.on = false; }); renderNoteBlocks(); saveNote(); showToast('Lista desmarcada: lista para usar otra vez'); }
function copyNote() {
  saveNote(); const src = noteDraft; if (!src) return;
  const copy = { ...structuredClone(src), id: 'n' + uid(), title: (src.title || noteName(src)) + ' (copia)', body: serializeBlocks(nBlocks.map(b => b.t === 'check' ? { ...b, on: false } : b)), pinned: false, journal: '', photos: [], created: Date.now(), updated: Date.now() };
  saveRow('notes', copy); openNote(copy.id); showToast('Copia hecha, con todo desmarcado');
}
// Compra: añadir lo de una nota con casillas (p. ej. "Compra semanal")
function renderShopFrom() {
  const l = notes.filter(n => !n.locked && /^\[( |x)\]/im.test(n.body)).sort((a, b) => b.updated - a.updated);
  $('#shopFromBody').innerHTML = l.length ? `<div class="lrows">${l.map(n => { const k = (n.body.match(/^\[( |x)\]/gim) || []).length; return `<button class="lrow" data-sf="${n.id}"><span class="li">📝</span><span>${esc(noteName(n))}<small>${k} cosas</small></span><span class="go">+</span></button>`; }).join('')}</div>`
    : '<p class="hint">Crea en Notas una lista con casillas (por ejemplo “Compra semanal” o “Básicos”) y desde aquí la añades a la compra de una vez.</p>';
}
$('#shopFromBody').addEventListener('click', e => {
  const b = e.target.closest('[data-sf]'); if (!b) return;
  const n = notes.find(x => x.id === b.dataset.sf); if (!n) return;
  const learned = extra.prefs.shopMap || {}, have = new Set(shop.filter(s => !s.done).map(s => shopKey(s.name))); let k = 0;
  parseBlocks(n.body).filter(x => x.t === 'check' && x.v.trim()).forEach((x, i) => {
    if (have.has(shopKey(x.v))) return; have.add(shopKey(x.v));
    const old = shop.find(s => s.done && shopKey(s.name) === shopKey(x.v));
    saveRow('shop', old ? { ...old, done: false, order: Date.now() + i } : { id: 's' + uid(), name: cap(x.v.trim()), sec: pickSec(x.v, learned), done: false, order: Date.now() + i }); k++;
  });
  closeSheets(); showToast(k ? `${k} cosas añadidas a la compra` : 'Ya estaba todo en la lista'); render();
});

// ---------- Avisos en el móvil ----------
// La app guarda en tu cuenta "a dónde mandar" los avisos de este dispositivo; GitHub los manda cada 5 minutos.
const pushPrefs = () => ({ tasks: true, lead: 10, bday: true, bdayHour: 20, habits: true, habitHour: 21, morning: false, morningHour: 8, ...(extra.prefs?.push || {}) });
const deviceId = (() => { try { let d = localStorage.getItem('mis-tareas-device'); if (!d) { d = 'd' + uid(); localStorage.setItem('mis-tareas-device', d); } return d; } catch { return 'd-unico'; } })();
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let pushMsg = '', pushHere = null;
async function pushState() {
  if (!pushSupported()) return null;
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription(); return !!sub && Notification.permission === 'granted'; } catch { return null; }
}
function setPushPref(ch) { extra.prefs = { ...extra.prefs, push: { ...pushPrefs(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ...ch } }; store.saveExtra('prefs').catch(writeFailed); }
const b64ToBytes = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function pushEnable() {
  if (!store.fb) { pushMsg = 'Los avisos necesitan tu cuenta (sincronización activada).'; return renderPush(); }
  if (!pushSupported()) { pushMsg = isIOS() && !standalone() ? 'En el iPhone o el iPad, los avisos solo funcionan si abres la app desde su icono de la pantalla de inicio (Compartir → Añadir a pantalla de inicio).' : 'Este navegador no permite avisos.'; return renderPush(); }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { pushMsg = 'No has dado permiso. Puedes darlo en Ajustes del iPhone → Notificaciones → Tareas.'; return renderPush(); }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(firebaseConfig.vapidPublicKey) });
    await store.fb.setDoc(store.ref('push', deviceId), { sub: JSON.parse(JSON.stringify(sub)), ua: navigator.userAgent.slice(0, 160), created: Date.now() });
    setPushPref({ off: false });
    pushMsg = '¡Listo! Este dispositivo recibirá los avisos.'; pushHere = true;
  } catch (e) { logError(e.message, 'avisos'); pushMsg = 'No se pudieron activar los avisos: ' + (e.message || 'error'); }
  renderPush();
}
async function pushDisable() {
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription(); await sub?.unsubscribe(); } catch {}
  if (store.fb) store.fb.deleteDoc(store.ref('push', deviceId)).catch(() => {});
  pushHere = false; pushMsg = 'Este dispositivo ya no recibirá avisos.'; renderPush();
}
async function renderPush() {
  if (pushHere === null) pushHere = await pushState();
  const P = pushPrefs(), sw = (k, name, desc, extraHTML = '') => `<div class="secrow"><span><b>${name}</b><small>${desc}</small>${extraHTML}</span><button type="button" class="switch" role="switch" aria-checked="${!!P[k]}" data-pp="${k}" aria-label="${name}"></button></div>`;
  const sel = (k, opts) => `<select class="inp mini" data-ppv="${k}">${opts.map(([v, l]) => `<option value="${v}"${String(P[k]) === String(v) ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const hours = from => [...Array(24 - from)].map((_, i) => [from + i, `${pad(from + i)}:00`]);
  $('#pushBody').innerHTML = `
    <div class="pushstate ${pushHere ? 'on' : ''}"><b>${pushHere ? '🔔 Avisos activados en este dispositivo' : '🔕 Avisos apagados en este dispositivo'}</b>
      <small>${pushHere ? 'Puedes activarlos también en tus otros dispositivos.' : isIOS() && !standalone() ? 'Abre la app desde su icono de la pantalla de inicio para poder activarlos.' : 'Te llegarán aunque la app esté cerrada.'}</small></div>
    ${pushHere ? `<div class="grid2"><button type="button" class="btn" data-pa="test">Enviar uno de prueba</button><button type="button" class="btn ghost" data-pa="off">Apagar aquí</button></div>` : '<button type="button" class="btn primary block" data-pa="on">🔔 Activar los avisos</button>'}
    ${pushMsg ? `<p class="hint">${esc(pushMsg)}</p>` : ''}
    <h4>Qué te aviso</h4>
    ${sw('tasks', 'Tareas con hora', 'Antes de empezar (o lo que pongas en “Aviso” de cada tarea)', `<span class="pprow">${sel('lead', [[0, 'A la hora'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes']])}</span>`)}
    ${sw('bday', 'Cumpleaños', 'La víspera y el mismo día a las 9:00', `<span class="pprow">La víspera a las ${sel('bdayHour', hours(12))}</span>`)}
    ${sw('habits', 'Hábitos que faltan', 'Si te queda alguno del día', `<span class="pprow">A las ${sel('habitHour', hours(12))}</span>`)}
    ${sw('morning', 'Resumen de la mañana', 'Lo que tienes hoy', `<span class="pprow">A las ${sel('morningHour', hours(5).slice(0, 8))}</span>`)}
    <p class="hint">Los manda GitHub cada 5 minutos, así que pueden llegar con unos minutos de diferencia. Si cambias algo aquí, vale para todos tus dispositivos.</p>`;
}
$('#pushBody').addEventListener('click', e => {
  const t = e.target.closest('[data-pp]'), a = e.target.closest('[data-pa]');
  if (t) { setPushPref({ [t.dataset.pp]: !pushPrefs()[t.dataset.pp] }); renderPush(); return; }
  if (!a) return;
  if (a.dataset.pa === 'on') pushEnable();
  else if (a.dataset.pa === 'off') pushDisable();
  else if (a.dataset.pa === 'test') { setPushPref({ test: Date.now() }); pushMsg = 'Aviso de prueba pedido: te llegará en unos minutos.'; renderPush(); }
});
$('#pushBody').addEventListener('change', e => { const k = e.target.dataset.ppv; if (k) setPushPref({ [k]: Number(e.target.value) }); });
$('#openPush').addEventListener('click', () => { pushMsg = ''; pushHere = null; renderPush(); openSheet('#pushSheet'); });

// ---------- Modo sencillo ----------
const simpleOn = () => !!extra.prefs?.simple;
function applySimple() { document.body.classList.toggle('simple', simpleOn()); $('#simpleSwitch')?.setAttribute('aria-checked', simpleOn()); }
$('#simpleSwitch').addEventListener('click', () => { extra.prefs = { ...extra.prefs, simple: !simpleOn() }; store.saveExtra('prefs').catch(writeFailed); if (simpleOn() && ['notas', 'hechas'].includes(view)) view = 'hoy'; applySimple(); render(); });
$('#menuProg').addEventListener('click', () => { closeSheets(); view = 'hechas'; $('#scroller').scrollTop = 0; render(); });

// ---------- Guardar archivos (compartir en el iPhone; descargar en el ordenador) ----------
async function saveFile(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); return true;
}

// ---------- Traer y llevar tus cosas ----------
let ioPending = null; // lo que se va a importar (para confirmarlo antes)
function renderIO() {
  const P = ioPending;
  const L = P ? ioList() : [], skipped = P ? P.skipped + P.list.length - L.length : 0;
  $('#ioBody').innerHTML = P ? `<div class="box-card"><h4>${esc(P.label)}</h4><p class="hint">${L.length} ${L.length === 1 ? 'tarea' : 'tareas'}${skipped ? ` · ${skipped} ya las tenías` : ''}</p>
      <div class="sublist">${L.slice(0, 8).map(t => `<div class="revrow"><div class="n">${esc(t.title)}</div><div class="m">${t.date ? friendlyDate(t.date) + (t.time ? ' · ' + t.time : '') : 'sin fecha'}${t.repeat ? ' · ↻' : ''}${t.done ? ' · hecha' : ''}</div></div>`).join('')}${L.length > 8 ? `<p class="hint">y ${L.length - 8} más…</p>` : ''}</div>
      ${P.replace ? `<label class="chk ioreplace"><input type="checkbox" data-io-replace ${P.replaceOn ? 'checked' : ''}><span>Quitar antes tus ${P.replace.list.length} ${P.replace.list.length === 1 ? 'tarea pendiente' : 'tareas pendientes'} de ${esc(catOf(P.replace.cat).name)} <small>(van a la papelera; las partes ya hechas se quedan)</small></span></label>
        ${P.replaceOn ? `<div class="sublist">${P.replace.list.slice(0, 5).map(t => `<div class="revrow"><div class="n">${esc(t.title)}</div><div class="m">${t.date ? friendlyDate(t.date) : 'sin fecha'}</div></div>`).join('')}${P.replace.list.length > 5 ? `<p class="hint">y ${P.replace.list.length - 5} más…</p>` : ''}</div>` : ''}` : ''}
      <div class="grid2"><button type="button" class="btn" data-io="cancel">Cancelar</button><button type="button" class="btn primary" data-io="doimport"${ioList().length ? '' : ' disabled'}>${P.replaceOn ? 'Cambiar por' : 'Importar'} ${ioList().length}</button></div></div>`
    : `<h4>Traer</h4>
    <div class="menu">
      <button type="button" data-io="pick" data-accept=".ics,text/calendar">📅 Un calendario (.ics)<small>De Google Calendar, Outlook o el iPhone</small></button>
      <button type="button" data-io="pick" data-accept=".csv,text/csv">✅ Todoist o Excel (.csv)<small>Una fila por tarea</small></button>
      <button type="button" data-io="paste">📋 Pegar una lista<small>Copia tus Recordatorios o una nota y pégalos aquí</small></button>
      <button type="button" data-io="pick" data-accept=".txt,text/plain">📄 Un archivo de texto (.txt)<small>Una tarea por línea</small></button>
      <button type="button" data-io="pick" data-accept="application/json,.json">💾 Una copia de Mis Tareas (.json)</button>
    </div>
    <form class="box-card" id="pasteForm" hidden><textarea class="inp" id="pasteText" rows="6" placeholder="Una tarea por línea. Puedes escribir fechas: “mañana dentista a las 10”"></textarea>
      <div class="chips"><button type="button" class="chip on" data-pasteto="none">Sin fecha</button><button type="button" class="chip" data-pasteto="hoy">Para hoy</button></div>
      <button class="btn primary" type="submit">Ver lo que se va a importar</button></form>
    <h4>Llevar</h4>
    <div class="menu">
      <button type="button" data-io="backup">💾 Copia de seguridad<small>Todo menos las fotos (archivo pequeño)</small></button>
      <button type="button" data-io="fullbackup">🖼 Copia completa con fotos<small>Más grande; incluye fotos y dibujos</small></button>
      <button type="button" data-io="csv-tasks">📊 Tareas para Excel (.csv)</button>
      <button type="button" data-io="csv-habits">📊 Hábitos para Excel (.csv)</button>
      <button type="button" data-io="csv-shelf">📊 Libros y películas para Excel (.csv)</button>
      <button type="button" data-io="print">🖨 Imprimir la semana o guardarla en PDF</button>
      <button type="button" data-io="ics">📅 Todo lo que tiene fecha, al calendario (.ics)</button>
    </div>
    <p class="hint" id="ioInfo"></p>`;
}
let pasteTo = 'none';
$('#ioBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-io], [data-pasteto]'); if (!b) return;
  if (b.dataset.pasteto) { pasteTo = b.dataset.pasteto; $('#ioBody').querySelectorAll('[data-pasteto]').forEach(x => x.classList.toggle('on', x === b)); return; }
  const a = b.dataset.io, info = t => { const el = $('#ioInfo'); if (el) el.textContent = t; };
  if (a === 'pick') { $('#ioFile').accept = b.dataset.accept; $('#ioFile').click(); }
  else if (a === 'paste') { $('#pasteForm').hidden = !$('#pasteForm').hidden; $('#pasteText').focus(); }
  else if (a === 'cancel') { ioPending = null; renderIO(); }
  else if (a === 'doimport') doImport();
  else if (a === 'backup') exportBackup();
  else if (a === 'fullbackup') { info('Preparando la copia con fotos…'); exportBackup(true).then(() => info('')); }
  else if (a === 'csv-tasks') exportCSV('tasks');
  else if (a === 'csv-habits') exportCSV('habits');
  else if (a === 'csv-shelf') exportCSV('shelf');
  else if (a === 'print') { closeSheets(); setTimeout(printWeek, 300); }
  else if (a === 'ics') { const l = tasks.filter(t => t.date && !t.done && !t.parentId); if (!l.length) { info('No hay tareas pendientes con fecha.'); return; } saveFile('mis-tareas.ics', new Blob([toICS(l, catOf)], { type: 'text/calendar' })); }
});
$('#ioBody').addEventListener('submit', e => {
  if (e.target.id !== 'pasteForm') return; e.preventDefault();
  const titles = linesToTitles($('#pasteText').value); if (!titles.length) return;
  prepareImport('Lista pegada', titles.map(title => ({ title, date: pasteTo === 'hoy' ? todayISO() : '', parse: true })));
});
$('#ioBody').addEventListener('change', e => { if (e.target.matches('[data-io-replace]') && ioPending) { ioPending.replaceOn = e.target.checked; renderIO(); } });
$('#openIO').addEventListener('click', () => { ioPending = null; renderIO(); openSheet('#ioSheet'); });
$('#ioFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const text = await f.text(), name = f.name.toLowerCase();
  try {
    if (name.endsWith('.json') || /^\s*[[{]/.test(text)) { importJSONText(text); return; }
    if (name.endsWith('.ics') || /BEGIN:VCALENDAR/.test(text)) prepareImport(`Calendario: ${f.name}`, parseICS(text, { since: addDays(todayISO(), -30) }).map(t => ({ ...t, id: t.uid ? 'ics-' + t.uid.replace(/[^\w.~:@+-]/g, '_').slice(0, 120) : undefined })));
    else if (name.endsWith('.csv') || name.endsWith('.tsv')) prepareImport(`Tabla: ${f.name}`, rowsToTasks(parseCSV(text)).map(t => ({ ...t, parse: !!t.when })));
    else prepareImport(`Texto: ${f.name}`, linesToTitles(text).map(title => ({ title, parse: true })));
  } catch (err) { logError(err.message, 'importar'); $('#ioInfo').textContent = 'No he podido leer ese archivo.'; }
});
// Se completan las tareas (categoría adivinada, fechas escritas…) y se enseñan antes de guardarlas
function prepareImport(label, raw) {
  let skipped = 0;
  const list = raw.filter(t => t.title).map(t => {
    let x = { ...t };
    if (x.parse) { const p = parseQuick(x.when ? `${x.title} ${x.when}` : x.title, cats); x = { ...x, title: p.title || x.title, date: p.date || x.date || '', time: p.time || x.time || '', endTime: p.endTime || '', repeat: p.repeat || '', days: p.days || [], every: p.every || 1, nth: p.nth || null, nthDay: p.nthDay ?? null, flag: x.flag || !!p.prio, tags: [...(x.tags || []), ...(p.tags || [])], cat: p.cat || '' }; if (x.repeat && !x.date) x.date = todayISO(); }
    const named = x.catName && cats.find(c => fold(c.name) === fold(x.catName) || c.id === fold(x.catName));
    return { id: x.id || uid(), title: x.title, kind: x.kind || '', minutes: Number(x.minutes) > 0 ? Number(x.minutes) : null, parentTitle: x.parentTitle || '', cat: named?.id || x.cat || guessCat(x.title) || '', date: x.date || '', time: x.date ? x.time || '' : '', endTime: x.date && x.time ? (x.endTime || hhmm(toMin(x.time) + 60)) : '',
      repeat: x.date ? x.repeat || '' : '', days: x.days || [], every: x.every || 1, nth: x.nth || null, nthDay: x.nthDay ?? null, until: x.until || '', loc: x.loc || '', notes: x.notes || '', flag: !!x.flag,
      tags: (x.tags || []).map(normTag).filter(Boolean), done: !!x.done, doneAt: x.done ? Date.now() : null, created: Date.now() };
  });
  // Partes ("Parte de" en el CSV): se cuelgan de su tarea, en el orden del archivo
  const order = {};
  list.forEach(t => { if (!t.parentTitle) return; const par = list.find(o => !o.parentTitle && fold(o.title) === fold(t.parentTitle));
    if (par) { t.parentId = par.id; t.order = order[par.id] = (order[par.id] ?? -1) + 1; } });
  list.forEach(t => { delete t.parentTitle; });
  // Si todo lo que llega es de una misma categoría, se ofrece cambiar las pendientes de esa categoría por lo nuevo
  const one = list.length && list.every(t => t.cat && t.cat === list[0].cat) ? list[0].cat : '';
  const old = one ? tasks.filter(t => !t.done && !t.parentId && t.cat === one) : [], oldIds = new Set(old.map(t => t.id));
  const same = (o, t) => o.id === t.id || (fold(o.title) === fold(t.title) && (o.date || '') === t.date && (o.time || '') === t.time);
  let kept = list.filter(t => { if (tasks.some(o => !oldIds.has(o.id) && same(o, t))) { skipped++; return false; } t._dup = old.some(o => same(o, t)); return true; });
  const keptIds = new Set(kept.map(t => t.id)); kept = kept.filter(t => !t.parentId || keptIds.has(t.parentId)); // sin su tarea, una parte no entra
  kept.forEach(alignStart);
  ioPending = { label, list: kept, skipped, replace: old.length ? { cat: one, list: old } : null, replaceOn: false }; renderIO();
}
// Lo que se importará: sin cambiar, lo que ya tienes no se repite; al cambiar, entra todo
const ioList = () => { const l = (ioPending?.list || []).filter(t => ioPending.replaceOn || !t._dup), ids = new Set(l.map(t => t.id)); return l.filter(t => !t.parentId || ids.has(t.parentId)); };
function doImport() {
  const l = ioList().map(({ _dup, ...t }) => t); if (!l.length) return;
  let snaps = null, tid = null; const moved = [];
  if (ioPending.replaceOn && ioPending.replace) {
    // Las partes ya hechas no se pierden: pasan a la tarea nueva del mismo nombre (si la hay)
    const twin = t => l.find(n => !n.parentId && fold(n.title) === fold(t.title));
    ioPending.replace.list.forEach(p => { const np = twin(p); if (!np) return;
      children(p.id).filter(c => c.done).forEach((c, i) => { moved.push([c, c.parentId, c.order]); c.parentId = np.id; c.order = -1000 + i; }); });
    if (moved.length) store.putMany(moved.map(m => m[0])).catch(writeFailed);
    const gone = ioPending.replace.list.flatMap(t => [t, ...children(t.id)]).filter((t, i, a) => a.indexOf(t) === i && tasks.includes(t));
    tasks = tasks.filter(x => !gone.includes(x)); gone.forEach(g => store.remove(g.id).catch(writeFailed));
    snaps = snapshot(gone); tid = toTrash('task', `${ioPending.replace.list.length} de ${catOf(ioPending.replace.cat).name} (cambiadas al importar)`, snaps);
  }
  tasks.push(...l); store.putMany(l).catch(writeFailed);
  const ids = new Set(l.map(t => t.id)); ioPending = null; closeSheets(); render();
  showToast(`${l.length} ${l.length === 1 ? 'tarea importada' : 'tareas importadas'}${snaps ? ` · ${snaps.length} a la papelera` : ''}`, () => { tasks = tasks.filter(t => !ids.has(t.id)); ids.forEach(id => store.remove(id).catch(writeFailed)); if (snaps) { restore(snaps); dropRow('trash', tid); } if (moved.length) { moved.forEach(([c, pid, o]) => { c.parentId = pid; c.order = o; }); store.putMany(moved.map(m => m[0])).catch(writeFailed); render(); } });
}
// --- CSV para Excel ---
function exportCSV(kind) {
  const d = todayISO(), yn = v => v ? 'Sí' : '';
  if (kind === 'tasks') {
    const rows = [['Título', 'Parte de', 'Fecha', 'Inicio', 'Fin', 'Categoría', 'Proyecto', 'Hecha', 'Hecha el', 'Bandera', 'Etiquetas', 'Repetición', 'Ubicación', 'Notas']];
    [...tasks].sort(sortTasks).forEach(t => { const par = t.parentId ? tasks.find(p => p.id === t.parentId) : null;
      rows.push([t.title, par?.title || '', t.date || '', t.time || '', t.endTime || '', catOf(t.cat).name, projects.find(p => p.id === t.project)?.name || '', yn(t.done), t.doneAt ? isoDate(new Date(t.doneAt)) : '', yn(t.flag), (t.tags || []).join(', '), t.repeat ? repeatLabel(t) : '', t.loc || '', t.notes || '']); });
    return saveFile(`mis-tareas-tareas-${d}.csv`, new Blob([toCSV(rows)], { type: 'text/csv' }));
  }
  if (kind === 'habits') {
    const y = d.slice(0, 4), rows = [['Hábito', 'Tipo', 'Cada cuánto', 'Racha', 'Récord', `Días cumplidos en ${y}`, 'Último día cumplido']];
    habits.forEach(h => { const ok = Object.entries(h.log).filter(([k, v]) => v === 1).map(([k]) => k).sort();
      rows.push([h.name, { build: 'Para hacer', quit: 'Para dejar', sleep: 'Sueño', routine: 'Rutina' }[h.kind], { daily: 'Cada día', weekly: 'Por semana', monthly: 'Por mes', yearly: 'Por año' }[h.freq] || '', habitStreak(h), habitBest(h), ok.filter(k => k.startsWith(y)).length, ok.pop() || '']); });
    return saveFile(`mis-tareas-habitos-${d}.csv`, new Blob([toCSV(rows)], { type: 'text/csv' }));
  }
  const rows = [['Tipo', 'Título', 'Autor o dirección', 'Año', 'Categoría', 'Estado', 'Nota', 'Empezado', 'Terminado', 'Páginas']];
  for (const k of ['books', 'movies']) [...shelf[k].items].sort((a, b) => bcmp(a.title, b.title)).forEach(b => rows.push([k === 'books' ? 'Libro' : 'Película', b.title, b.author, b.year || '', b.genre, SHELF[k].st[b.status], b.rating || '', b.started, b.finished, b.pages || '']));
  return saveFile(`mis-tareas-libros-y-peliculas-${d}.csv`, new Blob([toCSV(rows)], { type: 'text/csv' }));
}
// --- Imprimir la semana (o guardarla en PDF desde el menú de imprimir) ---
function printWeek() {
  const mon = mondayOf(calDate()), days = [...Array(7)].map((_, i) => addDays(mon, i));
  $('#printArea').innerHTML = `<h1>Semana del ${parseISO(days[0]).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} al ${parseISO(days[6]).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</h1>
    <div class="pweek">${days.map(d => { const x = calDayItems(() => true, d), items = [...x.timed.filter(i => !i.routine && !i.habit), ...x.allDay.map(i => ({ ...i, s: -1 }))].sort((a, b) => a.s - b.s);
      return `<section><h2>${cap(parseISO(d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }))}</h2>${items.map(i => `<p><span class="pbox">${i.done ? '✓' : ''}</span>${i.s >= 0 ? `<b>${hhmm(i.s)}</b> ` : ''}${esc(i.title)}${i.sub ? ` · <small>${esc(i.sub)}</small>` : ''}</p>`).join('') || '<p class="pfree">—</p>'}</section>`; }).join('')}</div>`;
  document.body.classList.add('printing');
  setTimeout(() => { try { window.print(); } catch { showToast('Este dispositivo no deja imprimir desde la app'); } }, 100);
}
addEventListener('afterprint', () => document.body.classList.remove('printing'));
$('#printArea').addEventListener('click', () => document.body.classList.remove('printing'));

// ---------- Resumen del mes ----------
let sumMonth = null;
function monthStats(ym) {
  const [y, m] = ym.split('-').map(Number), from = `${ym}-01`, to = `${ym}-${pad(dim(y, m - 1))}`, inM = d => d && d >= from && d <= to;
  const today = todayISO(), last = to < today ? to : today, nDays = Math.max(1, Math.round((parseISO(last) - parseISO(from)) / 864e5) + 1);
  const T = dayTypes(), act = Object.keys(T).filter(inM), avgT = act.length ? act.reduce((s, d) => s + T[d].size, 0) / act.length : 0;
  const doneT = tasks.filter(t => t.done && !children(t.id).length && inM(t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : '')));
  const byCat = {};
  tasks.forEach(t => {
    if (children(t.id).length) return;
    let mm = Object.entries(t.focusLog || {}).filter(([d]) => inM(d)).reduce((s, [, v]) => s + v, 0);
    const dd = t.done ? (t.ptsDay || (t.doneAt ? isoDate(new Date(t.doneAt)) : '')) : '';
    if (!mm && t.done && inM(dd)) mm = durationMin(t) || Number(t.minutes) || 0;
    if (!mm) return; const root = t.parentId ? tasks.find(p => p.id === t.parentId) || t : t; byCat[root.cat || ''] = (byCat[root.cat || ''] || 0) + mm;
  });
  const daily = habits.filter(h => h.kind === 'build' && h.freq === 'daily');
  const habPct = daily.length ? Math.round(daily.reduce((s, h) => s + Object.entries(h.log).filter(([d, v]) => v === 1 && inM(d)).length, 0) / (daily.length * nDays) * 100) : null;
  const habTop = daily.map(h => [h.name, Object.entries(h.log).filter(([d, v]) => v === 1 && inM(d)).length]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const read = shelf.books.items.filter(b => b.status === 'read' && inM(b.finished)), seen = shelf.movies.items.filter(b => b.status === 'read' && inM(b.finished));
  const moods = Object.entries(extra.mood).filter(([d, v]) => inM(d) && v.m).map(([, v]) => v.m);
  const journal = notes.filter(n => inM(n.journal) && !journalEmpty(n)).length;
  return { ym, label: cap(new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })), actDays: act.length, avgT: avgT.toLocaleString('es-ES', { maximumFractionDigits: 1 }), nDays, done: doneT.length, flagged: doneT.filter(t => t.flag).length,
    cats: Object.entries(byCat).sort((a, b) => b[1] - a[1]), mins: Object.values(byCat).reduce((s, v) => s + v, 0), habPct, habTop, read, seen,
    mood: null, journal: 0 };
}
function renderMonthSum() {
  const S = monthStats(sumMonth), maxC = Math.max(1, ...S.cats.map(c => c[1])), cur = todayISO().slice(0, 7);
  $('#monthBody').innerHTML = `<div class="sheet-head"><h3>Resumen del mes</h3><button type="button" class="btn ghost" data-ms="close">Cerrar</button></div>
    <div class="weeknav"><button class="iconbtn" data-ms="prev" aria-label="Mes anterior">‹</button><strong>${S.label}</strong><button class="iconbtn" data-ms="next" aria-label="Mes siguiente"${sumMonth >= cur ? ' disabled' : ''}>›</button></div>
    <div class="kpis"><div class="kpi"><b>${S.done}</b><span>tareas hechas</span></div><div class="kpi"><b>${S.actDays}</b><span>días con algo hecho</span></div><div class="kpi"><b>${S.avgT}</b><span>tipos al día</span></div></div>
    ${S.mins ? `<h4>Tiempo dedicado · ${fmtDur(S.mins)}</h4><div class="focusrows">${S.cats.slice(0, 6).map(([c, mm]) => `<div class="focusrow"><span>${esc(catOf(c).name)}</span><span>${fmtDur(mm)}</span><div class="bar"><i style="width:${mm / maxC * 100}%;background:${colorVar(catOf(c).color)}"></i></div></div>`).join('')}</div>` : ''}
    ${S.habPct !== null ? `<h4>Hábitos · ${S.habPct}% cumplidos</h4><p class="hint">${S.habTop.filter(x => x[1]).map(([n, k]) => `${esc(n)}: ${k} días`).join(' · ') || 'Este mes aún no has cumplido ninguno.'}</p>` : ''}
    ${S.read.length || S.seen.length ? `<h4>Libros y películas</h4><p class="hint">${[...S.read.map(b => '📚 ' + esc(b.title)), ...S.seen.map(b => '🎬 ' + esc(b.title))].join(' · ')}</p>` : ''}
    ${S.mood !== null ? `<p class="hint">Ánimo medio: ${MOODS[Math.round(S.mood) - 1]} ${MOOD_TXT[Math.round(S.mood) - 1].toLowerCase()}${S.journal ? ` · ${S.journal} ${S.journal === 1 ? 'día' : 'días'} en el diario` : ''}</p>` : S.journal ? `<p class="hint">${S.journal} días en el diario</p>` : ''}
    <button type="button" class="btn primary block" data-ms="image">🖼 Guardar como imagen</button>`;
}
function openMonthSum(ym) { const t = todayISO(); sumMonth = ym || (Number(t.slice(8)) <= 7 ? monthDate(t, -1, 1).slice(0, 7) : t.slice(0, 7)); renderMonthSum(); openSheet('#monthSheet'); lsSet('msum-' + monthDate(t, -1, 1).slice(0, 7), '1'); }
$('#monthBody').addEventListener('click', e => {
  const b = e.target.closest('[data-ms]'); if (!b) return;
  const a = b.dataset.ms;
  if (a === 'close') { closeSheets(); render(); return; }
  if (a === 'prev' || a === 'next') { sumMonth = monthDate(sumMonth + '-01', a === 'next' ? 1 : -1, 1).slice(0, 7); renderMonthSum(); return; }
  if (a === 'image') monthImage(monthStats(sumMonth));
});
function monthBannerHTML() {
  const t = todayISO(), prev = monthDate(t, -1, 1).slice(0, 7);
  if (Number(t.slice(8)) > 7) return '';
  try { if (localStorage.getItem('msum-' + prev) === '1') return ''; } catch {}
  return `<div class="banner"><span>📅 Ya está tu resumen de ${new Date(prev + '-01T12:00').toLocaleDateString('es-ES', { month: 'long' })}</span><button class="btn primary small" data-act="monthsum">Verlo</button></div>`;
}
// Imagen para guardar o compartir (dibujada a mano en un lienzo)
async function monthImage(S) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2747c9';
  const font = (w, s) => `${w} ${s}px -apple-system, "Segoe UI", system-ui, sans-serif`;
  g.fillStyle = '#f6f5f1'; g.fillRect(0, 0, W, H);
  g.fillStyle = acc; g.fillRect(0, 0, W, 200);
  g.fillStyle = '#fff'; g.font = font(600, 36); g.fillText('Mi resumen de', 70, 90); g.font = font(800, 68); g.fillText(S.label, 70, 165);
  const kpi = (x, v, l) => { g.fillStyle = '#fff'; roundRect(g, x, 240, 300, 170, 28); g.fill(); g.fillStyle = '#1b1e1c'; g.font = font(800, 64); g.fillText(v, x + 30, 330); g.fillStyle = '#66706a'; g.font = font(600, 28); g.fillText(l, x + 30, 380); };
  kpi(60, String(S.done), 'tareas hechas'); kpi(390, String(S.actDays), 'días con algo'); kpi(720, S.avgT, 'tipos al día');
  let y = 480;
  if (S.cats.length) {
    g.fillStyle = '#1b1e1c'; g.font = font(800, 38); g.fillText(`Tiempo dedicado · ${fmtDur(S.mins)}`, 60, y); y += 30;
    const max = Math.max(...S.cats.map(x => x[1]));
    S.cats.slice(0, 5).forEach(([cid, mm]) => { const cc = catOf(cid); y += 60; g.fillStyle = '#1b1e1c'; g.font = font(600, 30); g.fillText(cc.name, 60, y); g.fillStyle = '#66706a'; g.textAlign = 'right'; g.fillText(fmtDur(mm), W - 60, y); g.textAlign = 'left';
      g.fillStyle = '#e4e4de'; roundRect(g, 60, y + 14, W - 120, 16, 8); g.fill(); g.fillStyle = resolveColor(cc.color); roundRect(g, 60, y + 14, Math.max(16, (W - 120) * mm / max), 16, 8); g.fill(); y += 20; });
    y += 60;
  }
  const line = (t, s = 32, w = 600, col = '#1b1e1c') => { if (y > H - 120) return; g.fillStyle = col; g.font = font(w, s); y += wrapText(g, noEmoji(t), 60, y, W - 120, s * 1.3).length * s * 1.3 + 14; };
  if (S.habPct !== null) { line(`🔥 Hábitos: ${S.habPct}% cumplidos`, 36, 800); if (S.habTop.some(x => x[1])) line(S.habTop.filter(x => x[1]).map(([n, k]) => `${n}: ${k} días`).join(' · '), 28, 500, '#66706a'); }
  if (S.read.length) line(`📚 ${S.read.map(b => b.title).join(' · ')}`, 30);
  if (S.seen.length) line(`🎬 ${S.seen.map(b => b.title).join(' · ')}`, 30);
  g.fillStyle = '#9aa29c'; g.font = font(600, 26); g.fillText('Mis Tareas', 60, H - 50);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  saveFile(`resumen-${S.ym}.png`, blob);
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrapText(g, text, x, y, maxW, lh) { const words = String(text).split(' '), lines = []; let cur = ''; words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }); if (cur) lines.push(cur); lines.forEach((l, i) => g.fillText(l, x, y + i * lh)); return lines; }
const resolveColor = c => { const v = colorVar(c); if (!v.startsWith('var(')) return v; return getComputedStyle(document.documentElement).getPropertyValue(v.slice(4, -1)).trim() || '#888'; };

// ---------- Pintar ----------
const prioRank = { alta: 0, normal: 1, baja: 2 };
const sortTasks = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99').localeCompare(b.time || '99')
  || (b.flag ? 1 : 0) - (a.flag ? 1 : 0) || prioRank[a.prio || 'normal'] - prioRank[b.prio || 'normal'] || (a.created || 0) - (b.created || 0);
function inView(x, v) {
  const t = todayISO();
  if (v === 'hoy') return !x.done && x.date && x.date <= t;
  if (v === 'proximas') return !x.done && x.date && x.date > t;
  if (v === 'sinfecha') return !x.done && noDate(x) && !x.inbox && !x.someday && !isLoop(x);
  if (v === 'someday') return !x.done && !x.date && x.someday;
  return x.done;
}
// ---------- Filtros guardados ----------
function filterHit(f, t) {
  const today = todayISO();
  if (f.tags?.length && !f.tags.every(g => (t.tags || []).includes(g))) return false;
  if (f.cat && (t.cat || '') !== f.cat) return false;
  if ((f.flag || f.prio) && !(t.flag || t.prio === 'alta')) return false;
  if (f.loc && !t.loc) return false;
  if (f.proj && t.project !== f.proj) return false;
  if (f.when === 'hoy' && !(t.date && t.date <= today)) return false;
  if (f.when === 'semana' && !(t.date && t.date <= addDays(today, 7))) return false;
  if (f.when === 'atrasadas' && !(t.date && t.date < today)) return false;
  if (f.when === 'confecha' && !t.date) return false;
  if (f.when === 'sinfecha' && !noDate(t)) return false;
  return true;
}
const filterMatch = (f, t) => filterHit(f, t) && !t.done;
function renderFilterSheet() {
  $('#fCat').innerHTML = '<option value="">Cualquiera</option>' + cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('#fProj').innerHTML = projOptions('').replace('Sin proyecto', 'Cualquiera');
  const whenTxt = { todo: '', hoy: 'hoy', semana: '7 días', sinfecha: 'sin fecha', atrasadas: 'atrasadas', confecha: 'con fecha' };
  $('#filterList').innerHTML = extra.filters.length ? extra.filters.map(f => `<div class="rwrow"><div><div class="n">☰ ${esc(f.name)}</div><div class="c">${[...(f.tags || []).map(t => '@' + t), f.cat ? catOf(f.cat).name : '', f.flag || f.prio ? '🚩' : '', f.loc ? '📍' : '', f.proj ? '📁 ' + (projects.find(p => p.id === f.proj)?.name || '') : '', whenTxt[f.when] || ''].filter(Boolean).map(esc).join(' · ') || 'todo'} · ${tasks.filter(t => filterMatch(f, t)).length} tareas</div></div>
    <button type="button" class="btn small" data-fl="use" data-id="${f.id}">Ver</button><button type="button" class="x" data-fl="del" data-id="${f.id}" aria-label="Borrar filtro">✕</button></div>`).join('') : '<p class="hint">Aún no tienes filtros.</p>';
}
$('#filterForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#fName').value.trim(); if (!name) { $('#fName').focus(); return; }
  extra.filters.push({ id: 'f' + uid(), name, tags: [], cat: $('#fCat').value, flag: $('#fFlag').checked, loc: false, proj: $('#fProj').value, when: $('#fWhen').value });
  store.saveExtra('filters').catch(writeFailed); $('#filterForm').reset(); renderFilterSheet(); render();
});
$('#filterList').addEventListener('click', e => {
  const b = e.target.closest('[data-fl]'); if (!b) return;
  if (b.dataset.fl === 'del') { extra.filters = extra.filters.filter(f => f.id !== b.dataset.id); store.saveExtra('filters').catch(writeFailed); renderFilterSheet(); render(); return; }
  closeSheets(); activeFilter = null; view = 'sinfecha'; listSel = 'f:' + b.dataset.id; $('#scroller').scrollTop = 0; render();
});
$('#openFilters')?.addEventListener('click', () => { renderFilterSheet(); openSheet('#filterSheet'); });
// ---------- Bandeja rápida: apuntar en dos segundos y organizarlo luego ----------
const doneInView = (x, v) => x.done && (v === 'hoy' ? x.doneAt && isoDate(new Date(x.doneAt)) === todayISO() : v === 'sinfecha' ? noDate(x) : v === 'hechas');
const currentStreak = t => (t.date && t.date < todayISO()) ? 0 : (t.streak || 0);
// Plan de una tarea con partes: cuenta atrás hasta su fecha y si vas al día
function planHTML(x, pr) {
  const today = todayISO(), bits = [];
  if (x.date && x.date >= today) {
    const n = Math.round((parseISO(x.date) - parseISO(today)) / 864e5);
    bits.push(n === 0 ? '📅 es hoy' : n === 1 ? '📅 mañana' : `📅 faltan ${n} días`);
  }
  const due = children(x.id).filter(c => c.date && c.date < today).length; // partes que ya tocaban
  const behind = due - pr.done;
  if (behind > 0) bits.push(`<b class="late">vas ${behind} por detrás</b>`);
  else if (due && pr.done >= due) bits.push('al día');
  return bits.length ? `<span>${bits.join(' · ')}</span>` : '';
}
function taskHTML(x, o = {}) {
  const cat = catOf(x.cat), c = taskColor(x), late = isLate(x);
  const showDate = x.date && (view === 'hechas' || late || query || (view === 'sinfecha') || (x.parentId && view !== 'semana' && view !== 'hoy'));
  // o.sub: una parte debajo de su tarea (se ve como una tarea más, solo con su nombre); o.kids: la tarea que las tiene, con su flecha
  const parent = x.parentId && !o.sub ? tasks.find(p => p.id === x.parentId) : null;
  const pr = progressOf(x.id), ppr = parent ? progressOf(parent.id) : null;
  const pct = o => o.total ? Math.round(o.done / o.total * 100) : 0;
  const proj = x.project && view !== 'sinfecha' ? projects.find(p => p.id === x.project) : null, age = ageOn(x, x.date);
  const meta = [
    cats.some(k => k.id === x.cat) ? `<span class="catn" title="${esc(cat.name)}"><span class="dot" style="background:${c}"></span></span>` : '',
    x.flag ? '<span class="flag" title="Con bandera">🚩</span>' : '',
    x.status === 'doing' && !x.done ? '<span class="doing">▶ Haciendo</span>' : '',
    age ? `<span>🎂 ${age}</span>` : '',
    x.time ? `<span>${x.time}${x.endTime ? '–' + x.endTime : ''}</span>` : '',
    showDate ? `<span class="${late ? 'late' : ''}">${friendlyDate(x.date)}</span>` : '',
    x.repeat ? `<span>↻ ${repeatLabel(x)}${x.until ? ' hasta ' + friendlyDate(x.until).toLowerCase() : ''}</span>` : '',
    x.repeat && !x.done && currentStreak(x) >= 2 ? `<span class="streak">🔥 ${currentStreak(x)}</span>` : '',
    pr.total && o.kids ? `<span class="kidsn">${pr.done}/${pr.total}</span>` : pr.total ? `<span class="prog"><span class="pbar"><i style="width:${pct(pr)}%"></i></span>${pr.done}/${pr.total} · ${pct(pr)}%</span>` : '',
    pr.total && !x.done && !o.kids ? planHTML(x, pr) : '',
    parent ? `<span class="prog"><span class="pbar"><i style="width:${pct(ppr)}%"></i></span>${ppr.done}/${ppr.total} · ${pct(ppr)}%</span>` : '',
    !x.time && x.minutes && !x.done ? `<span>⏱ ${fmtMin(x.minutes)}</span>` : '',
    x.focus ? `<span>⏱ ${fmtDur(x.focus)}</span>` : '',
    proj ? `<span class="projchip">📁 ${esc(proj.name)}</span>` : '',
    (x.photos || []).length ? `<span>🖼 ${x.photos.length}</span>` : '',
    (x.links || []).length ? `<span>🔗 ${x.links.length}</span>` : '',
  ].join('');
  return `<li class="task ${x.done ? 'done' : ''}${o.sub ? ' nsub' : ''}${o.kids ? ' haskids' : ''}" data-id="${x.id}" style="--c:${c}">
    <div class="swipe-bg" aria-hidden="true">
      <span class="l"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>${x.done ? 'Pendiente' : 'Hecha'}</span>
      <span class="r">Borrar<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></span>
    </div>
    <div class="row">
      <button class="check" data-act="toggle" data-id="${x.id}" aria-label="${x.done ? 'Marcar como pendiente' : 'Completar'}: ${esc(x.title)}">${TICK('var(--surface)')}</button>
      <div class="body" data-act="details" data-id="${x.id}"><div class="t">${parent ? `${esc(parent.title)}<small class="tsub">${esc(x.title)}</small>` : esc(x.title)}</div><div class="meta">${meta}</div>${x.notes ? `<div class="notes">${esc(x.notes)}</div>` : ''}</div>
      ${o.kids ? `<button class="kchev${o.kids.open ? ' open' : ''}" data-act="gopen" data-key="${o.kids.key}" aria-label="${o.kids.open ? 'Ocultar' : 'Ver'} sus ${pr.total} partes" aria-expanded="${o.kids.open}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}${rowActs(x.id, x.title)}
    </div></li>`;
}
// Como en Recordatorios: la tarea con su flecha y, desplegada, sus partes debajo como tareas normales
function nestHTML(x, own) {
  const key = 'lp' + x.id, open = openGroups.has(key);
  return taskHTML(x, { kids: { key, open } }) + (open ? own.map(m => taskHTML(m, { sub: true })).join('') : '');
}
const groupedOrFlat = list => {
  const dated = list.filter(x => x.date), undated = list.filter(x => !x.date);
  return (dated.length ? groupedHTML(dated) : '') + (undated.length ? `<h2 class="group"><span>Sin fecha</span><span>${undated.length}</span></h2><ul class="list">${listItemsHTML(undated)}</ul>` : '');
};
const EMPTY = {
  someday: ['Nada para algún día', 'Guarda aquí ideas y cosas sin prisa: al crear una tarea, pulsa “Sin fecha” y luego “Algún día”.'],
  hoy: ['Nada pendiente para hoy', 'Pulsa + para apuntar algo.'],
  proximas: ['Nada programado', 'Escribe “mañana” o una fecha al crear una tarea.'],
  sinfecha: ['No hay tareas sin fecha', 'Úsalo para ideas y cosas sin día fijo.'],
  hechas: ['', ''],
};
const groupedHTML = list => {
  const t = todayISO(), groups = new Map();
  const gname = x => x.date < t ? 'Atrasadas' : x.date === t && x.tonight ? 'Esta noche' : friendlyDate(x.date);
  // "Esta noche" va después de lo de hoy
  [...list].sort((a, b) => (gname(a) === 'Esta noche') - (gname(b) === 'Esta noche')).forEach(x => { const g = gname(x); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); });
  return [...groups].map(([g, items]) => `<h2 class="group ${g === 'Atrasadas' ? 'late' : ''}"><span>${g}</span><span>${items.length}</span></h2>`
    + (g === 'Atrasadas' ? `<div class="latebar"><button class="chip" data-act="mvlate" data-to="hoy">Todas a hoy</button><button class="chip" data-act="mvlate" data-to="manana">A mañana</button><button class="chip" data-act="mvlate" data-to="none">Sin fecha</button></div>` : '')
    + `<ul class="list">${listItemsHTML(items)}</ul>`).join('');
};
// ---------- Replanificar ----------
const targetDate = to => to === 'hoy' ? todayISO() : to === 'manana' ? addDays(todayISO(), 1) : to === 'lunes' ? addDays(mondayOf(todayISO()), 7) : '';
function moveTasks(list, to) {
  if (!list.length) return;
  const snaps = snapshot(list), d = targetDate(to);
  list.forEach(t => { t.date = d; if (!d) { t.time = ''; t.endTime = ''; t.repeat = ''; } });
  store.putMany(list).catch(writeFailed);
  const where = to === 'hoy' ? 'a hoy' : to === 'manana' ? 'a mañana' : to === 'lunes' ? 'al lunes' : 'a sin fecha';
  showToast(`${list.length === 1 ? `“${list[0].title}” movida` : `${list.length} tareas movidas`} ${where}`, () => restore(snaps));
  render(); if (!$('#reviewSheet').hidden) renderReview();
}
const lateTasks = () => tasks.filter(isLate).sort(sortTasks);
const byCatNow = x => catFilter === null || (x.cat || '') === catFilter;
// Repaso de la semana: cómo ha ido, qué quedó pendiente y qué viene
function renderReview() {
  const today = todayISO(), mon = mondayOf(today), week = [...Array(7)].map((_, i) => addDays(mon, i));
  const T = dayTypes(), act = week.filter(d => T[d]).length;
  const done = tasks.filter(t => t.done && t.doneAt && isoDate(new Date(t.doneAt)) >= mon).length;
  const p = buildProgress(); const past = week.filter(d => d <= today && p.tot[d]?.due);
  const avg = past.length ? Math.round(past.reduce((s, d) => s + Math.min(1, p.tot[d].done / p.tot[d].due), 0) / past.length * 100) : 0;
  const late = lateTasks();
  const nextMon = addDays(mon, 7), next = [...Array(7)].map((_, i) => addDays(nextMon, i));
  const ghosts = {};
  tasks.filter(t => t.repeat && !t.done && t.date).forEach(t => { let d = t.date, n = 0; while (n++ < 400) { d = stepDate(t, d); if (d > next[6] || (t.until && d > t.until)) break; if (d >= nextMon) ghosts[d] = (ghosts[d] || 0) + 1; } });
  const exams = tasks.filter(t => !t.done && t.date && t.date >= today && t.date <= next[6] && (t.flag || t.prio === 'alta' || children(t.id).length));
  $('#reviewBody').innerHTML = `<div class="sheet-head"><h3>Repaso de la semana</h3><button type="button" class="btn ghost" data-close-review>Cerrar</button></div>
    <div class="kpis"><div class="kpi"><b>${act}</b><span>días con algo hecho</span></div><div class="kpi"><b>${done}</b><span>tareas hechas</span></div><div class="kpi"><b>${avg}%</b><span>de lo que tocaba</span></div></div>
    <h4>Pendiente (${late.length})</h4>
    ${late.length ? `<div class="latebar"><button class="chip" data-rv="all" data-to="manana">Todas a mañana</button><button class="chip" data-rv="all" data-to="lunes">Todas al lunes</button></div>
      <div class="sublist">${late.map(t => `<div class="revrow"><div class="n">${esc(t.title)}</div><div class="m">${esc(catOf(t.cat).name)} · era ${friendlyDate(t.date).toLowerCase()}</div>
        <div class="chips">${[['hoy', 'Hoy'], ['manana', 'Mañana'], ['lunes', 'Lunes'], ['none', 'Sin fecha']].map(([v, l]) => `<button class="chip" data-rv="one" data-id="${t.id}" data-to="${v}">${l}</button>`).join('')}</div></div>`).join('')}</div>`
      : '<p class="hint">Nada atrasado. ¡Bien!</p>'}
    <h4>La semana que viene</h4>
    <div class="nextweek">${next.map(d => { const n = tasks.filter(t => !t.done && t.date === d).length + (ghosts[d] || 0); return `<div><span>${DAY_LETTER[parseISO(d).getDay()]} ${parseISO(d).getDate()}</span><b>${n}</b></div>`; }).join('')}</div>
    ${exams.length ? `<div class="sublist">${exams.map(t => `<div class="revrow"><div class="n">${esc(t.title)}</div><div class="m">${friendlyDate(t.date)}${children(t.id).length ? ` · ${progressOf(t.id).done}/${progressOf(t.id).total} partes` : ''}</div></div>`).join('')}</div>` : ''}`;
  $('#reviewBody [data-close-review]').addEventListener('click', () => closeSheets());
}
$('#reviewBody').addEventListener('click', e => {
  const b = e.target.closest('[data-rv]'); if (!b) return;
  moveTasks(b.dataset.rv === 'all' ? lateTasks() : tasks.filter(t => t.id === b.dataset.id), b.dataset.to);
});
function openReview() { renderReview(); openSheet('#reviewSheet'); try { localStorage.setItem('review-' + mondayOf(todayISO()), '1'); } catch {} render(); }
// Los domingos (y lunes si no se hizo) Hoy te recuerda hacer el repaso
function reviewBannerHTML() {
  const wd = new Date().getDay(); if (wd !== 0) return '';
  let seen = false; try { seen = localStorage.getItem('review-' + mondayOf(todayISO())) === '1'; } catch {}
  return seen ? '' : `<div class="banner"><span>Es domingo: repasa tu semana y planea la siguiente</span><button class="btn primary small" data-act="review">Repasar</button></div>`;
}
function render() {
  subjCache = null;
  renderMain(); fitSleepCharts(); if (!$('#detailSheet').hidden) renderDetails();
}
// Junto al título, en la misma línea: el día y lo que queda
function subTitle() {
  if (query || activeFilter) return '';
  const d = parseISO(todayISO()), day = `${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()].toLowerCase()}`;
  if (view === 'hoy') { const x = hoyItems(false), n = hoyPending(x); return `${day}${n ? ` · ${n} por hacer` : x.items.some(i => i.done) || x.extras.length ? ' · todo hecho' : ''}`; }
  if (view === 'semana') return day;
  if (view === 'habitos') { const due = habits.filter(h => habitDue(h, todayISO()) && applies(h, todayISO())); return due.length ? `${due.filter(habitDoneToday).length} de ${due.length} hoy` : ''; }
  return '';
}
function renderMain() {
  document.body.dataset.view = view; applySimple();
  $('#viewTitle').textContent = query ? 'Buscar' : VIEWS[view];
  const catPlace = query || !(view === 'habitos' || view === 'hoy' || view === 'hechas' || (view === 'sinfecha' && (!listSel || listSel === 'compra')));
  $('#catBtn').hidden = !catPlace; $('#catBtn').classList.toggle('on', catFilter !== null); $('#catBtn').setAttribute('aria-pressed', catBarOpen || catFilter !== null);
  $('#filters').hidden = !catPlace || !(catBarOpen || catFilter !== null);
  if (view !== 'hoy') hoyEdit = false;
  $('#todayLabel').textContent = loaded ? subTitle() : '';
  $('#fabText').textContent = view === 'habitos' && !query ? 'Nuevo hábito' : view === 'notas' && !query ? 'Nueva nota' : 'Añadir: mañana a las 8 correr';
  $('#fab').setAttribute('aria-label', view === 'habitos' && !query ? 'Nuevo hábito' : view === 'notas' && !query ? 'Nueva nota' : 'Nueva tarea');
  if (innerWidth >= 820) $('#miniCal').innerHTML = miniCalHTML();
  wxRefresh();
  // En Progreso no se filtra por categoría: siempre lo cuenta todo
  const byCat = x => catFilter === null || (view === 'hechas' && !query) || (x.cat || '') === catFilter;
  document.querySelectorAll('#tabs button').forEach(b => {
    const v = b.dataset.view; b.setAttribute('aria-selected', !query && v === view);
    const badge = b.querySelector('.badge'), n = v === 'hoy' && view !== 'hoy' ? hoyPending(hoyItems(false)) : 0;
    badge.hidden = !n; badge.textContent = n;
  });
  const hasOrphans = tasks.some(t => !cats.some(c => c.id === t.cat));
  $('#filters').innerHTML = `<button class="chip" data-filter="*" aria-pressed="${catFilter === null}">Todas</button>` +
    cats.map(c => `<button class="chip" data-filter="${esc(c.id)}" aria-pressed="${catFilter === c.id}"><span class="dot" style="background:${colorVar(c.color)}"></span>${esc(c.name)}</button>`).join('') +
    (hasOrphans ? `<button class="chip" data-filter="" aria-pressed="${catFilter === ''}">Sin categoría</button>` : '') +
    `<button class="chip edit" data-filter="edit">Editar</button>`;
  const af = activeFilter ? extra.filters.find(f => f.id === activeFilter) : null;
  if (!af) activeFilter = null;
  if (af && !query) $('#viewTitle').textContent = '☰ ' + af.name;
  $('#showDoneBtn').hidden = true; $('#clearDone').hidden = true;
  if (!loaded) { $('#list').innerHTML = `<div class="empty"><strong>Cargando tus tareas…</strong></div>`; $('#stats').textContent = ''; return; }

  let html = '', count = 0, doneCount = 0;
  if (query) {
    const list = tasks.filter(x => byCat(x) && matches(x, query)).sort((a, b) => (a.done - b.done) || sortTasks(a, b)), rest = searchAllHTML(query);
    count = list.length;
    html = list.length || rest ? (list.length ? `<h2 class="group"><span>Tareas</span><span>${list.length}</span></h2><ul class="list">${list.map(taskHTML).join('')}</ul>` : '') + rest
      : `<div class="empty"><strong>Nada con “${esc(query)}”</strong><span>Busco en tareas, notas, proyectos, libros, películas, la compra y los hábitos. Escribe @etiqueta para las etiquetas.</span></div>`;
  } else if (af) {
    const list = tasks.filter(x => filterMatch(af, x)).sort(sortTasks);
    count = list.length;
    html = `<div class="chips" style="margin:0 0 8px"><button class="chip" data-act="unfilter">✕ Quitar filtro</button></div>` + (list.length ? groupedOrFlat(list) : '<div class="empty"><strong>Nada con este filtro</strong></div>');
  } else if (view === 'hoy') {
    html = hoyHTML(); count = 0;
  } else if (view === 'semana') {
    html = calendarHTML(byCat); count = 0;
    doneCount = tasks.filter(t => t.done && t.date === (calSel || todayISO())).length;
  } else if (view === 'habitos') {
    html = habitsViewHTML();
  } else if (view === 'sinfecha') {
    if (!listSel) html = listasHubHTML(byCat);
    else { const r = listViewHTML(byCat); html = r.html; count = r.count; doneCount = r.doneCount; }
    $('#viewTitle').textContent = listTitle(listSel);
  } else if (view === 'notas') {
    html = notesViewHTML();
  } else {
    const v = view === 'semana' ? 'proximas' : view === 'sinfecha' && sinfechaMode === 'someday' ? 'someday' : view;
    if (view === 'sinfecha') { const ns = tasks.filter(x => byCat(x) && inView(x, 'someday')).length;
      html += `<div class="chips" style="margin:0 0 8px"><button class="chip" data-act="sfmode" data-m="sinfecha" aria-pressed="${sinfechaMode === 'sinfecha'}">Sin fecha</button><button class="chip" data-act="sfmode" data-m="someday" aria-pressed="${sinfechaMode === 'someday'}">💭 Algún día${ns ? ' · ' + ns : ''}</button></div>`; }
    const list = tasks.filter(x => byCat(x) && inView(x, v) && v !== 'hechas').sort(sortTasks);
    const done = tasks.filter(x => byCat(x) && doneInView(x, v)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    count = list.length; doneCount = v === 'proximas' ? 0 : done.length;
    if (v === 'hechas' && !hasProgress()) html += `<div class="empty"><strong>Aquí verás tu progreso</strong><span>Cuando completes tareas y hábitos aparecerán tus semanas, tus meses y tus rachas. Mientras, puedes ponerte metas para el año.</span></div><div class="pcard">${wrapHTML()}</div><div class="pcard">${goalsHTML()}</div>`;
    else if (v === 'hechas') html += progresoHTML() + `<button class="hableft" data-act="monthsum"><span>📅</span><span><b>Resumen del mes</b><small>Tareas, tiempo, hábitos, libros… y como imagen</small></span><span class="go">›</span></button>`;
    if (v !== 'hechas') {
      if (!list.length) { const [h, p] = EMPTY[v]; html += `<div class="empty"><strong>${h}</strong><span>${p}</span></div>`; }
      else html += v === 'sinfecha' || v === 'someday' ? `<ul class="list">${listItemsHTML(list)}</ul>` : groupedHTML(list);
    }
    if (showDone && done.length) html += `<h2 class="group"><span>${v === 'hoy' ? 'Hechas hoy' : 'Hechas'}</span><span>${done.length}</span></h2><ul class="list">${done.map(taskHTML).join('')}</ul>`;
    $('#clearDone').hidden = !(v === 'hechas' && showDone && done.length);
  }
  // Si estabas escribiendo en la bandeja, no se pierde lo escrito al refrescar
  const ae = document.activeElement, keep = ['quickInput', 'listAddText', 'noteSearch', 'folderInput'].includes(ae?.id) ? { id: ae.id, v: ae.value, s: ae.selectionStart } : null;
  $('#list').innerHTML = html;
  if (keep) { const el = $('#' + keep.id); if (el) { el.value = keep.v; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch {} } }
  hydrateImgs($('#list'));
  if (doneCount && !query && view !== 'habitos') {
    $('#showDoneBtn').hidden = false;
    $('#showDoneBtn').textContent = showDone ? 'Ocultar las hechas' : `Ver las hechas (${doneCount})`;
  }
  const pending = tasks.filter(x => !x.done).length;
  const doneToday = tasks.filter(x => x.done && x.doneAt && isoDate(new Date(x.doneAt)) === todayISO()).length;
  $('#stats').hidden = true; $('#stats').textContent = view === 'habitos' || view === 'hoy' || view === 'notas' || (view === 'sinfecha' && (!listSel || listSel === 'compra')) ? '' : `${pending} pendiente${pending === 1 ? '' : 's'} · ${doneToday} hecha${doneToday === 1 ? '' : 's'} hoy`;
  let tipSeen = lsGet('tip-swipe') === '1';
  if (!tipSeen && count && view !== 'habitos' && view !== 'notas') { const f = Number(lsGet('tip-first')) || 0; if (!f) lsSet('tip-first', String(Date.now())); else if (Date.now() - f > 864e5) { lsSet('tip-swipe', '1'); tipSeen = true; } }
  $('#tip').hidden = tipSeen || !count || view === 'habitos' || view === 'notas';
  if (!clearArmed) $('#clearDone').textContent = 'Borrar las hechas';
  publishSummary(); autoGcal(); applySalud();
}
$('#showDoneBtn').addEventListener('click', () => { showDone = !showDone; render(); });
// Las horas del registro de sueño se ven en el botón al elegirlas
$('#list').addEventListener('change', e => { if (e.target.dataset.hcount) { setCount(e.target.dataset.hcount, Number(e.target.value) || 0); return; } if (e.target.dataset.sl) e.target.previousElementSibling.textContent = e.target.value || '—'; });
$('#list').addEventListener('click', e => {
  if (suppressClick) return;
  const el = e.target.closest('[data-act]'); if (!el) return;
  const { act, id } = el.dataset;
  if (act === 'toggle' || act === 'tltoggle') toggle(id);
  else if (act === 'gtoggle') toggleMany(idsOf(el.dataset.ids));
  else if (act === 'gopen') { const k = el.dataset.key; openGroups.has(k) ? openGroups.delete(k) : openGroups.add(k); const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y; }
  else if (act === 'details') openDetails(id);
  else if (act === 'tedit') openForm(id);
  else if (act === 'tmenu') openCtx(id);
  else if (act === 'rall') toggleRoutineAll(id);
  else if (act === 'rdetails') openRoutineDetails(id);
  else if (act === 'hoyedit') { hoyEdit = true; $('#scroller').scrollTop = 0; render(); }
  else if (act === 'hoysave') { hoyEdit = false; $('#scroller').scrollTop = 0; render(); }
  else if (act === 'pmonth') { progYM = el.dataset.ym; selectedDay = null; const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y; $('#list .pcard[data-pc=semanas]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  else if (act === 'pyear') { const ym = progYM || todayISO().slice(0, 7), y = Number(ym.slice(0, 4)) + Number(el.dataset.d), now = todayISO().slice(0, 7); progYM = `${y}-12` > now && y === Number(now.slice(0, 4)) ? now : `${y}-${y < Number(now.slice(0, 4)) ? '12' : ym.slice(5)}`; selectedDay = null; render(); }
  else if (act === 'shelf') { const k = el.dataset.k; shelf[k].open = null; shelf[k].adding = false; renderShelf(k); openSheet(SHELF[k].sheet); autoCovers(k); }
  else if (act === 'gapadd') { const a = Number(el.dataset.s), z = Number(el.dataset.e); openForm(null, { date: todayISO(), time: hhmm(a), end: hhmm(Math.min(a + 60, z)) }); }
  else if (act === 'unfilter') { activeFilter = null; render(); }
  else if (act === 'mood') setMood(el.dataset.k, Number(el.dataset.v));
  else if (act === 'sfmode') { sinfechaMode = el.dataset.m; render(); }
  else if (act === 'mprev' || act === 'mnext') { monthOffset += act === 'mnext' ? 1 : -1; calSel = null; render(); }
  else if (act === 'calday') { calSel = el.dataset.d; calMode = 'dia'; syncMonth(); $('#scroller').scrollTop = 0; render(); }
  else if (act === 'someday') { const t = tasks.find(x => x.id === id); if (t) { const s = snapshot([t]); t.someday = true; t.date = ''; store.put(t).catch(writeFailed); showToast(`“${t.title}” → Algún día`, () => restore(s)); render(); } }
  else if (act === 'hok') tapHabit(id);
  else if (act === 'hbad') setHabit(id, -1);
  else if (act === 'hedit') openHabit(id);
  else if (act === 'hnew') openHabit(null);
  else if (act === 'hseed') seedHabits();
  else if (act === 'rstep') toggleStep(id, el.dataset.step);
  else if (act === 'stepedit') openStep(id, el.dataset.step);
  else if (act === 'stepmenu') openStepCtx(id, el.dataset.step);
  else if (act === 'backup') exportBackup();
  else if (act === 'hsleep') { const h = { id: 'h' + uid(), ...cleanHabit({ ...SLEEP_DEFAULT, order: Date.now() }) }; habits.push(h); store.putHabit(h).catch(writeFailed); render(); }
  else if (act === 'slsave') { const box = el.closest('.sleeplog'); saveSleep(id, box.querySelector('[data-sl=bed]').value, box.querySelector('[data-sl=wake]').value); }
  else if (act === 'slclear') clearSleep(id);
  else if (act === 'sledit') { sleepEdit = sleepEdit === id ? null : id; render(); }
  else if (act === 'moodedit') { moodEdit = !moodEdit; render(); }
  else if (act === 'moodday') { moodSel = moodSel === el.dataset.d ? null : el.dataset.d; render(); }
  else if (act === 'areasedit') { areasEdit = !areasEdit; render(); }
  else if (act === 'mvlate') moveTasks(lateTasks().filter(t => (view === 'hoy' || byCatNow(t)) && !children(t.id).length), el.dataset.to);
  else if (act === 'horder') { habOrdering = !habOrdering; render(); }
  else if (act === 'hmove') moveHabit(id, Number(el.dataset.dir));
  else if (act === 'hnew') openHabit(null);
  else if (act === 'habdone') { try { localStorage.setItem('hab-done', localStorage.getItem('hab-done') === '0' ? '1' : '0'); } catch {} render(); }
  else if (act === 'calmode') { calMode = el.dataset.m; try { localStorage.setItem('cal-mode', calMode); } catch {} if (calMode === 'mes') syncMonth(); render(); }
  else if (act === 'caltoday') { calSel = null; monthOffset = 0; render(); }
  else if (act === 'calgrp') { const k = el.dataset.k; calGroups.has(k) ? calGroups.delete(k) : calGroups.add(k); const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y; }
  else if (act === 'calall') { lsSet('cal-allday', lsGet('cal-allday') === '1' ? '0' : '1'); const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y; }
  else if (act === 'calprev' || act === 'calnext') calNav(act === 'calnext' ? 1 : -1);
  else if (act === 'calgo') { calSel = el.dataset.d; calMode = 'dia'; syncMonth(); $('#scroller').scrollTop = 0; render(); }
  else if (act === 'calmonth') { calSel = el.dataset.d; calMode = 'mes'; syncMonth(); $('#scroller').scrollTop = 0; render(); }
  else if (act === 'gohabits') { view = 'habitos'; $('#scroller').scrollTop = 0; render(); }
  else if (act === 'move') { const t = tasks.find(x => x.id === id); if (t) moveTasks([t], el.dataset.to); }
  else if (act === 'review') openReview();
  else if (act === 'timer') openTimer(id);
  else if (act === 'yday') { selectedDay = selectedDay === el.dataset.d ? null : el.dataset.d; const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y; }
  else if (act === 'edit') openDetails(id);
  else if (act === 'lsel') { if (query || view !== 'sinfecha') { query = ''; $('#searchInput').value = ''; $('#searchBar').hidden = true; $('#searchBtn').setAttribute('aria-pressed', 'false'); view = 'sinfecha'; } listSel = el.dataset.k; showDone = false; $('#scroller').scrollTop = 0; render(); }
  else if (act === 'loopnew') newLoop();
  else if (act === 'studynew') openForm(null, { cat: studyCat()?.id || '' });
  else if (act === 'lback') { listSel = listSel?.startsWith('p:') ? 'proyectos' : /^[ft]:/.test(listSel || '') ? 'mias' : null; showDone = false; $('#scroller').scrollTop = 0; render(); }
  else if (act === 'pnew') openProject(null);
  else if (act === 'pedit') openProject(id);
  else if (act === 'pnote') openNote(null, { project: id });
  else if (act === 'fnew') { renderFilterSheet(); openSheet('#filterSheet'); setTimeout(() => $('#fName').focus(), 80); }
  else if (act === 'tag') searchTag(el.dataset.t);
  else if (act === 'shoptoggle') { const s = shop.find(x => x.id === id); if (s) { saveRow('shop', { ...s, done: !s.done }); navigator.vibrate?.(8); render(); } }
  else if (act === 'shopedit') { shopEdit = shopEdit === id ? null : id; render(); }
  else if (act === 'shopsec') { const s = shop.find(x => x.id === id); if (s) { saveRow('shop', { ...s, sec: el.dataset.sec }); extra.prefs = { ...extra.prefs, shopMap: { ...(extra.prefs.shopMap || {}), [shopKey(s.name)]: el.dataset.sec } }; store.saveExtra('prefs').catch(writeFailed); shopEdit = null; render(); } }
  else if (act === 'shopsecs') { shopSecsEdit = !shopSecsEdit; render(); }
  else if (act === 'secmove') { const l = [...shopSecs()], i = l.findIndex(x => x[0] === el.dataset.k), j = i + Number(el.dataset.d); if (i >= 0 && j >= 0 && j < l.length) { [l[i], l[j]] = [l[j], l[i]]; saveShopSecs(l); } }
  else if (act === 'secdel') { const l = shopSecs(), x = l.find(y => y[0] === el.dataset.k); if (x && l.length > 1) { const prev = extra.prefs.shopSecs; saveShopSecs(l.filter(y => y !== x)); showToast(`Apartado quitado: ${x[1]}. Lo que había pasa a ${shopSecs().find(y => y[0] === shopFallback())[1]}`, () => saveShopSecs(prev || l)); } }
  else if (act === 'secreset') { const prev = extra.prefs.shopSecs; extra.prefs = { ...extra.prefs }; delete extra.prefs.shopSecs; store.saveExtra('prefs').catch(writeFailed); render(); if (prev) showToast('Apartados de siempre', () => saveShopSecs(prev)); }
  else if (act === 'shopdel') { const s = shop.find(x => x.id === id); if (s) { dropRow('shop', id); shopEdit = null; showToast(`Quitado: ${s.name}`, () => saveRow('shop', s)); render(); } }
  else if (act === 'shopclear') { const gone = shop.filter(s => s.done); gone.forEach(s => dropRow('shop', s.id)); showToast(`Carro vaciado (${gone.length})`, () => gone.forEach(s => saveRow('shop', s))); render(); }
  else if (act === 'nfolder') { noteFolder = el.dataset.v; folderAdding = false; render(); }
  else if (act === 'nnewfolder') { folderAdding = !folderAdding; render(); setTimeout(() => $('#folderInput')?.focus(), 30); }
  else if (act === 'ndelfolder') { extra.prefs = { ...extra.prefs, noteFolders: (extra.prefs.noteFolders || []).filter(f => f !== noteFolder) }; store.saveExtra('prefs').catch(writeFailed); noteFolder = ''; render(); }
  else if (act === 'nopen') openNoteSafe(id);
  else if (act === 'organize') openOrg();
  else if (act === 'monthsum') openMonthSum();
  else if (act === 'closeday') openCloseDay();
  else if (act === 'yearopen') openYear();
  else if (act === 'wrapnew') openWrapSheet(null);
  else if (act === 'wrapedit') openWrapSheet(id);
  else if (act === 'wrapadd') openWrapSheet(id, 'suma');
  else if (act === 'wrapyear') { wrapY = wrapYear() + Number(el.dataset.d); const y = $('#scroller').scrollTop; render(); $('#scroller').scrollTop = y; }
  else if (act === 'wrapstart') openStarter();
  else if (act === 'wrapshow') { const w = wraps.find(x => x.id === id); if (w) { saveRow('wraps', { ...w, off: false }); render(); } }
  else if (act === 'wrapplay') openWrap();
  else if (act === 'goalnew') openGoalSheet(null);
  else if (act === 'goaledit') openGoalSheet(id);
  else if (act === 'goalstep') { const g = goals.find(x => x.id === id); if (g) { saveRow('goals', { ...g, cur: Math.max(0, (g.cur || 0) + Number(el.dataset.d)) }); render(); } }
  else if (act === 'trange') { timeRange = el.dataset.v; render(); }
  else if (act === 'hcount') { const h = habits.find(x => x.id === id); if (h) setCount(id, countOf(h) + Number(el.dataset.d)); }
  else if (act === 'shopfrom') { renderShopFrom(); openSheet('#shopFromSheet'); }
  else if (act === 'shopshare') { leaveArmed = null; renderShare(); openSheet('#shareSheet'); }
  else if (act === 'journal') openJournal(el.dataset.d || todayISO());
});
function searchTag(tag) {
  query = '@' + tag; $('#searchBar').hidden = false; $('#searchBtn').setAttribute('aria-pressed', 'true'); $('#searchInput').value = query; $('#scroller').scrollTop = 0; render();
}
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-view]'); if (!b) return;
  if (query) { query = ''; $('#searchInput').value = ''; $('#searchBar').hidden = true; $('#searchBtn').setAttribute('aria-pressed', 'false'); }
  else if (view === b.dataset.view) { if (view === 'sinfecha' && listSel) { listSel = null; showDone = false; render(); } $('#scroller').scrollTo({ top: 0, behavior: 'smooth' }); return; }
  view = b.dataset.view; showDone = false; activeFilter = null; $('#scroller').scrollTop = 0; render();
});
$('#filters').addEventListener('click', e => {
  const sf = e.target.closest('[data-sfilter]');
  if (sf) { activeFilter = activeFilter === sf.dataset.sfilter ? null : sf.dataset.sfilter; render(); return; }
  const b = e.target.closest('[data-filter]'); if (!b) return;
  activeFilter = null;
  const f = b.dataset.filter;
  if (f === 'edit') { renderCatSheet(); openSheet('#catSheet'); return; }
  catFilter = f === '*' ? null : f; render();
});

$('#catBtn').addEventListener('click', () => { catBarOpen = !(catBarOpen || catFilter !== null); if (!catBarOpen) catFilter = null; lsSet('cat-bar', catBarOpen ? '1' : '0'); render(); });
let lastDay = todayISO();
const dayCheck = () => { if (todayISO() !== lastDay) { lastDay = todayISO(); render(); } };
setInterval(dayCheck, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) dayCheck(); });

// ---------- Funcionar sin conexión ----------
// La app abre al instante con lo guardado; si hay una versión nueva se instala aparte y se ofrece al momento
// (o se pone sola la próxima vez que vuelvas a la app, si estaba en segundo plano)
let swNew = false;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, 60 * 60000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || swNew) return; swNew = true;
    if (document.hidden) { location.reload(); return; }
    showToast('Hay una versión nueva de la app', () => location.reload());
    $('#toastUndo').textContent = 'Actualizar';
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && swNew) location.reload(); });
}

startIcons();
render();
initStore().catch(() => { loaded = true; setSync('warn', 'No se pudo conectar'); render(); });
