import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const today = L.todayISO();
const d = n => L.addDays(today, n);

test('fechas: sumar días, lunes de la semana y meses', () => {
  assert.equal(L.addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(L.mondayOf('2026-11-08'), '2026-11-02'); // domingo → lunes anterior
  assert.equal(L.mondayOf('2026-11-09'), '2026-11-09');
  assert.equal(L.dim(2028, 1), 29); // febrero bisiesto
  assert.equal(L.monthDate('2026-01-31', 1, 31), '2026-02-28'); // el 31 en febrero → último día
  assert.equal(L.monthDate('2026-03-10', 0, -1), '2026-03-31'); // -1 = último día del mes
  assert.equal(L.toMin('07:15'), 435);
});

test('repeticiones: siguiente fecha nunca en el pasado', () => {
  assert.equal(L.nextDate({ repeat: 'diario', date: d(-5) }), d(1));
  assert.equal(L.nextDate({ repeat: 'semanal', date: today }), d(7));
  // días concretos: el siguiente que toque, después de hoy
  const t = { repeat: 'dias', days: [1, 4], date: today };
  const n = L.nextDate(t);
  assert.ok(n > today);
  assert.ok([1, 4].includes(L.parseISO(n).getDay()));
  // con fecha de fin pasada ya no hay siguiente
  assert.equal(L.nextDate({ repeat: 'diario', date: today, until: today }), null);
});

test('repeticiones: un día concreto de cada mes', () => {
  assert.equal(L.stepDate({ repeat: 'mensual', monthDay: 1 }, '2026-11-01'), '2026-12-01');
  assert.equal(L.stepDate({ repeat: 'mensual', monthDay: -1 }, '2026-01-31'), '2026-02-28');
  const t = { repeat: 'mensual', monthDay: 15, date: '2026-11-20' };
  L.alignStart(t); assert.equal(t.date, '2026-12-15'); // el 15 ya pasó → el del mes siguiente
  const w = { repeat: 'dias', days: [1], date: '2026-11-08' }; // domingo → lunes
  L.alignStart(w); assert.equal(w.date, '2026-11-09');
});

test('hábitos: racha diaria, semanal y récord', () => {
  const h = { kind: 'build', freq: 'daily', log: { [d(-2)]: 1, [d(-1)]: 1, [today]: 1, [d(-5)]: 1 } };
  assert.equal(L.habitStreak(h), 3);
  // si hoy aún no lo has hecho, la racha de ayer sigue viva
  assert.equal(L.habitStreak({ ...h, log: { [d(-2)]: 1, [d(-1)]: 1 } }), 2);
  assert.equal(L.habitBest({ log: { '2026-01-01': 1, '2026-01-02': 1, '2026-01-03': 1, '2026-01-10': 1 } }), 3);
  // "caer" (-1) rompe la racha de un hábito para dejar
  assert.equal(L.habitStreak({ kind: 'quit', freq: 'daily', log: { [d(-1)]: -1, [today]: 1 } }), 1);
  const mon = L.mondayOf(today);
  const wk = { kind: 'build', freq: 'weekly', target: 2, log: { [L.addDays(mon, -7)]: 1, [L.addDays(mon, -6)]: 1 } };
  assert.equal(L.habitStreak(wk), 1);
});

test('rutinas: los días que no tocan no rompen la racha', () => {
  const only = [L.parseISO(d(-1)).getDay(), L.parseISO(d(-8)).getDay()];
  const h = { kind: 'routine', days: [...new Set(only)], log: { [d(-1)]: 1, [d(-8)]: 1 } };
  assert.ok(L.habitStreak(h) >= 2);
  assert.equal(L.applies({ kind: 'routine', days: [1] }, '2026-11-09'), true);
  assert.equal(L.applies({ kind: 'routine', days: [1] }, '2026-11-08'), false);
});

test('sueño: hora de acostarse, de levantarse y horas dormidas', () => {
  const h = { bed: '23:30', wakeWk: '07:15', wakeWe: '08:15', hours: 7.5, tol: 15 };
  const lunes = '2026-11-09', sabado = '2026-11-14';
  assert.equal(L.judgeSleep(h, lunes, '23:40', '07:15').ok, true);
  const tarde = L.judgeSleep(h, lunes, '00:20', '07:10');
  assert.equal(tarde.ok, false);
  assert.equal(tarde.slept, 410);
  assert.ok(tarde.fails.includes('te acostaste tarde'));
  assert.equal(L.judgeSleep(h, sabado, '23:30', '08:10').ok, true); // fin de semana: hasta las 8:15
  assert.equal(L.judgeSleep(h, lunes, '23:30', '08:10').ok, false);
});

test('textos: duración, etiquetas y repetición', () => {
  assert.equal(L.fmtDur(25), '25 min');
  assert.equal(L.fmtDur(90), '1 h 30 min');
  assert.equal(L.fmtDur(120), '2 h');
  assert.equal(L.normTag(' @Cálculo Uno '), 'cálculo-uno');
  assert.equal(L.repeatLabel({ repeat: 'dias', days: [1, 3, 5] }), 'L X V');
  assert.equal(L.repeatLabel({ repeat: 'mensual', monthDay: -1 }), 'Último día de cada mes');
  assert.equal(L.esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
});

test('tu año en números: totales, números grandes, frases y cuadraditos', () => {
  assert.equal(L.yearTotal(20, 2, 'semana', 12), 2086);
  assert.equal(L.yearTotal(10, 1, 'dia', 12), 3650);
  assert.equal(L.yearTotal(30, 4, 'mes', 6), 720);
  assert.equal(L.yearTotal(15, 40, 'total', 3), 600);
  assert.equal(L.miles(3650), '3.650'); assert.equal(L.miles(1234567), '1.234.567'); assert.equal(L.miles(2.5), '2,5'); assert.equal(L.miles(40), '40');
  assert.equal(L.yearBig('tiempo', 45), '45 min'); assert.equal(L.yearBig('tiempo', 1040), '17 h 20 min'); assert.equal(L.yearBig('tiempo', 7230), '121 h'); assert.equal(L.yearBig('veces', 3650), '3.650');
  assert.equal(L.yearFact('veces', 3650, '', 365), 'Más o menos 10 al día, todos los días.'); assert.equal(L.yearFact('veces', 52, '', 365), 'Más o menos 1 a la semana.');
  assert.equal(L.yearFact('veces', 5, '', 365), '1 cada 73 días.'); assert.equal(L.yearFact('tiempo', 1040, '', 365), 'Como ver 8 películas seguidas.'); assert.equal(L.yearFact('tiempo', 4320, '', 365), 'Son 3 días enteros, con sus noches.');
  assert.deepEqual(L.yearSquares('veces', 3650), { each: 50, label: '50', n: 73 }); assert.deepEqual(L.yearSquares('tiempo', 1040), { each: 10, label: '10 minutos', n: 104 });
  assert.equal(L.daysOfYear(2028), 366);
});

test('tareas que vuelven: cuentan desde la última vez y aprenden cada cuánto', () => {
  const t = { loop: 7, loopLog: { [d(-8)]: 15 } }, i = L.loopInfo(t);
  assert.equal(i.days, 8); assert.ok(i.due); assert.equal(i.next, d(-1));
  assert.equal(L.loopInfo({ loop: 7, loopLog: { [d(-6)]: 0 } }).due, false);
  assert.equal(L.loopInfo({ loop: 7, loopLog: {} }).due, true); // sin hacer todavía: toca
  assert.equal(L.loopInfo({ loop: 0, loopLog: { [d(-90)]: 0 } }).due, false); // cuando haga falta: no insiste
  assert.equal(L.loopInfo({ loop: 7, loopLog: { [d(-30)]: 0, [d(-19)]: 0, [d(-8)]: 0 } }).usual, 11);
  assert.match(L.loopText({ loop: 7, loopLog: { [d(-30)]: 0, [d(-19)]: 0, [d(-8)]: 0 } }), /hace 8 días · cada semana · sueles cada 11 días/);
  assert.equal(L.loopInfo({ loop: 7, loopLog: {}, loopLast: d(-2) }).days, 2);
});
