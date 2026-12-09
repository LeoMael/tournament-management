begin;
create function pg_temp.edit_must_fail(kind text,payload jsonb,action text default 'edit') returns void language plpgsql as $$
begin
  begin
    if kind='solo_kills' then perform manage_solo(action,payload);
    elsif kind='solo_top' then perform manage_solo_top_room_draft(action,payload);
    else perform manage_duo_room_draft(action,payload); end if;
  exception when others then return; end;
  raise exception 'TEST: se admitió una edición bloqueada en % (%)',kind,action;
end $$;

do $$ declare changed text[]; expected text[]:=array[
    'freeze_ff_room_conditions()','guard_duo_room_prize()','guard_solo_top_room_prize()',
    'manage_duo_room_draft(text,jsonb)','manage_solo(text,jsonb)','manage_solo_top_room_draft(text,jsonb)'];
begin
  -- Solo cambian las funciones previstas; registro, pagos, resultados, equipos y vistas quedan idénticos.
  select array_agg(b.sig order by b.sig) into changed from fn_before_054 b
    left join (select p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) def from pg_proc p where p.pronamespace='public'::regnamespace) a using(sig)
    where a.def is distinct from b.def;
  if changed is distinct from expected then raise exception 'TEST: funciones modificadas inesperadas: %',changed; end if;
  if exists(select 1 from views_before_054 b left join pg_views v on v.schemaname='public' and v.viewname=b.viewname
      where v.definition is distinct from b.definition) then
    raise exception 'TEST: la migración alteró vistas públicas';
  end if;
end $$;

