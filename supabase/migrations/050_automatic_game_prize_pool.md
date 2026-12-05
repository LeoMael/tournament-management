# Bolsa calculada a partir de los premios

Ejecutar `050_automatic_game_prize_pool.sql` una vez después de la 049. Se entrega pendiente de aplicación en Supabase.

La migración agrega `save_game_prizes(p_edition_id uuid,p_game_key text,p_prizes jsonb,p_publish_pool boolean)`, exclusiva para administradores. Guarda los tres puestos y la suma de sus importes en `game_prize_pools` dentro de la misma transacción. Si existen otros puestos antiguos del mismo juego, se conservan y se incluyen en el total. Los premios adicionales en objetos no se convierten en dinero.

No cambia valores al ejecutar la migración. La bolsa se actualiza cuando se pulsa «Guardar premios». El panel muestra una bolsa automática de solo lectura y conserva el control para publicarla u ocultarla. Antes de aplicar SQL mantiene el formulario anterior. Después, recargar Configuración o pulsar «Actualizar versión» en el historial de migraciones.

Se conservan la tabla y los campos que consulta la web: no hace falta modificar el frontend público. Se mantienen las reglas de publicación de bolsa y puestos por separado. No se modifican archivos de torneos anteriores, liquidaciones confirmadas, pagos registrados, teléfonos, salas FF ni puntuaciones. Cambiar la configuración de premios no modifica las liquidaciones ya confirmadas.
