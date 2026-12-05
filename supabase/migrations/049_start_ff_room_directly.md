# Inicio simplificado de salas FF

Ejecutar `049_start_ff_room_directly.sql` una vez después de la 048. Pendiente de aplicación en Supabase; las pruebas usan una base local aislada.

En Solo por kills, Solo Top, Dúo por kills y Dúo Top, «Iniciar partida» cierra las inscripciones y habilita los resultados en una sola transacción. Reutiliza las funciones actuales de cierre e inicio: exige al menos un aprobado y ninguna solicitud pendiente. Si falla, se revierte el cierre y se conserva incluso la pausa anterior.

La API nueva es `start_ff_room_directly(p_edition_id uuid, p_kind text, p_room_id uuid)`. El contexto es el de las salas independientes (`current_ff_rooms_edition_id`), y los permisos siguen siendo de administrador o revisor/árbitro. No modifica funciones anteriores, tablas, resultados, slots, importes, pagos ni mensajes.

Antes de aplicar la migración, el panel conserva los botones anteriores. Después de aplicarla, pulsa «Actualizar» en Salas Free Fire o recarga el panel: desaparecerá el paso separado «Cerrar inscripciones». «Pausar inscripciones» sigue disponible para detener temporalmente las altas sin empezar la partida. Las salas ya cerradas también se pueden iniciar.

Equipos inscritos se actualiza cada 20 segundos y al volver a la pestaña. Se pausa mientras está oculto o hay una ventana de detalle/operación abierta. Conserva filtros, los últimos datos si falla la conexión y los contadores; esa mejora no requiere SQL.
