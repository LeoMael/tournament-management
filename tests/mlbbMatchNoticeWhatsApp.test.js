import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mlbbByeNoticeLink,
  mlbbByeNoticeMessage,
  mlbbMatchNoticeLink,
  mlbbMatchNoticeMessage,
} from '../src/features/stages/lib/mlbbMatchNoticeWhatsApp.js'
import { whatsappLaunchUrl } from '../src/shared/lib/whatsappLaunch.js'

test('aviso de cruce MLBB incluye rival, fecha Perú, aviso de acceso aparte y funciona en web y app', () => {
  const ctx = {
    team_name: 'Team Alpha',
    whatsapp: '987654321',
    rival_name: 'Team Beta',
    stage_name: 'Eliminatorias',
    round_label: 'Ronda 1',
    match_label: 'M1',
    best_of: 1,
    scheduled_at: '2026-11-29T00:00:00Z', // 28 nov 2026, 7:00 p. m. Perú
  }
  const msg = mlbbMatchNoticeMessage(ctx)
  assert.match(msg, /\*Team Alpha\*/)
  assert.match(msg, /\*Eliminatorias · Ronda 1 \(M1 · BO1\)\*/)
  assert.match(msg, /Rival: Team Beta/)
  assert.match(msg, /\(Perú\)/)
  assert.match(msg, /El acceso y las indicaciones se enviarán por este chat antes del inicio\./)
  assert.match(msg, /https:\/\/ragnarokseries\.games\/resultados/)
  assert.doesNotMatch(msg, /Contraseña:/i)

  const href = mlbbMatchNoticeLink(ctx)
  assert.ok(href.startsWith('https://wa.me/51987654321?text='))
  const webUrl = whatsappLaunchUrl(href, 'web')
  const appUrl = whatsappLaunchUrl(href, 'app')
  assert.equal(webUrl, href)
  assert.ok(appUrl.startsWith('whatsapp://send?phone=51987654321&text='))
})

test('aviso de cruce sin hora cargada indica Horario: Por confirmar y respeta bloque vinculado', () => {
  const msg = mlbbMatchNoticeMessage({
    team_name: 'Team Alpha',
    whatsapp: '+51 987 654 321',
    rival_name: 'Team Beta',
    stage_name: 'Eliminatorias',
    round_label: 'Cuartos de final',
    match_label: 'M7',
    best_of: 3,
    event_title: 'Bloque A · Cuartos',
    scheduled_at: null,
  })
  assert.match(msg, /Bloque: Bloque A · Cuartos/)
  assert.match(msg, /Horario: Por confirmar/)
})

test('aviso de pase directo (Bye) soporta Cuartos y Semifinal con rival pendiente o confirmado', () => {
  const pendingCtx = {
    team_name: 'Team Omega',
    whatsapp: '912345678',
    stage_name: 'Eliminatorias',
    current_round_name: 'Ronda 1',
    next_round_name: 'Cuartos de final',
    next_rival_label: 'Ganador M5',
    next_rival_known: false,
  }
  const pendingMsg = mlbbByeNoticeMessage(pendingCtx)
  assert.match(pendingMsg, /Tu equipo pasa directo a Cuartos de final \(en espera de rival: Ganador M5\)\./)
  assert.match(pendingMsg, /El acceso y las indicaciones se enviarán por este chat antes del inicio\./)
  const pendingHref = mlbbByeNoticeLink(pendingCtx)
  assert.ok(whatsappLaunchUrl(pendingHref, 'app')?.startsWith('whatsapp://send?phone=51912345678&text='))

  const knownMsg = mlbbByeNoticeMessage({
    team_name: 'Team Sigma',
    whatsapp: '+56 912345678',
    stage_name: 'Eliminatorias',
    current_round_name: 'Cuartos de final',
    next_round_name: 'Semifinal',
    next_rival_label: 'Team Gamma',
    next_rival_known: true,
    next_scheduled_at: '2026-11-30T01:00:00Z',
  })
  assert.match(knownMsg, /Tu equipo pasa directo a Semifinal\. Tu próximo rival es: Team Gamma\./)
  assert.match(knownMsg, /Siguiente partido: .+\(Perú\)/)
})

test('rechaza teléfonos inválidos o datos incompletos', () => {
  assert.equal(mlbbMatchNoticeLink({ team_name: 'A', rival_name: 'B', stage_name: 'S', whatsapp: '123' }), null)
  assert.equal(mlbbMatchNoticeLink({ team_name: 'A', rival_name: '', stage_name: 'S', whatsapp: '987654321' }), null)
  assert.equal(mlbbByeNoticeLink({ team_name: 'A', stage_name: 'S', next_round_name: '', whatsapp: '987654321' }), null)
})
