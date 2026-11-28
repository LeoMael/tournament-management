-- Ausencias explícitas: cero puntos sin inventar una posición. No recalcula resultados existentes.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='039') then raise exception 'Se requiere 039'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;
alter table public.match_results add column absent boolean not null default false;
alter table public.match_results alter column placement drop not null;
alter table public.match_results add constraint match_results_attendance_check check(
  (absent and placement is null and kills=0 and points=0) or (not absent and placement is not null)
);
create function public.ff_absence_guard() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.absent and not exists(select 1 from matches m join stages s on s.id=m.stage_id
    where m.id=new.match_id and s.game_key='ff' and s.type='battle_royale') then raise exception 'Las ausencias de escuadras solo se registran en partidas Free Fire'; end if;
  return new;
end $$;
revoke all on function public.ff_absence_guard() from public,anon,authenticated;
create trigger ff_absence_guard before insert or update on public.match_results for each row execute function public.ff_absence_guard();
-- Conserva la definición y filtros actuales; añade únicamente el indicador público de ausencia.
do $$ declare definition text; begin
  definition:=rtrim(pg_get_viewdef('public.public_match_results'::regclass,true),E';\n ');
  execute 'create or replace view public.public_match_results as select v.match_id,v.registration_id,v.team_name,v.placement,v.kills,v.points,v.stage_id,mr.absent from ('||definition||') v join public.match_results mr on mr.match_id=v.match_id and mr.registration_id=v.registration_id';
end $$;
-- Guarda todas las salas de la partida atómicamente y detecta cambios de otro árbitro.
create function public.save_ff_match_results(p_edition_id uuid,p_match_id uuid,p_results jsonb,p_expected_results jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s stages%rowtype; m matches%rowtype; item jsonb; reg uuid; place integer; k integer; room integer; is_absent boolean;
  ids uuid[]:='{}'; positions text[]:='{}'; normalized jsonb:='[]'; actual jsonb; expected jsonb; points_value numeric; all_done boolean;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select st.* into s from stages st join matches mt on mt.stage_id=st.id
    where mt.id=p_match_id and mt.edition_id=p_edition_id and st.edition_id=p_edition_id and st.game_key='ff' and st.type='battle_royale' for update of st,mt;
  if not found then raise exception 'Partida Free Fire no encontrada en esta edición'; end if;
  select * into m from matches where id=p_match_id;
  perform 1 from registrations where edition_id=p_edition_id and game_key='ff' order by id for share;
  perform 1 from match_results where match_id=m.id order by registration_id for update;
  if (s.config->>'br_tiebreak_mode'='qualifier' and m.round>2) or (s.config->>'br_tiebreak_mode'='final' and m.round>3) then raise exception 'Una partida de desempate no se suma al acumulado de esta fase'; end if;
  if jsonb_typeof(p_results) is distinct from 'array' or jsonb_typeof(p_expected_results) is distinct from 'array'
    or jsonb_array_length(p_results)>1200 then raise exception 'Resultados inválidos'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('registration_id',registration_id,'placement',placement,'kills',kills,'points',points,'absent',absent) order by registration_id),'[]') into actual from match_results where match_id=m.id;
  select coalesce(jsonb_agg(jsonb_build_object('registration_id',(v->>'registration_id')::uuid,'placement',v->'placement','kills',v->'kills','points',v->'points','absent',coalesce(v->'absent','false')) order by (v->>'registration_id')::uuid),'[]') into expected from jsonb_array_elements(p_expected_results) v;
  if actual is distinct from expected then raise exception 'Otro árbitro modificó esta partida. Cierra y vuelve a abrir antes de guardar.'; end if;
  for item in select value from jsonb_array_elements(p_results) loop
    reg:=(item->>'registration_id')::uuid;
    if reg is null or reg=any(ids) then raise exception 'Equipo inválido o repetido'; end if;
    if not exists(select 1 from registrations where id=reg and edition_id=p_edition_id and game_key='ff' and status='approved'
      and (s.config->'participants' is null or s.config->'participants'='null'::jsonb or (s.config->'participants') ? reg::text)) then raise exception 'Equipo ajeno o no aprobado en esta fase'; end if;
    if coalesce((s.config->>'rooms')::integer,1)<=1 then room:=1;
    else room:=(s.config->'room_of'->>reg::text)::integer; end if;
    if room is null or room not between 1 and coalesce((s.config->>'rooms')::integer,1) then raise exception 'El equipo no tiene sala asignada'; end if;
    if item ? 'absent' and jsonb_typeof(item->'absent')<>'boolean' then raise exception 'Indicador de ausencia inválido'; end if;
    is_absent:=coalesce((item->>'absent')::boolean,false);
    if is_absent then
      if jsonb_typeof(item->'placement') is distinct from 'null' or (item->>'kills') is distinct from '0' then raise exception 'Una ausencia no tiene puesto y debe tener cero kills'; end if;
      place:=null; k:=0; points_value:=0;
    else
      if jsonb_typeof(item->'placement') is distinct from 'number' or jsonb_typeof(item->'kills') is distinct from 'number'
        or coalesce(item->>'placement','') !~ '^[0-9]+$' or coalesce(item->>'kills','') !~ '^[0-9]+$' then raise exception 'Puesto y kills deben ser enteros'; end if;
      place:=(item->>'placement')::integer; k:=(item->>'kills')::integer;
      if place not between 1 and 12 or k not between 0 and 99 then raise exception 'Puesto o kills fuera de rango'; end if;
      if (room::text||':'||place::text)=any(positions) then raise exception 'Hay puestos repetidos en una misma sala'; end if;
      positions:=array_append(positions,room::text||':'||place::text);
      points_value:=coalesce((s.config->'placement_points'->>(place-1))::numeric,
        ('[12,9,8,7,6,5,4,3,2,1,0,0]'::jsonb->>(place-1))::numeric)+k*coalesce((s.config->>'kill_points')::numeric,1);
    end if;
    ids:=array_append(ids,reg);
    normalized:=normalized||jsonb_build_array(jsonb_build_object('registration_id',reg,'placement',place,'kills',k,'points',points_value,'absent',is_absent));
  end loop;
  delete from match_results where match_id=m.id;
  insert into match_results(match_id,registration_id,placement,kills,points,absent)
    select m.id,(v->>'registration_id')::uuid,(v->>'placement')::integer,(v->>'kills')::integer,(v->>'points')::numeric,(v->>'absent')::boolean from jsonb_array_elements(normalized) v;
  select bool_and(coalesce(s.config->'finished'->m.id::text,'[]') @> jsonb_build_array(n)
    or (exists(select 1 from ff_squad_room_teams(s,n)) and not exists(select 1 from ff_squad_room_teams(s,n) r where not exists(select 1 from match_results mr where mr.match_id=m.id and mr.registration_id=r.id))))
    into all_done from generate_series(1,coalesce((s.config->>'rooms')::integer,1)) n;
  update matches set status=case when all_done then 'completed' else 'scheduled' end where id=m.id;
  return jsonb_build_object('match_id',m.id,'results',normalized,'completed',all_done);
end $$;
revoke all on function public.save_ff_match_results(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_ff_match_results(uuid,uuid,jsonb,jsonb) to authenticated;
insert into public.schema_migrations(version,description) values('041','Ausencias explícitas de Free Fire y guardado atómico de resultados');
notify pgrst,'reload schema';
commit;
