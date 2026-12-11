# Plano de execução — Operação Meet & Eat

Plataforma atual: **Android** (app do usuário) + **painel web** (restaurante/admin). iOS depois do beta Android.
Roadmap de validação do Pitch v3 não foi executado (D-02); o beta fechado faz a validação.

## Modelo de autonomia
Claude pode pesquisar, analisar, propor, documentar e preparar alterações locais dentro do marco aprovado. Aprovação humana obrigatória antes de:
- iniciar implementação de funcionalidades;
- escolher stack e arquitetura;
- integrar serviços externos pagos ou que processem dados pessoais;
- alterar schema/migrações de produção;
- mergear PRs;
- distribuir builds ou publicar na Google Play.

## Marco 0 — Descoberta e consolidação (em andamento)
Feito: diagnóstico, correções de governança, decisões de conflito (`docs/PRODUCT/DECISIONS-M0.md`), registro de fontes.
Feito também: benchmark Tinder (`docs/benchmark/`), personas e jornadas, inventário LGPD e ameaças, backlog MVP com critérios de aceite, revisão do Gatekeeper (`docs/REPORTS/M0-01-GATEKEEPER.md`).
**Aprovado pelo usuário (D-09).**
**Gate:** usuário aprova visão, público, MVP e exclusões; Gatekeeper APPROVED sem P0/P1; QA confirma critérios testáveis.

## Marco 1 — Arquitetura (APROVADO em 2026-12-11)
ADRs, diagramas, modelo de domínio, contratos de API, matriz RBAC, plano de testes e custos.
**Gate:** ADR-001…010 aprovados, com ao menos 2 alternativas por ADR; custo mensal estimado e limites aprovados.

## Marco 2 — Fundação técnica (código mergeado no PR #2; falta evidência em aparelho)
Repositório, lint/format/typecheck/testes, CI no GitHub Actions, ambientes dev/test, autenticação inicial, design system, navegação base, secrets.
**Gate:** build Android de desenvolvimento rodando em emulador e aparelho; CI verde; main protegida; Gatekeeper APPROVED.

## Marco 3 — MVP do usuário (Android) (código mergeado nos PRs #3–#5; falta evidência em aparelho)
Obs.: pedido de reserva (US-19..24) movido para o Marco 4 — D-11, ADOTADO (aguarda confirmação explícita do usuário).
Cadastro/perfil, onboarding gastronômico, descoberta com score explicável, like/pass, match, chat de texto, sugestão de restaurantes, pedido de reserva, denúncia/bloqueio, exclusão de conta.
**Gate:** jornadas aceitas; critérios de aceite passando com evidência; testes de autorização e privacidade; zero P0/P1.

## Marco 4 — Painel de restaurantes
MVP: operador do restaurante confirma/recusa pedidos. Depois: mesas, gerente/funcionário, ocorrências, mapa de mesas.
**Gate:** testes de acesso cruzado entre restaurantes e de pedidos concorrentes passando; auditoria de ações críticas.

## Marco 5 — Administração e confiança
Admin web, moderação e denúncias, auditoria, retenção e exclusão, controles LGPD.
**Gate:** fluxos de denúncia, bloqueio e exclusão LGPD funcionando; política de retenção aprovada.

## Marco 6 — Beta fechado Android
Teste fechado na Google Play (conta de desenvolvedor paga, US$ 25 único — exige aprovação), métricas do v3, feedback, revisão de segurança e jurídica.
**Gate:** revisão de segurança concluída; termos e privacidade revisados; aprovação de distribuição; decisão sobre iOS e expansão.

## Regra de passagem
Relatório com escopo, decisões, artefatos, riscos, testes, custos, pendências e pedido explícito de aprovação. Sem aprovação, não começa o próximo marco.
