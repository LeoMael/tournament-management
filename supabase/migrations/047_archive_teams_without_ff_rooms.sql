-- Archivar únicamente el torneo por equipos. No mueve ni elimina salas Solo/Dúo.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='046') then raise exception 'Se requiere 046'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- Referencia estable: conserva los UUID y todas las relaciones actuales de las salas.
alter table public.tournament_settings
  add column ff_rooms_edition_id uuid references public.tournament_editions(id),
  add column ff_rooms_registration_deadline timestamptz;
update public.tournament_settings set ff_rooms_edition_id=edition_id,
  ff_rooms_registration_deadline=registration_deadline where id=1;
alter table public.tournament_settings alter column ff_rooms_edition_id set not null,
  alter column ff_rooms_registration_deadline set not null;

create function public.current_ff_rooms_edition_id() returns uuid
language sql stable security definer set search_path=public as $$
  select ff_rooms_edition_id from tournament_settings where id=1
$$;
revoke all on function public.current_ff_rooms_edition_id() from public,anon,authenticated;
grant execute on function public.current_ff_rooms_edition_id() to anon,authenticated;

create function public.guard_ff_rooms_context() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.ff_rooms_edition_id is distinct from old.ff_rooms_edition_id then
    raise exception 'La referencia de salas FF es independiente y no puede cambiarse';
  end if;
  return new;
end $$;
revoke all on function public.guard_ff_rooms_context() from public,anon,authenticated;
create trigger ff_rooms_context before update on public.tournament_settings
for each row execute function public.guard_ff_rooms_context();

-- Modifica solo la selección de contexto/plazo de las funciones de salas existentes.
-- Se conservan firmas, permisos y validaciones de estado, cupos, importes y roles.
do $$ declare f record; definition text; patched text; t text; policy_row record; expression text; begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prokind='f'
      and p.proname ~ '(solo|duo|ff_room)'
      and p.proname not in('current_ff_rooms_edition_id','guard_ff_rooms_context') loop
    definition:=pg_get_functiondef(f.oid);
    patched:=replace(definition,'current_edition_id()', 'current_ff_rooms_edition_id()');
    patched:=replace(patched,'s.edition_id','s.ff_rooms_edition_id');
    patched:=replace(patched,'registration_deadline','ff_rooms_registration_deadline');
    if patched<>definition then execute patched; end if;
  end loop;
  foreach t in array array['solo_rooms','solo_registrations','solo_results','solo_payments',
    'duo_rooms','solo_top_rooms','ff_room_registrations'] loop
    execute format('alter table public.%I alter column edition_id set default public.current_ff_rooms_edition_id()',t);
  end loop;
  for policy_row in select pol.polname,c.relname,pg_get_expr(pol.polqual,pol.polrelid) as qual
    from pg_policy pol join pg_class c on c.oid=pol.polrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname=any(array['solo_rooms','solo_registrations','solo_results','solo_payments','solo_room_access',
      'duo_rooms','duo_room_prizes','solo_top_rooms','solo_top_room_prizes','ff_room_registrations','ff_room_results','ff_room_payments','ff_room_access'])
      and pol.polqual is not null loop
    expression:=replace(policy_row.qual,'current_edition_id()','current_ff_rooms_edition_id()');
    if expression<>policy_row.qual then execute format('alter policy %I on public.%I using (%s)',policy_row.polname,policy_row.relname,expression); end if;
  end loop;
  foreach t in array array['public_solo_rooms','public_solo_results','public_ff_rooms','public_ff_room_prizes','public_ff_room_results'] loop
    definition:=pg_get_viewdef(('public.'||t)::regclass,true);
    patched:=replace(definition,'current_edition_id()','current_ff_rooms_edition_id()');
    if patched<>definition then execute format('create or replace view public.%I as %s',t,patched); end if;
  end loop;
end $$;

create or replace function public.edition_close_preview() returns jsonb
language sql security definer set search_path=public as $$ select public.edition_finish_preview() $$;

create or replace function public.edition_write_guard() returns trigger
language plpgsql security definer set search_path=public as $$
declare expected_edition uuid;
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
      expected_edition:=case when tg_table_name=any(array['solo_rooms','solo_registrations','solo_results','solo_payments','duo_rooms','duo_room_prizes','solo_top_rooms','solo_top_room_prizes','ff_room_registrations','ff_room_results','ff_room_payments','ff_room_access']) then current_ff_rooms_edition_id() else current_edition_id() end;
      if new.edition_id is distinct from expected_edition then raise exception 'La edición cambió. Actualiza la página.'; end if;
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

