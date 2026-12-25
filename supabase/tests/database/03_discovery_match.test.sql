-- Testes de descoberta, score, curtidas, match, bloqueio e denúncia (pgTAP). Dados sintéticos.
-- US-11..US-15, US-25, US-26, US-28; BR-01..BR-08; paridade do score com packages/shared (G-06).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(45);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A: mulher que busca homens · B: homem que busca mulheres (compatível) · C: homem que busca homens (incompatível)
-- D: homem que busca mulheres, longe · E: homem pendente de onboarding · F: homem, vetor de paridade · G: homem compatível
-- Z: admin
insert into auth.users (id, email) values
  ('30000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('30000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('30000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('30000000-0000-4000-8000-00000000000d', 'd@example.test'),
  ('30000000-0000-4000-8000-00000000000e', 'e@example.test'),
  ('30000000-0000-4000-8000-00000000000f', 'f@example.test'),
  ('30000000-0000-4000-8000-000000000007', 'g@example.test'),
  ('30000000-0000-4000-8000-000000000009', 'z@example.test');

update public.profiles set status = 'active', display_name = upper(substr(id::text, 36, 1))
  where id::text like '30000000%' and id <> '30000000-0000-4000-8000-00000000000e';
update public.profiles set platform_role = 'admin' where id = '30000000-0000-4000-8000-000000000009';

insert into public.consents (profile_id, type, version)
select id, 'genero_preferencia', 'v1' from public.profiles where id::text like '30000000%';

update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.12, lng_rounded = -34.90,
  gender = 'homem', seeking = '{mulher}'
  where profile_id::text like '30000000%';
update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id = '30000000-0000-4000-8000-00000000000a';
update public.profile_private set seeking = '{homem}' where profile_id = '30000000-0000-4000-8000-00000000000c';
update public.profile_private set lat_rounded = -7.10, lng_rounded = -34.84 where profile_id = '30000000-0000-4000-8000-00000000000d';
update public.profile_private set radius_km = 20 where profile_id = '30000000-0000-4000-8000-00000000000f';
update public.profiles set last_active_at = now() - interval '40 days' where id = '30000000-0000-4000-8000-00000000000c';

insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{frutos_do_mar,japonesa,nordestina}', '{jantar_romantico}', '{2}', 'namoro_serio'
from public.profiles where id::text like '30000000%';
update public.food_profiles set relationship_intent = 'ainda_descobrindo' where profile_id = '30000000-0000-4000-8000-000000000007';
update public.food_profiles set cuisines = '{italiana,japonesa}', outing_styles = '{boteco,jantar_romantico}',
  price_ranges = '{3}', relationship_intent = 'ainda_descobrindo'
  where profile_id = '30000000-0000-4000-8000-00000000000f';

insert into public.availability (profile_id, weekday, period)
select id, 5, 'noite' from public.profiles where id::text like '30000000%';
-- M14-B (R-P5): A e o perfil 7 mostram a faixa, para o preço contar no par do arredondamento (GK-1)
insert into public.profile_food_visibility (profile_id, visible_fields) values
  ('30000000-0000-4000-8000-00000000000a', '{price_range}'), ('30000000-0000-4000-8000-000000000007', '{price_range}')
on conflict (profile_id) do update set visible_fields = excluded.visible_fields;
insert into public.availability (profile_id, weekday, period) values ('30000000-0000-4000-8000-00000000000f', 6, 'tarde');

insert into storage.objects (bucket_id, name) values ('profile-photos', '30000000-0000-4000-8000-00000000000a/a.jpg');
insert into public.profile_photos (profile_id, path, position) values ('30000000-0000-4000-8000-00000000000a', '30000000-0000-4000-8000-00000000000a/a.jpg', 0);

insert into public.consents (profile_id, type, version) values ('30000000-0000-4000-8000-00000000000a', 'restricoes_alimentares', 'v1');
insert into public.dietary_private (profile_id, restrictions) values ('30000000-0000-4000-8000-00000000000a', '{halal}');
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, dietary_options, lat, lng) values
  ('40000000-0000-4000-8000-000000000001', 'Com halal', 'Boa Viagem', 'Rua 1', '{japonesa}', 2, '{halal}', -8.12, -34.90),
  ('40000000-0000-4000-8000-000000000002', 'Sem halal', 'Boa Viagem', 'Rua 2', '{japonesa}', 2, '{}', -8.12, -34.90);

-- ---------------------------------------------------------------- usuária A: descoberta
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select ok(exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000b'),
  'feed mostra pessoa compatível');
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000c'),
  'feed não mostra quem não busca o gênero da usuária');
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000d'),
  'feed não mostra quem está fora do raio');
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id in
  ('30000000-0000-4000-8000-00000000000e', '30000000-0000-4000-8000-000000000009')),
  'feed não mostra perfil pendente nem admin');
