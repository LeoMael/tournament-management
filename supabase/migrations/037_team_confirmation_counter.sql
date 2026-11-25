-- Extiende a MLBB el contador existente, sin reiniciar los valores de Free Fire.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='036') then raise exception 'Se requiere 036'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- Se conserva el nombre de la RPC y del campo para mantener clientes compatibles.
create or replace function public.count_ff_squad_confirmation_click(p_edition_id uuid,p_registration_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r registrations%rowtype;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  update registrations set ff_confirmation_click_count=ff_confirmation_click_count+1
    where id=p_registration_id and edition_id=p_edition_id and game_key in('ff','mlbb') and status='approved' returning * into r;
  if not found then raise exception 'Equipo no aprobado en esta edición'; end if;
  return jsonb_build_object('id',r.id,'ff_confirmation_click_count',r.ff_confirmation_click_count);
end $$;
revoke all on function public.count_ff_squad_confirmation_click(uuid,uuid) from public,anon,authenticated;
grant execute on function public.count_ff_squad_confirmation_click(uuid,uuid) to authenticated;
comment on column public.registrations.ff_confirmation_click_count is 'Clics de confirmación de inscripción de equipos FF y MLBB. Nombre histórico conservado por compatibilidad. No acredita envío ni entrega.';
insert into public.schema_migrations(version,description)
values('037','Contador de confirmación compartido para equipos de MLBB y Free Fire');
notify pgrst,'reload schema';
commit;
