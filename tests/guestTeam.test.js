import test from 'node:test'
import assert from 'node:assert/strict'
import { canToggleGuest, isGuestTeam } from '../src/features/registrations/lib/guestTeam.js'

const team = { registration_origin: 'team', status: 'approved', amount_due: 15 }

test('un equipo con S/ 0 y tarifa del juego mayor a 0 es invitado', () => {
  assert.equal(isGuestTeam({ ...team, amount_due: 0 }, 15), true)
  assert.equal(isGuestTeam({ ...team, amount_due: '0.00' }, '15.00'), true)
  assert.equal(isGuestTeam(team, 15), false)
})

test('no marca invitados si el juego es gratis, si falta la tarifa o si el equipo vino de individuales', () => {
  assert.equal(isGuestTeam({ ...team, amount_due: 0 }, 0), false)
  assert.equal(isGuestTeam({ ...team, amount_due: 0 }, undefined), false)
  assert.equal(isGuestTeam({ ...team, amount_due: 0, registration_origin: 'individual' }, 15), false)
})

test('solo se puede marcar o quitar en equipos pendientes o aprobados', () => {
  assert.equal(canToggleGuest(team, 15), true)
  assert.equal(canToggleGuest({ ...team, status: 'pending' }, 15), true)
  for (const status of ['rejected', 'withdrawn']) assert.equal(canToggleGuest({ ...team, status }, 15), false)
  assert.equal(canToggleGuest({ ...team, registration_origin: 'individual' }, 15), false)
  assert.equal(canToggleGuest(team, 0), false)
})
