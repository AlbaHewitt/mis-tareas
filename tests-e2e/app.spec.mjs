// Pruebas de pantallas: usan la app como una persona, en un navegador como el del iPhone.
// La app arranca vacía y sin cuenta ("solo en este dispositivo"); cada prueba empieza de cero.
import { test, expect } from '@playwright/test';
import { findOverlaps } from './solapes.mjs';

const tab = (page, view) => page.locator(`#tabs button[data-view="${view}"]`);
// Escribe una tarea en el formulario rápido y la guarda con Intro
async function addTask(page, text) {
  await page.locator('#fab').click();
  await expect(page.locator('#taskSheet')).toHaveClass(/show/);
  await page.locator('#title').fill(text);
  await page.locator('#title').press('Enter');
  await expect(page.locator('#taskSheet')).not.toHaveClass(/show/);
}
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('mis-tareas-v1') || '[]'));

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // El vaciado de Estudio (una sola vez) tiene su propia prueba: en las demás ya está hecho
  if (!/^Estudio se vacía/.test(test.info().title)) await page.addInitScript(() => { if (!localStorage.getItem('mis-tareas-prefs')) localStorage.setItem('mis-tareas-prefs', JSON.stringify({ estudioVacio: true, welcomed: true })); });
  await page.goto('/');
  await expect(page.locator('#syncText')).toHaveText('Solo en este dispositivo');
});
test.afterEach(() => { expect(errors, 'errores de JavaScript en la página').toEqual([]); });

test('la primera vez, Hoy explica qué hacer y no enseña botones que no sirven', async ({ page }) => {
  await expect(page.locator('#list')).toContainText('Nada para hoy');
  await expect(page.locator('[data-act="organize"]')).toHaveCount(0);
  await expect(page.locator('[data-act="hoyedit"]')).toHaveCount(0);
});

test('añadir escribiendo como hablas: enseña lo que entiende, avisa y se puede deshacer', async ({ page }) => {
  await page.locator('#fab').click();
  await page.locator('#title').fill('mañana a las 8 correr');
  await expect(page.locator('#detected')).toContainText('Mañana');
  await expect(page.locator('#detected')).toContainText('08:00');
  await expect(page.locator('#detected')).not.toContainText('#'); // la categoría solo si la pones tú
  await expect(page.locator('#quickRow [data-q="manana"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#formFull')).toBeHidden();
  await page.locator('#title').press('Enter');
  await expect(page.locator('#toastText')).toHaveText('Añadida: mañana, 08:00');
  const [t] = await saved(page);
  expect(t).toMatchObject({ title: 'Correr', time: '08:00', cat: '', minutes: null });
  await page.locator('#toastUndo').click();
  expect(await saved(page)).toEqual([]);
});

test('"Más detalles…" coloca lo escrito en los campos para que no se contradigan', async ({ page }) => {
  await page.locator('#fab').click();
  await page.locator('#title').fill('estudiar tema 3 #estudio !');
  await page.locator('#quickRow [data-q="more"]').click();
  await expect(page.locator('#formFull')).toBeVisible();
  await expect(page.locator('#title')).toHaveValue('Estudiar tema 3');
  await expect(page.locator('#formCatBtn')).toHaveAttribute('data-cat', 'estudio');
  await expect(page.locator('#catText')).toHaveText('Estudio');
  await expect(page.locator('#flagBtn')).toHaveAttribute('aria-pressed', 'true');
});

test('lo que lleva bandera se ve siempre en Hoy y se completa con un toque', async ({ page }) => {
  await addTask(page, 'llamar al dentista a las 17');
  await addTask(page, 'hoy estudiar tema 3 !');
  const row = page.locator('.xrow.flagged');
  // La bandera es un icono de líneas, no un emoticono
  await expect(row.locator('svg.ic.flagic')).toHaveCount(1);
  await expect(row).not.toContainText('🚩');
  await expect(row).toContainText('Estudiar tema 3');
  await expect(tab(page, 'hoy').locator('.badge')).toBeHidden();
  await page.getByRole('button', { name: 'Completar: Estudiar tema 3' }).click();
  await expect(page.locator('#toastText')).toContainText('Hecha: Estudiar tema 3');
  expect((await saved(page)).find(t => t.title === 'Estudiar tema 3').done).toBe(true);
});

test('Agenda: solo Semana y Mes; tocando un día del mes se abre ese día y se vuelve al mes', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('cal-mode', 'lista')); // lo que tuviera guardado de antes ya no existe
  await page.reload();
  await tab(page, 'semana').click();
  await expect(page.locator('[data-act="calmode"]')).toHaveText(['Semana', 'Mes']);
  await page.locator('[data-act="calmode"][data-m="mes"]').click();
  const d = await page.locator('.mcell').nth(15).getAttribute('data-d');
  await page.locator(`.mcell[data-d="${d}"]`).click();
  await expect(page.locator('.cgrid')).toBeVisible();
  await expect(page.locator('[data-act="calmode"].on')).toHaveCount(0);
  await page.locator('.calback').click();
  await expect(page.locator('.mcell').first()).toBeVisible();
  await expect(page.locator('[data-act="calmode"][data-m="mes"]')).toHaveClass(/on/);
});

test('Progreso: vacío al empezar, con datos al completar algo y sin el juego encendido', async ({ page }) => {
  await tab(page, 'hechas').click();
  await expect(page.locator('#list')).toContainText('Aquí verás tu progreso');
  await tab(page, 'hoy').click();
  await addTask(page, 'hoy leer un rato');
  await page.getByRole('button', { name: 'Completar: Leer un rato' }).click();
  await tab(page, 'hechas').click();
  await expect(page.locator('#list')).toContainText('Resumen del mes');
  await expect(page.locator('#list')).not.toContainText('Nivel 1');
  // El año entero en cuadraditos (365 o 366) y no el cuadro de cada mes
  const days = await page.locator('#list .year i:not(.na)').count();
  expect([365, 366]).toContain(days);
  await expect(page.locator('#list .mchart, #list .pmonths')).toHaveCount(0);
  await page.locator('#list .year .ml').first().click();
  await expect(page.locator('#list .year .ml').first()).toHaveClass(/on/);
  await expect(page.locator('#list')).toContainText('Enero, semana a semana');
});

test('Hábitos: los de ejemplo se crean y se marcan', async ({ page }) => {
  await tab(page, 'habitos').click();
  await page.locator('[data-act="hseed"]').click();
  const first = page.locator('#list [data-act="hok"]').first();
  await first.click();
  await expect(page.locator('#toastText')).toContainText('Hecho: ');
  await expect(page.locator('#toastText')).not.toContainText('⭐');
});

test('Compra: varias cosas con comas se ordenan por secciones', async ({ page }) => {
  await tab(page, 'sinfecha').click();
  await page.locator('[data-act="lsel"][data-k="compra"]').click();
  // Que Safari no ofrezca la tarjeta al escribir en la lista
  await expect(page.locator('#listAddText')).toHaveAttribute('autocomplete', 'off');
  await expect(page.locator('#title')).toHaveAttribute('autocomplete', 'off');
  await page.locator('#listAddText').fill('leche, pan, manzanas');
  await page.locator('#listAddText').press('Enter');
  await expect(page.locator('.shoplist')).toHaveCount(3);
  // Sin cuenta no se puede compartir, así que el botón no sale
  await expect(page.locator('[data-act="shopshare"]')).toHaveCount(0);
});

test('todas las pestañas se abren sin errores', async ({ page }) => {
  await expect(tab(page, 'notas')).toHaveCount(0);
  for (const v of ['semana', 'habitos', 'sinfecha', 'hechas', 'hoy']) {
    await tab(page, v).click();
    await expect(tab(page, v)).toHaveAttribute('aria-selected', 'true');
  }
});

test('la hoja de Siri, Atajos y Salud tiene sus seis textos para copiar, numerados', async ({ page }) => {
  const labels = await page.locator('#siriSetup .copyrow .label').allTextContents();
  expect(labels.map(l => l.match(/^Texto (\d)/)?.[1])).toEqual(['1', '2', '3', '4', '5', '6']);
  for (const id of ['siriUrl', 'siriBody', 'siriReadUrl', 'siriShareBody', 'saludUrl', 'saludBody']) await expect(page.locator(`#siriSetup #${id}`)).toHaveCount(1);
});

test('el programa del widget se publica junto a la app y tiene sus huecos para la clave', async ({ page }) => {
  const r = await page.request.get('/widget.js');
  expect(r.ok()).toBe(true);
  const src = await r.text();
  for (const k of ['%%CLAVE%%', '%%PROYECTO%%', '%%API%%', '%%APP%%']) expect(src).toContain(k);
  await expect(page.locator('#siriSetup #widgetCopy')).toHaveAttribute('data-copy', 'widgetCode');
});

test('importar un plan de estudio cambia las tareas de estudio pendientes por las nuevas', async ({ page }) => {
  await addTask(page, 'estudiar tema 3 #estudio');
  await addTask(page, 'repasar apuntes #estudio');
  await addTask(page, 'comprar pan');
  await page.evaluate(() => document.querySelector('#openIO').click());
  await page.locator('[data-io="pick"][data-accept^=".csv"]').click().catch(() => {});
  await page.locator('#ioFile').setInputFiles({ name: 'plan.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFFTítulo;Fecha;Hora;Categoría\nAlgorítmica (2 h): Tema 4;2030-01-07;;Estudio\nExamen de GAP;2030-01-12;10:00;Estudio\n') });
  await expect(page.locator('#ioBody')).toContainText('Quitar antes tus 2 tareas pendientes de Estudio');
  await page.locator('[data-io-replace]').check();
  await page.locator('[data-io="doimport"]').click();
  await expect(page.locator('#toastText')).toContainText('2 tareas importadas · 2 a la papelera');
  const titles = (await saved(page)).map(t => t.title).sort();
  expect(titles).toEqual(['Algorítmica (2 h): Tema 4', 'Comprar pan', 'Examen de GAP']);
  expect((await saved(page)).find(t => t.title === 'Examen de GAP')).toMatchObject({ cat: 'estudio', date: '2030-01-12', time: '10:00' });
});

