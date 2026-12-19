# Fecha límite de inscripción por juego

Ejecutar `056_registration_deadline_per_game.sql` una vez después de 055, en el proyecto correcto de Supabase.

Agrega a cada juego su propia fecha límite (`games.registration_deadline`). Las inscripciones de equipos y de «Busco equipo» se cierran solas cuando pasa la fecha de ese juego. Al inicio, ambos juegos toman la fecha compartida que ya estaba guardada. Solo un administrador puede cambiar la fecha. Al archivar una edición, los dos juegos toman la fecha de cierre indicada para la siguiente.

No modifica equipos, pagos, resultados, ni las fechas de las salas de Free Fire, y no abre ni cierra ningún juego. Hasta ejecutar este SQL, el panel y la web siguen usando la fecha compartida y el panel avisa que falta este paso.
