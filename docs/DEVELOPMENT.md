# Desenvolvimento local (Windows + Android)

## Estrutura
```
apps/mobile      App Android (Expo + React Native + TypeScript, Expo Router)
apps/web         Painel web do restaurante e do admin (React + Vite)
packages/shared  Regras compartilhadas (score de compatibilidade, idade)
supabase/        Configuração, migrações, testes do banco (pgTAP) e seed
```

## Pré-requisitos (gratuitos)
- Node.js 22 e pnpm 10 (`npm install -g pnpm`)
- Android Studio com um emulador (já instalado nesta máquina)
- Docker Desktop — necessário só para rodar o Supabase local (`pnpm db:start`)

## Primeira vez
```bash
pnpm install
pnpm db:start          # sobe o Supabase local (Docker) e mostra URL e chaves públicas
```
Copie `apps/mobile/.env.example` para `apps/mobile/.env.local` e `apps/web/.env.example` para `apps/web/.env.local`, colando a **chave pública (anon/publishable)** mostrada pelo `pnpm db:start`. Nunca use a `service_role` no app ou no painel.

No emulador Android, o computador é `10.0.2.2` (por isso a URL do app é `http://10.0.2.2:54321`).

## Rodar
```bash
pnpm --filter @meet-and-eat/mobile android   # abre no emulador
pnpm --filter @meet-and-eat/web dev          # painel em http://localhost:5173
```
Os e-mails de código do Supabase local ficam no Mailpit (http://127.0.0.1:54324), não vão para caixas reais. Os modelos em `supabase/templates/` mostram o código de 6 dígitos (`{{ .Token }}`) que o app pede; depois de mudar um modelo, reinicie o banco (`pnpm exec supabase stop` e `pnpm db:start`).

## Verificações (as mesmas do CI)
```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
pnpm db:test          # testes de RLS do banco (precisa do Supabase local rodando)
```

## Observações
- Login por código: no Supabase hospedado, o template de e-mail precisa conter `{{ .Token }}` para enviar o código de 6 dígitos (configurar no M6, junto com o SMTP próprio — ver COST-ESTIMATE).
- O app Android de teste pode ser instalado no celular sem conta Google Play (APK de desenvolvimento). A conta só é necessária para publicar (D-07).
