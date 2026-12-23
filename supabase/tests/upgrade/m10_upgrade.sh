#!/usr/bin/env bash
# Teste de upgrade do M10: banco local já em uso no M9 (última migração 20261223010000), com dados sintéticos
# (conversa, jogo revelado e pendente, "Confirme sua intenção" pendente, restaurante com cardápio); aplica o M10
# com `supabase migration up`, como o dono do projeto faz, e confere dados preservados e as RPCs novas.
# Uso (CI e local, com `supabase db start` rodando; APAGA o banco local):
#   bash supabase/tests/upgrade/m10_upgrade.sh
# Regra (QA/GK #44 P3): migração mergeada não se edita; cada marco com upgrade de dados tem base/fixture próprios.
set -euo pipefail
cd "$(dirname "$0")/../../.."
SUPABASE=${SUPABASE:-"pnpm exec supabase"}
DB_URL=${DB_URL:-"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}
BASE_VERSION=${BASE_VERSION:-20261223010000}
DIR=supabase/tests/upgrade

$SUPABASE db reset --version "$BASE_VERSION" --no-seed
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/pre_m10_fixture.psql"
$SUPABASE migration up
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$DIR/post_m10_assert.psql"
echo "upgrade M10: ok"
