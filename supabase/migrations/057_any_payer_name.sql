-- El nombre de quien hizo el Yape en la inscripción de equipos acepta cualquier nombre, aunque tenga una o dos letras.
-- No modifica equipos ya inscritos, pagos, fechas ni cupos.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='056') then raise exception 'Se requiere 056'; end if;
  if exists(select 1 from public.schema_migrations where version='057') then raise exception '057 ya fue aplicada'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

do $$
declare
  target constant regprocedure:='public.submit_registration_before_editions(jsonb)'::regprocedure;
  old_text constant text:='char_length(v_captain) < 3 or';
  definition text:=pg_get_functiondef(target);
begin
  if (length(definition)-length(replace(definition,old_text,'')))/length(old_text)<>1 then
    raise exception 'No se reconoce la versión esperada de %. No se aplicó ningún cambio.',target;
  end if;
  execute replace(definition,old_text,'char_length(v_captain) < 1 or');
end $$;

alter table public.registrations drop constraint registrations_captain_name_check;
alter table public.registrations add constraint registrations_captain_name_check check(char_length(captain_name) between 1 and 80);

insert into public.schema_migrations(version,description) values('057','Cualquier nombre de quien hizo el Yape');
notify pgrst,'reload schema';
commit;
