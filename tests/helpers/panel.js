// Abre el panel completo (App.jsx) en un navegador simulado, con sesión y datos inventados.
//
//   probarPantalla('nombre', { ruta: '/equipos', rol: 'admin' }, async (panel) => {
//     await panel.espera('Lobos del Altiplano')
//   })
//
// La prueba falla sola si un componente lanza un error, si algo se escribe en console.error (avisos
// de React incluidos) o si el panel hace una petición que supabaseFalso.js no contempla.
import { Buffer } from 'node:buffer'
import process from 'node:process'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { format } from 'node:util'
import test, { after } from 'node:test'
import { JSDOM, VirtualConsole } from 'jsdom'
import { createServer } from 'vite'
import { AHORA, USUARIOS, crearDatos, crearRpc } from './datos.js'
import { SUPABASE_CLAVE, SUPABASE_URL, crearSupabaseFalso } from './supabaseFalso.js'

process.env.TZ = 'America/Lima'

// Para el panel siempre es el mismo instante: las fechas no dependen del día en que se ejecute.
globalThis.Date = class extends Date {
  constructor(...partes) { super(...(partes.length ? partes : [AHORA])) }
  static now() { return new Date().getTime() }
}

const LIMITE_ESPERA = 8000
const pausa = (ms) => new Promise((seguir) => { setTimeout(seguir, ms) })

// Errores y red del panel que está abierto ahora (solo hay uno a la vez en cada archivo).
let errores = []
let red = null

// El plugin de React pide a Vite preparar dependencias en node_modules/.vite. Con varios archivos de prueba a la
// vez, todos renombran esa misma carpeta; si uno choca, Vite reintenta hasta que pasen 5 s y, con la hora
// detenida de arriba, no termina nunca. Las pruebas no usan esas dependencias, así que no se preparan.
const sinCacheDeVite = {
  name: 'pruebas-sin-cache-de-vite', enforce: 'post',
  config(config) { config.optimizeDeps.include = [] },
}

async function prepararNavegador() {
  // Vite traduce el código del panel. `envDir: false` evita leer archivos .env; no abre puertos ni vigila archivos.
  const vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), envDir: false, appType: 'custom', logLevel: 'silent',
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(SUPABASE_URL),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(SUPABASE_CLAVE),
    },
    plugins: [sinCacheDeVite],
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })

  const consolaDelNavegador = new VirtualConsole()
  consolaDelNavegador.on('jsdomError', (error) => errores.push(error.stack ?? String(error)))
  const { window } = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'http://localhost/', pretendToBeVisual: true, virtualConsole: consolaDelNavegador,
  })
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })

  const globales = {
    window, document: window.document, navigator: window.navigator, localStorage: window.localStorage, FormData: window.FormData,
    fetch: (...peticion) => red.fetch(...peticion),
    WebSocket: class { constructor(url) { throw new Error(`Conexión en tiempo real no prevista: ${url}`) } },
    BroadcastChannel: undefined, // el de Node impediría que el proceso termine
  }
  for (const [nombre, value] of Object.entries(globales)) Object.defineProperty(globalThis, nombre, { value, configurable: true, writable: true })
  console.error = (...mensaje) => {
    const texto = format(...mensaje)
    if (!/^\(node:\d+\)/.test(texto)) errores.push(texto) // los avisos del propio Node no son del panel
  }

  // Se cargan aquí, y no arriba, porque necesitan que el navegador simulado ya exista.
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { default: App } = await vite.ssrLoadModule('/src/app/App.jsx')
  const { supabase } = await vite.ssrLoadModule('/src/shared/lib/supabaseClient.js')

  const cerrar = async () => {
    await supabase.auth.stopAutoRefresh()
    window.close()
    await vite.close()
  }
  return { window, React, createRoot, App, cerrar }
}
// Se prepara una vez por archivo de pruebas y se cierra al final para que el proceso termine solo.
let navegador
const abrirNavegador = () => (navegador ??= prepararNavegador())
after(async () => { await (await navegador)?.cerrar() })

export function crearSesion(rol) {
  const usuario = USUARIOS[rol]
  const vence = Math.floor(new Date('2100-01-01').getTime() / 1000)
  const parte = (contenido) => Buffer.from(JSON.stringify(contenido)).toString('base64url')
  return {
    access_token: `${parte({ alg: 'HS256', typ: 'JWT' })}.${parte({ sub: usuario.id, exp: vence })}.${parte('firma')}`,
    token_type: 'bearer', expires_in: 3600, expires_at: vence, refresh_token: 'renovacion-ficticia',
    user: { ...usuario, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: AHORA },
  }
}

// Texto que ve la persona: omite lo oculto y separa cada elemento con un espacio.
function textoVisible(nodo) {
  if (nodo.nodeType === 3) return nodo.data
  if (nodo.nodeType !== 1 || nodo.hidden) return ''
  return ` ${[...nodo.childNodes].map(textoVisible).join('')} `
}
const limpiar = (texto) => texto.replace(/\s+/g, ' ').trim()
const coincide = (texto, buscado) => (buscado instanceof RegExp ? buscado.test(texto) : texto.includes(buscado))

