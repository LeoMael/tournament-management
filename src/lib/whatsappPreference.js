import { useSyncExternalStore } from 'react'

export const WHATSAPP_TARGET_KEY = 'ragnarok:whatsapp-target'
const legacyKeys = ['ragnarok:team-whatsapp-target', 'ragnarok:room-whatsapp-target']
const changedEvent = 'ragnarok:whatsapp-target-changed'
let volatileTarget = null

export function storedWhatsAppTarget(storage) {
  try {
    const current = storage?.getItem(WHATSAPP_TARGET_KEY)
    if (current === 'app' || current === 'web') return current
    return legacyKeys.some((key) => storage?.getItem(key) === 'app') ? 'app' : 'web'
  } catch { return 'web' }
}

function snapshot() {
  if (volatileTarget) return volatileTarget
  try { return storedWhatsAppTarget(window.localStorage) } catch { return 'web' }
}

function subscribe(listener) {
  const storageChanged = (event) => {
    if (event.key && event.key !== WHATSAPP_TARGET_KEY && !legacyKeys.includes(event.key)) return
    volatileTarget = null
    listener()
  }
  window.addEventListener(changedEvent, listener)
  window.addEventListener('storage', storageChanged)
  return () => {
    window.removeEventListener(changedEvent, listener)
    window.removeEventListener('storage', storageChanged)
  }
}

export function setWhatsAppTarget(value) {
  if (!['app', 'web'].includes(value)) return
  volatileTarget = value
  try { window.localStorage.setItem(WHATSAPP_TARGET_KEY, value) } catch { /* Conserva la elección en memoria. */ }
  window.dispatchEvent(new Event(changedEvent))
}

export function useWhatsAppTarget() {
  return [useSyncExternalStore(subscribe, snapshot, () => 'web'), setWhatsAppTarget]
}
