import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'

export function teamAssignmentLink(context) {
  const phone = whatsappPhone(context?.whatsapp)
  if (!phone || !['ff', 'mlbb'].includes(context?.game_key) || !context.team_name?.trim() || !context.event_title?.trim()
    || !Number.isFinite(new Date(context.starts_at).getTime()) || !context.starts_at
    || context.game_key === 'mlbb' && !context.rival_name?.trim()
    || context.game_key === 'ff' && (!Number.isInteger(context.slot) || context.slot < 1 || context.slot > 12)) return null
  const date = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(context.starts_at))
  const lines = [`*${context.team_name}*`, `*${context.event_title}*`, `${date} (Perú)`]
  if (context.game_key === 'mlbb') lines.push(`Rival: ${context.rival_name}`)
  if (context.game_key === 'ff') lines.push('', `*TU SLOT ASIGNADO: ${String(context.slot).padStart(2, '0')}*`)
  lines.push('', context.game_key === 'ff'
    ? 'El ID y la contraseña de la sala se enviarán por este chat antes del inicio.'
    : 'El acceso y las indicaciones se enviarán por este chat antes del inicio.')
  if (context.game_key === 'ff') lines.push('', 'Consulta grupos, slots y equipos (selecciona Free Fire):', 'https://ragnarokseries.games/resultados')
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}