test('tarea con tiempo estimado y categoría en un menú', async ({ page }) => {
  await page.locator('#fab').click();
  await page.locator('#title').fill('hoy leer el tema 2');
  await page.locator('#quickRow [data-q="more"]').click();
  await expect(page.locator('#kindSeg [data-kind="tarea"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#endCell')).toBeHidden();
  await page.locator('#formCatBtn').click();
  await expect(page.locator('.iosmenu')).toBeVisible();
  await page.locator('.iosmenu [data-mv="casa"]').click();
  await expect(page.locator('.iosmenu')).toHaveCount(0);
  await expect(page.locator('#catText')).toHaveText('Casa');
  await page.locator('#durBtn').click();
  await page.locator('.iosmenu [data-mv="90"]').click();
  await expect(page.locator('#durText')).toContainText('1 h 30 min');
  await page.locator('#submitBtn').click();
  const t = (await saved(page)).find(x => x.title === 'Leer el tema 2');
  expect(t).toMatchObject({ cat: 'casa', minutes: 90, kind: 'tarea' });
  await page.getByRole('button', { name: 'Completar: Leer el tema 2' }).click();
  await expect(page.locator('#toastText')).toHaveText('Hecha: Leer el tema 2');
});

test('evento: hora de inicio y de fin exactas, sin "Sin fecha" ni bandera', async ({ page }) => {
  await page.locator('#fab').click();
  await page.locator('#title').fill('cita con la tutora');
  await page.locator('#quickRow [data-q="more"]').click();
  await page.locator('#kindSeg [data-kind="evento"]').click();
  await expect(page.locator('#sheetTitle')).toHaveText('Nuevo evento');
  await expect(page.locator('#endCell')).toBeVisible();
  await expect(page.locator('#durBtn')).toBeHidden();
  await expect(page.locator('#noDateBtn')).toBeHidden();
  await expect(page.locator('#flagBtn')).toBeHidden();
  await page.locator('#time').fill('16:00');
  await page.locator('#time').dispatchEvent('change');
  await page.locator('#endTime').fill('16:45');
  await page.locator('#endTime').dispatchEvent('change');
  await page.locator('#submitBtn').click();
  const t = (await saved(page)).find(x => x.title === 'Cita con la tutora');
  expect(t).toMatchObject({ kind: 'evento', time: '16:00', endTime: '16:45', minutes: null });
});

test('los bloques del plan de estudio importados cuentan sus horas', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('mis-tareas-v1', JSON.stringify([{ id: 'p1', title: 'Algorítmica (2 h): Tema 4', cat: 'estudio', date: '2030-01-07', done: false }])));
  await page.reload();
  await expect.poll(async () => (await saved(page))[0].minutes).toBe(120);
});

test('una tarea nueva empieza vacía: sin fecha, sin categoría y sin tiempo', async ({ page }) => {
  await tab(page, 'semana').click();
  await page.locator('#fab').click();
  await expect(page.locator('#quickRow [data-q="none"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#title').fill('llamar a la abuela');
  await page.locator('#quickRow [data-q="more"]').click();
  await expect(page.locator('#catText')).toHaveText('Sin categoría');
  await expect(page.locator('#durText')).toHaveText('Sin estimar');
  await expect(page.locator('#noDateBtn')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#submitBtn').click();
  await expect(page.locator('#toastText')).toHaveText('Añadida: sin fecha, en Listas');
  expect((await saved(page))[0]).toMatchObject({ title: 'Llamar a la abuela', date: '', cat: '', minutes: null, flag: false });
});

test('importar un plan con partes: cada asignatura es una tarea y cada día una parte con su tiempo', async ({ page }) => {
  await addTask(page, 'repasar apuntes #estudio');
  await page.evaluate(() => document.querySelector('#openIO').click());
  const csv = '﻿Título;Parte de;Fecha;Hora;Fin;Categoría;Tipo;Minutos;Notas\n'
    + 'Algorítmica;;;;;Estudio;tarea;;Examen el 21\n'
    + '1 h · Tema 4 · Newton;Algorítmica;2030-01-07;;;Estudio;tarea;60;\n'
    + '2 h · Tema 5 · Gauss;Algorítmica;2030-01-08;;;Estudio;tarea;120;\n'
    + 'Examen 2 de Algorítmica;;2030-01-12;15:00;17:00;Estudio;evento;;\n';
  await page.locator('#ioFile').setInputFiles({ name: 'plan.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.locator('[data-io-replace]').check();
  await page.locator('[data-io="doimport"]').click();
  const all = await saved(page), par = all.find(t => t.title === 'Algorítmica');
  expect(all.find(t => t.title === 'Repasar apuntes')).toBeUndefined();
  expect(par).toMatchObject({ date: '', notes: 'Examen el 21' }); expect(par.parentId || '').toBe('');
  const parts = all.filter(t => t.parentId === par.id).sort((a, b) => a.order - b.order);
  expect(parts.map(p => [p.title, p.date, p.minutes, p.order])).toEqual([['1 h · Tema 4 · Newton', '2030-01-07', 60, 0], ['2 h · Tema 5 · Gauss', '2030-01-08', 120, 1]]);
  expect(all.find(t => t.title === 'Examen 2 de Algorítmica')).toMatchObject({ kind: 'evento', time: '15:00', endTime: '17:00' });
});

test('el ⋯ de cada tarea: mover, duplicar y borrar; concentrarse, a un toque; desde la ficha, la papelera junto a Hecha', async ({ page }) => {
  await addTask(page, 'hoy mejorar mi linkedin');
  await page.locator('.xrow [data-act="tmenu"]').first().click();
  await expect(page.locator('#ctxBody button')).toHaveText(['Mover a un proyecto', 'Duplicar', 'Borrar']);
  await page.locator('#ctxSheet [data-close]').first().click();
  await expect(page.locator('#ctxSheet')).not.toHaveClass(/show/);
  await page.locator('.xrow .tfoc').click(); await expect(page.locator('#timer')).toBeVisible();
  await page.locator('#timer').evaluate(e => { e.hidden = true; });
  await page.locator('.xb').first().click();
  await page.locator('#detailBody [data-dact="more"]').click();
  await expect(page.locator('#ctxBody [data-ctx="del"]')).toHaveCount(0); // en la ficha ya está la papelera
  await page.locator('#ctxSheet [data-close]').first().click().catch(() => {});
  await page.keyboard.press('Escape');
  await page.locator('.xrow [data-act="tmenu"]').first().click();
  await page.locator('#ctxBody [data-ctx="del"]').click();
  expect(await saved(page)).toEqual([]);
});

test('sin sueño, sin ánimo y sin filtro en Progreso', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'h1', name: 'Rutina de sueño', kind: 'sleep', minutes: 20, bed: '23:30', wakeWk: '07:15', wakeWe: '08:15', hours: 7.5, tol: 15, log: {}, nights: {} }]));
    localStorage.setItem('mis-tareas-mood', JSON.stringify({ '2026-01-02': { m: 4 } }));
  });
  await page.reload();
  await expect(page.locator('#list')).not.toContainText('¿Qué tal hoy?');
  await expect(page.locator('#list')).not.toContainText('dormido');
  await tab(page, 'habitos').click();
  await expect(page.locator('#list')).not.toContainText('sueño');
  await tab(page, 'hechas').click();
  await expect(page.locator('#catBtn')).toBeHidden();
  await expect(page.locator('#list')).not.toContainText('¿Qué tal hoy?');
  await expect(page.locator('#list')).not.toContainText('Rutina de sueño');
});

test('Compra: cambiar el nombre de un apartado, quitarlo, añadir otro y cambiar el nombre de una cosa', async ({ page }) => {
  await tab(page, 'sinfecha').click();
  await page.locator('[data-act="lsel"][data-k="compra"]').click();
  await page.locator('#listAddText').fill('manzanas, leche');
  await page.locator('#listAddText').press('Enter');
  await page.locator('[data-act="shopsecs"]').first().click();
  await page.locator('[data-secname="lacteos"]').fill('Lácteos');
  await page.locator('[data-secname="lacteos"]').press('Enter');
  await page.locator('[data-act="secdel"][data-k="fruta"]').click();
  await expect(page.locator('#toastText')).toContainText('Fruta y verdura');
  await page.locator('#secAddText').fill('Farmacia');
  await page.locator('#secAddText').press('Enter');
  await expect(page.locator('[data-secname]').last()).toHaveValue('Farmacia');
  await page.locator('.secfoot [data-act="shopsecs"]').click();
  const groups = await page.locator('#list h2.group span:first-child').allTextContents();
  expect(groups).toEqual(['Lácteos', 'Otros']);
  await page.locator('[data-act="shopedit"]', { hasText: 'Leche' }).click();
  await page.locator('[data-shopname]').fill('Leche sin lactosa');
  await page.locator('[data-shopname]').press('Enter');
  await expect(page.locator('#list')).toContainText('Leche sin lactosa');
});

test('apuntar algo que hiciste otro día: cuenta en ese día y a esa hora', async ({ page }) => {
  const day = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 2); return d.toISOString().slice(0, 10); });
  await page.locator('#fab').click();
  await page.locator('#title').fill('Correr 5 km');
  await page.locator('#quickRow [data-q="more"]').click();
  await page.locator('#date').fill(day);
  await page.locator('#date').dispatchEvent('change');
  await expect(page.locator('#doneTgl')).toBeVisible();
  await page.locator('#doneTgl').click();
  await expect(page.locator('#doneTgl')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#time').fill('18:00');
  await page.locator('#time').dispatchEvent('change');
  await page.locator('#submitBtn').click();
  await expect(page.locator('#toastText')).toContainText('Apuntada como hecha');
  const t = (await saved(page)).find(x => x.title === 'Correr 5 km');
  expect(t).toMatchObject({ done: true, date: day, ptsDay: day, time: '18:00' });
  expect(await page.evaluate(ms => new Date(ms).getHours(), t.doneAt)).toBe(19); // la hora vista desde la app (Madrid)
});

