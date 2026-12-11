# Plano de testes

| Camada | Ferramenta | Cobre | Quando |
|---|---|---|---|
| Unitário (TS) | Vitest (`packages/shared`, `apps/web`) e Jest + jest-expo (`apps/mobile`) | Cálculo do score, regras de onboarding, formatação | Todo PR |
| Componentes (app) | React Native Testing Library | Telas e estados carregando/erro/vazio | Todo PR |
| Banco e RLS | pgTAP via `supabase test db` | Toda célula ✘ da RBAC-MATRIX, testes por coluna (nenhum dado sensível de outro usuário retornado por qualquer função/tabela), unicidade de interações/matches, transições de reserva | Todo PR que toca `supabase/` |
| Concorrência | Scripts SQL/TS contra banco de teste | Likes simultâneos → 1 match; 2 confirmações simultâneas | Todo PR de match/reserva |
| E2E Android | Maestro (emulador) | Jornadas J1–J4 | PRs de fluxo + antes de cada marco |
| Painel web | Playwright | Login operador, confirmar/recusar, acesso cruzado | PRs do painel |
| Segurança | Secret scanning, `npm audit`, checklist do Gatekeeper | Segredos, dependências | CI |
| Acessibilidade | Checklist manual (TalkBack, contraste, tamanho de toque) | Telas principais | Antes do M3 e M6 |

Dados: somente fixtures sintéticas (`supabase/seed.sql`). Evidência: relatório do QA no PR com ambiente, versão, resultado e prints/vídeos do Maestro.
