// Lógica pura de la app (sin pantalla ni base de datos): fechas, repeticiones,
// hábitos y sueño. Se usa en app.js y se prueba en tests/.

export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAY_LETTER = { 1: 'L', 2: 'M', 3: 'X', 4: 'J', 5: 'V', 6: 'S', 0: 'D' };
export const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export const normTag = s => String(s || '').trim().toLowerCase().replace(/^[@#]/, '').replace(/\s+/g, '-').slice(0, 30);

export const pad = n => String(n).padStart(2, '0');
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoDate(new Date());
export const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return isoDate(d); };
export const dim = (y, m) => new Date(y, m + 1, 0).getDate();
export const mondayOf = iso => addDays(iso, -((parseISO(iso).getDay() + 6) % 7));
export const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// Día concreto del mes (1–31, o -1 = último día) en el mes de "iso" + n meses
export function monthDate(iso, n, md) {
  const d = parseISO(iso), y = d.getFullYear(), m = d.getMonth() + n;
  const last = dim(y, m);
  return isoDate(new Date(y, m, md === -1 ? last : Math.min(md || d.getDate(), last)));
}
// El primer, segundo… o último (-1) día de la semana "wd" del mes de "iso" + n meses
export function nthDate(iso, n, nth, wd) {
  const d = parseISO(iso), y = d.getFullYear(), m = d.getMonth() + n, last = dim(y, m);
  if (nth === -1) { const e = new Date(y, m, last); e.setDate(last - ((e.getDay() - wd + 7) % 7)); return isoDate(e); }
  const f = new Date(y, m, 1); let day = 1 + ((wd - f.getDay() + 7) % 7) + (nth - 1) * 7;
  if (day > last) day -= 7;
  return isoDate(new Date(y, m, day));
}
export const yearDate = (iso, n) => { const d = parseISO(iso), y = d.getFullYear() + n, m = d.getMonth(); return isoDate(new Date(y, m, Math.min(d.getDate(), dim(y, m)))); };
const weeksBetween = (a, b) => Math.round((parseISO(mondayOf(b)) - parseISO(mondayOf(a))) / 6048e5);
export const everyOf = t => Math.max(1, Math.min(365, Math.round(Number(t.every)) || 1));
// Siguiente día de la repetición después de x. "every" = cada cuántos (días, semanas, meses o años)
export function stepDate(t, x) {
  const days = Array.isArray(t.days) && t.days.length ? t.days : null, n = everyOf(t);
  if (t.repeat === 'diario') return addDays(x, n);
  if (t.repeat === 'mensual') return t.nth ? nthDate(x, n, t.nth, t.nthDay ?? parseISO(x).getDay()) : monthDate(x, n, t.monthDay);
  if (t.repeat === 'anual') return yearDate(x, n);
  if (t.repeat === 'dias' && days) {
    const anchor = t.anchor || x; let y = x, g = 0;
    do { y = addDays(y, 1); } while (g++ < 800 && !(days.includes(parseISO(y).getDay()) && ((weeksBetween(anchor, y) % n) + n) % n === 0));
    return y;
  }
  return addDays(x, 7 * n);
}
// Siguiente repetición (nunca en el pasado); null si ya ha pasado la fecha de fin
export function nextDate(t) {
  let d = t.date || todayISO(), n = 0;
  do { d = stepDate(t, d); } while (d <= todayISO() && n++ < 1000);
  return t.until && d > t.until ? null : d;
}
// Coloca la primera fecha en un día válido de la repetición (hoy incluido)
export function alignStart(t) {
  if (!t.date) return;
  if (t.repeat && !t.anchor) t.anchor = mondayOf(t.date);
  if (t.repeat === 'dias' && t.days.length && !t.days.includes(parseISO(t.date).getDay())) t.date = stepDate(t, t.date);
  if (t.repeat === 'mensual' && t.nth) { const c = nthDate(t.date, 0, t.nth, t.nthDay ?? 0); t.date = c >= t.date ? c : nthDate(t.date, 1, t.nth, t.nthDay ?? 0); }
  else if (t.repeat === 'mensual' && t.monthDay) { const c = monthDate(t.date, 0, t.monthDay); t.date = c >= t.date ? c : monthDate(t.date, 1, t.monthDay); }
}
// Tareas que vuelven al hacerlas: cuentan desde la última vez, no en días fijos.
// loop = cada cuántos días más o menos (0 = cuando haga falta); loopLog = { día: minutos }; loopLast = última vez que dijiste tú
export const isLoop = t => t.loop !== null && t.loop !== undefined;
export function loopInfo(t, today = todayISO()) {
  const gap = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5), ds = Object.keys(t.loopLog || {}).filter(d => d <= today).sort();
  const last = [ds[ds.length - 1] || '', t.loopLast || ''].sort().pop(), days = last ? Math.max(0, gap(last, today)) : null, rec = ds.slice(-6);
  const usual = rec.length >= 3 ? Math.max(1, Math.round(gap(rec[0], rec[rec.length - 1]) / (rec.length - 1))) : null;
  const ratio = t.loop ? (last ? days / t.loop : 1) : null;
  return { last, days, usual, ratio, due: ratio !== null && ratio >= 1, next: t.loop && last ? addDays(last, t.loop) : '' };
}
export const loopEvery = n => ({ 1: 'cada día', 7: 'cada semana', 14: 'cada 2 semanas', 30: 'cada mes', 60: 'cada 2 meses', 90: 'cada 3 meses', 180: 'cada 6 meses', 365: 'cada año' })[n] || `cada ${n} días`;
export function loopText(t, today) {
  const i = loopInfo(t, today), ago = i.days === null ? 'sin hacer todavía' : i.days === 0 ? 'hecha hoy' : i.days === 1 ? 'hecha ayer' : `hace ${i.days} días`;
  const u = i.usual && (!t.loop || Math.abs(i.usual - t.loop) >= Math.max(2, t.loop * .25)) ? `sueles ${loopEvery(i.usual)}` : '';
  return [ago, t.loop ? loopEvery(t.loop) : u ? '' : 'cuando haga falta', u].filter(Boolean).join(' · ');
}
export function friendlyDate(iso) {
  const t = todayISO();
  if (iso === t) return 'Hoy';
  if (iso === addDays(t, 1)) return 'Mañana';
  if (iso === addDays(t, -1)) return 'Ayer';
  const d = parseISO(iso), o = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return cap(d.toLocaleDateString('es-ES', o));
}
export function longDate(iso) {
  const f = friendlyDate(iso), d = parseISO(iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  return ['Hoy', 'Mañana', 'Ayer'].includes(f) ? `${f} · ${d}` : f;
}
const ORD = { 1: 'primer', 2: 'segundo', 3: 'tercer', 4: 'cuarto', '-1': 'último' };
export const WD_NAME = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export function repeatLabel(t) {
  const n = everyOf(t), base = t.date || todayISO();
  if (t.repeat === 'diario') return n === 1 ? 'Cada día' : `Cada ${n} días`;
  if (t.repeat === 'semanal') return n === 1 ? 'Cada semana' : `Cada ${n} semanas`;
  if (t.repeat === 'dias') { const l = DAY_ORDER.filter(d => (t.days || []).includes(d)).map(d => DAY_LETTER[d]).join(' '); return n === 1 ? l : n === 2 ? `${l} · una semana sí y otra no` : `${l} · cada ${n} semanas`; }
  const every = (one, many) => n === 1 ? one : `cada ${n} ${many}`;
  if (t.repeat === 'mensual') return t.nth ? `El ${ORD[t.nth]} ${WD_NAME[t.nthDay ?? parseISO(base).getDay()]} de ${every('cada mes', 'meses')}`
    : t.monthDay === -1 ? `Último día de ${every('cada mes', 'meses')}` : `El ${t.monthDay || parseISO(base).getDate()} de ${every('cada mes', 'meses')}`;
  if (t.repeat === 'anual') { const d = parseISO(base).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }); return n === 1 ? `Cada año, el ${d}` : `Cada ${n} años, el ${d}`; }
  return '';
}

