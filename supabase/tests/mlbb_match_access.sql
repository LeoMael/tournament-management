begin;
do $$
declare e uuid:=current_edition_id(); a uuid; b uuid; c uuid; fs uuid; ms uuid; ft uuid; mt uuid; mt2 uuid; event uuid;
  payload jsonb; result jsonb; old jsonb; revision uuid; regs jsonb; stages_before jsonb; matches_before jsonb;
begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
    values('mlbb','Equipo A','Capitán A','987654321','999999999','Otra',gen_random_uuid()::text||'.png',20,'approved') returning id into a;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('mlbb','Equipo B','Capitán B','987654322','Otra',gen_random_uuid()::text||'.png',20,'approved') returning id into b;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('mlbb','Equipo C','Capitán C','987654323','Otra',gen_random_uuid()::text||'.png',20,'approved') returning id into c;
  insert into stages(game_key,name,type) values('mlbb','Eliminatorias','single_elim') returning id into ms;
  insert into stages(game_key,name,type) values('ff','FF intacto','battle_royale') returning id into fs;
  insert into matches(stage_id,round,position) values(fs,1,0) returning id into ft;
  insert into matches(stage_id,round,position,team_a,team_b,best_of) values(ms,1,0,a,b,3) returning id into mt;
  insert into matches(stage_id,round,position,team_a,team_b) values(ms,1,1,b,c) returning id into mt2;
  insert into schedule_events(game_key,title,starts_at) values('mlbb','Bloque 1','2026-11-28 18:00-05') returning id into event;
  perform save_team_assignment_link(e,ms,null,mt,event,null);
  select jsonb_agg(to_jsonb(r) order by id) into regs from registrations r;
  select jsonb_agg(to_jsonb(s) order by id) into stages_before from stages s;
  select jsonb_agg(to_jsonb(m) order by id) into matches_before from matches m;
  payload:=get_mlbb_match_access(e,mt);
  if payload->'access'<>'null'::jsonb or jsonb_array_length(payload->'teams')<>2 then raise exception 'TEST: acceso inicial incorrecto'; end if;
  if (payload->'match'->>'scheduled_at')::timestamptz<>'2026-11-28 18:00-05'::timestamptz then raise exception 'TEST: no reutiliza cronograma'; end if;
  payload:=save_mlbb_match_access(e,mt,' 123456 ',' clave-MLBB-040 ',null,payload->>'context_hash');
  revision:=(payload->'access'->>'revision')::uuid;
  if payload->'access'->>'room_password'<>'clave-MLBB-040' or not (payload->'access'->>'for_current_teams')::boolean then raise exception 'TEST: no guarda credenciales'; end if;
  if payload::text like '%prize_yape_phone%' or payload::text like '%999999999%' then raise exception 'TEST: usa Yape como contacto'; end if;
  result:=count_mlbb_access_click(e,mt,a,revision,payload->>'context_hash');
  if (result->'counts'->>a::text)::int<>1 then raise exception 'TEST: contador A'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  result:=count_mlbb_access_click(e,mt,a,revision,payload->>'context_hash');
  result:=count_mlbb_access_click(e,mt,b,revision,payload->>'context_hash');
  if (result->'counts'->>a::text)::int<>2 or (result->'counts'->>b::text)::int<>1 then raise exception 'TEST: contadores no separados/compartidos'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  if (get_mlbb_match_access(e,mt2)->'access')<>'null'::jsonb then raise exception 'TEST: mezcla accesos entre cruces'; end if;
  if regs is distinct from (select jsonb_agg(to_jsonb(r) order by id) from registrations r)
    or stages_before is distinct from (select jsonb_agg(to_jsonb(s) order by id) from stages s)
    or matches_before is distinct from (select jsonb_agg(to_jsonb(m) order by id) from matches m) then raise exception 'TEST: altera inscripciones, confirmaciones, cruces u horarios'; end if;
  result:=save_mlbb_match_access(e,mt,'123456','clave-MLBB-040',revision,payload->>'context_hash');
  if result->'access'->>'revision'<>revision::text or (result->'counts'->>a::text)::int<>2 then raise exception 'TEST: reintento reinicia contadores'; end if;
  begin perform save_mlbb_match_access(e,mt,'222','otra',null,payload->>'context_hash'); raise exception 'TEST: sobrescribe acceso concurrente';
  exception when raise_exception then if sqlerrm<>'Otro organizador cambió el acceso. Recarga antes de guardar.' then raise; end if; end;
  begin perform count_mlbb_access_click(e,mt,c,revision,payload->>'context_hash'); raise exception 'TEST: envía a tercero';
  exception when raise_exception then if sqlerrm<>'El equipo no pertenece a este enfrentamiento' then raise; end if; end;
  old:=payload;
  payload:=save_mlbb_match_access(e,mt,'222','otra-clave',revision,payload->>'context_hash');
  if payload->'access'->>'revision'=revision::text or payload->'counts'<>'{}'::jsonb then raise exception 'TEST: credenciales nuevas reutilizan contador'; end if;
  begin perform count_mlbb_access_click(e,mt,a,revision,old->>'context_hash'); raise exception 'TEST: acceso obsoleto';
  exception when raise_exception then if sqlerrm<>'El acceso, los equipos, el contacto o el horario cambió. Recarga antes de enviar.' then raise; end if; end;
  revision:=(payload->'access'->>'revision')::uuid;
  update matches set team_b=c where id=mt;
  old:=payload;
  payload:=get_mlbb_match_access(e,mt);
  if (payload->'access'->>'for_current_teams')::boolean or payload->'access'->>'room_password' is not null then raise exception 'TEST: entrega acceso de otro emparejamiento'; end if;
  begin perform count_mlbb_access_click(e,mt,a,revision,payload->>'context_hash'); raise exception 'TEST: envía después de cambiar equipos';
  exception when raise_exception then if sqlerrm<>'Guarda un acceso para los equipos actuales' then raise; end if; end;
  begin perform save_mlbb_match_access(e,mt,'333','no-guardar',revision,old->>'context_hash'); raise exception 'TEST: guarda tras cambiar emparejamiento sin recargar';
  exception when raise_exception then if sqlerrm<>'El enfrentamiento o sus datos cambiaron. Recarga antes de guardar.' then raise; end if; end;
  payload:=save_mlbb_match_access(e,mt,'333','clave-nuevo-cruce',revision,payload->>'context_hash');
  revision:=(payload->'access'->>'revision')::uuid;
  old:=payload;
  update matches set scheduled_at='2026-11-28 18:30-05' where id=mt;
  payload:=get_mlbb_match_access(e,mt);
  if (payload->'match'->>'scheduled_at')::timestamptz<>'2026-11-28 18:30-05'::timestamptz then raise exception 'TEST: no prioriza hora propia'; end if;
  begin perform count_mlbb_access_click(e,mt,a,revision,old->>'context_hash'); raise exception 'TEST: aviso con hora obsoleta';
  exception when raise_exception then if sqlerrm<>'El acceso, los equipos, el contacto o el horario cambió. Recarga antes de enviar.' then raise; end if; end;
  update registrations set captain_whatsapp='00000000' where id=a;
  payload:=get_mlbb_match_access(e,mt);
  begin perform count_mlbb_access_click(e,mt,a,revision,payload->>'context_hash'); raise exception 'TEST: teléfono inválido';
  exception when raise_exception then if sqlerrm<>'WhatsApp de contacto inválido' then raise; end if; end;
  begin perform get_mlbb_match_access(e,ft); raise exception 'TEST: permite acceso MLBB a FF';
  exception when raise_exception then if sqlerrm<>'Enfrentamiento MLBB no encontrado en esta edición' then raise; end if; end;
  begin perform get_mlbb_match_access(gen_random_uuid(),mt); raise exception 'TEST: edición antigua';
  exception when raise_exception then if sqlerrm<>'La edición cambió. Actualiza la página.' then raise; end if; end;
  update registrations set status='pending' where id=c;
  begin perform get_mlbb_match_access(e,mt); raise exception 'TEST: equipo no aprobado';
  exception when raise_exception then if sqlerrm<>'Ambos equipos deben estar aprobados en esta edición' then raise; end if; end;
  update registrations set status='approved' where id=c;
  update matches set status='completed' where id=mt;
  begin perform save_mlbb_match_access(e,mt,'444','x',revision,payload->>'context_hash'); raise exception 'TEST: guarda después de terminar';
  exception when raise_exception then if sqlerrm<>'El enfrentamiento ya terminó. No se puede enviar ni cambiar el acceso.' then raise; end if; end;
  if exists(select 1 from audit_log where new_data::text like '%clave-MLBB-040%' or new_data::text like '%clave-nuevo-cruce%') then raise exception 'TEST: contraseña en auditoría'; end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name like 'public_%' and column_name in('game_room_id','room_password','captain_whatsapp')) then raise exception 'TEST: credenciales públicas'; end if;
  if exists(select 1 from match_results where match_id in(mt,mt2,ft)) then raise exception 'TEST: crea resultados'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$ begin
  if not exists(select 1 from mlbb_match_access) then raise exception 'TEST: revisor no consulta'; end if;
  begin delete from mlbb_match_access; raise exception 'TEST: escritura directa'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin
  if exists(select 1 from mlbb_match_access) then raise exception 'TEST: editor ve credenciales'; end if;
  begin perform get_mlbb_match_access(current_edition_id(),gen_random_uuid()); raise exception 'TEST: editor usa RPC'; exception when insufficient_privilege then null; end;
  begin perform save_mlbb_match_access(current_edition_id(),gen_random_uuid(),'id','clave',null,null); raise exception 'TEST: editor guarda'; exception when insufficient_privilege then null; end;
  begin perform count_mlbb_access_click(current_edition_id(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'hash'); raise exception 'TEST: editor cuenta'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform 1 from mlbb_match_access; raise exception 'TEST: anon ve credenciales'; exception when insufficient_privilege then null; end;
  begin perform get_mlbb_match_access(current_edition_id(),gen_random_uuid()); raise exception 'TEST: anon usa RPC'; exception when insufficient_privilege then null; end;
  begin perform mlbb_access_payload(gen_random_uuid()); raise exception 'TEST: helper público'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
