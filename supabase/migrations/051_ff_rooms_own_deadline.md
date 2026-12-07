# Cierre propio de salas Free Fire

Ejecutar `051_ff_rooms_own_deadline.sql` una vez después de 050, en el proyecto correcto de Supabase. Pendiente de ejecución en producción: el agente solo verifica una base local aislada.

Las cuatro modalidades (Solo kills, Solo Top, Dúo kills y Dúo Top) dejan de depender de `ff_rooms_registration_deadline` y del cierre del torneo por equipos. Abrir, reabrir, editar fechas e inscribir utilizan el `closes_at` de cada sala. Se conservan los interruptores `registration_open` y `solo_enabled` (este último únicamente para Solo kills), permisos, cupos, pausas, estados, comprobantes, idempotencia y todas las relaciones de datos.

El campo legado `ff_rooms_registration_deadline` se conserva sin efecto para no romper clientes ni proyecciones. No se actualiza su valor ni se eliminan columnas. El plazo `registration_deadline` sigue aplicando a equipos e individuales. No se modifican vistas públicas ni se exponen datos privados.

El panel elimina el campo global y su validación al editar salas. La web pública deja de bloquear las salas por dicho campo y conserva las validaciones del cierre propio. Desplegar panel y frontend, ejecutar 051 y recargar ambos. Hasta aplicar SQL, el servidor seguirá rechazando salas por el plazo antiguo.

La migración modifica únicamente los controles de fecha identificados, con coincidencia exacta y transacción completa. Si alguna función no coincide con la versión esperada, falla sin aplicar cambios parciales. No abre salas ni registra jugadores automáticamente.
