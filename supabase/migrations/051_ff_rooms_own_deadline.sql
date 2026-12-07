-- Cada sala utiliza su propio closes_at. No modifica fechas ni datos existentes.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='050') then raise exception 'Se requiere 050'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- Sustituciones verificadas sobre las funciones vigentes: conserva firmas,
-- permisos, bloqueos, idempotencia, validación de comprobantes y demás controles.
create function pg_temp.patch_room_deadline(target regprocedure,old_text text,new_text text)
returns void language plpgsql as $$
declare definition text;
begin
  definition:=pg_get_functiondef(target);
  if (length(definition)-length(replace(definition,old_text,''))) / length(old_text) <> 1 then
    raise exception 'No se reconoce la validación de plazo en %. No se aplicó ningún cambio.',target;
  end if;
  execute replace(definition,old_text,new_text);
end $$;

select pg_temp.patch_room_deadline('public.manage_solo(text,jsonb)',
  'solo_enabled and registration_open and ff_rooms_registration_deadline>=r.closes_at',
  'solo_enabled and registration_open');
select pg_temp.patch_room_deadline('public.manage_solo(text,jsonb)',
  'Habilita Solo y las inscripciones generales; el cierre debe estar dentro del plazo general',
  'Habilita Solo por kills y Booyah y el interruptor general de inscripciones');
select pg_temp.patch_room_deadline('public.set_solo_room_paused(uuid,uuid,boolean)',
  'solo_enabled and registration_open and ff_rooms_registration_deadline>=r.closes_at',
  'solo_enabled and registration_open');
select pg_temp.patch_room_deadline('public.set_solo_room_paused(uuid,uuid,boolean)',
  'Habilita Solo y las inscripciones generales; el cierre debe estar dentro del plazo general',
  'Habilita Solo por kills y Booyah y el interruptor general de inscripciones');
select pg_temp.patch_room_deadline('public.submit_solo_registration(jsonb)',
  'not s.solo_enabled or not s.registration_open or now()>s.ff_rooms_registration_deadline',
  'not s.solo_enabled or not s.registration_open');
select pg_temp.patch_room_deadline('public.update_solo_room_schedule(uuid,uuid,timestamptz,timestamptz)',
  $old$  select ff_rooms_registration_deadline into deadline from tournament_settings where id=1;
  if deadline is null or p_closes_at>deadline then
    raise exception 'El cierre supera el plazo general del torneo. Amplíalo primero en Configuración.';
  end if;
$old$,
  '');

-- La apertura/edición moderna se delega en esta implementación desde las RPC
-- posteriores de resultados y eliminación. No se reemplazan esos envoltorios.
select pg_temp.patch_room_deadline('public.submit_ff_room_registration(jsonb)',
  'registration_open and ff_rooms_registration_deadline>now()',
  'registration_open');
select pg_temp.patch_room_deadline('public.manage_ff_room_before_results(text,jsonb)',
  'and ff_rooms_registration_deadline>=(room_data->>''closes_at'')::timestamptz and',
  'and');
select pg_temp.patch_room_deadline('public.manage_ff_room_before_results(text,jsonb)',
  'closes<=now() or closes>scheduled or not exists(select 1 from tournament_settings where id=1 and ff_rooms_registration_deadline>=closes)',
  'closes<=now() or closes>scheduled');
select pg_temp.patch_room_deadline('public.manage_ff_room_before_results(text,jsonb)',
  'Revisa el cierre futuro, la partida y el plazo general',
  'El cierre debe ser futuro y no posterior a la partida');

-- Compatibilidad: el campo antiguo queda almacenado pero deja de gobernar salas.
-- No se toca registration_deadline, utilizado por equipos e individuales.
comment on column public.tournament_settings.ff_rooms_registration_deadline is
  'Campo legado sin efecto desde 051. Cada sala utiliza su propio closes_at.';
insert into public.schema_migrations(version,description)
values('051','Salas Free Fire con cierre propio, sin plazo general adicional');
notify pgrst,'reload schema';
commit;
