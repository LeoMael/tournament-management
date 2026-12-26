import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { default: Board } = await server.ssrLoadModule('/src/features/stages/components/LobbyBoard.jsx')
  const { default: Champion } = await server.ssrLoadModule('/src/features/stages/components/ChampionModal.jsx')
  const { ToastProvider } = await server.ssrLoadModule('/src/app/context/ToastContext.jsx')
  const board = renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(Board, {
    teams: [{ id: 'a', name: 'Equipo A', slot: 1, players: [] }], placements: { a: '' }, kills: { a: 0 }, absences: { a: true },
    config: {}, pointsOf() { return 0 }, onAbsence() {}, onPlacement() {}, onKills() {}, onClearRoom() {},
  })))
  assert.match(board, /Ausente · 0 puntos/)
  assert.match(board, /type="checkbox" checked=""/)
  assert.match(board, /tb-input--place[^>]*disabled=""/)
  assert.match(board, /tb-input--kills[^>]*disabled=""/)
  assert.match(board, /1\/1 registrados/)
  const podium = renderToStaticMarkup(React.createElement(Champion, {
    totals: [{ id: 'a', points: 0, kills: 0, wins: 0, lastPlacement: null }, { id: 'b', points: 0, kills: 0, wins: 0, lastPlacement: null }],
    stage: { config: { br_tiebreak_mode: 'final' } }, teamName: (id) => id, pending: 0, busy: false, onClose() {}, onSave() {},
  }))
  assert.match(podium, /partida adicional/)
  assert.match(podium, /disabled=""[^>]*>Confirmar podio oficial/)
  console.log('PASS ausencia sin puesto ficticio, inputs bloqueados y podio empatado sin selección automática')
} finally { await server.close() }
