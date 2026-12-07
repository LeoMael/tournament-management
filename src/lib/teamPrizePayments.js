import { whatsappPhone } from './soloWhatsApp.js'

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
  const message = [
    '*DEPÓSITO REALIZADO ✓*',
    '', '¡Felicitaciones, *' + payment.team_name + '*, por alcanzar el *' + payment.place + '.º lugar* en *' + (settlement.game_key === 'ff' ? 'Free Fire' : 'Mobile Legends: Bang Bang') + '*!',
    '', 'Torneo: *' + settlement.edition_name + '*',
    '', '*Importe depositado: S/ ' + amount.toFixed(2) + '*',
    'Yape de destino: ' + payment.prize_yape_phone,
    '', '_Revisen su Yape para confirmar que recibieron el depósito._',
    '', 'Gracias por competir y formar parte de *RAGNAROK U-Series*. ¡Nos vemos en el próximo torneo!',
  ].join('\n')
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message)
}
