// Cada juego tiene su propia fecha límite de inscripción de equipos. Mientras la
// migración 056 no esté aplicada, la columna no existe y se usa la fecha común.
export function gameDeadline(game, settings) {
  return game?.registration_deadline ?? settings?.registration_deadline ?? null
}

// Decide si un juego recibe inscripciones, igual que el sitio público.
export function registrationState(game, settings, now) {
  const deadline = gameDeadline(game, settings)
  if (!deadline) return { open: false, text: 'CERRADAS (falta la fecha)' }
  if (now > new Date(deadline).getTime()) return { open: false, text: 'CERRADAS (ya pasó la fecha)' }
  if (!game.is_open || settings?.registration_open === false) return { open: false, text: 'CERRADAS' }
  return { open: true, text: 'ABIERTAS' }
}
