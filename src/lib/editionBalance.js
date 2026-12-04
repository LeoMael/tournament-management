const cents = (value) => {
  const number = Number(value)
  if (value == null || !Number.isFinite(number) || number < 0) throw new Error('Importe no disponible para calcular el balance.')
  return Math.round(number * 100)
}

export function editionBalance({ editionId, registrations, individuals, settlements, payments }) {
  if (!editionId) throw new Error('No se pudo identificar la edición.')
  const current = (row) => row.edition_id === editionId
  const ff = (row) => current(row) && row.game_key === 'ff'
  const teamIncome = registrations.filter((row) => ff(row) && row.status === 'approved' && row.registration_origin === 'team')
  const individualIncome = individuals.filter((row) => ff(row) && ['approved', 'grouped', 'registered'].includes(row.status))
  const collected = [...teamIncome, ...individualIncome].reduce((sum, row) => sum + cents(row.amount_due), 0)
  const batches = new Set(settlements.filter(ff).map((row) => row.id))
  const paid = payments.filter((row) => current(row) && batches.has(row.settlement_id) && row.paid_at).reduce((sum, row) => sum + cents(row.amount), 0)
  return { collected: collected / 100, paid: paid / 100, balance: (collected - paid) / 100 }
}

// Lectura paginada y limitada a importes de la edición; no descarga contactos.
export async function loadEditionBalance(client, editionId) {
  if (!editionId) throw new Error('No se pudo identificar la edición.')
  const read = async (table, columns, filter) => {
    const rows = []
    for (let from = 0; ; from += 500) {
      let query = client.from(table).select(columns).eq('edition_id', editionId).order('id').range(from, from + 499)
      if (filter) query = query.eq(...filter)
      const { data, error } = await query
      if (error) throw new Error('No se pudo cargar el balance. Actualiza la página para reintentar.')
      if (!Array.isArray(data)) throw new Error('No se pudo verificar el balance.')
      rows.push(...data)
      if (data.length < 500) return rows
    }
  }
  const [registrations, individuals, settlements, payments] = await Promise.all([
    read('registrations', 'id,edition_id,game_key,registration_origin,status,amount_due', ['game_key', 'ff']),
    read('individual_registrations', 'id,edition_id,game_key,status,amount_due', ['game_key', 'ff']),
    read('team_prize_settlements', 'id,edition_id,game_key', ['game_key', 'ff']),
    read('team_prize_payments', 'id,edition_id,settlement_id,amount,paid_at'),
  ])
  return editionBalance({ editionId, registrations, individuals, settlements, payments })
}