select results_eq($$ select score, distance_km, age from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000b' $$,
  $$ values (100, 3, 31) $$, 'perfis idênticos no mesmo lugar: score 100, distância em faixa (até 3 km), idade');
select results_eq($$ select score from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000f' $$,
  $$ values (72) $$, 'paridade com packages/shared: vetor de referência dá 72 (G-06)');
select results_eq($$ select jsonb_array_length(reasons) <= 3 from public.get_discovery_feed() limit 1 $$, $$ values (true) $$,
  'no máximo 3 motivos');
select results_eq($$ select reasons->>2 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000b' $$,
  $$ values ('Ambos livres sexta à noite') $$, 'desempate dos motivos igual ao shared (GK-2)');
select results_eq($$ select score from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-000000000007' $$,
  $$ values (93) $$, 'meio ponto arredonda para cima, igual ao shared (GK-1)');
select results_eq($$ select count(*)::int from public.profile_private where profile_id = '30000000-0000-4000-8000-00000000000b' $$,
  $$ values (0) $$, 'dados sensíveis do candidato não são legíveis diretamente');

reset role;
update public.profiles set last_active_at = now() - interval '40 days' where id = '30000000-0000-4000-8000-00000000000b';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000b'),
  'perfil inativo há mais de 30 dias sai do feed (BR-05)');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.touch_activity() $$, 'abrir o app registra atividade');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000b'),
  'perfil volta ao feed ao abrir o app (BR-05, GK-3)');

-- curtidas e match
select results_eq($$ select public.interact('30000000-0000-4000-8000-00000000000b', 'like') is null $$, $$ values (true) $$,
  'like unilateral não cria match (BR-01)');
select throws_ok($$ select public.interact('30000000-0000-4000-8000-00000000000b', 'like') $$, '23505', null,
  'interação repetida é recusada (BR-02)');
select throws_ok($$ select public.interact('30000000-0000-4000-8000-00000000000c', 'like') $$, '42501', null,
  'não interage com quem não é elegível');
select lives_ok($$ select public.interact('30000000-0000-4000-8000-000000000007', 'pass') $$, 'passar');
select results_eq($$ select public.undo_last_pass()::text $$, $$ values ('30000000-0000-4000-8000-000000000007') $$,
  'desfazer o último passar (US-13)');
select throws_ok($$ select public.undo_last_pass() $$, 'P0002', null, 'não há o que desfazer duas vezes');
select lives_ok($$ select public.interact('30000000-0000-4000-8000-000000000007', 'pass') $$, 'passar de novo o mesmo card');
select throws_ok($$ select public.undo_last_pass() $$, 'P0002', null, 'desfazer só uma vez por card (BR-06)');
select throws_ok($$ select public.interact('30000000-0000-4000-8000-00000000000d', 'like') $$, '42501', null,
  'não curte quem está fora do raio');
reset role;

-- ---------------------------------------------------------------- B curte de volta → match
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.interactions $$, $$ values (0) $$,
  'B não vê quem curtiu B (só as próprias interações)');
