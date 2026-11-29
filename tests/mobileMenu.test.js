import test from 'node:test'
import assert from 'node:assert/strict'
import { activateMobileMenu } from '../src/lib/mobileMenu.js'

function fixture() {
  const listeners = new Map(), history = new Map()
  const doc = { body: { style: { overflow: 'auto' } }, activeElement: null,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type) => listeners.delete(type),
    defaultView: { addEventListener: (type, fn) => history.set(type, fn), removeEventListener: (type) => history.delete(type) } }
  const node = () => ({ isConnected: true, getClientRects: () => [{}], focus() { doc.activeElement = this } })
  const close = node(), link = node(), trigger = node(), hidden = { ...node(), getClientRects: () => [] }
  const panel = { querySelectorAll: () => [close, hidden, link], contains: (el) => [close, link].includes(el) }
  let closes = 0
  const cleanup = activateMobileMenu({ panel, closeButton: close, trigger, doc, onClose: () => { closes++ } })
  const key = (name, shiftKey = false) => {
    const event = { key: name, shiftKey, prevented: false, preventDefault() { this.prevented = true } }
    listeners.get('keydown')(event)
    return event
  }
  return { doc, close, link, trigger, listeners, history, cleanup, key, closes: () => closes }
}

test('al abrir bloquea el scroll y lleva el foco al cierre; al cerrar restaura ambos', () => {
  const f = fixture()
  assert.equal(f.doc.body.style.overflow, 'hidden')
  assert.equal(f.doc.activeElement, f.close)
  f.cleanup()
  assert.equal(f.doc.body.style.overflow, 'auto')
  assert.equal(f.doc.activeElement, f.trigger)
  assert.equal(f.listeners.size, 0)
  assert.equal(f.history.size, 0)
})

test('Tab y Shift+Tab no salen del menú y omiten elementos ocultos', () => {
  const f = fixture()
  assert.equal(f.key('Tab', true).prevented, true)
  assert.equal(f.doc.activeElement, f.link)
  assert.equal(f.key('Tab').prevented, true)
  assert.equal(f.doc.activeElement, f.close)
  f.doc.activeElement = {}
  f.key('Tab')
  assert.equal(f.doc.activeElement, f.close)
  assert.equal(f.key('ArrowDown').prevented, false)
  f.cleanup()
})

test('Escape y volver en el navegador cierran; no intenta enfocar un botón desmontado', () => {
  const f = fixture()
  assert.equal(f.key('Escape').prevented, true)
  f.history.get('popstate')()
  assert.equal(f.closes(), 2)
  f.trigger.isConnected = false
  f.cleanup()
  assert.equal(f.doc.activeElement, f.close)
})
