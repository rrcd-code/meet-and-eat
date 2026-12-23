#!/usr/bin/env bash
# Teste de upgrade do M11-C3: banco local já em uso no M11-C1 (última migração 20261223040000), com uma conta nova
# (padrão D-28/D-29) e uma conta antiga sem linha de visibilidade; aplica o M11-C3 com `supabase migration up` e
# confere que os motivos de campos ocultos somem (D-30), que os visíveis continuam, que o score não muda e que
# revogar vale na próxima leitura.
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m11c3_upgrade.sh
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261223040000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m11c3_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m11c3_assert.psql"
echo "upgrade M11-C3: ok"
