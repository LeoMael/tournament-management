const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
const games = { ff: 'Free Fire', mlbb: 'MLBB' }

export function teamLogoFilename(team, mime) {
  const extension = extensions[mime.toLowerCase()]
  if (!extension || !games[team.game_key]) throw new Error('Formato de logo o juego no válido.')
  const name = team.team_name.normalize('NFC').replace(/[^\p{L}\p{N}._ -]/gu, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'Equipo'
  return `${team.game_key === 'ff' ? 'FF' : 'MLBB'}_${name}.${extension}`
}

// ZIP estándar sin compresión: PNG/JPG/WEBP ya están comprimidos.
// Los nombres usan UTF-8 y se conservan los bytes originales de cada imagen.
export function logoZip(entries) {
  const encode = new TextEncoder()
  const files = entries.map(({ name, bytes }) => ({ name: encode.encode(name), bytes }))
  const size = files.reduce((n, f) => n + 76 + f.name.length * 2 + f.bytes.length, 22)
  const output = new Uint8Array(size), view = new DataView(output.buffer)
  let offset = 0
  const u16 = (n) => { view.setUint16(offset, n, true); offset += 2 }
  const u32 = (n) => { view.setUint32(offset, n, true); offset += 4 }
  const put = (bytes) => { output.set(bytes, offset); offset += bytes.length }
  for (const f of files) {
    let crc = 0xffffffff
    for (const byte of f.bytes) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
    f.crc = (crc ^ 0xffffffff) >>> 0; f.start = offset
    u32(0x04034b50); u16(20); u16(0x800); u16(0); u16(0); u16(33)
    u32(f.crc); u32(f.bytes.length); u32(f.bytes.length); u16(f.name.length); u16(0)
    put(f.name); put(f.bytes)
  }
  const directory = offset
  for (const f of files) {
    u32(0x02014b50); u16(20); u16(20); u16(0x800); u16(0); u16(0); u16(33)
    u32(f.crc); u32(f.bytes.length); u32(f.bytes.length); u16(f.name.length)
    u16(0); u16(0); u16(0); u16(0); u32(0); u32(f.start); put(f.name)
  }
  const directorySize = offset - directory
  u32(0x06054b50); u16(0); u16(0); u16(files.length); u16(files.length)
  u32(directorySize); u32(directory); u16(0)
  return output
}

// Nombre seguro para carpetas y archivos ZIP (sin / \ : * ? " < > |).
export function safeZipName(value, fallback = 'Grupo') {
  return String(value ?? '').normalize('NFC').replace(/[^\p{L}\p{N}._ -]/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || fallback
}

// options.folder: carpeta del ZIP (por defecto, el juego). options.fallbackLogo: función que
// devuelve el logo predeterminado; se usa para equipos sin logo o con su logo no disponible.
export async function prepareTeamLogoZip(teams, fetchLogo, { folder = null, fallbackLogo = null, note = null } = {}) {
  const entries = [], omitted = [], failed = [], defaulted = [], used = new Set()
  let totalBytes = 0, fallback
  const add = (team, blob, bytes) => {
    const filename = teamLogoFilename(team, blob.type)
    if (!bytes.length || bytes.length > 5 * 1024 * 1024 || totalBytes + bytes.length > 100 * 1024 * 1024) throw new Error('Tamaño no permitido')
    const dir = folder ? safeZipName(folder) : games[team.game_key]
    let path = `${dir}/${filename}`, suffix = 2
    while (used.has(path.toLowerCase())) path = `${dir}/${filename.replace(/\.[^.]+$/, '')}_${suffix++}.${extensions[blob.type.toLowerCase()]}`
    entries.push({ name: path, bytes })
    used.add(path.toLowerCase()); totalBytes += bytes.length
  }
  const loadFallback = async () => {
    if (fallback !== undefined) return fallback
    try {
      const blob = await fallbackLogo()
      teamLogoFilename({ game_key: 'ff', team_name: 'x' }, blob.type)
      fallback = { blob, bytes: new Uint8Array(await blob.arrayBuffer()) }
    } catch { fallback = null }
    return fallback
  }
  for (const team of teams) {
    const label = `${games[team.game_key] ?? team.game_key} · ${team.team_name}`
    let added = false
    if (!team.logo_path) omitted.push(label)
    else {
      try {
        const blob = await fetchLogo(team)
        add(team, blob, new Uint8Array(await blob.arrayBuffer()))
        added = true
      } catch { failed.push(label) }
    }
    if (!added && fallbackLogo) {
      const logo = await loadFallback()
      if (logo) { try { add(team, logo.blob, logo.bytes); defaulted.push(label) } catch { /* sin espacio: queda en el informe */ } }
    }
  }
  const included = entries.length - defaulted.length
  // Un informe permite identificar los equipos sin logo o con un archivo no disponible.
  if (entries.length) entries.push({ name: 'Resumen.txt', bytes: new TextEncoder().encode([
    `Logos descargados: ${included}`, `Equipos sin logo: ${omitted.length}`, ...omitted,
    '', `Archivos no descargados (no disponibles, formato o límite de tamaño): ${failed.length}`, ...failed,
    ...(fallbackLogo ? ['', `Equipos con el logo predeterminado de Ragnarok: ${defaulted.length}`, ...defaulted] : []),
    '', note || 'Se incluyen únicamente los equipos visibles con los filtros al iniciar la descarga.',
  ].join('\r\n')) })
  return { bytes: entries.length ? logoZip(entries) : null, included, omitted, failed, defaulted }
}

export function saveLogoDownload(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = filename
  document.body.appendChild(link)
  try { link.click() }
  finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
