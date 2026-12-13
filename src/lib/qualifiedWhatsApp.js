import { whatsappPhone } from './soloWhatsApp.js'

// Fecha de inicio de la fase: la partida programada más temprana.
export function stageStartsAt(matches) {
  const times = (matches ?? []).filter((m) => m?.scheduled_at).map((m) => new Date(m.scheduled_at).getTime()).filter(Number.isFinite)
  return times.length ? new Date(Math.min(...times)).toISOString() : null
}

// Mensaje de WhatsApp para avisar a un equipo que clasificó a esta fase (creada con «Continuar fase»).
export function qualifiedNoticeLink({ stage, team, slot, group = '', startsAt = null }) {
  const phone = whatsappPhone(team?.captain_whatsapp)
  const teamName = team?.team_name?.trim()
  const phase = stage?.name?.trim()
  if (!phone || !teamName || !phase || !Array.isArray(stage?.config?.participants) || !stage.config.participants.includes(team.id)) return null
  const lines = [`¡Felicidades, *${teamName}*! 🎉`, '', `Tu equipo *clasificó a la ${phase}* de *Ragnarok U-Series*.`, '']
  if (startsAt && Number.isFinite(new Date(startsAt).getTime())) {
    lines.push(`📅 ${new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(startsAt))} (Perú)`)
  }
  if (Number.isInteger(slot) && slot >= 1 && slot <= 12) {
    lines.push(`🎯 *${group ? `${group} · ` : ''}Slot asignado: ${String(slot).padStart(2, '0')}*`)
  }
  if (lines.at(-1) !== '') lines.push('')
  lines.push('Te enviaremos por este chat las indicaciones y el acceso a la sala antes del inicio.', '', '¡Éxitos! 🎮')
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}
