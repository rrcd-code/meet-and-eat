# ADR-002 — Monorepo vs repositórios separados
Estado: APROVADO (usuário, 2026-12-11)

## Opções
1. **Monorepo** `meet-and-eat` com pnpm workspaces: `apps/mobile`, `apps/web` (painel), `supabase/` (migrações, políticas, funções), `packages/shared` (tipos e regras de score compartilhadas).
2. Repositórios separados para app, painel e backend.

## Decisão proposta
Monorepo (opção 1). Um único dono, um único repositório já criado, tipos gerados do banco compartilhados, um PR muda contrato e consumidores juntos, um CI.

## Consequências
+ Menos sincronização; revisão do Gatekeeper vê a mudança inteira.
− CI precisa filtrar por pasta para não rodar tudo sempre.
