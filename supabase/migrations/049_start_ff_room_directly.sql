-- Une cierre e inicio en una transacción, reutilizando todas las validaciones existentes.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='048') then raise exception 'Se requiere 048'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

create function public.start_ff_room_directly(p_edition_id uuid,p_kind text,p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare room_data jsonb; payload jsonb;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_ff_rooms_edition_id() then raise exception 'La edición de salas cambió. Actualiza la página.'; end if;
  if p_kind='solo_kills' then
    select to_jsonb(r) into room_data from solo_rooms r where id=p_room_id for update;
  elsif p_kind in('solo_top','duo_top','duo_kills') then
    -- ff_room_data bloquea la fila y comprueba la modalidad solicitada.
    room_data:=ff_room_data(p_kind,p_room_id);
  else raise exception 'Modalidad de sala inválida'; end if;
  if room_data is null then raise exception 'Sala no encontrada'; end if;
  if (room_data->>'edition_id')::uuid is distinct from p_edition_id then raise exception 'La sala pertenece a otra edición'; end if;
  if room_data->>'status' not in('open','closed') then raise exception 'Solo puedes iniciar una sala con inscripciones abiertas, pausadas o cerradas'; end if;
  payload:=jsonb_build_object('edition_id',p_edition_id,'room_kind',p_kind,'room_id',p_room_id);
  if p_kind='solo_kills' then
    if room_data->>'status'='open' then perform manage_solo('close',payload); end if;
    perform manage_solo('start',payload);
  else
    if room_data->>'status'='open' then perform manage_ff_room('close',payload); end if;
    perform manage_ff_room('start',payload);
  end if;
  -- Cualquier excepción de inicio revierte también el cierre, sin generar pagos.
  return jsonb_build_object('id',p_room_id,'status','playing');
end $$;
revoke all on function public.start_ff_room_directly(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.start_ff_room_directly(uuid,text,uuid) to authenticated;
-- Permite detectar la función al revisor sin darle acceso al historial de migraciones.
create function public.ff_room_direct_start_available() returns boolean
language sql stable security definer set search_path=public as $$
  select has_role(array['admin','revisor_arbitro'])
$$;
revoke all on function public.ff_room_direct_start_available() from public,anon,authenticated;
grant execute on function public.ff_room_direct_start_available() to authenticated;
insert into public.schema_migrations(version,description)
values('049','Inicio directo y atómico de salas Free Fire con las validaciones actuales');
notify pgrst,'reload schema';
commit;
