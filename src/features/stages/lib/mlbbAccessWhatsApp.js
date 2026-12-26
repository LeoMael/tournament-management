import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'

export function mlbbAccessLink(payload, teamId) {
  const match = payload?.match, access = payload?.access, teams = payload?.teams
  if (!match || !access?.for_current_teams || !access.revision || !access.game_room_id?.trim() || !access.room_password?.trim()
    || !Array.isArray(teams) || teams.length !== 2 || !match.team_a || !match.team_b || match.team_a === match.team_b
    || ![match.team_a, match.team_b].includes(teamId)) return null
  const team = teams.find((t) => t.id === teamId), rival = teams.find((t) => t.id === (teamId === match.team_a ? match.team_b : match.team_a))
  const phone = whatsappPhone(team?.whatsapp)
  if (!phone || !team.team_name?.trim() || !rival?.team_name?.trim()) return null
  const lines = [`Acceso para *${team.team_name}*`, `Rival: ${rival.team_name}`, '', `ID: ${access.game_room_id}`, `Contraseña: ${access.room_password}`, '', `${match.stage_name} · BO${match.best_of}`]
  if (match.scheduled_at && Number.isFinite(new Date(match.scheduled_at).getTime())) lines.push(new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(match.scheduled_at)) + ' (Perú)')
  lines.push('', 'Comparte el acceso únicamente con los integrantes de tu equipo.')
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}
