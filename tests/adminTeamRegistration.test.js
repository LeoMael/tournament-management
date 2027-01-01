import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAdminTeam, emptyPlayers, playerRole } from '../src/features/registrations/lib/adminTeamRegistration.js'

const ff = { key: 'ff', name: 'Free Fire', price: 15, starters: 4, substitutes: 1 }
const form = {
  teamName: '  Lobos   Rojos ', captainName: 'Ana Pérez', whatsappCountry: 'PE', whatsapp: '987 654 321',
  sameYape: true, yape: '', institution: '', guest: false, players: ['Uno', 'Dos ✝', 'Tres', 'Cuatro', ''],
}

test('arma un equipo aprobado igual que la inscripción web', () => {
  const { registration, players } = buildAdminTeam({ game: ff, form, now: 1765500000123 })
  assert.deepEqual(registration, {
    game_key: 'ff', team_name: 'Lobos Rojos', captain_name: 'Ana Pérez', captain_whatsapp: '987654321', prize_yape_phone: '987654321',
    institution: 'Otra', other_institution: 'Independiente', professional_school: 'Independiente', amount_due: 15, status: 'approved',
  })
  assert.equal(players.length, 4)
  assert.deepEqual(players[0], { game_key: 'ff', slot: 1, is_substitute: false, nickname: 'Uno', game_player_id: '99000012301' })
  assert.equal(players[3].game_player_id, '99000012304')
})

test('equipo invitado queda en S/ 0 y el suplente se guarda como suplente', () => {
  const { registration, players } = buildAdminTeam({ game: ff, form: { ...form, guest: true, players: ['A', 'B', 'C', 'D', 'Sup'] } })
  assert.equal(registration.amount_due, 0)
  assert.deepEqual(players.map((p) => [p.slot, p.is_substitute]), [[1, false], [2, false], [3, false], [4, false], [5, true]])
})

test('WhatsApp de otro país; el Yape siempre peruano', () => {
  const foreign = { ...form, whatsappCountry: 'IT', whatsapp: '333 123 4567', sameYape: true, yape: '912345678' }
  const { registration } = buildAdminTeam({ game: ff, form: foreign })
  assert.equal(registration.captain_whatsapp, '393331234567')
  assert.equal(registration.prize_yape_phone, '912345678')
  assert.throws(() => buildAdminTeam({ game: ff, form: { ...foreign, yape: '' } }), /Yape para premios/)
})

test('UNAP se guarda como en la web', () => {
  const { registration } = buildAdminTeam({ game: ff, form: { ...form, institution: 'unap' } })
  assert.equal(registration.institution, 'UNAP')
  assert.equal(registration.other_institution, null)
  assert.equal(registration.professional_school, 'UNAP')
})

test('pide los datos obligatorios con mensajes claros', () => {
  assert.throws(() => buildAdminTeam({ game: null, form }), /Elige el juego/)
  assert.throws(() => buildAdminTeam({ game: ff, form: { ...form, teamName: 'AB' } }), /3 a 40/)
  assert.throws(() => buildAdminTeam({ game: ff, form: { ...form, captainName: '' } }), /capitán o titular/)
  assert.doesNotThrow(() => buildAdminTeam({ game: ff, form: { ...form, captainName: 'yo' } }))
  assert.throws(() => buildAdminTeam({ game: ff, form: { ...form, whatsapp: '123' } }), /9 dígitos/)
  const partial = buildAdminTeam({ game: ff, form: { ...form, players: ['Uno', '', 'Tres', '', ''] } }).players
  assert.deepEqual(partial.map((p) => [p.slot, p.is_substitute]), [[1, false], [3, false]])
  assert.equal(buildAdminTeam({ game: ff, form: { ...form, players: ['', '', '', '', ''] } }).players.length, 0)
  assert.throws(() => buildAdminTeam({ game: ff, form: { ...form, players: ['Uno', 'Dos', 'Tres', 'x'.repeat(51), ''] } }), /50 caracteres/)
  assert.throws(() => buildAdminTeam({ game: ff, form: { ...form, captainName: 'Ana <b>' } }), /no permitidos/)
  assert.doesNotThrow(() => buildAdminTeam({ game: ff, form: { ...form, teamName: 'Team <3' } }))
})

test('filas del roster según titulares y suplentes del juego', () => {
  assert.equal(emptyPlayers(ff).length, 5)
  assert.equal(emptyPlayers({ starters: 5, substitutes: 2 }).length, 7)
  assert.deepEqual([0, 1, 4].map((i) => playerRole(i, 4)), ['Capitán', 'Titular 2', 'Suplente 1'])
})
