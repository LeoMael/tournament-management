// Grupos y llaves (Format.jsx): Battle Royale con resultados, fase de grupos y llave de MLBB.
import assert from 'node:assert/strict'
import { crearDatos, terminarGranFinal } from '../helpers/datos.js'
import { probarPantalla } from '../helpers/panel.js'

const ruta = '/formato'

async function abrirMlbb(panel, fase) {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('MLBB')
  await panel.espera('Sombras del Norte')
  await panel.pulsar(fase)
}

probarPantalla('Battle Royale: cada grupo tiene su acumulado y sus partidas', { ruta }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('Clasificatoria')
  await panel.espera('Grupo A · tabla acumulada')
  await panel.espera('Los puntos coinciden con la tabla de las bases.')
  // Posición, slot, equipo, partidas, Booyahs, kills y puntos
  assert.deepEqual(panel.tabla(), [
    ['1', '1', 'Cóndores Rojos', '2', '1', '11', '32'],
    ['2', '2', 'Lobos del Altiplano', '2', '1', '7', '28'],
    ['3', '3', 'Vicuñas Veloces', '2', '0', '3', '19'],
  ])
  await panel.pulsar('Grupo Lago · Tabla acumulada')
  assert.deepEqual(panel.tabla().map((fila) => [fila[2], fila[6]]), [['Zorros Grises', '34'], ['Pumas Andinos', '25'], ['Jaguares Negros', '19']])
  await panel.pulsar('Grupo Lago · Partida 2')
  // Puesto, slot, equipo, kills y puntos
  assert.deepEqual(panel.tabla(), [
    ['1', '3', 'Zorros Grises', '7', '19'], ['2', '2', 'Jaguares Negros', '2', '11'], ['3', '1', 'Pumas Andinos', '1', '9'],
  ])
})

probarPantalla('Battle Royale: continuar la fase propone a los clasificados', { ruta }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('Clasificatoria')
  await panel.espera('Grupo A · tabla acumulada')
  await panel.pulsar(/^Continuar fase/)
  await panel.espera('Continuar desde Clasificatoria')
  await panel.espera('Crear fase con 4 clasificados')
  await panel.espera('Zorros Grises 34 pts · 13 kills ✓')
  assert.match(panel.texto(), /Vicuñas Veloces 19 pts · 3 kills(?! ✓)/)
})

probarPantalla('Gran Final: la partida a medio cargar abre su editor de resultados', { ruta }, async (panel) => {
  await panel.espera('Partida 2 En curso · 2/4')
  await panel.pulsar('General · Partida 2')
  assert.deepEqual(panel.celdas('Cóndores Rojos'), ['1', '2', 'Cóndores Rojos', '4', '16'])
  assert.deepEqual(panel.celdas('Zorros Grises'), ['—', '1', 'Zorros Grises', '—', '—'])
  await panel.pulsar('Editar resultado')
  await panel.espera('Condor1 Condor2 Condor3 Condor4')
  await panel.espera('2/4 registrados')
  const [puesto, kills] = [...panel.fila('Condor1').querySelectorAll('input:not([type="checkbox"])')].map((campo) => campo.value)
  assert.deepEqual([puesto, kills], ['1', '4'])
})

probarPantalla('Gran Final: los accesos de sala por escuadra se guardan por partida', { ruta }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('Accesos de sala')
  await panel.espera('Accesos de sala · Gran Final')
  await panel.pulsar('Partida 3')
  await panel.espera('General · Partida 3 · Pendiente · 4 equipos')
  await panel.hasta(() => panel.campo('ID de la sala').value === 'SALA-778', 'el ID guardado de la partida 3')
  assert.deepEqual(panel.celdas('Lobos del Altiplano'), ['#3 Lobos del Altiplano', 'Capitán de Lobos del Altiplano 900000001', 'Enviar acceso 4'])
})

probarPantalla('Battle Royale: puntos y grupos de la fase', { ruta }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('Clasificatoria')
  await panel.pulsar('Puntos de esta fase')
  await panel.espera('Reglas de puntuación de esta fase')
  await panel.espera('Los resultados ya cargados se recalculan con estos puntos.')
  await panel.espera('Los puntos coinciden con la tabla de las bases.')
  await panel.pulsar('Cerrar')
  await panel.pulsar('Grupos (2)')
  await panel.espera('Grupos de la fase')
  assert.equal(panel.campo('Nombre de Grupo B').value, 'Grupo Lago')
  assert.equal(panel.campo('Grupo de Zorros Grises').value, '2')
  assert.equal(panel.campo('Slot de Zorros Grises').value, '3')
})

probarPantalla('Gran Final terminada: podio oficial en pantalla y en su editor', { ruta, datos: terminarGranFinal(crearDatos()) }, async (panel) => {
  await panel.espera('Zorros Grises')
  await panel.pulsar('Editar podio oficial')
  await panel.espera('Confirmar podio de ganadores (Top 3)')
  assert.deepEqual([...panel.zona().querySelectorAll('select')].map((campo) => campo.value), ['ff-4', 'ff-2', 'ff-3'])
  await panel.espera('46 pts · 2 Booyah · 14 kills')
})

