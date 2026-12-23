#!/usr/bin/env bash
# Teste de upgrade do M9 (regressão do SQLSTATE 55006 "pending trigger events"): reproduz o caminho de um banco
# local já em uso — migra só até a última migração pré-M9, carrega dados sintéticos realistas e aplica o resto com
# `supabase migration up`, como o dono do projeto faz. Depois confere intenções, marca e dados preservados.
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m9_upgrade.sh
# Os SQL têm extensão .psql para o `supabase test db` (pgTAP) não os rodar como testes.
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261222040000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m9_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m9_assert.psql"
echo "upgrade M9: ok"
