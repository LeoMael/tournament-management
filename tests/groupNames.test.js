import test from 'node:test'
import assert from 'node:assert/strict'
import { brRoomLabel, groupLabel } from '../src/features/stages/lib/rooms.js'
import { squadAccessLink } from '../src/features/stages/lib/squadWhatsApp.js'

test('los grupos usan el nombre automático si no se escribió uno', () => {
  assert.equal(groupLabel(1, 3), 'Grupo A')
  assert.equal(groupLabel(3, 3), 'Grupo C')
  assert.equal(groupLabel(1, 1), 'General')
  assert.equal(groupLabel(2, 2, { 2: '   ' }), 'Grupo B')
  assert.equal(brRoomLabel({ game_key: 'ff', config: {} }, 1), 'General')
  assert.equal(brRoomLabel({ game_key: 'ff', config: { rooms: 2 } }, 2), 'Grupo B')
})

test('los grupos usan el nombre propio escrito en el panel', () => {
  assert.equal(groupLabel(1, 2, { 1: ' Norte ' }), 'Norte')
  assert.equal(groupLabel(1, 1, { 1: 'Final U' }), 'Final U')
  assert.equal(brRoomLabel({ game_key: 'ff', config: { rooms: 2, room_names: { 2: 'Sur' } } }, 2), 'Sur')
  assert.equal(brRoomLabel({ game_key: 'ff', config: { room_names: { 1: 'Final U' } } }, 1), 'Final U')
})

test('el WhatsApp de acceso usa el nombre propio del grupo, también en la gran final', () => {
  const stage = { id: 's', edition_id: 'e', game_key: 'ff', type: 'battle_royale', name: 'Final', config: { rooms: 1, br_tiebreak_mode: 'final', lobbies: 3, room_names: { 1: 'Final U' } } }
  const context = {
    stage, room: 1, slot: 4,
    match: { id: 'm', stage_id: 's', edition_id: 'e', round: 1, status: 'scheduled' },
    team: { id: 't', edition_id: 'e', game_key: 'ff', status: 'approved', team_name: 'Equipo', captain_name: 'Capitán', captain_whatsapp: '987654321' },
    access: { match_id: 'm', room_no: 1, game_room_id: '123', room_password: 'abc' },
  }
  assert.match(new URL(squadAccessLink(context)).searchParams.get('text'), /FINAL U · PARTIDA 1 DE 3/)
})
