begin;
-- «Equipo invitado»: el admin pone el monto del equipo en 0 y luego lo devuelve a la tarifa.
-- La recaudación de equipos deja de contarlo sin tocar ningún otro dato.
grant select,update on public.registrations to authenticated;
create temp table guest_fixture(reg uuid,before_reg jsonb,confirmed_before numeric);
grant select on guest_fixture to authenticated;
do $$ declare reg uuid; begin
  insert into registrations(game_key,team_name,captain_name,captain_whatsapp,institution,receipt_path,amount_due,status)
    values('ff','Invitado FF','Titular','987654321','Otra',gen_random_uuid()::text||'.png',15,'approved') returning id into reg;
  insert into guest_fixture select reg,to_jsonb(r),(current_edition_finances()->'teams'->>'confirmed')::numeric from registrations r where r.id=reg;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ declare f record; n int; begin
  select * into f from guest_fixture;
  update registrations set amount_due=0 where id=f.reg and amount_due=15;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'TEST: admin no marca invitado'; end if;
  if (current_edition_finances()->'teams'->>'confirmed')::numeric<>f.confirmed_before-15 then raise exception 'TEST: la recaudación sigue contando al invitado'; end if;
  if (select to_jsonb(r)-'amount_due' from registrations r where id=f.reg) is distinct from f.before_reg-'amount_due' then raise exception 'TEST: marcar invitado altera otros datos'; end if;
  update registrations set amount_due=15 where id=f.reg and amount_due=15;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'TEST: sobrescribe un cambio de monto concurrente'; end if;
  update registrations set amount_due=15 where id=f.reg and amount_due=0;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'TEST: admin no quita invitado'; end if;
  if (current_edition_finances()->'teams'->>'confirmed')::numeric<>f.confirmed_before then raise exception 'TEST: la recaudación no vuelve a contar al equipo'; end if;
  if (select to_jsonb(r) from registrations r where id=f.reg) is distinct from f.before_reg then raise exception 'TEST: quitar invitado no deja el equipo como estaba'; end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ declare n int; begin
  update registrations set amount_due=0 where id in(select reg from guest_fixture);
  get diagnostics n=row_count;
  if n<>0 then raise exception 'TEST: editor marca invitados'; end if;
end $$;
reset role;
rollback;
