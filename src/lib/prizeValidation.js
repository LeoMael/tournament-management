export const validPrizeReward = (reward, announced) => reward.length <= 240 && (!announced || reward.trim().length > 0)
export const validPoolAmount = (value) => value != null && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1000000

// Suma céntimos, sin acumular errores de coma flotante ni convertir objetos en dinero.
export function prizePoolTotal(prizes) {
  let cents = 0
  for (const prize of prizes) {
    if (!validPoolAmount(prize.amount)) return null
    const value = Number(prize.amount) * 100
    if (Math.abs(value - Math.round(value)) > 0.000001) return null
    cents += Math.round(value)
  }
  return cents <= 100000000 ? cents / 100 : null
}

// Conserva los premios adicionales antiguos sin convertir texto en dinero.
// El importe numérico existente siempre es la fuente para pagos y publicación.
export function prizeAdditionalReward(reward) {
  const text = (reward ?? '').trim()
  const monetary = text.match(/^S\/\s*\d[\d.,]*(?:\s*\+\s*(.+))?$/i)
  return monetary ? (monetary[1] ?? '').trim() : text
}

export function prizeRewardText(amount, additional = '') {
  const extra = additional.trim()
  const cash = validPoolAmount(amount) && Number(amount) > 0 ? `S/ ${Number(amount).toFixed(2)}` : ''
  return [cash, extra].filter(Boolean).join(' + ')
}