export const durationMin = t => t.date && t.time && t.endTime ? ((toMin(t.endTime) - toMin(t.time) + 1440) % 1440) || null : null;
export const isLate = x => !x.done && x.date && x.date < todayISO();

export const habitOK = (h, d) => (h.log[d] || 0) === 1;
export const weekCount = (h, mon) => { let n = 0; for (let i = 0; i < 7; i++) if (habitOK(h, addDays(mon, i))) n++; return n; };
// Hábitos que se cumplen unas veces por semana, mes o año: inicio del periodo y veces cumplidas en él
export const PERIODIC = ['weekly', 'monthly', 'yearly'];
export const periodStart = (h, d) => h.freq === 'monthly' ? d.slice(0, 8) + '01' : h.freq === 'yearly' ? d.slice(0, 5) + '01-01' : mondayOf(d);
export const prevPeriod = (h, start) => h.freq === 'monthly' ? monthDate(start, -1, 1) : h.freq === 'yearly' ? `${+start.slice(0, 4) - 1}-01-01` : addDays(start, -7);
export const periodEnd = (h, start) => h.freq === 'monthly' ? monthDate(start, 1, 1) : h.freq === 'yearly' ? `${+start.slice(0, 4) + 1}-01-01` : addDays(start, 7);
export const periodCount = (h, start) => { const end = periodEnd(h, start); return Object.keys(h.log).filter(d => d >= start && d < end && h.log[d] === 1).length; };
// Una rutina solo cuenta los días de la semana que le tocan
export const applies = (h, d) => h.kind !== 'routine' || !h.days?.length || h.days.includes(parseISO(d).getDay());
export function habitStreak(h) {
  const today = todayISO();
  if (h.kind === 'routine') {
    let d = habitOK(h, today) || !applies(h, today) ? today : addDays(today, -1), n = 0, g = 0;
    while (g++ < 1000) { if (!applies(h, d)) { d = addDays(d, -1); continue; } if (!habitOK(h, d)) break; n++; d = addDays(d, -1); }
    return n;
  }
  if (PERIODIC.includes(h.freq)) {
    let w = periodStart(h, today), n = 0;
    if (periodCount(h, w) < h.target) w = prevPeriod(h, w);
    while (periodCount(h, w) >= h.target && n < 520) { n++; w = prevPeriod(h, w); }
    return n;
  }
  let d = habitOK(h, today) ? today : addDays(today, -1), n = 0;
  while (habitOK(h, d) && n < 1000) { n++; d = addDays(d, -1); }
  return n;
}
export function habitBest(h) {
  const ok = Object.keys(h.log).filter(d => h.log[d] === 1).sort();
  let best = 0, run = 0, prev = null;
  ok.forEach(d => { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; });
  return best;
}

