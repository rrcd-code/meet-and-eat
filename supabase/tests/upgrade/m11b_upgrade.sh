#!/usr/bin/env bash
# Teste de upgrade do M11-B: banco local já em uso no M11-P1 (última migração 20261223060000), com bios aprovada,
# em análise e oculta num match e avisos do push em envio; aplica o M11-B com `supabase migration up` e confere que
# o card passa a ter a bio moderada (D34-06), que nenhum dado muda e que o relato do push junta ao pendente (GK57-1).
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m11b_upgrade.sh
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261223060000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m11b_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m11b_assert.psql"
echo "upgrade M11-B: ok"
