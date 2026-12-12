begin;
-- Panel «Equipos inscritos»: el admin agrega un suplente y agrega o cambia el logo,
-- con las mismas políticas y triggers que ya existen (sin migración nueva).
grant select,insert,update on public.players to authenticated;
grant select,update on public.registrations to authenticated;
create temp table roster_fixture(reg uuid,other uuid,before_reg jsonb);
grant select on roster_fixture to authenticated;
do $$ declare reg uuid; other uuid; s int; begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Suplente FF','Titular','987654321','Otra',gen_random_uuid()::text||'.png',15,'approved') returning id into reg;
  for s in 1..4 loop
    insert into players(registration_id,game_key,slot,nickname,game_player_id) values(reg,'ff',s,'Jugador '||s,'992119421'||lpad(s::text,2,'0'));
  end loop;
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Otro equipo FF','Titular','912345678','Otra',gen_random_uuid()::text||'.png',15,'approved') returning id into other;
  insert into players(registration_id,game_key,slot,nickname,game_player_id) values(other,'ff',1,'Ajeno','88877766601');
  insert into roster_fixture select reg,other,to_jsonb(r) from registrations r where r.id=reg;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ declare f record; n int; begin
  select * into f from roster_fixture;
  -- Suplente en el lugar 5, con el ID interno de la misma base del equipo.
  insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id)
    values(f.reg,'ff',5,true,'ŧHE NeXking1','99211942105');
  if (select count(*) from players where registration_id=f.reg)<>5 then raise exception 'TEST: admin no agrega suplente'; end if;
  if (select to_jsonb(r) from registrations r where id=f.reg) is distinct from f.before_reg then raise exception 'TEST: agregar suplente cambia la inscripción'; end if;
  begin
    insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id) values(f.reg,'ff',5,true,'Repetido','99211942199');
    raise exception 'TEST: acepta dos jugadores en el mismo lugar';
  exception when unique_violation then null; end;
  begin
    insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id) values(f.reg,'ff',6,true,'Copia','88877766601');
    raise exception 'TEST: acepta un ID de otro equipo';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  begin
    insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id) values(f.reg,'mlbb',6,true,'Otro juego','99211942106');
    raise exception 'TEST: acepta jugador de otro juego';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  -- Logo: agregar (sin logo previo) y luego cambiar, solo si nadie lo cambió antes.
  update registrations set logo_path='logo-nuevo.png' where id=f.reg and logo_path is null;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'TEST: admin no agrega logo'; end if;
  update registrations set logo_path='logo-obsoleto.png' where id=f.reg and logo_path is null;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'TEST: sobrescribe un logo agregado por otro admin'; end if;
  update registrations set logo_path='logo-cambiado.png' where id=f.reg and logo_path='logo-nuevo.png';
  get diagnostics n=row_count;
  if n<>1 then raise exception 'TEST: admin no cambia logo'; end if;
  if (select to_jsonb(r)-'logo_path' from registrations r where id=f.reg) is distinct from f.before_reg-'logo_path' then raise exception 'TEST: cambiar logo altera otros datos del equipo'; end if;
  insert into storage.objects(bucket_id,name) values('team-logos','logo-cambiado.png');
  delete from storage.objects where bucket_id='team-logos' and name='logo-cambiado.png';
  get diagnostics n=row_count;
  if n<>1 then raise exception 'TEST: admin no gestiona archivos de logos'; end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$ begin
  insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id)
    select reg,'ff',6,true,'Revisor','99211942106' from roster_fixture;
  raise exception 'TEST: revisor agrega jugadores';
exception when others then if sqlerrm like 'TEST:%' then raise; end if; end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ declare n int; begin
  begin
    insert into players(registration_id,game_key,slot,is_substitute,nickname,game_player_id)
      select reg,'ff',6,true,'Editor','99211942106' from roster_fixture;
    raise exception 'TEST: editor agrega jugadores';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  update registrations set logo_path='editor.png' where id in(select reg from roster_fixture);
  get diagnostics n=row_count;
  if n<>0 then raise exception 'TEST: editor cambia logos'; end if;
end $$;
reset role;
rollback;
