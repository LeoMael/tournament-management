import test from 'node:test'
import assert from 'node:assert/strict'
import { squadAiPrompt, squadImportTemplate, parseSquadResultImport, squadImportedDraft } from '../src/features/stages/lib/squadResultImport.js'

const context = {
  stage: { id: 'phase-a', edition_id: 'edition-a', game_key: 'ff', type: 'battle_royale', name: 'Semifinal', config: { rooms: 2, placement_points: [20, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0], kill_points: 2 } },
  match: { id: 'match-a', stage_id: 'phase-a', round: 2 }, room: 1,
  teams: [
    { id: 'team-b', slot: 2, name: 'Equipo | B', whatsapp: '999999999', players: [{ nickname: 'Nick "B"', is_substitute: false }] },
    { id: 'team-a', slot: 1, name: 'Equipo A', captain_name: 'Privado', players: [{ nickname: 'Nick ☆', is_substitute: false }, { nickname: 'Suplente', is_substitute: true }] },
  ],
}
const completed = () => {
  const payload = squadImportTemplate(context)
  payload.results = payload.results.map((r, i) => ({ ...r, names_read: [r.players[0].nickname], placement: i + 1, kills: i === 0 ? 3 : 0, status: 'verified', source: 'Captura 1', notes: 'Total explícito de la escuadra' }))
  return payload
}
const parse = (payload, current = context) => parseSquadResultImport(JSON.stringify(payload), current)

test('prompt de escuadras conserva reglas, titulares y suplentes, sin dinero ni datos de contacto', () => {
  const prompt = squadAiPrompt(context)
  const template = JSON.parse(prompt.match(/```json\n([\s\S]*?)\n```/)[1])
  assert.equal(template.mode, 'ff_squads')
  assert.equal(template.match_id, 'match-a')
  assert.equal(template.room, 1)
  assert.equal(template.kill_points, 2)
  assert.equal(template.results[0].players[1].substitute, true)
  assert.ok(!prompt.includes('999999999'))
  assert.ok(!prompt.includes('Privado'))
  assert.ok(prompt.includes('No calcules soles'))
  assert.ok(prompt.includes('no dupliques'))
})

test('calcula puntos con las reglas actuales y usa puesto de escuadra, sin cambiar el slot', () => {
  const payload = completed(), snapshot = structuredClone(payload)
  const rows = parse(payload)
  assert.equal(rows[0].points, 26)
  assert.equal(rows[1].points, 10)
  assert.equal(rows[0].slot, 1)
  assert.deepEqual(squadImportedDraft(rows).placements, { 'team-a': 1, 'team-b': 2 })
  assert.deepEqual(payload, snapshot)
  const defaults = { ...context, stage: { ...context.stage, config: {} } }
  const empty = squadImportTemplate(defaults)
  assert.equal(empty.placement_points[0], 12)
  assert.equal(empty.kill_points, 1)
})

test('pendientes permanecen vacíos y no se transforman en cero kills ni puestos inventados', () => {
  const payload = completed()
  Object.assign(payload.results[1], { status: 'unverified', kills: null, placement: null, names_read: [], notes: 'Falta evidencia' })
  const rows = parse(payload), draft = squadImportedDraft(rows)
  assert.equal(rows[1].points, null)
  assert.equal(draft.placements['team-b'], '')
  assert.equal(draft.kills['team-b'], '')
  assert.equal(draft.pending['team-b'], true)
  assert.equal(draft.pending['team-a'], false)
})

test('bloquea mezclar salas, fases, partidas, edición, reglas y plantillas de Solo o MLBB', () => {
  for (const patch of [{ room: 2 }, { match_id: 'other' }, { stage_id: 'other' }, { edition_id: 'other' }, { mode: 'solo' }, { kill_points: 1 }, { placement_points: [99] }]) assert.throws(() => parse({ ...completed(), ...patch }))
  assert.throws(() => squadImportTemplate({ ...context, stage: { ...context.stage, game_key: 'mlbb' } }))
  assert.throws(() => squadImportTemplate({ ...context, match: { ...context.match, stage_id: 'otro' } }))
})

test('rechaza equipo ajeno, duplicado, puesto repetido, integrante cambiado y datos inválidos', () => {
  for (const patch of [{ registration_id: 'ajeno' }, { slot: 99 }, { team_name: 'cambiado' }, { placement: 1.5 }, { placement: 13 }, { kills: -1 }, { kills: '3' }, { kills: 100 }, { status: 'discard' }, { names_read: [] }, { source: '' }, { players: [] }]) {
    const payload = completed(); Object.assign(payload.results[0], patch); assert.throws(() => parse(payload))
  }
  const repeated = completed(); repeated.results[1].placement = 1; assert.throws(() => parse(repeated), /repetidos/)
  const duplicate = completed(); duplicate.results[1] = duplicate.results[0]; assert.throws(() => parse(duplicate))
  const missing = completed(); missing.results.pop(); assert.throws(() => parse(missing))
  assert.throws(() => parseSquadResultImport('null', context))
  assert.throws(() => parseSquadResultImport('Tabla sin json', context))
})

