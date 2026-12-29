import test from 'node:test'
import assert from 'node:assert/strict'
import { battleRoyaleTotals, brRounds, compareBattleRoyale, currentFfStandings } from '../src/features/standings/lib/standings.js'
import { DEFAULT_PLACEMENT_POINTS, brPoints } from '../src/features/stages/lib/bracket.js'

const teams = [{ id: 'a', team_name: 'A', status: 'approved' }, { id: 'b', team_name: 'B', status: 'approved' }]
const stage = (mode, id = 'phase') => ({ id, game_key: 'ff', type: 'battle_royale', position: mode === 'final' ? 1 : 0, config: { br_tiebreak_mode: mode, participants: ['a', 'b'] } })
const matches = [{ id: 'm1', stage_id: 'phase', round: 1 }, { id: 'm2', stage_id: 'phase', round: 2 }]
const results = [
  { match_id: 'm1', registration_id: 'a', placement: 1, kills: 0, points: 12 },
  { match_id: 'm2', registration_id: 'a', placement: 10, kills: 0, points: 1 },
  { match_id: 'm1', registration_id: 'b', placement: 6, kills: 2, points: 7 },
  { match_id: 'm2', registration_id: 'b', placement: 7, kills: 2, points: 6 },
]

test('tabla oficial: 11 y 12 valen cero; cada kill suma uno', () => {
  assert.deepEqual(DEFAULT_PLACEMENT_POINTS, [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0])
  assert.equal(brPoints(11, 0), 0)
  assert.equal(brPoints(12, 3), 3)
  assert.equal(brPoints(1, 5), 17)
})
test('clasificatoria ignora Booyahs; final sí los prioriza antes de kills', () => {
  assert.deepEqual(battleRoyaleTotals(teams, results, { stage: stage('qualifier'), matches }).map((r) => r.id), ['b', 'a'])
  assert.deepEqual(battleRoyaleTotals(teams, results, { stage: stage('final'), matches }).map((r) => r.id), ['a', 'b'])
})
test('última partida se identifica por ronda, no orden del array; participante supera ausencia', () => {
  const rows = [
    { match_id: 'm2', registration_id: 'a', placement: null, absent: true, kills: 0, points: 0 },
    { match_id: 'm2', registration_id: 'b', placement: 12, kills: 0, points: 0 },
  ]
  const ranked = battleRoyaleTotals(teams, rows, { stage: stage('qualifier'), matches: [...matches].reverse() })
  assert.equal(ranked[0].id, 'b')
  assert.equal(ranked[1].played, 0)
  assert.equal(ranked[1].lastPlacement, null)
  assert.equal(compareBattleRoyale({ points: 0, kills: 0, wins: 0, lastPlacement: null }, { points: 0, kills: 0, wins: 0, lastPlacement: null }, 'final'), 0)
})
test('Gran Final comienza en cero, sin sumar puntos, kills ni Booyahs de clasificación', () => {
  const phases = [stage('qualifier'), stage('final', 'final')]
  const allMatches = [...matches, { id: 'f1', stage_id: 'final', round: 1 }]
  const rows = currentFfStandings(teams, phases, allMatches, results)
  assert.ok(rows.every((r) => r.points === 0 && r.kills === 0 && r.wins === 0 && r.played === 0))
  const finalResults = [...results, { match_id: 'f1', registration_id: 'b', placement: 1, kills: 1, points: 13 }]
  assert.equal(currentFfStandings(teams, phases, allMatches, finalResults)[0].team.id, 'b')
})
test('regla antigua no se reinterpreta si la fase no tiene modo explícito', () => {
  const legacy = { ...stage('qualifier'), config: {} }
  assert.equal(battleRoyaleTotals(teams, results, { stage: legacy, matches })[0].id, 'a')
})

test('torneo directo: suma las partidas elegidas y desempata como la Gran Final', () => {
  const direct = (lobbies) => ({ ...stage('direct'), config: { ...stage('direct').config, lobbies } })
  assert.deepEqual(battleRoyaleTotals(teams, results, { stage: direct(2), matches }).map((r) => r.id), ['a', 'b'])
  assert.equal(brRounds(direct(2)), 2)
  assert.equal(brRounds(direct(3)), 3)
  assert.equal(brRounds(direct(1)), 1)
  assert.equal(brRounds(direct(4)), 4)
  assert.equal(brRounds(stage('qualifier')), 2)
  assert.equal(brRounds(stage('final')), 3)
  assert.equal(brRounds({ config: {} }), Infinity)
  const extra = [...results, { match_id: 'm3', registration_id: 'b', placement: 1, kills: 9, points: 21 }]
  const three = [...matches, { id: 'm3', stage_id: 'phase', round: 3 }]
  assert.deepEqual(battleRoyaleTotals(teams, extra, { stage: direct(2), matches: three }).map((r) => r.points), [13, 13])
  assert.deepEqual(battleRoyaleTotals(teams, extra, { stage: direct(3), matches: three }).map((r) => [r.id, r.points]), [['b', 34], ['a', 13]])
})