probarPantalla('MLBB: la fase de grupos calcula la tabla de cada grupo', { ruta }, async (panel) => {
  await abrirMlbb(panel, 'Fase de grupos')
  await panel.espera('Clasifican los 2 primeros de cada grupo.')
  // Posición, equipo, jugados, ganados, perdidos, diferencia y puntos
  assert.deepEqual(panel.tabla(), [
    ['1', 'Titanes Azules', '2', '2', '0', '2', '6'], ['2', 'Dragones del Lago', '2', '1', '1', '0', '3'], ['3', 'Guardianes del Sol', '2', '0', '2', '-2', '0'],
    ['1', 'Sombras del Norte', '2', '2', '0', '2', '6'], ['2', 'Rayos del Sur', '2', '1', '1', '0', '3'], ['3', 'Truenos Dorados', '2', '0', '2', '-2', '0'],
  ])
  await panel.espera('Ronda 1 BO1 + Hora Titanes Azules 1 Dragones del Lago 0')
  await panel.pulsar(/^Continuar fase/)
  await panel.espera('Semifinal BO3 M1 Titanes Azules Rayos del Sur M2 Sombras del Norte Dragones del Lago')
})

probarPantalla('MLBB: marcar al ganador avanza la llave', { ruta, escribibles: ['matches'] }, async (panel) => {
  await abrirMlbb(panel, 'Llave final')
  await panel.espera('Titanes Azules 2 Rayos del Sur 1')
  await panel.espera('Titanes Azules Ganador M2')
  await panel.espera('Rayos del Sur Perdedor M2')
  await panel.pulsar('Sombras del Norte')
  await panel.espera('Marcador, gana Sombras del Norte: 2 – 0 2 – 1')
  await panel.pulsar('2 – 1')
  await panel.espera('Sombras del Norte 2 Dragones del Lago 1 Deshacer resultado')
  await panel.espera('Titanes Azules Sombras del Norte Toca al ganador')
  await panel.espera('Rayos del Sur Dragones del Lago Toca al ganador')
  const guardado = Object.fromEntries(panel.escrituras.map(({ id, cambios }) => [id, cambios]))
  assert.deepEqual(Object.keys(guardado).sort(), ['ml-3p', 'ml-f', 'ml-s2'])
  assert.deepEqual([guardado['ml-s2'].winner_id, guardado['ml-s2'].score_a, guardado['ml-s2'].score_b], ['ml-4', 2, 1])
  assert.equal(guardado['ml-f'].team_b, 'ml-4')
  assert.equal(guardado['ml-3p'].team_b, 'ml-2')
})

probarPantalla('MLBB: aviso, acceso y horario de un cruce', {
  ruta, escribibles: ['matches'],
  rpc: {
    get_mlbb_match_access: ({ p_edition_id, p_match_id }) => ({
      match: { id: p_match_id, stage_id: 'ml-llave', edition_id: p_edition_id, team_a: 'ml-4', team_b: 'ml-2', best_of: 3, stage_name: 'Llave final', scheduled_at: null },
      teams: [['ml-4', 'Sombras del Norte'], ['ml-2', 'Dragones del Lago']].map(([id, team_name]) => ({ id, team_name, captain_name: 'Capitán', whatsapp: '900000011' })),
      access: { revision: 'r1', for_current_teams: true, game_room_id: 'MLBB-55', room_password: 'ficticia' }, context_hash: 'h1', counts: { 'ml-4': 3 },
    }),
  },
}, async (panel) => {
  await abrirMlbb(panel, 'Llave final')
  const cruce = panel.boton('Sombras del Norte').closest('.bm')
  await panel.pulsar('Avisar cruce', cruce)
  await panel.espera('Avisar cruce · MLBB')
  await panel.espera('Vista previa para Sombras del Norte')
  assert.match(panel.zona().querySelector('pre').textContent, /Dragones del Lago/)
  await panel.pulsar('Cerrar')

  await panel.pulsar('Acceso de sala', cruce)
  await panel.espera('Sombras del Norte vs Dragones del Lago')
  assert.equal(panel.campo('ID de la sala').value, 'MLBB-55')
  await panel.pulsar('Cerrar')

  await panel.pulsar(/^22 nov/, cruce)
  await panel.espera('Fecha y hora')
  assert.equal(panel.campo('Fecha y hora').value, '2026-11-22T18:30')
  await panel.escribir('Fecha y hora', '2026-11-23T19:00')
  await panel.pulsar('Guardar')
  await panel.espera('23 nov 19:00')
  assert.deepEqual(panel.escrituras, [{ tabla: 'matches', id: 'ml-s2', cambios: { scheduled_at: '2026-11-24T00:00:00.000Z' } }])
})

