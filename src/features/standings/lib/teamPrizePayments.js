import { whatsappPhone } from '../../../shared/lib/soloWhatsApp.js'

export function teamPrizeTotals(payments) {
  let total = 0, paid = 0, deliveriesPending = 0
  for (const row of payments) {
    const cents = Math.round(Number(row.amount) * 100)
    total += cents
    if (row.paid_at) paid += cents
    if (row.item_text && !row.delivered_at) deliveriesPending++
  }
  return { total: total / 100, paid: paid / 100, due: (total - paid) / 100, deliveriesPending }
}

export function teamPrizeNoticeLink(settlement, payment, team, context) {
  const phone = whatsappPhone(team?.captain_whatsapp)
  const amount = Number(payment?.amount)
  // team_prize_context filtra por juego, pero sus equipos no incluyen game_key.
  const game = team?.game_key ?? (context?.edition_id === settlement?.edition_id ? context?.game_key : undefined)
  if (!phone || !['ff', 'mlbb'].includes(settlement?.game_key)
    || payment?.settlement_id !== settlement?.id || payment?.edition_id !== settlement?.edition_id
    || team?.id !== payment?.registration_id || game !== settlement?.game_key
    || !/^[0-9]{8,15}$/.test(payment?.prize_yape_phone ?? '')
    || !payment?.paid_at || !Number.isFinite(amount) || amount <= 0
    || ![1, 2, 3].includes(payment?.place)) return null
  const title = { 1: '¡FELICITACIONES, CAMPEONES!', 2: '¡FELICITACIONES, SUBCAMPEONES!', 3: '¡FELICITACIONES!' }[payment.place]
  const message = [
    '*' + String(payment.team_name ?? '').toLocaleUpperCase('es-PE') + '*',
    '🏆 *' + title + '*',
    'Ragnarok U-Series · ' + (settlement.game_key === 'ff' ? 'Free Fire' : 'Mobile Legends: Bang Bang'),
    '', 'Lograron el *' + payment.place + '.º lugar*. ¡Gracias por su gran nivel y por ser parte del torneo!',
    '', '✅ *Premio depositado: S/ ' + amount.toFixed(2) + '*',
    'Yape: ' + payment.prize_yape_phone,
    'Revisen su Yape para confirmar que les llegó.',
    '', '¡Nos vemos en el próximo torneo!',
  ].join('\n')
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message)
}
