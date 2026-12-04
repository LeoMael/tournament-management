# Finalizar solo el torneo por equipos FF/MLBB

Aplicar `045_finish_teams_without_ff_rooms.sql` una vez, después de la 044.
No ejecutar de nuevo la 044. La 045 prepara la corrección y no finaliza ni cambia salas.

## Alcance corregido

- «Finalizar edición» revisa equipos, jugadores de esos equipos, inscripciones individuales para formar equipos, fases, partidas, podios y premios del torneo grande de FF y MLBB.
- Las salas Solo kills, Solo Top, Dúo Top y Dúo kills no figuran en sus conteos ni bloquean esa finalización, aunque tengan inscripciones, partidas o pagos pendientes.
- Finalizar no cancela, elimina, cierra ni cambia los datos de esas salas. Conserva los interruptores `registration_open`, `solo_enabled` y el plazo general existentes. Tampoco activa salas que ya estaban cerradas o deshabilitadas.
- Los juegos del torneo por equipos quedan cerrados y su inscripción individual se deshabilita. Sus resultados, inscripciones y pagos quedan para consulta y protegidos contra modificaciones.
- La configuración general puede seguir ajustándose para operar salas. Los controles actuales de estado, cupos, plazo y aprobación de cada sala siguen vigentes.
- El identificador de edición no cambia. Se conservan las validaciones originales de identidad de edición para todos los módulos.
- El estado público agrega `finish_scope: "teams"` a `{id,name,finished_at}`. El frontend solo aplica la separación cuando el backend anuncia esa capacidad; antes conserva la compatibilidad con la 044.
- La web informa «Torneo por equipos finalizado», conserva resultados y permite los formularios de salas según su configuración. Equipo e individual para formar equipo siguen cerrados.

## Uso

Tras ejecutar la 045, recargar Configuración y abrir «Revisar y finalizar edición». Ya no deben aparecer pendientes de salas Solo/Dúo.
Si se había finalizado con la 044, la 045 permite otra vez gestionar las salas, pero no reabre automáticamente interruptores que aquella finalización hubiera cerrado; el administrador decide cuáles habilitar.

**Archivar y preparar siguiente edición conserva su comportamiento anterior de archivo completo**, incluida la revisión de pendientes de salas de esa edición. Este cambio separa la finalización del torneo grande; no ejecuta el archivo ni traslada salas a otra edición.

La simplificación visual de estados de salas es una tarea posterior.

Pruebas SQL locales: `finish_tournament_edition.sql` y `finish_teams_independent_rooms.sql`, ejecutadas en memoria mediante `supabase/tests/run.mjs`. No ejecutar archivos de pruebas en producción.
