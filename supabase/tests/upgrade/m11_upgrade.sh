#!/usr/bin/env bash
# Teste de upgrade do M11-C1: banco local já em uso no M10 (última migração 20261223030000), com contas sintéticas
# que têm cozinhas, estilos, preço, agenda e favoritos em comum e um match ativo; aplica o M11-C1 com
# `supabase migration up`, como o dono do projeto faz, e confere que as contas antigas começam com os campos
# novos OCULTOS (D-26), que conta nova nasce com cozinhas, estilos, agenda e favoritos em comum visíveis (D-28/D-29) e que ligar/desligar vale.
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m11_upgrade.sh
# Regra (QA/GK #44 P3): migração mergeada não se edita; cada marco com upgrade de dados tem base/fixture próprios.
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261223030000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m11_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m11_assert.psql"
echo "upgrade M11: ok"
