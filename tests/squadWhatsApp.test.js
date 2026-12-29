import test from 'node:test'
import assert from 'node:assert/strict'
import { squadAccessLink } from '../src/features/stages/lib/squadWhatsApp.js'

const context = {
  stage: { id: 'stage-a', edition_id: 'edition-a', game_key: 'ff', type: 'battle_royale', name: 'Final', config: { rooms: 2, participants: ['team-a'], room_of: { 'team-a': 2 } } },
  match: { id: 'match-a', stage_id: 'stage-a', edition_id: 'edition-a', round: 3, status: 'scheduled', scheduled_at: '2026-11-16T01:00:00Z' }, room: 2,
  team: { id: 'team-a', edition_id: 'edition-a', game_key: 'ff', status: 'approved', team_name: 'Equipo & +', captain_name: 'Capitán', captain_whatsapp: '987654321', prize_yape_phone: '912345678' }, slot: 4,
  access: { match_id: 'match-a', room_no: 2, game_room_id: '123456', room_password: 'a&+ ñ' },
}
test('acceso de escuadras se dirige al capitán con slot, partida y sala exactos', () => {
  const link = new URL(squadAccessLink(context)), message = link.searchParams.get('text')
  assert.equal(link.pathname, '/51987654321')
  for (const part of ['SLOT: 04', 'GRUPO B · PARTIDA 3', 'Equipo & +', 'ID: 123456', 'Contraseña: a&+ ñ', 'Perú', 'Toda la escuadra debe ocupar ESTRICTAMENTE el slot 04.']) assert.ok(message.includes(part))
  assert.ok(message.includes('*SLOT: 04*\nID: 123456\nContraseña: a&+ ñ'))
})

test('clasificatoria anuncia dos partidas y descanso solo antes de la segunda', () => {
  const stage = { ...context.stage, config: { ...context.stage.config, br_tiebreak_mode: 'qualifier', lobbies: 2 } }
  const message = (round) => new URL(squadAccessLink({ ...context, stage, match: { ...context.match, round } })).searchParams.get('text')
  assert.match(message(1), /\*CLASIFICATORIA · GRUPO B · 2 PARTIDAS\*/)
  assert.match(message(1), /Se disputarán \*2 partidas en esta misma sala\*, con \*10 minutos de descanso entre ambas\*/)
  assert.match(message(1), /Se mantendrán el mismo ID y contraseña/)
  assert.match(message(1), /Al finalizar cada descanso, toda la escuadra deberá estar lista en su slot para continuar/)
  assert.doesNotMatch(message(1), /se enviará|atentos por este chat/)
  assert.match(message(2), /\*CLASIFICATORIA · GRUPO B · PARTIDA 2 DE 2\*/)
  assert.doesNotMatch(message(2), /descanso|segunda se enviará/)
  assert.match(message(2), /ESTRICTAMENTE el slot 04/)
})

test('gran final usa tres partidas y no promete otro acceso después de la última', () => {
  const stage = { ...context.stage, config: { ...context.stage.config, rooms: 1, br_tiebreak_mode: 'final', lobbies: 3 } }
  const message = (round) => new URL(squadAccessLink({ ...context, stage, room: 1, access: { ...context.access, room_no: 1 }, match: { ...context.match, round } })).searchParams.get('text')
  assert.match(message(1), /\*GRAN FINAL · 3 PARTIDAS\*/)
  assert.match(message(2), /3 partidas/)
  assert.match(message(2), /3 partidas en esta misma sala/)
  assert.match(message(2), /10 minutos de descanso entre cada partida/)
  assert.match(message(2), /Se mantendrán el mismo ID y contraseña/)
  assert.match(message(2), /lista en su slot para continuar/)
  assert.doesNotMatch(message(1) + message(2), /se enviará|atentos por este chat/)
  assert.match(message(3), /GRAN FINAL · PARTIDA 3 DE 3/)
  assert.doesNotMatch(message(3), /descanso|siguiente partida/)
})
test('no prepara acceso de otra sala, fase, partida, edición, no aprobados o partidas terminadas', () => {
  for (const patch of [
    { room: 1 }, { closed: true }, { slot: 0 },
    { access: { ...context.access, match_id: 'other' } }, { access: { ...context.access, room_password: '' } },
    { match: { ...context.match, stage_id: 'other' } }, { match: { ...context.match, status: 'completed' } },
    { team: { ...context.team, game_key: 'mlbb' } }, { team: { ...context.team, status: 'pending' } },
    { team: { ...context.team, edition_id: 'other' } }, { team: { ...context.team, captain_whatsapp: 'no' } },
    { stage: { ...context.stage, config: { ...context.stage.config, participants: [] } } },
  ]) assert.equal(squadAccessLink({ ...context, ...patch }), null)
})
test('no inventa fecha si la partida no tiene horario', () => {
  const link = new URL(squadAccessLink({ ...context, match: { ...context.match, scheduled_at: null } }))
  assert.ok(!link.searchParams.get('text').includes('Fecha y hora:'))
})

test('torneo directo anuncia todas las partidas en un solo mensaje, sin hablar de grupo, clasificatoria ni final', () => {
  const stage = { ...context.stage, name: 'Torneo relámpago', config: { ...context.stage.config, rooms: 1, br_tiebreak_mode: 'direct', lobbies: 2 } }
  const message = (round) => new URL(squadAccessLink({ ...context, stage, room: 1, access: { ...context.access, room_no: 1 }, match: { ...context.match, round } })).searchParams.get('text')
  assert.match(message(1), /\*TORNEO RELÁMPAGO · 2 PARTIDAS\*/)
  assert.doesNotMatch(message(1), /PARTIDA 1/)
  stage.config.lobbies = 1
  assert.match(message(1), /\*TORNEO RELÁMPAGO · 1 PARTIDA\*/)
  assert.doesNotMatch(message(1), /descanso/)
  stage.config.lobbies = 2
  assert.match(message(1), /2 partidas en esta misma sala/)
  assert.match(message(2), /\*TORNEO RELÁMPAGO · PARTIDA 2 DE 2\*/)
  assert.doesNotMatch(message(1) + message(2), /GENERAL|GRUPO|CLASIFICATORIA|FINAL ·/)
})
