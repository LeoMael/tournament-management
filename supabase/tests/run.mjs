// Base aislada en memoria: no usa .env ni conecta con Supabase.
// PGLITE_MODULE puede apuntar al módulo instalado fuera del repositorio.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
const root = fileURLToPath(new URL('../', import.meta.url))
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage; create schema extensions;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,metadata jsonb,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema public,auth,storage to anon,authenticated;
    grant select,insert,update,delete on storage.objects to anon,authenticated;
  `)
  const files = ['01_schema.sql', '02_seed.sql', ...fs.readdirSync(root + 'migrations').filter((x) => x.endsWith('.sql')).sort().map((x) => 'migrations/' + x)]
  for (const file of files) {
    // Verifica los contratos históricos antes de la separación autorizada en 047.
    if (file === 'migrations/047_archive_teams_without_ff_rooms.sql') break
    if (file === 'migrations/036_public_team_list_visibility.sql') await db.exec(fs.readFileSync(root + 'tests/team_visibility_before.sql', 'utf8'))
    if (file === 'migrations/035_delete_open_ff_rooms.sql') {
      await db.exec(fs.readFileSync(root + 'tests/ff_results_preserve_before.sql', 'utf8'))
      await db.exec(`delete from ff_legacy_functions where oid='public.delete_solo_room(uuid,uuid,text)'::regprocedure`)
    }
    if (['migrations/032_ff_room_results_payments.sql', 'migrations/033_ff_room_whatsapp.sql', 'migrations/034_delete_completed_ff_rooms.sql'].includes(file)) await db.exec(fs.readFileSync(root + 'tests/ff_results_preserve_before.sql', 'utf8'))
    if (file === 'migrations/029_duo_room_foundation.sql') await db.exec(fs.readFileSync(root + 'tests/duo_foundation_before.sql', 'utf8'))
    if (file === 'migrations/030_solo_top_foundation.sql') {
      await db.exec(fs.readFileSync(root + 'tests/duo_foundation_before.sql', 'utf8'))
      await db.exec(fs.readFileSync(root + 'tests/solo_top_foundation_before.sql', 'utf8'))
    }
    if (file === 'migrations/025_team_prize_yape_phone.sql') await db.exec(fs.readFileSync(root + 'tests/team_prize_phone_before.sql', 'utf8'))
    if (file === 'migrations/022_solo_confirmation_counter.sql') {
      await db.exec(fs.readFileSync(root + 'tests/solo_confirmation_before.sql', 'utf8'))
    }
    if (file === 'migrations/021_solo_prize_yape_phone.sql') {
      await db.exec(fs.readFileSync(root + 'tests/solo_prize_phone_before.sql', 'utf8'))
    }
    if (file === 'migrations/013_solo_registration_slots.sql') {
      await db.exec(fs.readFileSync(root + 'tests/solo_slots_before_migration.sql', 'utf8'))
    }
    if (file === 'migrations/017_solo_room_announcements.sql') {
      await db.exec(`insert into solo_rooms(id,name,scheduled_at,closes_at,capacity,entry_price,kill_reward,booyah_reward)
        values('00000000-0000-0000-0000-000000001700','Borrador previo',now()+interval '2 days',now()+interval '1 day',2,2,1,10)`)
    }
    // gen_random_uuid es nativo; estos escenarios no utilizan las otras funciones de pgcrypto.
    await db.exec(fs.readFileSync(root + file, 'utf8').replace('create extension if not exists pgcrypto;', ''))
    if (file === 'migrations/013_solo_registration_slots.sql') {
      await db.exec(fs.readFileSync(root + 'tests/solo_slots_after_migration.sql', 'utf8'))
      console.log('PASS solo_slots_backfill')
    }
    if (file === 'migrations/017_solo_room_announcements.sql') {
      await db.exec(`do $$ begin
        if (select is_announced from solo_rooms where id='00000000-0000-0000-0000-000000001700') is distinct from false
          or exists(select 1 from public_solo_rooms where id='00000000-0000-0000-0000-000000001700') then
          raise exception 'TEST: migración publicó borrador existente';
        end if;
      end $$;
      delete from solo_rooms where id='00000000-0000-0000-0000-000000001700'`)
      console.log('PASS existing_solo_drafts_hidden')
    }
    console.log('OK', file)
    if (file === 'migrations/036_public_team_list_visibility.sql') {
      await db.exec(fs.readFileSync(root + 'tests/team_visibility_after.sql', 'utf8'))
      console.log('PASS public_team_visibility_preserves_existing_data_functions_and_views')
    }
    if (file === 'migrations/035_delete_open_ff_rooms.sql') {
      await db.exec(fs.readFileSync(root + 'tests/ff_results_preserve_after.sql', 'utf8'))
      console.log('PASS solo_contracts_preserved_except_authorized_room_deletion')
    }
    if (['migrations/032_ff_room_results_payments.sql', 'migrations/033_ff_room_whatsapp.sql', 'migrations/034_delete_completed_ff_rooms.sql'].includes(file)) {
      await db.exec(fs.readFileSync(root + 'tests/ff_results_preserve_after.sql', 'utf8'))
      console.log('PASS existing_solo_contracts_preserved', file)
    }
    if (file === 'migrations/029_duo_room_foundation.sql') {
      await db.exec(fs.readFileSync(root + 'tests/duo_foundation_after.sql', 'utf8'))
      console.log('PASS duo_foundation_preserves_existing_contracts_and_solo_data')
    }
    if (file === 'migrations/030_solo_top_foundation.sql') {
      await db.exec(fs.readFileSync(root + 'tests/duo_foundation_after.sql', 'utf8'))
      console.log('PASS solo_top_preserves_solo_and_duo_contracts_and_data')
    }
    if (file === 'migrations/025_team_prize_yape_phone.sql') {
      await db.exec(fs.readFileSync(root + 'tests/team_prize_phone_after.sql', 'utf8'))
      console.log('PASS team_prize_phone_backfill')
    }
    if (file === 'migrations/022_solo_confirmation_counter.sql') {
      await db.exec(fs.readFileSync(root + 'tests/solo_confirmation_after.sql', 'utf8'))
      console.log('PASS solo_confirmation_backfill')
    }
    if (file === 'migrations/021_solo_prize_yape_phone.sql') {
      await db.exec(fs.readFileSync(root + 'tests/solo_prize_phone_after.sql', 'utf8'))
      console.log('PASS solo_prize_phone_backfill')
    }
  }
  await db.exec(`
    insert into auth.users values ('00000000-0000-0000-0000-000000000001','admin@test.local'),('00000000-0000-0000-0000-000000000002','reviewer@test.local'),('00000000-0000-0000-0000-000000000003','editor@test.local');
    insert into admins(user_id,email,role) select id,email,case when email like 'reviewer%' then 'revisor_arbitro' when email like 'editor%' then 'editor' else 'admin' end from auth.users;
    set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
  `)
  for (const file of ['tournament_modules.sql', 'tournament_permissions.sql', 'tournament_archive_roster.sql', 'solo_cancellations.sql', 'solo_room_deletion.sql', 'solo_bulk_results.sql', 'solo_slots.sql', 'public_solo_slots.sql', 'completed_solo_room_deletion.sql', 'solo_room_announcements.sql', 'solo_registration_deletion.sql', 'solo_room_schedule.sql', 'solo_room_pause.sql', 'solo_optional_education.sql', 'solo_prize_phone.sql', 'solo_confirmation_counter.sql', 'solo_access_counter.sql', 'ff_squad_whatsapp.sql', 'team_prize_phone.sql']) {
    await db.exec(fs.readFileSync(root + 'tests/' + file, 'utf8'))
    console.log('PASS', file)
  }
  await db.exec(fs.readFileSync(root + 'tests/team_prize_payments.sql', 'utf8'))
  console.log('PASS team_prize_payments.sql')
  await db.exec(fs.readFileSync(root + 'tests/solo_room_details.sql', 'utf8'))
  console.log('PASS solo_room_details.sql')
  await db.exec(fs.readFileSync(root + 'tests/empty_paused_solo_room_deletion.sql', 'utf8'))
  console.log('PASS empty_paused_solo_room_deletion.sql')
  await db.exec(fs.readFileSync(root + 'tests/duo_foundation.sql', 'utf8'))
  console.log('PASS duo_foundation.sql')
  await db.exec(fs.readFileSync(root + 'tests/solo_top_foundation.sql', 'utf8'))
  console.log('PASS solo_top_foundation.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_room_registrations.sql', 'utf8'))
  console.log('PASS ff_room_registrations.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_room_results.sql', 'utf8'))
  console.log('PASS ff_room_results.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_room_whatsapp.sql', 'utf8'))
  console.log('PASS ff_room_whatsapp.sql')
  await db.exec(fs.readFileSync(root + 'tests/completed_ff_room_deletion.sql', 'utf8'))
  console.log('PASS completed_ff_room_deletion.sql')
  await db.exec(fs.readFileSync(root + 'tests/open_ff_room_deletion.sql', 'utf8'))
  console.log('PASS open_ff_room_deletion.sql')
  await db.exec(fs.readFileSync(root + 'tests/team_list_visibility.sql', 'utf8'))
  console.log('PASS team_list_visibility.sql')
  await db.exec(fs.readFileSync(root + 'tests/team_confirmation_counter.sql', 'utf8'))
  console.log('PASS team_confirmation_counter.sql')
  await db.exec(fs.readFileSync(root + 'tests/team_roster_nicknames.sql', 'utf8'))
  console.log('PASS team_roster_nicknames.sql')
  await db.exec(fs.readFileSync(root + 'tests/team_assignment_notices.sql', 'utf8'))
  console.log('PASS team_assignment_notices.sql')
  await db.exec(fs.readFileSync(root + 'tests/mlbb_match_access.sql', 'utf8'))
  console.log('PASS mlbb_match_access.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_rules_attendance.sql', 'utf8'))
  console.log('PASS ff_rules_attendance.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_assignment_slot.sql', 'utf8'))
  console.log('PASS ff_assignment_slot.sql')
  await db.exec(fs.readFileSync(root + 'tests/mlbb_third_place_prizes.sql', 'utf8'))
  console.log('PASS mlbb_third_place_prizes.sql')
  await db.exec(fs.readFileSync(root + 'tests/finish_tournament_edition.sql', 'utf8'))
  console.log('PASS finish_tournament_edition.sql')
  await db.exec(fs.readFileSync(root + 'tests/finish_teams_independent_rooms.sql', 'utf8'))
  console.log('PASS finish_teams_independent_rooms.sql')
  await db.exec(fs.readFileSync(root + 'tests/finish_safe_updates.sql', 'utf8'))
  console.log('PASS finish_safe_updates.sql')
  for (const file of files.slice(files.indexOf('migrations/047_archive_teams_without_ff_rooms.sql'))) {
    if (file === 'migrations/051_ff_rooms_own_deadline.sql') break
    if (file === 'migrations/048_readable_tournament_urls.sql') await db.exec(`create temporary table url_editions_before as select id,slug from tournament_editions`)
    if (file === 'migrations/050_automatic_game_prize_pool.sql') await db.exec(`create temporary table automatic_pool_before as select jsonb_build_object(
      'prizes',(select jsonb_agg(to_jsonb(p) order by id) from prizes p),
      'pools',(select jsonb_agg(to_jsonb(p) order by game_key) from game_prize_pools p),
      'payments',(select jsonb_agg(to_jsonb(p) order by id) from team_prize_payments p)) as snapshot`)
    await db.exec(fs.readFileSync(root + file, 'utf8'))
    console.log('OK', file)
  }
  await db.exec(fs.readFileSync(root + 'tests/archive_teams_independent_rooms.sql', 'utf8'))
  console.log('PASS archive_teams_independent_rooms.sql')
  await db.exec(fs.readFileSync(root + 'tests/readable_tournament_urls.sql', 'utf8'))
  console.log('PASS readable_tournament_urls.sql')
  await db.exec(fs.readFileSync(root + 'tests/start_ff_room_directly.sql', 'utf8'))
  console.log('PASS start_ff_room_directly.sql')
  await db.exec(fs.readFileSync(root + 'tests/automatic_game_prize_pool.sql', 'utf8'))
  console.log('PASS automatic_game_prize_pool.sql')
  for (const file of ['team_prize_payments.sql', 'finish_tournament_edition.sql', 'tournament_permissions.sql']) {
    await db.exec(fs.readFileSync(root + 'tests/' + file, 'utf8'))
    console.log('PASS post-047', file)
  }
  await db.exec(fs.readFileSync(root + 'migrations/051_ff_rooms_own_deadline.sql', 'utf8'))
  console.log('OK 051_ff_rooms_own_deadline.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_rooms_own_deadline.sql', 'utf8'))
  console.log('PASS ff_rooms_own_deadline.sql')
  for (const file of ['start_ff_room_directly.sql', 'team_prize_payments.sql', 'tournament_permissions.sql']) {
    await db.exec(fs.readFileSync(root + 'tests/' + file, 'utf8'))
    console.log('PASS post-051', file)
  }
  await db.exec(fs.readFileSync(root + 'migrations/052_ff_room_capacity_visibility.sql', 'utf8'))
  console.log('OK 052_ff_room_capacity_visibility.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_room_capacity_visibility.sql', 'utf8'))
  console.log('PASS ff_room_capacity_visibility.sql')
  for (const file of ['ff_rooms_own_deadline.sql', 'start_ff_room_directly.sql', 'team_prize_payments.sql', 'tournament_permissions.sql', 'finish_tournament_edition.sql']) {
    await db.exec(fs.readFileSync(root + 'tests/' + file, 'utf8'))
    console.log('PASS post-052', file)
  }
  await db.exec(`create temporary table fn_before_053 as select p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) def from pg_proc p where p.pronamespace='public'::regnamespace;
    create temporary table views_before_053 as select viewname,definition from pg_views where schemaname='public'`)
  await db.exec(fs.readFileSync(root + 'migrations/053_ff_rooms_without_general_switches.sql', 'utf8'))
  console.log('OK 053_ff_rooms_without_general_switches.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_rooms_without_general_switches.sql', 'utf8'))
  console.log('PASS ff_rooms_without_general_switches.sql')
  for (const file of ['ff_room_capacity_visibility.sql', 'start_ff_room_directly.sql', 'team_prize_payments.sql', 'tournament_permissions.sql', 'finish_tournament_edition.sql']) {
    await db.exec(fs.readFileSync(root + 'tests/' + file, 'utf8'))
    console.log('PASS post-053', file)
  }
  await db.exec(`create temporary table fn_before_054 as select p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) def from pg_proc p where p.pronamespace='public'::regnamespace;
    create temporary table views_before_054 as select viewname,definition from pg_views where schemaname='public'`)
  await db.exec(fs.readFileSync(root + 'migrations/054_edit_open_ff_rooms_without_registrations.sql', 'utf8'))
  console.log('OK 054_edit_open_ff_rooms_without_registrations.sql')
  await db.exec(fs.readFileSync(root + 'tests/edit_open_ff_rooms_without_registrations.sql', 'utf8'))
  console.log('PASS edit_open_ff_rooms_without_registrations.sql')
  for (const file of ['ff_room_capacity_visibility.sql', 'start_ff_room_directly.sql', 'team_prize_payments.sql', 'tournament_permissions.sql', 'finish_tournament_edition.sql']) {
    await db.exec(fs.readFileSync(root + 'tests/' + file, 'utf8'))
    console.log('PASS post-054', file)
  }
  await db.exec(fs.readFileSync(root + 'tests/team_roster_add_and_logo.sql', 'utf8'))
  console.log('PASS team_roster_add_and_logo.sql')
  await db.exec(fs.readFileSync(root + 'tests/guest_team.sql', 'utf8'))
  console.log('PASS guest_team.sql')
  await db.exec(fs.readFileSync(root + 'tests/admin_team_registration.sql', 'utf8'))
  console.log('PASS admin_team_registration.sql')
  await db.exec(fs.readFileSync(root + 'migrations/055_ff_qualified_notice_counter.sql', 'utf8'))
  console.log('OK 055_ff_qualified_notice_counter.sql')
  await db.exec(fs.readFileSync(root + 'tests/ff_qualified_notice_counter.sql', 'utf8'))
  console.log('PASS ff_qualified_notice_counter.sql')
  await db.exec(fs.readFileSync(root + 'migrations/056_registration_deadline_per_game.sql', 'utf8'))
  console.log('OK 056_registration_deadline_per_game.sql')
  await db.exec(fs.readFileSync(root + 'migrations/057_any_payer_name.sql', 'utf8'))
  console.log('OK 057_any_payer_name.sql')
  await db.exec(fs.readFileSync(root + 'tests/any_payer_name.sql', 'utf8'))
  console.log('PASS any_payer_name.sql')
} finally {
  await db.close()
}