do $$ declare e uuid:=current_ff_rooms_edition_id(); kind text; rid uuid; cfg jsonb; draft jsonb; edited jsonb;
  attempt jsonb; receipt text; person uuid; room_row jsonb; before_row jsonb; prizes jsonb; tbl text;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  foreach kind in array array['solo_kills','solo_top','duo_top','duo_kills'] loop
    tbl:=case kind when 'solo_kills' then 'solo_rooms' when 'solo_top' then 'solo_top_rooms' else 'duo_rooms' end;
    draft:=jsonb_build_object('edition_id',e,'name','Editable '||kind,'capacity',10,'entry_price',2,
      'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day','top_prizes',jsonb_build_array(10,5));
    if kind='solo_kills' then draft:=draft||jsonb_build_object('kill_reward',1,'booyah_reward',5); rid:=(manage_solo('create',draft)->>'id')::uuid;
    elsif kind='solo_top' then rid:=(manage_solo_top_room_draft('create',draft)->>'id')::uuid;
    else
      draft:=draft||jsonb_build_object('mode',case when kind='duo_top' then 'top' else 'kills' end);
      if kind='duo_kills' then draft:=draft||jsonb_build_object('top_prizes',jsonb_build_array(),'kill_reward',1,'booyah_reward',5); end if;
      rid:=(manage_duo_room_draft('create',draft)->>'id')::uuid;
    end if;
    cfg:=jsonb_build_object('edition_id',e,'room_kind',kind,'room_id',rid);
    if kind='solo_kills' then perform manage_solo('open',cfg); else perform manage_ff_room('open',cfg); end if;

    -- 1) Sala abierta sin inscritos: se pueden cambiar nombre, cupo, entrada y premios.
    edited:=draft||jsonb_build_object('room_id',rid,'name','Corregida '||kind,'capacity',12,'entry_price',3);
    if kind in('solo_kills','duo_kills') then edited:=edited||jsonb_build_object('kill_reward',0.6,'booyah_reward',4); end if;
    if kind in('solo_top','duo_top') then edited:=edited||jsonb_build_object('top_prizes',jsonb_build_array(20,10,5)); end if;
    if kind='solo_kills' then perform manage_solo('edit',edited);
    elsif kind='solo_top' then perform manage_solo_top_room_draft('edit',edited);
    else perform manage_duo_room_draft('edit',edited); end if;
    execute format('select to_jsonb(r) from public.%I r where id=$1',tbl) into room_row using rid;
    if room_row->>'name'<>'Corregida '||kind or (room_row->>'capacity')::int<>12 or (room_row->>'entry_price')::numeric<>3
       or room_row->>'status'<>'open' then raise exception 'TEST: % no guardó la edición de la sala abierta: %',kind,room_row; end if;
    if kind in('solo_kills','duo_kills') and ((room_row->>'kill_reward')::numeric<>0.6 or (room_row->>'booyah_reward')::numeric<>4) then
      raise exception 'TEST: % no guardó premios por kill/Booyah',kind; end if;
    if kind in('solo_top','duo_top') then
      if kind='solo_top' then select jsonb_agg(amount order by place) into prizes from solo_top_room_prizes where room_id=rid;
      else select jsonb_agg(amount order by place) into prizes from duo_room_prizes where room_id=rid; end if;
      if prizes is distinct from '[20,10,5]'::jsonb or (room_row->>'rewarded_places')::int<>3 then raise exception 'TEST: % no guardó premios por puesto: %',kind,prizes; end if;
    end if;

    -- 2) Bloqueos aun sin inscritos: cierre vencido, cambio de modalidad y eliminación por esta vía.
    perform pg_temp.edit_must_fail(kind,edited||jsonb_build_object('closes_at',now()-interval '1 minute'));
    if kind='duo_top' then perform pg_temp.edit_must_fail(kind,edited||jsonb_build_object('mode','kills','top_prizes',jsonb_build_array())); end if;
    if kind='duo_kills' then perform pg_temp.edit_must_fail(kind,edited||jsonb_build_object('mode','top','kill_reward',0,'booyah_reward',0,'top_prizes',jsonb_build_array(5))); end if;
    if kind<>'solo_kills' then perform pg_temp.edit_must_fail(kind,cfg||jsonb_build_object('confirmation','Corregida '||kind),'delete'); end if;

    -- 3) Con un inscrito pendiente las condiciones quedan fijas y no cambia nada.
    receipt:=gen_random_uuid()::text||'.png';
    insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
    attempt:=cfg||jsonb_build_object('request_id',gen_random_uuid(),'full_name','Nombre prueba','whatsapp','999999999',
      'prize_yape_phone','912345678','nickname','Jugador solo','nickname_1','Jugador uno',
      'nickname_2',case when kind in('solo_kills','solo_top') then null else 'Jugador dos' end,'receipt_path',receipt);
    if kind='solo_kills' then person:=(submit_solo_registration(attempt)->>'id')::uuid;
    else person:=(submit_ff_room_registration(attempt)->>'id')::uuid; end if;
    execute format('select to_jsonb(r) from public.%I r where id=$1',tbl) into before_row using rid;
    perform pg_temp.edit_must_fail(kind,edited||jsonb_build_object('entry_price',1,'name','Cambio tardío'));
    -- La protección de la tabla también lo impide por sí misma (Solo Top y Dúo).
    if kind<>'solo_kills' then
      begin execute format('update public.%I set entry_price=1 where id=$1',tbl) using rid; raise exception 'TEST_FAIL';
      exception when others then if sqlerrm='TEST_FAIL' then raise exception 'TEST: % la tabla aceptó cambiar condiciones con inscritos',kind; end if; end;
    end if;
    if kind='solo_top' then
      begin update solo_top_room_prizes set amount=1 where room_id=rid and place=1; raise exception 'TEST_FAIL';
      exception when others then if sqlerrm='TEST_FAIL' then raise exception 'TEST: premios Solo Top editables con inscritos'; end if; end;
    elsif kind='duo_top' then
      begin update duo_room_prizes set amount=1 where room_id=rid and place=1; raise exception 'TEST_FAIL';
      exception when others then if sqlerrm='TEST_FAIL' then raise exception 'TEST: premios Dúo editables con inscritos'; end if; end;
    end if;
    execute format('select to_jsonb(r) from public.%I r where id=$1',tbl) into room_row using rid;
    if room_row is distinct from before_row then raise exception 'TEST: % cambió con inscritos',kind; end if;

    -- 4) Sala cerrada: tampoco se editan condiciones.
    if kind='solo_kills' then perform manage_solo('close',cfg); else perform manage_ff_room('close',cfg); end if;
    perform pg_temp.edit_must_fail(kind,edited);
  end loop;

  -- 5) Una sala cerrada sin inscritos tampoco se edita (Solo por kills y Dúo).
  rid:=(manage_solo('create',jsonb_build_object('edition_id',e,'name','Cerrada vacía','capacity',10,'entry_price',2,'kill_reward',1,'booyah_reward',5,
    'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day'))->>'id')::uuid;
  cfg:=jsonb_build_object('edition_id',e,'room_id',rid);
  perform manage_solo('open',cfg); perform manage_solo('close',cfg);
  perform pg_temp.edit_must_fail('solo_kills',cfg||jsonb_build_object('name','x x x','capacity',10,'entry_price',9,'kill_reward',1,'booyah_reward',5,
    'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day'));
end $$;
rollback;
