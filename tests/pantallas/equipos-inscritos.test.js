// Equipos inscritos (Registrations.jsx): filtros, detalle de un equipo y aprobación.
import assert from 'node:assert/strict'
import { probarPantalla } from '../helpers/panel.js'

probarPantalla('El detalle de un equipo muestra contacto, integrantes y comprobante', { ruta: '/' }, async (panel) => {
  await panel.espera('Lobos del Altiplano')
  await panel.pulsar('Ver', panel.fila('Lobos del Altiplano'))
  await panel.espera('Lobo4')
  await panel.espera('Titular del comprobante Capitán de Lobos del Altiplano WhatsApp de contacto 900000001')
  await panel.espera('Yape para premios 900000002')
  assert.deepEqual(panel.tabla(), [
    ['1', 'Capitán', 'Lobo1', '7000010'], ['2', 'Titular', 'Lobo2', '7000011'], ['3', 'Titular', 'Lobo3', '7000012'], ['4', 'Titular', 'Lobo4', '7000013'],
  ])
  await panel.espera('Abrir en pestaña nueva')
  assert.match(panel.boton(/^Abrir en pestaña nueva/).href, /\/receipts\/pago-ff-1\.png\?token=prueba$/)
  assert.ok([...panel.zona().querySelectorAll('textarea')].some((campo) => campo.value === 'Pago verificado a mano'))
  await panel.pulsar('Cerrar')
  await panel.espera('14 de 14 equipos')
})

probarPantalla('Los filtros por juego y por estado reducen la lista', { ruta: '/' }, async (panel) => {
  await panel.espera('14 de 14 equipos')
  await panel.pulsar('MLBB 6')
  assert.equal(panel.tabla().length, 6)
  await panel.pulsar('Todos 14')
  await panel.pulsar('Retirados 1')
  assert.deepEqual(panel.tabla().map((fila) => fila[1]), ['Búhos Sabios'])
})

probarPantalla('Aprobar un equipo pendiente lo guarda y actualiza la recaudación', { ruta: '/', confirma: true, escribibles: ['registrations'] }, async (panel) => {
  await panel.espera('Halcones Nocturnos')
  await panel.espera('Recaudación confirmada S/ 203.00')
  await panel.pulsar('Aprobar', panel.fila('Halcones Nocturnos'))
  await panel.espera('Recaudación confirmada S/ 218.00')
  assert.equal(panel.celdas('Halcones Nocturnos')[4], 'Aprobado')
  assert.equal(panel.escrituras.length, 1)
  assert.equal(panel.escrituras[0].id, 'ff-7')
  assert.equal(panel.escrituras[0].cambios.status, 'approved')
  assert.equal(panel.escrituras[0].cambios.reviewed_by, 'usuario-admin')
})

probarPantalla('Inscribir equipo abre el formulario con los datos del juego', { ruta: '/' }, async (panel) => {
  await panel.espera('Lobos del Altiplano')
  await panel.pulsar('Inscribir equipo')
  await panel.pulsar(/^Free Fire · S\/ 15\.00/)
  await panel.espera('Comprobante de pago * · S/')
  await panel.escribir('Nombre del equipo', 'Equipo Nuevo')
  assert.equal(panel.campo('Nombre del equipo').value, 'Equipo Nuevo')
})
