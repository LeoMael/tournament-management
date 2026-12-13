begin;
-- 055: contador de «Avisar clasificado». Solo suma clics de clasificados de una fase FF creada con «Continuar fase».
create temp table qn_fixture(a uuid,b uuid,outsider uuid,phase uuid,open_phase uuid,stage_before jsonb,reg_before jsonb);
grant select on qn_fixture to authenticated;
do $$ declare a uuid; b uuid; outsider uuid; phase uuid; open_phase uuid; begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Clasificado A','Capitán Uno','987654321','Otra',gen_random_uuid()::text||'.png',15,'approved') returning id into a;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Clasificado B','Capitán Dos','987654322','Otra',gen_random_uuid()::text||'.png',15,'approved') returning id into b;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Eliminado C','Capitán Tres','987654323','Otra',gen_random_uuid()::text||'.png',15,'approved') returning id into outsider;
  insert into stages(game_key,name,type,config) values('ff','Gran final','battle_royale',jsonb_build_object('participants',jsonb_build_array(a,b))) returning id into phase;
  insert into stages(game_key,name,type,config) values('ff','Fase de grupos','battle_royale','{}'::jsonb) returning id into open_phase;
  insert into qn_fixture select a,b,outsider,phase,open_phase,(select to_jsonb(s) from stages s where s.id=phase),(select to_jsonb(r) from registrations r where r.id=a);
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ declare f record; e uuid:=current_edition_id(); saved jsonb; begin
  select * into f from qn_fixture;
  saved:=count_ff_qualified_notice_click(e,f.phase,f.a);
  if (saved->>'click_count')::int<>1 then raise exception 'TEST: admin no cuenta el aviso'; end if;
  saved:=count_ff_qualified_notice_click(e,f.phase,f.a);
  if (saved->>'click_count')::int<>2 then raise exception 'TEST: el contador no suma'; end if;
  if (select count(*) from ff_qualified_notice_clicks where stage_id=f.phase)<>1 then raise exception 'TEST: admin no ve el contador'; end if;
  begin perform count_ff_qualified_notice_click(e,f.phase,f.outsider); raise exception 'TEST: cuenta a un equipo no clasificado';
  exception when others then if sqlerrm not like '%no figura como clasificado%' then raise; end if; end;
  begin perform count_ff_qualified_notice_click(e,f.open_phase,f.a); raise exception 'TEST: cuenta en una fase sin clasificados';
  exception when others then if sqlerrm not like '%no figura como clasificado%' then raise; end if; end;
  begin perform count_ff_qualified_notice_click(gen_random_uuid(),f.phase,f.a); raise exception 'TEST: acepta otra edición';
  exception when others then if sqlerrm not like '%edición cambió%' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$ declare f record; saved jsonb; begin
  select * into f from qn_fixture;
  saved:=count_ff_qualified_notice_click(current_edition_id(),f.phase,f.a);
  if (saved->>'click_count')::int<>3 then raise exception 'TEST: revisor no comparte el contador'; end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ declare f record; begin
  select * into f from qn_fixture;
  if exists(select 1 from ff_qualified_notice_clicks) then raise exception 'TEST: editor ve el contador'; end if;
  begin perform count_ff_qualified_notice_click(current_edition_id(),f.phase,f.b); raise exception 'TEST: editor cuenta avisos';
  exception when others then if sqlerrm not like '%Sin permisos%' then raise; end if; end;
end $$;
reset role;
do $$ declare f record; begin
  select * into f from qn_fixture;
  if (select to_jsonb(s) from stages s where s.id=f.phase) is distinct from f.stage_before then raise exception 'TEST: el contador modifica la fase'; end if;
  if (select to_jsonb(r) from registrations r where r.id=f.a) is distinct from f.reg_before then raise exception 'TEST: el contador modifica el equipo'; end if;
  delete from stages where id=f.phase;
  if exists(select 1 from ff_qualified_notice_clicks where stage_id=f.phase) then raise exception 'TEST: borrar la fase deja contadores'; end if;
end $$;
rollback;
