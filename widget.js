// Widget de Mis Tareas para Scriptable (iPhone y iPad; en el Mac, con los widgets del iPhone).
// No lo copies de aquí: en la app, ⋯ → Cuenta → Siri, Atajos y Salud → "Copiar el programa del widget"
// ya lo da con tu clave puesta. Lee la lista que la app guarda al abrirla (siri/<clave>.widget).
const CLAVE = (args.widgetParameter || '').trim() || '%%CLAVE%%';
const PROYECTO = '%%PROYECTO%%', API = '%%API%%', APP = '%%APP%%';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const ahora = new Date(), HOY = iso(ahora), MANANA = iso(new Date(ahora.getTime() + 864e5)), MIN = ahora.getHours() * 60 + ahora.getMinutes();
const familia = config.widgetFamily || 'large';

// Colores que se adaptan al modo claro y oscuro
const C = {
  fondo: Color.dynamic(new Color('#ffffff'), new Color('#1c1f1d')),
  texto: Color.dynamic(new Color('#1b1e1c'), new Color('#e9ece9')),
  suave: Color.dynamic(new Color('#66706a'), new Color('#98a29c')),
  acento: Color.dynamic(new Color('#3b4fd8'), new Color('#8c9bff')),
  tarde: Color.dynamic(new Color('#e03131'), new Color('#ff8787')),
};

// ---- Datos: de internet y, si no hay conexión, lo último guardado ----
async function cargar() {
  const fm = FileManager.local(), cache = fm.joinPath(fm.cacheDirectory(), 'mis-tareas-widget.json');
  try {
    const r = new Request(`https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/(default)/documents/siri/${CLAVE}?key=${API}`);
    r.timeoutInterval = 10;
    const j = await r.loadJSON(), txt = j?.fields?.widget?.stringValue;
    if (!txt) throw new Error(j?.error?.message || 'sin datos');
    fm.writeString(cache, txt);
    return JSON.parse(txt);
  } catch (e) {
    if (fm.fileExists(cache)) return { ...JSON.parse(fm.readString(cache)), sinConexion: true };
    return { error: String(e.message || e) };
  }
}

// ---- Qué enseñar: lo pendiente de hoy (lo que ya pasó, en rojo); por la noche, también mañana ----
function preparar(d) {
  const dias = d.dias || {}, lista = dias[HOY];
  if (!lista) return { titulo: 'Hoy', items: [], hechas: 0, total: 0, viejo: true };
  const pend = lista.filter(t => !t[4]), conHora = pend.filter(t => t[0]).sort((a, b) => toMin(a[0]) - toMin(b[0])), sinHora = pend.filter(t => !t[0]).sort((a, b) => b[5] - a[5]);
  const items = [...sinHora.filter(t => t[5]), ...conHora, ...sinHora.filter(t => !t[5])].map(t => ({
    hora: t[0], fin: t[1], titulo: t[2], color: t[3], bandera: !!t[5],
    pasada: !!t[0] && toMin(t[1] || t[0]) + (t[1] ? 0 : 60) <= MIN,
  }));
  return { titulo: 'Hoy', items, hechas: lista.length - pend.length, total: lista.length, manana: ahora.getHours() >= 20 ? (dias[MANANA] || []).filter(t => !t[4]) : [] };
}

// ---- Dibujo ----
function fila(w, it, tam) {
  const r = w.addStack(); r.centerAlignContent(); r.spacing = 6;
  const punto = r.addText('●'); punto.font = Font.systemFont(tam - 3); punto.textColor = new Color(it.color);
  if (it.hora) { const h = r.addText(it.hora); h.font = Font.mediumMonospacedSystemFont(tam - 1); h.textColor = it.pasada ? C.tarde : C.suave; }
  const t = r.addText((it.bandera ? '🚩 ' : '') + it.titulo); t.font = Font.mediumSystemFont(tam); t.textColor = C.texto; t.lineLimit = 1;
  r.addSpacer();
}
function pie(w, d, tam) {
  const bits = [];
  if (d.habitos?.length) bits.push(`🔥 ${d.habitos.length} ${d.habitos.length === 1 ? 'hábito' : 'hábitos'}`);
  if (d.atrasadas) bits.push(`⏳ ${d.atrasadas} de otros días`);
  if (!bits.length) return;
  w.addSpacer(4);
  const p = w.addText(bits.join('  ·  ')); p.font = Font.systemFont(tam - 2); p.textColor = C.suave; p.lineLimit = 1;
}
function aviso(w, texto) { const t = w.addText(texto); t.font = Font.systemFont(13); t.textColor = C.suave; }

