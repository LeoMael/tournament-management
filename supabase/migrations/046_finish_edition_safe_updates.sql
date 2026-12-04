-- Compatibilidad con la protección que exige WHERE en UPDATE.
-- Corrige la función; no finaliza el torneo ni modifica datos de salas o pagos.
begin;
do $$ declare definition text; patched text; begin
  if not exists(select 1 from public.schema_migrations where version='045') then raise exception 'Se requiere 045'; end if;
  perform pg_advisory_xact_lock(724091);
  definition:=pg_get_functiondef('public.finish_tournament_edition(uuid,text)'::regprocedure);
  patched:=replace(definition,
    'update games set is_open=false,live=false,updated_at=now();',
    'update games set is_open=false,live=false,updated_at=now() where key in (''ff'',''mlbb'');');
  if patched=definition then raise exception 'No se encontró la actualización esperada de juegos'; end if;
  definition:=patched;
  patched:=replace(definition,
    'update individual_settings set is_open=false;',
    'update individual_settings set is_open=false where game_key in (''ff'',''mlbb'');');
  if patched=definition then raise exception 'No se encontró la actualización esperada de inscripciones individuales'; end if;
  execute patched;
end $$;
insert into public.schema_migrations(version,description) values('046','Finalización de equipos con filtros WHERE explícitos, compatible con actualizaciones seguras');
notify pgrst,'reload schema';
commit;
