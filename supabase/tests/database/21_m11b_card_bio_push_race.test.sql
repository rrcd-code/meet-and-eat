-- Testes do M11-B (pgTAP): "Sobre mim" no get_profile_card (D34-06) e correções do push (GK57-1, GK57-2).
-- Dados sintéticos. A corrida real entre duas sessões fica em supabase/tests/concurrency/gk57_push_report_race.sh;
-- aqui o caminho do unique_violation é exercitado de forma determinística (o pendente igual já existe quando
-- push_report/push_claim devolvem a linha para 'pending', e não há mais pré-conferência).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(24);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher · B homem (match com A, bio aprovada) · C homem (match com A, bio em análise) · D homem (match com A,
-- bio oculta pelo admin) · E homem (match com A, sem bio) · F homem (match com A; bloqueia A) · G homem (match
-- com A; suspenso) · H homem (sem match nem candidato visível)
insert into auth.users (id, email) values
  ('c1600000-0000-4000-8000-00000000000a', 'm11b-a@example.test'),
  ('c1600000-0000-4000-8000-00000000000b', 'm11b-b@example.test'),
  ('c1600000-0000-4000-8000-00000000000c', 'm11b-c@example.test'),
  ('c1600000-0000-4000-8000-00000000000d', 'm11b-d@example.test'),
  ('c1600000-0000-4000-8000-00000000000e', 'm11b-e@example.test'),
  ('c1600000-0000-4000-8000-00000000000f', 'm11b-f@example.test'),
  ('c1600000-0000-4000-8000-000000000010', 'm11b-g@example.test'),
  ('c1600000-0000-4000-8000-000000000011', 'm11b-h@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa B1' where id::text like 'c1600000%';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{japonesa}', '{boteco}', '{2}', 'namoro_serio' from public.profiles where id::text like 'c1600000%';
insert into public.matches (id, user_a, user_b, status)
select ('c1640000-0000-4000-8000-0000000000' || right(p.id::text, 2))::uuid, 'c1600000-0000-4000-8000-00000000000a', p.id, 'active'
from public.profiles p where p.id::text like 'c1600000%' and p.id not in
  ('c1600000-0000-4000-8000-00000000000a', 'c1600000-0000-4000-8000-000000000011');
-- bios: o gatilho de moderação age na mudança da bio; o estado de revisão é fixado depois, como postgres
update public.profiles set bio = 'Gosto de tapioca e de cinema' where id::text like 'c1600000%';
update public.profiles set bio_hidden_at = null where id::text like 'c1600000%';
update public.profiles set bio_hidden_at = now() where id in ('c1600000-0000-4000-8000-00000000000c',
  'c1600000-0000-4000-8000-00000000000d', 'c1600000-0000-4000-8000-00000000000a');
insert into private.bio_moderation (profile_id, hidden_by, note) values
  ('c1600000-0000-4000-8000-00000000000c', null, 'pendente de revisão'),
  ('c1600000-0000-4000-8000-00000000000d', null, 'oculta pelo admin (sintético)')
on conflict (profile_id) do nothing;
update public.profiles set bio = null where id = 'c1600000-0000-4000-8000-00000000000e';
create temp table ref (k text primary key, v jsonb);
grant select, insert, update on ref to authenticated, service_role;

-- ---------------------------------------------------------------- D34-06: bio no card
select ok((select prosecdef and array_to_string(proconfig, ';') = 'search_path=""' from pg_proc
           where oid = 'public.get_profile_card(uuid)'::regprocedure),
  'get_profile_card continua security definer com search_path vazio');
select ok(not (private.profile_public_card('c1600000-0000-4000-8000-00000000000b') ? 'bio'),
  'a bio não entra no profile_public_card (o feed não a recebe duas vezes)');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1600000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.get_profile_card('c1600000-0000-4000-8000-00000000000b') ->> 'bio', 'Gosto de tapioca e de cinema',
  'match ativo: a bio aprovada aparece no card');
insert into ref select 'C', public.get_profile_card('c1600000-0000-4000-8000-00000000000c');
insert into ref select 'D', public.get_profile_card('c1600000-0000-4000-8000-00000000000d');
insert into ref select 'E', public.get_profile_card('c1600000-0000-4000-8000-00000000000e');
select ok((select bool_and(v ? 'bio' and v -> 'bio' = 'null'::jsonb) from ref where k in ('C', 'D', 'E')),
  'em análise, oculta e sem bio: a chave existe e vale null nos três');
select is((select count(distinct (v -> 'bio')::text)::int from ref where k in ('C', 'D', 'E')), 1,
  'em análise e oculta são indistinguíveis de "sem descrição"');
