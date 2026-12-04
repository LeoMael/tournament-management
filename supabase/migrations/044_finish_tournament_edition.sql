-- Finalizar conserva la edición actual; archivar sigue siendo una acción separada.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='043') then raise exception 'Se requiere 043'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

alter table public.tournament_editions add column finished_at timestamptz;
comment on column public.tournament_editions.finished_at is 'Finalización sin archivar ni crear otra edición. Mantiene current_edition_id y las vistas públicas.';

-- Estado público mínimo. No expone registros, teléfonos, pagos ni credenciales.
create function public.current_edition_lifecycle() returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('id',id,'name',name,'finished_at',finished_at)
  from tournament_editions where id=current_edition_id()
$$;
revoke all on function public.current_edition_lifecycle() from public,anon,authenticated;
grant execute on function public.current_edition_lifecycle() to anon,authenticated;

create function public.edition_finish_preview() returns jsonb
language plpgsql security definer set search_path=public as $$
declare result jsonb; game text; context jsonb; pending jsonb;
begin
  if not is_admin() then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  result:=edition_close_preview(); pending:=result->'blockers';
  foreach game in array array['ff','mlbb'] loop
    if exists(select 1 from registrations where edition_id=current_edition_id() and game_key=game and status='approved') then
      context:=team_prize_context(current_edition_id(),game);
      if context->>'blocker' is not null then
        pending:=pending||jsonb_build_object(upper(game)||': '||(context->>'blocker'),1);
      end if;
      if not exists(select 1 from team_prize_settlements where edition_id=current_edition_id() and game_key=game) then
        pending:=pending||jsonb_build_object(upper(game)||': premios por confirmar',1);
      end if;
    end if;
  end loop;
  return result||jsonb_build_object('blockers',pending);
end $$;
revoke all on function public.edition_finish_preview() from public,anon,authenticated;
grant execute on function public.edition_finish_preview() to authenticated;

create function public.finish_tournament_edition(p_edition_id uuid,p_confirmation text) returns jsonb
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
    raise exception 'Resuelve los pendientes antes de finalizar' using detail=(preview->'blockers')::text;
  end if;
  update tournament_settings set registration_open=false,solo_enabled=false,updated_at=now() where id=1;
  update games set is_open=false,live=false,updated_at=now();
  update individual_settings set is_open=false;
  update tournament_editions set finished_at=now() where id=e.id returning * into e;
  return jsonb_build_object('id',e.id,'finished_at',e.finished_at);
end $$;
revoke all on function public.finish_tournament_edition(uuid,text) from public,anon,authenticated;
grant execute on function public.finish_tournament_edition(uuid,text) to authenticated;

-- Mantiene la barrera de edición y sus verificaciones originales. Solo agrega
-- lectura exclusiva tras finalizar; el archivo usa status=closing dentro de su transacción.
do $$ declare definition text; patched text; begin
  definition:=pg_get_functiondef('public.edition_write_guard()'::regprocedure);
  patched:=replace(definition,'perform pg_advisory_xact_lock_shared(724091);',
    'perform pg_advisory_xact_lock_shared(724091);
  if exists(select 1 from public.tournament_editions where id=public.current_edition_id() and status=''active'' and finished_at is not null) then
    raise exception ''La edición está finalizada y se conserva para consulta.'';
  end if;');
  if patched=definition then raise exception 'No se pudo integrar la protección de edición finalizada'; end if;
  execute patched;
  definition:=pg_get_functiondef('public.close_tournament_edition(uuid,text,text,timestamptz)'::regprocedure);
  patched:=replace(definition,'status=''archived'',closed_at=now()', 'status=''archived'',closed_at=coalesce(finished_at,now())');
  if patched=definition then raise exception 'No se pudo conservar la fecha de finalización en el archivo'; end if;
  execute patched;
end $$;

-- Estas tablas privadas se añadieron después de la barrera original.
do $$ declare t text; begin
  foreach t in array array['team_prize_settlements','team_prize_payments','solo_room_access','ff_squad_room_access','ff_squad_access_clicks','team_assignment_clicks','mlbb_match_access','mlbb_access_clicks'] loop
    execute format('create trigger edition_finished_readonly before insert or update or delete on public.%I for each statement execute function public.edition_write_guard()',t);
  end loop;
end $$;

insert into public.schema_migrations(version,description) values('044','Finalizar la edición conservando resultados y pagos sin archivar ni crear otra');
notify pgrst,'reload schema';
commit;