// Mantener pulsada una fila y llevarla encima de otra (como con el dedo)
async function dragOnto(page, from, to) {
  const a = await page.locator(from).boundingBox(), b = await page.locator(to).boundingBox();
  await page.mouse.move(a.x + 20, a.y + a.height / 2); await page.mouse.down();
  await page.waitForTimeout(650);
  for (let i = 1; i <= 8; i++) { await page.mouse.move(a.x + 20, a.y + a.height / 2 + (b.y - a.y) * i / 8); await page.waitForTimeout(25); }
  await page.mouse.up();
}
test('arrastrar una tarea encima de otra la mete dentro, y se despliega; sin Tablero y con la rueda de ajustes', async ({ page }) => {
  await page.evaluate(() => { const n = Date.now(); localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'a', title: 'Comprar billetes', date: '', created: n }, { id: 'b', title: 'Preparar viaje', date: '', created: n + 1 }])); });
  await page.reload();
  await expect(page.locator('#menuBtn svg circle')).toHaveCount(1); // la rueda, no los tres puntos
  await tab(page, 'sinfecha').click();
  await page.locator('[data-act="lsel"][data-k="sinfecha"]').click();
  await expect(page.locator('#list')).not.toContainText('Tablero');
  await dragOnto(page, 'li.task[data-id="a"] .t', 'li.task[data-id="b"] .t');
  await expect.poll(async () => (await saved(page)).find(t => t.id === 'a').parentId).toBe('b');
  // Se ve como una tarea normal con su flecha, y la de dentro como otra tarea, un poco metida
  await expect(page.locator('li.task.haskids[data-id="b"] .kchev')).toBeVisible();
  await expect(page.locator('li.task.haskids[data-id="b"] [data-act="tedit"]')).toBeVisible();
  await expect(page.locator('li.task.nsub[data-id="a"]')).toContainText('Comprar billetes');
  await page.locator('#toastUndo').click();
  await expect.poll(async () => (await saved(page)).find(t => t.id === 'a').parentId || '').toBe('');
});

test('una tarea metida en otra se saca arrastrándola fuera (como en Recordatorios)', async ({ page }) => {
  await page.evaluate(() => { const n = Date.now(); localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'b', title: 'Preparar viaje', date: '', created: n }, { id: 'a', title: 'Comprar billetes', date: '', parentId: 'b', created: n + 1 },
    { id: 'c', title: 'Reservar hotel', date: '', parentId: 'b', created: n + 2 }])); });
  await page.reload();
  await tab(page, 'sinfecha').click();
  await page.locator('[data-act="lsel"][data-k="sinfecha"]').click();
  await page.locator('li.task[data-id="b"] .kchev').click();
  // Soltarla encima de su hermana no hace nada
  await dragOnto(page, 'li.task.nsub[data-id="a"] .t', 'li.task.nsub[data-id="c"] .t');
  expect((await saved(page)).find(t => t.id === 'a').parentId).toBe('b');
  // Soltarla en la franja de arriba la saca
  const a = await page.locator('li.task.nsub[data-id="a"] .t').boundingBox();
  await page.mouse.move(a.x + 20, a.y + a.height / 2); await page.mouse.down();
  await page.waitForTimeout(650);
  for (let i = 1; i <= 8; i++) { await page.mouse.move(a.x + 20, a.y + a.height / 2 - (a.y + a.height / 2 - 40) * i / 8); await page.waitForTimeout(25); }
  await expect(page.locator('#liftOut')).toContainText('Preparar viaje');
  await page.mouse.up();
  await expect.poll(async () => (await saved(page)).find(t => t.id === 'a').parentId || '').toBe('');
  await expect(page.locator('li.task[data-id="a"]:not(.nsub)')).toBeVisible();
  await expect(page.locator('#toastText')).toContainText('ya no está dentro de Preparar viaje');
});

test('borrar una tarea que se repite: solo esta (pasa a la siguiente) o todas', async ({ page }) => {
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await page.evaluate(d => localStorage.setItem('mis-tareas-v1', JSON.stringify([{ id: 'r', title: 'Regar plantas', date: d, repeat: 'diario', created: Date.now() }])), today);
  await page.reload();
  await page.locator('.xrow [data-act="tmenu"]').first().click();
  await page.locator('#ctxBody [data-ctx="del"]').click();
  await expect(page.locator('#repDelSheet')).toHaveClass(/show/);
  await page.locator('#repDelOne').click();
  await expect.poll(async () => (await saved(page))[0]?.date).not.toBe(today);
  expect((await saved(page)).length).toBe(1);
  // Todas: se borra la serie entera
  await page.evaluate(d => localStorage.setItem('mis-tareas-v1', JSON.stringify([{ id: 'r', title: 'Regar plantas', date: d, repeat: 'diario', created: Date.now() }])), today);
  await page.reload();
  await page.locator('.xrow [data-act="tmenu"]').first().click();
  await page.locator('#ctxBody [data-ctx="del"]').click();
  await page.locator('#repDelAll').click();
  await expect.poll(async () => (await saved(page)).length).toBe(0);
});

test('un hábito diario con hora sale en Hoy en su hueco y se marca desde ahí', async ({ page }) => {
  await tab(page, 'habitos').click();
  await page.locator('#fab').click();
  await page.locator('#hName').fill('Meditar');
  await page.locator('#hTime').fill('08:30');
  await page.locator('#hSave').click();
  await expect(page.locator('.hab')).toContainText('08:30');
  await tab(page, 'hoy').click();
  const blk = page.locator('.hli', { hasText: 'Meditar' });
  await expect(blk).toHaveCount(1);
  await blk.locator('[data-act="hok"]').click();
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await expect.poll(async () => page.evaluate(d => JSON.parse(localStorage.getItem('mis-tareas-habitos'))[0].log[d], today)).toBe(1);
});

test('un hábito semanal en días concretos y a una hora sale solo esos días', async ({ page }) => {
  const dow = await page.evaluate(() => new Date().getDay()), other = (dow + 1) % 7;
  await tab(page, 'habitos').click();
  await page.locator('#fab').click();
  await page.locator('#hName').fill('Gimnasio');
  await page.locator('#hFreq [data-v="weekly"]').click();
  await page.locator(`#hWDays [data-wday="${other}"]`).click();
  await expect(page.locator('#hTargetField')).toBeHidden(); // las veces por semana son los días elegidos
  await page.locator('#hTime').fill('19:00');
  await page.locator('#hSave').click();
  const h = await page.evaluate(() => JSON.parse(localStorage.getItem('mis-tareas-habitos'))[0]);
  expect([h.freq, h.days, h.target, h.time]).toEqual(['weekly', [other], 1, '19:00']);
  await expect(page.locator('.hab')).toContainText('19:00');
  await tab(page, 'hoy').click();
  await expect(page.locator('.hli', { hasText: 'Gimnasio' })).toHaveCount(0); // hoy no le toca
  // Si le toca hoy, sale en su hueco
  await page.evaluate(d => { const l = JSON.parse(localStorage.getItem('mis-tareas-habitos')); l[0].days = [d]; localStorage.setItem('mis-tareas-habitos', JSON.stringify(l)); }, dow);
  await page.reload();
  await expect(page.locator('.hli', { hasText: 'Gimnasio' })).toHaveCount(1);
});

const isoOf = (page, off) => page.evaluate(o => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, off);
async function seedParts(page, parentExtra = {}) {
  const [ayer, hoy, manana] = [await isoOf(page, -1), await isoOf(page, 0), await isoOf(page, 1)];
  await page.evaluate(([a, h, m, px]) => localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'L', title: 'Lenguajes', cat: 'estudio', date: '', done: false, created: 1, ...px },
    { id: 'L1', title: 'Tema 1', cat: 'estudio', date: a, parentId: 'L', order: 0, done: false, created: 2 },
    { id: 'L2', title: 'Tema 2', cat: 'estudio', date: h, parentId: 'L', order: 1, done: false, created: 3 },
    { id: 'L3', title: 'Tema 3', cat: 'estudio', date: m, parentId: 'L', order: 2, done: false, created: 4 },
  ])), [ayer, hoy, manana, parentExtra]);
  await page.reload();
}

test('en Hoy, una tarea con partes enseña las de hoy y las atrasadas (no las siguientes) y no se tacha entera al marcar una', async ({ page }) => {
  await seedParts(page);
  const g = page.locator('.xrow:not(.sub)', { hasText: 'Lenguajes' });
  await expect(g).toHaveCount(1);
  await expect(g).toContainText('0/2 partes');
  await expect(page.locator('.xrow.late')).toHaveCount(0); // la atrasada va dentro de su grupo
  await g.locator('.chev').click();
  const subs = page.locator('.xsub .xrow.sub');
  await expect(subs).toHaveCount(2);
  await expect(page.locator('.xsub')).not.toContainText('Tema 3');
  await expect(subs.first()).toContainText('era ayer');
  await subs.first().locator('.ck').click();
  await expect(g).not.toHaveClass(/done/);
  await page.locator('#toast').evaluate(el => el.classList.remove('show'));
  // Al hacer lo de hoy, el grupo se marca pero no se tacha: aún le queda la de mañana
  await page.locator('.xsub .xrow.sub', { hasText: 'Tema 2' }).locator('.ck').click();
  await expect(g).toHaveClass(/done/);
  await expect(g).toHaveClass(/more/);
  await expect(g).toContainText('Lo de hoy, hecho · 2/3');
  // En la ficha, las de días posteriores salen plegadas
  await page.locator('.xsub .xrow.sub', { hasText: 'Tema 2' }).locator('.xb').click();
  await expect(page.locator('#detailBody > .dparts')).toContainText('Tema 2');
  await expect(page.locator('#detailBody > .dparts')).not.toContainText('Tema 3');
  await expect(page.locator('#detailBody .dlater summary')).toContainText('1');
});

test('si pones la tarea con partes a una hora de hoy, sale a esa hora solo con lo de hoy y lo atrasado', async ({ page }) => {
  await seedParts(page, { date: await isoOf(page, 0), time: '17:00', endTime: '19:00' });
  const blk = page.locator('.hli', { hasText: 'Lenguajes' });
  await expect(blk).toHaveCount(1);
  await expect(blk).toContainText('0/2 partes');
  await expect(page.locator('#list')).not.toContainText('Tema 3');
  await expect(page.locator('.xrow.late')).toHaveCount(0);
});

