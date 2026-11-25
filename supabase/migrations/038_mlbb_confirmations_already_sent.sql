-- Inicialización solicitada por la organización: ya confirmó a los equipos MLBB aprobados.
-- Ejecutar una sola vez, antes de aprobar nuevos equipos aún sin mensaje.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='037') then raise exception 'Se requiere 037'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- No acredita un clic recuperado: registra la confirmación manual de la organización.
-- Conserva contadores positivos, Free Fire, pendientes e inscripciones de otras ediciones.
update public.registrations set ff_confirmation_click_count=1
where edition_id=public.current_edition_id() and game_key='mlbb'
  and status='approved' and ff_confirmation_click_count=0;

insert into public.schema_migrations(version,description)
values('038','Inicializar MLBB aprobados con 1 por mensajes anteriores confirmados por la organización');
commit;
