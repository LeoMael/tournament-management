-- Editar todas las condiciones de una sala Free Fire abierta mientras no tenga inscritos.
-- Con el primer inscrito (pendiente o aprobado) las condiciones vuelven a quedar fijas.
-- No modifica salas, inscripciones, pagos ni resultados existentes.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='053') then raise exception 'Se requiere 053'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

-- Sustituciones verificadas sobre las funciones vigentes (mismo método que 053):
-- acepta saltos de línea LF o CRLF, exige una única coincidencia exacta y,
-- si algo no coincide, no se aplica ningún cambio.
create function pg_temp.patch_open_room_edit(target regprocedure,old_text text,new_text text)
returns void language plpgsql as $$
declare definition text; chosen text; replacement text; matches int:=0;
  lf_old text:=replace(old_text,E'\r\n',E'\n'); crlf_old text:=replace(replace(old_text,E'\r\n',E'\n'),E'\n',E'\r\n');
begin
  definition:=pg_get_functiondef(target);
  if position(lf_old in definition)>0 then
    matches:=matches+(length(definition)-length(replace(definition,lf_old,''))) / length(lf_old);
    chosen:=lf_old; replacement:=replace(new_text,E'\r\n',E'\n');
  end if;
  if crlf_old<>lf_old and position(crlf_old in definition)>0 then
    matches:=matches+(length(definition)-length(replace(definition,crlf_old,''))) / length(crlf_old);
    chosen:=crlf_old; replacement:=replace(replace(new_text,E'\r\n',E'\n'),E'\n',E'\r\n');
  end if;
  if matches<>1 then
    raise exception 'No se reconoce la versión esperada de %. No se aplicó ningún cambio.',target;
  end if;
  execute replace(definition,chosen,replacement);
end $$;

-- Solo por kills: editar borrador o sala abierta sin inscritos; en sala abierta el cierre debe ser futuro.
select pg_temp.patch_open_room_edit('public.manage_solo(text,jsonb)',
$old$    if r.status<>'draft' then raise exception 'Las condiciones se fijaron al abrir las inscripciones'; end if;
$old$,
$new$    if r.status<>'draft' and (r.status<>'open' or exists(select 1 from solo_registrations where room_id=r.id and status in ('pending','approved'))) then
      raise exception 'Las condiciones quedaron fijas: la sala ya tiene inscritos o no está abierta'; end if;
    if r.status='open' and (p_data->>'closes_at')::timestamptz<=now() then raise exception 'En una sala abierta, el cierre de inscripción debe ser futuro'; end if;
$new$);

-- Solo Top: solo «edit» se amplía; eliminar sigue limitado a borradores.
select pg_temp.patch_open_room_edit('public.manage_solo_top_room_draft(text,jsonb)',
$old$    if room.status<>'draft' then raise exception 'Solo se pueden modificar borradores Solo Top'; end if;
$old$,
$new$    if room.status<>'draft' and (p_action<>'edit' or room.status<>'open'
      or exists(select 1 from ff_room_registrations where solo_top_room_id=room.id and status in ('pending','approved'))) then
      raise exception 'Solo se pueden modificar borradores Solo Top o salas abiertas sin inscritos'; end if;
$new$);
select pg_temp.patch_open_room_edit('public.manage_solo_top_room_draft(text,jsonb)',
$old$    raise exception 'Revisa las fechas: el cierre no puede ser posterior a la partida';
  end if;
$old$,
$new$    raise exception 'Revisa las fechas: el cierre no puede ser posterior a la partida';
  end if;
  if room.status='open' and closes<=now() then raise exception 'En una sala abierta, el cierre de inscripción debe ser futuro'; end if;
$new$);
select pg_temp.patch_open_room_edit('public.manage_solo_top_room_draft(text,jsonb)',
$old$'status','draft',$old$,
$new$'status',coalesce(room.status,'draft'),$new$);

-- Dúo: igual que Solo Top; además la modalidad (Top/kills) no cambia en una sala abierta.
select pg_temp.patch_open_room_edit('public.manage_duo_room_draft(text,jsonb)',
$old$    if r.status<>'draft' then raise exception 'Solo se pueden modificar borradores Dúo'; end if;
$old$,
$new$    if r.status<>'draft' and (p_action<>'edit' or r.status<>'open'
      or exists(select 1 from ff_room_registrations where duo_room_id=r.id and status in ('pending','approved'))) then
      raise exception 'Solo se pueden modificar borradores Dúo o salas abiertas sin inscritos'; end if;
$new$);
select pg_temp.patch_open_room_edit('public.manage_duo_room_draft(text,jsonb)',
$old$closes>scheduled then raise exception 'Revisa las fechas: el cierre no puede ser posterior a la partida'; end if;
$old$,
$new$closes>scheduled then raise exception 'Revisa las fechas: el cierre no puede ser posterior a la partida'; end if;
  if r.status='open' and closes<=now() then raise exception 'En una sala abierta, el cierre de inscripción debe ser futuro'; end if;
  if r.status='open' and room_mode is distinct from r.mode then raise exception 'No se puede cambiar la modalidad de una sala abierta'; end if;
$new$);
select pg_temp.patch_open_room_edit('public.manage_duo_room_draft(text,jsonb)',
$old$'status','draft',$old$,
$new$'status',coalesce(r.status,'draft'),$new$);

-- Protección de condiciones (Solo Top y Dúo): se mantiene, salvo sala abierta sin inscritos.
-- La modalidad sigue fija siempre que la sala no sea borrador.
select pg_temp.patch_open_room_edit('public.freeze_ff_room_conditions()',
$old$      if to_jsonb(new)->field is distinct from to_jsonb(old)->field then
$old$,
$new$      if to_jsonb(new)->field is distinct from to_jsonb(old)->field
        and (field='mode' or old.status<>'open' or new.status<>'open' or exists(select 1 from public.ff_room_registrations a
          where (a.duo_room_id=old.id or a.solo_top_room_id=old.id) and a.status in ('pending','approved'))) then
$new$);

-- Protección de premios por puesto: borrador o sala abierta sin inscritos.
select pg_temp.patch_open_room_edit('public.guard_duo_room_prize()',
$old$  if r.status<>'draft' then raise exception 'Los premios solo se configuran en borrador'; end if;
$old$,
$new$  if r.status<>'draft' and (r.status<>'open'
    or exists(select 1 from ff_room_registrations a where a.duo_room_id=r.id and a.status in ('pending','approved'))) then
    raise exception 'Los premios solo se configuran en borrador o en salas abiertas sin inscritos'; end if;
$new$);
select pg_temp.patch_open_room_edit('public.guard_solo_top_room_prize()',
$old$  if room.status<>'draft' then raise exception 'Los premios solo se configuran en borrador'; end if;
$old$,
$new$  if room.status<>'draft' and (room.status<>'open'
    or exists(select 1 from ff_room_registrations a where a.solo_top_room_id=room.id and a.status in ('pending','approved'))) then
    raise exception 'Los premios solo se configuran en borrador o en salas abiertas sin inscritos'; end if;
$new$);

insert into public.schema_migrations(version,description)
values('054','Editar condiciones de salas Free Fire abiertas mientras no tengan inscritos');
notify pgrst,'reload schema';
commit;
