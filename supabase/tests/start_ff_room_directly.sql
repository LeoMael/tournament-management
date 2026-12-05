begin;
create function pg_temp.start_room_state(kind text,rid uuid) returns jsonb language plpgsql as $$
begin
  if kind='solo_kills' then return (select to_jsonb(r) from solo_rooms r where id=rid); end if;
  return ff_room_data(kind,rid);
end $$;
create function pg_temp.start_room_must_fail(e uuid,kind text,rid uuid) returns void language plpgsql as $$
begin
  begin perform start_ff_room_directly(e,kind,rid);
  exception when others then return; end;
  raise exception 'TEST: inició una sala inválida';
end $$;
do $$ declare e uuid:=current_ff_rooms_edition_id(); kind text; variant text; rid uuid; person uuid;
  payload jsonb; before_room jsonb; before_people jsonb; results_before bigint; payments_before bigint; receipt text;
begin
  update tournament_settings set registration_open=true,solo_enabled=true,ff_rooms_registration_deadline=now()+interval '20 days' where id=1;
  select (select count(*) from solo_results)+(select count(*) from ff_room_results) into results_before;
  select (select count(*) from solo_payments)+(select count(*) from ff_room_payments) into payments_before;
  foreach kind in array array['solo_kills','solo_top','duo_top','duo_kills'] loop
    foreach variant in array array['open','paused','closed'] loop
      payload:=jsonb_build_object('edition_id',e,'name','Inicio '||kind||' '||variant,'capacity',3,'entry_price',2,'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day','top_prizes',jsonb_build_array(10,5));
      if kind='solo_kills' then rid:=(manage_solo('create',payload||jsonb_build_object('kill_reward',1,'booyah_reward',5))->>'id')::uuid;
      elsif kind='solo_top' then rid:=(manage_solo_top_room_draft('create',payload)->>'id')::uuid;
      else
        payload:=payload||jsonb_build_object('mode',case when kind='duo_top' then 'top' else 'kills' end);
        if kind='duo_kills' then payload:=payload||jsonb_build_object('top_prizes',jsonb_build_array(),'kill_reward',1,'booyah_reward',5); end if;
        rid:=(manage_duo_room_draft('create',payload)->>'id')::uuid;
      end if;
      payload:=jsonb_build_object('edition_id',e,'room_kind',kind,'room_id',rid);
      perform pg_temp.start_room_must_fail(e,kind,rid);
      if pg_temp.start_room_state(kind,rid)->>'status'<>'draft' then raise exception 'TEST: alteró un borrador'; end if;
      if kind='solo_kills' then perform manage_solo('open',payload); else perform manage_ff_room('open',payload); end if;
      before_room:=pg_temp.start_room_state(kind,rid);
      perform pg_temp.start_room_must_fail(e,kind,rid);
      if before_room is distinct from pg_temp.start_room_state(kind,rid) then raise exception 'TEST: cerró una sala sin aprobados'; end if;
      if kind='solo_kills' then
        insert into solo_registrations(room_id,request_id,request_fingerprint,full_name,whatsapp,nickname,receipt_path,amount_due,status)
          values(rid,gen_random_uuid(),'inicio','Nombre prueba','999999999','Jugador prueba',gen_random_uuid()::text||'.png',2,'pending') returning id into person;
      else
        receipt:=gen_random_uuid()::text||'.png';
        insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
        person:=(submit_ff_room_registration(payload||jsonb_build_object('request_id',gen_random_uuid(),'full_name','Nombre prueba','whatsapp','999999999','prize_yape_phone','988888888','nickname_1','Jugador prueba','nickname_2',case when kind='solo_top' then null else 'Pareja prueba' end,'receipt_path',receipt))->>'id')::uuid;
      end if;
      if variant='paused' then
        if kind='solo_kills' then perform set_solo_room_paused(e,rid,true);
        else perform manage_ff_room('pause',payload||jsonb_build_object('is_paused',true)); end if;
      elsif variant='closed' then
        if kind='solo_kills' then perform manage_solo('close',payload); else perform manage_ff_room('close',payload); end if;
      end if;
      before_room:=pg_temp.start_room_state(kind,rid);
      perform pg_temp.start_room_must_fail(e,kind,rid);
      if before_room is distinct from pg_temp.start_room_state(kind,rid) then raise exception 'TEST: cambió el estado o la pausa con pendientes'; end if;
      if kind='solo_kills' then
        perform manage_solo('review',payload||jsonb_build_object('registration_id',person,'status','approved'));
        select to_jsonb(r) into before_people from solo_registrations r where id=person;
      else
        perform review_ff_room_registration(e,kind,rid,person,'approved','');
        select to_jsonb(r) into before_people from ff_room_registrations r where id=person;
      end if;
      perform pg_temp.start_room_must_fail(gen_random_uuid(),kind,rid);
      perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
      if ff_room_direct_start_available() then raise exception 'TEST: ofrece controles a editor'; end if;
      perform pg_temp.start_room_must_fail(e,kind,rid);
      perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
      if not ff_room_direct_start_available() then raise exception 'TEST: oculta función a revisor'; end if;
      perform start_ff_room_directly(e,kind,rid);
      perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
      if pg_temp.start_room_state(kind,rid)->>'status'<>'playing' then raise exception 'TEST: no inició'; end if;
      if (before_room-array['status','is_paused','updated_at']) is distinct from (pg_temp.start_room_state(kind,rid)-array['status','is_paused','updated_at']) then raise exception 'TEST: modificó condiciones de la sala % %',kind,variant; end if;
      if kind='solo_kills' then
        if before_people is distinct from (select to_jsonb(r) from solo_registrations r where id=person) then raise exception 'TEST: altera inscripción o slot Solo'; end if;
      else
        if before_people is distinct from (select to_jsonb(r) from ff_room_registrations r where id=person) then raise exception 'TEST: altera inscripción o slot'; end if;
      end if;
      perform pg_temp.start_room_must_fail(e,kind,rid);
    end loop;
  end loop;
  if results_before<>(select count(*) from solo_results)+(select count(*) from ff_room_results)
    or payments_before<>(select count(*) from solo_payments)+(select count(*) from ff_room_payments) then raise exception 'TEST: generó resultados o pagos al iniciar'; end if;
  if has_function_privilege('anon','public.start_ff_room_directly(uuid,text,uuid)','execute') then raise exception 'TEST: permite acceso anónimo'; end if;
end $$;
rollback;
