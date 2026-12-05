-- Guarda premios y bolsa calculada juntos. No recalcula datos ni pagos existentes.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='049') then raise exception 'Se requiere 049'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

create function public.save_game_prizes(p_edition_id uuid,p_game_key text,p_prizes jsonb,p_publish_pool boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare item jsonb; places integer[]:='{}'; rank integer; cash numeric; total numeric;
  title text; extra text; reward text; description_text text;
begin
  if not is_admin() then raise exception 'Acceso exclusivo para administradores' using errcode='42501'; end if;
  perform pg_advisory_xact_lock_shared(724091);
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la configuración.'; end if;
  if p_game_key is null or p_game_key not in('ff','mlbb') then raise exception 'Juego inválido'; end if;
  if p_publish_pool is null then raise exception 'Indica si deseas publicar la bolsa'; end if;
  if p_prizes is null or jsonb_typeof(p_prizes)<>'array' or jsonb_array_length(p_prizes)<>3 then raise exception 'Incluye los tres premios por puesto'; end if;
  -- Serializa los guardados de un juego; FF y MLBB mantienen su configuración separada.
  perform pg_advisory_xact_lock(724093,case when p_game_key='ff' then 1 else 2 end);
  for item in select value from jsonb_array_elements(p_prizes) order by value->>'place' loop
    if jsonb_typeof(item)<>'object' or coalesce(jsonb_typeof(item->'place'),'null')<>'number'
      or coalesce(item->>'place','') !~ '^[1-3]$'
      or coalesce(jsonb_typeof(item->'amount'),'null')<>'number'
      or coalesce(jsonb_typeof(item->'label'),'null')<>'string'
      or coalesce(jsonb_typeof(item->'additional'),'null')<>'string'
      or coalesce(jsonb_typeof(item->'description'),'null')<>'string'
      or coalesce(jsonb_typeof(item->'is_announced'),'null')<>'boolean' then raise exception 'Revisa los datos de cada premio'; end if;
    rank:=(item->>'place')::integer;
    if rank=any(places) then raise exception 'Puesto duplicado'; end if;
    places:=array_append(places,rank);
    cash:=(item->>'amount')::numeric;
    if cash<0 or cash>1000000 or cash<>round(cash,2) then raise exception 'Usa importes de 0 a 1000000 con hasta dos decimales'; end if;
    title:=btrim(item->>'label'); extra:=btrim(item->>'additional'); description_text:=btrim(item->>'description');
    reward:=concat_ws(' + ',case when cash>0 then 'S/ '||to_char(cash,'FM999999990.00') end,nullif(extra,''));
    if char_length(title) not between 1 and 40 or char_length(description_text)>120 or char_length(reward)>240
      or ((item->>'is_announced')::boolean and reward='') then raise exception 'Revisa las etiquetas y el texto de los premios publicados'; end if;
    insert into prizes(game_key,place,label,amount,reward_text,description,is_announced,updated_at)
      values(p_game_key,rank,title,cash,reward,description_text,(item->>'is_announced')::boolean,now())
    on conflict(game_key,place) do update set label=excluded.label,amount=excluded.amount,reward_text=excluded.reward_text,
      description=excluded.description,is_announced=excluded.is_announced,updated_at=excluded.updated_at;
  end loop;
  -- También conserva e incluye otros puestos que pudieran existir en configuraciones antiguas.
  select coalesce(sum(amount),0) into total from prizes where game_key=p_game_key;
  if total>1000000 then raise exception 'La suma de premios supera la bolsa máxima de S/ 1000000'; end if;
  insert into game_prize_pools(game_key,amount,is_announced,updated_at)
    values(p_game_key,total,p_publish_pool,now())
  on conflict(game_key) do update set amount=excluded.amount,is_announced=excluded.is_announced,updated_at=excluded.updated_at;
  return jsonb_build_object('game_key',p_game_key,'total',total,'is_announced',p_publish_pool);
end $$;
revoke all on function public.save_game_prizes(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.save_game_prizes(uuid,text,jsonb,boolean) to authenticated;
insert into public.schema_migrations(version,description)
values('050','Guardar premios por puesto y bolsa calculada en una transacción');
notify pgrst,'reload schema';
commit;
