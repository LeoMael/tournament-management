import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'

// Fecha de inicio de la fase según sus partidas: la programada más temprana.
export function stageStartsAt(matches) {
  const times = (matches ?? []).filter((m) => m?.scheduled_at).map((m) => new Date(m.scheduled_at).getTime()).filter(Number.isFinite)
  return times.length ? new Date(Math.min(...times)).toISOString() : null
}

// Fecha de cada grupo según el cronograma: { [grupo]: starts_at } a partir de los vínculos de la fase.
export function roomEventDates(links, events) {
  const startsById = new Map((events ?? []).map((e) => [e.id, e.starts_at]))
  const out = {}
  for (const link of links ?? []) {
    const startsAt = startsById.get(link.event_id)
    if (Number.isInteger(link.room_no) && startsAt && Number.isFinite(new Date(startsAt).getTime())) out[link.room_no] = startsAt
  }
  return out
}

const upper = (value) => value.toLocaleUpperCase('es-PE')

// Mensaje de WhatsApp para avisar a un equipo que clasificó a esta fase (creada con «Continuar fase»).
// Mismo estilo que «Informar grupo»: título en negrita, fecha, slot destacado y link a resultados.
export function qualifiedNoticeLink({ stage, team, slot, group = '', startsAt = null }) {
  const phone = whatsappPhone(team?.captain_whatsapp)
  const teamName = team?.team_name?.trim()
  const phase = stage?.name?.trim()
  if (!phone || !teamName || !phase || !Array.isArray(stage?.config?.participants) || !stage.config.participants.includes(team.id)) return null
  const lines = [`*${upper(teamName)}*`, `🏆 *¡CLASIFICADOS A LA ${upper(phase)}!*`, 'Ragnarok U-Series · Free Fire', '']
  if (startsAt && Number.isFinite(new Date(startsAt).getTime())) {
    lines.push(`📅 ${new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(startsAt))} (Perú)`)
  }
  if (Number.isInteger(slot) && slot >= 1 && slot <= 12) {
    lines.push(`*${group ? `${upper(group)} · ` : ''}TU SLOT ASIGNADO: ${String(slot).padStart(2, '0')}*`)
  }
  if (lines.at(-1) !== '') lines.push('')
  lines.push('El ID y la contraseña de la sala se enviarán por este chat antes del inicio.', '',
    'Consulta la tabla de finalistas (selecciona Free Fire):', 'https://ragnarokseries.games/resultados')
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}
