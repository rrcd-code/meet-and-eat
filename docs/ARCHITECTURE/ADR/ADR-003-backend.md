# ADR-003 — Backend e API
Estado: APROVADO (usuário, 2026-12-11)

## Opções
| Critério | Supabase (Postgres + Auth + RLS + Realtime + Storage + Edge Functions) | NestJS + Postgres próprio (Railway/Render/VPS) |
|---|---|---|
| Trabalho para desenvolvedor solo | Baixo: auth, storage e tempo real prontos | Alto: tudo implementado e operado |
| Autorização | RLS no banco (vale para qualquer cliente) | Guards no código; banco aberto ao backend |
| Chat em tempo real | Realtime incluso | Implementar WebSocket |
| Custo inicial | Free: 2 projetos, 500 MB de banco, 1 GB de arquivos, 50 mil usuários ativos/mês; pausa após 7 dias sem uso. Pro: US$ 25/mês | Hospedagem paga desde o início na maioria dos provedores |
| Dependência de fornecedor | Média (é Postgres padrão; exportável) | Baixa |

## Decisão proposta
Supabase. Regras críticas (score, criação de match, transições de reserva, denúncia) em funções SQL `security definer` ou Edge Functions, nunca só no app. Acesso direto às tabelas apenas pelo que a RLS permitir.

## Consequências
+ MVP muito mais rápido; segurança no banco.
− Plano Free pausa após 1 semana sem uso: usar só para desenvolvimento; migrar para Pro (US$ 25/mês) antes do beta — **exige aprovação de gasto**.
− Ambientes: projeto `dev` (Free) e, no beta, projeto `prod` (Pro). Nada de dados reais em `dev`.
