-- Preferencia visual por sala; no altera cupos reales ni inscripciones.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='051') then raise exception 'Se requiere 051'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

alter table public.solo_rooms add column show_capacity boolean not null default true;
alter table public.solo_top_rooms add column show_capacity boolean not null default true;
alter table public.duo_rooms add column show_capacity boolean not null default true;

create function public.set_ff_room_capacity_visibility(p_edition_id uuid,p_kind text,p_room_id uuid,p_show_capacity boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb; target_table text;
begin
  if not is_admin() then raise exception 'Acceso exclusivo para administradores' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_ff_rooms_edition_id() then raise exception 'La edición de salas cambió. Actualiza la página.'; end if;
  if p_show_capacity is null then raise exception 'Indica si deseas mostrar los cupos'; end if;
  if p_kind='solo_kills' then
    select to_jsonb(s) into r from solo_rooms s where id=p_room_id for update;
    target_table:='solo_rooms';
  elsif p_kind in('solo_top','duo_top','duo_kills') then
    r:=ff_room_data(p_kind,p_room_id);
    target_table:=case when p_kind='solo_top' then 'solo_top_rooms' else 'duo_rooms' end;
  else raise exception 'Modalidad de sala inválida'; end if;
  if r is null or (r->>'edition_id')::uuid is distinct from p_edition_id then raise exception 'Sala no encontrada en esta edición'; end if;
  execute format('update public.%I set show_capacity=$1 where id=$2',target_table) using p_show_capacity,p_room_id;
  return jsonb_build_object('id',p_room_id,'room_kind',p_kind,'show_capacity',p_show_capacity);
end $$;
revoke all on function public.set_ff_room_capacity_visibility(uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.set_ff_room_capacity_visibility(uuid,text,uuid,boolean) to authenticated;

-- Mismas columnas anteriores, filtros de edición y estados; solo se añade la
-- preferencia al final. No se incluyen contactos, comprobantes ni credenciales.
create or replace view public.public_solo_rooms as
 select r.id,r.edition_id,r.name,r.scheduled_at,r.closes_at,r.capacity,r.entry_price,r.kill_reward,r.booyah_reward,
   case when r.status='open' and r.is_paused then 'draft' else r.status end as status,
   (select count(*) from public.solo_registrations a where a.room_id=r.id and a.status in('pending','approved')) as taken,
   (r.is_announced or (r.status='open' and r.is_paused)) as is_announced,r.is_paused,r.show_capacity
 from public.solo_rooms r
 where (r.status<>'draft' or r.is_announced) and r.edition_id=public.current_ff_rooms_edition_id();

create or replace view public.public_ff_rooms as
 select r.id,r.edition_id,'solo_top'::text as room_kind,'solo'::text as participation,'top'::text as mode,
   r.name,r.scheduled_at,r.closes_at,r.capacity,r.entry_price,0::numeric as kill_reward,0::numeric as booyah_reward,r.rewarded_places,
   case when r.status='open' and r.is_paused then 'draft' else r.status end as status,
   (r.is_announced or (r.status='open' and r.is_paused)) as is_announced,r.is_paused,
   (select count(*) from ff_room_registrations a where a.solo_top_room_id=r.id and a.status in('pending','approved')) as taken,
   r.show_capacity
 from solo_top_rooms r where r.edition_id=current_ff_rooms_edition_id() and (r.status<>'draft' or r.is_announced)
 union all
 select r.id,r.edition_id,case when r.mode='top' then 'duo_top' else 'duo_kills' end,'duo',r.mode,
   r.name,r.scheduled_at,r.closes_at,r.capacity,r.entry_price,r.kill_reward,r.booyah_reward,r.rewarded_places,
   case when r.status='open' and r.is_paused then 'draft' else r.status end,
   (r.is_announced or (r.status='open' and r.is_paused)),r.is_paused,
   (select count(*) from ff_room_registrations a where a.duo_room_id=r.id and a.status in('pending','approved')),
   r.show_capacity
 from duo_rooms r where r.edition_id=current_ff_rooms_edition_id() and (r.status<>'draft' or r.is_announced);

insert into public.schema_migrations(version,description)
values('052','Mostrar u ocultar cupos en la web por sala Free Fire, sin alterar su capacidad real');
notify pgrst,'reload schema';
commit;
