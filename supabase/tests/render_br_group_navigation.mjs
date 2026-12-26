import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { default: Navigation } = await server.ssrLoadModule('/src/features/stages/components/BrGroupNavigation.jsx')
  const stage = { game_key: 'ff', config: { rooms: 2, room_of: { a: 1, b: 1, c: 2 }, br_tiebreak_mode: 'qualifier' } }
  const matches = [{ id: 'p2', round: 2 }, { id: 'p1', round: 1 }]
  const teams = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const results = [{ match_id: 'p1', registration_id: 'a' }, { match_id: 'p1', registration_id: 'b' }]
  const props = { stage, matches, teams, results, view: { kind: 'match', room: 2, matchId: 'p2' }, busy: false, onSelect() {}, onAddLobby() {}, onDeleteLobby() {} }
  const snapshot = JSON.stringify({ stage, matches, teams, results })
  const render = (extra = {}) => renderToStaticMarkup(React.createElement(Navigation, { ...props, ...extra }))
  const html = render()
  const sections = [...html.matchAll(/<section\b[^>]*aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)]
  assert.deepEqual(sections.map((s) => s[1]), ['Grupo A', 'Grupo B'])
  for (const [, label, content] of sections) {
    assert.ok(content.indexOf('Tabla acumulada') < content.indexOf('Partida 1'))
    assert.ok(content.indexOf('Partida 1') < content.indexOf('Partida 2'))
    assert.ok(content.includes(`${label} · Partida 1`))
    assert.ok(!content.includes('Eliminar partida'))
  }
  assert.match(sections[0][2], /Terminada · 2\/2/)
  assert.match(sections[1][2], /Pendiente · 0\/1/)
  assert.match(sections[1][2], /aria-label="Grupo B · Partida 2" aria-current="true"/)
  assert.match(html, /disabled=""[^>]*>\+ Agregar/)
  assert.doesNotMatch(html, /aria-label="Eliminar partida 1"/)
  assert.equal((html.match(/aria-label="Eliminar partida 2"/g) ?? []).length, 1)
  assert.match(html, /Eliminar una partida la quita de todos los grupos/)
  const final = render({ stage: { game_key: 'ff', config: { br_tiebreak_mode: 'final' } }, matches: [...matches, { id: 'p3', round: 3 }], view: { kind: 'table', room: 1 } })
  assert.match(final, /aria-label="General"/)
  assert.match(final, /General · Partida 3/)
  assert.doesNotMatch(final, /Grupo B/)
  const empty = render({ matches: [], busy: true })
  assert.match(empty, /Sin partidas/)
  assert.doesNotMatch(empty, /Eliminar partida/)
  assert.equal(JSON.stringify({ stage, matches, teams, results }), snapshot)
  console.log('PASS grupos A/B, orden de partidas, estados independientes, selección, final de 3 partidas y eliminación global protegida')
} finally { await server.close() }
