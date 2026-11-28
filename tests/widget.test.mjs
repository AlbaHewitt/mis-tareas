// El widget de Scriptable (widget.js) ejecutado con una imitación de Scriptable:
// comprueba qué textos dibuja en cada tamaño, sin conexión y con errores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../widget.js', import.meta.url), 'utf8');
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Imitación mínima de Scriptable: guarda todo lo que se escribe
function scriptable({ family, response, cache = null, hour = 10, param = '' }) {
  const texts = [], files = new Map(cache ? [['/c/mis-tareas-widget.json', cache]] : []), out = {};
  const now = new Date(); now.setHours(hour, 30, 0, 0);
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now.getTime()])); } static now() { return now.getTime(); } }
  const stack = () => ({ addText: t => { const x = { text: t }; texts.push(t); return x; }, addStack: () => stack(), addSpacer() {}, centerAlignContent() {}, setPadding() {}, spacing: 0 });
  class ListWidget { constructor() { Object.assign(this, stack()); out.widget = this; } async presentLarge() { out.presented = true; } }
  const ctx = {
    Date: FakeDate, JSON, String, Number, Math, Promise, Error,
    args: { widgetParameter: param },
    config: { widgetFamily: family, runsInWidget: true },
    Color: Object.assign(function Color(h) { this.hex = h; }, { dynamic: (a) => a }),
    Font: new Proxy({}, { get: () => () => ({}) }),
    ListWidget,
    Request: function Request(url) { out.url = url; this.loadJSON = async () => { if (response instanceof Error) throw response; return response; }; },
    FileManager: { local: () => ({ joinPath: (a, b) => `${a}/${b}`, cacheDirectory: () => '/c', writeString: (p, s) => files.set(p, s), readString: p => files.get(p), fileExists: p => files.has(p) }) },
    Script: { setWidget: w => { out.set = w; }, complete() {} },
  };
  return { run: () => vm.runInNewContext(`(async () => {\n${SRC}\n})()`, ctx), texts, out, files, now };
}
const doc = data => ({ fields: { widget: { stringValue: JSON.stringify(data) } } });
function sample(now) {
  const hoy = iso(now), manana = iso(new Date(now.getTime() + 864e5));
  return { v: 1, hoy, dias: {
    [hoy]: [['08:00', '09:00', 'Correr', '#d9480f', 0, 0], ['17:00', '18:00', 'Dentista', '#c2255c', 0, 0], ['', '', 'Estudiar tema 3', '#1971c2', 0, 1], ['', '', 'Comprar pan', '#2b8a3e', 1, 0]],
    [manana]: [['09:00', '', 'Examen', '#1971c2', 0, 1]],
  }, atrasadas: 2, habitos: ['Leer', 'Meditar'], puntos: 10, objetivo: 100 };
}

test('grande: cabecera con hechas/total, bandera primero, lo pasado y el pie', async () => {
  const now = scriptable({ family: 'large', response: null }).now;
  const k = scriptable({ family: 'large', response: doc(sample(now)) });
  await k.run();
  assert.equal(k.out.set, k.out.widget, 'se pone como widget');
  assert.deepEqual(k.texts.slice(0, 2), ['Hoy', '1/4']);
  const titles = k.texts.filter(t => /Correr|Dentista|Estudiar|Comprar/.test(t));
  assert.deepEqual(titles, ['🚩 Estudiar tema 3', 'Correr', 'Dentista'], 'lo hecho no sale; la bandera va primero');
  assert.ok(k.texts.includes('🔥 2 hábitos  ·  ⏳ 2 de otros días'));
  assert.ok(!k.texts.includes('Mañana'), 'por la mañana no enseña mañana');
  assert.match(k.out.url, /documents\/siri\/%%CLAVE%%\?key=/);
  assert.equal(k.out.widget.url, '%%APP%%');
});

test('por la noche, el grande enseña también lo de mañana', async () => {
  const s = scriptable({ family: 'large', response: null, hour: 21 });
  const k = scriptable({ family: 'large', response: doc(sample(s.now)), hour: 21 });
  await k.run();
  assert.ok(k.texts.includes('Mañana'));
  assert.ok(k.texts.includes('🚩 Examen'));
});

test('pequeño: como mucho 4 filas y sin pie', async () => {
  const now = scriptable({ family: 'small', response: null }).now, d = sample(now);
  d.dias[iso(now)] = Array.from({ length: 7 }, (_, i) => [`1${i}:00`, '', `Tarea ${i}`, '#5c6670', 0, 0]);
  const k = scriptable({ family: 'small', response: doc(d) });
  await k.run();
  assert.equal(k.texts.filter(t => t.startsWith('Tarea')).length, 4);
  assert.ok(k.texts.includes('y 3 más'));
  assert.ok(!k.texts.some(t => t.includes('hábito')));
});

test('pantalla bloqueada: cuántas quedan y lo siguiente', async () => {
  const now = scriptable({ family: 'accessoryRectangular', response: null }).now;
  const k = scriptable({ family: 'accessoryRectangular', response: doc(sample(now)) });
  await k.run();
  assert.equal(k.texts[0], '3 por hacer hoy');
  const i = scriptable({ family: 'accessoryInline', response: doc(sample(now)) });
  await i.run();
  assert.equal(i.texts[0], '17:00 Dentista', 'lo siguiente que no ha pasado (las 10:30 → el dentista)');
});

test('sin conexión usa lo último guardado; sin nada, lo dice', async () => {
  const now = scriptable({ family: 'medium', response: null }).now;
  const k = scriptable({ family: 'medium', response: new Error('offline'), cache: JSON.stringify(sample(now)) });
  await k.run();
  assert.ok(k.texts.includes('Correr'));
  assert.ok(k.texts.includes('sin conexión'));
  const e = scriptable({ family: 'medium', response: new Error('offline') });
  await e.run();
  assert.ok(e.texts.some(t => t.includes('Sin conexión y sin datos')));
});

test('clave equivocada o lista vieja: explica qué hacer', async () => {
  const k = scriptable({ family: 'medium', response: { error: { message: 'NOT_FOUND' } } });
  await k.run();
  assert.ok(k.texts.some(t => t.includes('Copia otra vez el programa')));
  const v = scriptable({ family: 'medium', response: doc({ v: 1, hoy: '2000-01-01', dias: { '2000-01-01': [] } }) });
  await v.run();
  assert.ok(v.texts.includes('Abre la app para ver lo de hoy.'));
});

test('la clave del parámetro del widget manda sobre la del programa', async () => {
  const k = scriptable({ family: 'medium', response: { error: { message: 'x' } }, param: 'otraclave' });
  await k.run();
  assert.match(k.out.url, /siri\/otraclave\?/);
});
