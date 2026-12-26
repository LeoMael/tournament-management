import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bracketRoundCounts,
  buildRound1Pairs,
  compareMatches,
  crossSeed,
  draftBracket,
  hasPlayableSemis,
  isBye,
  isDead,
  isPassThrough,
  isThirdPlace,
  loserOf,
  numberMatches,
  passThroughLabel,
  pendingLabel,
  previewStage,
  roundName,
  settleBracket,
  singleElimination,
  totalRounds,
} from '../src/features/stages/lib/bracket.js'
import { teamPhases } from '../src/features/standings/lib/standings.js'

const makeIds = (n) => Array.from({ length: n }, (_, i) => `team-${i + 1}`)
const toDbMatches = (rows) => rows.map((m, i) => ({
  id: `m-${m.round}-${m.position}-${i}`,
  stage_id: 'stage-1',
  round: m.round,
  position: m.position,
  team_a: m.a,
  team_b: m.b,
  score_a: null,
  score_b: null,
  best_of: 1,
  winner_id: m.winner,
  status: m.status,
}))

test('13 equipos: crea 6 cruces normales + 1 solo en Ronda 1 (sin 3 solos ni cruces vacíos)', () => {
  const rows = singleElimination(makeIds(13), false)
  const matches = toDbMatches(rows)
  const r1 = matches.filter((m) => m.round === 1)
  const r2 = matches.filter((m) => m.round === 2)
  const r3 = matches.filter((m) => m.round === 3)
  const r4 = matches.filter((m) => m.round === 4)

  assert.equal(r1.length, 7)
  assert.equal(r2.length, 4)
  assert.equal(r3.length, 2)
  assert.equal(r4.length, 1)

  const r1Real = r1.filter((m) => m.team_a && m.team_b)
  const r1Byes = r1.filter((m) => isBye(m))
  assert.equal(r1Real.length, 6)
  assert.equal(r1Byes.length, 1)
  assert.equal(matches.filter((m) => isDead(m)).length, 0)

  // El equipo que espera en Ronda 1 (team-13) sí tiene rival en Ronda 2 (no recibe doble bye).
  const waitingTeam = r1Byes[0].winner_id
  assert.equal(waitingTeam, 'team-13')
  const r2MatchForWaiting = r2.find((m) => m.team_a === waitingTeam || m.team_b === waitingTeam)
  assert.ok(r2MatchForWaiting)
  assert.equal(isBye(r2MatchForWaiting), false)
  assert.equal(isPassThrough(r2MatchForWaiting, matches), false)

  // Numeración exacta de 12 partidos reales (M1..M12) y el pase directo de R2 no consume número.
  const numbers = numberMatches(matches)
  assert.equal(numbers.size, 12)
  const pass = r2.find((m) => isPassThrough(m, matches))
  assert.ok(pass)
  assert.equal(numbers.has(pass.id), false)
  assert.equal(passThroughLabel(pass, matches, numbers), 'Ganador M6')
  assert.equal(pendingLabel(r3[1], 'b', matches, numbers), 'Ganador M6')
})

test('reproduce todos los tamaños de 2 a 16 equipos: siempre N-1 partidos reales y máximo 1 solo en Ronda 1', () => {
  for (let n = 2; n <= 16; n++) {
    const matches = toDbMatches(singleElimination(makeIds(n), false))
    const r1 = matches.filter((m) => m.round === 1)
    const r1Real = r1.filter((m) => m.team_a && m.team_b)
    const r1Byes = r1.filter((m) => isBye(m))
    assert.equal(r1Real.length, Math.floor(n / 2), `R1 real para n=${n}`)
    assert.equal(r1Byes.length, n % 2, `R1 byes para n=${n}`)
    assert.equal(matches.filter((m) => isDead(m)).length, 0, `sin vacíos para n=${n}`)
    assert.equal(numberMatches(matches).size, n - 1, `total partidos para n=${n}`)

    // Si hay 1 equipo esperando en R1, debe aparecer esperando en R2 sin avanzar directo a R3.
    if (n % 2 === 1) {
      const byeTeam = r1Byes[0].winner_id
      const r2 = matches.filter((m) => m.round === 2)
      const inR2 = r2.find((m) => m.team_a === byeTeam || m.team_b === byeTeam)
      assert.ok(inR2, `equipo bye en R2 para n=${n}`)
      assert.equal(isBye(inR2), false, `sin doble bye para n=${n}`)
    }
  }
})