test('lo de Estudio de varias horas que ya había se parte en bloques de 1 h (una vez)', async ({ page }) => {
  const d = await isoOf(page, 3);
  await page.evaluate(d => localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'P', title: 'Cálculo', cat: 'estudio', date: '', done: false, created: 1 },
    { id: 'a', title: '3 h · Integrales; Green; Stokes', cat: 'estudio', date: d, parentId: 'P', minutes: 180, done: false, created: 1796000000000 },
    { id: 'b', title: '2 h · Series de Fourier', cat: 'estudio', date: d, parentId: 'P', minutes: 120, time: '10:00', endTime: '12:00', done: false, created: 1796000000001 },
    { id: 'c', title: '2 h · Hecha', cat: 'estudio', date: d, parentId: 'P', minutes: 120, done: true, created: 1796000000002 },
    { id: 'n', title: '2 h · Nueva', cat: 'estudio', date: d, minutes: 120, done: false, created: 1900000000000 },
  ])), d);
  await page.reload();
  await expect.poll(async () => (await saved(page)).length).toBe(8);
  const by = Object.fromEntries((await saved(page)).map(t => [t.id, t]));
  expect([by.a.title, by['a-h2'].title, by['a-h3'].title]).toEqual(['1 h · Integrales', '1 h · Green', '1 h · Stokes']);
  expect([by.a.minutes, by['a-h2'].minutes, by['a-h3'].parentId, by['a-h3'].date]).toEqual([60, 60, 'P', d]);
  expect([by.b.title, by.b.endTime, by['b-h2'].title, by['b-h2'].time, by['b-h2'].endTime]).toEqual(['1 h · Series de Fourier (1/2)', '11:00', '1 h · Series de Fourier (2/2)', '11:00', '12:00']);
  expect([by.c.title, by.n.title]).toEqual(['2 h · Hecha', '2 h · Nueva']);
  await page.reload();
  await expect.poll(async () => (await saved(page)).length).toBe(8);
});

test('los hábitos de algunos días solo enseñan esos días abajo (semanales y mensuales) y no cuentan hoy si no les toca', async ({ page }) => {
  const dow = await page.evaluate(() => new Date().getDay()), dom = await page.evaluate(() => new Date().getDate());
  const otherDom = dom === 1 ? 2 : 1;
  await page.evaluate(([w, m]) => localStorage.setItem('mis-tareas-habitos', JSON.stringify([
    { id: 'a', name: 'Gimnasio', kind: 'build', freq: 'weekly', days: [w, (w + 2) % 7], log: {} },
    { id: 'b', name: 'Finanzas', kind: 'build', freq: 'monthly', mdays: [m, 28], log: {} },
    { id: 'c', name: 'Beber agua', kind: 'build', freq: 'daily', log: {} },
  ])), [(dow + 1) % 7, otherDom]);
  await page.reload();
  await tab(page, 'habitos').click();
  await expect(page.locator('.hab', { hasText: 'Gimnasio' }).locator('.dots i')).toHaveCount(2);
  await expect(page.locator('.hab', { hasText: 'Beber agua' }).locator('.dots i')).toHaveCount(7);
  const fin = page.locator('.hab', { hasText: 'Finanzas' });
  await expect(fin.locator('.dots i')).toHaveCount(2);
  await expect(fin.locator('.dots i').first()).toHaveText(String(Math.min(otherDom, 28)));
  await expect(page.locator('#todayLabel')).toHaveText(dom === 28 ? '0 de 2 hoy' : '0 de 1 hoy');
  // En el formulario se eligen los días del mes
  await page.locator('.hab', { hasText: 'Finanzas' }).locator('[data-act="hedit"]').click();
  await expect(page.locator('#hMDaysField')).toBeVisible();
  await expect(page.locator('#hMDays [aria-pressed="true"]')).toHaveCount(2);
  await expect(page.locator('#hTargetField')).toBeHidden();
});

test('cada parte de una tarea grande tiene sus botones: editarla (fecha…) y borrarla sin entrar en la grande', async ({ page }) => {
  await seedParts(page);
  await page.locator('.xrow:not(.sub)', { hasText: 'Lenguajes' }).locator('.chev').click();
  // Editar una parte abre su propio formulario
  await page.locator('.xsub .xrow.sub', { hasText: 'Tema 2' }).locator('[data-act="tedit"]').click();
  await expect(page.locator('#title')).toHaveValue('Tema 2');
  await expect(page.locator('#partsField')).toBeHidden();
  await page.locator('#title').fill('Tema 2 bis');
  await page.locator('#title').press('Enter');
  await expect.poll(async () => (await saved(page)).find(t => t.id === 'L2')).toMatchObject({ title: 'Tema 2 bis', parentId: 'L' });
  // En la ficha, cada parte también: Más → Borrar
  await page.locator('.xsub .xrow.sub', { hasText: 'Tema 2 bis' }).locator('.xb').click();
  await page.locator('#detailBody .dlater summary').click();
  await page.locator('#detailBody li', { hasText: 'Tema 3' }).locator('[data-dact="pmore"]').click();
  await page.locator('#ctxBody [data-ctx="del"]').click();
  await expect.poll(async () => (await saved(page)).some(t => t.id === 'L3')).toBe(false);
});

test('en la Semana, lo que no tiene hora va plegado detrás de un botón y la tabla de horas se ve arriba', async ({ page }) => {
  const d = await isoOf(page, 0);
  await page.evaluate(d => { localStorage.setItem('cal-mode', 'semana'); localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'a', title: 'Estudiar tema 1', date: d, done: false, created: 1 }, { id: 'b', title: 'Estudiar tema 2', date: d, done: false, created: 2 }])); }, d);
  await page.reload();
  await tab(page, 'semana').click();
  await expect(page.locator('.cg-all .cchip')).toHaveCount(0);
  await expect(page.locator(`.cg-allcol[data-d="${d}"] .cg-cnt`)).toHaveText('2');
  await page.locator('.cg-tog').click();
  await expect(page.locator('.cg-all .cchip')).toHaveCount(2);
  await page.reload(); await tab(page, 'semana').click();
  await expect(page.locator('.cg-all .cchip')).toHaveCount(2); // se acuerda
  await page.locator('.cg-tog').click();
  await expect(page.locator('.cg-all .cchip')).toHaveCount(0);
});

test('en Sin hora, las partes de una misma tarea ese día van juntas y se despliegan', async ({ page }) => {
  const d = await isoOf(page, 0);
  await page.evaluate(d => { localStorage.setItem('cal-mode', 'semana'); localStorage.setItem('cal-allday', '1'); localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'P', title: 'Cálculo', date: '', done: false, created: 1 },
    { id: 'a', title: 'Tema 1', parentId: 'P', date: d, done: false, created: 2 }, { id: 'b', title: 'Tema 2', parentId: 'P', date: d, done: false, created: 3 },
    { id: 'c', title: 'Comprar pan', date: d, done: false, created: 4 }])); }, d);
  await page.reload();
  await tab(page, 'semana').click();
  const col = page.locator(`.cg-allcol[data-d="${d}"]`);
  await expect(col.locator('.cchip')).toHaveCount(2);
  await expect(col.locator('.cgrp')).toContainText('0/2 Cálculo');
  await col.locator('.cgrp').click();
  await expect(col.locator('.cpart')).toHaveText(['Tema 1', 'Tema 2']);
  await col.locator('.cgrp').click();
  await expect(col.locator('.cpart')).toHaveCount(0);
});

test('al cambiar el plan de estudio, las partes ya hechas pasan a la asignatura nueva', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 'P', title: 'Cálculo III', cat: 'estudio', date: '', done: false, created: 1 },
    { id: 'h', title: 'Tema 1 hecho', parentId: 'P', cat: 'estudio', date: '2026-12-05', done: true, doneAt: 1, created: 2 },
    { id: 'q', title: 'Tema 2 pendiente', parentId: 'P', cat: 'estudio', date: '2026-12-06', done: false, created: 3 }])));
  await page.reload();
  await page.evaluate(() => document.querySelector('#openIO').click());
  await page.locator('#ioFile').setInputFiles({ name: 'plan.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿Título;Parte de;Fecha;Categoría\nCálculo III;;;Estudio\nTema 3;Cálculo III;2030-01-07;Estudio\n') });
  await page.locator('[data-io-replace]').check();
  await page.locator('[data-io="doimport"]').click();
  const l = await saved(page), par = l.find(t => t.title === 'Cálculo III');
  expect(l.map(t => t.title).sort()).toEqual(['Cálculo III', 'Tema 1 hecho', 'Tema 3']);
  expect(par.id).not.toBe('P');
  expect(l.find(t => t.id === 'h').parentId).toBe(par.id);
});

