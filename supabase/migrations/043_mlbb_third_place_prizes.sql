-- Reconoce el partido por el 3.º puesto de MLBB (round = 0) al calcular premios finales.
-- Conserva compatibilidad total con llaves anteriores sin partido por el 3.º puesto.
begin;
do $$ begin
  if not exists(select 1 from public.schema_migrations where version='026') then raise exception 'Se requiere 026'; end if;
  perform pg_advisory_xact_lock(724091);
end $$;

create or replace function public.team_prize_context(p_edition_id uuid,p_game_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s stages%rowtype; f matches%rowtype; tp matches%rowtype; podium jsonb:='[]'; candidates jsonb:='[]'; blocker text; final_round integer;
begin
  if not has_role(array['admin','revisor_arbitro']) then raise exception 'Sin permisos' using errcode='42501'; end if;
  if p_edition_id is distinct from current_edition_id() then raise exception 'La edición cambió. Actualiza la página.'; end if;
  if p_game_key is null or p_game_key not in ('ff','mlbb') then raise exception 'Juego inválido'; end if;
  select * into s from stages where edition_id=p_edition_id and game_key=p_game_key order by position desc,created_at desc,id desc limit 1;
  if not found then blocker:='Primero crea y termina la fase final del torneo.';
  elsif not exists(select 1 from matches where stage_id=s.id) or exists(select 1 from matches where edition_id=p_edition_id and stage_id in(select id from stages where game_key=p_game_key) and status<>'completed') then
    blocker:='Termina todas las partidas del juego antes de confirmar premios.';
  elsif p_game_key='ff' then
    if s.type<>'battle_royale' or jsonb_typeof(s.config->'podium') is distinct from 'array' then
      blocker:='Confirma el podio oficial Top 3 de la fase final de Free Fire.';
    elsif jsonb_array_length(s.config->'podium')<>3 or s.config->>'champion' is distinct from s.config->'podium'->>0 then
      blocker:='Confirma un podio oficial con tres equipos y el campeón en primer lugar.';
    else podium:=s.config->'podium'; end if;
  elsif s.type<>'single_elim' then blocker:='MLBB necesita una fase final de eliminación directa terminada.';
  else
    select max(round) into final_round from matches where stage_id=s.id and round>0;
    if final_round is null or (select count(*) from matches where stage_id=s.id and round=final_round)<>1 then blocker:='No se pudo identificar una única final de MLBB.';
    else
      select * into f from matches where stage_id=s.id and round=final_round;
      if f.team_a is null or f.team_b is null or f.winner_id is null or f.winner_id not in (f.team_a,f.team_b) then blocker:='La final debe tener dos equipos y un ganador válido.';
      else
        podium:=jsonb_build_array(f.winner_id,case when f.winner_id=f.team_a then f.team_b else f.team_a end);
        select * into tp from matches where stage_id=s.id and round=0 order by position limit 1;
        if found then
          if tp.status<>'completed' or tp.team_a is null or tp.team_b is null or tp.winner_id is null or tp.winner_id not in (tp.team_a,tp.team_b) then
            blocker:='El partido por el tercer puesto debe tener dos equipos y un ganador válido.';
          else
            candidates:=jsonb_build_array(tp.winner_id);
          end if;
        else
          select coalesce(jsonb_agg(distinct case when winner_id=team_a then team_b else team_a end),'[]') into candidates
            from matches where stage_id=s.id and round=final_round-1 and status='completed'
            and team_a is not null and team_b is not null and winner_id in(team_a,team_b);
          if jsonb_array_length(candidates)=0 then blocker:='No hay semifinalistas eliminados para asignar el tercer puesto.'; end if;
        end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('edition_id',p_edition_id,'game_key',p_game_key,'stage_id',s.id,'stage_name',s.name,
    'blocker',blocker,'podium',podium,'third_candidates',candidates,
    'teams',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'team_name',team_name,'captain_name',captain_name,'captain_whatsapp',captain_whatsapp,'prize_yape_phone',prize_yape_phone) order by team_name),'[]') from registrations where edition_id=p_edition_id and game_key=p_game_key and status='approved'),
    'prizes',(select coalesce(jsonb_agg(jsonb_build_object('place',place,'amount',amount,'reward_text',reward_text) order by place),'[]') from prizes where game_key=p_game_key and place between 1 and 3));
end $$;

revoke all on function public.team_prize_context(uuid,text) from public,anon,authenticated;
grant execute on function public.team_prize_context(uuid,text) to authenticated;

insert into public.schema_migrations(version,description) values('043','Partido por el tercer puesto de MLBB integrado al cálculo de premios finales');
notify pgrst,'reload schema';
commit;
