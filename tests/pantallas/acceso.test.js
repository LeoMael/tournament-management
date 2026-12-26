// Inicio de sesión y qué puede abrir cada rol, según src/app/permissions.js.
import assert from 'node:assert/strict'
import { USUARIOS, crearDatos } from '../helpers/datos.js'
import { crearSesion, probarPantalla } from '../helpers/panel.js'

const acceso = { correo: USUARIOS.admin.email, clave: 'clave-de-mentira', sesion: crearSesion('admin') }

async function ingresar(panel, clave) {
  await panel.escribir('Correo', acceso.correo)
  await panel.escribir('Contraseña', clave)
  await panel.pulsar('Ingresar')
}

probarPantalla('Sin sesión, cualquier ruta lleva al login', { ruta: '/configuracion', rol: null }, async (panel) => {
  await panel.espera('Inicia sesión')
  assert.equal(panel.ruta(), '/login')
})

probarPantalla('El login rechaza una clave incorrecta y luego deja entrar', { ruta: '/login', rol: null, acceso }, async (panel) => {
  await panel.espera('Inicia sesión')
  await ingresar(panel, 'otra-clave')
  await panel.espera('Credenciales inválidas o sin permiso de acceso.')
  await ingresar(panel, acceso.clave)
  await panel.espera('Lobos del Altiplano')
  assert.equal(panel.ruta(), '/')
})

const sinRol = crearDatos()
sinRol.admins = sinRol.admins.filter((fila) => fila.role !== 'admin')
probarPantalla('Una cuenta que no pertenece al panel no entra', { ruta: '/', datos: sinRol, acceso }, async (panel) => {
  await panel.espera('tu usuario no está registrado como administrador')
  assert.equal(panel.ruta(), '/login')
})

for (const [ruta, propio] of [
  ['/torneos', 'Copa Pasada 2025'], ['/configuracion', 'Cuenta de Prueba'], ['/equipo', 'editor@prueba.invalid'], ['/auditoria', 'registrations'],
]) {
  probarPantalla(`Un revisor/árbitro no puede abrir ${ruta}`, { ruta, rol: 'revisor_arbitro' }, async (panel) => {
    await panel.espera('Lobos del Altiplano') // lo devuelve a Equipos inscritos
    assert.equal(panel.ruta(), '/')
    assert.ok(!panel.texto().includes(propio))
  })
}

probarPantalla('Un revisor/árbitro solo ve en el menú lo que puede abrir', { ruta: '/formato', rol: 'revisor_arbitro' }, async (panel) => {
  await panel.espera('Cóndores Rojos')
  assert.equal(panel.ruta(), '/formato')
  assert.deepEqual(panel.menu(), [
    'Equipos inscritos', 'Salas Free Fire', 'Jugadores sin equipo', 'Grupos y llaves', 'Clasificación y premios', 'Cronograma', 'En vivo', 'Universidades y carreras',
  ])
})

probarPantalla('Un editor solo puede abrir Contenido del sitio', { ruta: '/equipos', rol: 'editor' }, async (panel) => {
  await panel.espera('Etiqueta (badge)')
  assert.equal(panel.ruta(), '/contenido')
  assert.deepEqual(panel.menu(), ['Contenido del sitio'])
})
