import test from 'node:test'
import assert from 'node:assert/strict'
import { qualifiedNoticeLink, roomEventDates, stageStartsAt } from '../src/features/stages/lib/qualifiedWhatsApp.js'

const stage = { name: 'Gran final', config: { participants: ['t1'] } }
const team = { id: 't1', team_name: 'Escuadron perrón', captain_whatsapp: '987654321' }
const text = (href) => decodeURIComponent(new URL(href).searchParams.get('text'))

test('arma el aviso de clasificado con el estilo de los demás avisos', () => {
  const href = qualifiedNoticeLink({ stage, team, slot: 1, startsAt: '2026-12-13T23:00:00Z' })
  assert.ok(href.startsWith('https://wa.me/51987654321?text='))
  assert.deepEqual(text(href).replace(/[\u00a0\u202f]/g, ' ').split('\n'), [
    '*ESCUADRON PERRÓN*',
    '🏆 *¡CLASIFICADOS A LA GRAN FINAL!*',
    'Ragnarok U-Series · Free Fire',
    '',
    '📅 domingo, 13 de diciembre de 2026, 6:00 p. m. (Perú)',
    '*TU SLOT ASIGNADO: 01*',
    '',
    'El ID y la contraseña de la sala se enviarán por este chat antes del inicio.',
    '',
    'Consulta la tabla de finalistas (selecciona Free Fire):',
    'https://ragnarokseries.games/resultados',
  ])
})

test('incluye el grupo cuando la fase tiene varios grupos y omite lo que falta', () => {
  assert.match(text(qualifiedNoticeLink({ stage, team, slot: 3, group: 'Grupo B' })), /\*GRUPO B · TU SLOT ASIGNADO: 03\*/)
  const msg = text(qualifiedNoticeLink({ stage, team }))
  assert.doesNotMatch(msg, /📅|SLOT/)
  assert.doesNotMatch(msg, /\n\n\n/)
})

test('solo para clasificados de una fase creada con Continuar fase y con WhatsApp válido', () => {
  assert.equal(qualifiedNoticeLink({ stage: { name: 'Fase', config: {} }, team, slot: 1 }), null)
  assert.equal(qualifiedNoticeLink({ stage, team: { ...team, id: 't2' }, slot: 1 }), null)
  assert.equal(qualifiedNoticeLink({ stage, team: { ...team, captain_whatsapp: '12' }, slot: 1 }), null)
})

test('fecha del cronograma por grupo según los vínculos de la fase', () => {
  const links = [{ room_no: 1, event_id: 'e1' }, { room_no: 2, event_id: 'e2' }, { room_no: 3, event_id: 'falta' }]
  const events = [{ id: 'e1', starts_at: '2026-12-13T23:00:00Z' }, { id: 'e2', starts_at: null }]
  assert.deepEqual(roomEventDates(links, events), { 1: '2026-12-13T23:00:00Z' })
  assert.deepEqual(roomEventDates(null, null), {})
})

test('la fecha de las partidas es la programada más temprana', () => {
  assert.equal(stageStartsAt([{ scheduled_at: '2026-12-14T01:00:00Z' }, { scheduled_at: null }, { scheduled_at: '2026-12-13T23:00:00Z' }]), '2026-12-13T23:00:00.000Z')
  assert.equal(stageStartsAt([{ scheduled_at: null }]), null)
})
