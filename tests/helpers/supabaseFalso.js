import { readFile } from 'node:fs/promises'

// Supabase de mentira: responde a `fetch` con datos en memoria y nunca sale a la red.
// Solo entiende lo que el panel usa. Cualquier otra petición se anota en `imprevistas`
// y hace fallar la prueba (ver panel.js), aunque la pantalla se trague el error.

export const SUPABASE_URL = 'https://panel-de-prueba.invalid'
export const SUPABASE_CLAVE = 'clave-publica-de-mentira'

const responder = (cuerpo, status = 200) => new Response(cuerpo === null ? null : JSON.stringify(cuerpo), {
  status, headers: { 'Content-Type': 'application/json' },
})

const comparar = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)

// Condiciones de PostgREST que usa el panel: columna=eq.valor, columna=is.null, columna=in.(a,b)
function cumple(valor, condicion) {
  if (condicion === 'is.null') return valor === null
  if (condicion.startsWith('eq.')) return valor !== null && String(valor) === condicion.slice(3)
  const lista = condicion.match(/^in\.\((.*)\)$/)
  if (lista) return lista[1].split(',').map((v) => v.replace(/^"|"$/g, '')).includes(String(valor))
  throw new Error(`condición no contemplada: ${condicion}`)
}

/**
 * datos:      { tabla: [filas] }. Una tabla que no esté aquí es una petición imprevista.
 * rpc:        { nombre: (argumentos) => respuesta }
 * escribibles: tablas que la prueba permite modificar (por defecto, ninguna)
 * acceso:     { correo, clave, sesion } para probar el inicio de sesión
 */
