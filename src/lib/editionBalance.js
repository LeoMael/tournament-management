const cents = (value) => {
  const number = Number(value)
  if (value == null || !Number.isFinite(number) || number < 0) throw new Error('Importe no disponible para calcular el balance.')
  return Math.round(number * 100)
}

export function editionBalance({ editionId, finance, registrations, teams, solo, rooms }) {
  if (!editionId || !finance) throw new Error('No se pudo obtener la recaudación de esta edición.')
  const current = (row) => row.edition_id === editionId
  let collected = ['teams', 'individuals', 'solo'].reduce((sum, key) => sum + cents(finance[key]?.confirmed), 0)
  let pending = ['teams', 'individuals', 'solo'].reduce((sum, key) => sum + cents(finance[key]?.pending), 0)
  for (const row of registrations.filter(current)) {
    if (row.status === 'approved') collected += cents(row.amount_due)
    if (row.status === 'pending') pending += cents(row.amount_due)
  }
  const payments = [
    ...teams.filter(current),
    ...solo.filter((row) => current(row) && row.kind === 'reward'),
    ...rooms.filter((row) => current(row) && row.concept === 'reward'),
  ]
  const paid = payments.filter((row) => row.paid_at).reduce((sum, row) => sum + cents(row.amount), 0)
  return { collected: collected / 100, pending: pending / 100, paid: paid / 100, balance: (collected - paid) / 100 }
}

// Lectura paginada y limitada a importes de la edición; no descarga contactos.
export async function loadEditionBalance(client, editionId, finance) {
  if (!editionId || !finance) throw new Error('No se pudo obtener la recaudación de esta edición.')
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
  const [registrations, teams, solo, rooms] = await Promise.all([
    read('ff_room_registrations', 'id,edition_id,status,amount_due'),
    read('team_prize_payments', 'id,edition_id,amount,paid_at'),
    read('solo_payments', 'id,edition_id,amount,paid_at,kind', ['kind', 'reward']),
    read('ff_room_payments', 'id,edition_id,amount,paid_at,concept', ['concept', 'reward']),
  ])
  return editionBalance({ editionId, finance, registrations, teams, solo, rooms })
}