async function abrirPanel({ ruta, rol = 'admin', datos = crearDatos(), rpc = {}, escribibles = [], acceso = null, confirma = false }) {
  const { window, React, createRoot, App } = await abrirNavegador()
  const { document } = window
  const { act } = React
  errores = []
  red = crearSupabaseFalso({ datos, rpc: { ...crearRpc(datos), ...rpc }, escribibles, acceso })

  // Las preguntas de «¿Seguro?» solo se aceptan si la prueba lo pide con `confirma: true`.
  const preguntas = []
  window.confirm = (texto) => { preguntas.push(texto); return confirma }

  window.localStorage.clear()
  if (rol) window.localStorage.setItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`, JSON.stringify(crearSesion(rol)))
  window.history.replaceState(null, '', ruta)
  const contenedor = document.body.appendChild(document.createElement('div'))

  // `act` solo rodea lo que hace la prueba; las respuestas de red llegan por su cuenta, como en el navegador.
  const actuar = async (accion) => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    try { await act(async () => { accion() }) } finally { globalThis.IS_REACT_ACT_ENVIRONMENT = false }
  }
  const comprobar = () => {
    assert.deepEqual(red.imprevistas, [], 'El panel hizo peticiones que la prueba no contempla')
    assert.deepEqual(errores, [], 'El panel registró errores')
  }

  const anotarError = (error) => errores.push(error?.stack ?? String(error))
  const raiz = createRoot(contenedor, { onUncaughtError: anotarError, onCaughtError: anotarError, onRecoverableError: anotarError })

  const panel = {
    datos, preguntas, escrituras: red.escrituras, llamadas: red.llamadas,
    ruta: () => window.location.pathname,
    // Zona donde se busca: la ventana emergente si hay una abierta; si no, el contenido de la página.
    zona: () => [...document.querySelectorAll('[role="dialog"]')].at(-1) ?? document.querySelector('main.content') ?? contenedor,
    texto: (zona = panel.zona()) => limpiar(textoVisible(zona)),
    menu: () => [...document.querySelectorAll('nav[aria-label="Principal"] a')].map((enlace) => limpiar(enlace.textContent)),
    avisos: () => limpiar(document.querySelector('.toasts')?.textContent ?? ''),

    // Espera a que se cumpla una condición, fallando enseguida si el panel ya registró un error.
    async hasta(condicion, descripcion) {
      const limite = performance.now() + LIMITE_ESPERA
      while (!condicion()) {
        comprobar()
        if (performance.now() > limite) assert.fail(`No apareció: ${descripcion}\nEn pantalla: ${panel.texto().slice(0, 1500)}`)
        await pausa(5)
      }
    },
    espera: (buscado) => panel.hasta(() => coincide(panel.texto(), buscado), buscado),
    // Espera a que no queden peticiones en curso ni cambios por dibujar.
    async reposo() {
      for (let quietas = 0; quietas < 3;) {
        await pausa(5)
        quietas = red.enCurso() ? 0 : quietas + 1
      }
    },

    // La única fila de tabla que contiene ese texto, y el texto de cada una de sus celdas.
    fila(buscado) {
      const filas = [...panel.zona().querySelectorAll('tbody tr')].filter((fila) => !fila.closest('[hidden]') && coincide(panel.texto(fila), buscado))
      assert.equal(filas.length, 1, `Debe haber una sola fila con «${buscado}» y hay ${filas.length}`)
      return filas[0]
    },
    celdas: (buscado) => [...panel.fila(buscado).cells].map((celda) => panel.texto(celda)),
    // Todas las filas visibles de una tabla, como listas de textos.
    tabla: (zona = panel.zona()) => [...zona.querySelectorAll('tbody tr')].filter((fila) => !fila.closest('[hidden]'))
      .map((fila) => [...fila.cells].map((celda) => panel.texto(celda))),
    // Botón o enlace por su nombre completo (el visible o su aria-label).
    boton(nombre, zona = panel.zona()) {
      const nombres = (elemento) => [limpiar(textoVisible(elemento)), elemento.getAttribute('aria-label')]
      const encontrados = [...zona.querySelectorAll('button, a')].filter((elemento) => !elemento.closest('[hidden]') && nombres(elemento)
        .some((texto) => (nombre instanceof RegExp ? nombre.test(texto ?? '') : texto === nombre)))
      assert.equal(encontrados.length, 1, `Debe haber un solo botón «${nombre}» y hay ${encontrados.length}`)
      return encontrados[0]
    },
    campo(etiqueta, zona = panel.zona()) {
      const campos = [...zona.querySelectorAll('input, select, textarea')].filter((campo) => !campo.closest('[hidden]')
        && (campo.getAttribute('aria-label') === etiqueta || [...campo.labels].some((label) => limpiar(textoVisible(label)).startsWith(etiqueta))))
      assert.equal(campos.length, 1, `Debe haber un solo campo «${etiqueta}» y hay ${campos.length}`)
      return campos[0]
    },
    async pulsar(nombre, zona) {
      const boton = typeof nombre === 'string' || nombre instanceof RegExp ? panel.boton(nombre, zona) : nombre
      assert.ok(!boton.disabled, `El botón «${panel.texto(boton)}» está desactivado`)
      await actuar(() => boton.click())
    },
    async escribir(etiqueta, valor) {
      const campo = panel.campo(etiqueta)
      await actuar(() => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), 'value').set.call(campo, valor)
        campo.dispatchEvent(new window.Event(campo.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
      })
    },

    comprobar,
    async cerrar() {
      await actuar(() => raiz.unmount())
      contenedor.remove()
    },
  }
  await actuar(() => raiz.render(React.createElement(React.StrictMode, null, React.createElement(App))))
  return panel
}

// `todo` marca una prueba que falla por un error conocido del panel: se ejecuta y se informa, sin romper npm test.
export function probarPantalla(nombre, { todo, ...opciones }, revisar) {
  test(nombre, { todo, timeout: 60000 }, async () => {
    const panel = await abrirPanel(opciones)
    try {
      await revisar(panel)
      await panel.reposo()
    } finally { await panel.cerrar() }
    panel.comprobar()
  })
}
