# Archivo del torneo por equipos independiente de las salas

Ejecutar `047_archive_teams_without_ff_rooms.sql` una vez, después de la 046.
Preparada y probada localmente; no aplicada en Supabase por el agente.
La migración no archiva ni finaliza el torneo y no crea una edición nueva.

## Comportamiento

- Finalizar y archivar revisan únicamente el torneo por equipos FF/MLBB, sus jugadores, inscripciones individuales para formar equipos, partidas y premios.
- El archivo conserva los datos privados y la proyección pública del torneo. No incluye las salas Solo/Dúo ni sus teléfonos, resultados, premios o accesos. Los archivos antiguos permanecen intactos.
- Archivar crea el siguiente torneo por equipos con juegos e inscripción individual cerrados. Conserva el interruptor general y `solo_enabled`, necesarios para las salas.
- Las salas existentes conservan sus IDs, edición de referencia, estados, inscripciones, slots, resultados, pagos, credenciales y contadores. No se trasladan ni se duplican.
- `tournament_settings.ff_rooms_edition_id` fija el contexto de las salas; se inicializa con la edición actual y no puede cambiarse mediante UPDATE. Puede seguir apuntando a una edición archivada: es una referencia interna estable, no el estado del torneo de las salas.
- `ff_rooms_registration_deadline` conserva el plazo actual de las salas. El plazo de la siguiente edición afecta solo al torneo por equipos. Ambos plazos se editan por separado en Configuración.
- Las funciones de salas conservan sus firmas. Su parámetro `edition_id` ahora recibe `ff_rooms_edition_id`. Panel y frontend público se adaptan con compatibilidad previa a la migración.
- Las vistas públicas de salas conservan las mismas columnas y permisos; solo cambia el contexto que filtran. No se añaden teléfonos ni credenciales.
- La protección de escritura del torneo finalizado sigue vigente. No se desactiva RLS ni la exigencia de WHERE.

## Despliegue

Desplegar panel y frontend público actualizados (ambos aceptan la configuración anterior), aplicar 047 y recargar ambos. El panel mantiene deshabilitado Archivar hasta detectar `archive_scope: teams` en `current_edition_lifecycle()`. Después revisar el archivo antes de confirmarlo con el nombre exacto.

## Validación local

PGlite ejecuta primero las pruebas de los contratos anteriores hasta 046 y luego aplica 047. La nueva prueba archiva con las cuatro modalidades abiertas y participantes pendientes, verifica rollback ante fallo, conserva datos y vistas públicas, completa inscripciones/aprobaciones/resultados/pagos después del archivo y repite la rotación. También se repiten pruebas de pagos y finalización del torneo por equipos después de 047. No se conecta con producción.