const series = (mode) => {
  const matches = Array.from({ length: mode === 'final' ? 3 : 2 }, (_, i) => ({ id: `partida-${i + 1}`, round: i + 1, stage_id: context.stage.id, edition_id: context.stage.edition_id }))
  return { ...context, stage: { ...context.stage, config: { ...context.stage.config, br_tiebreak_mode: mode } }, matches, match: matches[0] }
}
const catalogOf = (prompt) => JSON.parse(prompt.split('CATÁLOGO DE PARTIDAS DE ESTE GRUPO (datos del panel):\n')[1].split('\n\nAL RECIBIR')[0])

test('un prompt de clasificatoria incluye ambas partidas con la misma nómina y grupo', () => {
  const current = series('qualifier'), snapshot = structuredClone(current)
  const prompt = squadAiPrompt(current)
  assert.deepEqual(catalogOf(prompt), [{ partida: 1, match_id: 'partida-1' }, { partida: 2, match_id: 'partida-2' }])
  assert.match(prompt, /Grupo: Grupo A/)
  assert.match(prompt, /No necesito volver a pegar el prompt/)
  assert.match(prompt, /No acumules kills/)
  assert.match(prompt, /match_id nunca puede ser null/)
  assert.deepEqual(current, snapshot)
})

test('un único prompt de final contiene los tres IDs al copiar desde cualquier partida', () => {
  const current = series('final')
  for (const match of current.matches) {
    const prompt = squadAiPrompt({ ...current, match, matches: [...current.matches].reverse() })
    assert.deepEqual(catalogOf(prompt), current.matches.map((m) => ({ partida: m.round, match_id: m.id })))
    assert.match(prompt, /pide aclaración/)
    assert.match(prompt, /No deduzcas la partida por orden/)
    assert.equal((prompt.match(/```json/g) ?? []).length, 1)
  }
})

test('cada JSON del catálogo se importa únicamente en su propia partida y grupo', () => {
  const current = series('final')
  for (const match of current.matches) {
    const payload = { ...completed(), match_id: match.id }
    assert.equal(parse(payload, { ...current, match }).length, 2)
    for (const other of current.matches.filter((m) => m.id !== match.id)) assert.throws(() => parse(payload, { ...current, match: other }))
    assert.throws(() => parse(payload, { ...current, match, room: 2 }))
  }
})

test('el catálogo no incluye otras fases, ediciones ni partidas extra de desempate', () => {
  const current = series('qualifier')
  const prompt = squadAiPrompt({ ...current, matches: [...current.matches,
    { ...current.match, id: 'fase-ajena', stage_id: 'other' },
    { ...current.match, id: 'edicion-ajena', edition_id: 'other' },
    { ...current.match, id: 'desempate-extra', round: 3 },
  ] })
  for (const id of ['fase-ajena', 'edicion-ajena', 'desempate-extra']) assert.ok(!prompt.includes(id))
  assert.equal(catalogOf(prompt).length, 2)
})

test('bloquea copiar catálogos incompletos, ambiguos o sin identificadores', () => {
  const current = series('final')
  assert.throws(() => squadAiPrompt({ ...current, matches: current.matches.slice(0, 2) }), /Faltan partidas/)
  assert.throws(() => squadAiPrompt({ ...current, matches: [current.match, current.match] }), /Revisa las partidas/)
  assert.throws(() => squadAiPrompt({ ...current, match: { ...current.match, id: null } }), /Falta el identificador/)
  assert.throws(() => squadAiPrompt({ ...current, matches: current.matches.map((m) => ({ ...m, id: null })) }))
})

test('match_id vacío muestra una indicación precisa y no se rellena automáticamente', () => {
  for (const id of [null, '', undefined]) assert.throws(() => parse({ ...completed(), match_id: id }), /Falta match_id.*Partida 2 · Grupo A/)
})

test('si se pega en otra partida indica dónde importarlo sin pedir otro prompt', () => {
  const current = series('final')
  assert.throws(() => parse({ ...completed(), match_id: 'partida-2' }, current), /corresponde a Partida 2 · Grupo A.*ahora estás en Partida 1/)
})
