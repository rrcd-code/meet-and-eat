# Runbook de publicação — Marco 6 (beta fechado Android)

Status: **PROPOSTA — PENDENTE DE APROVAÇÃO**. A D-16 (usuário, 2026-12-17) aprovou só a preparação sem custo. Nenhuma etapa marcada como **custo** ou **conta do usuário** pode ser executada sem aprovação explícita. O agente não cria contas, não paga nada e não faz deploy.

Para quem é: o **usuário** (dono do projeto), executando passo a passo. Cada passo traz marcadores:

- **grátis** / **custo** — se o passo gera cobrança.
- **conta do usuário** — exige login, cartão ou identidade do usuário. O agente não faz.
- **agente** — pode ser feito pelo agente depois de aprovado (ex.: ajustar um arquivo).

Preços conferidos em 2026-12-17 (ver `docs/M6/PLAN.md`); reconferir na hora de contratar.

> Regra de ouro: **nenhum segredo entra no repositório**. `service_role`, chave da conta de serviço da Google Play, keystore, senhas de SMTP e tokens ficam só nos painéis (Supabase, EAS, Cloudflare) ou num gerenciador de senhas do usuário.

---

## 0. Pré-voo (antes de qualquer passo pago)

Marque tudo antes de começar:

- [ ] Aprovações registradas em `docs/PRODUCT/DECISIONS-M0.md`: gastos, contas, canal de suporte (hoje **OPEN QUESTION**) e revisão jurídica (hoje "decidir depois").
- [ ] Gates M2–M5 fechados com evidência em aparelho e navegador (`docs/STATUS.md`).
- [ ] `main` com CI verde: "Lint, typecheck e testes" e "Banco (migrações + RLS com pgTAP)".
- [ ] `pnpm db:reset && pnpm db:test` verde localmente (RLS e RPCs).
- [ ] `git grep -nE "service_role|BEGIN (RSA|EC|PRIVATE)|sk_live|re_[A-Za-z0-9]{20,}"` sem resultados reais (só textos de aviso).
- [ ] `.gitignore` cobre `apps/mobile/secrets/`, `play-service-account*.json`, `*.jks`, `*.keystore`, `google-services.json`, `.env*` (já coberto neste PR).
- [ ] Termos de uso e política de privacidade revisados (hoje provisórios; OQ-11, OQ-16, OQ-17, OQ-18, M5-02).
- [ ] Gerenciador de senhas pronto para guardar as chaves geradas abaixo.
- [ ] **Trava M11-C1 (QA53-1):** se a `main` tiver `20261223040000_m11c1_profile_food.sql`, o M11-C2 (aviso no cadastro D-28/D-29, "Mostrar no perfil", política L-40) também precisa estar na `main` e no build. Senão, **não** rodar `supabase db push` (`docs/PRODUCT/M11-PLANO.md` §5).

---

## 1. Domínio e e-mail de suporte — **custo** (~R$ 40–80/ano) · **conta do usuário**

1. Registrar um domínio (ex.: registro.br para `.com.br`). Chamaremos de `<dominio>`.
2. Criar o e-mail de suporte: **`suporte@<dominio>`** (PLACEHOLDER). Opções grátis: encaminhamento de e-mail do Cloudflare (Email Routing) para a caixa pessoal do usuário. **OPEN QUESTION:** o canal de suporte ainda não foi escolhido (D-16); este endereço é só sugestão.
3. Se usar Cloudflare para DNS (**grátis**): adicionar o domínio no Cloudflare e trocar os servidores DNS no registrador.
4. **agente:** depois da escolha, trocar "fale com o suporte" na página `/excluir-conta` e no app pelo contato definido (PR separado).

## 2. Supabase Cloud (banco, Auth, Edge Functions) — **custo** (Pro US$ 25/mês) · **conta do usuário**

O plano gratuito pausa o projeto após uma semana sem uso e não tem backup diário; para testadores reais, o plano Pro é a recomendação (PROPOSTA).

1. Criar organização e projeto em supabase.com. **Região: South America (São Paulo) — `sa-east-1`.** Guardar a senha do banco no gerenciador de senhas.
2. Plano: Pro (**custo**). Conferir em Settings > Add-ons que **backups diários** estão ativos.
3. No computador do usuário, dentro do repositório (**grátis**):
   ```bash
   pnpm exec supabase login                 # abre o navegador; token fica fora do repo
   pnpm exec supabase link --project-ref <ref-do-projeto>
   pnpm exec supabase db push               # aplica supabase/migrations/* (NÃO roda o seed.sql)
   pnpm exec supabase functions deploy delete-account
   pnpm exec supabase functions deploy invite-operator
   ```
   O `seed.sql` é só local: **não** rodar no hospedado (cria contas fictícias).
