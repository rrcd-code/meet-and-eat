# ADR-005 — Autenticação, RBAC e sessão
Estado: APROVADO (usuário, 2026-12-11)

## Opções
1. Supabase Auth: código por e-mail (OTP) + Google.
2. Firebase Auth + backend próprio.
3. Auth própria.

## Decisão proposta
Opção 1. Sem senha no MVP (OTP reduz vazamento de senha). O e-mail do código exige SMTP: o padrão do Supabase serve só para desenvolvimento; antes do beta, provedor SMTP próprio (aprovação). Google OAuth exige projeto no Google Cloud (gratuito; aprovação para criar). Login com Apple fica para o iOS.

## Papéis (RBAC)
`user` (app), `restaurant_operator` (vinculado a restaurante), `admin` (plataforma). Papéis futuros já previstos: `restaurant_owner`, `restaurant_manager`, `restaurant_staff`.
Papel de plataforma em `profiles.platform_role`; papel no restaurante em `restaurant_members.role`. Matriz completa: `docs/ARCHITECTURE/RBAC-MATRIX.md`.

## Sessão
Tokens guardados com `expo-secure-store`; renovação automática; logout invalida a sessão; admin com sessão curta.
