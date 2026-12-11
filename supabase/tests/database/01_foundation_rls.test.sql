-- Testes de RLS e privilégios da fundação (pgTAP). Rodar com: pnpm db:test
-- Cobre RBAC-MATRIX (células ✘ da fundação), US-02 (18+), US-03 (consentimentos), F-01, F-05.
-- Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(42);

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'ana@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'bruno@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'admin@example.test');

update public.profiles set platform_role = 'admin', status = 'active'
  where id = '00000000-0000-4000-8000-00000000000c';

select is(
  (select count(*) from public.profiles where id in (
    '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b',
    '00000000-0000-4000-8000-00000000000c')),
  3::bigint, 'cadastro no Auth cria profiles');
select is(
  (select count(*) from public.profile_private where profile_id in (
    '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b')),
  2::bigint, 'cadastro no Auth cria profile_private');

-- ---------------------------------------------------------------- anon
set local role anon;
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon não lê profiles');
select throws_ok($$ select * from public.profile_private $$, '42501', null, 'anon não lê profile_private');
select throws_ok($$ select public.set_birth_date('1990-01-01') $$, '42501', null, 'anon não chama set_birth_date');
reset role;

-- ---------------------------------------------------------------- usuária A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select results_eq($$ select count(*)::int from public.profiles $$, $$ values (1) $$,
  'usuário lê só o próprio profile');
select results_eq($$ select count(*)::int from public.profile_private $$, $$ values (1) $$,
  'usuário lê só o próprio profile_private');
select results_eq(
  $$ with u as (update public.profiles set display_name = 'x' where id = '00000000-0000-4000-8000-00000000000b' returning 1) select count(*)::int from u $$,
  $$ values (0) $$, 'usuário não altera profile de outro');
