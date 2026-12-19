-- Cada juego tiene su propia fecha límite de inscripción (equipos y «Busco equipo»).
-- Al inicio copia en ambos juegos la fecha compartida actual. No abre ni cierra ningún juego.
-- Las salas de Free Fire siguen usando su propia fecha.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='055') then raise exception 'Se requiere 055'; end if;
  if exists(select 1 from public.schema_migrations where version='056') then raise exception '056 ya fue aplicada'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- Se llena con un valor por defecto, sin UPDATE, para no chocar con la protección de ediciones finalizadas.
do $$
declare v_deadline timestamptz;
begin
  select registration_deadline into v_deadline from public.tournament_settings where id=1;
  if v_deadline is null then raise exception 'Falta la fecha límite actual en la configuración del torneo'; end if;
  execute format('alter table public.games add column registration_deadline timestamptz not null default %L::timestamptz',v_deadline);
end $$;
alter table public.games alter column registration_deadline drop default;
comment on column public.games.registration_deadline is 'Fecha límite de inscripción de equipos e individuales de este juego.';
grant select(key,registration_deadline) on public.games to anon,authenticated;

create function public.guard_game_registration_deadline() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.registration_deadline is distinct from old.registration_deadline and not is_admin() then
    raise exception 'Solo un administrador puede cambiar la fecha límite de inscripción' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_game_registration_deadline() from public,anon,authenticated;
create trigger guard_game_registration_deadline before update of registration_deadline on public.games
  for each row execute function public.guard_game_registration_deadline();

create function pg_temp.patch_game_deadline(target regprocedure,old_text text,new_text text)
returns void language plpgsql as $$
declare definition text; matches int;
begin
  definition:=pg_get_functiondef(target);
  matches:=(length(definition)-length(replace(definition,old_text,''))) / length(old_text);
  if matches<>1 then
    raise exception 'No se reconoce la versión esperada de %. No se aplicó ningún cambio.',target;
  end if;
  execute replace(definition,old_text,new_text);
end $$;

-- Inscripción de equipos: la fecha se compara con la del juego elegido.
select pg_temp.patch_game_deadline('public.submit_registration_before_editions(jsonb)'::regprocedure,
  'not v_settings.registration_open or now() > v_settings.registration_deadline',
  'not v_settings.registration_open');
select pg_temp.patch_game_deadline('public.submit_registration_before_editions(jsonb)'::regprocedure,
  'if not found or not v_game.is_open then',
  'if not found or not v_game.is_open or now() > v_game.registration_deadline then');

-- Inscripción individual («Busco equipo»).
select pg_temp.patch_game_deadline('public.submit_individual_registration_before_editions(jsonb)'::regprocedure,
  'now()>v_settings.registration_deadline',
  'now()>v_game.registration_deadline');

-- Al archivar la edición, la siguiente empieza con la nueva fecha en ambos juegos.
select pg_temp.patch_game_deadline('public.close_tournament_edition(uuid,text,text,timestamptz)'::regprocedure,
  'update games set is_open=false,live=false,updated_at=now() where key in(''ff'',''mlbb'');',
  'update games set is_open=false,live=false,registration_deadline=p_next_deadline,updated_at=now() where key in(''ff'',''mlbb'');');

insert into public.schema_migrations(version,description) values('056','Fecha límite de inscripción por juego');
notify pgrst,'reload schema';
commit;
