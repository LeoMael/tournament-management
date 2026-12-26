// Salas Free Fire: solo por kills (Solo.jsx) y dúo por kills (FfRoomWorkspace.jsx).
// El acceso a salas por escuadra está en Grupos y llaves: ver formato.test.js.
import assert from 'node:assert/strict'
import { crearDatos, inscritoSolo, salaSolo } from '../helpers/datos.js'
import { probarPantalla } from '../helpers/panel.js'

const ruta = '/solo'
const rpc = { save_solo_results: ({ p_room_id, p_results }) => p_results.map((fila) => ({ ...fila, room_id: p_room_id })) }

probarPantalla('Solo por kills: inscritos y acceso privado de la sala', { ruta }, async (panel) => {
  await panel.espera('RayoVeloz')
  assert.equal(panel.celdas('NieblaFria')[0], '#2')
  await panel.espera('Enviar acceso 6')
  await panel.hasta(() => panel.campo('ID de la sala').value === 'SOLO-123', 'el ID guardado de la sala')
})

probarPantalla('Solo por kills: el detalle de un inscrito', { ruta }, async (panel) => {
  await panel.espera('RayoVeloz')
  await panel.pulsar('Ver detalle', panel.fila('NieblaFria'))
  await panel.hasta(() => panel.zona().matches('[role="dialog"]'), 'la ventana del detalle')
  await panel.espera('Titular de NieblaFria')
})

probarPantalla('Solo por kills: cambiar las kills recalcula la ganancia y guarda toda la sala', { ruta, rpc }, async (panel) => {
  await panel.espera('RayoVeloz')
  await panel.pulsar(/^Resultados/)
  assert.equal(panel.celdas('RayoVeloz').at(-1), 'S/ 13.00 Provisional') // 6 kills × 0.50 + Booyah 10
  assert.equal(panel.celdas('NieblaFria').at(-1), 'S/ 1.00 Provisional')
  await panel.escribir('Kills de NieblaFria', '9')
  await panel.pulsar('Guardar todos los resultados')
  await panel.hasta(() => panel.avisos().includes('Todos los resultados de la sala guardados.'), 'el aviso de guardado')
  assert.equal(panel.celdas('NieblaFria').at(-1), 'S/ 4.50 Provisional')
  assert.deepEqual(panel.llamadas.find(({ nombre }) => nombre === 'save_solo_results').argumentos, {
    p_edition_id: 'edicion-2026', p_room_id: 'solo-1',
    p_results: [{ registration_id: 'sol-1', kills: 6, booyah: true }, { registration_id: 'sol-2', kills: 9, booyah: false }],
  })
})

probarPantalla('Solo por kills: los pagos de una sala terminada', { ruta }, async (panel) => {
  await panel.espera('Solo Inaugural')
  await panel.pulsar(/^Solo Inaugural/)
  await panel.pulsar(/^Pagos/)
  await panel.espera('Pendiente de esta sala S/ 1.50 Total pagado de esta sala S/ 12.00')
  assert.deepEqual(panel.celdas('BrisaSuave').slice(2), ['S/ 1.50', 'Por pagar', 'Registrar pago'])
  assert.match(panel.celdas('TruenoLento').at(-1), /Operación 001/)
})

probarPantalla('Dúo por kills: inscritos y resultados sumados del dúo', { ruta }, async (panel) => {
  await panel.espera('RayoVeloz')
  await panel.pulsar('Dúo por kills y Booyah')
  await panel.espera('Dúo del Sábado En juego 2 / 25 dúos')
  assert.match(panel.celdas('BrasaUno')[1], /^BrasaUno BrasaDos/)
  await panel.pulsar(/^Resultados/)
  assert.match(panel.celdas('ChispaUno')[3], /Total: 8 kills$/)
  assert.equal(panel.celdas('ChispaUno').at(-1), 'S/ 24.00 Provisional') // 8 kills × 0.50 + Booyah 20
  assert.equal(panel.celdas('BrasaUno').at(-1), 'S/ 1.00 Provisional')
})

probarPantalla('Dúo por kills: el detalle de una inscripción', { ruta }, async (panel) => {
  await panel.espera('RayoVeloz')
  await panel.pulsar('Dúo por kills y Booyah')
  await panel.espera('ChispaUno')
  await panel.pulsar('Ver detalle', panel.fila('ChispaUno'))
  await panel.hasta(() => panel.zona().matches('[role="dialog"]'), 'la ventana del detalle')
  await panel.espera('Titular de ChispaUno')
  await panel.espera('ChispaDos')
})

for (const [modalidad, tipo, propio] of [['Solo por kills y Booyah', 'solo_kills', 'Una inscripción cubre una partida.'], ['Dúo por kills y Booyah', 'duo_kills', 'Entrada por dúo']]) {
  probarPantalla(`Nueva sala abre el formulario de ${modalidad}`, { ruta }, async (panel) => {
    await panel.espera('RayoVeloz')
    await panel.pulsar('+ Nueva sala')
    await panel.espera('Nueva sala Free Fire')
    await panel.escribir('Modalidad', tipo)
    await panel.pulsar('Continuar')
    await panel.espera(propio)
  })
}

const conSalaAbierta = crearDatos()
conSalaAbierta.solo_rooms.push(salaSolo('solo-0', 'Solo Abierta', 'open', { scheduled_at: '2026-11-20T18:30:00-05:00' }))
probarPantalla('Solo por kills: una sala con inscripciones abiertas y sin inscritos', {
  ruta, datos: conSalaAbierta,
  todo: 'Error del panel en Solo.jsx: `!people.some(...).sort(...)` ordena un booleano y la pantalla se cae con cualquier sala abierta',
}, async (panel) => {
  await panel.espera('Solo Abierta Inscripciones abiertas 0 / 50 participantes')
})

const desordenados = crearDatos()
desordenados.solo_registrations.unshift(inscritoSolo('sol-0', 'solo-1', 3, 'EcoTardio'))
probarPantalla('Solo por kills: los inscritos salen ordenados por slot', {
  ruta, datos: desordenados,
  todo: 'Mismo error de Solo.jsx: el orden por slot quedó pegado a `fullEdit` y la lista de inscritos ya no se ordena',
}, async (panel) => {
  await panel.espera('EcoTardio')
  assert.deepEqual(panel.tabla().map((fila) => fila[0]), ['#1', '#2', '#3'])
})
