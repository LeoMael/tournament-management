import { teamWhatsappError, teamWhatsappValue, validPeruPhone, normalizePeruPhone } from './teamPhone.js'

// Inscripción de un equipo desde el panel (admin): mismas reglas de datos que la web pública,
// pero sin fecha límite. El equipo entra ya aprobado. Un «equipo invitado» queda en S/ 0.00.

const chars = (value) => [...value].length
const hasControl = (value) => [...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
const pad = (n) => String(n).padStart(2, '0')
export const cleanText = (value) => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()

export function emptyPlayers(game) {
  const total = (Number(game?.starters) || 0) + (Number(game?.substitutes) || 0)
  return Array.from({ length: total }, () => '')
}

export function playerRole(index, starters) {
  return index === 0 ? 'Capitán' : index < starters ? `Titular ${index + 1}` : `Suplente ${index - starters + 1}`
}

// Devuelve los datos listos para guardar o lanza un Error con un mensaje claro.
export function buildAdminTeam({ game, form, now = Date.now() }) {
  if (!game) throw new Error('Elige el juego.')
  const starters = Number(game.starters) || 0
  const team = cleanText(form.teamName)
  if (chars(team) < 3 || chars(team) > 40) throw new Error('El nombre del equipo debe tener de 3 a 40 caracteres.')
  const captain = cleanText(form.captainName)
  if (chars(captain) < 3 || chars(captain) > 80) throw new Error('El nombre del capitán o titular debe tener de 3 a 80 caracteres.')
  const whatsapp = teamWhatsappValue(form.whatsappCountry, form.whatsapp)
  if (!whatsapp) throw new Error(teamWhatsappError(form.whatsappCountry, form.whatsapp))
  const sameYape = form.sameYape && form.whatsappCountry === 'PE'
  const yape = normalizePeruPhone(sameYape ? form.whatsapp : form.yape)
  if (!validPeruPhone(yape)) throw new Error('El Yape para premios debe ser un número de Perú de 9 dígitos.')
  const nicknames = (form.players ?? []).map(cleanText)
  for (let i = 0; i < nicknames.length; i++) {
    if (i < starters && !nicknames[i]) throw new Error(`Escribe el nickname del ${playerRole(i, starters).toLowerCase()}.`)
    if (chars(nicknames[i]) > 50) throw new Error(`El nickname del ${playerRole(i, starters).toLowerCase()} supera los 50 caracteres.`)
  }
  const institutionText = cleanText(form.institution)
  // Mismas reglas de texto que la inscripción web (submit_registration).
  if (hasControl(team) || hasControl(captain) || /[<>]/.test(captain) || hasControl(institutionText) || /[<>]/.test(institutionText)) {
    throw new Error('Los textos contienen caracteres no permitidos (no uses < ni >).')
  }
  const isUnap = institutionText.toUpperCase() === 'UNAP'
  const base = `99${String(now).slice(-7)}`
  return {
    registration: {
      game_key: game.key, team_name: team, captain_name: captain,
      captain_whatsapp: whatsapp, prize_yape_phone: yape,
      institution: isUnap ? 'UNAP' : 'Otra',
      other_institution: isUnap ? null : (institutionText.slice(0, 120) || 'Independiente'),
      professional_school: isUnap ? 'UNAP' : 'Independiente',
      amount_due: form.guest ? 0 : Number(game.price),
      status: 'approved',
    },
    // Mismo formato que la web: lugar = posición en el formulario, ID interno base + lugar.
    players: nicknames.map((nickname, i) => nickname ? {
      game_key: game.key, slot: i + 1, is_substitute: i >= starters, nickname, game_player_id: base + pad(i + 1),
    } : null).filter(Boolean),
  }
}
