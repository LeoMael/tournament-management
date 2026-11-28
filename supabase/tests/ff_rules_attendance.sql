begin;
do $$ declare e uuid:=current_edition_id(); ids uuid[]:='{}'; reg uuid; s uuid; m uuid; ml uuid; mm uuid; i integer; baseline jsonb; rows jsonb; out jsonb;
begin
  for i in 1..4 loop
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Asistencia '||i,'Capitán','987654321','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into reg;
    ids:=array_append(ids,reg);
  end loop;
  insert into stages(game_key,name,type,config,published) values('ff','Clasificatoria','battle_royale',jsonb_build_object('br_tiebreak_mode','qualifier','rooms',2,'participants',to_jsonb(ids),'room_of',jsonb_build_object(ids[1]::text,1,ids[2]::text,1,ids[3]::text,2,ids[4]::text,2),'placement_points','[12,9,8,7,6,5,4,3,2,1,0,0]'::jsonb,'kill_points',1),true) returning id into s;
  insert into matches(stage_id,round,position) values(s,1,0) returning id into m;
  rows:=jsonb_build_array(jsonb_build_object('registration_id',ids[1],'placement',1,'kills',3,'points',9999),jsonb_build_object('registration_id',ids[2],'placement',null,'kills',0,'absent',true));
  out:=save_ff_match_results(e,m,rows,'[]');
  if (out->>'completed')::boolean or (select points from match_results where match_id=m and registration_id=ids[1])<>15 then raise exception 'TEST: puntaje servidor o sala incompleta incorrectos'; end if;
  if not exists(select 1 from public_match_results where match_id=m and registration_id=ids[2] and absent and placement is null and points=0 and kills=0) then raise exception 'TEST: ausencia no llega a proyección pública sin inventar puesto'; end if;
  select jsonb_agg(jsonb_build_object('registration_id',registration_id,'placement',placement,'kills',kills,'points',points,'absent',absent) order by registration_id) into baseline from match_results where match_id=m;
  begin perform save_ff_match_results(e,m,'[]','[]'); raise exception 'TEST: acepta edición concurrente';
  exception when raise_exception then if sqlerrm<>'Otro árbitro modificó esta partida. Cierra y vuelve a abrir antes de guardar.' then raise; end if; end;
  begin perform save_ff_match_results(e,m,rows||jsonb_build_array(jsonb_build_object('registration_id',ids[2],'placement',2,'kills',0)),baseline); raise exception 'TEST: acepta equipo duplicado';
  exception when raise_exception then if sqlerrm<>'Equipo inválido o repetido' then raise; end if; end;
  if baseline is distinct from (select jsonb_agg(jsonb_build_object('registration_id',registration_id,'placement',placement,'kills',kills,'points',points,'absent',absent) order by registration_id) from match_results where match_id=m) then raise exception 'TEST: error borra resultados'; end if;
  rows:=rows||jsonb_build_array(jsonb_build_object('registration_id',ids[3],'placement',1,'kills',0),jsonb_build_object('registration_id',ids[4],'placement',null,'kills',0,'absent',true));
  out:=save_ff_match_results(e,m,rows,baseline);
  if not (out->>'completed')::boolean or (select status from matches where id=m)<>'completed' then raise exception 'TEST: ausencias impiden finalizar salas'; end if;
  begin update match_results set points=1 where match_id=m and absent; raise exception 'TEST: ausencia con puntos'; exception when check_violation then null; end;
  begin update match_results set absent=false where match_id=m and absent; raise exception 'TEST: participante sin puesto'; exception when check_violation then null; end;
  insert into stages(game_key,name,type) values('mlbb','MOBA intacto','groups') returning id into ml;
  insert into matches(stage_id,round,position) values(ml,1,0) returning id into mm;
  begin insert into match_results(match_id,registration_id,placement,kills,points,absent) values(mm,ids[1],null,0,0,true); raise exception 'TEST: ausencia FF aplicada a MOBA';
  exception when raise_exception then if sqlerrm<>'Las ausencias de escuadras solo se registran en partidas Free Fire' then raise; end if; end;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin
  begin perform save_ff_match_results(current_edition_id(),gen_random_uuid(),'[]','[]'); raise exception 'TEST: editor modifica resultados'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform save_ff_match_results(current_edition_id(),gen_random_uuid(),'[]','[]'); raise exception 'TEST: anon modifica resultados'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
