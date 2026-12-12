begin;
-- «Inscribir equipo» desde el panel: el admin crea el equipo ya aprobado aunque las
-- inscripciones estén cerradas o la fecha límite haya pasado. El cupo máximo se respeta.
grant select,insert,delete on public.registrations to authenticated;
grant select,insert on public.players to authenticated;
update tournament_settings set registration_open=false, registration_deadline=now()-interval '1 day';
create temp table admin_reg_fixture(cap int);
grant select on admin_reg_fixture to authenticated;
insert into admin_reg_fixture select max_teams from games where key='ff';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ declare reg uuid; total int; max_cap int; i int; begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,other_institution,professional_school,receipt_path,amount_due,status,reviewed_by,reviewed_at)
    values('ff','Panel FF','Capitán Panel','393331234567','912345678','Otra','Independiente','Independiente',gen_random_uuid()::text||'.png',0,'approved','00000000-0000-0000-0000-000000000001',now())
    returning id into reg;
  insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id)
    select reg,'ff',s,s>4,'Jugador '||s,'99000012'||lpad(s::text,3,'0') from generate_series(1,5) s;
  if (select count(*) from players where registration_id=reg)<>5 then raise exception 'TEST: no guarda el roster'; end if;
  if (select status from registrations where id=reg)<>'approved' then raise exception 'TEST: no queda aprobado'; end if;
  -- Nombre repetido (sin importar mayúsculas) se rechaza.
  begin
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
      values('ff','panel ff','Otro Capitán','987654321','987654321','Otra',gen_random_uuid()::text||'.png',15,'approved');
    raise exception 'TEST: acepta nombre repetido';
  exception when unique_violation then null; end;
  -- Deshacer: borrar el equipo creado también borra su roster.
  delete from registrations where id=reg;
  if exists(select 1 from players where registration_id=reg) then raise exception 'TEST: deja jugadores sueltos al deshacer'; end if;
  -- Cupo máximo: llenar el juego y comprobar que el siguiente se rechaza.
  select f.cap into max_cap from admin_reg_fixture f;
  select count(*) into total from registrations where game_key='ff' and status in('pending','approved');
  for i in total+1..max_cap loop
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
      values('ff','Relleno '||i,'Capitán '||i,'987654321','987654321','Otra',gen_random_uuid()::text||'.png',15,'approved');
  end loop;
  begin
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
      values('ff','Sobra cupo','Capitán Extra','987654321','987654321','Otra',gen_random_uuid()::text||'.png',15,'approved');
    raise exception 'TEST: supera el cupo máximo';
  exception when others then if sqlerrm like 'TEST:%' or sqlerrm not like '%cupos%' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,prize_yape_phone,institution,receipt_path,amount_due,status)
    values('mlbb','Editor MLBB','Capitán Editor','987654321','987654321','Otra',gen_random_uuid()::text||'.png',20,'approved');
  raise exception 'TEST: editor inscribe equipos';
exception when others then if sqlerrm like 'TEST:%' then raise; end if; end $$;
reset role;
rollback;
