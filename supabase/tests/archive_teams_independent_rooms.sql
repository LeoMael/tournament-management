begin;
do $$
declare e uuid:=current_edition_id(); legacy uuid; person uuid; created jsonb; cfg jsonb; payload jsonb; receipt text;
  kind text; rid uuid; configs jsonb:='[]'; item jsonb; one uuid; two uuid; results jsonb; i integer:=0;
  rooms_before jsonb; settings_before jsonb; payment record; preview jsonb;
begin
  update tournament_settings set registration_open=true,solo_enabled=true,registration_deadline=now()+interval '20 days',ff_rooms_registration_deadline=now()+interval '20 days' where id=1;
  insert into solo_rooms(name,scheduled_at,closes_at,capacity,entry_price,kill_reward,booyah_reward,status)
    values('Sala independiente Solo',now()+interval '2 days',now()+interval '1 day',4,2,1,10,'open') returning id into legacy;
  insert into solo_registrations(room_id,request_id,request_fingerprint,full_name,whatsapp,nickname,receipt_path,amount_due,status)
    values(legacy,gen_random_uuid(),'independiente','Jugador prueba','999999999','Solo separado',gen_random_uuid()::text||'.png',2,'pending') returning id into person;
  perform save_solo_room_access(e,legacy,'SALA-LEGACY','SECRETO-SOLO');
  foreach kind in array array['solo_top','duo_top','duo_kills'] loop
    i:=i+1;
    payload:=jsonb_build_object('edition_id',e,'name','Sala independiente '||kind,'capacity',3,'entry_price',4,'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day','top_prizes',jsonb_build_array(10,5));
    if kind='solo_top' then created:=manage_solo_top_room_draft('create',payload);
    else
      payload:=payload||jsonb_build_object('mode',case when kind='duo_top' then 'top' else 'kills' end);
      if kind='duo_kills' then payload:=payload||jsonb_build_object('top_prizes',jsonb_build_array(),'kill_reward',1,'booyah_reward',10); end if;
      created:=manage_duo_room_draft('create',payload);
    end if;
    rid:=(created->>'id')::uuid;
    cfg:=jsonb_build_object('edition_id',e,'room_kind',kind,'room_id',rid);
    perform manage_ff_room('open',cfg);
    perform save_ff_room_access(e,kind,rid,'SALA-NUEVA','SECRETO-DUO');
    receipt:=gen_random_uuid()::text||'.png';
    insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
    one:=(submit_ff_room_registration(cfg||jsonb_build_object('request_id',gen_random_uuid(),'full_name','Nombre prueba','whatsapp',(900000000+i)::text,'prize_yape_phone','912345678','nickname_1','Jugador inicial','nickname_2',case when kind='solo_top' then null else 'Pareja inicial' end,'receipt_path',receipt))->>'id')::uuid;
    configs:=configs||jsonb_build_array(cfg||jsonb_build_object('one',one));
  end loop;
  select jsonb_build_object('solo',(select to_jsonb(x) from solo_rooms x where id=legacy),'new',(select jsonb_agg(to_jsonb(x) order by id) from ff_room_registrations x)) into rooms_before;
  select to_jsonb(x) into settings_before from tournament_settings x where id=1;
  preview:=edition_finish_preview();
  if exists(select 1 from jsonb_each_text(preview->'blockers') where value::int>0) or preview->'counts' ? 'salas_solo' then raise exception 'TEST: las salas bloquean cierre de equipos: %',preview; end if;
  if exists(select 1 from jsonb_each_text(edition_close_preview()->'blockers') where value::int>0) then raise exception 'TEST: salas bloquean archivo de equipos'; end if;
  perform finish_tournament_edition(e,(select name from tournament_editions where id=e));
  if settings_before is distinct from (select to_jsonb(x) from tournament_settings x where id=1) then raise exception 'TEST: cambia ajustes de salas'; end if;
  if rooms_before is distinct from jsonb_build_object('solo',(select to_jsonb(x) from solo_rooms x where id=legacy),'new',(select jsonb_agg(to_jsonb(x) order by id) from ff_room_registrations x)) then raise exception 'TEST: cambia salas o inscripciones'; end if;
  if current_edition_id()<>e or current_edition_lifecycle()->>'finish_scope'<>'teams' then raise exception 'TEST: cambia edición de salas'; end if;
  -- Fallo en medio del archivo revierte TODO, sin tocar salas ni edición activa.
  execute 'create function pg_temp.fail_new_edition() returns trigger language plpgsql as $body$ begin raise exception ''fallo intencional''; end $body$';
  execute 'create trigger test_fail_archive before insert on tournament_editions for each row execute function pg_temp.fail_new_edition()';
  begin
    perform close_tournament_edition(e,(select name from tournament_editions where id=e),'Siguiente prueba',now()+interval '30 days');
    raise exception 'TEST: no detectó fallo';
  exception when raise_exception then if sqlerrm<>'fallo intencional' then raise; end if; end;
  if current_edition_id()<>e or exists(select 1 from tournament_archive_records where edition_id=e) then raise exception 'TEST: archivo parcial'; end if;
  execute 'drop trigger test_fail_archive on tournament_editions';
  perform close_tournament_edition(e,(select name from tournament_editions where id=e),'Siguiente prueba',now()+interval '30 days');
  if current_edition_id()=e or current_ff_rooms_edition_id()<>e then raise exception 'TEST: contexto de salas incorrecto'; end if;
  if not exists(select 1 from solo_room_access where room_id=legacy and room_password='SECRETO-SOLO') or (select count(*) from ff_room_access where room_password='SECRETO-DUO')<>3 then raise exception 'TEST: pierde accesos privados'; end if;
  execute 'set local role authenticated';
  execute 'set local request.jwt.claim.sub=''00000000-0000-0000-0000-000000000002''';
  if (select count(*) from ff_room_access where room_password='SECRETO-DUO')<>3 then raise exception 'TEST: revisor pierde accesos a salas'; end if;
  execute 'reset role';
  execute 'set local request.jwt.claim.sub=''00000000-0000-0000-0000-000000000001''';
  if rooms_before is distinct from jsonb_build_object('solo',(select to_jsonb(x) from solo_rooms x where id=legacy),'new',(select jsonb_agg(to_jsonb(x) order by id) from ff_room_registrations x)) then raise exception 'TEST: archivo modifica salas o jugadores'; end if;
  if (select ff_rooms_registration_deadline from tournament_settings where id=1) is distinct from (settings_before->>'ff_rooms_registration_deadline')::timestamptz then raise exception 'TEST: cambia plazo de salas'; end if;
  if exists(select 1 from tournament_archive_records where edition_id=e and source ~ '(solo|duo|ff_room)') then raise exception 'TEST: archiva salas'; end if;
  if exists(select 1 from tournament_archive_public where edition_id=e and data::text ~ 'public_(solo|ff_room)') then raise exception 'TEST: publica salas en torneo histórico'; end if;
  if not exists(select 1 from public_solo_rooms where id=legacy) or (select count(*) from public_ff_rooms where edition_id=e)<3 then raise exception 'TEST: desaparecen salas públicas'; end if;
  if exists(select 1 from games where is_open or live) then raise exception 'TEST: abre siguiente torneo'; end if;
  begin update tournament_settings set ff_rooms_edition_id=current_edition_id() where id=1; raise exception 'TEST: cambia contexto';
  exception when raise_exception then if sqlerrm like 'TEST:%' then raise; end if; end;
  -- El administrador puede habilitar/deshabilitar salas sin reabrir los juegos.
  update tournament_settings set registration_open=false;
  update tournament_settings set registration_open=true;
  -- Solo por kills: revisar, jugar, guardar, finalizar y pagar tras cerrar equipos.
  perform manage_solo('review',jsonb_build_object('edition_id',e,'room_id',legacy,'registration_id',person,'status','approved'));
  perform manage_solo('close',jsonb_build_object('edition_id',e,'room_id',legacy));
  perform manage_solo('start',jsonb_build_object('edition_id',e,'room_id',legacy));
  perform save_solo_results(e,legacy,jsonb_build_array(jsonb_build_object('registration_id',person,'kills',1,'booyah',true)));
  perform manage_solo('finish',jsonb_build_object('edition_id',e,'room_id',legacy));
  for payment in select p.* from solo_payments p where p.registration_id=person and p.amount>0 loop
    perform manage_solo('pay',jsonb_build_object('edition_id',e,'room_id',legacy,'payment_id',payment.id,'reference','Pago de prueba'));
  end loop;
  -- Cada modalidad nueva admite inscripción, aprobación, resultados y pagos.
  i:=0;
  for item in select value from jsonb_array_elements(configs) loop
    i:=i+1; kind:=item->>'room_kind'; rid:=(item->>'room_id')::uuid; one:=(item->>'one')::uuid;
    cfg:=item-'one';
    receipt:=gen_random_uuid()::text||'.png';
    insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
    two:=(submit_ff_room_registration(cfg||jsonb_build_object('request_id',gen_random_uuid(),'full_name','Otra persona','whatsapp',(900000010+i)::text,'prize_yape_phone','912345678','nickname_1','Jugador posterior','nickname_2',case when kind='solo_top' then null else 'Pareja posterior' end,'receipt_path',receipt))->>'id')::uuid;
    perform review_ff_room_registration(e,kind,rid,one,'approved','');
    perform review_ff_room_registration(e,kind,rid,two,'approved','');
    perform manage_ff_room('close',cfg);
    perform manage_ff_room('start',cfg);
    results:=jsonb_build_array(jsonb_build_object('registration_id',one,'placement',1,'kills_1',2,'kills_2',0,'booyah',true),jsonb_build_object('registration_id',two,'placement',2,'kills_1',0,'kills_2',0,'booyah',false));
    perform save_ff_room_results(e,kind,rid,results);
    perform manage_ff_room('finish',cfg);
    if exists(select 1 from jsonb_each_text(edition_finish_preview()->'blockers') where value::int>0) then raise exception 'TEST: pagos de sala bloquean torneo terminado'; end if;
    for payment in select * from ff_room_payments where room_id=rid and amount>0 loop
      perform pay_ff_room_payment(e,payment.id,payment.amount,'912345678','Prueba independiente');
    end loop;
    if not exists(select 1 from public_ff_room_results where room_id=rid and room_kind=kind) then raise exception 'TEST: pierde resultados públicos de sala'; end if;
  end loop;
  created:=manage_solo('create',jsonb_build_object('edition_id',e,'name','Sala posterior al torneo','capacity',4,'entry_price',2,'kill_reward',1,'booyah_reward',10,'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day'));
  rid:=(created->>'id')::uuid;
  perform delete_empty_solo_room(e,rid);
  created:=manage_solo('create',jsonb_build_object('edition_id',e,'name','Otra sala posterior','capacity',4,'entry_price',2,'kill_reward',1,'booyah_reward',10,'scheduled_at',now()+interval '2 days','closes_at',now()+interval '1 day'));
  rid:=(created->>'id')::uuid;
  perform manage_solo('open',jsonb_build_object('edition_id',e,'room_id',rid));
  receipt:=gen_random_uuid()::text||'.png';
  insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
  perform submit_solo_registration(jsonb_build_object('edition_id',e,'room_id',rid,'request_id',gen_random_uuid(),'full_name','Solo posterior','whatsapp','987654321','nickname','Posterior','receipt_path',receipt));
  -- Una segunda rotación tampoco pierde las salas ni su histórico de premios.
  perform close_tournament_edition(current_edition_id(),(select name from tournament_editions where id=current_edition_id()),'Tercera edición',now()+interval '40 days');
  if current_ff_rooms_edition_id()<>e or not exists(select 1 from public_solo_results where id=person) then raise exception 'TEST: segunda rotación pierde salas'; end if;
  if exists(select 1 from public_ff_room_results where to_jsonb(public_ff_room_results)::text ~ 'SECRET|912345678') then raise exception 'TEST: filtra datos privados'; end if;
end $$;
rollback;
