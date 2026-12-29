// Contenido del sitio (Content.jsx): «Preparar bases» escribe en el editor y solo se publica al guardar.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crearDatos } from '../helpers/datos.js'
import { probarPantalla } from '../helpers/panel.js'

const datos = crearDatos()
const bases = JSON.parse(readFileSync(new URL('../helpers/basesFf.json', import.meta.url), 'utf8'))
datos.rules_sections = [
  ...datos.rules_sections.filter((fila) => fila.game_key !== 'ff'),
  ...bases.map((fila, i) => ({ ...fila, id: `ff-${i + 1}`, game_key: 'ff', position: i + 1, updated_at: '2026-01-01T00:00:00Z' })),
]

probarPantalla('Preparar bases: propone, se puede deshacer y solo se publica al guardar', { ruta: '/contenido', datos, escribibles: ['rules_sections', 'games', 'archivos'] }, async (panel) => {
  const formato = () => panel.datos.rules_sections.find((fila) => fila.id === 'ff-1').points.join('\n')
  await panel.espera('Etiqueta (badge)')
  await panel.pulsar('Reglamento')
  await panel.espera('Secciones del reglamento')
  assert.ok(!panel.texto().includes('Preparar bases'), 'MLBB no usa este formato')
  await panel.pulsar('Free Fire')
  await panel.espera('Hoy dicen: Clasificatoria y Gran Final')
  await panel.pulsar(/^Torneo directo/)
  await panel.pulsar('Preparar bases')
  await panel.espera('Listo, todavía sin guardar.')
  await panel.espera('disputan dos (2) partidas')
  assert.equal(panel.escrituras.length, 0)
  await panel.pulsar('Deshacer')
  assert.ok(!panel.texto().includes('todavía sin guardar'))

  await panel.escribir('N.º de partidas', '3')
  await panel.pulsar('Preparar bases')
  await panel.espera('disputan tres (3) partidas')
  assert.match(formato(), /^Ronda clasificatoria/)
  await panel.espera('Ver el PDF')
  await panel.pulsar('Guardar reglamento')
  await panel.hasta(() => formato().startsWith('Torneo directo:'), 'las bases guardadas')
  await panel.reposo()
  await panel.espera('Hoy dicen: Torneo directo a 3 partidas')
  // El PDF se publica junto con los textos y el juego queda apuntando al nuevo.
  const pdf = panel.escrituras.filter((escritura) => escritura.tabla === 'archivos' && !escritura.borrado)
  assert.equal(pdf.length, 1)
  assert.equal(panel.datos.games.find((juego) => juego.key === 'ff').rules_pdf_path, pdf[0].id)
  assert.equal(panel.datos.rules_sections.filter((fila) => fila.game_key === 'ff').length, bases.length)
})

const conBases = crearDatos()
conBases.rules_sections = [{ id: 'ff-1', game_key: 'ff', position: 1, title: 'Formato', highlight: '', points: ['Torneo directo: Todas las escuadras juegan juntas en una sola sala y disputan cinco (5) partidas.'], updated_at: '2026-01-01T00:00:00Z' }]

probarPantalla('Nueva fase trae puesto el formato de las bases y avisa si se cambia', { ruta: '/formato', datos: conBases }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar(/Nueva fase/)
  await panel.espera('Es lo que dicen tus bases: Torneo directo a 5 partidas')
  assert.equal(panel.campo('N.º de partidas').value, '5')
  await panel.escribir('N.º de partidas', '3')
  await panel.espera('Tus bases dicen otra cosa: Torneo directo a 5 partidas')
})