export function crearSupabaseFalso({ datos, rpc = {}, escribibles = [], acceso = null }) {
  const imprevistas = []
  const escrituras = []
  const llamadas = []
  let pendientes = 0

  function columnas(tabla, nombres) {
    const ejemplo = datos[tabla][0]
    const faltan = ejemplo ? nombres.filter((nombre) => !Object.hasOwn(ejemplo, nombre)) : []
    if (faltan.length) throw new Error(`la tabla ${tabla} no tiene la columna ${faltan.join(', ')}`)
  }

  function atenderTabla(tabla, metodo, url, opciones) {
    if (!Object.hasOwn(datos, tabla)) throw new Error(`tabla sin datos de prueba: ${tabla}`)
    const { select = '*', order, limit, offset = 0, ...condiciones } = Object.fromEntries(url.searchParams)
    const cabeceras = new Headers(opciones.headers)
    columnas(tabla, Object.keys(condiciones))
    let filas = datos[tabla].filter((fila) => Object.entries(condiciones).every(([columna, condicion]) => cumple(fila[columna], condicion)))

    if (metodo === 'PATCH') {
      if (!escribibles.includes(tabla)) throw new Error(`esta prueba no permite modificar ${tabla}`)
      const cambios = JSON.parse(opciones.body)
      columnas(tabla, Object.keys(cambios))
      filas.forEach((fila) => { Object.assign(fila, cambios); escrituras.push({ tabla, id: fila.id ?? fila.key, cambios }) })
      if (!cabeceras.get('Prefer')?.includes('return=representation')) return responder(null, 204)
    } else if (metodo === 'POST' || metodo === 'DELETE') {
      if (!escribibles.includes(tabla)) throw new Error(`esta prueba no permite modificar ${tabla}`)
      if (metodo === 'DELETE') {
        filas.forEach((fila) => escrituras.push({ tabla, id: fila.id, borrado: true }))
        datos[tabla] = datos[tabla].filter((fila) => !filas.includes(fila))
      } else {
        const nueva = JSON.parse(opciones.body)
        columnas(tabla, Object.keys(nueva))
        const vacia = Object.fromEntries(Object.keys(datos[tabla][0] ?? {}).map((columna) => [columna, null]))
        const fila = { ...vacia, status: 'scheduled', ...nueva, id: `nueva-${tabla}-${datos[tabla].length + 1}` }
        datos[tabla].push(fila)
        escrituras.push({ tabla, id: fila.id, nueva })
      }
      return responder(null, metodo === 'POST' ? 201 : 204)
    } else if (metodo !== 'GET') throw new Error('método no contemplado')

    if (order) {
      const criterios = order.split(',').map((texto) => texto.split('.'))
      columnas(tabla, criterios.map(([columna]) => columna))
      filas = [...filas].sort((a, b) => {
        for (const [columna, sentido] of criterios) {
          const orden = comparar(a[columna], b[columna])
          if (orden) return sentido === 'desc' ? -orden : orden
        }
        return 0
      })
    }
    if (limit) filas = filas.slice(Number(offset), Number(offset) + Number(limit))
    if (select !== '*') {
      const pedidas = select.split(',')
      columnas(tabla, pedidas)
      filas = filas.map((fila) => Object.fromEntries(pedidas.map((columna) => [columna, fila[columna]])))
    }
    if (!cabeceras.get('Accept')?.includes('vnd.pgrst.object')) return responder(filas)
    if (filas.length === 1) return responder(filas[0])
    return responder({ code: 'PGRST116', message: 'Se esperaba una sola fila', details: `${filas.length} filas`, hint: null }, 406)
  }

  function atender(url, metodo, opciones) {
    if (url.origin !== SUPABASE_URL) throw new Error('dirección ajena a la prueba')
    const [, servicio, , ...resto] = url.pathname.split('/')
    const ruta = resto.join('/')

    if (servicio === 'rest' && resto[0] === 'rpc') {
      if (!Object.hasOwn(rpc, resto[1])) throw new Error('función sin respuesta de prueba')
      const argumentos = JSON.parse(opciones.body || '{}')
      llamadas.push({ nombre: resto[1], argumentos })
      return responder(rpc[resto[1]](argumentos))
    }
    if (servicio === 'rest') return atenderTabla(ruta, metodo, url, opciones)

    if (servicio === 'storage' && ruta.startsWith('object/sign/receipts/')) {
      const archivo = ruta.slice('object/sign/receipts/'.length)
      if (!Object.values(datos).some((filas) => filas.some((fila) => fila.receipt_path === archivo))) throw new Error('comprobante inexistente')
      return responder({ signedURL: `/object/sign/receipts/${archivo}?token=prueba` })
    }
    // Archivos públicos (por ejemplo, el PDF de las bases): solo si la prueba lo pide con `escribibles: ['archivos']`.
    if (servicio === 'storage' && escribibles.includes('archivos') && ruta.startsWith('object/public-assets') && ['POST', 'DELETE'].includes(metodo)) {
      const nombre = metodo === 'POST' ? ruta.slice('object/public-assets/'.length) : JSON.parse(opciones.body).prefixes[0]
      escrituras.push({ tabla: 'archivos', id: nombre, ...(metodo === 'DELETE' ? { borrado: true } : {}) })
      return responder(metodo === 'POST' ? { Id: nombre, Key: `public-assets/${nombre}` } : [])
    }
    if (servicio === 'auth' && acceso && ruta === 'token' && url.searchParams.get('grant_type') === 'password') {
      const { email, password } = JSON.parse(opciones.body)
      return email === acceso.correo && password === acceso.clave
        ? responder(acceso.sesion)
        : responder({ code: 'invalid_credentials', message: 'Invalid login credentials' }, 400)
    }
    if (servicio === 'auth' && acceso && ruta === 'logout') return responder(null, 204)
    throw new Error('petición no contemplada')
  }

  async function fetchFalso(entrada, opciones = {}) {
    // Imágenes del propio panel: se leen del proyecto.
    if (/^\/src\/[\w/.-]+\.png(\?|$)/.test(entrada)) return new Response(await readFile(new URL(`../..${entrada.split('?')[0]}`, import.meta.url)))
    const url = new URL(entrada)
    const metodo = opciones.method ?? 'GET'
    pendientes++
    try {
      await Promise.resolve() // como en la red, la respuesta nunca llega al instante
      return atender(url, metodo, opciones)
    } catch (problema) {
      imprevistas.push(`${metodo} ${decodeURIComponent(url.pathname + url.search)} (${problema.message})`)
      throw problema
    } finally { pendientes-- }
  }

  return { fetch: fetchFalso, imprevistas, escrituras, llamadas, enCurso: () => pendientes }
}