select ok(not exists (select 1 from ref where k in ('C', 'D') and (v::text like '%tapioca%' or v::text like '%análise%'
                      or v::text like '%oculta%' or v::text like '%hidden%')),
  'nenhum texto, nota ou marca de moderação vaza no card');
select is(public.get_profile_card('c1600000-0000-4000-8000-00000000000a') -> 'bio', 'null'::jsonb,
  'o próprio card também não mostra a bio em análise (o autor vê "Em análise" pelas extras)');
reset role;

-- bloqueio e conta suspensa: mesmo erro neutro, sem bio
insert into public.blocks (blocker_id, blocked_id) values ('c1600000-0000-4000-8000-00000000000f', 'c1600000-0000-4000-8000-00000000000a');
update public.profiles set status = 'suspended' where id = 'c1600000-0000-4000-8000-000000000010';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1600000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.get_profile_card('c1600000-0000-4000-8000-00000000000f') $$, 'P0001', 'profile_unavailable',
  'bloqueado pela outra pessoa: profile_unavailable (sem bio)');
select throws_ok($$ select public.get_profile_card('c1600000-0000-4000-8000-000000000010') $$, 'P0001', 'profile_unavailable',
  'conta suspensa: profile_unavailable (sem bio)');
select throws_ok($$ select public.get_profile_card('c1600000-0000-4000-8000-000000000011') $$, 'P0001', 'profile_unavailable',
  'sem match nem candidato visível: profile_unavailable');
reset role;
-- admin aprova a bio de C: aparece na próxima leitura
update public.profiles set bio_hidden_at = null where id = 'c1600000-0000-4000-8000-00000000000c';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1600000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.get_profile_card('c1600000-0000-4000-8000-00000000000c') ->> 'bio', 'Gosto de tapioca e de cinema',
  'aprovada pelo admin: a bio aparece na próxima leitura');
reset role;

-- ---------------------------------------------------------------- GK57-1: corrida no push_report/push_claim
select ok((select prosecdef and array_to_string(proconfig, ';') = 'search_path=""' from pg_proc
           where oid = 'private.push_requeue(bigint,timestamptz)'::regprocedure)
  and not has_function_privilege('authenticated', 'private.push_requeue(bigint,timestamptz)', 'execute')
  and not has_function_privilege('service_role', 'private.push_requeue(bigint,timestamptz)', 'execute')
  and not has_function_privilege('anon', 'private.push_requeue(bigint,timestamptz)', 'execute'),
  'push_requeue: security definer, search_path vazio e sem execução pela API');

-- B tem aparelho; dois avisos em envio na mesma reivindicação: um (match B) entregue, outro (jogo) nova tentativa
insert into public.push_tokens (profile_id, token) values
  ('c1600000-0000-4000-8000-00000000000b', 'fcm-B1:' || repeat('x', 40));
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, status, attempts,
    claim_id, locked_until, coalesced, ref_seq)
values
  ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
   'match', 'match_new', 'match:c1640000-0000-4000-8000-00000000000b', 'sending', 1,
   'c16f0000-0000-4000-8000-000000000001', now() + interval '2 minutes', 1, null),
  ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
   'mensagem', 'message_new', 'mensagem:c1640000-0000-4000-8000-00000000000b', 'sending', 1,
   'c16f0000-0000-4000-8000-000000000001', now() + interval '2 minutes', 2, 10);
insert into ref select 'sentId', to_jsonb(id) from private.push_outbox where coalesce_key like 'match:c164%' and status = 'sending';
insert into ref select 'retryId', to_jsonb(id) from private.push_outbox where coalesce_key like 'mensagem:c164%' and status = 'sending';
-- o "gatilho" grava um pendente igual ao que vai voltar para a fila (estado da janela da corrida)
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, coalesced, ref_seq)
values ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
  'mensagem', 'message_new', 'mensagem:c1640000-0000-4000-8000-00000000000b', 1, 12);

set local role service_role;
select lives_ok($$ select public.push_report('c16f0000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object('ids', jsonb_build_array((select v from ref where k = 'sentId')), 'outcome', 'sent'),
                      jsonb_build_object('ids', jsonb_build_array((select v from ref where k = 'retryId')), 'outcome', 'retry'))) $$,
  'GK57-1: pendente igual no meio do relato não aborta o push_report');
