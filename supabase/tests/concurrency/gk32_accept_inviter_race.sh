#!/usr/bin/env bash
# Teste de concorrência (duas sessões) do GK PR #32 P3-2: aceite do convite de equipe × quem convidou deixa de
# ser dono ativo (desvínculo ou suspensão) ao mesmo tempo. Antes do M10-E a reconferência
# (private.invitation_inviter_ok) lia o vínculo sem trava: com a saída ainda não confirmada, o aceite passava e
# o convite de um ex-dono virava vínculo. Agora o aceite trava o perfil e o vínculo de quem convidou.
# Não roda no CI (o pgTAP é de uma sessão só). Uso local, num banco com as migrações aplicadas:
#   PSQL="psql -h /tmp/pg -p 54329 -U postgres -d t" ./gk32_accept_inviter_race.sh
# Dados 100% sintéticos, apagados no fim. Sai com código 1 se algum convite de ex-dono for aceito.
set -euo pipefail
PSQL=${PSQL:-"psql -h /tmp/pg -p 54329 -U postgres -d t"}
Q="$PSQL -v ON_ERROR_STOP=1 -q -t -A"
DN=f8000000-0000-4000-8000-000000000021; X=f8000000-0000-4000-8000-000000000031
R=f8200000-0000-4000-8000-000000000001; INV=f8a00000-0000-4000-8000-000000000001
login() { echo "set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub','$1','role','authenticated')::text, true);"; }

cleanup() {
  $PSQL -q >/dev/null 2>&1 <<SQL || true
delete from public.restaurant_invitations where restaurant_id = '$R';
delete from public.restaurant_members where restaurant_id = '$R';
delete from public.restaurants where id = '$R';
delete from public.audit_log where actor_id in ('$DN', '$X');
delete from public.profiles where id in ('$DN', '$X');
delete from auth.users where id in ('$DN', '$X');
SQL
}

setup() {
  cleanup
  $Q >/dev/null <<SQL
insert into auth.users (id, email) values ('$DN', 'gk32dn@example.test'), ('$X', 'gk32x@example.test');
update public.profiles set status = 'active', display_name = 'Dona Teste', platform_role = 'restaurant_operator' where id = '$DN';
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status)
  values ('$R', 'Convite', 'Boa Viagem', 'Rua de Teste, 2', '{nordestina}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values ('$R', '$DN', 'dono');
insert into public.restaurant_invitations (id, restaurant_id, email, role, invited_by, expires_at)
  values ('$INV', '$R', 'gk32x@example.test', 'gerente', '$DN', now() + interval '7 days');
SQL
}

# $1 = rótulo, $2 = SQL que tira o dono (fica 3 s sem confirmar), $3 = "primeiro" (quem começa)
race() {
  setup
  if [ "$3" = "saida" ]; then
    ( $Q -c "begin; $2; select pg_sleep(3); commit;" ) >/dev/null 2>&1 &
    sleep 1
    $Q >/tmp/gk32_accept.out 2>&1 <<SQL || true
begin; $(login $X)
select public.accept_restaurant_invitation('$INV'); commit;
SQL
    wait || true
  else
    ( $Q <<SQL
begin; $(login $X)
select public.accept_restaurant_invitation('$INV'); select pg_sleep(3); commit;
SQL
    ) >/tmp/gk32_accept.out 2>&1 &
    sleep 1
    $Q -c "begin; $2; commit;" >/dev/null 2>&1
    wait || true
  fi
  local member owner_ok
  member=$($Q -c "select count(*) from public.restaurant_members where restaurant_id = '$R' and user_id = '$X'")
  owner_ok=$($Q -c "select count(*) from public.restaurant_members rm join public.profiles p on p.id = rm.user_id
    where rm.restaurant_id = '$R' and rm.user_id = '$DN' and rm.role = 'dono' and p.status = 'active'")
  echo "$1 | aceite: $(tr '\n' ' ' </tmp/gk32_accept.out | grep -o 'invitation_unavailable\|deadlock detected' | head -1 | grep . || echo ok) | novo vínculo=$member dono ativo=$owner_ok"
  grep -q deadlock /tmp/gk32_accept.out && fail=1
  # o aceite só pode valer se, na ordem em que as duas confirmaram, o dono ainda era dono ativo
  if [ "$3" = "saida" ] && [ "$member" != "0" ]; then echo "  FALHA: convite de ex-dono aceito"; fail=1; fi
  if [ "$3" = "aceite" ] && [ "$member" != "1" ]; then echo "  FALHA: aceite feito antes da saída se perdeu"; fail=1; fi
  return 0
}
fail=0

echo "== saída do dono primeiro (3 s sem confirmar); aceite 1 s depois → aceite deve esperar e recusar (neutro)"
race "desvínculo" "delete from public.restaurant_members where restaurant_id = '$R' and user_id = '$DN'" saida
race "suspensão" "update public.profiles set status = 'suspended' where id = '$DN'" saida
echo "== aceite primeiro (3 s sem confirmar); saída 1 s depois → saída espera; o aceite vale (era dono ao aceitar)"
race "desvínculo" "delete from public.restaurant_members where restaurant_id = '$R' and user_id = '$DN'" aceite
race "suspensão" "update public.profiles set status = 'suspended' where id = '$DN'" aceite

cleanup
[ $fail = 0 ] && echo "RESULTADO: OK" || { echo "RESULTADO: FALHA"; exit 1; }
