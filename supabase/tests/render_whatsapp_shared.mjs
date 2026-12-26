import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// Simula el snapshot del cliente para comprobar ambas preferencias con los mismos componentes.
let selected = 'app'
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [{
  name: 'whatsapp-preference-test', enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/src/shared/lib/whatsappPreference.js')) return code.replace("() => 'web'", "() => globalThis.__whatsappRenderTarget")
  },
}] })
try {
  const { default: Link } = await server.ssrLoadModule('/src/shared/components/WhatsAppLink.jsx')
  const { default: Picker } = await server.ssrLoadModule('/src/shared/components/WhatsAppTargetPicker.jsx')
  const { SoloWhatsAppButton } = await server.ssrLoadModule('/src/features/ff-rooms/components/SoloRoomAccess.jsx')
  const { default: Confirm } = await server.ssrLoadModule('/src/features/registrations/components/TeamConfirmationButton.jsx')
  const { ToastProvider } = await server.ssrLoadModule('/src/app/context/ToastContext.jsx')
  const message = 'Premio S/ 20.00 · SLOT 07 · Contraseña: a&+ ✓'
  const href = 'https://wa.me/51930475802?text=' + encodeURIComponent(message)
  const person = { id: 'p', room_id: 'r', status: 'approved', slot: 7, nickname: 'Jugador', whatsapp: '930475802', confirmation_click_count: 3 }
  const room = { id: 'r', status: 'open', name: 'Sala', scheduled_at: '2026-11-29T19:00:00-05:00' }
  const reg = { id: 't', edition_id: 'e', game_key: 'ff', status: 'approved', team_name: 'Equipo', captain_name: 'Contacto', captain_whatsapp: '930475802', ff_confirmation_click_count: 2 }
  const render = (component, props) => renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(component, props)))
  for (selected of ['app', 'web']) {
    globalThis.__whatsappRenderTarget = selected
    const output = render(Link, { href, children: 'Avisar pago' })
    const decoded = output.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&')
    assert.equal(new URL(decoded).searchParams.get('text'), message)
    assert.match(output, selected === 'app' ? /href="whatsapp:\/\/send\?phone=51930475802/ : /href="https:\/\/wa.me\/51930475802/)
    assert.match(output, selected === 'app' ? /target="_self"/ : /target="_blank"/)
    const chat = render(Link, { href: 'https://wa.me/51930475802', children: 'Abrir chat' })
    assert.match(chat, selected === 'app' ? /whatsapp:\/\/send\?phone=51930475802/ : /https:\/\/wa.me\/51930475802/)
    const solo = render(SoloWhatsAppButton, { room, person })
    const confirm = render(Confirm, { reg })
    assert.match(solo, selected === 'app' ? /href="whatsapp:/ : /href="https:\/\/wa.me/)
    assert.match(confirm, selected === 'app' ? /href="whatsapp:/ : /href="https:\/\/wa.me/)
    assert.match(solo, /3 clics en Confirmar inscripción/)
    assert.match(confirm, /2 clics en Confirmar inscripción/)
    const picker = render(Picker, {})
    assert.match(picker, new RegExp(`aria-pressed="true"[^>]*>${selected === 'app' ? 'Aplicación instalada' : 'Navegador'}`))
  }
  assert.match(render(Link, { href: 'https://evil.test', children: 'Abrir chat' }), /disabled/)
  console.log('PASS preferencia compartida app/web, chats sin texto, mensajes intactos y contadores conservados en confirmaciones')
} finally { delete globalThis.__whatsappRenderTarget; await server.close() }
