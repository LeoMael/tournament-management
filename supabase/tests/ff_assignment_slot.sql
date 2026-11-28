begin;
do $$ declare e uuid:=current_edition_id(); a uuid; b uuid; c uuid; s uuid; ev uuid; link jsonb; ctx jsonb; old jsonb; result jsonb;
begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Slot A','Capitán','987654321','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into a;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Slot B','Capitán','987654322','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into b;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Otra sala','Capitán','987654323','Otra',gen_random_uuid()::text||'.png',16,'approved') returning id into c;
  insert into stages(game_key,name,type,config) values('ff','Slots reales','battle_royale',jsonb_build_object('rooms',2,'participants',jsonb_build_array(a,b,c),
    'room_of',jsonb_build_object(a::text,1,b::text,1,c::text,2),'slot_of',jsonb_build_object(a::text,2,b::text,5,c::text,1))) returning id into s;
  insert into matches(stage_id,round,position) values(s,1,0);
  insert into schedule_events(game_key,title,starts_at) values('ff','Grupo A','2026-11-28 19:00-05') returning id into ev;
  link:=save_team_assignment_link(e,s,1,null,ev,null);
  ctx:=team_assignment_context((link->>'id')::uuid,a);
  if (ctx->>'slot')::int<>1 or (team_assignment_context((link->>'id')::uuid,b)->>'slot')::int<>2 then raise exception 'TEST: slot distinto del efectivo que muestra resolveSlots'; end if;
  if team_assignment_context((link->>'id')::uuid,c) is not null then raise exception 'TEST: mezcla salas'; end if;
  perform count_team_assignment_click(e,(link->>'id')::uuid,a,ctx->>'context_hash');
  old:=ctx;
  update stages set config=jsonb_set(config,'{slot_of}',jsonb_build_object(a::text,5,b::text,2,c::text,1)) where id=s;
  ctx:=team_assignment_context((link->>'id')::uuid,a);
  if (ctx->>'slot')::int<>2 or ctx->>'context_hash'=old->>'context_hash' then raise exception 'TEST: cambio de slot no cambia aviso'; end if;
  begin perform count_team_assignment_click(e,(link->>'id')::uuid,a,old->>'context_hash'); raise exception 'TEST: envía slot antiguo';
  exception when raise_exception then if sqlerrm<>'La asignación, el contacto o el horario cambió. Actualiza antes de enviar.' then raise; end if; end;
  select value into result from jsonb_array_elements(list_team_assignments(e)) where value->>'registration_id'=a::text;
  if (result->>'click_count')::int<>0 then raise exception 'TEST: nuevo slot reutiliza contador'; end if;
  if not exists(select 1 from team_assignment_clicks where link_id=(link->>'id')::uuid and registration_id=a and click_count=1) then raise exception 'TEST: pierde clics previos'; end if;
  update stages set config=jsonb_set(config,'{slot_of}',jsonb_build_object(a::text,2,b::text,2,c::text,1)) where id=s;
  if team_assignment_context((link->>'id')::uuid,a) is not null then raise exception 'TEST: adivina slot duplicado'; end if;
  update stages set config=jsonb_set(config,'{slot_of}',jsonb_build_object(a::text,5,c::text,1)) where id=s;
  if team_assignment_context((link->>'id')::uuid,a) is not null then raise exception 'TEST: adivina slot faltante'; end if;
  update registrations set status='withdrawn' where id=b;
  if (team_assignment_context((link->>'id')::uuid,a)->>'slot')::int<>1 then raise exception 'TEST: no compacta slot tras retiro'; end if;
end $$;
rollback;
