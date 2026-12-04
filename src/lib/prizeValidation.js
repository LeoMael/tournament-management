export const validPrizeReward = (reward, announced) => reward.length <= 240 && (!announced || reward.trim().length > 0)
export const validPoolAmount = (value) => value != null && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1000000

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
