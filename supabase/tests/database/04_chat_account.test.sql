-- Testes de chat, quebra-gelo, evidência de denúncia e exclusão de conta (pgTAP). Dados sintéticos.
-- US-16, US-17, US-18, US-26, US-04; BR-08.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(33);

-- ---------------------------------------------------------------- fixtures: A e B com match ativo; C de fora
insert into auth.users (id, email) values
  ('50000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('50000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('50000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('50000000-0000-4000-8000-000000000009', 'z@example.test');
update public.profiles set status = 'active' where id::text like '50000000%';
update public.profiles set platform_role = 'admin' where id = '50000000-0000-4000-8000-000000000009';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_range, relationship_intent)
select id, '{japonesa,nordestina,pizza}', '{boteco}', 2, 'conhecer_pessoas' from public.profiles where id::text like '50000000%';
insert into storage.objects (bucket_id, name) values ('profile-photos', '50000000-0000-4000-8000-00000000000a/a.jpg');
insert into public.profile_photos (profile_id, path, position) values ('50000000-0000-4000-8000-00000000000a', '50000000-0000-4000-8000-00000000000a/a.jpg', 0);
insert into public.availability (profile_id, weekday, period) values ('50000000-0000-4000-8000-00000000000a', 5, 'noite');
insert into public.matches (id, user_a, user_b) values
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-00000000000a', '50000000-0000-4000-8000-00000000000b');
-- interação de A com B (permite denunciar)
insert into public.interactions (actor_id, target_id, type) values
  ('50000000-0000-4000-8000-00000000000a', '50000000-0000-4000-8000-00000000000b', 'like'),
  ('50000000-0000-4000-8000-00000000000b', '50000000-0000-4000-8000-00000000000a', 'like');

-- ---------------------------------------------------------------- A conversa
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(public.send_message('60000000-0000-4000-8000-000000000001', '  Oi! Bora de japonesa?  ') is not null, 'participante envia mensagem (US-16)');
select results_eq($$ select body from public.messages $$, $$ values ('Oi! Bora de japonesa?') $$, 'mensagem sem espaços extras');
select throws_ok($$ select public.send_message('60000000-0000-4000-8000-000000000001', '   ') $$, '22023', null, 'mensagem vazia é recusada');
select throws_ok($$ select public.send_message('60000000-0000-4000-8000-000000000001', E'\n\t\u00a0\u200b') $$, '22023', null, 'mensagem só com espaços invisíveis é recusada');
select throws_ok($$ select public.send_message('60000000-0000-4000-8000-000000000001', repeat('x', 1001)) $$, '22023', null, 'mais de 1.000 caracteres é recusado');
select throws_ok($$ insert into public.messages (match_id, sender_id, body) values ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-00000000000a', 'direto') $$,
  '42501', null, 'mensagem só pela RPC (sem insert direto)');
select ok((select count(*) from public.get_icebreakers('60000000-0000-4000-8000-000000000001')) between 2 and 4, 'quebra-gelo por regra (US-17)');
select results_eq($$ select count(*)::int from public.get_icebreakers('60000000-0000-4000-8000-000000000001') g where g like '%japonesa%' $$,
  $$ values (1) $$, 'quebra-gelo usa culinária em comum');
reset role;

-- ---------------------------------------------------------------- C, de fora do match
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.messages $$, $$ values (0) $$, 'quem não é do match não lê as mensagens');
select throws_ok($$ select public.send_message('60000000-0000-4000-8000-000000000001', 'oi') $$, '42501', null,
  'quem não é do match não envia (BR-08)');
select throws_ok($$ select * from public.get_icebreakers('60000000-0000-4000-8000-000000000001') $$, '42501', null,
  'quem não é do match não vê quebra-gelo');
reset role;

-- ---------------------------------------------------------------- B responde e denuncia: evidência guardada
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select ok(public.send_message('60000000-0000-4000-8000-000000000001', 'Bora!') is not null, 'outro participante responde');
select results_eq($$ select count(*)::int from public.messages $$, $$ values (2) $$, 'participante lê a conversa');
select ok(public.report_user('50000000-0000-4000-8000-00000000000a', 'chat', 'assedio') is not null, 'denúncia pelo chat');
select lives_ok($$ select public.unmatch('60000000-0000-4000-8000-000000000001') $$, 'desfazer match (US-18)');
select results_eq($$ select count(*)::int from public.messages $$, $$ values (0) $$, 'desfazer match fecha o chat');
select throws_ok($$ select public.send_message('60000000-0000-4000-8000-000000000001', 'oi?') $$, '42501', null,
  'não envia em match encerrado');
reset role;

select results_eq($$ select jsonb_array_length(snapshot) from public.report_evidence $$, $$ values (2) $$,
  'denúncia guarda cópia das mensagens (US-26, F-04)');

-- ---------------------------------------------------------------- A exclui a conta
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select public.prepare_account_deletion() $$, $$ values (array['50000000-0000-4000-8000-00000000000a/a.jpg']) $$,
  'preparar exclusão devolve os arquivos a remover (US-04)');
reset role;

select is((select count(*) from public.deleted_conversation_archive where remaining_user_id = '50000000-0000-4000-8000-00000000000b'),
  1::bigint, 'conversa da conta excluída fica arquivada para apuração (OQ-16)');
select results_eq($$ select status::text, display_name from public.profiles where id = '50000000-0000-4000-8000-00000000000a' $$,
  $$ values ('deleted', null::text) $$, 'conta marcada como excluída e anonimizada');
select is((select (select count(*) from public.messages where sender_id = '50000000-0000-4000-8000-00000000000a')
  + (select count(*) from public.food_profiles where profile_id = '50000000-0000-4000-8000-00000000000a')
  + (select count(*) from public.profile_photos where profile_id = '50000000-0000-4000-8000-00000000000a')
  + (select count(*) from public.consents where profile_id = '50000000-0000-4000-8000-00000000000a' and revoked_at is null)),
  0::bigint, 'mensagens, perfil gastronômico, fotos e consentimentos ativos removidos');
select results_eq($$ select jsonb_array_length(snapshot) from public.report_evidence $$, $$ values (2) $$,
  'evidência da denúncia continua guardada');
select is((select count(*) from public.audit_log where action = 'account_deletion_requested'), 1::bigint, 'exclusão auditada');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select public.prepare_account_deletion() $$, $$ values ('{}'::text[]) $$, 'preparar de novo é idempotente (retentativa)');
select throws_ok($$ select public.report_user('50000000-0000-4000-8000-00000000000b', 'chat', 'outro') $$, '42501', null, 'conta excluída não denuncia');
select throws_ok($$ select public.block_user('50000000-0000-4000-8000-00000000000b') $$, '42501', null, 'conta excluída não bloqueia');
reset role;
select results_eq($$ select count(*)::int from public.deleted_conversation_archive $$, $$ values (1) $$, 'retentativa não duplica o arquivo');

-- RLS do arquivo e das mensagens (GK-10)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.deleted_conversation_archive $$, $$ values (0) $$, 'participante restante não lê o arquivo');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.deleted_conversation_archive $$, $$ values (0) $$, 'terceiro não lê o arquivo');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.deleted_conversation_archive $$, $$ values (1) $$, 'admin lê o arquivo');
select results_eq($$ select count(*)::int from public.messages $$, $$ values (0) $$, 'admin não lê mensagens');
reset role;

-- conta suspensa não se autoexclui (GK-9)
update public.profiles set status = 'suspended' where id = '50000000-0000-4000-8000-00000000000c';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"50000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', null, 'conta suspensa não se autoexclui (US-02)');
reset role;

select * from finish();
rollback;
