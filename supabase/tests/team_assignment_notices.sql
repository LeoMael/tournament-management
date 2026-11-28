begin;
do $$
declare e uuid:=current_edition_id(); a uuid; b uuid; c uuid; d uuid; fs uuid; ms uuid; mt uuid; ft uuid;
  fe uuid; me uuid; fl jsonb; ml jsonb; ctx jsonb; oldctx jsonb; result jsonb; before_regs jsonb; before_matches jsonb; before_stages jsonb;
begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Grupo A equipo','Titular','987654321','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into a;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Grupo B equipo','Titular','987654322','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into b;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('mlbb','Mobile A','Titular','987654323','Otra',gen_random_uuid()::text||'.png',20,'approved') returning id into c;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('mlbb','Mobile B','Titular','987654324','Otra',gen_random_uuid()::text||'.png',20,'approved') returning id into d;
  insert into stages(game_key,name,type,config) values('ff','Clasificatoria','battle_royale',jsonb_build_object('rooms',2,'participants',jsonb_build_array(a,b),'room_of',jsonb_build_object(a::text,1,b::text,2),'slot_of',jsonb_build_object(a::text,1,b::text,1))) returning id into fs;
  insert into matches(stage_id,round,position) values(fs,1,0) returning id into ft;
  insert into matches(stage_id,round,position) values(fs,2,0);
  insert into stages(game_key,name,type) values('mlbb','Eliminatorias','single_elim') returning id into ms;
  insert into matches(stage_id,round,position,team_a,team_b) values(ms,1,0,c,d) returning id into mt;
  insert into schedule_events(game_key,title,starts_at) values('ff','Clasificatoria · Grupo A','2026-11-28 19:00-05') returning id into fe;
  insert into schedule_events(game_key,title,starts_at) values('mlbb','Eliminatorias · Bloque 1','2026-11-28 18:00-05') returning id into me;
  select jsonb_agg(to_jsonb(r) order by id) into before_regs from registrations r;
  select jsonb_agg(to_jsonb(m) order by id) into before_matches from matches m;
  select jsonb_agg(to_jsonb(s) order by id) into before_stages from stages s;
  if list_team_assignments(e)<>'[]'::jsonb then raise exception 'TEST: inventa asignación sin vínculo'; end if;
  fl:=save_team_assignment_link(e,fs,1,null,fe,null);
  ml:=save_team_assignment_link(e,ms,null,mt,me,null);
  if jsonb_array_length(list_team_assignments(e))<>3 then raise exception 'TEST: grupos o rivales incorrectos'; end if;
  if exists(select 1 from jsonb_array_elements(list_team_assignments(e)) x where x->>'registration_id'=b::text) then raise exception 'TEST: informa otra sala'; end if;
  ctx:=team_assignment_context((fl->>'id')::uuid,a);
  if ctx->>'event_title'<>'Clasificatoria · Grupo A' or ctx->>'whatsapp'<>'987654321' then raise exception 'TEST: contexto FF incorrecto'; end if;
  perform count_team_assignment_click(e,(fl->>'id')::uuid,a,ctx->>'context_hash');
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  result:=count_team_assignment_click(e,(fl->>'id')::uuid,a,ctx->>'context_hash');
  if (result->>'click_count')::int<>2 then raise exception 'TEST: contador no compartido entre organizadores'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  if before_regs is distinct from (select jsonb_agg(to_jsonb(r) order by id) from registrations r)
    or before_matches is distinct from (select jsonb_agg(to_jsonb(m) order by id) from matches m)
    or before_stages is distinct from (select jsonb_agg(to_jsonb(s) order by id) from stages s) then raise exception 'TEST: cambia inscripción, confirmaciones, distribución o partidas'; end if;
  begin perform save_team_assignment_link(e,fs,1,null,me,(fl->>'version')::uuid); raise exception 'TEST: acepta otro juego';
  exception when raise_exception then if sqlerrm<>'El evento debe pertenecer al mismo juego y edición' then raise; end if; end;
  begin perform save_team_assignment_link(e,fs,1,null,fe,null); raise exception 'TEST: ignora versión obsoleta';
  exception when raise_exception then if sqlerrm<>'Otro organizador cambió el vínculo. Actualiza antes de guardar.' then raise; end if; end;
  begin perform count_team_assignment_click(gen_random_uuid(),(fl->>'id')::uuid,a,ctx->>'context_hash'); raise exception 'TEST: acepta edición antigua';
  exception when raise_exception then if sqlerrm<>'La edición cambió. Actualiza la página.' then raise; end if; end;
  begin perform count_team_assignment_click(e,(fl->>'id')::uuid,b,ctx->>'context_hash'); raise exception 'TEST: acepta equipo ajeno';
  exception when raise_exception then if sqlerrm<>'La asignación, el contacto o el horario cambió. Actualiza antes de enviar.' then raise; end if; end;
  oldctx:=ctx;
  update schedule_events set starts_at=starts_at+interval '30 minutes' where id=fe;
  ctx:=team_assignment_context((fl->>'id')::uuid,a);
  if ctx->>'context_hash'=oldctx->>'context_hash' then raise exception 'TEST: hora no cambia identidad del aviso'; end if;
  begin perform count_team_assignment_click(e,(fl->>'id')::uuid,a,oldctx->>'context_hash'); raise exception 'TEST: envía horario obsoleto';
  exception when raise_exception then if sqlerrm<>'La asignación, el contacto o el horario cambió. Actualiza antes de enviar.' then raise; end if; end;
  select value into result from jsonb_array_elements(list_team_assignments(e)) where value->>'registration_id'=a::text;
  if (result->>'click_count')::int<>0 then raise exception 'TEST: reutiliza contador de otro horario'; end if;
  perform count_team_assignment_click(e,(fl->>'id')::uuid,a,ctx->>'context_hash');
  if (select count(*) from team_assignment_clicks where link_id=(fl->>'id')::uuid)<>2 then raise exception 'TEST: pierde historial de avisos'; end if;
  update registrations set captain_whatsapp='00000000' where id=a;
  if team_assignment_context((fl->>'id')::uuid,a) is not null then raise exception 'TEST: acepta teléfono inválido'; end if;
  update registrations set captain_whatsapp='987654321' where id=a;
  -- MLBB: avisa a ambos capitanes, con rival inverso; hora propia tiene prioridad.
  ctx:=team_assignment_context((ml->>'id')::uuid,c);
  if ctx->>'rival_id'<>d::text or (ctx->>'starts_at')::timestamptz<>(select starts_at from schedule_events where id=me) then raise exception 'TEST: rival u hora MLBB incorrectos'; end if;
  if team_assignment_context((ml->>'id')::uuid,d)->>'rival_id'<>c::text then raise exception 'TEST: rival invertido incorrecto'; end if;
  perform count_team_assignment_click(e,(ml->>'id')::uuid,c,ctx->>'context_hash');
  update matches set scheduled_at='2026-11-28 18:15-05' where id=mt;
  ctx:=team_assignment_context((ml->>'id')::uuid,c);
  if (ctx->>'starts_at')::timestamptz<>'2026-11-28 18:15-05'::timestamptz then raise exception 'TEST: no prioriza hora del enfrentamiento'; end if;
  update registrations set status='pending' where id=d;
  if team_assignment_context((ml->>'id')::uuid,c) is not null then raise exception 'TEST: informa rival no aprobado'; end if;
  update registrations set status='approved' where id=d;
  update matches set status='completed' where id=mt;
  if team_assignment_context((ml->>'id')::uuid,c) is not null then raise exception 'TEST: informa cruce terminado'; end if;
  update stages set config=jsonb_set(config,'{room_of}',jsonb_build_object(a::text,2,b::text,2)) where id=fs;
  if team_assignment_context((fl->>'id')::uuid,a) is not null then raise exception 'TEST: informa sala anterior después de redistribuir'; end if;
  delete from schedule_events where id=fe;
  if exists(select 1 from team_assignment_links where id=(fl->>'id')::uuid) then raise exception 'TEST: mantiene vínculo a evento borrado'; end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name like 'public_%' and column_name in('context_hash','whatsapp','captain_whatsapp','room_password')) then raise exception 'TEST: datos privados expuestos'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin
  if exists(select 1 from team_assignment_links) then raise exception 'TEST: editor ve asignaciones privadas'; end if;
  begin perform list_team_assignments(current_edition_id()); raise exception 'TEST: editor usa RPC'; exception when insufficient_privilege then null; end;
  begin perform save_team_assignment_link(current_edition_id(),gen_random_uuid(),1,null,gen_random_uuid(),null); raise exception 'TEST: editor guarda vínculo'; exception when insufficient_privilege then null; end;
  begin perform count_team_assignment_click(current_edition_id(),gen_random_uuid(),gen_random_uuid(),'hash'); raise exception 'TEST: editor cuenta aviso'; exception when insufficient_privilege then null; end;
  begin delete from team_assignment_links; raise exception 'TEST: escritura directa'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform list_team_assignments(current_edition_id()); raise exception 'TEST: anon usa RPC'; exception when insufficient_privilege then null; end;
  begin perform team_assignment_context(gen_random_uuid(),gen_random_uuid()); raise exception 'TEST: contexto privado invocable'; exception when insufficient_privilege then null; end;
  begin perform 1 from team_assignment_clicks; raise exception 'TEST: anon lee contadores'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
