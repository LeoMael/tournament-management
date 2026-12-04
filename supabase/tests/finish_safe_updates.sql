begin;
create function pg_temp.finish_test_failure() returns trigger language plpgsql as $$
begin
  if current_setting('test.fail_finish',true)='on' then raise exception 'Fallo aislado de finalización'; end if;
  return null;
end $$;
create trigger finish_test_failure before update on individual_settings for each statement execute function pg_temp.finish_test_failure();
do $$ declare e uuid:=current_edition_id(); definition text; statement text; snapshot jsonb; result jsonb; updates integer:=0;
begin
  select prosrc into definition from pg_proc where oid='public.finish_tournament_edition(uuid,text)'::regprocedure;
  for statement in select regexp_split_to_table(definition,';') loop
    if statement ~* '\mupdate\s+(public\.)?(games|individual_settings|tournament_editions)\M' then
      updates:=updates+1;
      if statement !~* '\mwhere\M' then raise exception 'TEST: finalización contiene UPDATE sin WHERE'; end if;
    end if;
  end loop;
  if updates<>3 then raise exception 'TEST: no verificó todas las actualizaciones de finalización'; end if;
  update games set is_open=true,live=true where key in('ff','mlbb');
  update individual_settings set is_open=true where game_key in('ff','mlbb');
  select jsonb_build_object('games',(select jsonb_agg(to_jsonb(x) order by key) from games x),
    'individual',(select jsonb_agg(to_jsonb(x) order by game_key) from individual_settings x)) into snapshot;
  perform set_config('test.fail_finish','on',true);
  begin perform finish_tournament_edition(e,(select name from tournament_editions where id=e)); raise exception 'TEST: no provoca fallo de prueba';
  exception when raise_exception then if sqlerrm<>'Fallo aislado de finalización' then raise; end if; end;
  if exists(select 1 from tournament_editions where id=e and finished_at is not null) or snapshot is distinct from
    jsonb_build_object('games',(select jsonb_agg(to_jsonb(x) order by key) from games x),
      'individual',(select jsonb_agg(to_jsonb(x) order by game_key) from individual_settings x)) then
    raise exception 'TEST: fallo deja cambios parciales';
  end if;
  perform set_config('test.fail_finish','off',true);
  result:=finish_tournament_edition(e,(select name from tournament_editions where id=e));
  if result->>'finished_at' is null or exists(select 1 from games where key in('ff','mlbb') and (is_open or live)) then
    raise exception 'TEST: reintento no finaliza los juegos';
  end if;
end $$;
rollback;
