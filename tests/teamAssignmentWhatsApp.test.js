import test from 'node:test'
import assert from 'node:assert/strict'
import { teamAssignmentLink } from '../src/features/registrations/lib/teamAssignmentWhatsApp.js'
import { whatsappLaunchUrl } from '../src/shared/lib/whatsappLaunch.js'
const context = { game_key: 'ff', whatsapp: '987654321', team_name: 'Equipo ★ & +', event_title: 'Clasificatoria · Grupo A', starts_at: '2026-11-29T00:00:00Z', slot: 7 }

test('aviso FF usa contacto, grupo y hora Perú sin credenciales ni slot inventado', () => {
  const link = new URL(teamAssignmentLink(context)), text = link.searchParams.get('text')
  assert.equal(link.pathname, '/51987654321')
  for (const part of ['Equipo ★ & +', 'Grupo A', '28 de noviembre', '7:00', '(Perú)', 'se enviarán']) assert.ok(text.includes(part), part)
  for (const part of ['ID:', 'Contraseña:', 'Yape', 'El slot y el acceso']) assert.ok(!text.includes(part))
  assert.ok(text.includes('*TU SLOT ASIGNADO: 07*'))
  assert.ok(text.includes('https://ragnarokseries.games/resultados'))
  for (const slot of [null, undefined, 0, 13, '7']) assert.equal(teamAssignmentLink({ ...context, slot }), null)
  assert.equal(new URL(whatsappLaunchUrl(link.href, 'app')).searchParams.get('text'), text)
})

test('aviso MLBB incluye bloque y rival, y rechaza datos incompletos', () => {
  const mlbb = { ...context, game_key: 'mlbb', event_title: 'Bloque 2', rival_name: 'Rival ꧁ & ꧂' }
  const text = new URL(teamAssignmentLink(mlbb)).searchParams.get('text')
  assert.ok(text.includes('Bloque 2') && text.includes('Rival: Rival ꧁ & ꧂'))
  assert.ok(!text.includes('TU SLOT') && !text.includes('/resultados'))
  for (const patch of [{ whatsapp: 'inválido' }, { event_title: '' }, { starts_at: null }, { starts_at: 'fecha inválida' }, { rival_name: '' }]) assert.equal(teamAssignmentLink({ ...mlbb, ...patch }), null)
})
