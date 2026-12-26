import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'

const LLAVES_URL = 'https://ragnarokseries.games/resultados'

function formatPeruDateTime(value) {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return `${new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Lima' }).format(date)} (Perú)`
}

export function mlbbMatchNoticeMessage(context) {
  const teamName = context?.team_name?.trim()
  const rivalName = context?.rival_name?.trim()
  const stageName = context?.stage_name?.trim()
  if (!teamName || !rivalName || !stageName) return null

  const roundLabel = context.round_label?.trim()
  const metaParts = []
  if (context.match_label?.trim()) metaParts.push(context.match_label.trim())
  if (context.best_of) metaParts.push(`BO${context.best_of}`)
  const heading = `${stageName}${roundLabel ? ` · ${roundLabel}` : ''}${metaParts.length ? ` (${metaParts.join(' · ')})` : ''}`
  const when = formatPeruDateTime(context.scheduled_at)

  const lines = [`*${teamName}*`, `*${heading}*`]
  if (context.event_title?.trim()) lines.push(`Bloque: ${context.event_title.trim()}`)
  lines.push(when ?? 'Horario: Por confirmar')
  lines.push(`Rival: ${rivalName}`)
  lines.push('', 'El acceso y las indicaciones se enviarán por este chat antes del inicio.')
  lines.push('', 'Consulta las llaves (selecciona Mobile Legends):', LLAVES_URL)
  return lines.join('\n')
}

export function mlbbMatchNoticeLink(context) {
  const phone = whatsappPhone(context?.whatsapp)
  const message = mlbbMatchNoticeMessage(context)
  if (!phone || !message) return null
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
}

export function mlbbByeNoticeMessage(context) {
  const teamName = context?.team_name?.trim()
  const stageName = context?.stage_name?.trim()
  const nextRound = context?.next_round_name?.trim()
  if (!teamName || !stageName || !nextRound) return null

  const currentRound = context.current_round_name?.trim()
  const heading = `${stageName}${currentRound ? ` · ${currentRound}` : ''}`
  const rivalLabel = context.next_rival_label?.trim()
  const when = formatPeruDateTime(context.next_scheduled_at)

  let statusLine
  if (rivalLabel && context.next_rival_known) {
    statusLine = `Tu equipo pasa directo a ${nextRound}. Tu próximo rival es: ${rivalLabel}.`
  } else if (rivalLabel) {
    statusLine = `Tu equipo pasa directo a ${nextRound} (en espera de rival: ${rivalLabel}).`
  } else {
    statusLine = `Tu equipo pasa directo a ${nextRound}.`
  }

  const lines = [`*${teamName}*`, `*${heading}*`, statusLine]
  if (when) lines.push(`Siguiente partido: ${when}`)
  lines.push('', 'El acceso y las indicaciones se enviarán por este chat antes del inicio.')
  lines.push('', 'Consulta las llaves (selecciona Mobile Legends):', LLAVES_URL)
  return lines.join('\n')
}

export function mlbbByeNoticeLink(context) {
  const phone = whatsappPhone(context?.whatsapp)
  const message = mlbbByeNoticeMessage(context)
  if (!phone || !message) return null
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
}
