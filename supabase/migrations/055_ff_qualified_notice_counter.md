# Contador de «Avisar clasificado»

Ejecutar `055_ff_qualified_notice_counter.sql` una vez después de 054, en el proyecto correcto de Supabase.

Agrega la tabla `ff_qualified_notice_clicks` y la función `count_ff_qualified_notice_click`, que suma un clic cada vez que se usa el botón «Avisar clasificado» de un equipo en una fase Free Fire creada con «Continuar fase». Solo pueden contar y ver el contador admin y revisor/árbitro, igual que en «Enviar acceso».

No modifica fases, equipos, resultados, accesos ni los demás contadores. Hasta ejecutar este SQL, el botón sigue abriendo WhatsApp normalmente y el contador muestra «—».
