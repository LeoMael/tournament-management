import test from 'node:test'
import assert from 'node:assert/strict'
import { teamConfirmationLink } from '../src/features/registrations/lib/teamWhatsApp.js'
import { whatsappLaunchUrl } from '../src/shared/lib/whatsappLaunch.js'

const registration = { status: 'approved', game_key: 'mlbb', team_name: '꧁Team & + ñ꧂', captain_name: 'Capitán + & ñ', captain_whatsapp: '987654321', prize_yape_phone: '912345678' }

test('ambos juegos abren la aplicación con el mismo mensaje y WhatsApp de contacto, sin usar el Yape', () => {
  for (const game_key of ['mlbb', 'ff']) {
    const original = teamConfirmationLink({ ...registration, game_key })
    const web = new URL(original), app = new URL(whatsappLaunchUrl(original, 'app'))
    assert.equal(app.protocol, 'whatsapp:')
    assert.equal(app.searchParams.get('phone'), '51987654321')
    assert.equal(app.searchParams.get('text'), web.searchParams.get('text'))
    assert.equal(whatsappLaunchUrl(original, 'web'), original)
  }
})

test('confirmación MLBB abre el número del capitán con equipo y juego correctos', () => {
  const link = new URL(teamConfirmationLink(registration))
  assert.equal(link.origin, 'https://wa.me')
  assert.equal(link.pathname, '/51987654321')
  const message = link.searchParams.get('text')
  for (const value of [registration.team_name, 'Mobile Legends: Bang Bang', 'está oficialmente inscrito']) assert.ok(message.includes(value))
  assert.ok(!message.includes(registration.captain_name))
  assert.ok(message.includes('https://ragnarokseries.games/cronograma'))
  assert.ok(message.includes('Mantente atento a este chat: aquí te enviaremos el acceso a la sala antes del inicio de tu partida.'))
  assert.ok(!message.includes('Contraseña:'))
  assert.ok(!message.includes('Tu slot:'))
  assert.ok(!message.includes('Fecha y hora:'))
})

test('confirmación Free Fire funciona para equipos y conserva el prefijo internacional', () => {
  const link = new URL(teamConfirmationLink({ ...registration, game_key: 'ff', captain_whatsapp: '+57 3001234567' }))
  assert.equal(link.pathname, '/573001234567')
  assert.ok(link.searchParams.get('text').includes('en el torneo de *Free Fire*.'))
  assert.ok(!link.searchParams.get('text').includes('Mobile Legends'))
})

test('no prepara confirmaciones para no aprobados, juegos ajenos o datos inválidos', () => {
  for (const status of ['pending', 'rejected', 'withdrawn']) assert.equal(teamConfirmationLink({ ...registration, status }), null)
  assert.equal(teamConfirmationLink({ ...registration, game_key: 'other' }), null)
  assert.equal(teamConfirmationLink({ ...registration, captain_whatsapp: 'no válido' }), null)
  assert.equal(teamConfirmationLink({ ...registration, team_name: '' }), null)
})

test('la confirmación se dirige al equipo aunque el titular del comprobante sea otra persona o no esté indicado', () => {
  for (const game_key of ['ff', 'mlbb']) {
    const original = new URL(teamConfirmationLink({ ...registration, game_key })).searchParams.get('text')
    for (const captain_name of ['Otra persona', '', null]) {
      const message = new URL(teamConfirmationLink({ ...registration, game_key, captain_name })).searchParams.get('text')
      assert.equal(message, original)
      assert.ok(message.startsWith('*INSCRIPCIÓN CONFIRMADA ✓*'))
      assert.ok(message.includes('*La asignación de tu equipo al grupo o bloque correspondiente se comunicará por este chat unas horas antes del inicio del torneo.*'))
    }
  }
})
