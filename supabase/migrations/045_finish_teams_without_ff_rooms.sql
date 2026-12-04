-- Corrige el alcance de finalizar: solo torneo por equipos FF/MLBB.
-- No finaliza, cancela, elimina ni modifica ninguna sala existente.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='044') then raise exception 'Se requiere 044'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

comment on column public.tournament_editions.finished_at is 'Finalización del torneo por equipos FF/MLBB. Las salas Solo/Dúo continúan en la edición actual; el archivo completo es posterior.';

create or replace function public.current_edition_lifecycle() returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('id',id,'name',name,'finished_at',finished_at,'finish_scope','teams')
  from tournament_editions where id=current_edition_id()
$$;

create or replace function public.edition_finish_preview() returns jsonb
language plpgsql security definer set search_path=public as $$
declare result jsonb; game text; context jsonb; pending jsonb; e uuid;
begin
  if not is_admin() then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  e:=current_edition_id();
  pending:=jsonb_build_object(
    'Inscripciones de equipos sin revisar',(select count(*) from registrations where edition_id=e and status='pending'),
    'Inscripciones individuales sin resolver',(select count(*) from individual_registrations where edition_id=e and status not in('registered','rejected','refunded')),
    'Grupos individuales provisionales',(select count(*) from individual_groups where edition_id=e and status='draft'),
    'Partidos pendientes',(select count(*) from matches where edition_id=e and status<>'completed'),
    'Premios de equipos pendientes',(select count(*) from team_prize_payments where edition_id=e and amount>0 and paid_at is null),
    'Entregas de equipos pendientes',(select count(*) from team_prize_payments where edition_id=e and item_text<>'' and delivered_at is null)
  );
  foreach game in array array['ff','mlbb'] loop
    if exists(select 1 from registrations where edition_id=e and game_key=game and status='approved') then
      context:=team_prize_context(e,game);
      if context->>'blocker' is not null then pending:=pending||jsonb_build_object(upper(game)||': '||(context->>'blocker'),1); end if;
      if not exists(select 1 from team_prize_settlements where edition_id=e and game_key=game) then
        pending:=pending||jsonb_build_object(upper(game)||': premios por confirmar',1);
      end if;
    end if;
  end loop;
  result:=jsonb_build_object('edition_id',e,'counts',jsonb_build_object(
    'equipos',(select count(*) from registrations where edition_id=e),
    'jugadores',(select count(*) from players where edition_id=e),
    'individuales',(select count(*) from individual_registrations where edition_id=e),
    'fases',(select count(*) from stages where edition_id=e),
    'partidos',(select count(*) from matches where edition_id=e)
  ));
  return result||jsonb_build_object('blockers',pending);
end $$;

create or replace function public.finish_tournament_edition(p_edition_id uuid,p_confirmation text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare e tournament_editions%rowtype; preview jsonb;
begin
  if not is_admin() then raise exception 'Acceso exclusivo para administradores' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select * into e from tournament_editions where id=p_edition_id for update;
  if not found or e.status<>'active' then raise exception 'Edición no disponible para finalizar'; end if;
  if p_confirmation is distinct from e.name then raise exception 'Escribe el nombre exacto de la edición'; end if;
  if e.finished_at is not null then return jsonb_build_object('id',e.id,'finished_at',e.finished_at,'already_finished',true); end if;
  preview:=edition_finish_preview();
  if exists(select 1 from jsonb_each_text(preview->'blockers') where value::integer>0) then
    raise exception 'Resuelve los pendientes del torneo por equipos antes de finalizar' using detail=(preview->'blockers')::text;
  end if;
  -- El interruptor general y solo_enabled siguen controlando las salas aparte.
  -- Los juegos y la inscripción individual pertenecen al torneo por equipos.
  update games set is_open=false,live=false,updated_at=now();
  update individual_settings set is_open=false;
  update tournament_editions set finished_at=now() where id=e.id returning * into e;
  return jsonb_build_object('id',e.id,'finished_at',e.finished_at);
end $$;

create or replace function public.edition_write_guard() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  perform pg_advisory_xact_lock_shared(724091);
  if exists(select 1 from tournament_editions where id=current_edition_id() and status='active' and finished_at is not null)
    and tg_table_name not in('tournament_settings','solo_rooms','solo_registrations','solo_results','solo_payments','solo_room_access',
      'duo_rooms','duo_room_prizes','solo_top_rooms','solo_top_room_prizes','ff_room_registrations','ff_room_results','ff_room_payments','ff_room_access') then
    raise exception 'El torneo por equipos está finalizado y se conserva para consulta.';
  end if;
  -- Verificaciones originales de identidad y cambio de edición, incluidas salas.
  if tg_level='ROW' then
    if tg_op<>'DELETE' then
      if new.edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
      if tg_op='UPDATE' and new.edition_id is distinct from old.edition_id then
        if tg_table_name<>'tournament_settings' or not is_admin() or
          not exists(select 1 from tournament_editions where id=old.edition_id and status='archived') then
          raise exception 'No se puede cambiar la edición del registro';
        end if;
      end if;
      return new;
    end if;
    return old;
  end if;
  return null;
end $$;

-- CREATE OR REPLACE conserva permisos existentes; se reiteran los contratos.
revoke all on function public.current_edition_lifecycle(),public.edition_finish_preview(),public.finish_tournament_edition(uuid,text),public.edition_write_guard() from public,anon,authenticated;
grant execute on function public.current_edition_lifecycle() to anon,authenticated;
grant execute on function public.edition_finish_preview(),public.finish_tournament_edition(uuid,text) to authenticated;
insert into public.schema_migrations(version,description) values('045','Finalizar solo torneo por equipos FF/MLBB, conservando salas FF independientes');
notify pgrst,'reload schema';
commit;
