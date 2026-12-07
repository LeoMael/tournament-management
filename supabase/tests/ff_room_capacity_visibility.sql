begin;
create function pg_temp.capacity_visibility_must_fail(p_edition uuid,p_kind text,p_room uuid,p_value boolean) returns void language plpgsql as $$
begin
  begin
    perform set_ff_room_capacity_visibility(p_edition,p_kind,p_room,p_value);
  exception when others then return; end;
  raise exception 'TEST: se admitió un cambio de cupos inválido: % %',p_kind,p_room;
end $$;

do $$ declare e uuid:=current_ff_rooms_edition_id(); kind text; rid uuid; cfg jsonb; draft jsonb;
  room_before jsonb; room_after jsonb; public_row jsonb; result jsonb; rooms_tbl text;
begin
  -- Solo administradores pueden cambiarlo; el público nunca ejecuta la función.
  if has_function_privilege('anon','public.set_ff_room_capacity_visibility(uuid,text,uuid,boolean)','execute') then
    raise exception 'TEST: anon puede cambiar la visibilidad de cupos';
  end if;
  if not has_table_privilege('anon','public.public_solo_rooms','select') or not has_table_privilege('anon','public.public_ff_rooms','select') then
    raise exception 'TEST: las vistas públicas perdieron su permiso de lectura';
  end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  update tournament_settings set registration_open=true,solo_enabled=true where id=1;
  foreach kind in array array['solo_kills','solo_top','duo_top','duo_kills'] loop
    draft:=jsonb_build_object('edition_id',e,'name','Cupos '||kind,'capacity',3,'entry_price',2,
      'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day','top_prizes',jsonb_build_array(10,5));
    if kind='solo_kills' then rid:=(manage_solo('create',draft||jsonb_build_object('kill_reward',1,'booyah_reward',5))->>'id')::uuid;
    elsif kind='solo_top' then rid:=(manage_solo_top_room_draft('create',draft)->>'id')::uuid;
    else
      draft:=draft||jsonb_build_object('mode',case when kind='duo_top' then 'top' else 'kills' end);
      if kind='duo_kills' then draft:=draft||jsonb_build_object('top_prizes',jsonb_build_array(),'kill_reward',1,'booyah_reward',5); end if;
      rid:=(manage_duo_room_draft('create',draft)->>'id')::uuid;
    end if;
    cfg:=jsonb_build_object('edition_id',e,'room_kind',kind,'room_id',rid);
    if kind='solo_kills' then perform manage_solo('open',cfg); else perform manage_ff_room('open',cfg); end if;
    rooms_tbl:=case kind when 'solo_kills' then 'solo_rooms' when 'solo_top' then 'solo_top_rooms' else 'duo_rooms' end;

    -- Por defecto se conserva la vista actual: cupos visibles.
    execute format('select to_jsonb(r) from public.%I r where id=$1',rooms_tbl) into room_before using rid;
    if (room_before->>'show_capacity')::boolean is distinct from true then raise exception 'TEST: % no muestra cupos por defecto',kind; end if;
    if kind='solo_kills' then select to_jsonb(v) into public_row from public_solo_rooms v where id=rid;
    else select to_jsonb(v) into public_row from public_ff_rooms v where id=rid and room_kind=kind; end if;
    if public_row is null or (public_row->>'show_capacity')::boolean is distinct from true then raise exception 'TEST: vista pública de % sin show_capacity',kind; end if;

    -- Rechazos: modalidad equivocada, edición equivocada, valor nulo y no administrador.
    perform pg_temp.capacity_visibility_must_fail(e,'modalidad_x',rid,false);
    perform pg_temp.capacity_visibility_must_fail(gen_random_uuid(),kind,rid,false);
    perform pg_temp.capacity_visibility_must_fail(e,kind,rid,null);
    perform pg_temp.capacity_visibility_must_fail(e,kind,gen_random_uuid(),false);
    if kind='duo_top' then perform pg_temp.capacity_visibility_must_fail(e,'duo_kills',rid,false); end if;
    if kind='duo_kills' then perform pg_temp.capacity_visibility_must_fail(e,'duo_top',rid,false); end if;
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000dead',true);
    perform pg_temp.capacity_visibility_must_fail(e,kind,rid,false);
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);

    -- Ocultar solo cambia la preferencia; capacidad, estado y demás datos quedan iguales.
    result:=set_ff_room_capacity_visibility(e,kind,rid,false);
    if (result->>'show_capacity')::boolean is distinct from false then raise exception 'TEST: % no devolvió el valor guardado',kind; end if;
    execute format('select to_jsonb(r) from public.%I r where id=$1',rooms_tbl) into room_after using rid;
    if (room_after->>'show_capacity')::boolean is distinct from false then raise exception 'TEST: % no guardó show_capacity',kind; end if;
    if room_after-'show_capacity' is distinct from room_before-'show_capacity' then raise exception 'TEST: % alteró otros datos de la sala',kind; end if;
    if kind='solo_kills' then select to_jsonb(v) into public_row from public_solo_rooms v where id=rid;
    else select to_jsonb(v) into public_row from public_ff_rooms v where id=rid and room_kind=kind; end if;
    if (public_row->>'show_capacity')::boolean is distinct from false then raise exception 'TEST: vista pública de % no refleja el cambio',kind; end if;
    if (public_row->>'capacity')::int<>3 or (public_row->>'status')<>'open' or (public_row->>'taken')::int<>0 then
      raise exception 'TEST: vista pública de % alteró capacidad, estado u ocupación',kind;
    end if;

    -- Volver a mostrar restaura el estado inicial.
    perform set_ff_room_capacity_visibility(e,kind,rid,true);
    execute format('select to_jsonb(r) from public.%I r where id=$1',rooms_tbl) into room_after using rid;
    if room_after is distinct from room_before then raise exception 'TEST: % no volvió a su estado inicial',kind; end if;
  end loop;
end $$;
rollback;
