import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { MlbbAccessControls } = await server.ssrLoadModule('/src/features/stages/components/MlbbMatchAccess.jsx')
  const { default: MatchCard } = await server.ssrLoadModule('/src/features/stages/components/MatchCard.jsx')
  const payload = {
    match: { id: 'm', team_a: 'a', team_b: 'b', stage_name: 'Eliminatoria', best_of: 1 },
    access: { for_current_teams: true, revision: 'rev', game_room_id: '123', room_password: 'clave' },
    teams: [{ id: 'a', team_name: 'Equipo A', captain_name: 'Capitán A', whatsapp: '987654321' }, { id: 'b', team_name: 'Equipo B', captain_name: 'Capitán B', whatsapp: '987654322' }], counts: { a: 2, b: 1 },
  }
  const props = { payload, gameId: '123', password: 'clave', target: 'app', visible: false, loading: false, busy: false, dirty: false, error: '', onSave() {}, onGameId() {}, onPassword() {}, onVisible() {}, onTarget() {}, onSend() {}, onReload() {} }
  const render = (patch = {}) => renderToStaticMarkup(React.createElement(MlbbAccessControls, { ...props, ...patch }))
  const ready = render()
  assert.equal((ready.match(/>Enviar a capitán<\/button>/g) ?? []).length, 2)
  assert.equal((ready.match(/disabled=""[^>]*>Enviar a capitán/g) ?? []).length, 0)
  assert.match(ready, />2<\/span>/); assert.match(ready, />1<\/span>/)
  assert.match(ready, /aria-pressed="true"[^>]*>Aplicación instalada/)
  for (const patch of [{ dirty: true }, { busy: true }, { error: 'Error de conexión' }, { payload: { ...payload, access: { ...payload.access, for_current_teams: false } } }]) {
    assert.equal((render(patch).match(/disabled=""[^>]*>Enviar a capitán/g) ?? []).length, 2)
  }
  const card = (patch) => renderToStaticMarkup(React.createElement(MatchCard, { match: { team_a: 'a', team_b: 'b', best_of: 1, status: 'scheduled' }, nameA: 'Equipo A', nameB: 'Equipo B', onAccess() {}, ...patch }))
  assert.match(card({}), /Acceso de sala/)
  assert.ok(!card({ onAccess: undefined }).includes('Acceso de sala'))
  assert.ok(!card({ match: { ...payload.match, status: 'completed' } }).includes('Acceso de sala'))
  console.log('PASS dos capitanes, contadores independientes, bloqueo por cambios/error y botón por cruce sin alterar otros juegos')
} finally { await server.close() }