create or replace function public.close_tournament_edition(p_edition_id uuid,p_confirmation text,p_next_name text,p_next_deadline timestamptz)
returns jsonb language plpgsql security definer set search_path=public as $$
declare e tournament_editions%rowtype; next_id uuid; preview jsonb; t text; public_data jsonb:='{}'; rows_json jsonb;
begin
  if not is_admin() then raise exception 'Acceso exclusivo para administradores' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(724091);
  select * into e from tournament_editions where id=p_edition_id for update;
  if not found then raise exception 'Edición no encontrada'; end if;
  if e.status='archived' then return jsonb_build_object('archived_id',e.id,'already_archived',true,'active_id',current_edition_id()); end if;
  if e.id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  if p_confirmation is distinct from e.name then raise exception 'Escribe el nombre exacto de la edición'; end if;
  if coalesce(char_length(btrim(p_next_name)),0) not between 3 and 120 or p_next_deadline is null or p_next_deadline<=now() then raise exception 'Define el nombre y un cierre futuro para la siguiente edición'; end if;
  preview:=edition_close_preview();
  if exists(select 1 from jsonb_each_text(preview->'blockers') where value::integer>0) then raise exception 'Resuelve los pendientes antes de cerrar la edición' using detail=(preview->'blockers')::text; end if;
  update tournament_editions set status='closing' where id=e.id;

  foreach t in array array['tournament_settings','games','prizes','game_prize_pools','individual_settings','rules_sections','participation_steps','registrations','players','stages','groups','group_teams','matches','match_results','schedule_events','individual_registrations','individual_groups','individual_draws','team_prize_settlements','team_prize_payments'] loop
    if t in ('tournament_settings','games','prizes','game_prize_pools','individual_settings','rules_sections','participation_steps') then
      execute format('insert into tournament_archive_records(edition_id,source,data) select $1,%L,to_jsonb(x) from public.%I x',t,t) using e.id;
    else
      execute format('insert into tournament_archive_records(edition_id,source,data) select $1,%L,to_jsonb(x) from public.%I x where edition_id=$1',t,t) using e.id;
    end if;
  end loop;
  -- Proyección congelada, construida exclusivamente desde vistas públicas y campos explícitos.
  foreach t in array array['public_teams','public_team_players','public_stages','public_groups','public_group_teams','public_matches','public_match_results'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)),''[]''::jsonb) from public.%I x',t) into rows_json;
    public_data:=public_data||jsonb_build_object(t,rows_json);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(p)),'[]') into rows_json from prizes p where game_key is not null and is_announced;
  public_data:=public_data||jsonb_build_object('prizes',rows_json);
  select coalesce(jsonb_agg(to_jsonb(p)),'[]') into rows_json from game_prize_pools p where is_announced;
  public_data:=public_data||jsonb_build_object('prize_pools',rows_json);
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'starts_at',starts_at)),'[]') into rows_json from schedule_events;
  public_data:=public_data||jsonb_build_object('events',rows_json);
  insert into tournament_archive_public values(e.id,public_data);

  insert into tournament_archive_assets(edition_id,bucket,path)
    select distinct e.id,case when a.key='logo_path' then 'team-logos' when a.key in ('receipt_path','refund_receipt_path') then 'receipts' else 'public-assets' end,a.value
    from tournament_archive_records r cross join lateral jsonb_each_text(r.data) a
    where r.edition_id=e.id and a.key in ('logo_path','receipt_path','refund_receipt_path','rules_pdf_path','music_path','yape_qr_path') and nullif(a.value,'') is not null
    on conflict do nothing;
  if e.cover_path is not null then insert into tournament_archive_assets values(e.id,'public-assets',e.cover_path) on conflict do nothing; end if;

  delete from team_prize_payments where edition_id=e.id;
  delete from team_prize_settlements where edition_id=e.id;
  delete from match_results where edition_id=e.id; delete from matches where edition_id=e.id; delete from group_teams where edition_id=e.id; delete from groups where edition_id=e.id; delete from stages where edition_id=e.id; delete from schedule_events where edition_id=e.id;
  -- Romper las referencias circulares antes de eliminar grupos y equipos finalizados.
  update individual_groups set captain_id=null,registration_id=null where edition_id=e.id;
  update individual_registrations set group_id=null where edition_id=e.id;
  update registrations set individual_group_id=null where edition_id=e.id;
  delete from players where edition_id=e.id; delete from registrations where edition_id=e.id; delete from individual_registrations where edition_id=e.id; delete from individual_groups where edition_id=e.id; delete from individual_draws where edition_id=e.id;
  update tournament_editions set status='archived',closed_at=coalesce(finished_at,now()),is_published=false where id=e.id;
  insert into tournament_editions(name) values(btrim(p_next_name)) returning id into next_id;
  update tournament_settings set edition_id=next_id,registration_deadline=p_next_deadline,updated_at=now() where id=1;
  update games set is_open=false,live=false,updated_at=now() where key in('ff','mlbb');
  update individual_settings set is_open=false where game_key in('ff','mlbb');
  update prizes set amount=0,reward_text='',is_announced=false,updated_at=now() where game_key in('ff','mlbb');
  update game_prize_pools set amount=0,is_announced=false,updated_at=now() where game_key in('ff','mlbb');
  insert into audit_log(actor,actor_email,table_name,op,row_key,old_data,new_data)
    values(auth.uid(),(select email from admins where user_id=auth.uid()),'tournament_editions','UPDATE',e.id::text,to_jsonb(e),jsonb_build_object('archived',true,'next_id',next_id,'counts',preview->'counts'));
  return jsonb_build_object('archived_id',e.id,'active_id',next_id);
end $$;


create or replace function public.current_edition_lifecycle() returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('id',id,'name',name,'finished_at',finished_at,'finish_scope','teams','archive_scope','teams')
  from tournament_editions where id=current_edition_id()
$$;
comment on column public.tournament_settings.ff_rooms_edition_id is 'Contexto estable de Solo/Dúo; no cambia al finalizar o archivar torneos por equipos.';
comment on column public.tournament_settings.ff_rooms_registration_deadline is 'Plazo general de salas FF, independiente del plazo del torneo por equipos.';
comment on column public.tournament_editions.finished_at is 'Finalización del torneo por equipos FF/MLBB; las salas FF se gestionan por separado.';
insert into public.schema_migrations(version,description) values('047','Archivar solo equipos FF/MLBB conservando salas FF independientes y operativas');
notify pgrst,'reload schema';
commit;
