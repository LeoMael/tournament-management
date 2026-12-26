// Clasificación y premios (Teams.jsx y TeamPrizePayments.jsx).
import assert from 'node:assert/strict'
import { crearDatos, terminarGranFinal } from '../helpers/datos.js'
import { probarPantalla } from '../helpers/panel.js'

const ruta = '/equipos'
const posiciones = (panel) => panel.tabla().filter((fila) => fila.length === 11)

probarPantalla('Durante la Gran Final la tabla solo cuenta esa fase', { ruta }, async (panel) => {
  await panel.espera('Líder Cóndores Rojos 31 puntos')
  await panel.espera('Termina todas las partidas del juego antes de confirmar premios.')
  // Posición, equipo, slot, partidas, Booyahs, kills y puntos
  assert.deepEqual(posiciones(panel).map((f) => [f[0], f[2], f[3], ...f.slice(5, 9)]), [
    ['1', 'Cóndores Rojos', '2', '2', '1', '10', '31'], ['2', 'Lobos del Altiplano', '3', '2', '0', '3', '20'],
    ['3', 'Zorros Grises', '1', '1', '1', '3', '15'], ['4', 'Pumas Andinos', '4', '1', '0', '1', '8'],
    ['5', 'Jaguares Negros', '—', '0', '0', '0', '0'], ['6', 'Vicuñas Veloces', '—', '0', '0', '0', '0'],
    ['—', 'Búhos Sabios Retirado', '—', '0', '0', '0', '0'],
  ])
  await panel.pulsar('Integrantes (4)', panel.fila('Pumas Andinos'))
  await panel.espera('Puma4')
})

probarPantalla('Con la Gran Final terminada: podio, premios y pagos', { ruta, datos: terminarGranFinal(crearDatos()) }, async (panel) => {
  await panel.espera(/1\.º Lugar · Campeón S\/ 500\.00 Z Zorros Grises .*46 pts · 2 Booyahs · 14 kills/)
  await panel.espera(/2\.º Lugar · Subcampeón S\/ 250\.00 C Cóndores Rojos/)
  await panel.espera(/3\.º Lugar · Tercer Puesto S\/ 100\.00 P Pumas Andinos/)
  await panel.espera('Total de premios en dinero S/ 850.00 Total pagado S/ 500.00 Pendiente de pago S/ 350.00')
  const pagos = panel.tabla().filter((fila) => fila.length === 6)
  assert.deepEqual(pagos.map((fila) => [fila[0], fila[3], fila[4]]), [
    ['1.º', 'S/ 500.00', 'Pagado'], ['2.º', 'S/ 250.00', 'Por pagar'], ['3.º', 'S/ 100.00', 'Por pagar'],
  ])
})

probarPantalla('MLBB suma 3 puntos por victoria en grupos', { ruta }, async (panel) => {
  await panel.espera('Líder Cóndores Rojos')
  await panel.pulsar(/^MLBB/)
  await panel.espera('Líder Titanes Azules 6 puntos')
  // Posición, equipo, partidas, ganados, perdidos, diferencia y puntos
  assert.deepEqual(panel.tabla().slice(0, 3).map((f) => [f[0], f[2], ...f.slice(4, 9)]), [
    ['1', 'Titanes Azules', '3', '3', '0', '+3', '6'], ['2', 'Sombras del Norte', '2', '2', '0', '+2', '6'], ['3', 'Dragones del Lago', '2', '1', '1', '0', '3'],
  ])
})

probarPantalla('La columna Fase dice con palabras cómo va cada equipo', {
  ruta, datos: terminarGranFinal(crearDatos()),
  todo: 'Error del panel en Teams.jsx: StatusBadge ignora el texto que recibe y la columna muestra «champion» u «out»',
}, async (panel) => {
  await panel.espera('Líder Zorros Grises')
  assert.match(posiciones(panel)[0][4], /Campeón/)
})

probarPantalla('Retirar un equipo pide confirmarlo en su ventana', { ruta }, async (panel) => {
  await panel.espera('Líder Cóndores Rojos')
  await panel.pulsar('Retirar', panel.fila('Pumas Andinos'))
  await panel.espera('Retirar a Pumas Andinos')
})
