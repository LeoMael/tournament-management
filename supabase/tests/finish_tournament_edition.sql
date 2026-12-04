-- Solo base aislada de pruebas; nunca ejecuta acciones sobre producción.
begin;
do $$
declare e uuid:=current_edition_id(); ids uuid[]:='{}'; t uuid; s uuid; m uuid; batch uuid; ctx jsonb; before_rows jsonb; after_rows jsonb; finished timestamptz; result jsonb; i integer; n integer;
begin
  for i in 1..3 loop
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
      values('ff','Finalizar equipo '||i,'Contacto prueba','987654321','912345678','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into t;
    ids:=array_append(ids,t);
  end loop;
  insert into stages(game_key,name,type,position,published,config)
    values('ff','Final para cierre','battle_royale',10,true,jsonb_build_object('participants',to_jsonb(ids),'podium',to_jsonb(ids),'champion',ids[1])) returning id into s;
  insert into matches(stage_id,round,position,status) values(s,1,0,'completed') returning id into m;
  for i in 1..3 loop
    insert into match_results(match_id,registration_id,placement,kills,points) values(m,ids[i],i,3-i,15-i);
  end loop;
  update prizes set amount=case place when 1 then 140 when 2 then 80 else 40 end where game_key='ff';
  begin perform finish_tournament_edition(e,'incorrecto'); raise exception 'TEST: confirma otro nombre';
  exception when raise_exception then if sqlerrm not like 'Escribe el nombre exacto%' then raise; end if; end;
  begin perform finish_tournament_edition(e,(select name from tournament_editions where id=e)); raise exception 'TEST: finaliza premios sin confirmar';
  exception when raise_exception then if sqlerrm not like 'Resuelve los pendientes%' then raise; end if; end;
  ctx:=team_prize_context(e,'ff');
  batch:=confirm_team_prizes(e,'ff',s,ids,'["","",""]',ctx->'prizes');
  begin perform finish_tournament_edition(e,(select name from tournament_editions where id=e)); raise exception 'TEST: finaliza con premios pendientes';
  exception when raise_exception then if sqlerrm not like 'Resuelve los pendientes%' then raise; end if; end;
  update team_prize_payments set paid_at=now() where settlement_id=batch;
  update tournament_settings set registration_open=true,solo_enabled=true where id=1;
  update games set is_open=true,live=true;
  update individual_settings set is_open=true;
  select jsonb_build_object('registrations',(select jsonb_agg(to_jsonb(x) order by id) from registrations x),
    'results',(select jsonb_agg(to_jsonb(x) order by registration_id) from match_results x),
    'payments',(select jsonb_agg(to_jsonb(x) order by id) from team_prize_payments x)) into before_rows;
  select count(*) into n from tournament_editions;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  begin perform finish_tournament_edition(e,(select name from tournament_editions where id=e)); raise exception 'TEST: revisor finaliza';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  result:=finish_tournament_edition(e,(select name from tournament_editions where id=e));
  finished:=(result->>'finished_at')::timestamptz;
  if finished is null or current_edition_id()<>e or (select count(*) from tournament_editions)<>n or exists(select 1 from tournament_archive_records where edition_id=e) then raise exception 'TEST: finaliza creando o archivando edición'; end if;
  if exists(select 1 from games where is_open or live) or exists(select 1 from individual_settings where is_open) then raise exception 'TEST: deja inscripciones o emisiones de equipos abiertas'; end if;
  if current_edition_lifecycle()->>'finish_scope'='teams' then
    if not exists(select 1 from tournament_settings where registration_open and solo_enabled) then raise exception 'TEST: cambia interruptores de salas'; end if;
  elsif exists(select 1 from tournament_settings where registration_open or solo_enabled) then raise exception 'TEST: cierre anterior deja interruptores abiertos'; end if;
  select jsonb_build_object('registrations',(select jsonb_agg(to_jsonb(x) order by id) from registrations x),
    'results',(select jsonb_agg(to_jsonb(x) order by registration_id) from match_results x),
    'payments',(select jsonb_agg(to_jsonb(x) order by id) from team_prize_payments x)) into after_rows;
  if before_rows is distinct from after_rows then raise exception 'TEST: altera datos al finalizar'; end if;
  if not exists(select 1 from public_stages where id=s) or not exists(select 1 from public_match_results where match_id=m) then raise exception 'TEST: oculta los resultados públicos'; end if;
  if (finish_tournament_edition(e,(select name from tournament_editions where id=e))->>'finished_at')::timestamptz<>finished then raise exception 'TEST: no es idempotente'; end if;
  begin update games set is_open=true; raise exception 'TEST: reabre inscripción';
  exception when raise_exception then if sqlerrm not like '%finalizad%' then raise; end if; end;
  begin update match_results set kills=99 where match_id=m; raise exception 'TEST: modifica resultados';
  exception when raise_exception then if sqlerrm not like '%finalizad%' then raise; end if; end;
  begin update team_prize_payments set amount=1 where settlement_id=batch; raise exception 'TEST: modifica pagos';
  exception when raise_exception then if sqlerrm not like '%finalizad%' then raise; end if; end;
  execute 'set local role anon';
  result:=current_edition_lifecycle();
  if result->>'id'<>e::text or result->>'finished_at' is null or exists(select 1 from jsonb_object_keys(result) k where k not in('id','name','finished_at','finish_scope','archive_scope')) or (result ? 'archive_scope' and result->>'archive_scope'<>'teams') then raise exception 'TEST: estado público incorrecto'; end if;
  execute 'reset role';
  perform close_tournament_edition(e,(select name from tournament_editions where id=e),'Segunda edición después del cierre',now()+interval '30 days');
  if current_edition_id()=e or exists(select 1 from tournament_editions where id=current_edition_id() and finished_at is not null) then raise exception 'TEST: siguiente edición finalizada'; end if;
  if not exists(select 1 from tournament_editions where id=e and status='archived' and closed_at=finished) then raise exception 'TEST: pierde fecha al archivar'; end if;
  if (select count(*) from tournament_archive_records where edition_id=e and source='team_prize_payments')<>3 then raise exception 'TEST: pierde archivo de pagos'; end if;
end $$;
rollback;
