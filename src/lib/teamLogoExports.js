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

export async function prepareTeamLogoZip(teams, fetchLogo) {
  const entries = [], omitted = [], failed = [], used = new Set()
  let totalBytes = 0
  for (const team of teams) {
    const label = `${games[team.game_key] ?? team.game_key} · ${team.team_name}`
    if (!team.logo_path) { omitted.push(label); continue }
    try {
      const blob = await fetchLogo(team)
      const filename = teamLogoFilename(team, blob.type)
      if (!blob.size || blob.size > 5 * 1024 * 1024 || totalBytes + blob.size > 100 * 1024 * 1024) throw new Error('Tamaño no permitido')
      const folder = games[team.game_key]
      let path = `${folder}/${filename}`, suffix = 2
      while (used.has(path.toLowerCase())) path = `${folder}/${filename.replace(/\.[^.]+$/, '')}_${suffix++}.${extensions[blob.type.toLowerCase()]}`
      entries.push({ name: path, bytes: new Uint8Array(await blob.arrayBuffer()) })
      used.add(path.toLowerCase()); totalBytes += blob.size
    } catch { failed.push(label) }
  }
  const included = entries.length
  // Un informe permite identificar los equipos sin logo o con un archivo no disponible.
  if (included) entries.push({ name: 'Resumen.txt', bytes: new TextEncoder().encode([
    `Logos descargados: ${included}`, `Equipos sin logo: ${omitted.length}`, ...omitted,
    '', `Archivos no descargados (no disponibles, formato o límite de tamaño): ${failed.length}`, ...failed,
    '', 'Se incluyen únicamente los equipos visibles con los filtros al iniciar la descarga.',
  ].join('\r\n')) })
  return { bytes: included ? logoZip(entries) : null, included, omitted, failed }
}

export function saveLogoDownload(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = filename
  document.body.appendChild(link)
  try { link.click() }
  finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
