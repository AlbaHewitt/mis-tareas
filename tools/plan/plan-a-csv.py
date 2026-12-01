# Convierte el texto del plan de estudio (una fila por día: "Asignatura (horas): qué toca. …")
# en un CSV para importar en Mis Tareas: cada asignatura es una tarea y cada día, una parte suya.
# Uso: python3 tools/plan/plan-a-csv.py plan.txt privado/plan-estudio.csv
import re, sys, csv, io
lines = open(sys.argv[1]).read().split('\n')
MES = {'nov': 11, 'dic': 12, 'ene': 1}
SUBJ = ['Cálculo III', 'Cálculo I', 'Algorítmica', 'Lenguajes', 'Inglés', 'AED', 'GAP', 'Colchón']
NOMBRE = {'Colchón': 'Colchón: recuperar lo atrasado'}
NOTAS = {
  'Inglés': 'Examen: jue 3 dic. Estudiar de: tu material de Inglés.',
  'AED': 'Labs: vie 4, 11 y 18 dic (se hacen el día que se abren). Teoría 2: lun 18 ene, 10:00. Estudiar de: AED_Apuntes.pdf (cap. 6–12), test_2 de 2025-01, 2025-07 y 2026-01, colección resuelta.',
  'Cálculo I': 'Entregable 4: vie 18 dic, 9:00. Final (60 %): mié 20 ene, 10:00. Estudiar de: 4-apuntes-calculo-diff.pdf, hoja del tema 4, exam4-sol.pdf; apuntes de los temas 0–3 y 5; exam-final-26-sol.pdf.',
  'Algorítmica': 'Examen 2 (MATLAB): lun 21 dic, 15:00. Global: jue 21 ene, 17:00, solo si hace falta. Estudiar de: transparencias y labs de los temas 4 y 5; guía de Algorítmica.',
  'Cálculo III': 'Control (opcional): lun 14 dic, 17:00. Examen de todo: vie 8 ene, 10:00. Estudiar de: apuntes de los temas 1–8, hoja 4, exámenes del primer parcial, parciales 2 de 2025, 2019-20 y 2018-19, cuestiones-vf-parte2.pdf.',
  'GAP': '2.º examen + recuperación de afín: mar 12 ene, 10:00. Estudiar de: guía de GAP y tu primer examen; temas 14–15 y apuntes de proyectiva; examen de enero de 2026.',
  'Lenguajes': '2.ª evaluación: mar 22 dic, 12:00 (la nota se guarda). Final, solo la 1.ª parte: mar 19 ene, 10:00. Estudiar de: apuntes de los temas 1–6; EVAL1, EVAL2 y finales anteriores; MTUniversal.pdf.',
  'Colchón': 'Lo que no hagas un día no se pasa al siguiente: va al próximo colchón. Prioriza lo del examen más cercano.',
}
pat = re.compile(r'(%s) \((\d)\): ' % '|'.join(re.escape(s) for s in SUBJ))
def date(d, m): y = 2026 if MES[m] >= 11 else 2027; return f'{y}-{MES[m]:02d}-{int(d):02d}'
parts = {s: [] for s in SUBJ}
i = 0
while i < len(lines):
    m = re.match(r'^\| (Lun|Mar|Mié|Jue|Vie|Sáb|Dom) (\d+) (nov|dic|ene)$', lines[i])
    if m and i + 2 < len(lines):
        d = date(m.group(2), m.group(3)); que = lines[i + 2].lstrip(' |').strip()
        ps = list(pat.finditer(que))
        for k, p in enumerate(ps):
            end = ps[k + 1].start() if k + 1 < len(ps) else len(que)
            txt = que[p.end():end].strip().rstrip('.').strip(); txt = txt[0].upper() + txt[1:]
            n = int(p.group(2))
            parts[p.group(1)].append((d, f'{n} h · {txt}', n * 60))
        i += 3; continue
    i += 1
rows = []
for s in SUBJ:
    if not parts[s]: continue
    title = NOMBRE.get(s, s)
    rows.append([title, '', '', '', '', 'Estudio', 'tarea', '', NOTAS[s]])
    for d, t, mins in parts[s]:
        rows.append([t, title, d, '', '', 'Estudio', 'tarea', mins, ''])
# Exámenes y entregas con hora: eventos
EV = [('Examen de Inglés', '2026-12-03', '', '', 'tarea'),
      ('Control de Cálculo III (opcional)', '2026-12-14', '17:00', '19:00', 'evento'),
      ('Cálculo I: entregable 4', '2026-12-18', '09:00', '', 'evento'),
      ('Examen 2 de Algorítmica (MATLAB)', '2026-12-21', '15:00', '', 'evento'),
      ('Lenguajes: 2.ª evaluación', '2026-12-22', '12:00', '', 'evento'),
      ('Examen de Cálculo III', '2027-01-08', '10:00', '', 'evento'),
      ('Examen de GAP (2.º examen + recuperación de afín)', '2027-01-12', '10:00', '', 'evento'),
      ('Examen de AED (teoría 2)', '2027-01-18', '10:00', '', 'evento'),
      ('Final de Lenguajes (1.ª parte)', '2027-01-19', '10:00', '', 'evento'),
      ('Final de Cálculo I', '2027-01-20', '10:00', '', 'evento'),
      ('Global de Algorítmica (solo si no apruebas en diciembre)', '2027-01-21', '17:00', '', 'evento')]
rows += [[t, '', d, h, f, 'Estudio', k, '', ''] for t, d, h, f, k in EV]
out = io.StringIO(); w = csv.writer(out, delimiter=';', lineterminator='\n')
w.writerow(['Título', 'Parte de', 'Fecha', 'Hora', 'Fin', 'Categoría', 'Tipo', 'Minutos', 'Notas']); w.writerows(rows)
open(sys.argv[2], 'w', encoding='utf-8-sig').write(out.getvalue())
for s in SUBJ: print(f'{s}: {len(parts[s])} partes, {sum(p[2] for p in parts[s]) // 60} h')
print('Total horas:', sum(p[2] for s in SUBJ for p in parts[s]) // 60, '· filas:', len(rows))
