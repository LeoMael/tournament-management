// Reglas para que el admin agregue un integrante a un equipo ya inscrito, igual que la
// inscripción pública: el lugar (slot) va de 1 a titulares + suplentes y los que pasan
// de los titulares son suplentes.

const pad = (n) => String(n).padStart(2, '0')

// Primer lugar libre del roster, o null si el equipo ya está completo.
export function nextRosterSlot(players, starters, substitutes) {
  const total = (Number(starters) || 0) + (Number(substitutes) || 0)
  const used = new Set((players ?? []).map((p) => Number(p.slot)))
  for (let slot = 1; slot <= total; slot++) if (!used.has(slot)) return slot
  return null
}

// La inscripción genera IDs internos como 99211942101, 99211942102… (base del equipo + slot).
// Se sigue la misma base del equipo; si no se reconoce, se crea una nueva del mismo formato.
export function newPlayerId(players, slot, now = Date.now()) {
  const existing = new Set((players ?? []).map((p) => String(p.game_player_id)))
  const base = (players ?? []).map((p) => String(p.game_player_id ?? ''))
    .find((id, i) => /^\d{7,13}$/.test(id) && id.endsWith(pad(players[i].slot)))?.slice(0, -2)
  const candidate = base ? base + pad(slot) : null
  if (candidate && /^\d{5,15}$/.test(candidate) && !existing.has(candidate)) return candidate
  return `99${String(now).slice(-7)}${pad(slot)}`
}

export function cleanNickname(value) {
  return String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
}
