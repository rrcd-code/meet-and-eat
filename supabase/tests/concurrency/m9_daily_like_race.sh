#!/usr/bin/env bash
# Teste de concorrência do limite diário de curtidas (D21 US-63, §10): 26 curtidas simultâneas da mesma pessoa
# para 26 perfis diferentes → exatamente 25 aceitas (e o contador do dia fica em 25).
# Não roda no CI (o pgTAP é de uma sessão só). Uso local, num banco com as migrações aplicadas:
#   PSQL="psql -h /tmp/pg -p 54329 -U postgres -d t" ./m9_daily_like_race.sh
# Dados 100% sintéticos, apagados no fim. Sai com código 1 se o número de aceitas não for 25.
set -euo pipefail
PSQL=${PSQL:-"psql -h /tmp/pg -p 54329 -U postgres -d t"}
Q="$PSQL -v ON_ERROR_STOP=1 -q -t -A"
L=e9000000-0000-4000-8000-000000000001
login() { echo "set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub','$1','role','authenticated')::text, true);"; }

cleanup() {
  $PSQL -q >/dev/null 2>&1 <<SQL || true
delete from public.profiles where id::text like 'e9000000%' or id::text like 'e9100000%';
delete from auth.users where id::text like 'e9000000%' or id::text like 'e9100000%';
SQL
}
cleanup
$Q >/dev/null <<SQL
insert into auth.users (id, email) values ('$L', 'race-l@example.test');
insert into auth.users (id, email)
  select ('e9100000-0000-4000-8000-0000000000' || lpad(g::text, 2, '0'))::uuid, 'race-' || g || '@example.test'
  from generate_series(1, 26) g;
update public.profiles set status = 'active', display_name = 'Corrida' where id::text like 'e9_00000%';
insert into public.consents (profile_id, type, version) select id, 'genero_preferencia', 'v1' from public.profiles where id::text like 'e9_00000%';
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -5.80, lng_rounded = -35.20,
  gender = 'homem', seeking = '{mulher}' where profile_id::text like 'e9_00000%';
update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id = '$L';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
  select id, '{frutos_do_mar,japonesa,nordestina}', '{jantar_romantico}', '{2}', 'namoro_serio' from public.profiles where id::text like 'e9_00000%';
insert into public.availability (profile_id, weekday, period) select id, 5, 'noite' from public.profiles where id::text like 'e9_00000%';
SQL

for g in $(seq 1 26); do
  T="e9100000-0000-4000-8000-0000000000$(printf %02d "$g")"
  ( $Q <<SQL
begin; $(login $L)
select public.interact('$T', 'like'); commit;
SQL
  ) >/tmp/m9_race_$g.out 2>&1 &
done
wait
ok=$($Q -c "select count(*) from public.interactions where actor_id = '$L' and type = 'like'")
used=$($Q -c "select coalesce(sum(used), 0) from public.daily_like_counters where profile_id = '$L'")
refused=$(grep -l daily_like_limit /tmp/m9_race_*.out | wc -l)
echo "aceitas: $ok | contador: $used | recusadas com daily_like_limit: $refused"
cleanup
rm -f /tmp/m9_race_*.out
[ "$ok" = "25" ] && [ "$used" = "25" ] && [ "$refused" = "1" ] && echo "RESULTADO: OK" || { echo "RESULTADO: FALHA"; exit 1; }
