import test from 'node:test'
import assert from 'node:assert/strict'
import { logoZip, prepareTeamLogoZip, safeZipName, teamLogoFilename } from '../src/shared/lib/teamLogoExports.js'

// Lee entradas STORE del ZIP y comprueba su directorio, sin depender de la UI.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map()
  let offset = 0
  while (view.getUint32(offset, true) === 0x04034b50) {
    assert.equal(view.getUint16(offset + 6, true), 0x800)
    assert.equal(view.getUint16(offset + 8, true), 0)
    const size = view.getUint32(offset + 18, true), length = view.getUint16(offset + 26, true)
    const start = offset + 30 + length + view.getUint16(offset + 28, true)
    const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + length))
    assert.ok(!files.has(name))
    files.set(name, bytes.slice(start, start + size)); offset = start + size
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50)
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50)
  assert.equal(view.getUint16(bytes.length - 12, true), files.size)
  assert.equal(view.getUint32(bytes.length - 6, true), offset)
  return files
}
const ff = { game_key: 'ff', team_name: 'Peña / Equipo', logo_path: 'ff.png' }
const mlbb = { game_key: 'mlbb', team_name: 'Peña / Equipo', logo_path: 'ml.jpg' }
const original = Uint8Array.of(0, 255, 137, 80, 78, 71)

test('ZIP separa juegos, conserva Unicode y bytes, e informa equipos sin logo y fallos', async () => {
  const teams = [ff, mlbb, { ...ff }, { ...ff, team_name: 'Sin logo', logo_path: null }, { ...mlbb, team_name: 'No disponible', logo_path: 'missing.png' }]
  const fetched = []
  const result = await prepareTeamLogoZip(teams, async (team) => {
    fetched.push(team.logo_path)
    if (team.logo_path === 'missing.png') throw new Error('404')
    return new Blob([original], { type: team.game_key === 'ff' ? 'image/png' : 'image/jpeg' })
  })
  assert.equal(result.included, 3)
  assert.equal(result.omitted.length, 1)
  assert.equal(result.failed.length, 1)
  assert.equal(fetched.length, 4)
  const files = unzip(result.bytes)
  for (const path of ['Free Fire/FF_Peña-Equipo.png', 'MLBB/MLBB_Peña-Equipo.jpg', 'Free Fire/FF_Peña-Equipo_2.png']) assert.deepEqual(files.get(path), original)
  const report = new TextDecoder().decode(files.get('Resumen.txt'))
  assert.ok(report.includes('Sin logo') && report.includes('No disponible'))
})

test('solo incluye los equipos recibidos del filtro; no genera ZIP vacío ni acepta HTML como logo', async () => {
  const filtered = await prepareTeamLogoZip([mlbb], async () => new Blob([original], { type: 'image/jpeg' }))
  assert.deepEqual([...unzip(filtered.bytes).keys()], ['MLBB/MLBB_Peña-Equipo.jpg', 'Resumen.txt'])
  const none = await prepareTeamLogoZip([{ ...ff, logo_path: null }], () => { throw new Error('No debe consultar un logo ausente') })
  assert.equal(none.bytes, null)
  const invalid = await prepareTeamLogoZip([ff], async () => new Blob(['<html>Error</html>'], { type: 'text/html' }))
  assert.equal(invalid.bytes, null)
  assert.equal(invalid.failed.length, 1)
  assert.equal(teamLogoFilename({ ...ff, team_name: '../../:?' }, 'image/webp'), 'FF_.....webp')
})

test('CRC32 y directorio permiten abrir los bytes sin pérdida', () => {
  const bytes = logoZip([{ name: 'test.txt', bytes: new TextEncoder().encode('123456789') }])
  assert.equal(new DataView(bytes.buffer).getUint32(14, true), 0xcbf43926)
  assert.equal(new TextDecoder().decode(unzip(bytes).get('test.txt')), '123456789')
})

test('ZIP por grupo usa la carpeta del grupo y el logo de Ragnarok para equipos sin logo o con logo caído', async () => {
  const fallback = Uint8Array.of(137, 80, 78, 71, 1, 2, 3)
  const teams = [ff, { ...ff, team_name: 'Sin logo', logo_path: null }, { ...ff, team_name: 'Caido', logo_path: 'missing.png' }]
  let fallbackLoads = 0
  const result = await prepareTeamLogoZip(teams, async (team) => {
    if (team.logo_path === 'missing.png') throw new Error('404')
    return new Blob([original], { type: 'image/png' })
  }, { folder: 'Grupo Norte / A', fallbackLogo: async () => { fallbackLoads++; return new Blob([fallback], { type: 'image/png' }) }, note: 'Logos de Grupo Norte.' })
  assert.equal(result.included, 1)
  assert.equal(result.defaulted.length, 2)
  assert.equal(fallbackLoads, 1)
  const files = unzip(result.bytes)
  assert.deepEqual(files.get('Grupo-Norte-A/FF_Peña-Equipo.png'), original)
  assert.deepEqual(files.get('Grupo-Norte-A/FF_Sin-logo.png'), fallback)
  assert.deepEqual(files.get('Grupo-Norte-A/FF_Caido.png'), fallback)
  const report = new TextDecoder().decode(files.get('Resumen.txt'))
  assert.ok(report.includes('logo predeterminado de Ragnarok: 2') && report.includes('Logos de Grupo Norte.'))
})

test('si ningún equipo tiene logo igual arma el ZIP con el logo de Ragnarok; sin él no inventa archivos', async () => {
  const onlyDefault = await prepareTeamLogoZip([{ ...ff, logo_path: null }], () => { throw new Error('No debe consultar') },
    { folder: 'General', fallbackLogo: async () => new Blob([original], { type: 'image/png' }) })
  assert.deepEqual([...unzip(onlyDefault.bytes).keys()], ['General/FF_Peña-Equipo.png', 'Resumen.txt'])
  const brokenDefault = await prepareTeamLogoZip([{ ...ff, logo_path: null }], () => null,
    { folder: 'General', fallbackLogo: async () => new Blob(['<html>'], { type: 'text/html' }) })
  assert.equal(brokenDefault.bytes, null)
  assert.equal(safeZipName('../../:?'), '....')
  assert.equal(safeZipName('   '), 'Grupo')
})
