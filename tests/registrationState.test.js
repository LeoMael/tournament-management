import test from 'node:test'
import assert from 'node:assert/strict'
import { gameDeadline, registrationState } from '../src/features/registrations/lib/registrationState.js'

const now = Date.parse('2026-12-19T12:00:00Z')
const past = '2026-12-12T16:59:00Z'
const future = '2026-12-25T16:59:00Z'

test('cada juego se abre y cierra con su propia fecha', () => {
  const settings = { registration_deadline: past, registration_open: true }
  assert.equal(registrationState({ is_open: true, registration_deadline: future }, settings, now).open, true)
  assert.equal(registrationState({ is_open: true, registration_deadline: past }, settings, now).open, false)
  assert.equal(registrationState({ is_open: false, registration_deadline: future }, settings, now).open, false)
})

test('sin la migración 056 se usa la fecha común', () => {
  assert.equal(gameDeadline({ is_open: true }, { registration_deadline: future }), future)
  assert.equal(registrationState({ is_open: true }, { registration_deadline: future }, now).open, true)
  assert.equal(registrationState({ is_open: true }, { registration_deadline: past }, now).open, false)
  assert.equal(registrationState({ is_open: true }, null, now).open, false)
})
