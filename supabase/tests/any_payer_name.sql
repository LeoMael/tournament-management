begin;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$
declare e uuid:=current_edition_id(); receipt text; roster jsonb:='[]'; payload jsonb; result jsonb; v_name text; j int; n int:=0;
begin
  update tournament_settings set registration_open=true;
  update games set is_open=true,max_teams=100,registration_deadline=now()+interval '20 days';
  foreach v_name in array array['yo','Z','Zoila','Ñá','María Pérez López','J. 2 ♥',repeat('a',80)] loop
    n:=n+1; roster:='[]'; receipt:=gen_random_uuid()::text||'.png';
    insert into storage.objects(bucket_id,name,metadata) values('receipts',receipt,'{"mimetype":"image/png","size":100}');
    for j in 1..(select starters from games where key='ff') loop
      roster:=roster||jsonb_build_array(jsonb_build_object('nickname','J'||j,'game_player_id',(770000000+n*100+j)::text));
    end loop;
    payload:=jsonb_build_object('edition_id',e,'game_key','ff','team_name','Nombre libre '||n,'captain_name',v_name,'captain_whatsapp',(940000000+n)::text,
      'prize_yape_phone','912345678','institution','Otra','other_institution','Independiente','professional_school','Independiente','receipt_path',receipt,'players',roster,'website','');
    result:=submit_registration(payload);
    if (select captain_name from registrations where id=(result->>'id')::uuid) is distinct from v_name then raise exception 'TEST: nombre alterado %',v_name; end if;
  end loop;
  foreach v_name in array array['','   ',repeat('a',81)] loop
    begin
      perform submit_registration(payload||jsonb_build_object('captain_name',v_name,'team_name','Rechazado')); raise exception 'TEST: nombre aceptado';
    exception when raise_exception then if sqlerrm<>'Nombre del capitán inválido.' then raise; end if; end;
  end loop;
end $$;
rollback;
