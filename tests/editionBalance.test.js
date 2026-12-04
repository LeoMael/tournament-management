import test from 'node:test'
import assert from 'node:assert/strict'
import { editionBalance, loadEditionBalance } from '../src/lib/editionBalance.js'

const finance = { teams: { confirmed: 548, pending: 0 }, individuals: { confirmed: 0, pending: 0 }, solo: { confirmed: 0, pending: 0 } }
const row = (amount, rest = {}) => ({ id: '1', edition_id: 'current', amount, paid_at: '2026-11-29', ...rest })
const input = { editionId: 'current', finance, registrations: [], teams: [], solo: [], rooms: [] }

test('resta premios FF y MLBB pagados, conservando saldo negativo y excluyendo pendientes y otras ediciones', () => {
  assert.deepEqual(editionBalance({ ...input, teams: [row(260), row(288), row(100, { paid_at: null }), row(300, { edition_id: 'old' })] }), { collected: 548, pending: 0, paid: 548, balance: 0 })
  assert.equal(editionBalance({ ...input, teams: [row(600)] }).balance, -52)
})

test('incluye Solo y Dúo sin duplicar equipos individuales, ignora devoluciones y usa centavos', () => {
  const result = editionBalance({ ...input,
    finance: { ...finance, individuals: { confirmed: 10.10, pending: 0 }, solo: { confirmed: 2, pending: 0 } },
    registrations: [row(0, { status: 'approved', amount_due: '4.20' }), row(0, { status: 'pending', amount_due: '3.50' }), row(0, { status: 'rejected', amount_due: '9' }), row(0, { edition_id: 'old', status: 'approved', amount_due: '50' })],
    solo: [row('0.10', { kind: 'reward' }), row(2, { kind: 'refund' })],
    rooms: [row('0.20', { concept: 'reward' }), row(4, { concept: 'refund' }), row(50, { concept: 'reward', paid_at: null })],
  })
  assert.deepEqual(result, { collected: 564.30, pending: 3.50, paid: 0.30, balance: 564 })
  assert.throws(() => editionBalance({ ...input, finance: null }))
  assert.throws(() => editionBalance({ ...input, teams: [row('incorrecto')] }))
})

test('pagina y filtra las consultas sin descargar contactos; no calcula saldo ante errores', async () => {
  const calls = []
  const client = { from(table) {
    const call = { table, filters: [] }
    calls.push(call)
    const query = {
      select(columns) { call.columns = columns; return query },
      eq(...args) { call.filters.push(args); return query },
      order() { return query },
      range(from, to) { call.from = from; call.to = to; return query },
      then(resolve) { return Promise.resolve({ data: table === 'team_prize_payments' && call.from === 0 ? Array.from({ length: 500 }, () => row('0.01')) : [], error: null }).then(resolve) },
    }
    return query
  } }
  assert.equal((await loadEditionBalance(client, 'current', finance)).paid, 5)
  assert.equal(calls.filter((call) => call.table === 'team_prize_payments').length, 2)
  for (const call of calls) {
    assert.ok(call.filters.some(([key, value]) => key === 'edition_id' && value === 'current'))
    assert.doesNotMatch(call.columns, /phone|whatsapp|receipt/)
  }
  const broken = { from() { const q = { select: () => q, eq: () => q, order: () => q, range: () => q, then: (resolve) => Promise.resolve({ error: { message: 'offline' } }).then(resolve) }; return q } }
  await assert.rejects(() => loadEditionBalance(broken, 'current', finance), /No se pudo cargar/)
})
