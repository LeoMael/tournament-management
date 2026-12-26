import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanNickname, newPlayerId, nextRosterSlot } from '../src/features/registrations/lib/teamRosterAdd.js'

const roster = [1, 2, 3, 4].map((slot) => ({ slot, game_player_id: `992119421${String(slot).padStart(2, '0')}` }))

test('el nuevo integrante ocupa el primer lugar libre; equipo completo no admite más', () => {
  assert.equal(nextRosterSlot(roster, 4, 2), 5)
  assert.equal(nextRosterSlot([...roster, { slot: 5 }], 4, 2), 6)
  assert.equal(nextRosterSlot([...roster, { slot: 6 }], 4, 2), 5)
  assert.equal(nextRosterSlot([...roster, { slot: 5 }, { slot: 6 }], 4, 2), null)
  assert.equal(nextRosterSlot(roster, 4, 0), null)
  assert.equal(nextRosterSlot(roster.filter((p) => p.slot !== 3), 4, 1), 3)
})

test('el ID interno sigue la base del equipo, como en la inscripción', () => {
  assert.equal(newPlayerId(roster, 5), '99211942105')
  assert.equal(newPlayerId(roster, 6), '99211942106')
})

test('si la base no se reconoce o choca, crea un ID nuevo del mismo formato', () => {
  const real = [{ slot: 1, game_player_id: '123456789' }, { slot: 2, game_player_id: '555' }]
  assert.equal(newPlayerId(real, 3, 1765500000123), '99000012303')
  const taken = [...roster, { slot: 9, game_player_id: '99211942105' }]
  assert.equal(newPlayerId(taken, 5, 1765500000123), '99000012305')
  for (const id of [newPlayerId(roster, 5), newPlayerId(real, 3)]) assert.match(id, /^\d{5,15}$/)
})

test('limpia el nickname sin perder símbolos del juego', () => {
  assert.equal(cleanNickname('  ŧHE   NeXking1 '), 'ŧHE NeXking1')
  assert.equal(cleanNickname('NY  Gღ RU ✝'), 'NY Gღ RU ✝')
})