test('resolver y deshacer M6 en llave de 13 equipos avanza y revierte por el pase directo', () => {
  let matches = toDbMatches(singleElimination(makeIds(13), false))
  const m6 = matches.find((m) => m.round === 1 && m.position === 6)
  assert.equal(m6.team_a, 'team-11')
  assert.equal(m6.team_b, 'team-12')

  // Gana team-11 en M6 -> pasa automático por (2,3) hasta Semifinal (3,1).team_b
  matches = settleBracket(matches.map((m) => (m.id === m6.id ? { ...m, score_a: 1, score_b: 0, winner_id: m.team_a, status: 'completed' } : m)))
  const r2Pass = matches.find((m) => m.round === 2 && m.position === 3)
  const semi2 = matches.find((m) => m.round === 3 && m.position === 1)
  assert.equal(isBye(r2Pass), true)
  assert.equal(r2Pass.winner_id, 'team-11')
  assert.equal(semi2.team_b, 'team-11')

  // Deshacer M6 -> vuelve todo a pendiente
  matches = settleBracket(matches.map((m) => (m.id === m6.id ? { ...m, score_a: null, score_b: null, winner_id: null, status: 'scheduled' } : m)))
  const r2After = matches.find((m) => m.round === 2 && m.position === 3)
  const semiAfter = matches.find((m) => m.round === 3 && m.position === 1)
  assert.equal(r2After.status, 'scheduled')
  assert.equal(r2After.winner_id, null)
  assert.equal(isPassThrough(r2After, matches), true)
  assert.equal(semiAfter.team_b, null)
})

test('draftBracket permite agregar y eliminar cruces (incluyendo cruces vacíos) preservando IDs y recalculando rondas', () => {
  // Partimos de una llave antigua de 8 cruces con 1 cruce vacío (Sin equipos)
  const initial = toDbMatches(singleElimination(makeIds(14), false))
  const withEmpty = draftBracket(initial, [
    ...initial.filter((m) => m.round === 1).map((m) => ({ id: m.id, a: m.team_a, b: m.team_b })),
    { id: null, a: null, b: null },
  ])
  assert.equal(withEmpty.filter((m) => m.round === 1).length, 8)
  const dead = withEmpty.find((m) => m.round === 1 && isDead(m))
  assert.ok(dead)

  // Eliminar el cruce vacío -> vuelve a 7 cruces y se conservan los IDs originales
  const cleanedPairs = withEmpty
    .filter((m) => m.round === 1 && m.id !== dead.id)
    .map((m) => ({ id: m.id, a: m.team_a, b: m.team_b }))
  const cleaned = draftBracket(withEmpty, cleanedPairs)
  assert.deepEqual(
    [1, 2, 3, 4].map((r) => cleaned.filter((m) => m.round === r).length),
    bracketRoundCounts(7),
  )
  assert.equal(cleaned.filter((m) => isDead(m)).length, 0)
  assert.equal(cleaned.find((m) => m.round === 1 && m.position === 0).id, initial.find((m) => m.round === 1 && m.position === 0).id)

  // Agregar cruces hasta 9 -> crece automáticamente a 5 rondas [9, 5, 3, 2, 1]
  const expanded = draftBracket(cleaned, [
    ...cleanedPairs,
    { id: null, a: 'team-15', b: 'team-16' },
    { id: null, a: 'team-17', b: null },
  ])
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((r) => expanded.filter((m) => m.round === r).length),
    [9, 5, 3, 2, 1],
  )
  assert.equal(expanded.filter((m) => m._new).length > 0, true)
})

test('previewStage para 13 equipos coincide con singleElimination', () => {
  const pv = previewStage('single_elim', 13, {})
  assert.equal(pv.valid, true)
  assert.equal(pv.r1Matches, 6)
  assert.equal(pv.byes, 1)
  assert.equal(pv.rounds, 4)
  assert.equal(pv.matches, 12)
  assert.equal(pv.columns[0].boxes.length, 7)
  assert.equal(pv.columns[2].boxes[1].b, 'Ganador M6')
})

