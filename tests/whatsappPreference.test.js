import test from 'node:test'
import assert from 'node:assert/strict'
import { storedWhatsAppTarget, setWhatsAppTarget, WHATSAPP_TARGET_KEY } from '../src/shared/lib/whatsappPreference.js'

const storage = (values = {}) => ({ getItem(key) { return values[key] ?? null }, setItem(key, value) { values[key] = value } })

test('conserva las preferencias anteriores de equipos y salas y prioriza la elección compartida', () => {
  assert.equal(storedWhatsAppTarget(storage()), 'web')
  assert.equal(storedWhatsAppTarget(storage({ 'ragnarok:team-whatsapp-target': 'app' })), 'app')
  assert.equal(storedWhatsAppTarget(storage({ 'ragnarok:room-whatsapp-target': 'app' })), 'app')
  assert.equal(storedWhatsAppTarget(storage({ [WHATSAPP_TARGET_KEY]: 'web', 'ragnarok:room-whatsapp-target': 'app' })), 'web')
  assert.equal(storedWhatsAppTarget(storage({ [WHATSAPP_TARGET_KEY]: 'app' })), 'app')
  assert.equal(storedWhatsAppTarget({ getItem() { throw new Error('blocked') } }), 'web')
})

test('la elección se guarda una sola vez para todo el panel y notifica cambios en la misma ventana', () => {
  const previous = globalThis.window
  const events = [], writes = [], values = {}
  globalThis.window = { localStorage: { ...storage(values), setItem(key, value) { writes.push([key, value]); values[key] = value } }, dispatchEvent(event) { events.push(event.type) } }
  try {
    setWhatsAppTarget('app')
    assert.equal(storedWhatsAppTarget(globalThis.window.localStorage), 'app')
    setWhatsAppTarget('web')
    assert.equal(storedWhatsAppTarget(globalThis.window.localStorage), 'web')
    setWhatsAppTarget('invalid')
    assert.deepEqual(writes, [[WHATSAPP_TARGET_KEY, 'app'], [WHATSAPP_TARGET_KEY, 'web']])
    assert.deepEqual(events, ['ragnarok:whatsapp-target-changed', 'ragnarok:whatsapp-target-changed'])
    globalThis.window.localStorage.setItem = () => { throw new Error('blocked') }
    assert.doesNotThrow(() => setWhatsAppTarget('app'))
    assert.equal(events.length, 3)
  } finally { globalThis.window = previous }
})
