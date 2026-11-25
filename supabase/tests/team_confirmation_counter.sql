begin;
do $$
declare e uuid:=current_edition_id(); game text; reg uuid; before_row jsonb; result jsonb;
begin
  foreach game in array array['ff','mlbb'] loop
    insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status,ff_confirmation_click_count)
      values(game,'Contador '||game,'Contacto','987654321','Otra',gen_random_uuid()::text||'.png',20,'approved',3) returning id into reg;
    select to_jsonb(r)-'ff_confirmation_click_count' into before_row from registrations r where id=reg;
    perform count_ff_squad_confirmation_click(e,reg);
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
    result:=count_ff_squad_confirmation_click(e,reg);
    if result<>jsonb_build_object('id',reg,'ff_confirmation_click_count',5) then raise exception 'TEST: no acumula contador compartido %',game; end if;
    if before_row is distinct from (select to_jsonb(r)-'ff_confirmation_click_count' from registrations r where id=reg) then raise exception 'TEST: cambia datos de inscripción'; end if;
    begin perform count_ff_squad_confirmation_click(gen_random_uuid(),reg); raise exception 'TEST: acepta edición antigua';
    exception when raise_exception then if sqlerrm<>'La edición cambió. Actualiza la página.' then raise; end if; end;
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
    begin perform count_ff_squad_confirmation_click(e,reg); raise exception 'TEST: editor incrementa'; exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
    update registrations set status='pending' where id=reg;
    begin perform count_ff_squad_confirmation_click(e,reg); raise exception 'TEST: acepta pendiente';
    exception when raise_exception then if sqlerrm<>'Equipo no aprobado en esta edición' then raise; end if; end;
    if (select ff_confirmation_click_count from registrations where id=reg)<>5 then raise exception 'TEST: intento inválido altera contador'; end if;
  end loop;
end $$;
set local role anon;
do $$ begin
  begin perform count_ff_squad_confirmation_click(current_edition_id(),gen_random_uuid()); raise exception 'TEST: anon ejecuta RPC'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
