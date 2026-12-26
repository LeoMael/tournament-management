import test from 'node:test'
import assert from 'node:assert/strict'
import { mlbbAccessLink } from '../src/features/stages/lib/mlbbAccessWhatsApp.js'
import { whatsappLaunchUrl } from '../src/shared/lib/whatsappLaunch.js'

const payload = {
  match: { id: 'match', team_a: 'a', team_b: 'b', stage_name: 'Eliminatorias', best_of: 3, scheduled_at: '2026-11-28T23:00:00Z' },
  access: { revision: 'version', for_current_teams: true, game_room_id: '123456', room_password: 'clave & + ñ' },
  teams: [{ id: 'a', team_name: 'Equipo A ★', whatsapp: '987654321', prize_yape_phone: '999999999' }, { id: 'b', team_name: 'Equipo B', whatsapp: '+57 3001234567' }],
}

test('acceso a cada capitán usa su contacto y el rival contrario con credenciales intactas', () => {
  const a = new URL(mlbbAccessLink(payload, 'a')), b = new URL(mlbbAccessLink(payload, 'b'))
  assert.equal(a.pathname, '/51987654321')
  assert.equal(b.pathname, '/573001234567')
  assert.ok(a.searchParams.get('text').startsWith('Acceso para *Equipo A ★*\nRival: Equipo B'))
  assert.ok(b.searchParams.get('text').startsWith('Acceso para *Equipo B*\nRival: Equipo A ★'))
  for (const part of ['ID: 123456', 'Contraseña: clave & + ñ', 'BO3', 'Perú']) assert.ok(a.searchParams.get('text').includes(part))
  assert.ok(!a.searchParams.get('text').includes('SLOT'))
  assert.equal(new URL(whatsappLaunchUrl(a.href, 'app')).searchParams.get('text'), a.searchParams.get('text'))
})

test('no abre para terceros, emparejamientos cambiados, accesos incompletos ni teléfonos inválidos', () => {
  assert.equal(mlbbAccessLink(payload, 'c'), null)
  assert.equal(mlbbAccessLink({ ...payload, access: { ...payload.access, for_current_teams: false } }, 'a'), null)
  assert.equal(mlbbAccessLink({ ...payload, access: null }, 'a'), null)
  assert.equal(mlbbAccessLink({ ...payload, teams: [payload.teams[0]] }, 'a'), null)
  assert.equal(mlbbAccessLink({ ...payload, teams: [{ ...payload.teams[0], whatsapp: '00000000' }, payload.teams[1]] }, 'a'), null)
  const noTime = mlbbAccessLink({ ...payload, match: { ...payload.match, scheduled_at: null } }, 'a')
  assert.ok(noTime && !new URL(noTime).searchParams.get('text').includes('Perú'))
})
