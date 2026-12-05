begin;
do $$ declare first_id uuid; second_id uuid; legacy text; friendly text; before_data jsonb;
begin
  if exists(select 1 from url_editions_before b full join tournament_editions e on e.id=b.id
    where b.id is null or e.id is null or e.slug is distinct from b.slug) then raise exception 'TEST: backfill altera IDs o slugs existentes'; end if;
  if exists(select 1 from tournament_editions where public_slug is null) then raise exception 'TEST: falta backfill'; end if;
  insert into tournament_editions(name,status,is_published,closed_at)
    values('Edición Ñandú 2026','archived',true,now()) returning id,slug,public_slug into first_id,legacy,friendly;
  if friendly<>'edicion-nandu-2026' or friendly=legacy then raise exception 'TEST: slug legible incorrecto'; end if;
  insert into tournament_archive_public(edition_id,data) values(first_id,'{"teams":[],"stages":[]}');
  select data into before_data from tournament_archive_public where edition_id=first_id;
  insert into tournament_editions(name,status,is_published,closed_at)
    values('Edición Ñandú 2026','archived',false,now()) returning id into second_id;
  if (select public_slug from tournament_editions where id=second_id)<>'edicion-nandu-2026-'||second_id::text then raise exception 'TEST: colisión de nombres'; end if;
  insert into tournament_archive_public(edition_id,data) values(second_id,'{}');
  update tournament_editions set name='Título corregido después' where id=first_id;
  if (select public_slug from tournament_editions where id=first_id)<>friendly or (select slug from tournament_editions where id=first_id)<>legacy then raise exception 'TEST: renombrar altera enlaces'; end if;
  if (select data from tournament_archive_public where edition_id=first_id) is distinct from before_data then raise exception 'TEST: cambia resultados'; end if;
  perform set_config('test.url_legacy',legacy,true);
  perform set_config('test.url_friendly',friendly,true);
  perform set_config('test.url_hidden',(select public_slug from tournament_editions where id=second_id),true);
  perform set_config('test.url_hidden_legacy',(select slug from tournament_editions where id=second_id),true);
end $$;
set local role anon;
do $$ declare a jsonb; b jsonb;
begin
  a:=public_tournament_detail(current_setting('test.url_legacy'));
  b:=public_tournament_detail(current_setting('test.url_friendly'));
  if a is null or a is distinct from b then raise exception 'TEST: enlace antiguo y nuevo divergen'; end if;
  if public_tournament_detail(current_setting('test.url_hidden')) is not null
     or public_tournament_detail(current_setting('test.url_hidden_legacy')) is not null then raise exception 'TEST: expone archivo oculto'; end if;
  if public_tournament_detail('torneo-inexistente') is not null then raise exception 'TEST: resuelve edición inexistente'; end if;
end $$;
reset role;
update tournament_editions set is_published=false where public_slug=current_setting('test.url_friendly');
set local role anon;
do $$ begin
  if public_tournament_detail(current_setting('test.url_legacy')) is not null
     or public_tournament_detail(current_setting('test.url_friendly')) is not null then raise exception 'TEST: despublicar no oculta ambas URLs'; end if;
end $$;
reset role;
rollback;
