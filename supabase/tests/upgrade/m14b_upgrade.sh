#!/usr/bin/env bash
# Teste de upgrade do M14-B: banco local já em uso no M13-C1 (última migração 20261224000000) com contas em cada
# faixa de preço (e uma sem faixa), as 15 combinações de has_children × children_plans em 4 variantes de oculto
# (60 linhas) e uma cópia de denúncia antiga; aplica o M14-B com `supabase migration up` e confere o backfill de
# price_ranges, a conversão da §5.2 com children_review, o oculto herdado (R-F5), a remoção das colunas antigas e
# que report_evidence não mudou (M14-11a, M14-20, M14-23, M14-24c).
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m14b_upgrade.sh
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261224000000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m14b_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m14b_assert.psql"
echo "upgrade M14-B: ok"
