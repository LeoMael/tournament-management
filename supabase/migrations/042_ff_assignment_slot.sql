-- Añade al aviso FF el slot efectivo de la sala. No modifica slots ni distribución.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='039') then raise exception 'Se requiere 039'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;
create or replace function public.team_assignment_context(p_link_id uuid,p_registration_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare l team_assignment_links%rowtype; s stages%rowtype; e schedule_events%rowtype; r registrations%rowtype;
  m matches%rowtype; rival registrations%rowtype; result jsonb; at_time timestamptz; phone text; assigned_slot integer;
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
    -- Coincide con resolveSlots del panel y de la web: ordena slots guardados y
    -- compacta los huecos de equipos retirados. No adivina slots faltantes/repetidos.
    if exists(select 1 from ff_squad_room_teams(s,l.room_no) t where
      jsonb_typeof(s.config->'slot_of'->t.id::text) is distinct from 'number'
      or coalesce(s.config->'slot_of'->>t.id::text,'') !~ '^([1-9]|1[0-2])$') then return null; end if;
    if (select count(*) from ff_squad_room_teams(s,l.room_no))>12 then return null; end if;
    if exists(select 1 from ff_squad_room_teams(s,l.room_no) t group by s.config->'slot_of'->>t.id::text having count(*)>1) then return null; end if;
    select n into assigned_slot from (select t.id,row_number() over(order by (s.config->'slot_of'->>t.id::text)::integer)::integer n from ff_squad_room_teams(s,l.room_no) t) slots where id=r.id;
    if assigned_slot is null then return null; end if;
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
  -- MLBB mantiene el contrato y el hash previos. Solo FF incorpora el slot.
  if assigned_slot is not null then result:=result||jsonb_build_object('slot',assigned_slot); end if;
  return result||jsonb_build_object('context_hash',md5(result::text));
end $$;
revoke all on function public.team_assignment_context(uuid,uuid) from public,anon,authenticated;
insert into public.schema_migrations(version,description) values('042','Incluir slot efectivo en el aviso de grupo FF y detectar cambios antes del envío');
notify pgrst,'reload schema';
commit;
