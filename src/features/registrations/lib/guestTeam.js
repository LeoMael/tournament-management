// «Equipo invitado»: el admin lo deja entrar gratis poniendo su monto en S/ 0.00, así no se
// suma a la recaudación ni al balance. Solo aplica a equipos inscritos como equipo y cuando
// el juego tiene tarifa (si la tarifa es 0, todos entran gratis y no hay nada que exonerar).
export function isGuestTeam(reg, gamePrice) {
  return reg?.registration_origin === 'team' && Number(reg.amount_due) === 0 && Number(gamePrice) > 0
}

export function canToggleGuest(reg, gamePrice) {
  return reg?.registration_origin === 'team' && ['pending', 'approved'].includes(reg.status) && Number(gamePrice) > 0
}
