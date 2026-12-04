# Finalizar sin archivar

Ejecutar `044_finish_tournament_edition.sql` una sola vez, después de la 043.
La migración prepara la función; **no finaliza ninguna edición al ejecutarse**.

## Comportamiento

- `tournament_editions.finished_at` es la fecha de finalización. Es null para las ediciones existentes.
- Se conserva `status='active'` como edición actual internamente, para mantener `current_edition_id()`, las referencias y las vistas públicas. El panel y la web muestran «Finalizada» cuando `finished_at` tiene valor.
- `edition_finish_preview()` verifica los pendientes existentes y la confirmación de premios y podios de los juegos con equipos aprobados.
- `finish_tournament_edition(p_edition_id uuid, p_confirmation text)` exige administrador, edición actual, nombre exacto y ausencia de pendientes. Repetirla devuelve la fecha original.
- Al finalizar se cierran las inscripciones generales, Solo, por juego e individuales y se apagan las transmisiones. No se eliminan ni archivan inscripciones, resultados, pagos ni comprobantes; no se crea otra edición.
- Los datos de competición quedan para consulta. Las escrituras y la reapertura de inscripciones se bloquean en el backend. No hay una acción de reapertura en este cambio.
- El archivo posterior sigue disponible; usa la fecha de finalización como fecha de cierre y crea una nueva edición sin finalizar, con inscripciones cerradas.
- La presentación de la edición puede seguir editándose desde Torneos anteriores.

## Frontend público

`current_edition_lifecycle()` devuelve únicamente `{id, name, finished_at}` para la edición actual; puede consultarse sin autenticación. No incluye datos privados.
El frontend integra ese estado con su configuración, muestra el aviso de edición finalizada y resultados, y no renderiza los formularios de registro de esa edición. Las vistas públicas de equipos y resultados permanecen sin cambios.
Antes de aplicar la migración, el panel deja deshabilitado el botón nuevo y el frontend conserva el funcionamiento anterior.

## Despliegue y uso

1. Desplegar los cambios del panel y frontend.
2. Ejecutar el SQL 044 en el proyecto correcto de Supabase y recargar.
3. En Configuración → Edición y cierre del torneo, pulsar «Revisar y finalizar edición».
4. Resolver los pendientes mostrados, revisar los datos y escribir el nombre exacto para confirmar.
5. Comprobar «Torneo finalizado» en el panel y el aviso público con resultados disponibles.
6. Archivar y preparar otra edición únicamente cuando se decida iniciar la siguiente.

Prueba SQL aislada: `supabase/tests/finish_tournament_edition.sql`, integrada en `supabase/tests/run.mjs`. No ejecutar los archivos de pruebas en producción.
