import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { prepareRules, rulesFormat } from '../src/features/content/lib/prepareRules.js'

// Bases de clasificatoria y Gran Final, como están publicadas.
const bases = JSON.parse(readFileSync(new URL('./helpers/basesFf.json', import.meta.url), 'utf8'))
  .map((row, i) => ({ ...row, id: `r${i}`, points: row.points.join('\n') }))
const text = (rows) => rows.map((row) => [row.title, row.highlight, row.points].join('\n')).join('\n')

test('torneo directo: cambia solo las líneas del formato y no deja nada de la final', () => {
  const { rows, changed, review } = prepareRules(bases, { mode: 'direct', rounds: 2 })
  assert.equal(changed.length, 8)
  assert.deepEqual(review, [])
  assert.deepEqual(rows.map((row) => row.id), bases.map((row) => row.id))
  assert.match(text(rows), /disputan dos \(2\) partidas\. No hay ronda clasificatoria ni Gran Final/)
  assert.match(text(rows), /Cupo máximo: 12 escuadras/)
  assert.match(text(rows), /Empate excepcional: .*partida adicional/)
  assert.doesNotMatch(text(rows), /tres \(3\)|24 escuadras|finalistas|en la Gran Final/)
  // Las secciones que no dependen del formato quedan idénticas.
  assert.deepEqual([rows[2], rows[4]], [bases[2], bases[4]])
  assert.match(rows[0].points, /Rotación de mapas:/)
})

test('la cantidad de partidas elegida cambia los textos', () => {
  const four = text(prepareRules(bases, { mode: 'direct', rounds: 4 }).rows)
  assert.match(four, /cuatro \(4\) partidas/)
  const one = text(prepareRules(bases, { mode: 'direct', rounds: 1 }).rows)
  assert.match(one, /disputan una \(1\) partida\./)
  assert.doesNotMatch(one, /1 partidas|siguiente partida/)
  assert.deepEqual(prepareRules(prepareRules(bases, { mode: 'direct', rounds: 1 }).rows, { mode: 'qualifier' }).rows, bases)
  for (const rounds of [0, 11, 2.5, undefined]) assert.throws(() => prepareRules(bases, { mode: 'direct', rounds }))
})

test('se puede ir y volver: la clasificatoria recupera las bases originales', () => {
  const direct = prepareRules(bases, { mode: 'direct', rounds: 3 }).rows
  assert.deepEqual(prepareRules(direct, { mode: 'qualifier' }).rows, bases)
  assert.deepEqual(prepareRules(bases, { mode: 'qualifier' }).changed, [])
})

test('conserva lo que escribió el organizador y avisa si habla del otro formato', () => {
  const mine = bases.map((row, i) => (i === 5 ? { ...row, points: `${row.points}\nMedallas: Para los finalistas.` } : row))
  const { rows, review } = prepareRules(mine, { mode: 'direct', rounds: 2 })
  assert.match(rows[5].points, /Medallas: Para los finalistas\./)
  assert.deepEqual(review, ['Medallas: Para los finalistas.'])
})

test('sin bases escritas crea las secciones que faltan', () => {
  const { rows } = prepareRules([], { mode: 'direct', rounds: 2 }, () => ({ id: null }))
  assert.deepEqual(rows.map((row) => row.title), ['Formato del Torneo y Mapas', 'Inscripciones y Requisitos', 'Sistema Oficial de Puntuación', 'Premiación y Podio Oficial'])
})

test('lee de las bases el formato que se eligió', () => {
  const format = (rows) => rulesFormat(rows.flatMap((row) => row.points.split('\n')))
  assert.deepEqual(format(bases), { mode: 'qualifier', rounds: 2 })
  for (const rounds of [1, 2, 5, 10]) assert.deepEqual(format(prepareRules(bases, { mode: 'direct', rounds }).rows), { mode: 'direct', rounds })
  assert.equal(rulesFormat(['Mapas: Bermuda.']), null)
  assert.equal(rulesFormat(['Torneo directo: Texto escrito a mano.']), null)
})
