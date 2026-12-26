import test from 'node:test'
import assert from 'node:assert/strict'
import { compareScoring } from '../src/features/stages/lib/scoringComparison.js'
import { DEFAULT_PLACEMENT_POINTS, brPoints } from '../src/features/stages/lib/bracket.js'

const table = () => [
  ...DEFAULT_PLACEMENT_POINTS.map((pts, i) => ({ pos: `${i + 1}.º`, pts: `${pts} pts` })),
  { pos: 'Por Asesinato (Kill)', pts: '+1 pt / Kill' },
]

test('compara los 12 puestos y las kills sin cambiar la tabla, las reglas ni el cálculo', () => {
  const rows = table(), config = { placement_points: [...DEFAULT_PLACEMENT_POINTS], kill_points: 1, br_tiebreak_mode: 'qualifier' }
  const before = structuredClone({ rows, config }), points = brPoints(2, 5, config)
  assert.equal(compareScoring(rows, config).state, 'match')
  assert.deepEqual({ rows, config }, before)
  assert.equal(brPoints(2, 5, config), points)
  assert.equal(compareScoring(rows, {}).state, 'match')
  assert.equal(compareScoring(rows, null).state, 'match')
})

test('reconoce rangos y ordinales e identifica diferencias concretas del texto antiguo', () => {
  const rows = table().slice(0, 9)
  rows[0] = { pos: '1ro (Booyah!)', pts: '12 pts' }
  rows.push({ pos: '10mo a 12vo', pts: '1 pt' }, { pos: 'Por cada kill', pts: '+1' })
  const report = compareScoring(rows)
  assert.equal(report.state, 'different')
  assert.deepEqual(report.differences, [{ label: '11.º puesto', bases: 1, phase: 0 }, { label: '12.º puesto', bases: 1, phase: 0 }])
  assert.deepEqual(report.missing, [])
})

test('no afirma coincidencias con tablas vacías, ambiguas, duplicados conflictivos o valores sin completar', () => {
  assert.equal(compareScoring([]).state, 'unverified')
  assert.equal(compareScoring(null).state, 'unverified')
  assert.equal(compareScoring([...table(), { pos: '1ro', pts: '99' }]).state, 'unverified')
  for (const row of [{ pos: '1 o 2', pts: '12' }, { pos: '1ro', pts: '12 o 15' }, { pos: '1ro', pts: '12 / Kill' }, { pos: '13ro', pts: '1' }]) {
    const report = compareScoring([row])
    assert.equal(report.state, 'unverified'); assert.equal(report.unreadable, 1)
  }
  assert.equal(compareScoring(table(), { placement_points: ['', ...DEFAULT_PLACEMENT_POINTS.slice(1)] }).state, 'unverified')
})

test('compara reglas propias de cada fase y admite decimales explícitos', () => {
  const rows = table()
  rows[0] = { pos: '1', pts: '12,5 puntos' }
  const config = { placement_points: [12.5, ...DEFAULT_PLACEMENT_POINTS.slice(1)], kill_points: 2 }
  assert.deepEqual(compareScoring(rows, config).differences, [{ label: 'Por kill', bases: 1, phase: 2 }])
  rows[12] = { pos: 'Cada eliminación', pts: '+2 puntos / kill' }
  assert.equal(compareScoring(rows, config).state, 'match')
})