test('en el móvil no hay textos ni botones que se pisen, en ninguna pantalla', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 375, height: 812 });
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  await page.evaluate(([t0, tm1, t3]) => {
    const L = [
      { id: 'a', title: 'Llamar a la secretaría de la facultad para preguntar por la convalidación', date: t0, time: '09:30', endTime: '10:00', flag: true, tags: ['uni'], notes: 'algo', done: false, created: 1 },
      { id: 'b', title: 'Reunión del grupo de prácticas en la biblioteca', date: t0, time: '17:00', endTime: '18:30', kind: 'evento', done: false, created: 2 },
      { id: 'c', title: 'Comprar pan', date: t0, done: false, created: 3 },
      { id: 'd', title: 'Atrasada con un título bastante largo', date: tm1, done: false, created: 4 },
      { id: 'e', title: 'Examen', date: t3, time: '10:00', endTime: '12:00', kind: 'evento', done: false, created: 5 },
      { id: 'P', title: 'Cálculo III', cat: 'estudio', date: '', notes: 'Examen el 8 de enero', done: false, created: 6 }];
    for (let k = 0; k < 14; k++) L.push({ id: 'p' + k, title: `Tema ${k + 1}: integrales dobles y cambio de variable (1/2)`, parentId: 'P', order: k, cat: 'estudio', date: k < 9 ? t0 : t3, minutes: 60, done: false, created: 10 + k });
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L));
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'h1', name: 'Leer 20 minutos antes de dormir sin el móvil', freq: 'daily', log: {}, created: 1 }, { id: 'h2', name: 'Llamar a la abuela', freq: 'monthly', target: 2, mdays: [1, 15], log: {}, created: 2 }]));
  }, [iso(0), iso(-1), iso(3)]);
  await page.reload();
  const found = {};
  const check = async (label, scope) => { await page.waitForTimeout(300); const o = await findOverlaps(page, scope); if (o.length) found[label] = o; };
  const go = v => page.evaluate(v => document.querySelector(`#tabs button[data-view="${v}"]`).click(), v);
  const act = sel => page.evaluate(sel => document.querySelector(sel)?.click(), sel);
  await go('hoy'); await check('Hoy');
  await act('.xrow button[data-act="gopen"]'); await check('Hoy desplegado');
  await act('[data-act="hoyedit"]'); await check('Editar hoy'); await act('[data-act="hoyedit"]');
  await go('semana'); await act('[data-act="calmode"][data-m="semana"]'); await check('Semana');
  await act('.cg-tog'); await act('.cgrp'); await check('Semana, sin hora abierto');
  await act('[data-act="calmode"][data-m="mes"]'); await check('Mes');
  await act('[data-act="calday"]'); await check('Día');
  await go('habitos'); await check('Hábitos');
  await go('sinfecha'); await check('Listas');
  await go('hechas'); await check('Progreso');
  await go('sinfecha'); await act('[data-act="lsel"][data-k="sinfecha"]'); await check('Sin fecha');
  await act('[data-act="lback"]'); await act('[data-k="mias"]'); await check('Mis listas'); await act('[data-act="lback"]'); await act('[data-k="proyectos"]'); await check('Proyectos'); await act('[data-act="lback"]'); await act('[data-act="lsel"][data-k="estudio"]'); await check('Estudio'); await act('.lrow.subj[data-act="details"]');
  await expect(page.locator('#detailSheet')).toHaveClass(/show/); await check('Detalle con partes', '#detailSheet');
  await act('#scrim'); await expect(page.locator('#detailSheet')).not.toHaveClass(/show/);
  await act('#fab'); await expect(page.locator('#taskSheet')).toHaveClass(/show/); await act('#quickRow [data-q="more"]'); await check('Nueva tarea', '#taskSheet');
  expect(found).toEqual({});
});

test('Semana en el móvil: hoy va ancho, cada bloque se lee con su nombre, entra entera sin desplazarse y tocando un día se abre', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-09T12:40:00+01:00'));
  await page.evaluate(() => { localStorage.setItem('cal-mode', 'semana');
    const L = [{ id: 'P1', title: 'Cálculo I', date: '' }, { id: 'P3', title: 'Cálculo III', date: '' }, { id: 'E', title: 'Examen de Cálculo III', date: '2026-12-11', time: '10:00', endTime: '12:00', kind: 'evento' },
      { id: 'a', title: 'Tema 1: integrales dobles', parentId: 'P1', date: '2026-12-09', time: '10:00', endTime: '11:00' }, { id: 'b', title: 'Tema 2', parentId: 'P3', date: '2026-12-10', time: '10:00', endTime: '11:00' }, { id: 'c', title: 'Tema 3', parentId: 'P1', date: '2026-12-10', time: '12:00', endTime: '13:00' }];
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L.map((t, i) => ({ cat: 'estudio', done: false, created: i + 1, ...t })))); });
  await page.reload(); await tab(page, 'semana').click();
  const blk = id => page.locator(`.cblk[data-id="${id}"]`), color = id => blk(id).evaluate(e => e.style.getPropertyValue('--c'));
  await expect(blk('a')).toContainText('Cálculo I'); await expect(blk('b')).toHaveText('Cálculo III'); await expect(blk('E')).toHaveText('Examen Cálculo III');
  const w = await page.locator('.cg-col').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().width))); expect(w[2]).toBeGreaterThan(w[3] * 3); expect(Math.max(...w.filter((_, i) => i !== 2)) - Math.min(...w)).toBeLessThanOrEqual(1); await expect(page.locator('.cg-day.today')).toHaveText('Miércoles 9');
  const [body, bar] = [await page.locator('.cg-body').boundingBox(), await page.locator('nav.tabbar').boundingBox()]; expect(body.y + body.height).toBeLessThanOrEqual(bar.y + 1);
  expect(await color('a')).toBe(await color('c')); expect(await color('b')).toBe(await color('E')); expect(await color('a')).not.toBe(await color('b'));
  await page.locator('.cg-day').nth(3).click();
  await expect(page.locator('.weeknav strong')).toContainText('Jueves, 10');
});

test('Hoy: lo que ya terminó no sale en rojo y el número de la pestaña es el mismo que el de la pantalla', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-09T12:40:00+01:00'));
  await page.evaluate(() => { const L = [{ id: 'a', title: 'Clase', date: '2026-12-09', time: '10:00', endTime: '12:00', kind: 'evento' }, { id: 'P', title: 'Lenguajes', date: '' }, { id: 'v', title: 'Llamar al banco', date: '2026-12-08' }];
    for (let k = 0; k < 4; k++) L.push({ id: 'p' + k, title: 'Parte ' + k, parentId: 'P', date: '2026-12-09' });
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L.map((t, i) => ({ done: false, created: i + 1, ...t }))));
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'h1', name: 'Leer', freq: 'daily', log: {}, created: 1 }, { id: 'h2', name: 'Gimnasio', freq: 'weekly', target: 2, days: [1, 3], log: {}, created: 2 }, { id: 'h3', name: 'Correr', freq: 'weekly', target: 2, log: {}, created: 3 }])); });
  await page.reload();
  await expect(page.locator('.hli.late')).toHaveCount(0); await expect(page.locator('.hli.past')).toContainText('terminó 12:00');
  await expect(page.locator('#todayLabel')).toHaveText('mié 9 dic · 3 por hacer');
  await expect(page.locator('[data-act=gohabits]')).toContainText('0 de 2'); // Correr no tiene días fijos: no se da por pendiente
  await tab(page, 'semana').click(); await expect(tab(page, 'hoy').locator('.badge')).toHaveText('3');
});

test('sin puntos, niveles, premios ni estimado vs real en ninguna pantalla', async ({ page }) => {
  await page.evaluate(() => { localStorage.setItem('mis-tareas-puntos', JSON.stringify({ goal: 100, days: { '2026-12-01': 300 }, focus: {} }));
    localStorage.setItem('mis-tareas-v1', JSON.stringify([{ id: 'a', title: 'Correr', cat: 'entreno', date: '', minutes: 30, focus: 45, points: 80, pts: 80, done: true, doneAt: Date.now(), created: 1 }, { id: 'b', title: 'Otra', cat: 'casa', date: '', points: 20, minutes: 20, done: false, created: 2 }])); });
  await page.reload();
  for (const v of ['hoy', 'semana', 'habitos', 'sinfecha', 'hechas']) { await tab(page, v).click(); await expect(page.locator('.inner').first()).not.toContainText(/⭐|punto|nivel \d|logro|estimado vs/i); }
  await expect(page.locator('#points, #ptsToday, #goalSheet, #rewardSheet, #openGoal, #openRewards')).toHaveCount(0);
  await page.evaluate(() => document.querySelector('[data-act="monthsum"]').click());
  await expect(page.locator('#monthBody')).toContainText('tipos al día'); await expect(page.locator('#monthBody')).not.toContainText(/puntos|objetivo|undefined|NaN/);
});

test('el año: el color de cada día va por cuántos tipos de cosas hiciste', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-09T12:40:00+01:00'));
  await page.evaluate(() => { const at = d => +new Date(d + 'T12:00:00+01:00');
    const L = [['entreno', '2026-12-07'], ['estudio', '2026-12-07'], ['casa', '2026-12-07'], ['casa', '2026-12-08'], ['casa', '2026-12-08']];
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L.map(([cat, d], i) => ({ id: 't' + i, title: 'T' + i, cat, date: d, done: true, doneAt: at(d), ptsDay: d, created: i + 1 }))));
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'h', name: 'Leer', freq: 'daily', log: { '2026-12-07': 1 }, created: 1, order: at('2026-12-01') },
      { id: 'r', name: 'Mañana', kind: 'routine', steps: [{ id: 's1', text: 'Agua', time: '08:00' }, { id: 's2', text: 'Ducha', time: '08:10' }], stepsDone: { '2026-12-07': ['s1'] }, log: {}, created: 1, order: at('2026-12-01') }])); });
  await page.reload(); await tab(page, 'hechas').click();
  const day = d => page.locator(`.year [data-d="${d}"]`);
  await expect(day('2026-12-07')).toHaveClass(/lv5/); await expect(day('2026-12-08')).toHaveClass(/lv1/); await expect(day('2026-12-09')).toHaveClass(/lv0/);
  await day('2026-12-07').click();
  await expect(page.locator('#dayDetail')).toContainText('5 tipos'); await expect(page.locator('#dayDetail')).toContainText('Rutinas');
});

test('Sin fecha: no sale lo que tiene fecha, tampoco una tarea grande con partes con fecha; y la flecha de volver sigue a la vista al bajar', async ({ page }) => {
  await page.evaluate(() => { const L = [{ id: 'P', title: 'Grande con fechas', date: '' }, { id: 'p1', title: 'Parte uno', parentId: 'P', date: '2030-01-01' }, { id: 'Q', title: 'Grande sin fechas', date: '' }, { id: 'q1', title: 'Parte libre', parentId: 'Q', date: '' },
      { id: 'D', title: 'Con día', date: '2030-01-02' }, { id: 'd1', title: 'Parte de con día', parentId: 'D', date: '' }];
    for (let i = 0; i < 40; i++) L.push({ id: 'x' + i, title: 'Suelta ' + i, date: '' });
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L.map((t, i) => ({ cat: 'casa', done: false, created: i + 1, ...t })))); });
  await page.reload(); await tab(page, 'sinfecha').click(); await page.locator('[data-act="lsel"][data-k="sinfecha"]').click();
  await expect(page.locator('#list')).toContainText('Grande sin fechas'); await expect(page.locator('#list')).toContainText('Suelta 39');
  for (const t of ['Grande con fechas', 'Parte uno', 'Con día', 'Parte de con día']) await expect(page.locator('#list')).not.toContainText(t);
  await page.locator('#scroller').evaluate(e => { e.scrollTop = e.scrollHeight; });
  const back = page.locator('[data-act="lback"]'); await expect(back).toBeInViewport({ ratio: 1 });
  expect((await back.boundingBox()).y).toBeLessThan(20);
  await back.click(); await expect(page.locator('#viewTitle')).toHaveText('Listas');
});

