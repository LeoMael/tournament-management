import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { default: AccessModal, FfSquadAccessSelectors } = await server.ssrLoadModule('/src/features/stages/components/FfSquadAccessModal.jsx')
  const { ToastProvider } = await server.ssrLoadModule('/src/app/context/ToastContext.jsx')
  const stage = { id: 'stage', edition_id: 'edition', game_key: 'ff', type: 'battle_royale', name: 'Clasificatoria', config: { rooms: 2, room_of: { a: 1, b: 2 }, slot_of: { a: 1, b: 1 } } }
  const matches = [1, 2].map((round) => ({ id: `p${round}`, stage_id: 'stage', edition_id: 'edition', round, status: 'scheduled' }))
  const teams = [{ id: 'a', team_name: 'Equipo A' }, { id: 'b', team_name: 'Equipo B' }]
  const render = (props) => renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(AccessModal, { stage, matches, teams, results: [], onClose() {}, ...props })))
  const html = render()
  assert.match(html, /Accesos de sala · Clasificatoria/)
  assert.match(html, /Grupo A/)
  assert.match(html, /Grupo B/)
  assert.match(html, /Partida 1/)
  assert.match(html, /Partida 2/)
  assert.match(html, /<details class="ff-room-access" open="">/)
  assert.match(html, /ID de la sala/)
  assert.match(html, /Guardar acceso/)
  assert.doesNotMatch(html, /Guardar partida|Cargar resultado/)
  const closed = render({ results: [{ match_id: 'p1', registration_id: 'a' }] })
  assert.match(closed, /Sala terminada/)
  const empty = render({ matches: [] })
  assert.match(empty, /todavía no tiene partidas/)
  assert.doesNotMatch(empty, /Guardar acceso/)
  const final = render({ stage: { ...stage, config: { slot_of: { a: 1, b: 2 } } }, matches: [...matches, { ...matches[0], id: 'p3', round: 3 }] })
  assert.match(final, /General/)
  assert.match(final, /Partida 3/)
  assert.doesNotMatch(final, /Grupo B/)

  const selected = []
  const props = { stage, matches, room: 2, matchId: 'p2', saving: false, onRoom: (room) => selected.push(room), onMatch: (id) => selected.push(id) }
  const buttons = (node) => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(buttons) : [...(node.type === 'button' ? [node] : []), ...buttons(node.props?.children)]
  const controls = buttons(FfSquadAccessSelectors(props))
  assert.deepEqual(controls.filter((button) => button.props['aria-pressed']).map((button) => button.props.children), ['Grupo B', ['Partida ', 2]])
  controls[0].props.onClick()
  controls[3].props.onClick()
  assert.deepEqual(selected, [1, 'p2'])
  assert.ok(buttons(FfSquadAccessSelectors({ ...props, saving: true })).every((button) => button.props.disabled))
  console.log('PASS acceso directo FF, selección exacta de grupo/partida, bloqueo al guardar, final y partidas terminadas')
} finally { await server.close() }
