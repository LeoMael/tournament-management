begin;
create function pg_temp.switch_must_fail(action text,payload jsonb) returns void language plpgsql as $$
begin
  begin
    if action='solo_submit' then perform submit_solo_registration(payload);
    elsif action='ff_submit' then perform submit_ff_room_registration(payload);
    elsif action='solo_open' then perform manage_solo('open',payload);
    else perform manage_ff_room('open',payload); end if;
  exception when others then return; end;
  raise exception 'TEST: se admitió una operación bloqueada: %',action;
end $$;

do $$ declare changed text[]; expected text[]:=array[
    'manage_ff_room_before_results(text,jsonb)','manage_solo(text,jsonb)','set_solo_room_paused(uuid,uuid,boolean)',
    'submit_ff_room_registration(jsonb)','submit_solo_registration(jsonb)'];
begin
  -- Solo cambian las cinco funciones de salas; equipos, individuales, archivo y demás quedan idénticos.
  select array_agg(b.sig order by b.sig) into changed from fn_before_053 b
    left join (select p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) def from pg_proc p where p.pronamespace='public'::regnamespace) a using(sig)
    where a.def is distinct from b.def;
  if changed is distinct from expected then raise exception 'TEST: funciones modificadas inesperadas: %',changed; end if;
  if exists(select 1 from pg_proc p where p.pronamespace='public'::regnamespace and p.oid::regprocedure::text in
      (select unnest(expected)) and p.prosrc ~ 'registration_open|solo_enabled') then
    raise exception 'TEST: una función de salas sigue leyendo los interruptores retirados';
  end if;
  if exists(select 1 from views_before_053 b left join pg_views v on v.schemaname='public' and v.viewname=b.viewname
      where v.definition is distinct from b.definition) then
    raise exception 'TEST: la migración alteró vistas públicas';
  end if;
  -- Permisos públicos conservados.
  if not has_function_privilege('anon','public.submit_solo_registration(jsonb)','execute')
     or not has_function_privilege('anon','public.submit_ff_room_registration(jsonb)','execute') then
    raise exception 'TEST: se perdió el permiso público de inscripción';
  end if;
  if (select registration_open and solo_enabled from tournament_settings where id=1) is distinct from true then
    raise exception 'TEST: la migración no dejó activados los campos legados';
  end if;
end $$;

do $$ declare e uuid:=current_ff_rooms_edition_id(); kind text; rid uuid; cfg jsonb; draft jsonb;
  attempt jsonb; receipt text; person uuid;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  -- Aunque un valor antiguo quedara apagado, las salas ya no dependen de él.
  update tournament_settings set registration_open=false,solo_enabled=false where id=1;
  foreach kind in array array['solo_kills','solo_top','duo_top','duo_kills'] loop
    draft:=jsonb_build_object('edition_id',e,'name','Sin interruptor '||kind,'capacity',3,'entry_price',2,
      'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day','top_prizes',jsonb_build_array(10,5));
    if kind='solo_kills' then rid:=(manage_solo('create',draft||jsonb_build_object('kill_reward',1,'booyah_reward',5))->>'id')::uuid;
    elsif kind='solo_top' then rid:=(manage_solo_top_room_draft('create',draft)->>'id')::uuid;
    else
      draft:=draft||jsonb_build_object('mode',case when kind='duo_top' then 'top' else 'kills' end);
      if kind='duo_kills' then draft:=draft||jsonb_build_object('top_prizes',jsonb_build_array(),'kill_reward',1,'booyah_reward',5); end if;
      rid:=(manage_duo_room_draft('create',draft)->>'id')::uuid;
    end if;
    cfg:=jsonb_build_object('edition_id',e,'room_kind',kind,'room_id',rid);
    receipt:=gen_random_uuid()::text||'.png';
    insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
    attempt:=cfg||jsonb_build_object('request_id',gen_random_uuid(),'full_name','Nombre prueba','whatsapp','999999999',
      'prize_yape_phone','912345678','nickname','Jugador solo','nickname_1','Jugador uno',
      'nickname_2',case when kind in('solo_kills','solo_top') then null else 'Jugador dos' end,'receipt_path',receipt);

    -- Un borrador sigue sin admitir inscripciones.
    perform pg_temp.switch_must_fail(case when kind='solo_kills' then 'solo_submit' else 'ff_submit' end,attempt);
    -- Un cierre propio vencido sigue impidiendo abrir.
    if kind='solo_kills' then update solo_rooms set closes_at=now()-interval '1 minute' where id=rid;
    elsif kind='solo_top' then update solo_top_rooms set closes_at=now()-interval '1 minute' where id=rid;
    else update duo_rooms set closes_at=now()-interval '1 minute' where id=rid; end if;
    perform pg_temp.switch_must_fail(case when kind='solo_kills' then 'solo_open' else 'ff_open' end,cfg);
    if kind='solo_kills' then update solo_rooms set closes_at=now()+interval '1 day' where id=rid;
    elsif kind='solo_top' then update solo_top_rooms set closes_at=now()+interval '1 day' where id=rid;
    else update duo_rooms set closes_at=now()+interval '1 day' where id=rid; end if;

    -- Abrir y reanudar funcionan solo con el estado de la sala.
    if kind='solo_kills' then
      perform manage_solo('open',cfg);
      perform set_solo_room_paused(e,rid,true);
      perform pg_temp.switch_must_fail('solo_submit',attempt);
      perform set_solo_room_paused(e,rid,false);
    else
      perform manage_ff_room('open',cfg);
      perform manage_ff_room('pause',cfg||jsonb_build_object('is_paused',true));
      perform pg_temp.switch_must_fail('ff_submit',attempt);
      perform manage_ff_room('pause',cfg||jsonb_build_object('is_paused',false));
    end if;

    -- Inscripción aceptada e idempotente.
    if kind='solo_kills' then
      person:=(submit_solo_registration(attempt)->>'id')::uuid;
      if (submit_solo_registration(attempt)->>'id')::uuid is distinct from person then raise exception 'TEST: perdió idempotencia Solo'; end if;
    else
      person:=(submit_ff_room_registration(attempt)->>'id')::uuid;
      if (submit_ff_room_registration(attempt)->>'id')::uuid is distinct from person then raise exception 'TEST: perdió idempotencia FF'; end if;
    end if;
    if person is null then raise exception 'TEST: % no registró la inscripción',kind; end if;

    -- Reanudar con el cierre vencido sigue bloqueado.
    if kind='solo_kills' then
      perform set_solo_room_paused(e,rid,true);
      update solo_rooms set closes_at=now()-interval '1 minute' where id=rid;
      begin perform set_solo_room_paused(e,rid,false); raise exception 'TEST_FAIL'; exception when others then
        if sqlerrm='TEST_FAIL' then raise exception 'TEST: Solo reanudó con cierre vencido'; end if; end;
    else
      perform manage_ff_room('pause',cfg||jsonb_build_object('is_paused',true));
      if kind='solo_top' then update solo_top_rooms set closes_at=now()-interval '1 minute' where id=rid;
      else update duo_rooms set closes_at=now()-interval '1 minute' where id=rid; end if;
      begin perform manage_ff_room('pause',cfg||jsonb_build_object('is_paused',false)); raise exception 'TEST_FAIL'; exception when others then
        if sqlerrm='TEST_FAIL' then raise exception 'TEST: % reanudó con cierre vencido',kind; end if; end;
    end if;
  end loop;
end $$;
rollback;