test('Estudio se vacía una sola vez: todo a la papelera (exámenes aparte), el resto no se toca y se puede recuperar', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00+01:00'));
  await page.evaluate(() => { const L = [{ id: 'P', title: 'Cálculo III', cat: 'estudio', date: '' }, { id: 'p1', title: 'Tema 1', cat: 'estudio', parentId: 'P', date: '2026-12-05', done: true, doneAt: 1796500000000, ptsDay: '2026-12-05' }, { id: 'p2', title: 'Tema 2', cat: 'estudio', parentId: 'P', date: '2030-01-05' },
      { id: 'E', title: 'Examen de GAP', cat: 'estudio', kind: 'evento', date: '2030-01-12', time: '10:00' }, { id: 'c', title: 'Fregar', cat: 'casa', date: '' }, { id: 'n', title: 'Nueva de estudio', cat: 'estudio', date: '', created: 1900000000000 }];
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L.map((t, i) => ({ done: false, created: i + 1, ...t })))); });
  await page.evaluate(() => localStorage.removeItem('mis-tareas-prefs')); await page.reload();
  await expect.poll(async () => (await saved(page)).map(t => t.id).sort()).toEqual(['c', 'n']);
  const trash = await page.evaluate(() => JSON.parse(localStorage.getItem('mis-tareas-trash')).map(r => [r.title, JSON.parse(r.data).length]));
  expect(trash).toEqual([['Estudio: exámenes y clases (1)', 1], ['Estudio: tareas (3)', 3]]);
  await page.evaluate(() => document.querySelector('#openTrash').click());
  await page.locator('#trashBody .lrow, #trashBody > .lrows > *').filter({ hasText: 'exámenes' }).locator('[data-tr="back"]').click();
  await page.reload(); await page.waitForTimeout(300);
  expect((await saved(page)).map(t => t.id).sort()).toEqual(['E', 'c', 'n']); // lo recuperado no se vuelve a vaciar
  await tab(page, 'hechas').click(); await expect(page.locator('.year [data-d="2026-12-05"]')).toHaveClass(/lv1/); // el día estudiado sigue contando
  await tab(page, 'sinfecha').click(); await expect(page.locator('#list')).toContainText('Estudio');
});

test('Hoy compacto: los huecos libres salen en una línea y, al tocarlos, se pone algo ahí; los hábitos se marcan sin salir', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-09T12:40:00+01:00'));
  await page.evaluate(() => { const L = [{ id: 'a', title: 'Biblioteca', time: '12:30', endTime: '13:30' }, { id: 'b', title: 'Dentista', time: '17:00', endTime: '17:30' }, { id: 'c', title: 'Correr', time: '17:40', endTime: '18:40' }, { id: 'x', title: 'Hecha uno', time: '08:00', endTime: '09:00', done: true, doneAt: 1 }, { id: 'y', title: 'Hecha dos', time: '09:00', endTime: '10:00', done: true, doneAt: 1 }];
    for (let k = 0; k < 9; k++) L.push({ id: 's' + k, title: 'Suelta ' + k });
    localStorage.setItem('mis-tareas-v1', JSON.stringify(L.map((t, i) => ({ date: '2026-12-09', done: false, created: i + 1, ...t }))));
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'h', name: 'Leer', freq: 'daily', log: {}, created: 1 }])); });
  await page.reload();
  await expect(page.locator('.hli.now')).toContainText('quedan 50 min');
  await expect(page.locator('.hgap')).toHaveCount(1); await expect(page.locator('.hgap')).toContainText('3 h 30 min libres'); // 10 minutos entre dos cosas no es un hueco
  await expect(page.locator('.hli.done')).toHaveCount(0); await page.locator('.hold').click(); await expect(page.locator('.hli.done')).toHaveCount(2);
  await expect(page.locator('.xlist .xrow')).toHaveCount(6); await page.getByRole('button', { name: 'Ver las 9' }).click(); await expect(page.locator('.xlist .xrow')).toHaveCount(9);
  await page.locator('.hh1', { hasText: 'Leer' }).click(); await expect(page.locator('[data-act=gohabits]')).toContainText('1 de 1');
  await page.locator('.hgap').click(); await expect(page.locator('#taskSheet')).toHaveClass(/show/);
  await expect(page.locator('#time')).toHaveValue('13:30'); await expect(page.locator('#endTime')).toHaveValue('14:30'); await expect(page.locator('#date')).toHaveValue('2026-12-09');
});

test('Listas: lo suelto se completa desde el bloque grande, y se crea dentro de Proyectos y de Mis listas', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('mis-tareas-v1', JSON.stringify([1, 2, 3, 4].map(i => ({ id: 't' + i, title: 'Idea ' + i, date: '', done: false, created: i })))));
  await page.reload(); await tab(page, 'sinfecha').click();
  await expect(page.locator('.lbrow')).toHaveCount(3); await expect(page.locator('.lbh')).toContainText('4');
  await page.getByRole('button', { name: 'Completar: Idea 1' }).click();
  await expect.poll(async () => (await saved(page)).find(t => t.id === 't1').done).toBe(true); await expect(page.locator('.lbh')).toContainText('3');
  await expect(page.locator('[data-act="pnew"], [data-act="fnew"]')).toHaveCount(0); await page.locator('.ltile', { hasText: 'Mis listas' }).click(); await expect(page.locator('[data-act="fnew"]')).toBeVisible(); await page.locator('[data-act="lback"]').click(); await page.locator('.ltile', { hasText: 'Proyectos' }).click(); await page.locator('[data-act="pnew"]').click(); await expect(page.locator('#projSheet')).toHaveClass(/show/);
});

test('Hábitos: tocar el nombre lo edita, «He caído» se marca y se quita, y los de contar suman con el círculo', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'q', name: 'Scrollear', kind: 'quit', freq: 'daily', log: {}, created: 1 }, { id: 'v', name: 'Vasos', kind: 'build', freq: 'daily', qty: 3, log: {}, created: 2 }])));
  await page.reload(); await tab(page, 'habitos').click();
  const q = page.locator('.hab', { hasText: 'Scrollear' }), v = page.locator('.hab', { hasText: 'Vasos' });
  await q.locator('.hfall').click(); await expect(q.locator('.dots i.bad')).toHaveCount(1); await q.locator('.hfall').click(); await expect(q.locator('.dots i.bad')).toHaveCount(0);
  for (let i = 0; i < 3; i++) await v.locator('.hcheck').click();
  await expect(v.locator('.dots i.on')).toHaveCount(1); await expect(page.locator('#todayLabel')).toHaveText('1 de 2 hoy');
  await q.locator('.hname').click(); await expect(page.locator('#hName')).toHaveValue('Scrollear');
});

// Ajustes → Tu año en números
const yearSet = async page => { await page.evaluate(() => document.querySelector('#openYear').click()); await expect(page.locator('#yearSheet')).toHaveClass(/show/); };
const Wr = (page, t) => page.evaluate(t => JSON.parse(localStorage.getItem('mis-tareas-wraps') || '[]').find(w => w.title === t), t);

test('Tu año en números: se elige en Ajustes, sale de lo completado, se ve a pantalla completa y se guarda como imagen', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-01T12:00:00+01:00'));
  await page.evaluate(() => localStorage.setItem('mis-tareas-v1', JSON.stringify([1, 2, 3].map(i => ({ id: 'a' + i, title: 'Pasar la aspiradora', cat: 'casa', date: '2026-10-0' + i, time: '10:00', endTime: '10:20', done: true, doneAt: +new Date(`2026-10-0${i}T12:00`), created: i })))));
  await page.reload(); await tab(page, 'hoy').click(); await expect(page.locator('#list')).not.toContainText('Tu año en números');
  await yearSet(page); await page.locator('#yearBody .chip', { hasText: 'aspiradora' }).click(); await expect(page.locator('.yrow', { hasText: 'aspiradora' })).toContainText('Nada todavía en 2027');
  // A mano, lo de antes de usar la app: 20 flexiones, 2 veces a la semana, en 2026
  await page.locator('[data-y="new"]').click(); await page.locator('#wpName').fill('flexiones'); await page.locator('[data-wk="cant"]').click(); await page.locator('#wrapSheet [type=submit]').click(); await expect(page.locator('#wpMsg')).toContainText('Falta');
  await page.locator('#wpUnit').fill('flexiones'); await page.locator('#wpHand summary').click(); await page.locator('[data-wy="2026"]').click(); await page.locator('[data-wm="calc"]').click(); await page.locator('#wpEach').fill('20'); await page.locator('#wpTimes').fill('2'); await expect(page.locator('#wpOut')).toContainText('2.086 flexiones');
  await page.locator('#wrapSheet [type=submit]').click(); await expect(page.locator('#yearSheet')).toHaveClass(/show/); expect((await Wr(page, 'Flexiones')).y).toEqual({ 2026: 2086 });
  await page.locator('[data-y="app"][data-id="tareas"]').click();
  // En enero, el año que acaba de terminar asoma en Progreso
  await page.evaluate(() => document.querySelector('#yearSheet [data-back]').click()); await page.locator('#menuSheet [data-close]').click(); await tab(page, 'hechas').click(); await page.locator('[data-act="wrapplay"]').click();
  const v = page.locator('#wrapView'), next = v.locator('.wnext'), seen = []; await expect(v).toContainText('2026');
  for (let i = 0; i < 12 && await next.isEnabled(); i++) { await next.click(); seen.push(await v.innerText()); }
  const all = seen.join('|'); expect(all).toContain('Días con algo hecho'); expect(all).toContain('1 h'); expect(all).toContain('2.086'); expect(all).not.toContain('Tareas hechas');
  await page.evaluate(() => { navigator.canShare = () => false; }); // en el iPhone se abre el menú de compartir; aquí, se descarga
  const dl = page.waitForEvent('download'); await v.locator('[data-w="image"]').click(); expect((await dl).suggestedFilename()).toBe('mi-2026.png');
  await v.locator('.wx').click(); await expect(v).toBeHidden();
  await page.clock.setFixedTime(new Date('2027-03-01T12:00:00+01:00')); await page.reload(); await tab(page, 'hechas').click(); await expect(page.locator('[data-act="wrapplay"]')).toHaveCount(0);
});

