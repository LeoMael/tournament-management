import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'
import { brRoomLabel, customGroupName } from './rooms.js'
import { brRounds } from '../../standings/lib/standings.js'

export function squadAccessLink({ stage, match, room, team, slot, access, closed = false }) {
  const phone = whatsappPhone(team?.captain_whatsapp)
  const rooms = Number(stage.config?.rooms) || 1
  const assigned = rooms === 1 ? room === 1 : Number(stage.config?.room_of?.[team?.id]) === room
  if (!phone || !team?.captain_name?.trim() || !team?.team_name?.trim() || closed || stage.game_key !== 'ff' || stage.type !== 'battle_royale' || match.stage_id !== stage.id
    || match.edition_id !== stage.edition_id || team?.edition_id !== stage.edition_id || team?.game_key !== 'ff' || team?.status !== 'approved'
    || match.status === 'completed' || !assigned || !Number.isInteger(slot) || slot < 1 || slot > 12
    || stage.config?.participants && !stage.config.participants.includes(team.id)
    || access?.match_id !== match.id || access?.room_no !== room || !access.game_room_id?.trim() || !access.room_password?.trim()) return null
  const configured = Number(stage.config?.lobbies)
  const total = stage.config?.br_tiebreak_mode ? brRounds(stage)
    : Number.isInteger(configured) && configured >= match.round && configured <= 20 ? configured : null
  const group = rooms === 1 && stage.config?.br_tiebreak_mode === 'final' && !customGroupName(stage.config?.room_names, room) ? 'GRAN FINAL' : brRoomLabel(stage, room).toUpperCase()
  // En un torneo directo hay un solo grupo: basta con decir la partida.
  const title = stage.config?.br_tiebreak_mode === 'direct' && rooms === 1 && !customGroupName(stage.config?.room_names, room) ? '' : group + ' · '
  const lines = [
    'Acceso para *' + team.team_name + '*',
    '', '*' + title + 'PARTIDA ' + match.round + (total ? ' DE ' + total : '') + '*',
    '', '*SLOT: ' + String(slot).padStart(2, '0') + '*',
    'ID: ' + access.game_room_id, 'Contraseña: ' + access.room_password,
  ]
  if (match.scheduled_at && Number.isFinite(new Date(match.scheduled_at).getTime())) lines.push(new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(match.scheduled_at)) + ' (Perú)')
  lines.push('', '*Toda la escuadra debe ocupar ESTRICTAMENTE el slot ' + String(slot).padStart(2, '0') + '.*')
  if (total && match.round < total) lines.push('', 'Se disputarán *' + total + ' partidas en esta misma sala*, con *10 minutos de descanso entre ' + (total === 2 ? 'ambas' : 'cada partida') + '*. Se mantendrán el mismo ID y contraseña. *Al finalizar cada descanso, toda la escuadra deberá estar lista en su slot para continuar.*')
  lines.push('', 'No compartan el acceso con personas ajenas al equipo.')
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(lines.join('\n'))
}
