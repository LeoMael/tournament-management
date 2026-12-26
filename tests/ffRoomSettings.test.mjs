import test from 'node:test'
import assert from 'node:assert/strict'
import { ffRoomSettings } from '../src/features/ff-rooms/lib/ffRoomSettings.js'

test('las salas mantienen su contexto y plazo al cambiar el torneo por equipos', () => {
  const config = { edition_id: 'nuevo', registration_deadline: '2027-03-01', ff_rooms_edition_id: 'salas', ff_rooms_registration_deadline: '2027-02-01', registration_open: true, solo_enabled: true }
  assert.deepEqual(ffRoomSettings(config), { ...config, edition_id: 'salas', registration_deadline: '2027-02-01' })
  assert.equal(config.edition_id, 'nuevo')
  assert.deepEqual(ffRoomSettings({ edition_id: 'anterior', registration_deadline: '2027-01-01' }), { edition_id: 'anterior', registration_deadline: '2027-01-01' })
})
