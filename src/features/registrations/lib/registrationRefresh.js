// Una consulta paginada para la lista y sus contadores; no descarga comprobantes.
export async function readRegistrations(client) {
  const rows = []
  for (let from = 0; ; from += 500) {
    const { data, error } = await client.from('registrations').select('*')
      .order('created_at', { ascending: false }).order('id').range(from, from + 499)
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) throw new Error('No se pudo verificar la lista de equipos.')
    rows.push(...data)
    if (data.length < 500) return rows
  }
}

// Solo la respuesta más reciente puede actualizar la pantalla.
export function registrationLoader({ read, onData, onError }) {
  let version = 0, disposed = false
  return {
    async refresh() {
      const request = ++version
      try {
        const rows = await read()
        if (!disposed && request === version) { onData(rows); onError(null) }
      } catch (error) {
        if (!disposed && request === version) onError(error.message || 'No se pudo actualizar la lista.')
      }
    },
    dispose() { disposed = true; version++ },
  }
}

export function watchRegistrations({ refresh, paused, doc = document, win = window }) {
  let running = false, stopped = false
  const update = async () => {
    if (stopped || running || doc.hidden || paused()) return
    running = true
    try { await refresh() } finally { running = false }
  }
  const run = () => { void update() }
  const timer = win.setInterval(run, 20000)
  win.addEventListener('focus', run)
  doc.addEventListener('visibilitychange', run)
  run()
  return () => {
    stopped = true
    win.clearInterval(timer)
    win.removeEventListener('focus', run)
    doc.removeEventListener('visibilitychange', run)
  }
}
