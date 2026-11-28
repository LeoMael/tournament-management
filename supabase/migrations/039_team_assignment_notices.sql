-- Vincula avisos de grupo/bloque al cronograma sin modificar partidas ni accesos.
-- Requiere 037. La 038 era una inicialización opcional y NO es necesaria.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='037') then raise exception 'Se requiere 037'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

create table public.team_assignment_links (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null default public.current_edition_id() references public.tournament_editions(id),
  stage_id uuid not null references public.stages(id) on delete cascade,
  room_no integer check(room_no between 1 and 100),
  match_id uuid unique references public.matches(id) on delete cascade,
  event_id uuid not null references public.schedule_events(id) on delete cascade,
  version uuid not null default gen_random_uuid(),
  check ((room_no is not null) <> (match_id is not null)),
  unique(stage_id,room_no)
);
create index on public.team_assignment_links(event_id);
create table public.team_assignment_clicks (
  link_id uuid not null references public.team_assignment_links(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete cascade,
  context_hash text not null,
  click_count integer not null default 0 check(click_count>=0),
  primary key(link_id,registration_id,context_hash)
);
alter table public.team_assignment_links enable row level security;
alter table public.team_assignment_clicks enable row level security;
revoke all on public.team_assignment_links,public.team_assignment_clicks from public,anon,authenticated;
grant select on public.team_assignment_links,public.team_assignment_clicks to authenticated;
create policy staff_read on public.team_assignment_links for select to authenticated using(
  public.has_role(array['admin','revisor_arbitro']) and edition_id=public.current_edition_id());
create policy staff_read on public.team_assignment_clicks for select to authenticated using(
  public.has_role(array['admin','revisor_arbitro']) and exists(select 1 from public.team_assignment_links l where l.id=link_id and l.edition_id=public.current_edition_id()));
create trigger edition_barrier before insert or update or delete on public.team_assignment_links for each statement execute function public.edition_write_guard();
create trigger edition_row before insert or update on public.team_assignment_links for each row execute function public.edition_write_guard();
create trigger audit_assignment_links after insert or update or delete on public.team_assignment_links for each row execute function public.audit_trigger();

create function public.save_team_assignment_link(p_edition_id uuid,p_stage_id uuid,p_room_no integer,p_match_id uuid,p_event_id uuid,p_expected_version uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s stages%rowtype; m matches%rowtype; e schedule_events%rowtype; l team_assignment_links%rowtype;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select * into s from stages where id=p_stage_id and edition_id=p_edition_id for update;
  if not found then raise exception 'Fase no encontrada en esta edición'; end if;
  if s.game_key='ff' and s.type='battle_royale' then
    if p_match_id is not null or p_room_no is null or p_room_no not between 1 and least(coalesce((s.config->>'rooms')::integer,1),100) then raise exception 'Sala no válida'; end if;
  elsif s.game_key='mlbb' and s.type in('groups','single_elim') then
    select * into m from matches where id=p_match_id and stage_id=s.id and edition_id=p_edition_id for update;
    if not found or p_room_no is not null or m.team_a is null or m.team_b is null or m.status='completed' then raise exception 'Define un enfrentamiento pendiente con ambos equipos'; end if;
  else raise exception 'Modalidad no compatible con este aviso'; end if;
  select * into l from team_assignment_links where stage_id=s.id
    and ((p_room_no is not null and room_no=p_room_no) or (p_match_id is not null and match_id=p_match_id)) for update;
  if l.version is distinct from p_expected_version then raise exception 'Otro organizador cambió el vínculo. Actualiza antes de guardar.'; end if;
  if p_event_id is null then
    delete from team_assignment_links where id=l.id;
    return 'null'::jsonb;
  end if;
  select * into e from schedule_events where id=p_event_id and edition_id=p_edition_id for share;
  if not found or (e.game_key is not null and e.game_key<>s.game_key) then raise exception 'El evento debe pertenecer al mismo juego y edición'; end if;
  if l.id is not null and l.event_id=e.id then return to_jsonb(l); end if;
  if l.id is null then
    insert into team_assignment_links(edition_id,stage_id,room_no,match_id,event_id)
      values(p_edition_id,s.id,p_room_no,p_match_id,e.id) returning * into l;
  else
    update team_assignment_links set event_id=e.id,version=gen_random_uuid() where id=l.id returning * into l;
  end if;
  return to_jsonb(l);
end $$;

-- Proyección privada explícita del aviso; nunca incluye Yape, comprobante ni credenciales.
create function public.team_assignment_context(p_link_id uuid,p_registration_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare l team_assignment_links%rowtype; s stages%rowtype; e schedule_events%rowtype; r registrations%rowtype;
  m matches%rowtype; rival registrations%rowtype; result jsonb; at_time timestamptz; phone text;
begin
  select * into l from team_assignment_links where id=p_link_id and edition_id=current_edition_id();
  if not found then return null; end if;
  select * into s from stages where id=l.stage_id and edition_id=l.edition_id;
  if not found then return null; end if;
  select * into e from schedule_events where id=l.event_id and edition_id=l.edition_id;
  if not found or (e.game_key is not null and e.game_key<>s.game_key) then return null; end if;
  select * into r from registrations where id=p_registration_id and edition_id=l.edition_id and game_key=s.game_key and status='approved';
  if not found or btrim(r.team_name)='' or btrim(r.captain_whatsapp) !~ '^\+?[0-9[:space:]().-]+$' then return null; end if;
  phone:=regexp_replace(r.captain_whatsapp,'[^0-9]','','g');
  if left(phone,2)='00' then phone:=substring(phone from 3);
  elsif left(btrim(r.captain_whatsapp),1)<>'+' and phone ~ '^9[0-9]{8}$' then phone:='51'||phone; end if;
  if phone !~ '^[1-9][0-9]{7,14}$' then return null; end if;
  at_time:=e.starts_at;
  if s.game_key='ff' and s.type='battle_royale' and l.room_no is not null then
    if l.room_no>coalesce((s.config->>'rooms')::integer,1) or not exists(select 1 from ff_squad_room_teams(s,l.room_no) where id=r.id) then return null; end if;
    if not exists(select 1 from matches mt where mt.stage_id=s.id and mt.edition_id=l.edition_id and mt.status<>'completed'
      and not coalesce(s.config->'finished'->mt.id::text,'[]'::jsonb) @> jsonb_build_array(l.room_no)
      and exists(select 1 from ff_squad_room_teams(s,l.room_no) rt where not exists(select 1 from match_results mr where mr.match_id=mt.id and mr.registration_id=rt.id))) then return null; end if;
  elsif s.game_key='mlbb' and s.type in('groups','single_elim') and l.match_id is not null then
    select * into m from matches where id=l.match_id and stage_id=s.id and edition_id=l.edition_id and status<>'completed' and (team_a=r.id or team_b=r.id);
    if not found or m.team_a is null or m.team_b is null or m.team_a=m.team_b then return null; end if;
    select * into rival from registrations where id=case when m.team_a=r.id then m.team_b else m.team_a end
      and game_key=s.game_key and edition_id=l.edition_id and status='approved';
    if not found then return null; end if;
    at_time:=coalesce(m.scheduled_at,e.starts_at);
  else return null; end if;
  result:=jsonb_build_object('link_id',l.id,'edition_id',l.edition_id,'registration_id',r.id,'game_key',s.game_key,
    'team_name',r.team_name,'whatsapp',r.captain_whatsapp,'stage_id',s.id,'stage_name',s.name,'room_no',l.room_no,
    'event_id',e.id,'event_title',e.title,'starts_at',at_time,'match_id',l.match_id,'rival_id',rival.id,'rival_name',rival.team_name);
  return result||jsonb_build_object('context_hash',md5(result::text));
end $$;
revoke all on function public.team_assignment_context(uuid,uuid) from public,anon,authenticated;

create function public.list_team_assignments(p_edition_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select coalesce(jsonb_agg(c.value||jsonb_build_object('click_count',coalesce(k.click_count,0)) order by c.value->>'starts_at',r.id),'[]'::jsonb) into result
  from team_assignment_links l join registrations r on r.edition_id=l.edition_id and r.status='approved'
  cross join lateral (select team_assignment_context(l.id,r.id) as value) c
  left join team_assignment_clicks k on k.link_id=l.id and k.registration_id=r.id and k.context_hash=c.value->>'context_hash'
  where l.edition_id=p_edition_id and c.value is not null;
  return result;
end $$;

create function public.count_team_assignment_click(p_edition_id uuid,p_link_id uuid,p_registration_id uuid,p_expected_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare l team_assignment_links%rowtype; ctx jsonb; n integer;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select * into l from team_assignment_links where id=p_link_id and edition_id=p_edition_id;
  if not found then raise exception 'Asignación no encontrada'; end if;
  -- Orden de bloqueo compatible con el guardado del vínculo.
  perform 1 from stages where id=l.stage_id for update;
  select * into l from team_assignment_links where id=p_link_id and edition_id=p_edition_id for update;
  if not found then raise exception 'La asignación cambió. Actualiza la lista.'; end if;
  perform 1 from matches where stage_id=l.stage_id order by id for share;
  perform 1 from schedule_events where id=l.event_id for share;
  perform 1 from registrations where edition_id=p_edition_id order by id for share;
  ctx:=team_assignment_context(l.id,p_registration_id);
  if ctx is null or (ctx->>'context_hash') is distinct from p_expected_hash then raise exception 'La asignación, el contacto o el horario cambió. Actualiza antes de enviar.'; end if;
  insert into team_assignment_clicks(link_id,registration_id,context_hash,click_count)
    values(l.id,p_registration_id,ctx->>'context_hash',1)
    on conflict(link_id,registration_id,context_hash) do update set click_count=team_assignment_clicks.click_count+1 returning click_count into n;
  return ctx||jsonb_build_object('click_count',n);
end $$;
revoke all on function public.save_team_assignment_link(uuid,uuid,integer,uuid,uuid,uuid),public.list_team_assignments(uuid),public.count_team_assignment_click(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.save_team_assignment_link(uuid,uuid,integer,uuid,uuid,uuid),public.list_team_assignments(uuid),public.count_team_assignment_click(uuid,uuid,uuid,text) to authenticated;
insert into public.schema_migrations(version,description) values('039','Vincular grupos y bloques al cronograma y contar avisos de asignación por WhatsApp');
notify pgrst,'reload schema';
commit;