test('crossSeed evita cruces del mismo grupo en cantidades pares e impares', () => {
  const entries6 = [
    { id: 'A1', group: 'Grupo A', rank: 1 },
    { id: 'B1', group: 'Grupo B', rank: 1 },
    { id: 'C1', group: 'Grupo C', rank: 1 },
    { id: 'A2', group: 'Grupo A', rank: 2 },
    { id: 'B2', group: 'Grupo B', rank: 2 },
    { id: 'C2', group: 'Grupo C', rank: 2 },
  ]
  const seeded6 = crossSeed(entries6)
  const pairs6 = buildRound1Pairs(seeded6)
  assert.equal(pairs6.length, 3)
  for (const [a, b] of pairs6) {
    assert.notEqual(a[0], b[0], `mismo grupo en ${a} vs ${b}`)
  }

  const entries5 = entries6.slice(0, 5)
  const seeded5 = crossSeed(entries5)
  assert.equal(seeded5.at(-1), 'A1') // mejor clasificado pasa directo
  const pairs5 = buildRound1Pairs(seeded5)
  assert.equal(pairs5.filter(([a, b]) => a && b).length, 2)
  assert.equal(pairs5.filter(([a, b]) => Boolean(a) !== Boolean(b)).length, 1)
})

test('partido por el 3.º puesto: se genera cuando hay 2 semifinales reales y se omite cuando no las hay', () => {
  for (const n of [4, 7, 8, 13, 14, 15, 16]) {
    const matches = toDbMatches(singleElimination(makeIds(n), false, { thirdPlace: true }))
    const third = matches.find(isThirdPlace)
    assert.ok(third, `debe crear 3.º puesto para n=${n}`)
    assert.equal(third.round, 0)
    assert.equal(third.position, 0)
    assert.equal(totalRounds(matches), bracketRoundCounts(Math.ceil(n / 2)).length)
    assert.equal(roundName(0, totalRounds(matches)), '3.º puesto')

    const numbers = numberMatches(matches)
    assert.equal(numbers.size, n, `N partidos reales con 3.º puesto para n=${n}`)
    assert.equal(numbers.get(third.id), n, `3.º puesto se numera al final (M${n})`)

    const total = totalRounds(matches)
    const semi1 = matches.find((m) => m.round === total - 1 && m.position === 0)
    const semi2 = matches.find((m) => m.round === total - 1 && m.position === 1)
    assert.equal(pendingLabel(third, 'a', matches, numbers), `Perdedor M${numbers.get(semi1.id)}`)
    assert.equal(pendingLabel(third, 'b', matches, numbers), `Perdedor M${numbers.get(semi2.id)}`)

    const sorted = [...matches].sort(compareMatches)
    assert.equal(sorted.at(-1).id, third.id)
  }

  for (const n of [2, 3, 5, 6]) {
    const matches = toDbMatches(singleElimination(makeIds(n), false, { thirdPlace: true }))
    assert.equal(hasPlayableSemis(matches), false, `sin 2 semis reales para n=${n}`)
    assert.equal(matches.some(isThirdPlace), false, `no debe crear 3.º puesto para n=${n}`)
  }
})