4. Segredos das Edge Functions (**grátis**). `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já existem no hospedado. Definir:
   ```bash
   pnpm exec supabase secrets set ALLOWED_ORIGINS=https://<painel>.pages.dev,https://painel.<dominio>
   pnpm exec supabase secrets set OPERATOR_INVITE_REDIRECT_URL=https://painel.<dominio>/
   ```
   `ALLOWED_ORIGINS` precisa conter **toda** origem pública do painel, inclusive a da página `/excluir-conta` (QA20-4). Sem isso, a exclusão de conta pela web falha por CORS.
5. Auth > URL Configuration (**grátis**):
   - Site URL: `https://painel.<dominio>` (ou o `*.pages.dev` enquanto não houver domínio).
   - Redirect URLs: o mesmo endereço e `meetandeat://**` (esquema do app, `app.json`).
6. Auth > Email Templates (**grátis**): copiar o conteúdo de `supabase/templates/magic_link.html` para **Magic Link** e de `supabase/templates/confirmation.html` para **Confirm signup**. Assunto: "Seu código de acesso ao Meet & Eat". Os modelos usam `{{ .Token }}` (código de 6 dígitos); não trocar por link.
7. Auth > Providers > Email: deixar **ligado**, com OTP de 6 dígitos e expiração de 3600 s (igual ao `config.jsonc`). **Não desligar cadastros**: o app cria a conta no primeiro login (`shouldCreateUser: true`); o painel web já usa `shouldCreateUser: false` e não cria contas.
8. SMTP próprio — ver etapa 3 (sem ele, o Supabase só entrega e-mail para membros do projeto e com limite muito baixo).
9. Auth > Rate Limits (**grátis**): depois do SMTP, ajustar e-mails por hora para o tamanho do beta (ex.: 30/h; PROPOSTA) e manter o limite de verificação de OTP.
10. Storage (**grátis**): conferir que o bucket `profile-photos` existe, **privado**, 5 MB, só JPEG/PNG/WebP (criado pela migration de onboarding).
11. Expurgo diário (**grátis**): no SQL Editor, rodar
    ```sql
    select jobname, schedule, active from cron.job;
    ```
    Deve aparecer `meet-and-eat-purge-expired` (`17 6 * * *`). Se não aparecer: Integrations > Cron > habilitar e rodar uma vez
    `select cron.schedule('meet-and-eat-purge-expired', '17 6 * * *', 'select private.purge_expired()');`
12. Advisors (**grátis**): Database > Advisors > Security e Performance sem alertas críticos.
13. Guardar URL do projeto e chave **publishable/anon** (públicas). A `service_role` **nunca** sai do painel do Supabase.

### 2.1 Primeiro admin — **grátis** · **conta do usuário** (rodar uma única vez)

Hoje o admin só existe no seed local (OPEN QUESTION M6). Procedimento proposto (PROPOSTA):

1. Authentication > Users > **Add user** > Create new user: e-mail real do dono, **sem senha**, marcar "Auto Confirm User". O gatilho `on_auth_user_created` cria o perfil.
2. SQL Editor (roda como dono do banco). Trocar só o e-mail:
   ```sql
   -- Promove o PRIMEIRO admin. Não faz nada se já existir algum admin.
   update public.profiles p
      set platform_role = 'admin', status = 'active', display_name = 'Admin'
     from auth.users u
    where u.id = p.id
      and u.email = 'EMAIL-DO-DONO@<dominio>'
      and not exists (select 1 from public.profiles where platform_role = 'admin');
   ```
   Deve responder `UPDATE 1`. Na segunda execução responde `UPDATE 0` (seguro).
3. Entrar no painel com esse e-mail e o código recebido.
4. **D-15:** o último admin ativo não consegue excluir a própria conta. Recomenda-se criar um **segundo admin** para não depender de uma pessoa. Hoje não há tela para promover admin: repetir o passo 1 com o e-mail da segunda pessoa e rodar o mesmo `update` **sem** a linha `and not exists (...)`, só para esse e-mail. Promover admin pela interface é OPEN QUESTION (fora do MVP).
5. Nunca compartilhar esse login; não usar e-mail de teste.

## 3. E-mail de login real (Resend) — **grátis** até 3.000/mês (100/dia) · **conta do usuário**

