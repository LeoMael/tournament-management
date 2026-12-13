import test from 'node:test'
import assert from 'node:assert/strict'
import { qualifiedNoticeLink, stageStartsAt } from '../src/lib/qualifiedWhatsApp.js'

const stage = { name: 'Gran Final', config: { participants: ['t1'] } }
const team = { id: 't1', team_name: 'Los Lobos', captain_whatsapp: '987654321' }
const text = (href) => decodeURIComponent(new URL(href).searchParams.get('text'))

test('arma el aviso de clasificado con fase, fecha y slot', () => {
  const href = qualifiedNoticeLink({ stage, team, slot: 5, startsAt: '2026-12-13T23:00:00Z' })
  assert.ok(href.startsWith('https://wa.me/51987654321?text='))
  const msg = text(href)
  assert.match(msg, /¡Felicidades, \*Los Lobos\*! 🎉/)
  assert.match(msg, /clasificó a la Gran Final\* de \*Ragnarok U-Series\*/)
  assert.match(msg, /📅 domingo, 13 de diciembre de 2026, 6:00\sp\.\sm\.\s\(Perú\)/)
  assert.match(msg, /🎯 \*Slot asignado: 05\*/)
  assert.match(msg, /indicaciones y el acceso a la sala antes del inicio/)
})

test('incluye el grupo cuando la fase tiene varios grupos y omite lo que falta', () => {
  assert.match(text(qualifiedNoticeLink({ stage, team, slot: 3, group: 'Grupo B' })), /🎯 \*Grupo B · Slot asignado: 03\*/)
  const msg = text(qualifiedNoticeLink({ stage, team }))
  assert.doesNotMatch(msg, /📅|🎯/)
  assert.doesNotMatch(msg, /\n\n\n/)
})

test('solo para clasificados de una fase creada con Continuar fase y con WhatsApp válido', () => {
  assert.equal(qualifiedNoticeLink({ stage: { name: 'Fase', config: {} }, team, slot: 1 }), null)
  assert.equal(qualifiedNoticeLink({ stage, team: { ...team, id: 't2' }, slot: 1 }), null)
  assert.equal(qualifiedNoticeLink({ stage, team: { ...team, captain_whatsapp: '12' }, slot: 1 }), null)
})

test('la fecha de la fase es la partida programada más temprana', () => {
  assert.equal(stageStartsAt([{ scheduled_at: '2026-12-14T01:00:00Z' }, { scheduled_at: null }, { scheduled_at: '2026-12-13T23:00:00Z' }]), '2026-12-13T23:00:00.000Z')
  assert.equal(stageStartsAt([{ scheduled_at: null }]), null)
})