// Llave recién sorteada con cuatro equipos: todavía se pueden mover.
const llaveNueva = crearDatos()
llaveNueva.matches = llaveNueva.matches.filter((partido) => partido.stage_id !== 'ml-llave' || partido.round === 1)
  .map((partido) => (partido.id === 'ml-s1' ? { ...partido, winner_id: null, score_a: null, score_b: null, status: 'scheduled' } : partido))
llaveNueva.matches.push({ ...llaveNueva.matches.find(({ id }) => id === 'ml-s2'), id: 'ml-f', round: 2, position: 0, team_a: null, team_b: null, best_of: 5, scheduled_at: null })
probarPantalla('MLBB: editar la llave intercambia equipos en el borrador', { ruta, datos: llaveNueva }, async (panel) => {
  await abrirMlbb(panel, 'Llave final')
  await panel.espera('Ganador M1')
  await panel.pulsar('Editar llave')
  await panel.espera('Toca dos lugares para intercambiar equipos')
  const [primero] = panel.zona().querySelectorAll('.bm--edit')
  assert.equal(panel.texto(primero.querySelector('.bm-slot-row')).startsWith('Titanes Azules'), true)
  await panel.pulsar('Titanes Azules')
  await panel.pulsar('Sombras del Norte')
  assert.equal(panel.texto(primero.querySelector('.bm-slot-row')).startsWith('Sombras del Norte'), true)
  assert.ok(!panel.boton('Guardar llave').disabled)
  await panel.pulsar('Cancelar')
  await panel.espera('Titanes Azules Rayos del Sur Toca al ganador')
})

probarPantalla('Nueva fase: el sorteo cuenta los equipos aprobados del juego', { ruta }, async (panel) => {
  await abrirMlbb(panel, 'Llave final')
  await panel.pulsar('+ Nueva fase')
  await panel.espera('entre los equipos aprobados de MLBB')
  await panel.espera('6 Equipos 2 Grupos 6 Partidos 4 Pasan a la siguiente')
  await panel.escribir('Tipo', 'single_elim')
  await panel.espera('Formato de cada ronda')
  await panel.pulsar('Cerrar')
  await panel.pulsar('Free Fire')
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('+ Nueva fase')
  await panel.espera('entre los equipos aprobados de Free Fire')
  await panel.escribir('Tipo', 'battle_royale')
  await panel.espera('¿Cómo se jugará?')
})

probarPantalla('Torneo directo: se elige cuántas partidas y no pide clasificados', { ruta }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar(/Nueva fase/)
  await panel.espera('3 · Clasificación (opcional)')
  await panel.pulsar(/^Torneo directo/)
  await panel.espera('Se suman las 2 partidas y ganan los 3 primeros de la tabla.')
  assert.ok(!panel.texto().includes('Pasan a la siguiente fase'))
  await panel.escribir('N.º de partidas', '4')
  await panel.espera('Se suman las 4 partidas')
  await panel.escribir('N.º de partidas', '1')
  await panel.espera('Se juega 1 partida y ganan')
})

const directo = crearDatos()
directo.stages.filter((fase) => fase.id === 'ff-clasificatoria').forEach((fase) => {
  fase.name = 'Relámpago'
  fase.config = { ...fase.config, br_tiebreak_mode: 'direct', rooms: 1, room_of: {}, room_names: {}, qualify_count: undefined }
})
probarPantalla('Torneo directo: termina en el podio, sin continuar a otra fase', { ruta, datos: directo }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('Relámpago')
  await panel.espera('Puntos → Booyahs → kills → posición en la última partida.')
  assert.match(panel.texto(), /Confirmar podio \(Top 3\)/)
  assert.doesNotMatch(panel.texto(), /Continuar fase|Pasan a la siguiente fase/)
})

const ampliable = crearDatos()
ampliable.stages.filter((fase) => fase.id === 'ff-clasificatoria').forEach((fase) => {
  fase.name = 'Relámpago'
  fase.config = { ...fase.config, br_tiebreak_mode: 'direct', rooms: 1, room_of: {}, room_names: {}, qualify_count: undefined }
})
probarPantalla('Torneo directo: agregar o quitar una partida cambia las que cuentan', { ruta, datos: ampliable, escribibles: ['matches', 'stages'], confirma: true }, async (panel) => {
  const partidas = () => panel.datos.matches.filter((partida) => partida.stage_id === 'ff-clasificatoria').length
  const cuentan = () => panel.datos.stages.find((fase) => fase.id === 'ff-clasificatoria').config.lobbies
  await panel.espera('Cóndores Rojos')
  await panel.pulsar('Relámpago')
  await panel.espera('Puntos → Booyahs')
  await panel.pulsar('+ Agregar')
  await panel.hasta(() => cuentan() === 3, 'tres partidas que cuentan')
  assert.equal(partidas(), 3)
  await panel.reposo()
  await panel.pulsar('Eliminar partida 3')
  await panel.hasta(() => cuentan() === 2, 'dos partidas que cuentan')
  assert.equal(partidas(), 2)
  await panel.reposo()
})
