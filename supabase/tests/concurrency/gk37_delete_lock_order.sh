#!/usr/bin/env bash
# Teste de concorrência (três sessões) do GK PR #37 / GK37-1: exclusão da conta × revogação da surpresa e
# exclusão da conta × desfazer match. Antes do M10-E a exclusão travava surpresa → pedido (gatilhos em ordem
# alfabética) e pedido → match (o nome sai do pedido antes de o match ser encerrado), inverso da ordem do resto
# do banco (match → pedido → surpresa, M4 e GK PR #37 P2-1): as duas corridas abaixo davam deadlock (40P01) e
# a exclusão falhava. Uma terceira sessão segura uma trava por 3 s para fixar a intercalação (determinístico).
# Não roda no CI (o pgTAP é de uma sessão só). Uso local, num banco com as migrações aplicadas:
#   PSQL="psql -h /tmp/pg -p 54329 -U postgres -d t" ./gk37_delete_lock_order.sh
# Dados 100% sintéticos, apagados no fim. Sai com código 1 se houver deadlock ou estado inconsistente.
set -euo pipefail
PSQL=${PSQL:-"psql -h /tmp/pg -p 54329 -U postgres -d t"}
Q="$PSQL -v ON_ERROR_STOP=1 -q -t -A"
A=f5000000-0000-4000-8000-000000000001; B=f5000000-0000-4000-8000-000000000002; DN=f5000000-0000-4000-8000-000000000021
R=f6000000-0000-4000-8000-000000000001; M=f6400000-0000-4000-8000-000000000001
RES=f6300000-0000-4000-8000-000000000001; S=f6700000-0000-4000-8000-000000000001
login() { echo "set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub','$1','role','authenticated')::text, true);"; }

cleanup() {
  $PSQL -q >/dev/null 2>&1 <<SQL || true
delete from public.surprises where reservation_id = '$RES';
delete from public.reservation_requests where id = '$RES';
delete from public.matches where id = '$M';
delete from public.restaurant_members where restaurant_id = '$R';
delete from public.restaurants where id = '$R';
delete from public.audit_log where actor_id in ('$A', '$B', '$DN');
delete from public.deleted_conversation_archive where remaining_user_id in ('$A', '$B');
delete from public.profiles where id in ('$A', '$B', '$DN');
delete from auth.users where id in ('$A', '$B', '$DN');
SQL
}

setup() {
  cleanup
  $Q >/dev/null <<SQL
insert into auth.users (id, email) values ('$A', 'ga@example.test'), ('$B', 'gb@example.test'), ('$DN', 'gdn@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id in ('$A', '$B', '$DN');
update public.profiles set platform_role = 'restaurant_operator' where id = '$DN';
insert into public.profile_details (profile_id, drinking) values ('$A', 'nunca');
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status)
  values ('$R', 'Ordem', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values ('$R', '$DN', 'dono');
insert into public.matches (id, user_a, user_b) values ('$M', least('$A'::uuid, '$B'::uuid), greatest('$A'::uuid, '$B'::uuid));
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
  values ('$RES', '$M', '$A', '$R', date_trunc('hour', now()) + interval '48 hours', 'Anabela', 'confirmed');
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at)
select '$S', rr.id, '$R', rr.starts_at, '$A', '$B', false, 'aniversario', 'confirmada', now() + interval '1 hour',
  now() - interval '1 hour', now() - interval '1 hour', now()
from public.reservation_requests rr where rr.id = '$RES';
SQL
}

# Estado final coerente: conta excluída, nome fora do pedido, pedido cancelado, surpresa fechada, match encerrado.
check() {
  local st; st=$($Q -c "select (select status from public.profiles where id = '$A') || ':' ||
    (select contact_first_name || '/' || status from public.reservation_requests where id = '$RES') || ':' ||
    (select status from public.surprises where id = '$S') || ':' || (select status from public.matches where id = '$M')")
  echo "estado: $st"
  case "$st" in deleted:Cliente/cancelled:*:unmatched) ;; *) fail=1 ;; esac
  case "$st" in *:aguardando_*:*|*:confirmada:*|*:ajuste_necessario:*) fail=1 ;; esac
}
fail=0

echo "== corrida 1: exclusão (presa entre fechar a surpresa e tirar o nome do pedido) × revogação do convidado"
setup
( $Q <<SQL
begin; select 1 from public.profile_details where profile_id = '$A' for update; select pg_sleep(3); commit;
SQL
) >/dev/null 2>&1 &
sleep 0.5
( $Q <<SQL
begin; $(login $A)
select public.prepare_account_deletion(); commit;
SQL
) >/tmp/gk37_c1_delete.out 2>&1 &
sleep 1
$Q >/tmp/gk37_c1_revoke.out 2>&1 <<SQL || true
begin; $(login $B)
select public.revoke_surprise('$S'); commit;
SQL
wait || true
echo "exclusão: $(tr '\n' ' ' </tmp/gk37_c1_delete.out) | revogação: $(tr '\n' ' ' </tmp/gk37_c1_revoke.out)"
if grep -q deadlock /tmp/gk37_c1_delete.out /tmp/gk37_c1_revoke.out; then echo "DEADLOCK"; fail=1; fi
grep -q ERROR /tmp/gk37_c1_delete.out && { echo "a exclusão falhou"; fail=1; }
check

echo "== corrida 2: exclusão (presa no pedido) × desfazer match pelo outro lado"
setup
( $Q <<SQL
begin; select 1 from public.reservation_requests where id = '$RES' for update; select pg_sleep(3); commit;
SQL
) >/dev/null 2>&1 &
sleep 0.5
( $Q <<SQL
begin; $(login $A)
select public.prepare_account_deletion(); commit;
SQL
) >/tmp/gk37_c2_delete.out 2>&1 &
sleep 1
$Q >/tmp/gk37_c2_unmatch.out 2>&1 <<SQL || true
begin; $(login $B)
select public.unmatch('$M'); commit;
SQL
wait || true
echo "exclusão: $(tr '\n' ' ' </tmp/gk37_c2_delete.out) | desfazer: $(tr '\n' ' ' </tmp/gk37_c2_unmatch.out)"
if grep -q deadlock /tmp/gk37_c2_delete.out /tmp/gk37_c2_unmatch.out; then echo "DEADLOCK"; fail=1; fi
grep -q ERROR /tmp/gk37_c2_delete.out && { echo "a exclusão falhou"; fail=1; }
check

cleanup
[ $fail = 0 ] && echo "RESULTADO: OK" || { echo "RESULTADO: FALHA"; exit 1; }
