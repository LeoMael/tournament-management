# RAGNAROK Admin Panel

Panel de administración (React + Vite + Supabase) para el torneo RAGNAROK U-Series.

## Puesta en marcha
1. Sigue `supabase/README.md` (migraciones, primer admin, desactivar signups).
2. `cp .env.example .env` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (solo la anon key).
3. `npm install && npm run dev` → http://localhost:5174

## Módulos
- **Dashboard**: recaudación, cupos y estado de inscripciones.
- **Inscripciones**: revisar roster y comprobante (imagen/PDF), aprobar/rechazar, editar, exportar CSV.
- **Formato / Llaves**: grupos (round-robin), eliminación directa y Battle Royale; carga de resultados y publicación.
- **Configuración**: precios, cupos, premios, fecha de cierre y datos/QR de Yape.
- **Contenido del sitio**: PDF del reglamento por juego, secciones del reglamento, tabla de puntos y pasos de participación.
- **Equipo** (solo admin): crear usuarios, cambiar roles y contraseñas, quitar accesos. Usa la Edge Function `manage-team` (ver `supabase/README.md`).
- **Free Fire Solo**: salas con entrada, tarifa por kill y bono Booyah; revisión, resultados, ganancias y devoluciones manuales.
- **Torneos anteriores**: consulta histórica y publicación opcional. Configuración permite archivar la edición completa y preparar la siguiente.
- **Auditoría**: historial de cambios.

## Organización de carpetas
El código se agrupa por tema: todo lo de una pantalla vive junto.

- `src/app/`: armazón del panel (rutas, menú, login, permisos, tema y contextos).
- `src/features/`: una carpeta por tema.
  - `registrations/` Equipos inscritos · `ff-rooms/` Salas Free Fire · `stages/` Grupos y llaves · `standings/` Clasificación y premios
  - `schedule/` Cronograma · `live/` En vivo · `individuals/` Jugadores sin equipo · `content/` Contenido del sitio · `universities/` Universidades y carreras
  - `editions/` Torneos anteriores y cierre de edición · `settings/` Configuración · `users/` Usuarios del panel (`Team.jsx`) · `audit/` Auditoría
- `src/shared/`: piezas que usan dos o más temas (interfaz común, WhatsApp, archivos, formatos, cliente de Supabase).
- `src/styles/`: hojas de estilo globales.

Dónde va un archivo nuevo:
1. Si lo usa un solo tema, va en la carpeta de ese tema: la página en la raíz, sus piezas en `components/` y la lógica en `lib/`. Los temas con pocos archivos no necesitan subcarpetas.
2. Si lo usan varios temas pero pertenece claramente a uno, se queda en ese (por ejemplo, `bracket.js` en `stages/lib/`).
3. Solo si lo usan varios y no es de ninguno, va en `shared/`. `shared/` no importa nada de `app/` ni de `features/`.

No pongas en la misma carpeta dos archivos que solo se distingan por la mayúscula (`Schedule.jsx` y `schedule.js`): Windows los confunde al importarlos sin extensión.

## Pruebas
`npm test` ejecuta todas las pruebas de `tests/`. Las de `tests/pantallas/` abren cada pantalla con datos inventados (`tests/helpers/`), sin conectarse a Supabase ni leer `.env`; úsalas antes y después de mover o dividir código. Las marcadas `todo` señalan errores conocidos del panel: al corregirlos, quítales la marca.

## Roles
`admin` (todo), `editor` (solo Contenido) y `revisor_arbitro` (Inscripciones + Grupos y llaves). Definidos en `src/app/permissions.js` y aplicados en la base por RLS.

## Seguridad
- Solo anon key + sesión del usuario; el acceso real lo controla RLS (`is_admin()`).
- Quien inicia sesión y no está en `admins` es expulsado al instante.
- Cierre de sesión tras 30 min de inactividad; bloqueo de 1 min tras 5 intentos fallidos de login.
- CSP estricta en el build (`vite.config.js`) y cabeceras en `public/_headers`.

Para habilitar historial y Solo, aplicar las migraciones 007–009 siguiendo `supabase/migrations/007_009_tournament_modules.md`.