select ok(public.interact('30000000-0000-4000-8000-00000000000a', 'like') is not null, 'like recíproco cria match (US-14)');
select results_eq($$ select count(*)::int from public.get_my_matches() $$, $$ values (1) $$, 'um único match para o par');
select throws_ok($$ select status from public.matches $$, '42501', null, 'tabela matches não é legível direto (BR-03)');
select ok(exists (select 1 from storage.objects where name = '30000000-0000-4000-8000-00000000000a/a.jpg'),
  'match vê a foto do outro no storage');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select ok(not exists (select 1 from storage.objects where name = '30000000-0000-4000-8000-00000000000a/a.jpg'),
  'quem não é elegível nem match não vê a foto');
select throws_ok($$ select public.report_user('30000000-0000-4000-8000-00000000000a', 'card', 'outro') $$, '42501', null,
  'não denuncia quem nunca pôde ver');
reset role;

-- ---------------------------------------------------------------- A: match, restaurantes, denúncia, bloqueio
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000b'),
  'quem virou match sai do feed');
select results_eq($$ select other_id::text from public.get_my_matches() $$, $$ values ('30000000-0000-4000-8000-00000000000b') $$,
  'lista de matches');
select results_eq(
  $$ select array_agg(name order by name) from public.get_match_restaurants((select match_id from public.get_my_matches() limit 1)) where name in ('Com halal', 'Sem halal') $$,
  $$ values (array['Com halal']) $$, 'restaurantes sugeridos respeitam restrições sem revelá-las (US-15)');
select ok(public.report_user('30000000-0000-4000-8000-00000000000b', 'card', 'assedio', 'teste') is not null, 'denunciar (US-26)');
select ok(public.report_user('30000000-0000-4000-8000-00000000000f', 'card', 'perfil_falso') is not null, 'denunciar candidato do feed');
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000f'),
  'card denunciado some do feed (GK-6)');
select throws_ok($$ select public.undo_last_pass() $$, 'P0002', null, 'desfazer não devolve o card denunciado');
select lives_ok($$ select public.block_user('30000000-0000-4000-8000-00000000000b') $$, 'bloquear (US-25)');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select (select count(*) from public.get_my_matches()) + (select count(*) from public.blocks) + (select count(*) from public.reports) $$,
  $$ values (0::bigint) $$, 'bloqueado perde o match e não vê bloqueio nem denúncia (BR-03, BR-04)');
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = '30000000-0000-4000-8000-00000000000a'),
  'bloqueado não vê quem bloqueou no feed');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
-- M5 (Gatekeeper PR #17): o admin vê denúncias só pela RPC (sem leitura direta da tabela)
select results_eq($$ select count(*)::int from public.admin_list_reports(null) where reported_id = '30000000-0000-4000-8000-00000000000b' $$, $$ values (1) $$,
  'admin vê a denúncia (US-27)');
reset role;

-- ---------------------------------------------------------------- limite de abuso e localização
update public.app_config set value = jsonb_set(value, '{likes_per_minute}', '1') where key = 'limits';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.interact('30000000-0000-4000-8000-000000000007', 'like') $$, '53400', null,
  'limite de curtidas por minuto (US-28)');
select lives_ok($$ select public.set_approx_location(-8.123456, -34.901234) $$, 'registrar localização aproximada');
select lives_ok($$ select public.set_approx_location(-8.50, -35.20) $$, 'segunda mudança em menos de 15 min é aceita mas ignorada');
select results_eq($$ select lat_rounded::text || ',' || lng_rounded::text from public.profile_private $$,
  $$ values ('-8.12,-34.90') $$, 'localização guardada arredondada (~1 km, ADR-007)');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ update public.app_config set value = '{"gastronomia":0,"estilo_saida":0,"intencao":0,"disponibilidade":0,"preco":0,"distancia":0}' where key = 'score_weights' $$,
  '22023', null, 'pesos inválidos são recusados');
reset role;

select * from finish();
rollback;