select throws_ok($$ update public.profiles set platform_role = 'admin' where id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501', null, 'usuário não altera o próprio papel');
select throws_ok($$ update public.profiles set status = 'active' where id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501', null, 'usuário não altera o próprio status');
select throws_ok($$ update public.profile_private set birth_date = '1980-01-01' where profile_id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501', null, 'data de nascimento não é editável direto (F-05)');
select throws_ok($$ update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501', null, 'gênero exige consentimento específico (G-02)');
select lives_ok($$ insert into public.consents (profile_id, type, version) values ('00000000-0000-4000-8000-00000000000a', 'genero_preferencia', 'v1') $$,
  'usuário consente com uso de gênero/preferência');
select lives_ok($$ update public.profile_private set gender = 'mulher', seeking = '{homem}', radius_km = 10 where profile_id = '00000000-0000-4000-8000-00000000000a' $$,
  'com consentimento, usuário edita gênero, preferência e raio próprios');
select results_eq($$ select public.set_birth_date('1995-05-01')::text $$, $$ values ('pending_onboarding') $$,
  'adulto registra data de nascimento');
select throws_ok($$ select public.set_birth_date('1990-01-01') $$, '42501', null,
  'data de nascimento não pode ser trocada depois');
select throws_ok($$ insert into public.consents (profile_id, type, version) values ('00000000-0000-4000-8000-00000000000b', 'termos', 'v1') $$,
  '42501', null, 'usuário não registra consentimento de outro');
select lives_ok($$ insert into public.consents (profile_id, type, version) values ('00000000-0000-4000-8000-00000000000a', 'termos', 'v1') $$,
  'usuário registra o próprio consentimento');
select results_eq(
  $$ with u as (update public.consents set revoked_at = '2099-01-01' where profile_id = '00000000-0000-4000-8000-00000000000a' and type = 'termos' returning revoked_at) select (revoked_at <= now())::text from u $$,
  $$ values ('true') $$, 'data de revogação é definida pelo servidor (QA P2)');
select throws_ok($$ update public.profiles set display_name = '   ' where id = '00000000-0000-4000-8000-00000000000a' $$,
  '23514', null, 'nome só com espaços é recusado');
select results_eq(
  $$ with u as (update public.profile_private set seeking = '{homem,homem,mulher}' where profile_id = '00000000-0000-4000-8000-00000000000a' returning seeking) select seeking::text from u $$,
  $$ values ('{mulher,homem}') $$, '"quero conhecer" sem repetidos');
select lives_ok($$ update public.consents set revoked_at = now() where profile_id = '00000000-0000-4000-8000-00000000000a' and type = 'genero_preferencia' $$,
  'usuário revoga o consentimento de gênero');
select results_eq($$ select gender::text, seeking::text from public.profile_private where profile_id = '00000000-0000-4000-8000-00000000000a' $$,
  $$ values (null::text, '{}'::text) $$, 'revogar o consentimento apaga gênero e "quero conhecer" (LGPD)');
select results_eq(
  $$ with u as (update public.app_config set value = '{}' where key = 'limits' returning 1) select count(*)::int from u $$,
  $$ values (0) $$, 'usuário comum não altera app_config');
reset role;

-- ---------------------------------------------------------------- usuário B, menor de idade
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq(
  format($$ select public.set_birth_date(%L)::text $$, (current_date - interval '17 years')::date),
  $$ values ('underage') $$, 'menor de 18 vira underage (US-02)');
select results_eq(
  $$ with u as (update public.profiles set display_name = 'B' where id = '00000000-0000-4000-8000-00000000000b' returning 1) select count(*)::int from u $$,
  $$ values (0) $$, 'conta underage não edita o perfil');
select throws_ok($$ insert into public.consents (profile_id, type, version) values ('00000000-0000-4000-8000-00000000000b', 'termos', 'v1') $$,
  '42501', null, 'conta underage não registra novo consentimento');
reset role;

select is(
  (select count(*) from public.audit_log where action = 'underage_attempt' and entity_id = '00000000-0000-4000-8000-00000000000b'),
  1::bigint, 'tentativa de menor fica na auditoria');

-- audit_log comprovadamente não vazio: usuário comum continua sem ler (G-01)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.audit_log $$, $$ values (0) $$,
  'usuário comum não lê audit_log (com linhas existentes)');
select results_eq($$ select count(*)::int from public.consents where profile_id <> '00000000-0000-4000-8000-00000000000a' $$,
  $$ values (0) $$, 'usuário não lê consentimentos de outros');
select results_eq(
  $$ with u as (update public.consents set revoked_at = now() where profile_id <> '00000000-0000-4000-8000-00000000000a' returning 1) select count(*)::int from u $$,
  $$ values (0) $$, 'usuário não revoga consentimento de outros');
reset role;

-- authenticated sem sub no JWT não acessa nada
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.profiles $$, $$ values (0) $$, 'JWT sem sub não lê profiles');
select throws_ok($$ select public.set_birth_date('1990-01-01') $$, '28000', null, 'JWT sem sub não chama set_birth_date');
reset role;

set local role anon;
select throws_ok($$ select * from public.consents $$, '42501', null, 'anon não lê consents');
select throws_ok($$ select * from public.app_config $$, '42501', null, 'anon não lê app_config');
select throws_ok($$ select * from public.audit_log $$, '42501', null, 'anon não lê audit_log');
reset role;

-- ---------------------------------------------------------------- admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select throws_ok($$ select public.set_birth_date('1899-12-31') $$, '22023', null, 'data anterior a 1900 é recusada pela função');
select results_eq($$ select (count(*) >= 1) from public.audit_log $$, $$ values (true) $$,
  'admin lê audit_log');
select results_eq(
  $$ select count(*)::int from public.profile_private where profile_id <> '00000000-0000-4000-8000-00000000000c' $$,
  $$ values (0) $$, 'admin não lê dados sensíveis de outros (RBAC)');
select results_eq(
  $$ with u as (update public.app_config set value = '{"likes_per_minute":30}' where key = 'limits' returning 1) select count(*)::int from u $$,
  $$ values (1) $$, 'admin altera app_config');
reset role;
select is(
  (select count(*) from public.audit_log where action = 'app_config_update' and entity_id = 'limits'
     and actor_id = '00000000-0000-4000-8000-00000000000c' and metadata ? 'old' and metadata ? 'new'),
  1::bigint, 'alteração de app_config é auditada com valor antigo e novo (G-03)');
select is((select updated_by from public.app_config where key = 'limits'),
  '00000000-0000-4000-8000-00000000000c'::uuid, 'app_config registra quem alterou');

select * from finish();
rollback;
