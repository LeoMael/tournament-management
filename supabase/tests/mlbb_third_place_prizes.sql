begin;
do $$
declare e uuid:=current_edition_id(); ids uuid[]:='{}'; t uuid; phase uuid; tp_id uuid; ctx jsonb; batch uuid; i integer;
begin
  for i in 1..4 loop
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
      values('mlbb','TercerPuesto '||i,'Capitan '||i,'987654321','912345678','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into t;
    ids:=array_append(ids,t);
  end loop;
  update prizes set amount=case place when 1 then 200 when 2 then 100 else 50 end where game_key='mlbb';

  insert into stages(game_key,name,type,position,config) values('mlbb','Llaves con 3er puesto','single_elim',1,jsonb_build_object('third_place',true)) returning id into phase;
  -- Semifinales: ganan ids[1] y ids[2]; pierden ids[3] y ids[4].
  insert into matches(stage_id,round,position,status,team_a,team_b,score_a,score_b,winner_id) values
    (phase,1,0,'completed',ids[1],ids[3],2,0,ids[1]),
    (phase,1,1,'completed',ids[2],ids[4],2,1,ids[2]),
    (phase,2,0,'completed',ids[1],ids[2],2,0,ids[1]);
  insert into matches(stage_id,round,position,status,team_a,team_b,best_of) values
    (phase,0,0,'scheduled',ids[3],ids[4],3) returning id into tp_id;

  -- Mientras el 3.º puesto esté pendiente, bloquea confirmación de premios.
  ctx:=team_prize_context(e,'mlbb');
  if ctx->>'blocker' is null then raise exception 'TEST: no bloqueó con partido de 3.º puesto pendiente'; end if;

  -- Al terminar el 3.º puesto (gana ids[4]), third_candidates contiene exclusivamente al ganador del 3.º puesto.
  update matches set status='completed',score_a=1,score_b=2,winner_id=ids[4] where id=tp_id;
  ctx:=team_prize_context(e,'mlbb');
  if ctx->>'blocker' is not null then raise exception 'TEST: bloqueó con 3.º puesto completo: %',ctx->>'blocker'; end if;
  if ctx->'podium'<>to_jsonb(ids[1:2]) then raise exception 'TEST: final mal resuelta con 3.º puesto'; end if;
  if ctx->'third_candidates'<>jsonb_build_array(ids[4]) then raise exception 'TEST: no fijó al ganador del 3.º puesto: %',ctx->'third_candidates'; end if;

  -- Rechaza premiar al perdedor del 3.º puesto (ids[3]).
  begin
    perform confirm_team_prizes(e,'mlbb',phase,array[ids[1],ids[2],ids[3]],'["","",""]',ctx->'prizes');
    raise exception 'TEST: aceptó al perdedor del 3.º puesto';
  exception when raise_exception then
    if sqlerrm not like 'Verifica campeón%' then raise; end if;
  end;

  -- Acepta premiar al ganador del 3.º puesto (ids[4]).
  batch:=confirm_team_prizes(e,'mlbb',phase,array[ids[1],ids[2],ids[4]],'["","",""]',ctx->'prizes');
  if (select registration_id from team_prize_payments where settlement_id=batch and place=3)<>ids[4] then
    raise exception 'TEST: pago del 3.º puesto no corresponde al ganador';
  end if;
end $$;
rollback;
