#!/usr/bin/env bash
# Teste de concorrência (duas sessões) do GK PR #37 P2-1: revogação do convidado × criação da tentativa 2.
# Não roda no CI (o pgTAP é de uma sessão só). Uso local, num banco com as migrações aplicadas:
#   PSQL="psql -h /tmp/pg -p 54329 -U postgres -d t" ./d20_revoke_race.sh
# Dados 100% sintéticos, apagados no fim. Sai com código 1 se alguma ordem deixar tentativa ativa sem consentimento.
set -euo pipefail
PSQL=${PSQL:-"psql -h /tmp/pg -p 54329 -U postgres -d t"}
Q="$PSQL -v ON_ERROR_STOP=1 -q -t -A"
A=f1000000-0000-4000-8000-000000000001; B=f1000000-0000-4000-8000-000000000002; DN=f1000000-0000-4000-8000-000000000021
R=f2000000-0000-4000-8000-000000000001; M=f4000000-0000-4000-8000-000000000001
RES1=f3000000-0000-4000-8000-000000000001; RES2=f3000000-0000-4000-8000-000000000002
S1=f7000000-0000-4000-8000-000000000001; S2=f7000000-0000-4000-8000-000000000002
login() { echo "set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub','$1','role','authenticated')::text, true);"; }

cleanup() {
  $PSQL -q >/dev/null 2>&1 <<SQL || true
delete from public.surprises where reservation_id in ('$RES1', '$RES2');
delete from public.reservation_requests where id in ('$RES1', '$RES2');
delete from public.matches where id = '$M';
delete from public.restaurant_members where restaurant_id = '$R';
delete from public.restaurants where id = '$R';
delete from public.audit_log where actor_id in ('$A', '$B', '$DN');

delete from public.profiles where id in ('$A', '$B', '$DN');
delete from auth.users where id in ('$A', '$B', '$DN');
SQL
}
cleanup
$Q >/dev/null <<SQL
insert into auth.users (id, email) values ('$A', 'ra@example.test'), ('$B', 'rb@example.test'), ('$DN', 'rdn@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id in ('$A', '$B', '$DN');
update public.profiles set platform_role = 'restaurant_operator' where id = '$DN';
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status)
  values ('$R', 'Corrida', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values ('$R', '$DN', 'dono');
insert into public.matches (id, user_a, user_b) values ('$M', '$A', '$B');
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
  values ('$RES1', '$M', '$A', '$R', date_trunc('hour', now()) + interval '48 hours', 'Anabela', 'confirmed'),
         ('$RES2', '$M', '$A', '$R', date_trunc('hour', now()) + interval '49 hours', 'Anabela', 'confirmed');
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at, decline_reason)
select v.id, rr.id, '$R', rr.starts_at, '$A', '$B', false, 'aniversario', 'recusada_restaurante', now() + interval '1 hour',
  now() - interval '1 hour', now() - interval '1 hour', now(), 'nao_oferecemos'
from public.reservation_requests rr join (values ('$S1'::uuid, '$RES1'::uuid), ('$S2'::uuid, '$RES2'::uuid)) v(id, res) on v.res = rr.id;
SQL

active() { $Q -c "select count(*) from public.surprises where reservation_id = '$1' and invitee_revoked_at is null and status in ('aguardando_restaurante','confirmada')"; }
fail=0

echo "== ordem 1: criação da tentativa 2 começa primeiro (segura a trava 3 s); revogação com o id antigo 1 s depois"
( $Q <<SQL
begin; $(login $A)
select public.create_surprise('$RES1', 'outro', 'Outra ideia'); select pg_sleep(3); commit;
SQL
) >/tmp/d20_o1_create.out 2>&1 &
sleep 1
$Q >/tmp/d20_o1_revoke.out 2>&1 <<SQL || true
begin; $(login $B)
select public.revoke_surprise('$S1'); commit;
SQL
wait
echo "criação: $(tr '\n' ' ' </tmp/d20_o1_create.out) | revogação: $(tr '\n' ' ' </tmp/d20_o1_revoke.out)"
$Q -c "select attempt || ':' || status || ':revogada=' || (invitee_revoked_at is not null) from public.surprises where reservation_id = '$RES1' order by attempt"
n=$(active $RES1); echo "tentativas ativas sem consentimento: $n"; [ "$n" = "0" ] || fail=1

echo "== ordem 2: revogação começa primeiro (segura a trava 3 s); criação da tentativa 2 1 s depois"
( $Q <<SQL
begin; $(login $B)
select public.revoke_surprise('$S2'); select pg_sleep(3); commit;
SQL
) >/tmp/d20_o2_revoke.out 2>&1 &
sleep 1
$Q >/tmp/d20_o2_create.out 2>&1 <<SQL || true
begin; $(login $A)
select public.create_surprise('$RES2', 'outro', 'Outra ideia'); commit;
SQL
wait
echo "revogação: $(tr '\n' ' ' </tmp/d20_o2_revoke.out) | criação: $(tr '\n' ' ' </tmp/d20_o2_create.out)"
$Q -c "select attempt || ':' || status || ':revogada=' || (invitee_revoked_at is not null) from public.surprises where reservation_id = '$RES2' order by attempt"
n=$(active $RES2); echo "tentativas ativas sem consentimento: $n"; [ "$n" = "0" ] || fail=1

cleanup
[ $fail = 0 ] && echo "RESULTADO: OK" || { echo "RESULTADO: FALHA"; exit 1; }
