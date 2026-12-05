begin;
create function pg_temp.pool_must_fail(e uuid,g text,p jsonb,published boolean) returns void language plpgsql as $$
begin
  begin perform save_game_prizes(e,g,p,published); exception when others then return; end;
  raise exception 'TEST: aceptó un guardado inválido';
end $$;
do $$ declare e uuid:=current_edition_id(); payload jsonb; previous jsonb; other_game jsonb; result jsonb; value jsonb;
begin
  if (select snapshot from automatic_pool_before) is distinct from jsonb_build_object(
    'prizes',(select jsonb_agg(to_jsonb(p) order by id) from prizes p),
    'pools',(select jsonb_agg(to_jsonb(p) order by game_key) from game_prize_pools p),
    'payments',(select jsonb_agg(to_jsonb(p) order by id) from team_prize_payments p)) then raise exception 'TEST: la migración modifica datos existentes'; end if;
  payload:='[{"place":1,"amount":140,"label":"CAMPEÓN","additional":"Trofeo","description":"Primer puesto","is_announced":true},{"place":2,"amount":80,"label":"SUBCAMPEÓN","additional":"","description":"","is_announced":false},{"place":3,"amount":40,"label":"TERCER LUGAR","additional":"","description":"","is_announced":true}]';
  select jsonb_build_object('prizes',(select jsonb_agg(to_jsonb(p) order by id) from prizes p where game_key='mlbb'),'pool',(select to_jsonb(p) from game_prize_pools p where game_key='mlbb')) into other_game;
  result:=save_game_prizes(e,'ff',payload,true);
  if (result->>'total')::numeric<>260 or not exists(select 1 from game_prize_pools where game_key='ff' and amount=260 and is_announced) then raise exception 'TEST: no sincroniza bolsa con premios'; end if;
  if not exists(select 1 from prizes where game_key='ff' and place=1 and amount=140 and reward_text='S/ 140.00 + Trofeo') then raise exception 'TEST: deriva mal el premio'; end if;
  if other_game is distinct from jsonb_build_object('prizes',(select jsonb_agg(to_jsonb(p) order by id) from prizes p where game_key='mlbb'),'pool',(select to_jsonb(p) from game_prize_pools p where game_key='mlbb')) then raise exception 'TEST: FF modifica MLBB'; end if;
  select jsonb_build_object('prizes',(select jsonb_agg(to_jsonb(p) order by id) from prizes p),'pools',(select jsonb_agg(to_jsonb(p) order by game_key) from game_prize_pools p)) into previous;
  -- El tercer premio falla después de procesar los dos primeros: todo se revierte.
  foreach value in array array[
    jsonb_set(payload,'{2,amount}','-1'),jsonb_set(payload,'{2,amount}','0.123'),
    jsonb_set(payload,'{2,place}','1'),jsonb_set(payload,'{2,label}','""'),
    jsonb_set(payload,'{2,is_announced}','null'),jsonb_set(payload,'{2,amount}','1000000'),
    '[]'::jsonb,'null'::jsonb] loop
    perform pg_temp.pool_must_fail(e,'ff',value,true);
    if previous is distinct from jsonb_build_object('prizes',(select jsonb_agg(to_jsonb(p) order by id) from prizes p),'pools',(select jsonb_agg(to_jsonb(p) order by game_key) from game_prize_pools p)) then raise exception 'TEST: guardado parcial'; end if;
  end loop;
  perform pg_temp.pool_must_fail(gen_random_uuid(),'ff',payload,true);
  perform pg_temp.pool_must_fail(e,'otro',payload,true);
  perform pg_temp.pool_must_fail(e,'ff',payload,null);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  perform pg_temp.pool_must_fail(e,'ff',payload,true);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
  perform pg_temp.pool_must_fail(e,'ff',payload,true);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  insert into prizes(game_key,place,label,amount,reward_text,is_announced) values('ff',4,'Puesto anterior',5,'S/ 5.00',false);
  result:=save_game_prizes(e,'ff',payload,false);
  if (result->>'total')::numeric<>265 or not exists(select 1 from prizes where game_key='ff' and place=4 and amount=5) then raise exception 'TEST: elimina puesto antiguo o lo omite del total'; end if;
  if exists(select 1 from game_prize_pools where game_key='ff' and is_announced) then raise exception 'TEST: no oculta bolsa'; end if;
  payload:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(payload,'{0,amount}','0.1'),'{1,amount}','0.2'),'{2,amount}','0'),'{2,is_announced}','false');
  result:=save_game_prizes(e,'mlbb',payload,true);
  if (result->>'total')::numeric<>0.30 then raise exception 'TEST: redondea mal céntimos'; end if;
  if has_function_privilege('anon','public.save_game_prizes(uuid,text,jsonb,boolean)','execute') then raise exception 'TEST: acceso anónimo'; end if;
end $$;
rollback;