reset role;
select is((select status from private.push_outbox where id = (select (v #>> '{}')::bigint from ref where k = 'sentId')), 'sent',
  'o aviso entregue no mesmo relato fica sent (não volta a ser enviado)');
select is((select status || '/' || drop_reason from private.push_outbox
           where id = (select (v #>> '{}')::bigint from ref where k = 'retryId')), 'dropped/merged',
  'a nova tentativa se junta ao pendente igual (dropped/merged)');
select is((select coalesced || '/' || ref_seq from private.push_outbox where status = 'pending'
           and coalesce_key = 'mensagem:c1640000-0000-4000-8000-00000000000b'), '3/12',
  'o pendente soma o que juntou e guarda o maior ref_seq');
select is((select count(*)::int from private.push_outbox where status = 'pending'
           and coalesce_key = 'mensagem:c1640000-0000-4000-8000-00000000000b'), 1, 'continua um pendente só por chave');

-- push_requeue sem pendente igual: volta para pending normalmente
update private.push_outbox set status = 'sending', claim_id = 'c16f0000-0000-4000-8000-000000000002',
  locked_until = now() + interval '2 minutes', drop_reason = null
  where id = (select (v #>> '{}')::bigint from ref where k = 'sentId');
select ok(private.push_requeue((select (v #>> '{}')::bigint from ref where k = 'sentId'), now() + interval '1 minute'),
  'sem pendente igual: push_requeue devolve true');
select ok((select status = 'pending' and claim_id is null and locked_until is null from private.push_outbox
       where id = (select (v #>> '{}')::bigint from ref where k = 'sentId')),
  'e a linha fica pending, sem claim nem trava');

-- push_claim: trava vencida + silêncio (adiar) com pendente igual já na fila → junta, sem abortar a reivindicação
delete from private.push_outbox where recipient::text like 'c1600000%';
insert into public.notification_prefs (profile_id, quiet_hours) values ('c1600000-0000-4000-8000-00000000000b', true)
on conflict (profile_id) do update set quiet_hours = true;
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, status, attempts,
    claim_id, locked_until, not_before)
values ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
  'match', 'match_new', 'match:c1640000-0000-4000-8000-00000000000b', 'sending', 1,
  'c16f0000-0000-4000-8000-000000000003', now() - interval '1 minute', now() - interval '5 minutes');
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, not_before)
values ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
  'match', 'match_new', 'match:c1640000-0000-4000-8000-00000000000b', now() + interval '1 hour');
-- força o horário de silêncio a valer agora (independe do relógio do teste)
create or replace function private.push_quiet_until(p_at timestamptz) returns timestamptz
  language sql stable set search_path = '' as $$ select p_at + interval '3 hours' $$;
set local role service_role;
select lives_ok($$ select public.push_claim(100) $$, 'GK57-1: push_claim com pendente igual não aborta');
reset role;
select is((select string_agg(status || coalesce('/' || drop_reason, ''), ',' order by id) from private.push_outbox
           where recipient = 'c1600000-0000-4000-8000-00000000000b'), 'dropped/merged,pending',
  'a linha com trava vencida se junta ao pendente (o pendente segue adiado)');

-- ---------------------------------------------------------------- GK57-2: teto por hora conta o lote atual
delete from private.push_outbox where recipient::text like 'c1600000%';
update public.notification_prefs set quiet_hours = false where profile_id = 'c1600000-0000-4000-8000-00000000000b';
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, status, sent_at)
select 'c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
  'match', 'match_new', 'match:c1640000-0000-4000-8000-00000000000b', 'sent', now() - interval '10 minutes'
from generate_series(1, 9);
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, not_before)
values
  ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
   'mensagem', 'message_new', 'mensagem:c1640000-0000-4000-8000-00000000000b', now() - interval '3 minutes'),
  ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
   'reserva', 'reservation_confirmed', 'reserva:c1640000-0000-4000-8000-00000000000b', now() - interval '2 minutes'),
  ('c1600000-0000-4000-8000-00000000000b', 'c1600000-0000-4000-8000-00000000000a', 'c1640000-0000-4000-8000-00000000000b',
   'match', 'match_new', 'match:c1640000-0000-4000-8000-00000000000b', now() - interval '1 minute');
set local role service_role;
insert into ref select 'claimCap', public.push_claim(100);
reset role;
select is((select sum(jsonb_array_length(j -> 'ids'))::int from ref, jsonb_array_elements(v -> 'jobs') j where k = 'claimCap'), 1,
  'GK57-2: com 9 enviados na hora, o lote leva só 1 aviso (o teto conta o lote atual)');
select is((select count(*)::int from private.push_outbox where recipient = 'c1600000-0000-4000-8000-00000000000b'
           and status = 'pending' and not_before > now()), 2, 'os outros 2 são adiados (15 min), não descartados');
select is((select category from private.push_outbox where recipient = 'c1600000-0000-4000-8000-00000000000b'
           and status = 'sending'), 'mensagem', 'sai o mais antigo (ordem da fila)');

select * from finish();
rollback;
