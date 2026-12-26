// Cada ruta del panel abre, carga sus datos y muestra algo que solo puede venir de ellos.
// Las pantallas más delicadas tienen además su propio archivo en esta carpeta.
import assert from 'node:assert/strict'
import { probarPantalla } from '../helpers/panel.js'

probarPantalla('/ lista los equipos inscritos, los cupos y la recaudación', { ruta: '/' }, async (panel) => {
  await panel.espera('Halcones Nocturnos')
  await panel.espera('Recaudación confirmada S/ 203.00')
  await panel.espera('S/ 15.00 por equipo 7 de 24 cupos ocupados, quedan 17')
})

probarPantalla('/solo muestra las salas de Free Fire', { ruta: '/solo' }, async (panel) => {
  await panel.espera('Solo Inaugural Finalizada 2 jugadores')
  await panel.espera('Solo Nocturna En juego 2 / 50 participantes')
})

probarPantalla('/individuales muestra a los jugadores sin equipo y sus grupos', { ruta: '/individuales' }, async (panel) => {
  await panel.espera('Jugadora Pendiente Uno')
  assert.ok(panel.celdas('Jugador Aprobado Dos').includes('jungle, mid'))
  await panel.pulsar(/^Grupos/)
  await panel.espera('Reclutas de Prueba')
})

probarPantalla('/formato abre la última fase de Free Fire con su tabla', { ruta: '/formato' }, async (panel) => {
  await panel.espera('Clasificatoria Gran Final')
  await panel.espera('Cóndores Rojos')
  assert.deepEqual(panel.celdas('Cóndores Rojos').slice(0, 7), ['1', '2', 'Cóndores Rojos', '2', '1', '10', '31'])
})

probarPantalla('/equipos muestra al líder de la clasificación', { ruta: '/equipos' }, async (panel) => {
  await panel.espera('Líder Cóndores Rojos 31 puntos')
})

probarPantalla('/cronograma ordena por día los eventos y los cruces', { ruta: '/cronograma' }, async (panel) => {
  await panel.espera(/Viernes, 20 de noviembre HOY .*17:00 Reunión de capitanes/)
  await panel.espera(/Sábado, 21 de noviembre .*Transmisión de la Gran Final Evento Free Fire Auditorio de prueba/)
  await panel.espera(/Domingo, 22 de noviembre .*18:30 Sombras del Norte vs Dragones del Lago/)
})

probarPantalla('/envivo muestra la transmisión y la guía de slots', { ruta: '/envivo' }, async (panel) => {
  await panel.espera('EN VIVO · Terminar')
  await panel.espera('Slot 2 Cóndores Rojos Universidad Inventada Derecho')
  assert.ok([...panel.zona().querySelectorAll('input')].some((campo) => campo.value === 'https://ejemplo.invalid/ff-en-vivo'))
})

probarPantalla('/contenido carga los textos, el reglamento y los pasos', { ruta: '/contenido' }, async (panel) => {
  await panel.espera('Etiqueta (badge)')
  assert.equal(panel.campo('Etiqueta (badge)').value, 'CINCO CONTRA CINCO')
  const valores = () => [...panel.zona().querySelectorAll('input, textarea')].map((campo) => campo.value).join(' ') + panel.texto()
  await panel.pulsar('Reglamento')
  await panel.hasta(() => valores().includes('Formato de la llave de prueba'), 'la regla de MLBB')
  await panel.pulsar('Cómo participar')
  await panel.hasta(() => valores().includes('Forma tu equipo de prueba'), 'el paso para participar')
})

probarPantalla('/universidades cuenta equipos y jugadores', { ruta: '/universidades' }, async (panel) => {
  await panel.espera('UNAP 12 equipos · 22 jug.')
  await panel.espera('Universidad Inventada 1 equipo · 4 jug.')
})

probarPantalla('/torneos muestra la edición actual y abre el archivo de una anterior', { ruta: '/torneos' }, async (panel) => {
  await panel.espera('Edición actual Copa de Prueba 2026')
  await panel.espera('Copa Pasada 2025')
  await panel.pulsar(/^Consultar archivo/)
  await panel.espera('Campeones de Antaño')
})

probarPantalla('/configuracion carga ajustes, premios y versión de la base', { ruta: '/configuracion' }, async (panel) => {
  await panel.espera('Bolsa total · automática S/ 850.00')
  await panel.espera('Última versión registrada: 056')
  await panel.espera('Edición actual: Copa de Prueba 2026')
  assert.equal(panel.campo('Titular de la cuenta').value, 'Cuenta de Prueba')
})

probarPantalla('/equipo lista a los usuarios del panel con su rol', { ruta: '/equipo' }, async (panel) => {
  await panel.espera('revisor@prueba.invalid')
  assert.equal(panel.fila('revisor@prueba.invalid').querySelector('select').value, 'revisor_arbitro')
})

probarPantalla('/auditoria resume qué cambió en cada registro', { ruta: '/auditoria' }, async (panel) => {
  await panel.espera('admin@prueba.invalid')
  assert.deepEqual(panel.celdas('admin@prueba.invalid').slice(1), ['admin@prueba.invalid', 'registrations', 'UPDATE', 'status: "pending" → "approved"'])
})
