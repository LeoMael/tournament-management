begin;
create function pg_temp.room_deadline_must_fail(action text,payload jsonb) returns void language plpgsql as $$
begin
  begin
    if action='solo_submit' then perform submit_solo_registration(payload);
    elsif action='ff_submit' then perform submit_ff_room_registration(payload);
    elsif action='solo_open' then perform manage_solo('open',payload);
    else perform manage_ff_room('open',payload); end if;
  exception when others then return; end;
  raise exception 'TEST: se admitió una operación bloqueada: %',action;
end $$;

do $$ declare e uuid:=current_ff_rooms_edition_id(); kind text; rid uuid; cfg jsonb; draft jsonb;
  attempt jsonb; receipt text; person uuid; settings_before jsonb; count_before bigint;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  -- Reproduce el problema real: ambos plazos generales vencidos.
  update tournament_settings set registration_open=true,solo_enabled=true,
    registration_deadline=now()-interval '20 days',ff_rooms_registration_deadline=now()-interval '10 days' where id=1;
  select to_jsonb(s) into settings_before from tournament_settings s where id=1;
  foreach kind in array array['solo_kills','solo_top','duo_top','duo_kills'] loop
    draft:=jsonb_build_object('edition_id',e,'name','Cierre propio '||kind,'capacity',3,'entry_price',2,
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
      'nickname_2',case when kind='solo_kills' or kind='solo_top' then null else 'Jugador dos' end,'receipt_path',receipt);
    -- Un borrador sigue sin admitir inscripciones aun sin plazo global.
    perform pg_temp.room_deadline_must_fail(case when kind='solo_kills' then 'solo_submit' else 'ff_submit' end,attempt);
    -- El interruptor general sigue siendo efectivo para abrir salas.
    update tournament_settings set registration_open=false where id=1;
    perform pg_temp.room_deadline_must_fail(case when kind='solo_kills' then 'solo_open' else 'ff_open' end,cfg);
    update tournament_settings set registration_open=true where id=1;
    if kind='solo_kills' then
      perform manage_solo('open',cfg);
      perform update_solo_room_schedule(e,rid,now()+interval '4 days',now()+interval '3 days');
      perform set_solo_room_paused(e,rid,true);
      perform pg_temp.room_deadline_must_fail('solo_submit',attempt);
      perform set_solo_room_paused(e,rid,false);
    else
      perform manage_ff_room('open',cfg);
      perform manage_ff_room('details',cfg||jsonb_build_object('name','Nueva fecha '||kind,'scheduled_at',now()+interval '4 days','closes_at',now()+interval '3 days'));
      perform manage_ff_room('pause',cfg||jsonb_build_object('is_paused',true));
      perform pg_temp.room_deadline_must_fail('ff_submit',attempt);
      perform manage_ff_room('pause',cfg||jsonb_build_object('is_paused',false));
    end if;
    -- Un cierre propio vencido bloquea la inscripción (no se modifica el plazo global).
    if kind='solo_kills' then update solo_rooms set closes_at=now()-interval '1 minute' where id=rid;
    elsif kind='solo_top' then update solo_top_rooms set closes_at=now()-interval '1 minute' where id=rid;
    else update duo_rooms set closes_at=now()-interval '1 minute' where id=rid; end if;
    perform pg_temp.room_deadline_must_fail(case when kind='solo_kills' then 'solo_submit' else 'ff_submit' end,attempt);
    if kind='solo_kills' then update solo_rooms set closes_at=now()+interval '3 days' where id=rid;
    elsif kind='solo_top' then update solo_top_rooms set closes_at=now()+interval '3 days' where id=rid;
    else update duo_rooms set closes_at=now()+interval '3 days' where id=rid; end if;
    -- Conserva el bloqueo global para el registro, no solo para abrir la sala.
    update tournament_settings set registration_open=false where id=1;
    perform pg_temp.room_deadline_must_fail(case when kind='solo_kills' then 'solo_submit' else 'ff_submit' end,attempt);
    update tournament_settings set registration_open=true where id=1;
    if kind='solo_kills' then
      person:=(submit_solo_registration(attempt)->>'id')::uuid;
      if (submit_solo_registration(attempt)->>'id')::uuid is distinct from person then raise exception 'TEST: perdió idempotencia Solo'; end if;
      perform manage_solo('close',cfg);
    else
      person:=(submit_ff_room_registration(attempt)->>'id')::uuid;
      if (submit_ff_room_registration(attempt)->>'id')::uuid is distinct from person then raise exception 'TEST: perdió idempotencia FF'; end if;
      perform manage_ff_room('close',cfg);
    end if;
    perform pg_temp.room_deadline_must_fail(case when kind='solo_kills' then 'solo_submit' else 'ff_submit' end,attempt||jsonb_build_object('request_id',gen_random_uuid()));
  end loop;
  if settings_before is distinct from (select to_jsonb(s) from tournament_settings s where id=1) then
    raise exception 'TEST: operaciones de salas alteraron la configuración global';
  end if;
end $$;
rollback;