1. Criar conta no Resend e adicionar o domínio `<dominio>` (ou um subdomínio, ex.: `mail.<dominio>`).
2. Criar no DNS os registros que o Resend mostrar: **SPF** (TXT), **DKIM** (TXT/CNAME) e, recomendado, **DMARC** (`_dmarc` TXT, ex.: `v=DMARC1; p=none; rua=mailto:suporte@<dominio>`). Esperar a verificação.
3. Gerar uma API key com permissão só de envio. Guardar no gerenciador de senhas.
4. Supabase > Auth > SMTP Settings: Enable custom SMTP. Host `smtp.resend.com`, porta `465`, usuário `resend`, senha = API key, remetente `nao-responda@<dominio>`, nome "Meet & Eat".
5. Testar: pedir código no app com um e-mail do próprio usuário. Conferir caixa de entrada (não spam).

## 4. Painel web e página de exclusão (Cloudflare Pages) — **grátis** · **conta do usuário**

1. Cloudflare > Workers & Pages > Create > Pages > conectar ao GitHub `rrcd-code/meet-and-eat` (só leitura do repositório).
2. Configuração do build:
   - Framework: nenhum (Vite).
   - Build command: `pnpm install --frozen-lockfile && pnpm --filter @meet-and-eat/web build`
   - Build output directory: `apps/web/dist`
   - Root directory: (raiz do repositório)
   - Variável `NODE_VERSION`: `22`.
3. Variáveis de ambiente (Production):
   - `VITE_SUPABASE_URL` = URL real `https://<ref>.supabase.co`. **`same-origin` é proibido no build** (o `vite.config.ts` recusa).
   - `VITE_SUPABASE_ANON_KEY` = chave publishable/anon. **Nunca** a `service_role`.
4. `apps/web/public/_redirects` (`/* /index.html 200`) faz `/excluir-conta` e qualquer rota abrirem o painel. `apps/web/public/_headers` aplica `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY` e `Content-Security-Policy: frame-ancestors 'none'`.
5. Domínio próprio (opcional, **grátis** no Cloudflare): Custom domains > `painel.<dominio>`. Incluir a nova origem em `ALLOWED_ORIGINS` (etapa 2.4).
6. Verificar: abrir `https://<painel>/excluir-conta` direto no navegador (não pode dar 404) e conferir cabeçalhos com `curl -sI https://<painel>/ | grep -iE "frame|nosniff|referrer"`.
7. CSP completa (depois, PROPOSTA): quando a URL do Supabase for conhecida, avaliar trocar a CSP por
   `default-src 'self'; connect-src 'self' https://<ref>.supabase.co wss://<ref>.supabase.co; img-src 'self' data: blob: https://<ref>.supabase.co; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
   e testar login, painel do restaurante, painel admin e exclusão antes de publicar. Não foi feito agora porque não dá para validar sem o projeto hospedado.

## 5. Build Android (EAS) — **grátis** (cota mensal do plano gratuito) · **conta do usuário**

1. Criar conta em expo.dev. **Não** colocar `owner` no `app.json` antes disso.
2. Em `apps/mobile`:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init          # vincula o projeto: grava extra.eas.projectId (e owner) no app.json — commitar em PR
   ```
3. Variáveis públicas do app (**não são segredo**, vão dentro do APK/AAB):
   ```bash
   npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
   npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <chave-publishable> --visibility plaintext
   ```
   Repetir com `--environment preview` para o APK de teste interno.
4. Credenciais: no primeiro build, aceitar "Generate a new Android Keystore" (**gerenciado pelo EAS**). Baixar um backup com `npx eas-cli@latest credentials` e guardar no gerenciador de senhas. Nunca commitar o `.jks`.
5. Perfis em `apps/mobile/eas.json`:
   - `preview`: APK para instalar direto no celular (distribuição interna).
   - `production`: AAB para a Google Play, `versionCode` incrementado pelo EAS (`appVersionSource: remote`, começa em 1).
   - `development`: dev client. **Antes de usar**, instalar `expo-dev-client` (`npx expo install expo-dev-client`, PR separado).
6. Gerar o AAB:
   ```bash
   npx eas-cli@latest build --platform android --profile production
   ```
7. EAS Update (atualização pelo ar) **não está aprovado**: `expo-updates` não está instalado e não há `runtimeVersion`. O `channel: production` do perfil não tem efeito até isso ser aprovado.

## 6. Google Play Console — **custo** (US$ 25 uma vez) · **conta do usuário**

