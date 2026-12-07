# Salas Free Fire sin interruptor general ni interruptor Solo

Ejecutar `053_ff_rooms_without_general_switches.sql` una vez después de 052, en el proyecto correcto de Supabase. Pendiente de ejecución en producción: el agente solo verifica una base local aislada.

Las cuatro modalidades (Solo kills, Solo Top, Dúo kills y Dúo Top) dejan de depender de `registration_open` y `solo_enabled`. Abrir, reanudar e inscribir dependen solo del estado de cada sala (borrador, abierta, pausada, cerrada), de su `closes_at` y de su cupo. Se conservan permisos, cupos, pausas, estados, comprobantes, idempotencia y todas las relaciones de datos.

Solo cambian cinco funciones: `manage_solo`, `set_solo_room_paused`, `submit_solo_registration`, `submit_ff_room_registration` y `manage_ff_room_before_results`. Las funciones de equipos, individuales, finalización y archivo no se modifican. No se modifican vistas ni columnas.

Ambos campos se conservan y quedan activados (`true`) para no romper la web pública ni los archivos históricos. Equipos e individuales siguen controlados por el interruptor de cada juego, su propio interruptor y la fecha límite `registration_deadline`.

El panel retira las dos casillas de Configuración y el aviso «Inscripciones Solo desactivadas». La etiqueta superior de inscripciones refleja los interruptores de cada juego. La web pública no requiere cambios.

Cada sustitución exige una única coincidencia exacta (acepta saltos de línea LF o CRLF). Si alguna función no coincide con la versión esperada, falla sin aplicar cambios parciales. No abre salas ni registra jugadores automáticamente.