test('Tu año en números: cantidades del texto o preguntando al completar, tiempo, hábitos y pasos de rutinas, sin contar dos veces', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-10T12:00:00+01:00')); const D = '2027-02-10';
  await page.evaluate(() => { const at = +new Date('2027-02-01T12:00:00+01:00'), d = (id, title, o) => ({ id, title, date: '2027-02-01', done: true, doneAt: at, ptsDay: '2027-02-01', created: 1, ...o });
    localStorage.setItem('mis-tareas-v1', JSON.stringify([d('1', '15 dominadas'), d('2', 'Dominadas 3x4'), d('3', 'Aspirar el coche', { minutes: 25 }), { id: '4', title: 'Dominadas', date: '2027-02-10', created: 2 }, { id: '5', title: 'Comprar pan', date: '2027-02-10', created: 3 },
      { id: 'L', title: 'Pasar la aspiradora', created: 4, minutes: 15, loop: 7, loopLog: { '2027-02-03': 15 } }, d('Lh', 'Pasar la aspiradora', { minutes: 15, loop: 7, loopId: 'L', nextId: 'L', ptsDay: '2027-02-03' })]));
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'D', name: 'Ducha', kind: 'build', freq: 'daily', log: { '2026-12-30': 1, '2027-02-08': 1, '2027-02-09': 1 }, created: 1 }, { id: 'F', name: 'Flexiones', kind: 'build', freq: 'daily', qty: 20, unit: 'flexiones', whole: true, log: { '2027-02-09': 1 }, counts: { '2027-02-09': 33 }, created: 2 },
      { id: 'R', name: 'Gimnasio', kind: 'routine', freq: 'daily', log: {}, created: 3, steps: [{ id: 'a', time: '', text: 'Dominadas' }, { id: 'b', time: '', text: '10 flexiones' }], stepsDone: { '2027-02-08': ['b'] } }]));
    localStorage.setItem('mis-tareas-wraps', JSON.stringify([{ id: 'w1', title: 'Dominadas', kind: 'veces', unit: 'dominadas', order: 1, y: {} }, { id: 'w2', title: 'Aspiradora', kind: 'tiempo', unit: '', words: 'aspiradora, aspirar', order: 2, y: {} }, { id: 'w3', title: 'Flexiones', kind: 'veces', unit: 'flexiones', order: 3, y: { 2027: 100 } }])); });
  await page.reload(); await tab(page, 'hoy').click(); const ask = page.locator('#amtSheet'), row = n => page.locator('.yrow', { hasText: n });
  await yearSet(page); await expect(row('Dominadas')).toContainText('27 dominadas'); await expect(row('Aspiradora')).toContainText('40 min'); await expect(row('Flexiones')).toContainText('143 flexiones');
  await page.locator('#yearBody .chip', { hasText: 'Ducha' }).click(); await expect(row('Ducha')).toContainText('2 veces');
  await row('Dominadas').click(); await expect(page.locator('#wpFrom')).toContainText('Dominadas 3x4: 12'); await page.locator('#wrapSheet [data-back]').click(); await page.locator('#yearSheet [data-back]').click(); await page.locator('#menuSheet [data-close]').click();
  // Lo normal no pregunta; lo que se cuenta por cantidad y no dice cuántas, sí
  await page.getByRole('button', { name: 'Completar: Comprar pan' }).click(); await page.waitForTimeout(200); await expect(ask).not.toHaveClass(/show/);
  await page.getByRole('button', { name: 'Completar: Dominadas' }).first().click(); await expect(ask).toHaveClass(/show/); await page.locator('#amtN').fill('7'); await page.keyboard.press('Enter'); await expect(ask).not.toHaveClass(/show/);
  expect((await saved(page)).find(t => t.id === '4').amt).toBe(7);
  await page.locator('.rtrow .chev').click(); await page.locator('.rst', { hasText: 'Dominadas' }).locator('.ck').click(); await expect(ask).toHaveClass(/show/); await page.locator('#amtN').fill('9'); await page.keyboard.press('Enter'); await expect(ask).not.toHaveClass(/show/);
  await page.reload(); await yearSet(page); await expect(row('Dominadas')).toContainText('43 dominadas');
  // Cerrar la pregunta sin contestar no impide que pregunte la próxima vez
  await page.locator('#yearSheet [data-back]').click(); await page.locator('#menuSheet [data-close]').click(); await tab(page, 'hoy').click();
  const step = page.locator('.rst', { hasText: 'Dominadas' }).locator('.ck'); if (!await step.count()) await page.locator('.rtrow .chev').click();
  await step.click(); await step.click(); await expect(ask).toHaveClass(/show/); await page.locator('#amtNo').click(); await expect(ask).not.toHaveClass(/show/);
  await step.click(); await step.click(); await expect(ask).toHaveClass(/show/);
});

test('Hábitos con cuenta: un toque apunta lo normal, y se cambia la cantidad', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-10T12:00:00+01:00'));
  await page.evaluate(() => { const b = (id, name, qty, unit, order) => ({ id, name, kind: 'build', freq: 'daily', log: {}, created: 1, order, ...(qty ? { qty, unit, whole: true } : {}) });
    localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ ...b('L', 'Leer un rato', 10, 'páginas', 1), log: { '2027-02-08': 1, '2027-02-09': 1 }, counts: { '2027-02-08': 10, '2027-02-09': 10 } }, b('D', 'Ducha', 0, '', 2), b('A', 'Pasar la aspiradora', 15, 'min', 3), b('F', 'Flexiones', 20, 'flexiones', 4), b('O', 'Dominadas', 5, 'dominadas', 5)]));
    localStorage.setItem('mis-tareas-wraps', JSON.stringify([{ id: 'm', title: 'Flexiones', kind: 'veces', unit: 'flexiones', order: 1, y: { 2027: 100 } }])); });
  await page.reload(); await tab(page, 'habitos').click();
  const H = async n => page.evaluate(n => JSON.parse(localStorage.getItem('mis-tareas-habitos')).find(h => h.name === n), n), T = '2027-02-10';
  const row = n => page.locator('.hab', { hasText: n });
  await row('Flexiones').locator('.hcheck').click(); expect((await H('Flexiones')).counts[T]).toBe(20);
  await row('Flexiones').locator('.hamt').click(); await row('Flexiones').locator('.hcb.plus').click(); await expect(row('Flexiones').locator('.hamt')).toContainText('21 flexiones hoy');
  await row('Ducha').locator('.hcheck').click(); await row('aspiradora').locator('.hcheck').click(); expect((await H('Pasar la aspiradora')).counts[T]).toBe(15);
  await row('Dominadas').locator('.hcheck').click(); await row('Dominadas').locator('.hcheck').click(); expect((await H('Dominadas')).log[T]).toBeUndefined(); // otro toque lo quita
  await tab(page, 'hoy').click(); await page.locator('.hh1', { hasText: 'Leer un rato' }).click(); await expect(page.locator('.hh1', { hasText: 'Leer un rato' })).toContainText('10 páginas');
  // Poner cantidad a mano en un hábito
  await tab(page, 'habitos').click(); await row('Ducha').locator('.hname').click(); await page.locator('[data-meas="min"]').click(); await page.locator('#hQty').fill('10'); await page.locator('#hSave').click();
  expect(await H('Ducha')).toMatchObject({ qty: 10, unit: 'min', counts: { [T]: 10 } });
  await page.reload(); await tab(page, 'habitos').click(); await expect(row('Ducha').locator('.hamt')).toContainText('10 min hoy');
});

