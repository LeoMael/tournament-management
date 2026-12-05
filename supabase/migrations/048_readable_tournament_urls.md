# URLs públicas del historial

Ejecutar `048_readable_tournament_urls.sql` una vez, después de la 047, en el mismo proyecto Supabase. Esta migración se entrega pendiente: las pruebas locales usan una base aislada en memoria.

- `public_slug` es el nombre legible y estable de la URL. Se genera a partir del nombre inicial de la edición. Los nombres repetidos reciben un sufijo con su ID para evitar colisiones.
- `id` y `slug` anteriores se conservan. Cambiar el título después no cambia ninguno de los enlaces.
- `public_tournament_editions` conserva sus campos y añade `public_slug` al final.
- `public_tournament_detail(p_slug text)` acepta el `slug` anterior o el nuevo `public_slug`, comprobando en ambos casos que la edición esté archivada y publicada.
- No se modifican archivos históricos, equipos, resultados, pagos, salas ni credenciales.

La web usa `/resultados`, `/historial` y `/historial/:public_slug`. Los enlaces `/llaves`, `/torneos` y `/torneos/:slug` siguen funcionando. Antes de aplicar SQL, la web utiliza el slug anterior como alternativa; después empieza a enlazar el nombre legible. El panel conserva sus rutas administrativas.

Comprobación de solo lectura después de ejecutar:

```sql
select name, slug, public_slug
from public.public_tournament_editions;
```

Abrir el enlace anterior y el nuevo de una misma edición: deben mostrar los mismos resultados y terminar en su nueva dirección. En Vercel se conserva el fallback existente a `index.html` para poder recargar ambas rutas.
