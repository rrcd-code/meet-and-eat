#!/usr/bin/env bash
# Teste de concorrência do GK57-1: um gatilho grava um aviso pendente igual (mesmo destinatário e chave) enquanto o
# push_report devolve outro aviso para 'pending'. Antes do M11-B o índice único push_outbox_pending_key abortava
# o relato INTEIRO e o aviso já entregue do mesmo relato voltava a ser enviado depois da trava de 2 min.
# Sessão 1 insere o pendente e segura a transação; a sessão 2 relata (um 'sent' e um 'retry' da mesma
# reivindicação), fica esperando o índice e, quando a sessão 1 confirma, precisa terminar sem erro: o 'sent' fica
# 'sent' e o 'retry' se junta ao pendente ('dropped'/'merged'), com um único pendente por chave.
# Não roda no CI (o pgTAP é de uma sessão só). Uso local, num banco com as migrações aplicadas:
#   PSQL="psql -h /tmp/pg -p 54329 -U postgres -d t" ./gk57_push_report_race.sh
# Dados 100% sintéticos, apagados no fim. Sai com código 1 se o relato falhar ou o estado final não for o esperado.
set -euo pipefail
PSQL=${PSQL:-"psql -h /tmp/pg -p 54329 -U postgres -d t"}
Q="$PSQL -v ON_ERROR_STOP=1 -q -t -A"
A=e5700000-0000-4000-8000-00000000000a
B=e5700000-0000-4000-8000-00000000000b
M=e5740000-0000-4000-8000-00000000000b
CLAIM=e57f0000-0000-4000-8000-000000000001
OUT=$(mktemp -d)

cleanup() {
  $PSQL -q >/dev/null 2>&1 <<SQL || true
delete from private.push_outbox where recipient::text like 'e5700000%';
delete from public.profiles where id::text like 'e5700000%';
delete from auth.users where id::text like 'e5700000%';
SQL
  rm -rf "$OUT"
}
cleanup
OUT=$(mktemp -d)
$Q >/dev/null <<SQL
insert into auth.users (id, email) values ('$A', 'gk57-a@example.test'), ('$B', 'gk57-b@example.test');
update public.profiles set status = 'active', display_name = 'Corrida' where id::text like 'e5700000%';
insert into public.matches (id, user_a, user_b, status) values ('$M', '$A', '$B', 'active');
insert into public.push_tokens (profile_id, token) values ('$B', 'fcm-gk57:' || repeat('y', 40));
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key, status, attempts,
    claim_id, locked_until)
values ('$B', '$A', '$M', 'match', 'match_new', 'match:$M', 'sending', 1, '$CLAIM', now() + interval '2 minutes'),
       ('$B', '$A', '$M', 'mensagem', 'message_new', 'mensagem:$M', 'sending', 1, '$CLAIM', now() + interval '2 minutes');
SQL
SENT=$($Q -c "select id from private.push_outbox where coalesce_key = 'match:$M'")
RETRY=$($Q -c "select id from private.push_outbox where coalesce_key = 'mensagem:$M'")

# sessão 1: o "gatilho" grava o pendente igual e segura a transação por 2 s
( $Q <<SQL
begin;
insert into private.push_outbox (recipient, counterpart, match_id, category, event, coalesce_key)
  values ('$B', '$A', '$M', 'mensagem', 'message_new', 'mensagem:$M');
select pg_sleep(2);
commit;
SQL
) >"$OUT/s1.out" 2>&1 &
S1=$!
sleep 0.5
# sessão 2: o relato chega no meio (espera o índice único até a sessão 1 confirmar)
set +e
$Q >"$OUT/s2.out" 2>&1 <<SQL
begin; set local role service_role;
select public.push_report('$CLAIM', '[{"ids":[$SENT],"outcome":"sent"},{"ids":[$RETRY],"outcome":"retry"}]'::jsonb);
commit;
SQL
S2=$?
set -e
wait $S1
state=$($Q -c "select string_agg(coalesce_key || '=' || status || coalesce('/' || drop_reason, ''), ' ' order by id)
               from private.push_outbox where recipient = '$B'")
pending=$($Q -c "select count(*) from private.push_outbox where recipient = '$B' and status = 'pending'")
echo "sessão 2 (push_report): código $S2 | $(tr '\n' ' ' <"$OUT/s2.out")"
echo "estado final: $state"
ok=0
[ "$S2" = "0" ] && ! grep -q ERROR "$OUT/s2.out" \
  && [ "$state" = "match:$M=sent mensagem:$M=dropped/merged mensagem:$M=pending" ] && [ "$pending" = "1" ] && ok=1
cleanup
[ "$ok" = "1" ] && echo "RESULTADO: OK" || { echo "RESULTADO: FALHA"; exit 1; }
