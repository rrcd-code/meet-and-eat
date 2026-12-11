# Status da Operação

**Estado (2026-12-11):** Marco 2 (fundação técnica) implementado no PR #2. CI verde, QA apto, Gatekeeper **APPROVED** (2 rodadas). Aguardando merge do usuário e a evidência do app rodando no emulador e em aparelho Android (gate do M2).

## Decisões confirmadas
- D-01 somente Android; painel web para restaurante/admin
- D-02 seguir sem o roadmap de validação; beta fechado valida
- D-03 GitHub sem aprovação obrigatória; QA/Gatekeeper via relatórios no PR
- D-04 Pitch v3.0 vigente
- D-05 stack aprovada (ADR-001 a 010): Expo + React Native + TS, Supabase, painel React + Vite
- D-06 licença: todos os direitos reservados
- D-07 conta Google Play criada pelo usuário só para publicar

## Entregas do M2 (PR #2)
- Monorepo pnpm: `apps/mobile`, `apps/web`, `packages/shared`, `supabase/`
- App Android: login por código de e-mail, data de nascimento 18+, telas de bloqueio
- Painel web: login por convite, área por papel
- Banco: perfis, dados privados, consentimentos, configuração, auditoria; RLS + grants por coluna; 42 testes pgTAP
- CI: format, lint, typecheck, testes, build web, bundle Android, testes do banco
- `docs/DEVELOPMENT.md`: como rodar no Windows

## Pendências
- Usuário: rodar o app no emulador e no celular (passo a passo em `docs/DEVELOPMENT.md`) — evidência do gate do M2
- Usuário: instalar Docker Desktop para o Supabase local (gratuito)
- OPEN QUESTIONS: consentimentos duplicados, versão vigente dos termos, `set_birth_date` em conta suspensa, sessão de 30 dias (M6), base legal de gênero (OQ-11, jurídico)

## Próximo passo
Merge do PR #2 pelo usuário → Marco 3 (onboarding gastronômico, descoberta, match).