1. Criar conta de desenvolvedor **pessoal** (D-07) e pagar US$ 25. Fazer a **verificação de identidade** (documento) e a verificação do celular. Pode levar dias.
2. Criar o app: nome "Meet & Eat", idioma pt-BR, app, gratuito. Pacote `com.meetandeat.app` (definido no primeiro upload; não muda depois).
3. Política do app:
   - **Política de privacidade:** URL pública de uma página **que ainda não existe**: a política será publicada no M6 a partir dos rascunhos jurídicos (PR futuro de textos legais). Não há rota `/privacidade` no painel hoje. Texto revisado pelo jurídico (pendente).
   - **Exclusão de conta:** URL `https://<painel>/excluir-conta` (US-34) e informar que dá para excluir também dentro do app.
   - **Segurança dos dados:** declarar e-mail, nome, fotos, data de nascimento, localização **aproximada**, preferências alimentares (com consentimento), mensagens; criptografia em trânsito; exclusão a pedido. Sem compartilhamento para publicidade. Revisar com o jurídico.
   - **Classificação de conteúdo:** questionário IARC (app de relacionamento; interação entre usuários; sem conteúdo gerado público fora do chat). Público-alvo: **18+**.
   - Acesso ao app: fornecer instruções para o revisor (conta de teste com e-mail controlado pelo usuário; sem dados reais de terceiros).
   - Contato: **canal de suporte (OPEN QUESTION)**.
4. Ficha da loja: descrição curta e longa, ícone 512×512, imagem de destaque 1024×500, capturas (feitas com dados sintéticos). Não usar marca, textos ou telas do Tinder.
5. **Teste fechado** (obrigatório para conta pessoal criada depois de 13/11/2023): criar a faixa de teste fechado, adicionar a lista de testadores (Google Group ou e-mails), enviar o AAB. Regra: **12 testadores inscritos de forma contínua nos últimos 14 dias** no momento do pedido de acesso à produção (regra da Google Play). Se os inscritos caírem abaixo de 12, a janela de 14 dias na prática recomeça. Ver `docs/M6/TESTE-FECHADO.md`.
6. Envio do AAB: manual pela Console (recomendado no primeiro) ou com `eas submit`:
   - Criar conta de serviço no Google Cloud com acesso à Play Console (só "Releases"), baixar a chave JSON e salvar em **`apps/mobile/secrets/play-service-account.json`** (pasta ignorada pelo Git). Alternativa: enviar a chave para o EAS (`eas credentials`) e não guardar arquivo local.
   - `npx eas-cli@latest submit --platform android --profile internal` (faixa interna) ou `--profile closed` (faixa fechada `alpha`). `releaseStatus: draft` porque o app ainda é rascunho na Play.
7. Depois dos 14 dias: Dashboard > **Solicitar acesso à produção** (responder sobre o teste, feedbacks e mudanças). Só publicar em produção com aprovação humana explícita.

## 7. Firebase (push) — **grátis** · **conta do usuário** · opcional, depois

Fora do primeiro beta. Quando aprovado (US-14, US-21/22): projeto Firebase, app Android `com.meetandeat.app`, `google-services.json` **fora do Git** (já ignorado) e enviado como arquivo de ambiente no EAS.

---

## 8. Rollback / plano de retorno

| Problema | Ação |
|---|---|
| Migration com erro no hospedado | Não editar migration aplicada. Criar migration corretiva nova, testar local (`db reset` + `db test`) e `db push`. Em perda de dados: restaurar o backup diário (Database > Backups) ou PITR, se contratado. |
| Edge Function com defeito | `supabase functions deploy <nome>` a partir do commit anterior (`git checkout <sha> -- supabase/functions/<nome>`), sem commit na `main`. |
| Painel web quebrado | Cloudflare Pages > Deployments > versão anterior > **Rollback**. |
| Build Android com defeito | Na Play Console, interromper o lançamento da faixa (Halt rollout) e enviar novo AAB com `versionCode` maior. Não dá para voltar `versionCode`. |
| E-mail não chega | Conferir SPF/DKIM no Resend; voltar temporariamente ao SMTP padrão só para o time; pausar convites. |
| Vazamento de chave | Revogar e gerar nova na hora (Supabase > API keys; Resend; Google Cloud), atualizar segredos, registrar incidente. Avaliar comunicação à ANPD e aos titulares (LGPD) com o jurídico. |
| Problema grave no beta | Remover testadores da faixa fechada e pausar novas contas (Auth > desligar cadastros temporariamente). |

## 9. Checklist final antes do primeiro convite

- [ ] Nenhum segredo no repositório; `service_role` só no Supabase.
- [ ] RLS/pgTAP verde na `main`; Advisors sem crítico.
- [ ] Backups diários ligados.
- [ ] `ALLOWED_ORIGINS` com a origem pública; `/excluir-conta` abre direto e exclui uma conta de teste.
- [ ] E-mail de código chega via SMTP próprio.
- [ ] Primeiro e segundo admin criados (D-15).
- [ ] Expurgo agendado (`cron.job`).
- [ ] Política de privacidade e termos revisados e publicados.
- [ ] Canal de suporte definido e mostrado na loja, no app e na página de exclusão.
- [ ] Revisão de segurança independente feita.
