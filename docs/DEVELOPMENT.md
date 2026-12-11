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
Copie `apps/mobile/.env.example` para `apps/mobile/.env.local` e `apps/web/.env.example` para `apps/web/.env.local`, colando a **chave pública (anon/publishable)** mostrada pelo `pnpm db:start`. No painel, `VITE_SUPABASE_URL=same-origin` faz o Vite repassar as chamadas ao Supabase local pelo próprio endereço do painel (funciona também em navegadores embutidos que bloqueiam chamadas entre portas). Nunca use a `service_role` no app ou no painel.

No emulador Android, o computador é `10.0.2.2` (por isso a URL do app é `http://10.0.2.2:54321`).

## Rodar
```bash
pnpm --filter @meet-and-eat/mobile android   # abre no emulador
pnpm --filter @meet-and-eat/web dev          # painel em http://localhost:5173
```
Os e-mails de código do Supabase local ficam no Mailpit (http://127.0.0.1:54324), não vão para caixas reais. Os modelos em `supabase/templates/` mostram o código de 6 dígitos (`{{ .Token }}`) que o app pede; depois de mudar um modelo, reinicie o banco (`pnpm exec supabase stop` e `pnpm db:start`).

## Operador de restaurante local (painel web)
O `supabase/seed.sql` cria, **só no banco local**, um operador fictício vinculado ao restaurante fictício "Cozinha Exemplo Mar":
- e-mail: `operador@exemplo.com` (domínio de exemplo; nenhum e-mail sai da máquina)
- login: no painel (`http://localhost:5173`), informe o e-mail e use o código de 6 dígitos que aparece no Mailpit (http://127.0.0.1:54324). Não há senha.

O seed roda no `pnpm db:start` da primeira vez e a cada `pnpm db:reset`. Para vincular outra conta local, entre como admin no painel ou rode no SQL Editor do Studio local:
```sql
update public.profiles set platform_role = 'restaurant_operator', status = 'active', display_name = 'Operador Local'
  where id = (select id from auth.users where email = 'voce@exemplo.com');
insert into public.restaurant_members (restaurant_id, user_id)
select r.id, u.id from public.restaurants r, auth.users u
where r.name = 'Sushi Teste' and u.email = 'voce@exemplo.com';
```
Em produção o vínculo é feito só pelo admin (`admin_link_operator`, auditado).

### Painel do restaurante (Marco 4)
1. `pnpm db:start` (Supabase local) e `apps/web/.env.local` com a chave pública.
2. `pnpm --filter @meet-and-eat/web dev` e abra http://localhost:5173.
3. Entre com `operador@exemplo.com`; o código de 6 dígitos chega no Mailpit (http://127.0.0.1:54324).
4. A área do restaurante lista os pedidos de reserva: filtros Pendentes / Confirmadas / Recusadas / Canceladas / Todas, seletor quando a conta opera mais de um restaurante, Confirmar, Recusar (motivo opcional até 200 caracteres) e Histórico de cada pedido. Datas no fuso America/Recife. Atualiza pelo botão e a cada 30 s com a aba visível.
5. Para ter pedidos, crie um match no app Android e proponha/aceite um encontro no "Cozinha Exemplo Mar".

O painel mostra só o que o US-23 permite: primeiro nome de quem propôs, número de pessoas, data/hora, status, motivo da recusa e histórico.

## Verificações (as mesmas do CI)
```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
pnpm db:test          # testes de RLS do banco (precisa do Supabase local rodando)
```

## Observações
- Login por código: no Supabase hospedado, o template de e-mail precisa conter `{{ .Token }}` para enviar o código de 6 dígitos (configurar no M6, junto com o SMTP próprio — ver COST-ESTIMATE).
- O app Android de teste pode ser instalado no celular sem conta Google Play (APK de desenvolvimento). A conta só é necessária para publicar (D-07).
