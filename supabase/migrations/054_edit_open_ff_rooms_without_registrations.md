# Editar salas Free Fire abiertas mientras no tengan inscritos

Ejecutar `054_edit_open_ff_rooms_without_registrations.sql` una vez después de 053, en el proyecto correcto de Supabase. Pendiente de ejecución en producción: el agente solo verifica una base local aislada.

Una sala abierta (incluida una pausada) sin inscripciones pendientes ni aprobadas puede editarse por completo: nombre, fechas, cupo, entrada, premio por kill, Booyah y premios por puesto. Con el primer inscrito activo las condiciones vuelven a quedar fijas, igual que antes. Las salas cerradas, en juego, finalizadas o canceladas no cambian su comportamiento.

En una sala abierta el cierre editado debe ser futuro, y la modalidad (Dúo Top / Dúo kills) no puede cambiar. Eliminar una sala abierta sigue usando su flujo propio; las funciones de borrador no la eliminan.

Cambian seis funciones: `manage_solo`, `manage_solo_top_room_draft`, `manage_duo_room_draft` y las protecciones `freeze_ff_room_conditions`, `guard_solo_top_room_prize` y `guard_duo_room_prize`. Las protecciones se conservan: solo admiten el caso de sala abierta sin inscritos. Inscripción, pagos, resultados, equipos y vistas no se modifican.

En el panel, «Editar sala» abre el formulario completo en una sala abierta sin inscritos; en los demás casos el botón se llama «Editar nombre y horario». Hasta ejecutar este SQL, guardar el formulario completo de una sala abierta muestra un error y no cambia nada.

Cada sustitución exige una única coincidencia exacta (acepta saltos de línea LF o CRLF). Si alguna función no coincide con la versión esperada, falla sin aplicar cambios parciales.
