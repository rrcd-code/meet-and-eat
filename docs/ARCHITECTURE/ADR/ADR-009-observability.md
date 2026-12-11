# ADR-009 — Analytics, logs e observabilidade
Estado: APROVADO (usuário, 2026-12-11)

## Opções
1. Eventos de produto em tabela própria (`events`), sem dados pessoais, + logs do Supabase + crash reporting opcional.
2. Ferramentas externas (Firebase Analytics, Mixpanel, Sentry) desde o início.

## Decisão proposta
Opção 1 no MVP (atende US-33 e métricas do v3 sem enviar dados a terceiros). Crash reporting (ex.: Sentry com plano gratuito) avaliado no M6 com revisão de privacidade — **exige aprovação**.