test('Vuelve cuando la hago: queda hecha ese día, se pone otra vez contando desde hoy, se ordena por lo que toca y se suma al año', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-17T12:00:00+01:00'));
  await page.evaluate(() => localStorage.setItem('mis-tareas-v1', JSON.stringify([
    { id: 's', title: 'Cambiar las sábanas', cat: 'casa', created: 1, loop: 14, loopLog: { '2027-03-14': 0 } },
    { id: 'n', title: 'Limpiar la nevera', cat: 'casa', created: 2, loop: 0, loopLog: { '2027-01-10': 0 } },
    { id: 'r', title: 'Regar', cat: 'casa', created: 3, loop: 7, loopLog: { '2027-03-11': 0 } }])));
  await page.evaluate(() => localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'F', name: 'Fregar el suelo', kind: 'build', freq: 'weekly', target: 1, qty: 20, unit: 'min', whole: true, log: { '2027-03-01': 1 }, counts: { '2027-03-01': 20 }, created: 1 }])));
  await page.reload(); await tab(page, 'sinfecha').click(); await expect(page.locator('.lbig')).not.toContainText('sábanas');
  await page.locator('.ltile', { hasText: 'Cada cierto tiempo' }).click(); await expect(page.locator('.vrow')).toHaveCount(3);
  await expect(page.locator('.vrow').first()).toContainText('Regar'); await expect(page.locator('.vrow').last()).toContainText('nevera');
  // Nueva
  await page.locator('[data-act="loopnew"]').click(); await expect(page.locator('#loopOpts')).toBeVisible(); await page.locator('#title').fill('Pasar la aspiradora');
  await page.locator('#loopN').fill('10'); await page.locator('#loopLast').fill('2027-03-06'); await page.locator('#minutes').evaluate(e => { e.value = '15'; }); await page.locator('#taskSheet [type=submit]').first().click();
  const row = page.locator('.vrow', { hasText: 'aspiradora' }); await expect(row).toContainText('hace 11 días · cada 10 días'); await expect(page.locator('.vrow').first()).toContainText('aspiradora');
  // En Hoy sale porque ya toca; al tacharla queda hecha hoy y vuelve a la lista
  await tab(page, 'hoy').click(); await expect(page.locator('.vrow')).toHaveCount(1); await page.locator('.vrow .ck').click();
  await expect(page.locator('.vrow')).toHaveCount(0); await expect(page.locator('.xrow.done', { hasText: 'aspiradora' })).toHaveCount(1); await expect(page.locator('#toastText')).toContainText('27 de marzo');
  const T = () => page.evaluate(() => JSON.parse(localStorage.getItem('mis-tareas-v1')).filter(t => t.title === 'Pasar la aspiradora').map(t => [t.done, t.date, t.loopLog?.['2027-03-17'] ?? null]));
  expect(await T()).toEqual([[true, '2027-03-17', null], [false, '', 15]]);
  // Desmarcar no deja dos; volver a marcar, tampoco
  await page.locator('.xrow.done .ck').click(); expect(await T()).toEqual([[false, '', null]]); await page.locator('.vrow .ck').click(); await page.locator('#toastUndo').click(); expect(await T()).toEqual([[false, '', null]]); await page.locator('.vrow .ck').click();
  await page.reload(); await yearSet(page); await page.locator('#yearBody .chip', { hasText: 'aspiradora' }).click(); await expect(page.locator('.yrow', { hasText: 'aspiradora' })).toContainText('15 min'); await page.locator('#yearSheet [data-back]').click(); await page.locator('#menuSheet [data-close]').click();
  // Un hábito semanal se convierte sin perder lo que llevaba
  await tab(page, 'habitos').click(); await page.locator('.hname', { hasText: 'Fregar' }).click(); await page.locator('#hToLoop').click();
  await expect(page.locator('.vrow', { hasText: 'Fregar' })).toContainText('hace 16 días · cada semana'); await yearSet(page); await page.locator('#yearBody .chip', { hasText: 'Fregar' }).click(); await expect(page.locator('.yrow', { hasText: 'Fregar' })).toContainText('20 min'); await page.locator('#yearSheet [data-back]').click(); await page.locator('#menuSheet [data-close]').click();
  // Editarla y que deje de volver
  await page.locator('.vrow [data-act="tedit"][data-id="r"]').click(); await expect(page.locator('#repeat')).toHaveValue('vuelve');
  await page.locator('#repeat').selectOption(''); await page.locator('#taskSheet [type=submit]').first().click(); await expect(page.locator('.vrow [data-id="r"]')).toHaveCount(0);
});

test('Ficha sin Más opciones; ⋯ mueve a un proyecto (también a uno nuevo) y Proyectos los junta', async ({ page }) => {
  await page.evaluate(() => { localStorage.setItem('mis-tareas-v1', JSON.stringify([{ id: 'a', title: 'Pintar', date: '', created: 1, notes: 'color azul', loc: 'Casa', tags: ['x'], remind: null }, { id: 'a1', title: 'Comprar pintura', parentId: 'a', date: '', created: 2 }, { id: 'b', title: 'Otra', date: '', created: 3 }]));
    localStorage.setItem('mis-tareas-projects', JSON.stringify([{ id: 'P', name: 'Mudanza', color: 'azul', order: 1, done: false }])); });
  await page.reload(); await tab(page, 'sinfecha').click(); await page.locator('[data-k="sinfecha"]').click();
  const T = async id => (await saved(page)).find(t => t.id === id);
  await page.locator('[data-act="tmenu"][data-id="a"]').click(); await page.locator('[data-ctx="move"]').click(); await page.locator('[data-ctx="to"]', { hasText: 'Mudanza' }).click();
  await expect.poll(async () => [(await T('a')).project, (await T('a1')).project]).toEqual(['P', 'P']);
  await page.locator('[data-act="tmenu"][data-id="b"]').click(); await page.locator('[data-ctx="move"]').click(); await page.locator('[data-ctx="tonew"]').click(); await page.locator('#projName').fill('Viaje'); await page.locator('#projSheet [type=submit]').click();
  await expect.poll(async () => !!(await T('b')).project).toBe(true);
  await page.locator('[data-act="lback"]').click(); await page.locator('.ltile', { hasText: 'Proyectos' }).click(); await expect(page.locator('.pcard2')).toHaveCount(2);
  await page.locator('.pcard2', { hasText: 'Mudanza' }).click(); await page.locator('[data-act="tedit"][data-id="a"]').click();
  await expect(page.locator('#moreOpts, #tplSave, #timerBtn')).toHaveCount(0); for (const f of ['#loc', '#notes']) await expect(page.locator(f)).toBeVisible(); await expect(page.locator('#remindField')).toBeHidden(); // solo lo que ya tenía
  await page.locator('#title').fill('Pintar todo'); await page.locator('#submitBtn').click();
  await expect.poll(async () => { const t = await T('a'); return [t.title, t.project, t.loc, t.notes, t.tags]; }).toEqual(['Pintar todo', 'P', 'Casa', 'color azul', ['x']]); // lo que ya tenía no se pierde
  // Una nueva creada dentro del proyecto se queda en él
  await page.locator('#fab').click(); await page.locator('#title').fill('Cajas'); await page.keyboard.press('Enter'); await expect.poll(async () => (await saved(page)).find(t => t.title === 'Cajas')?.project).toBe('P');
  await page.locator('[data-act="lback"]').click(); await expect(page.locator('.pcard2')).toHaveCount(2); await page.locator('[data-act="lback"]').click(); await expect(page.locator('.lbig')).toBeVisible();
});

test('Rutinas en Hoy: se despliegan ahí mismo y cada paso se marca, se edita, se duplica y se borra', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-17T07:05:00+01:00'));
  await page.evaluate(() => localStorage.setItem('mis-tareas-habitos', JSON.stringify([{ id: 'R', name: 'Mañana', kind: 'routine', freq: 'daily', log: {}, created: 1, steps: [{ id: '1', time: '07:00', text: 'Cama' }, { id: '2', time: '07:10', text: 'Ducha' }, { id: '3', time: '07:30', text: 'Desayuno' }] }])));
  await page.reload(); await tab(page, 'hoy').click();
  const H = () => page.evaluate(() => JSON.parse(localStorage.getItem('mis-tareas-habitos'))[0]), rows = page.locator('.rst');
  await expect(rows).toHaveCount(0); await page.locator('.hli .tlb', { hasText: 'Mañana' }).click(); await expect(rows).toHaveCount(3); await expect(page.locator('#detailSheet')).not.toHaveClass(/show/);
  await rows.nth(0).locator('.ck').click(); await expect(rows.nth(0)).toHaveClass(/done/);
  await rows.nth(1).locator('[data-act="stepedit"]').click(); await page.locator('#stepText').fill('Ducha fría'); await page.locator('#stepTime').fill('07:40'); await page.locator('#stepSheet [type=submit]').click();
  await expect(rows.nth(2)).toContainText('07:40'); await expect(rows.nth(2)).toContainText('Ducha fría');
  await rows.nth(1).locator('[data-act="stepmenu"]').click(); await page.locator('[data-ctx="sdup"]').click(); await expect(rows).toHaveCount(4);
  await rows.nth(1).locator('[data-act="stepmenu"]').click(); await page.locator('[data-ctx="sdel"]').click(); await expect(rows).toHaveCount(3); await page.locator('#toastUndo').click(); await expect(rows).toHaveCount(4);
  await page.locator('.rt-foot [data-act="stepedit"]').click(); await page.locator('#stepText').fill('Salir'); await page.locator('#stepTime').fill('08:00'); await page.locator('#stepSheet [type=submit]').click(); await expect(rows).toHaveCount(5);
  expect((await H()).steps.map(s => s.text)).toEqual(['Cama', 'Desayuno', 'Desayuno', 'Ducha fría', 'Salir']); expect((await H()).log['2027-03-17']).toBeUndefined();
  await page.locator('#list .ck[data-act="rall"]').click(); await expect.poll(async () => (await H()).log['2027-03-17']).toBe(1);
});

test('Rutina de todos los días a cualquier hora: se crea sin horas, sale en Hoy aparte y se despliega', async ({ page }) => {
  await page.reload(); await tab(page, 'habitos').click(); await page.locator('#fab').click(); await page.locator('#hKind [data-v="routine"]').click();
  await page.locator('#hName').fill('Cuidarme'); await page.locator('[data-rt=""]').click();
  for (const t of ['Crema', 'Estirar', 'Agua']) { await page.locator('#hStepAdd').click(); await page.locator('#hSteps [data-st="text"]').last().fill(t); }
  await expect(page.locator('#hSteps input[type=time]').first()).toBeHidden(); await page.locator('#hSave').click(); await expect(page.locator('.hab', { hasText: 'Cuidarme' })).toContainText('A cualquier hora');
  await tab(page, 'hoy').click(); const r = page.locator('.rtrow', { hasText: 'Cuidarme' }), st = page.locator('.rst'); await expect(r).toContainText('0/3 pasos'); await expect(page.locator('.hli', { hasText: 'Cuidarme' })).toHaveCount(0);
  await r.locator('.chev').click(); await expect(st).toHaveText([/Crema/, /Estirar/, /Agua/]);
  await st.nth(2).locator('[data-act="stepmenu"]').click(); await page.locator('[data-ctx="sup"]').click(); await expect(st).toHaveText([/Crema/, /Agua/, /Estirar/]);
  await st.nth(0).locator('.ck').click(); await expect(r).toContainText('1/3 pasos'); await page.reload(); await tab(page, 'hoy').click(); await expect(r).toContainText('1/3 pasos');
  await r.locator('.ck').click(); await expect(r).toHaveClass(/done/);
  await tab(page, 'semana').click(); await page.locator('[data-act="calmode"][data-m="mes"]').click(); // la agenda no se rompe con una rutina sin hora
  await tab(page, 'habitos').click(); await page.locator('.hname', { hasText: 'Cuidarme' }).click(); await expect(page.locator('[data-rt=""]')).toHaveAttribute('aria-pressed', 'true');
});