export const wakeTarget = (h, day) => [0, 6].includes(parseISO(day).getDay()) ? h.wakeWe : h.wakeWk;
// Hora de acostarse en minutos, contando las horas de madrugada como "después de medianoche"
export const bedMin = hm => { const m = toMin(hm); return m < 12 * 60 ? m + 1440 : m; };
export const fmtDur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
export function judgeSleep(h, day, bed, wake) {
  const slept = (toMin(wake) + 1440 - bedMin(bed)) % 1440 || 1440;
  const bedOK = bedMin(bed) <= bedMin(h.bed) + h.tol;
  const wakeOK = toMin(wake) <= toMin(wakeTarget(h, day)) + h.tol;
  const hoursOK = slept >= h.hours * 60 - h.tol;
  const fails = [!bedOK && 'te acostaste tarde', !wakeOK && 'te levantaste tarde', !hoursOK && `dormiste ${fmtDur(slept)}`].filter(Boolean);
  return { ok: bedOK && wakeOK && hoursOK, slept, fails };
}

export const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// ---------- Número de la semana (ISO: la semana que contiene el jueves) ----------
export function isoWeek(iso) {
  const d = parseISO(iso); d.setHours(12);
  d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
  const w1 = new Date(d.getFullYear(), 0, 4, 12);
  return 1 + Math.round(((d - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7);
}

// ---------- Lista de la compra: cada cosa a su sección del súper ----------
export const SHOP_SECS = [['fruta', '🍎', 'Fruta y verdura'], ['carne', '🥩', 'Carne y pescado'], ['lacteos', '🧀', 'Lácteos y huevos'], ['pan', '🥖', 'Panadería'],
  ['despensa', '🥫', 'Despensa'], ['bebidas', '🧃', 'Bebidas'], ['congelados', '🧊', 'Congelados'], ['limpieza', '🧽', 'Limpieza'], ['higiene', '🧴', 'Higiene'], ['otros', '🛍️', 'Otros']];
export const shopKey = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// El orden importa: "tomate frito" es despensa antes que verdura, "bebida de avena" lácteo antes que bebida…
const SHOP_RX = [
  ['lacteos', /bebida (de )?(avena|soja|almendra|arroz|coco)/],
  ['congelados', /congelad|helado|pizza|nuggets|varitas|croquetas/],
  ['despensa', /tomate (frito|triturado)|atun|conserva|arroz|\bpasta\b|macarron|espagueti|fideo|lenteja|garbanzo|alubia|harina|azucar|\bsal\b|aceite|vinagre|cereal|avena|\bcafe\b|\bte\b|infusion|cacao|chocolate|galleta|mermelada|\bmiel\b|especia|oregano|pimienta|caldo|frutos secos|nuez|nueces|almendra|cacahuete|salsa|mayonesa|ketchup|mostaza|legumbre|quinoa|levadura|patatas fritas|snack|aceituna|tortitas/],
  ['pan', /\bpan\b|barra de pan|baguette|croissant|cruasan|magdalena|bollo|bolleria|tostada|biscote/],
  ['lacteos', /leche|yogur|queso|mantequilla|\bnata\b|huevo|kefir|bebida (de )?(avena|soja|almendra|arroz)|requeson|cuajada|natillas|\bflan/],
  ['carne', /pollo|ternera|cerdo|carne|filete|hamburguesa|salchicha|jamon|chorizo|\bpavo|lomo|pescado|salmon|merluza|gamba|langostino|bacalao|sardina|calamar|sepia|mejillon|embutido|fiambre|bacon|beicon|costilla|pechuga|muslo|dorada|lubina/],
  ['fruta', /manzana|platano|naranja|limon|\bpera|\buva|fresa|kiwi|melon|sandia|pina\b|aguacate|tomate|lechuga|cebolla|\bajo|patata|zanahoria|pepino|pimiento|calabac|berenjena|brocoli|espinaca|champi|\bseta|fruta|verdura|ensalada|rucula|judia verde|judias verdes|puerro|apio|mango|cereza|melocoton|mandarina|arandano|frambuesa|coliflor|calabaza|perejil|cilantro|albahaca|\blima\b|nectarina|ciruela|\bhigo|granada|papaya|maiz/],
  ['bebidas', /\bagua\b|zumo|refresco|coca.?cola|cerveza|\bvino\b|bebida|gaseosa|tonica|isotonica|kombucha|\bcava\b/],
  ['limpieza', /detergente|lejia|lavavajillas|suavizante|friegasuelos|fregasuelos|estropajo|bolsas? de basura|papel de cocina|limpia|bayeta|friegaplatos|jabon de lavadora|amoniaco|ambientador|guantes/],
  ['higiene', /champu|\bgel\b|desodorante|pasta de dientes|dentifrico|cepillo|papel higienico|compresa|tampon|crema|jabon|maquillaje|colonia|cuchilla|algodon|bastoncillo|toallitas|acondicionador|protector solar|panuelos|enjuague|hilo dental|seda dental/],
];
export function shopSection(name, learned = {}) {
  const k = shopKey(name);
  if (learned && learned[k]) return learned[k];
  const hit = SHOP_RX.find(([, rx]) => rx.test(k));
  return hit ? hit[0] : 'otros';
}

// ---------- Tu año en números ----------
export const miles = n => String(Math.round(n * 10) / 10).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, (m, _g, i, t) => t.includes(',') && i > t.indexOf(',') ? '' : '.');
// "20 cada vez, 3 veces por semana, durante 12 meses" → el total aproximado
export function yearTotal(amount, times, per, months) {
  const k = { dia: months * 365 / 12, semana: months * 365 / 84, mes: months, total: 1 }[per] || 1;
  return Math.round(Math.max(0, amount) * Math.max(0, times) * k);
}
export const daysOfYear = y => Math.round((Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5);
// El número en grande: las horas sin minutos cuando ya son muchas
export const yearBig = (kind, n) => kind !== 'tiempo' ? miles(n) : n < 60 ? `${Math.round(n)} min` : n >= 6000 ? `${miles(Math.round(n / 60))} h` : fmtDur(Math.round(n));
// Una frase que pone el número en su sitio (days = días del año que cuentan)
export function yearFact(kind, n, unit, days) {
  if (!n) return '';
  const r = x => miles(x < 10 ? Math.round(x * 10) / 10 : Math.round(x));
  if (kind === 'tiempo') {
    if (n >= 2880) return `Son ${r(n / 1440)} días enteros, con sus noches.`;
    if (n >= 1440) return n < 1500 ? 'Es un día entero, con su noche.' : 'Es más de un día entero, con su noche.';
    if (n >= 240) return `Como ver ${Math.floor(n / 120)} películas seguidas.`;
    return n >= 120 ? 'Lo que dura una película.' : 'Poco rato, pero ahí está.';
  }
  const d = n / days;
  if (d >= 1.5) return `Más o menos ${r(d)} al día, todos los días.`;
  if (d >= .85) return 'Más o menos 1 al día.';
  if (d * 7 >= 1.5) return `Más o menos ${r(d * 7)} a la semana.`;
  if (d * 7 >= .85) return 'Más o menos 1 a la semana.';
  if (d * 30.4 >= 1.5) return `Más o menos ${r(d * 30.4)} al mes.`;
  return n === 1 ? 'Solo 1, pero cuenta.' : `1 cada ${Math.round(days / n)} días.`;
}
// Cuadraditos: cuánto vale cada uno para que se vean bien en la pantalla (como mucho 120)
export function yearSquares(kind, n) {
  const opts = kind === 'tiempo' ? [[5, '5 minutos'], [10, '10 minutos'], [30, 'media hora'], [60, '1 hora'], [300, '5 horas'], [1440, '1 día entero'], [14400, '10 días enteros']] : [1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 1e4, 1e5, 1e6].map(v => [v, miles(v)]);
  const o = opts.find(([v]) => n / v <= 120) || opts[opts.length - 1];
  return { each: o[0], label: o[1], n: Math.min(120, Math.max(1, Math.round(n / o[0]))) };
}
