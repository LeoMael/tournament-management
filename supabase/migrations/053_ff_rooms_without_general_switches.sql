-- Las salas Free Fire dependen solo de su propio estado (abrir, pausar, cierre).
-- Se retiran del panel el interruptor general y «Habilitar Solo por kills».
-- No modifica salas, inscripciones, pagos, resultados ni funciones de equipos.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='052') then raise exception 'Se requiere 052'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- Sustituciones verificadas sobre las funciones vigentes: conserva firmas,
-- permisos, bloqueos, idempotencia, cupos, cierres y demás controles.
-- Acepta saltos de línea LF o CRLF (según cómo se ejecutó cada migración),
-- pero exige una única coincidencia exacta; si no, no se aplica ningún cambio.
create function pg_temp.patch_room_switches(target regprocedure,old_text text,new_text text)
returns void language plpgsql as $$
declare definition text; chosen text; replacement text; matches int:=0;
  lf_old text:=replace(old_text,E'\r\n',E'\n'); crlf_old text:=replace(replace(old_text,E'\r\n',E'\n'),E'\n',E'\r\n');
begin
  definition:=pg_get_functiondef(target);
  if position(lf_old in definition)>0 then
    matches:=matches+(length(definition)-length(replace(definition,lf_old,''))) / length(lf_old);
    chosen:=lf_old; replacement:=replace(new_text,E'\r\n',E'\n');
  end if;
  if crlf_old<>lf_old and position(crlf_old in definition)>0 then
    matches:=matches+(length(definition)-length(replace(definition,crlf_old,''))) / length(crlf_old);
    chosen:=crlf_old; replacement:=replace(replace(new_text,E'\r\n',E'\n'),E'\n',E'\r\n');
  end if;
  if matches<>1 then
    raise exception 'No se reconoce el interruptor en %. No se aplicó ningún cambio.',target;
  end if;
  execute replace(definition,chosen,replacement);
end $$;

-- Solo por kills: abrir un borrador.
select pg_temp.patch_room_switches('public.manage_solo(text,jsonb)',
$old$    if not exists(select 1 from tournament_settings where solo_enabled and registration_open) then raise exception 'Habilita Solo por kills y Booyah y el interruptor general de inscripciones'; end if;
$old$,
'');

-- Solo por kills: reanudar una sala pausada (el cierre propio sigue validándose).
select pg_temp.patch_room_switches('public.set_solo_room_paused(uuid,uuid,boolean)',
$old$    if not exists(select 1 from tournament_settings where id=1 and solo_enabled and registration_open) then
      raise exception 'Habilita Solo por kills y Booyah y el interruptor general de inscripciones';
    end if;
$old$,
'');

-- Solo por kills: inscripción pública (estado, cierre y cupos de la sala siguen validándose).
select pg_temp.patch_room_switches('public.submit_solo_registration(jsonb)',
$old$  if not s.solo_enabled or not s.registration_open then raise exception 'Las inscripciones Solo están cerradas'; end if;
$old$,
'');

-- Solo Top y Dúo: inscripción pública.
select pg_temp.patch_room_switches('public.submit_ff_room_registration(jsonb)',
$old$  if not exists(select 1 from tournament_settings where id=1 and registration_open) then
    raise exception 'Las inscripciones generales están cerradas';
  end if;
$old$,
'');

-- Solo Top y Dúo: abrir o reanudar. Se conserva exactamente la exigencia de un cierre futuro.
select pg_temp.patch_room_switches('public.manage_ff_room_before_results(text,jsonb)',
$old$    if not paused and not exists(select 1 from tournament_settings where id=1 and registration_open
      and (room_data->>'closes_at')::timestamptz>now()) then
      raise exception 'Revisa el cierre y habilita las inscripciones generales';
$old$,
$new$    if not paused and not coalesce((room_data->>'closes_at')::timestamptz>now(),false) then
      raise exception 'Revisa la fecha de cierre de la sala';
$new$);

-- Compatibilidad: los campos quedan almacenados y activados, sin interruptor en el panel.
-- Equipos e individuales siguen controlados por el interruptor de cada juego y su fecha límite.
update public.tournament_settings set registration_open=true,solo_enabled=true where id=1;
comment on column public.tournament_settings.registration_open is
  'Campo legado: siempre activado desde 053. Equipos se controlan por juego; cada sala Free Fire por su propio estado.';
comment on column public.tournament_settings.solo_enabled is
  'Campo legado sin efecto desde 053. Cada sala Solo por kills se controla por su propio estado.';

insert into public.schema_migrations(version,description)
values('053','Salas Free Fire sin interruptor general ni interruptor Solo; cada sala se controla por su propio estado');
notify pgrst,'reload schema';
commit;
