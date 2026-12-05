-- URL pública legible y estable. Conserva el slug anterior y todos los IDs.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='047') then raise exception 'Se requiere 047'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

alter table public.tournament_editions add column public_slug text unique;

create function public.assign_edition_public_slug() returns trigger
language plpgsql security definer set search_path=public as $$
declare base text; candidate text;
begin
  -- Cambiar el título o la presentación no cambia los enlaces compartidos.
  if tg_op='UPDATE' and old.public_slug is not null then
    new.public_slug:=old.public_slug;
    return new;
  end if;
  perform pg_advisory_xact_lock(724092);
  base:=trim(both '-' from regexp_replace(
    translate(lower(btrim(new.name)),'áàäâéèëêíìïîóòöôúùüûñç','aaaaeeeeiiiioooouuuunc'),
    '[^a-z0-9]+','-','g'));
  if base='' then base:='torneo'; end if;
  candidate:=base;
  if candidate=new.slug or exists(select 1 from tournament_editions e
    where e.id<>new.id and (e.public_slug=candidate or e.slug=candidate)) then
    candidate:=base||'-'||new.id::text;
  end if;
  new.public_slug:=candidate;
  return new;
end $$;
revoke all on function public.assign_edition_public_slug() from public,anon,authenticated;
create trigger edition_public_slug before insert or update of public_slug on public.tournament_editions
for each row execute function public.assign_edition_public_slug();

-- Si varios títulos coinciden, la edición más antigua conserva el nombre corto.
do $$ declare edition record; begin
  for edition in select id from public.tournament_editions where public_slug is null order by started_at,created_at,id loop
    update public.tournament_editions set public_slug=null where id=edition.id and public_slug is null;
  end loop;
end $$;
alter table public.tournament_editions alter column public_slug set not null;

-- Solo metadatos públicos; conserva el filtro de publicación y las columnas previas.
create or replace view public.public_tournament_editions as
select id,name,slug,description,cover_path,started_at,closed_at,public_slug
from public.tournament_editions where status='archived' and is_published;

-- Ambas direcciones vuelven a comprobar la visibilidad de la misma edición.
create or replace function public.public_tournament_detail(p_slug text)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('edition',to_jsonb(e),'data',a.data)
  from public_tournament_editions e
  join tournament_archive_public a on a.edition_id=e.id
  where e.slug=p_slug or e.public_slug=p_slug
$$;
revoke all on function public.public_tournament_detail(text) from public,anon,authenticated;
grant execute on function public.public_tournament_detail(text) to anon,authenticated;

insert into public.schema_migrations(version,description)
values('048','URLs públicas legibles de ediciones, conservando enlaces anteriores');
notify pgrst, 'reload schema';
commit;
