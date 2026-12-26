import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers'
import { readRegistrations, registrationLoader, watchRegistrations } from '../src/features/registrations/lib/registrationRefresh.js'

const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const tick = () => new Promise((resolve) => setImmediate(resolve))

test('una respuesta antigua no reemplaza los datos posteriores a aprobar o editar', async () => {
  const first = deferred(), second = deferred(), snapshots = [], errors = []
  const queue = [first, second]
  const loader = registrationLoader({ read: () => queue.shift().promise, onData: (data) => snapshots.push(data), onError: (error) => errors.push(error) })
  const a = loader.refresh(), b = loader.refresh()
  second.resolve([{ id: 'team', status: 'approved' }]); await b
  first.resolve([{ id: 'team', status: 'pending' }]); await a
  assert.deepEqual(snapshots, [[{ id: 'team', status: 'approved' }]])
  assert.deepEqual(errors, [null])
})

test('un fallo conserva los últimos equipos y permite reintentar; desmontar descarta respuestas', async () => {
  const snapshots = [], errors = [], pending = deferred()
  let read = async () => [{ id: 'existing' }]
  const loader = registrationLoader({ read: () => read(), onData: (data) => snapshots.push(data), onError: (error) => errors.push(error) })
  await loader.refresh()
  read = async () => { throw new Error('Sin conexión') }; await loader.refresh()
  assert.deepEqual(snapshots, [[{ id: 'existing' }]])
  assert.equal(errors.at(-1), 'Sin conexión')
  read = async () => [{ id: 'existing' }, { id: 'new' }]; await loader.refresh()
  assert.equal(snapshots.at(-1).length, 2); assert.equal(errors.at(-1), null)
  read = () => pending.promise
  const request = loader.refresh(); loader.dispose(); pending.resolve([]); await request
  assert.equal(snapshots.at(-1).length, 2)
})

test('actualiza cada 20 s y al volver, sin solapar consultas ni consultar al editar u ocultar la pestaña', async () => {
  const doc = new EventTarget(), win = new EventTarget()
  doc.hidden = false
  let interval, cleared = false, paused = true, calls = 0, response = deferred()
  win.setInterval = (fn, ms) => { assert.equal(ms, 20000); interval = fn; return 42 }
  win.clearInterval = (id) => { assert.equal(id, 42); cleared = true }
  const stop = watchRegistrations({ doc, win, paused: () => paused, refresh: async () => { calls++; await response.promise } })
  assert.equal(calls, 0)
  paused = false; win.dispatchEvent(new Event('focus')); interval()
  assert.equal(calls, 1)
  response.resolve(); await tick()
  doc.hidden = true; interval(); assert.equal(calls, 1)
  doc.hidden = false; response = deferred(); doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(calls, 2)
  response.resolve(); await tick(); stop()
  win.dispatchEvent(new Event('focus')); doc.dispatchEvent(new Event('visibilitychange')); interval()
  assert.equal(calls, 2); assert.ok(cleared)
})

test('la consulta compartida incluye todas las páginas y devuelve errores sin publicar datos parciales', async () => {
  const ranges = [], data = Array.from({ length: 501 }, (_, i) => ({ id: i }))
  const client = { from(table) { assert.equal(table, 'registrations'); return this }, select() { return this }, order() { return this }, async range(from, to) { ranges.push([from, to]); return { data: data.slice(from, to + 1) } } }
  assert.equal((await readRegistrations(client)).length, 501)
  assert.deepEqual(ranges, [[0, 499], [500, 999]])
  client.range = async () => ({ error: { message: 'Sin permisos' } })
  await assert.rejects(() => readRegistrations(client), /Sin permisos/)
})
