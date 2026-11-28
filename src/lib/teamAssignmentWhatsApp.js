import { whatsappPhone } from './soloWhatsApp.js'

export function teamAssignmentLink(context) {
  const phone = whatsappPhone(context?.whatsapp)
  if (!phone || !['ff', 'mlbb'].includes(context?.game_key) || !context.team_name?.trim() || !context.event_title?.trim()
    || !Number.isFinite(new Date(context.starts_at).getTime()) || !context.starts_at
    || context.game_key === 'mlbb' && !context.rival_name?.trim()) return null
  const date = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(context.starts_at))
  const lines = [`*${context.team_name}*`, `*${context.event_title}*`, `${date} (Perú)`]
  if (context.game_key === 'mlbb') lines.push(`Rival: ${context.rival_name}`)
  lines.push('', context.game_key === 'ff'
    ? 'El slot y el acceso a la sala se enviarán por este chat antes del inicio.'
    : 'El acceso y las indicaciones se enviarán por este chat antes del inicio.')
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}
