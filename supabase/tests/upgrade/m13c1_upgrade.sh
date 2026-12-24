#!/usr/bin/env bash
# Teste de upgrade do M13-C1: banco local já em uso no M11-B (última migração 20261223070000), com uma conta
# suspensa e uma banida que já tinham reserva confirmada, convite pendente, restrições e consentimentos; aplica o
# M13-C1 com `supabase migration up` e confere que as políticas recriadas valem para os dados antigos (revogação
# só de gênero/restrições, sem apagar restrições direto), que as RPCs recusam e que o admin cancela e retira.
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m13c1_upgrade.sh
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261223070000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m13c1_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m13c1_assert.psql"
echo "upgrade M13-C1: ok"
