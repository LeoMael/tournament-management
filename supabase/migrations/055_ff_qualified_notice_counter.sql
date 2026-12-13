-- Contador del botón «Avisar clasificado» (fases Free Fire creadas con «Continuar fase»).
-- Solo agrega una tabla y dos funciones nuevas. No modifica fases, equipos, resultados ni otros contadores.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='054') then raise exception 'Se requiere 054'; end if;
  if exists(select 1 from public.schema_migrations where version='055') then raise exception '055 ya fue aplicada'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

create table public.ff_qualified_notice_clicks (
  stage_id uuid not null references public.stages(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete cascade,
  click_count integer not null default 0 check(click_count>=0),
  primary key(stage_id,registration_id)
);
alter table public.ff_qualified_notice_clicks enable row level security;
revoke all on public.ff_qualified_notice_clicks from public,anon,authenticated;
grant select on public.ff_qualified_notice_clicks to authenticated;

-- Mismos roles que el contador de «Enviar acceso»: admin y revisor/árbitro, fase FF de la edición activa.
create function public.ff_qualified_can_read_stage(p_stage_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select public.has_role(array['admin','revisor_arbitro']) and exists(select 1 from public.stages s
    where s.id=p_stage_id and s.edition_id=public.current_edition_id() and s.game_key='ff' and s.type='battle_royale')
$$;
revoke all on function public.ff_qualified_can_read_stage(uuid) from public,anon,authenticated;
grant execute on function public.ff_qualified_can_read_stage(uuid) to authenticated;
create policy staff_read on public.ff_qualified_notice_clicks for select to authenticated using (public.ff_qualified_can_read_stage(stage_id));

create function public.count_ff_qualified_notice_click(p_edition_id uuid,p_stage_id uuid,p_registration_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s stages%rowtype; clicks integer;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  select st.* into s from stages st where st.id=p_stage_id and st.edition_id=p_edition_id and st.game_key='ff' and st.type='battle_royale';
  if not found then raise exception 'Fase Free Fire no encontrada en esta edición'; end if;
  if jsonb_typeof(s.config->'participants') is distinct from 'array' or not (s.config->'participants') ? p_registration_id::text then
    raise exception 'El equipo no figura como clasificado en esta fase';
  end if;
  if not exists(select 1 from registrations r where r.id=p_registration_id and r.edition_id=p_edition_id and r.game_key='ff' and r.status='approved') then
    raise exception 'Equipo FF no aprobado en esta edición';
  end if;
  insert into ff_qualified_notice_clicks(stage_id,registration_id,click_count) values(p_stage_id,p_registration_id,1)
    on conflict(stage_id,registration_id) do update set click_count=ff_qualified_notice_clicks.click_count+1 returning click_count into clicks;
  return jsonb_build_object('stage_id',p_stage_id,'registration_id',p_registration_id,'click_count',clicks);
end $$;
revoke all on function public.count_ff_qualified_notice_click(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.count_ff_qualified_notice_click(uuid,uuid,uuid) to authenticated;

insert into public.schema_migrations(version,description)
values('055','Contador del botón Avisar clasificado en fases Free Fire');
notify pgrst,'reload schema';
commit;
