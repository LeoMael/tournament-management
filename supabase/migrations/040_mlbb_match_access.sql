-- Acceso privado de MLBB por enfrentamiento. No modifica cruces, horarios ni resultados.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='039') then raise exception 'Se requiere 039'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;
create table public.mlbb_match_access (
  match_id uuid primary key references public.matches(id) on delete cascade,
  team_a uuid not null references public.registrations(id) on delete cascade,
  team_b uuid not null references public.registrations(id) on delete cascade,
  game_room_id text not null check(char_length(btrim(game_room_id)) between 1 and 100),
  room_password text not null check(char_length(btrim(room_password)) between 1 and 100),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(), updated_by uuid references auth.users(id)
);
create table public.mlbb_access_clicks (
  match_id uuid not null references public.matches(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete cascade,
  revision uuid not null, context_hash text not null,
  click_count integer not null default 0 check(click_count>=0),
  primary key(match_id,registration_id,revision,context_hash)
);
alter table public.mlbb_match_access enable row level security;
alter table public.mlbb_access_clicks enable row level security;
revoke all on public.mlbb_match_access,public.mlbb_access_clicks from public,anon,authenticated;
grant select on public.mlbb_match_access,public.mlbb_access_clicks to authenticated;
create function public.mlbb_access_can_read(p_match_id uuid) returns boolean language sql stable security definer set search_path=public as $$
  select has_role(array['admin','revisor_arbitro']) and exists(select 1 from matches m join stages s on s.id=m.stage_id
    where m.id=p_match_id and m.edition_id=current_edition_id() and s.edition_id=m.edition_id and s.game_key='mlbb' and s.type in('groups','single_elim'))
$$;
revoke all on function public.mlbb_access_can_read(uuid) from public,anon,authenticated;
grant execute on function public.mlbb_access_can_read(uuid) to authenticated;
create policy staff_read on public.mlbb_match_access for select to authenticated using(public.mlbb_access_can_read(match_id));
create policy staff_read on public.mlbb_access_clicks for select to authenticated using(public.mlbb_access_can_read(match_id));
-- No se auditan credenciales ni se agregan a proyecciones públicas.

create function public.mlbb_access_open_match(p_edition_id uuid,p_match_id uuid)
returns public.matches language plpgsql security definer set search_path=public as $$
declare m matches%rowtype;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select mt.* into m from matches mt join stages s on s.id=mt.stage_id
    where mt.id=p_match_id and mt.edition_id=p_edition_id and s.edition_id=p_edition_id and s.game_key='mlbb' and s.type in('groups','single_elim') for update of s,mt;
  if not found then raise exception 'Enfrentamiento MLBB no encontrado en esta edición'; end if;
  if m.status='completed' then raise exception 'El enfrentamiento ya terminó. No se puede enviar ni cambiar el acceso.'; end if;
  if m.team_a is null or m.team_b is null or m.team_a=m.team_b then raise exception 'Define primero los dos equipos del enfrentamiento'; end if;
  perform 1 from registrations where id in(m.team_a,m.team_b) order by id for share;
  if (select count(*) from registrations where id in(m.team_a,m.team_b) and edition_id=p_edition_id and game_key='mlbb' and status='approved')<>2 then
    raise exception 'Ambos equipos deben estar aprobados en esta edición';
  end if;
  return m;
end $$;
revoke all on function public.mlbb_access_open_match(uuid,uuid) from public,anon,authenticated;

create function public.mlbb_access_payload(p_match_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare m matches%rowtype; a mlbb_match_access%rowtype; result jsonb; h text; current_teams boolean;
begin
  select * into m from matches where id=p_match_id;
  select * into a from mlbb_match_access where match_id=m.id;
  current_teams:=a.match_id is not null and a.team_a=m.team_a and a.team_b=m.team_b;
  result:=jsonb_build_object(
    'match',jsonb_build_object('id',m.id,'stage_id',m.stage_id,'edition_id',m.edition_id,'team_a',m.team_a,'team_b',m.team_b,'best_of',m.best_of,
      'stage_name',(select name from stages where id=m.stage_id),'scheduled_at',coalesce(m.scheduled_at,
        (select e.starts_at from team_assignment_links l join schedule_events e on e.id=l.event_id where l.match_id=m.id and e.edition_id=m.edition_id and (e.game_key is null or e.game_key='mlbb')))),
    'teams',(select jsonb_agg(jsonb_build_object('id',r.id,'team_name',r.team_name,'captain_name',r.captain_name,'whatsapp',r.captain_whatsapp) order by case when r.id=m.team_a then 0 else 1 end)
      from registrations r where r.id in(m.team_a,m.team_b)),
    'access',case when a.match_id is null then null else jsonb_build_object('revision',a.revision,'for_current_teams',current_teams,
      'game_room_id',case when current_teams then a.game_room_id end,'room_password',case when current_teams then a.room_password end) end);
  h:=md5(result::text);
  return result||jsonb_build_object('context_hash',h,'counts',coalesce((select jsonb_object_agg(registration_id::text,click_count) from mlbb_access_clicks
    where match_id=m.id and revision=a.revision and context_hash=h),'{}'::jsonb));
end $$;
revoke all on function public.mlbb_access_payload(uuid) from public,anon,authenticated;

create function public.get_mlbb_match_access(p_edition_id uuid,p_match_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform mlbb_access_open_match(p_edition_id,p_match_id);
  return mlbb_access_payload(p_match_id);
end $$;

create function public.save_mlbb_match_access(p_edition_id uuid,p_match_id uuid,p_game_room_id text,p_room_password text,p_expected_revision uuid,p_expected_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare m matches%rowtype; a mlbb_match_access%rowtype;
begin
  m:=mlbb_access_open_match(p_edition_id,p_match_id);
  if p_game_room_id is null or p_room_password is null or char_length(btrim(p_game_room_id)) not between 1 and 100 or char_length(btrim(p_room_password)) not between 1 and 100 then
    raise exception 'Completa ID y contraseña (máximo 100 caracteres cada uno)'; end if;
  select * into a from mlbb_match_access where match_id=m.id for update;
  if a.revision is distinct from p_expected_revision then raise exception 'Otro organizador cambió el acceso. Recarga antes de guardar.'; end if;
  if (mlbb_access_payload(m.id)->>'context_hash') is distinct from p_expected_hash then raise exception 'El enfrentamiento o sus datos cambiaron. Recarga antes de guardar.'; end if;
  if a.match_id is not null and a.team_a=m.team_a and a.team_b=m.team_b and a.game_room_id=btrim(p_game_room_id) and a.room_password=btrim(p_room_password) then return mlbb_access_payload(m.id); end if;
  insert into mlbb_match_access(match_id,team_a,team_b,game_room_id,room_password,updated_by)
    values(m.id,m.team_a,m.team_b,btrim(p_game_room_id),btrim(p_room_password),auth.uid())
    on conflict(match_id) do update set team_a=excluded.team_a,team_b=excluded.team_b,game_room_id=excluded.game_room_id,
      room_password=excluded.room_password,revision=gen_random_uuid(),updated_at=now(),updated_by=auth.uid();
  return mlbb_access_payload(m.id);
end $$;

create function public.count_mlbb_access_click(p_edition_id uuid,p_match_id uuid,p_registration_id uuid,p_expected_revision uuid,p_expected_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare m matches%rowtype; ctx jsonb; raw_phone text; phone text;
begin
  m:=mlbb_access_open_match(p_edition_id,p_match_id);
  perform 1 from mlbb_match_access where match_id=m.id for update;
  perform 1 from team_assignment_links where match_id=m.id for share;
  perform 1 from schedule_events where id in(select event_id from team_assignment_links where match_id=m.id) for share;
  ctx:=mlbb_access_payload(m.id);
  if p_registration_id is null or p_registration_id not in(m.team_a,m.team_b) then raise exception 'El equipo no pertenece a este enfrentamiento'; end if;
  if (ctx->'access'->>'for_current_teams')::boolean is distinct from true then raise exception 'Guarda un acceso para los equipos actuales'; end if;
  if (ctx->'access'->>'revision') is distinct from p_expected_revision::text or (ctx->>'context_hash') is distinct from p_expected_hash then
    raise exception 'El acceso, los equipos, el contacto o el horario cambió. Recarga antes de enviar.'; end if;
  select captain_whatsapp into raw_phone from registrations where id=p_registration_id;
  if btrim(raw_phone) !~ '^\+?[0-9[:space:]().-]+$' then raise exception 'WhatsApp de contacto inválido'; end if;
  phone:=regexp_replace(raw_phone,'[^0-9]','','g');
  if left(phone,2)='00' then phone:=substring(phone from 3);
  elsif left(btrim(raw_phone),1)<>'+' and phone ~ '^9[0-9]{8}$' then phone:='51'||phone; end if;
  if phone !~ '^[1-9][0-9]{7,14}$' then raise exception 'WhatsApp de contacto inválido'; end if;
  insert into mlbb_access_clicks(match_id,registration_id,revision,context_hash,click_count)
    values(m.id,p_registration_id,p_expected_revision,p_expected_hash,1)
    on conflict(match_id,registration_id,revision,context_hash) do update set click_count=mlbb_access_clicks.click_count+1;
  return mlbb_access_payload(m.id);
end $$;
revoke all on function public.get_mlbb_match_access(uuid,uuid),public.save_mlbb_match_access(uuid,uuid,text,text,uuid,text),public.count_mlbb_access_click(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.get_mlbb_match_access(uuid,uuid),public.save_mlbb_match_access(uuid,uuid,text,text,uuid,text),public.count_mlbb_access_click(uuid,uuid,uuid,uuid,text) to authenticated;
insert into public.schema_migrations(version,description) values('040','Acceso privado de MLBB por enfrentamiento y contadores independientes por capitán');
notify pgrst,'reload schema';
commit;
