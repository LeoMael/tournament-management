import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { default: Button } = await server.ssrLoadModule('/src/features/registrations/components/TeamAssignmentButton.jsx')
  const { ToastProvider } = await server.ssrLoadModule('/src/app/context/ToastContext.jsx')
  const reg = { id: 'team', status: 'approved', game_key: 'ff', edition_id: 'edition' }
  const context = { registration_id: 'team', game_key: 'ff', link_id: 'link', team_name: 'Equipo A', stage_name: 'Clasificatoria', event_title: 'Grupo A', starts_at: '2026-11-28T19:00:00-05:00', whatsapp: '987654321', slot: 1, click_count: 2 }
  const render = (items, props = {}) => renderToStaticMarkup(React.createElement(ToastProvider, null,
    React.createElement(Button, { registration: reg, assignments: { items, refresh() {}, loading: false, error: '' }, whatsappTarget: 'web', busy: false, ...props })))
  const ready = render([context])
  assert.match(ready, /Informar grupo/)
  assert.match(ready, />2<\/span>/)
  assert.ok(!ready.includes('disabled=""'))
  assert.match(render([]), /disabled=""/)
  assert.match(render([context], { busy: true }), /disabled=""/)
  const multiple = render([context, { ...context, link_id: 'other', event_title: 'Final' }])
  assert.match(multiple, /Elegir asignación/)
  assert.match(multiple, /disabled=""/)
  const mlbb = render([{ ...context, game_key: 'mlbb', rival_name: 'Rival' }], { registration: { ...reg, game_key: 'mlbb' } })
  assert.match(mlbb, /Informar bloque/)
  assert.ok(!render([context], { registration: { ...reg, status: 'pending' } }).includes('Informar grupo'))
  console.log('PASS avisos FF/MLBB, contador separado, asignación incompleta, elección entre fases y estado pendiente')
} finally { await server.close() }
