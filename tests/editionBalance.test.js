import test from 'node:test'
import assert from 'node:assert/strict'
import { editionBalance, loadEditionBalance } from '../src/features/registrations/lib/editionBalance.js'

const row = (rest = {}) => ({ id: '1', edition_id: 'current', game_key: 'ff', ...rest })
const input = { editionId: 'current', registrations: [], individuals: [], settlements: [row({ id: 'ff-batch' }), row({ id: 'mlbb-batch', game_key: 'mlbb' })], payments: [] }

test('solo torneo FF: no mezcla MLBB, pagos pendientes ni otras ediciones', () => {
  const result = editionBalance({ ...input,
    registrations: [row({ registration_origin: 'team', status: 'approved', amount_due: 288 }), row({ registration_origin: 'team', game_key: 'mlbb', status: 'approved', amount_due: 260 }), row({ registration_origin: 'team', status: 'pending', amount_due: 16 })],
    payments: [row({ settlement_id: 'ff-batch', amount: 260, paid_at: 'now' }), row({ settlement_id: 'mlbb-batch', amount: 300, paid_at: 'now' }), row({ settlement_id: 'ff-batch', amount: 50, paid_at: null }), row({ settlement_id: 'ff-batch', amount: 90, paid_at: 'now', edition_id: 'old' })],
  })
  assert.deepEqual(result, { collected: 288, paid: 260, balance: 28 })
  assert.equal(editionBalance({ ...input, payments: [row({ settlement_id: 'ff-batch', amount: 600, paid_at: 'now' })] }).balance, -600)
})

test('no duplica equipos de individuales y calcula en centavos', () => {
  assert.deepEqual(editionBalance({ ...input,
    registrations: [row({ registration_origin: 'individual', status: 'approved', amount_due: 40 }), row({ registration_origin: 'team', status: 'approved', amount_due: '10.10' })],
    individuals: [row({ status: 'registered', amount_due: '10.20' }), row({ status: 'rejected', amount_due: 50 }), row({ status: 'approved', amount_due: 50, edition_id: 'old' })],
    payments: [row({ settlement_id: 'ff-batch', amount: '0.10', paid_at: 'now' }), row({ settlement_id: 'ff-batch', amount: '0.20', paid_at: 'now' })],
  }), { collected: 20.30, paid: 0.30, balance: 20 })
  assert.throws(() => editionBalance({ ...input, editionId: null }))
  assert.throws(() => editionBalance({ ...input, payments: [row({ settlement_id: 'ff-batch', amount: 'incorrecto', paid_at: 'now' })] }))
})

test('pagina consultas de FF sin leer salas ni contactos y falla sin inventar ceros', async () => {
  const calls = []
  const client = { from(table) {
    const call = { table, filters: [] }; calls.push(call)
    const query = {
      select(columns) { call.columns = columns; return query },
      eq(...args) { call.filters.push(args); return query },
      order() { return query },
      range(from) { call.from = from; return query },
      then(resolve) {
        const data = table === 'team_prize_settlements' ? [row({ id: 'ff-batch' })] : table === 'team_prize_payments' && call.from === 0 ? Array.from({ length: 500 }, () => row({ settlement_id: 'ff-batch', amount: '0.01', paid_at: 'now' })) : []
        return Promise.resolve({ data, error: null }).then(resolve)
      },
    }; return query
  } }
  assert.equal((await loadEditionBalance(client, 'current')).paid, 5)
  assert.equal(calls.filter((call) => call.table === 'team_prize_payments').length, 2)
  for (const call of calls) {
    assert.ok(call.filters.some(([key, value]) => key === 'edition_id' && value === 'current'))
    assert.doesNotMatch(call.columns, /phone|whatsapp|receipt/)
    assert.doesNotMatch(call.table, /solo|ff_room/)
    if (call.table !== 'team_prize_payments') assert.ok(call.filters.some(([key, value]) => key === 'game_key' && value === 'ff'))
  }
  const broken = { from() { const q = { select: () => q, eq: () => q, order: () => q, range: () => q, then: (resolve) => Promise.resolve({ error: { message: 'offline' } }).then(resolve) }; return q } }
  await assert.rejects(() => loadEditionBalance(broken, 'current'), /No se pudo cargar/)
})