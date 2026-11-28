begin;
-- Simula los permisos base de Supabase: las políticas existentes deciden el acceso.
grant select,update on public.players to authenticated;
grant select on public.registrations to authenticated;
create temp table nickname_fixtures(player_id uuid,registration_id uuid,game text,before_player jsonb,before_registration jsonb);
grant select on nickname_fixtures to authenticated;
do $$ declare game text; reg uuid; player uuid; begin
  foreach game in array array['ff','mlbb'] loop
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
      values(game,'Nickname '||game,'Titular','987654321','Otra',gen_random_uuid()::text||'.png',20,'approved') returning id into reg;
    insert into players(registration_id,game_key,slot,nickname,game_player_id,server_id)
      values(reg,game,1,'Nombre real','998877661',case when game='mlbb' then '1234' end) returning id into player;
    insert into players(registration_id,game_key,slot,nickname,game_player_id,is_substitute)
      values(reg,game,2,'Otro integrante','998877662',false);
    insert into nickname_fixtures select player,reg,game,to_jsonb(p)-'nickname',to_jsonb(r)
      from players p join registrations r on r.id=p.registration_id where p.id=player;
  end loop;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ declare f record; n integer; begin
  for f in select * from nickname_fixtures loop
    update players set nickname='★Nick | 遊戲★' where id=f.player_id and registration_id=f.registration_id and game_key=f.game and nickname='Nombre real';
    get diagnostics n=row_count;
    if n<>1 then raise exception 'TEST: administrador no puede corregir %',f.game; end if;
    if (select to_jsonb(p)-'nickname' from players p where id=f.player_id) is distinct from f.before_player then raise exception 'TEST: altera ID, rol o slot'; end if;
    if (select to_jsonb(r) from registrations r where id=f.registration_id) is distinct from f.before_registration then raise exception 'TEST: altera aprobación, teléfonos, comprobante o contador'; end if;
    if (select nickname from players where registration_id=f.registration_id and slot=2)<>'Otro integrante' then raise exception 'TEST: cambia otro integrante'; end if;
    update players set nickname='Cambio obsoleto' where id=f.player_id and nickname='Nombre real';
    get diagnostics n=row_count;
    if n<>0 then raise exception 'TEST: sobrescribe corrección concurrente'; end if;
    begin update players set nickname=repeat('x',51) where id=f.player_id; raise exception 'TEST: acepta más de 50 caracteres'; exception when check_violation then null; end;
    begin update players set nickname='' where id=f.player_id; raise exception 'TEST: acepta vacío'; exception when check_violation then null; end;
  end loop;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$ declare n integer; begin
  update players set nickname='Revisor' where id in(select player_id from nickname_fixtures);
  get diagnostics n=row_count;
  if n<>0 then raise exception 'TEST: revisor modifica roster'; end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ declare n integer; begin
  update players set nickname='Editor' where id in(select player_id from nickname_fixtures);
  get diagnostics n=row_count;
  if n<>0 then raise exception 'TEST: editor modifica roster'; end if;
end $$;
reset role;
rollback;
