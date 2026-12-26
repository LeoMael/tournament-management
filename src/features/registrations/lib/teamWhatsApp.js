import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'

const GAME_NAMES = { mlbb: 'Mobile Legends: Bang Bang', ff: 'Free Fire' }

export function teamConfirmationLink(registration) {
  if (!registration || registration.status !== 'approved' || !GAME_NAMES[registration.game_key]) return null
  const phone = whatsappPhone(registration.captain_whatsapp)
  if (!phone || !registration.team_name?.trim()) return null
  const message = [
    '*INSCRIPCIÓN CONFIRMADA ✓*',
    '', 'El equipo *' + registration.team_name + '* está oficialmente inscrito en el torneo de *' + GAME_NAMES[registration.game_key] + '*.',
    '', 'Consulta los horarios en el cronograma oficial:',
    'https://ragnarokseries.games/cronograma',
    '', '*La asignación de tu equipo al grupo o bloque correspondiente se comunicará por este chat unas horas antes del inicio del torneo.*',
    '', '_Mantente atento a este chat: aquí te enviaremos el acceso a la sala antes del inicio de tu partida._',
  ].join('\n')
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message)
}