test('partido por el 3.º puesto recibe perdedores de semifinal, resuelve ganador y revierte al deshacer', () => {
  let matches = toDbMatches(singleElimination(makeIds(4), false, { thirdPlace: true }))
  const semi1 = matches.find((m) => m.round === 1 && m.position === 0)
  const semi2 = matches.find((m) => m.round === 1 && m.position === 1)
  const final = matches.find((m) => m.round === 2 && m.position === 0)
  const third = matches.find(isThirdPlace)
  assert.ok(third)

  // Gana team-1 en Semi 1 -> team-2 va al 3.º puesto (team_a), espera rival.
  matches = settleBracket(matches.map((m) => (m.id === semi1.id ? { ...m, score_a: 2, score_b: 0, winner_id: 'team-1', status: 'completed' } : m)))
  let tp = matches.find(isThirdPlace)
  assert.equal(tp.team_a, 'team-2')
  assert.equal(tp.team_b, null)
  assert.equal(tp.status, 'scheduled')
  assert.equal(tp.winner_id, null)

  // Gana team-3 en Semi 2 -> team-4 va al 3.º puesto (team_b), ya es jugable.
  matches = settleBracket(matches.map((m) => (m.id === semi2.id ? { ...m, score_a: 2, score_b: 1, winner_id: 'team-3', status: 'completed' } : m)))
  tp = matches.find(isThirdPlace)
  assert.equal(tp.team_a, 'team-2')
  assert.equal(tp.team_b, 'team-4')
  assert.equal(tp.status, 'scheduled')
  assert.equal(loserOf(matches.find((m) => m.id === semi2.id)), 'team-4')

  // Estado de equipos en teamPhases mientras el 3.º puesto está pendiente
  const teams = makeIds(4).map((id) => ({ id, team_name: id, status: 'approved' }))
  const stages = [{ id: 'stage-1', type: 'single_elim', name: 'Llaves', position: 0, created_at: '2026-11-28T00:00:00Z' }]
  const phasesDuring = teamPhases(teams, stages, matches, [])
  assert.deepEqual(phasesDuring.get('team-2'), { tone: 'playing', label: 'En juego · 3.º puesto' })
  assert.deepEqual(phasesDuring.get('team-4'), { tone: 'playing', label: 'En juego · 3.º puesto' })

  // Se juegan la Final (gana team-1) y el 3.º puesto (gana team-4).
  matches = settleBracket(matches.map((m) => {
    if (m.id === final.id) return { ...m, score_a: 2, score_b: 1, winner_id: 'team-1', status: 'completed' }
    if (m.id === third.id) return { ...m, score_a: 1, score_b: 2, winner_id: 'team-4', status: 'completed' }
    return m
  }))
  const phasesDone = teamPhases(teams, stages, matches, [])
  assert.deepEqual(phasesDone.get('team-1'), { tone: 'champion', label: 'Campeón' })
  assert.deepEqual(phasesDone.get('team-3'), { tone: 'approved', label: 'Subcampeón' })
  assert.deepEqual(phasesDone.get('team-4'), { tone: 'approved', label: '3.º Puesto' })
  assert.deepEqual(phasesDone.get('team-2'), { tone: 'out', label: '4.º Puesto' })

  // Deshacer 3.º puesto conserva a ambos equipos listos para volver a cargarse.
  matches = settleBracket(matches.map((m) => (m.id === third.id ? { ...m, score_a: null, score_b: null, winner_id: null, status: 'scheduled' } : m)))
  tp = matches.find(isThirdPlace)
  assert.equal(tp.team_a, 'team-2')
  assert.equal(tp.team_b, 'team-4')
  assert.equal(tp.status, 'scheduled')

  // Deshacer Final y Semi 2 limpia team_b del 3.º puesto.
  matches = settleBracket(matches.map((m) => (
    m.id === final.id || m.id === semi2.id ? { ...m, score_a: null, score_b: null, winner_id: null, status: 'scheduled' } : m
  )))
  tp = matches.find(isThirdPlace)
  assert.equal(tp.team_a, 'team-2')
  assert.equal(tp.team_b, null)
})

test('draftBracket y previewStage preservan o retiran el 3.º puesto según las semifinales reales', () => {
  const pv13 = previewStage('single_elim', 13, { third_place: true })
  assert.equal(pv13.canThirdPlace, true)
  assert.ok(pv13.thirdPlace)
  assert.equal(pv13.matches, 13)
  assert.equal(pv13.thirdPlace.number, 13)
  assert.equal(pv13.thirdPlace.a, 'Perdedor M10')
  assert.equal(pv13.thirdPlace.b, 'Perdedor M11')

  const pv3 = previewStage('single_elim', 3, { third_place: true })
  assert.equal(pv3.canThirdPlace, false)
  assert.equal(pv3.thirdPlace, null)

  // Editar llave de 4 equipos conserva el ID del partido por el 3.º puesto.
  const initial = toDbMatches(singleElimination(makeIds(4), false, { thirdPlace: true }))
  const initialThird = initial.find(isThirdPlace)
  const swapped = draftBracket(initial, [
    { id: initial[0].id, a: 'team-1', b: 'team-4' },
    { id: initial[1].id, a: 'team-3', b: 'team-2' },
  ], { third_place: true })
  assert.equal(swapped.find(isThirdPlace)?.id, initialThird.id)

  // Si se edita a 3 equipos (1 bye en semi), retira automáticamente el 3.º puesto.
  const shrunk = draftBracket(initial, [
    { id: initial[0].id, a: 'team-1', b: 'team-2' },
    { id: initial[1].id, a: 'team-3', b: null },
  ], { third_place: true })
  assert.equal(shrunk.some(isThirdPlace), false)
})