function dibujar(d) {
  const w = new ListWidget();
  w.url = APP;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000);

  // Pantalla bloqueada
  if (familia.startsWith('accessory')) {
    if (d.error) { w.addText('Mis Tareas: sin datos'); return w; }
    const v = preparar(d), sig = v.items.find(i => i.hora && !i.pasada) || v.items[0];
    if (familia === 'accessoryCircular') { w.addText(`${v.total - v.hechas}`).font = Font.boldSystemFont(22); w.addText('por hacer').font = Font.systemFont(9); return w; }
    if (familia === 'accessoryInline') { w.addText(sig ? `${sig.hora ? sig.hora + ' ' : ''}${sig.titulo}` : 'Todo hecho 🎉'); return w; }
    const a = w.addText(`${v.total - v.hechas} por hacer hoy`); a.font = Font.boldSystemFont(13);
    v.items.slice(0, 2).forEach(i => { const t = w.addText(`${i.hora ? i.hora + ' ' : '· '}${i.titulo}`); t.font = Font.systemFont(12); t.lineLimit = 1; });
    return w;
  }

  w.backgroundColor = C.fondo;
  const tam = familia === 'small' ? 12 : 13, margen = familia === 'small' ? 12 : 14;
  w.setPadding(margen, margen, margen, margen);
  if (d.error) { aviso(w, d.error.includes('NOT_FOUND') ? 'No encuentro tu lista. Copia otra vez el programa desde la app.' : 'Sin conexión y sin datos guardados todavía.'); return w; }

  const v = preparar(d), cabe = { small: 4, medium: 4, large: 11, extraLarge: 11 }[familia] || 4;
  const cab = w.addStack(); cab.centerAlignContent();
  const ti = cab.addText(v.titulo); ti.font = Font.boldSystemFont(familia === 'small' ? 16 : 18); ti.textColor = C.texto;
  cab.addSpacer();
  if (v.total) { const n = cab.addText(`${v.hechas}/${v.total}`); n.font = Font.semiboldSystemFont(tam); n.textColor = v.hechas === v.total ? C.acento : C.suave; }
  w.addSpacer(6);

  if (v.viejo) aviso(w, 'Abre la app para ver lo de hoy.');
  else if (!v.items.length) aviso(w, v.total ? '¡Todo hecho! 🎉' : 'Nada apuntado para hoy.');
  v.items.slice(0, cabe).forEach(it => { fila(w, it, tam); w.addSpacer(3); });
  if (v.items.length > cabe) { const m = w.addText(`y ${v.items.length - cabe} más`); m.font = Font.systemFont(tam - 2); m.textColor = C.suave; }

  // Grande y por la noche: lo de mañana debajo
  if (cabe > 4 && v.manana.length && v.items.length < cabe - 2) {
    w.addSpacer(6);
    const m = w.addText('Mañana'); m.font = Font.boldSystemFont(tam); m.textColor = C.suave;
    v.manana.slice(0, cabe - v.items.length - 2).forEach(t => { fila(w, { hora: t[0], titulo: t[2], color: t[3], bandera: !!t[5] }, tam); w.addSpacer(3); });
  }
  w.addSpacer();
  if (familia !== 'small') pie(w, d, tam);
  if (d.sinConexion) { const s = w.addText('sin conexión'); s.font = Font.systemFont(9); s.textColor = C.suave; }
  return w;
}

const widget = dibujar(await cargar());
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();
Script.complete();
