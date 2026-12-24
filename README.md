<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/BRAND/meet-and-eat-simbolo.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/BRAND/meet-and-eat-simbolo-claro.svg">
    <img src="docs/BRAND/meet-and-eat-simbolo-claro.svg" alt="Símbolo do Meet & Eat: dois pratos que se encontram" width="180">
  </picture>
</p>

<h1 align="center">Meet &amp; Eat.</h1>

<p align="center">
  <strong>Conectando pessoas pelo que elas amam comer.</strong>
</p>

<p align="center">
  <a href="https://github.com/rrcd-code/meet-and-eat/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/rrcd-code/meet-and-eat/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-todos%20os%20direitos%20reservados-lightgrey" alt="Licença: todos os direitos reservados"></a>
  <img src="https://img.shields.io/badge/Expo%20SDK-58-000020?logo=expo&logoColor=white" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black" alt="React Native 0.88">
  <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/plataforma-Android%20only-3DDC84?logo=android&logoColor=white" alt="Somente Android">
  <img src="https://img.shields.io/badge/pnpm-10-F69220?logo=pnpm&logoColor=white" alt="pnpm 10">
</p>

---

O **Meet & Eat** é um app de relacionamento em que a **gastronomia é o eixo da compatibilidade**: as pessoas se conhecem pelas cozinhas que amam, pelo jeito de sair para comer e pelos horários livres em comum, e daí planejam o encontro num restaurante parceiro. O público inicial são pessoas solteiras de **Recife e região metropolitana**. Por enquanto o app do usuário é **somente Android** (iOS fica para depois); restaurantes e administração usam um **painel web**.

> [!NOTE]
> O projeto está em desenvolvimento e ainda não foi publicado na Google Play. Tudo que está descrito aqui roda **na sua máquina**, com banco local e contas fictícias.

## Índice

- [O que tem no projeto](#o-que-tem-no-projeto)
- [Pré-requisitos](#pré-requisitos)
- [Passo a passo](#passo-a-passo)
- [Portas locais](#portas-locais)
- [Problemas comuns](#problemas-comuns)
- [Testes e qualidade](#testes-e-qualidade)
- [Como contribuímos](#como-contribuímos)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Documentação](#documentação)
- [Status do projeto](#status-do-projeto)
- [Licença e créditos](#licença-e-créditos)

## O que tem no projeto

É um monorepo com [pnpm workspaces](pnpm-workspace.yaml):

| Pasta                                   | O que é                                                                         | Tecnologia                                              |
| --------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 📱 [`apps/mobile`](apps/mobile)         | App Android do usuário: cadastro, Descobrir, match, conversa, encontro, reserva | Expo SDK 58, React Native 0.88, TypeScript, Expo Router |
| 🖥️ [`apps/web`](apps/web)               | Painel web do restaurante (pedidos, cardápio, equipe, surpresas) e do admin     | React 19 + Vite                                         |
| 🧩 [`packages/shared`](packages/shared) | Regras compartilhadas entre app e painel (score de compatibilidade, idade)      | TypeScript                                              |
| 🗄️ [`supabase`](supabase)               | Configuração local, migrações, Edge Functions, testes do banco (pgTAP) e seed   | Supabase (Postgres, Auth, Storage, Realtime)            |

### Arquitetura

```mermaid
flowchart LR
  app["📱 App Android<br/>Expo + React Native"]
  web["🖥️ Painel web<br/>React + Vite<br/>restaurante e admin"]

  subgraph supa["☁️ Supabase"]
    direction TB
    auth["🔐 Auth<br/>login por código no e-mail"]
    db[("🗄️ Postgres + RLS")]
    storage["🖼️ Storage<br/>fotos"]
    realtime["⚡ Realtime<br/>conversa ao vivo"]
    fn["🧩 Edge Functions<br/>delete-account · invite-operator · push-dispatch"]
    auth --- db
    storage --- db
    realtime --- db
    fn --- db
  end

  app <-->|chave pública + sessão| supa
  web <-->|chave pública + sessão| supa
```

O app e o painel usam **só a chave pública** (anon/publishable) do Supabase; quem decide o que cada pessoa pode ver é o banco, com **RLS** (Row Level Security) e funções que checam o papel (usuário, dono, gerente, funcionário, admin). A chave `service_role` fica só dentro das Edge Functions.

## Pré-requisitos

Tudo é gratuito.

| Ferramenta                    | Versão                                                       | Para quê                               | Link oficial                                                                                |
| ----------------------------- | ------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Git**                       | qualquer recente                                             | clonar o repositório                   | [git-scm.com](https://git-scm.com/downloads)                                                |
| **Node.js**                   | **22** (o CI usa 22; o mínimo do `package.json` é 20)        | rodar tudo                             | [nodejs.org](https://nodejs.org/)                                                           |
| **pnpm**                      | **10** (o repositório fixa `pnpm@10.28.0`)                   | instalar dependências do monorepo      | [pnpm.io](https://pnpm.io/installation)                                                     |
| **Docker Desktop**            | recente, **aberto** enquanto você trabalha                   | o Supabase local roda em contêineres   | [docker.com](https://www.docker.com/products/docker-desktop/)                               |
| **Supabase CLI**              | **já vem no projeto** (`supabase` 3.6.0, dependência de dev) | subir o banco local, migrações, testes | [supabase.com/docs](https://supabase.com/docs/guides/local-development/cli/getting-started) |
| **Celular Android + Expo Go** | Expo Go atualizado (compatível com o SDK 58)                 | abrir o app no celular pela rede Wi-Fi | [Expo Go na Google Play](https://play.google.com/store/apps/details?id=host.exp.exponent)   |
| _ou_ **emulador Android**     | Android Studio com um emulador                               | abrir o app sem celular                | [developer.android.com](https://developer.android.com/studio)                               |

> [!TIP]
> A Supabase CLI é instalada pelo `pnpm install`, então você **não precisa instalá-la à parte**: use `pnpm exec supabase ...` (ou os atalhos `pnpm db:start`, `pnpm db:reset` e `pnpm db:test`). Se preferir a CLI global, siga o link da tabela.

<details>
<summary><strong>🪟 Dicas para Windows</strong></summary>

- **Use o PowerShell ou o Windows Terminal.** Quando um comando for diferente no Windows, este guia mostra a versão PowerShell.
- **Instale o pnpm** com `npm install -g pnpm@10`. Se o PowerShell disser que a execução de scripts está desabilitada, rode uma vez:
  ```powershell
  Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
  ```
  Alternativa: `corepack enable` (vem com o Node 22) e o pnpm usa a versão fixada no `package.json`.
- **Docker Desktop** precisa do backend **WSL 2** ativado (o instalador oferece). Abra o Docker Desktop antes do `pnpm db:start` e espere ele ficar "running".
- **Fim de linha (LF).** O repositório usa LF (`.editorconfig`) e o `pnpm format:check` falha em arquivos com CRLF. No Windows, clone já pedindo para o Git não converter. O `-c` vale só para este clone e não muda a configuração global do seu Git:
  ```powershell
  git clone -c core.autocrlf=false https://github.com/rrcd-code/meet-and-eat.git
  ```
  Se você já clonou com CRLF e ainda não tem mudanças suas, o jeito mais simples é apagar a pasta e clonar de novo com esse comando.
- **Permissão de arquivo.** Se o `git status` mostrar arquivos alterados sem mudança de conteúdo, rode `git config core.filemode false` dentro do repositório.
- **Firewall.** Na primeira vez que o Node/Expo e o Docker abrirem portas, o Windows pergunta se pode liberar: permita em **redes privadas**, senão o celular não alcança o computador.
- **Pasta curta.** Clone numa pasta de caminho curto (por exemplo `C:\dev`) para evitar problemas com caminhos longos no `node_modules`.

</details>

## Passo a passo

### 1. Clonar o repositório

```bash
git clone https://github.com/rrcd-code/meet-and-eat.git
cd meet-and-eat
```

No Windows, troque a primeira linha por `git clone -c core.autocrlf=false https://github.com/rrcd-code/meet-and-eat.git` (abra **Dicas para Windows** em [Pré-requisitos](#pré-requisitos) para saber por quê).

**O que você deve ver:** uma pasta `meet-and-eat` com `apps/`, `packages/`, `supabase/` e `docs/`.

<details>
<summary>Se der erro</summary>

- `git: command not found` / `'git' não é reconhecido`: instale o Git e abra um terminal novo.
- No Windows, o `pnpm format:check` acusa CRLF: apague a pasta e clone de novo com `git clone -c core.autocrlf=false ...` (abra **Dicas para Windows** em [Pré-requisitos](#pré-requisitos)).

</details>

### 2. Instalar as dependências

```bash
pnpm install
```

**O que você deve ver:** o pnpm instala os pacotes de todos os workspaces (`apps/mobile`, `apps/web`, `packages/shared`) e baixa o binário da Supabase CLI. No fim, `Done`.

Também é normal aparecer uma caixa `Warning` com `Ignored build scripts: @parcel/watcher...` pedindo `pnpm approve-builds`. **Não precisa rodar o `approve-builds`**: o `@parcel/watcher` vem do Jest, que funciona sem esse script, e o CI passa com o mesmo aviso.

<details>
<summary>Se der erro</summary>

- `pnpm: command not found`: instale o pnpm (tabela de pré-requisitos) e abra um terminal novo.
- Aviso de versão do Node: confira com `node -v`; use a 22.
- Erro ao baixar o binário do `supabase`: confira a internet/proxy e rode `pnpm install` de novo.

</details>

### 3. Subir o Supabase local

Com o **Docker Desktop aberto**:

```bash
pnpm db:start
```

Na primeira vez ele baixa as imagens do Docker (pode levar alguns minutos), cria o banco, **aplica todas as migrações de `supabase/migrations/` e roda o `supabase/seed.sql`**.

**O que você deve ver:** uma lista com as URLs locais (API em `http://127.0.0.1:54321`, Studio em `http://127.0.0.1:54323`, Mailpit em `http://127.0.0.1:54324`) e as chaves locais. Para ver de novo a qualquer momento:

```bash
pnpm exec supabase status
```

Agora crie os arquivos de ambiente a partir dos exemplos e cole neles a **chave pública (anon / publishable)** que o `supabase status` mostra:

```bash
# macOS / Linux / Git Bash
cp apps/mobile/.env.example apps/mobile/.env.local
cp apps/web/.env.example apps/web/.env.local
```

```powershell
# Windows PowerShell
Copy-Item apps\mobile\.env.example apps\mobile\.env.local
Copy-Item apps\web\.env.example apps\web\.env.local
```

| Arquivo                  | Variável                        | Valor                                                                                                            |
| ------------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `apps/web/.env.local`    | `VITE_SUPABASE_URL`             | deixe `same-origin` (o Vite repassa as chamadas ao Supabase local)                                               |
| `apps/web/.env.local`    | `VITE_SUPABASE_ANON_KEY`        | a chave pública do `supabase status`                                                                             |
| `apps/mobile/.env.local` | `EXPO_PUBLIC_SUPABASE_URL`      | `http://10.0.2.2:54321` no **emulador**; no **celular**, veja o [passo 6](#6-rodar-o-app-no-celular-com-expo-go) |
| `apps/mobile/.env.local` | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | a mesma chave pública                                                                                            |

> [!WARNING]
> **Nunca** coloque a `service_role` (chave secreta) no app ou no painel, e **nunca** commite arquivos `.env.local`: eles já estão no `.gitignore`. A chave local de demonstração da CLI é pública e igual para todo mundo, mas mesmo assim copie o valor do seu `supabase status` em vez de colar de outro lugar.

<details>
<summary>Se der erro</summary>

- `Cannot connect to the Docker daemon` / erro de Docker: abra o Docker Desktop e espere ele iniciar; rode de novo.
- Porta em uso (`port is already allocated`): outro projeto Supabase está rodando. Pare-o (`pnpm exec supabase stop --project-id <outro>` ou pelo Docker Desktop) e tente de novo.
- Demorou e deu _timeout_ na primeira vez: rode `pnpm db:start` de novo (as imagens já baixadas ficam em cache).

</details>

### 4. Aplicar migrações e seed (recriar o banco)

O passo 3 já aplica tudo na primeira vez. Use este comando quando quiser **recriar o banco local do zero** (depois de puxar migrações novas ou para voltar às contas de demonstração):

```bash
pnpm db:reset
```

**O que você deve ver:** a CLI recria o banco, aplica cada migração em ordem e roda o seed, sem erro no final.

> [!IMPORTANT]
> O `supabase/seed.sql` é **só para o banco local**. Ele cria contas fictícias sem senha e aprova bios demo sem moderação. Ele tem uma guarda que aborta em banco com TLS ou com dados, mas é uma **defesa parcial**: **nunca** rode o seed num banco hospedado e **nunca** use `supabase db reset --linked` (apaga o banco hospedado inteiro). Detalhes em [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#seed-só-no-banco-local).

<details>
<summary>Se der erro</summary>

- `seed.sql só roda em banco recém-criado` ou `seed.sql é só para o banco local de desenvolvimento`: é a guarda do seed. Confira que você está no banco **local** e use `pnpm db:reset` (nunca rode o seed à mão).
- Erro numa migração: confira se a sua branch está atualizada com a `main` (`git pull`) e rode `pnpm db:reset` de novo.

</details>

### 5. Rodar o painel web

```bash
pnpm --filter @meet-and-eat/web dev
```

**O que você deve ver:** o Vite mostra `Local: http://localhost:5173/`. Abra esse endereço no navegador: aparece a tela de login do painel.

<details>
<summary>Se der erro</summary>

- Erro `Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY` (no console do navegador): falta o `apps/web/.env.local` (passo 3). Depois de criar, reinicie o `dev`.
- O login não responde: confira se o Supabase está de pé (`pnpm exec supabase status`).
- Para abrir o painel no celular da mesma rede: `pnpm --filter @meet-and-eat/web dev --host` e use o IP do computador.

</details>

### 6. Rodar o app no celular com Expo Go

1. Ligue o celular e o computador **na mesma rede Wi-Fi** e instale o **Expo Go** pela Google Play.
2. Descubra o IP do computador na rede local:

   ```powershell
   # Windows: procure "Endereço IPv4" do adaptador Wi-Fi
   ipconfig
   ```

   ```bash
   # macOS / Linux
   ipconfig getifaddr en0   # macOS
   hostname -I              # Linux
   ```

3. Em `apps/mobile/.env.local`, troque o endereço do Supabase pelo IP do computador _(a confirmar: a documentação atual só descreve o emulador; o celular precisa alcançar a porta 54321 do computador)_:

   ```dotenv
   EXPO_PUBLIC_SUPABASE_URL=http://SEU-IP-NA-REDE:54321
   ```

4. Inicie o Metro (o servidor do Expo):

   ```bash
   pnpm --filter @meet-and-eat/mobile start
   ```

5. No celular, abra o **Expo Go** e toque em **Scan QR code** para ler o QR code que aparece no terminal.

**O que você deve ver:** o Expo Go baixa o JavaScript do Metro (porta 8081) e abre a tela inicial do Meet & Eat.

> [!TIP]
> **Sem celular?** Abra um emulador no Android Studio, deixe `EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321` (no emulador, `10.0.2.2` é o seu computador) e rode `pnpm --filter @meet-and-eat/mobile android`.

> [!NOTE]
> O app **ainda não tem notificações push** (o cliente de push fica para o M11-P2). Quando tiver, elas não vão funcionar no Expo Go, que não tem push no Android desde o SDK 53: vão exigir um _development build_. No Expo Go, o ícone e a tela de abertura também são os do Expo Go.

<details>
<summary>Se der erro</summary>

- O Expo Go não conecta / fica carregando: celular e computador precisam estar na mesma rede; libere o Node no firewall do Windows (redes privadas). Redes de visitante ou corporativas costumam bloquear a comunicação entre aparelhos.
- Erro `Configure EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY`: falta o `apps/mobile/.env.local`. Depois de criar ou mudar o arquivo, pare o Metro e rode de novo com `pnpm --filter @meet-and-eat/mobile start --clear`.
- O app abre mas o login dá erro de rede: o `EXPO_PUBLIC_SUPABASE_URL` ainda está com `10.0.2.2` (só funciona no emulador) ou com o IP errado.
- O Expo Go diz que o projeto usa um SDK incompatível: atualize o Expo Go pela Google Play.

</details>

### 7. Entrar com as contas de demonstração

O seed cria contas **fictícias e sem senha**, todas no domínio reservado `.test` (nenhum e-mail sai da sua máquina):

| Conta                                                                                                                                                               | Onde entrar | Papel                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `operador@exemplo.test`                                                                                                                                             | painel web  | dono do restaurante fictício "Cozinha Exemplo Mar" (pedidos, cardápio, equipe, surpresas)     |
| `admin@exemplo.test`                                                                                                                                                | painel web  | administrador da plataforma (denúncias, restaurantes, acessos, moderação, métricas)           |
| `demo.marina@exemplo.test`, `demo.rafael@exemplo.test`, `demo.julia@exemplo.test`, `demo.thiago@exemplo.test`, `demo.bianca@exemplo.test`, `demo.caio@exemplo.test` | app Android | pessoas fictícias com o cadastro completo (sem foto; o app mostra o prato ilustrado da marca) |

**Como funciona o login (código por e-mail):**

1. Digite o e-mail da conta no app ou no painel.
2. O Supabase local "envia" um código de **6 dígitos**, mas o e-mail não sai da máquina: ele cai no **Mailpit**, a caixa de entrada local, em **http://127.0.0.1:54324** (porta `local_smtp` do [`supabase/config.jsonc`](supabase/config.jsonc)).
3. Abra o Mailpit no navegador do computador, abra a mensagem "Seu código de acesso ao Meet & Eat" e digite o código.

**O que você deve ver:** no painel, a área do restaurante (operador) ou o menu de administração (admin); no app, a pessoa demo já pronta para usar o Descobrir.

<details>
<summary>Se der erro</summary>

- Não chegou e-mail no Mailpit: confira se digitou o e-mail exatamente como na tabela. No local, o `config.jsonc` aceita um novo código por e-mail a cada 1 segundo (`auth.email.max_frequency`) e até 30 tentativas de login a cada 5 minutos por IP (`auth.rate_limit.sign_in_sign_ups`). Se pedir o código várias vezes seguidas, use o último que chegou: ele vale 1 hora (`otp_expiry`).
- A conta demo não existe ou ainda está com `@exemplo.com`: seu banco é anterior ao seed atual. Rode `pnpm db:reset`.
- Quer outras receitas (gerente/funcionário, surpresa, moderação)? Estão em [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

</details>

## Portas locais

Conforme o [`supabase/config.jsonc`](supabase/config.jsonc) e os padrões do Vite e do Expo:

| Serviço                                                    | Endereço                                  | Origem                         |
| ---------------------------------------------------------- | ----------------------------------------- | ------------------------------ |
| API do Supabase (REST, Auth, Storage, Realtime, Functions) | http://127.0.0.1:54321                    | `api.port`                     |
| Postgres                                                   | `postgresql://…@127.0.0.1:54322/postgres` | `db.port`                      |
| Supabase Studio                                            | http://127.0.0.1:54323                    | `studio.port`                  |
| Mailpit (e-mails de teste)                                 | http://127.0.0.1:54324                    | `local_smtp.port`              |
| Painel web                                                 | http://localhost:5173                     | padrão do Vite (`apps/web`)    |
| Metro (Expo)                                               | porta 8081                                | padrão do Expo (`apps/mobile`) |

## Problemas comuns

<details>
<summary><strong>Mudei o modelo de e-mail e nada mudou</strong></summary>

Os modelos ficam em `supabase/templates/`. Depois de editar, reinicie o banco: `pnpm exec supabase stop` e `pnpm db:start`.

</details>

<details>
<summary><strong>Quero parar tudo</strong></summary>

`Ctrl + C` nos terminais do painel e do Metro, e `pnpm exec supabase stop` para desligar os contêineres do Supabase (os dados locais continuam guardados até o próximo `pnpm db:reset`).

</details>

<details>
<summary><strong>O <code>pnpm format:check</code> falha em arquivos que eu nem mexi (Windows)</strong></summary>

Quase sempre é fim de linha CRLF. Abra **Dicas para Windows** em [Pré-requisitos](#pré-requisitos) e veja "Fim de linha (LF)".

</details>

<details>
<summary><strong>O painel abre num navegador embutido mas não fala com o Supabase</strong></summary>

Deixe `VITE_SUPABASE_URL=same-origin` no `apps/web/.env.local`: o Vite repassa `/auth`, `/rest`, `/storage`, `/functions` e `/realtime` para `http://127.0.0.1:54321` pelo próprio endereço do painel, o que evita bloqueios entre portas. Isso vale só para `dev`/`preview`; o build de produção recusa `same-origin`.

</details>

<details>
<summary><strong>Como testar as Edge Functions localmente</strong></summary>

O `pnpm db:start` já serve as funções em `http://127.0.0.1:54321/functions/v1/` e recarrega o código quando você edita um arquivo (`edge_runtime.policy: "per_worker"`).

</details>

## Testes e qualidade

As mesmas verificações do CI, na raiz do repositório:

```bash
pnpm format:check   # Prettier
pnpm lint           # ESLint (app e shared) e oxlint (painel)
pnpm typecheck      # TypeScript em todos os workspaces
pnpm test           # Jest (app) e Vitest (painel e shared)
pnpm db:test        # testes do banco com pgTAP (RLS, funções) — precisa do Supabase local rodando
```

Testes das Edge Functions (Node, sem Deno):

```bash
node --experimental-strip-types --test supabase/functions/delete-account/*.test.ts supabase/functions/push-dispatch/*.test.ts
```

> [!TIP]
> No PowerShell, rode os comandos um por linha (ou separe com `;`). O `&&` também funciona no PowerShell 7+.

### Como funciona o CI

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda em todo Pull Request e em todo push na `main`, com Node 22 e `pnpm install --frozen-lockfile`. São dois jobs:

| Job                                   | O que faz                                                                                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lint, typecheck e testes**          | `format:check`, `lint`, `typecheck`, `test`, testes das Edge Functions, build do painel web e bundle Android do app (`expo export --platform android`, para garantir que o JavaScript compila) |
| **Banco (migrações + RLS com pgTAP)** | sobe o Postgres do Supabase, roda `supabase test db` e os testes de _upgrade_ em `supabase/tests/upgrade/` (aplicam migrações novas sobre dados de versões antigas)                            |

O CI não usa segredos: as variáveis do Supabase no build são valores de exemplo (`ci-placeholder`).

## Como contribuímos

- **Nunca direto na `main`.** Toda mudança nasce numa **branch curta** (`feat/…`, `fix/…`, `docs/…`, `test/…`, `chore/…`) e entra por **Pull Request**.
- **QA e Gatekeeper independentes.** O QA executa os testes e publica o relatório no PR; o Gatekeeper revisa diff, testes, segurança, requisitos e evidências e dá o parecer. Quem escreveu o código não aprova o próprio PR.
- **Merge só com** CI verde, relatório de QA, Gatekeeper `APPROVED`, nenhum problema P0/P1 aberto e autorização do dono do projeto.
- **Sem dados reais.** Testes e demonstrações usam só dados sintéticos (como as contas `@exemplo.test`).

> [!WARNING]
> **Nunca commite segredos**: `.env`, chaves, tokens, senhas, keystores, `google-services.json` ou contas de serviço. O `.gitignore` já bloqueia os mais comuns; confira o `git status` antes de cada commit.

Regras completas: [`docs/REPOSITORY/GITHUB-GOVERNANCE.md`](docs/REPOSITORY/GITHUB-GOVERNANCE.md) · [`docs/QUALITY/QUALITY-GATES.md`](docs/QUALITY/QUALITY-GATES.md) · decisões técnicas em [`docs/ARCHITECTURE/DECISION-LOG.md`](docs/ARCHITECTURE/DECISION-LOG.md).

## Estrutura de pastas

```text
meet-and-eat/
├── apps/
│   ├── mobile/          # App Android (Expo + React Native)
│   └── web/             # Painel web do restaurante e do admin (React + Vite)
├── packages/
│   └── shared/          # Regras compartilhadas (score, idade)
├── supabase/
│   ├── config.jsonc     # Configuração do Supabase local (portas, Auth, e-mail)
│   ├── migrations/      # Migrações SQL do banco
│   ├── functions/       # Edge Functions
│   ├── templates/       # Modelos dos e-mails de código
│   ├── tests/           # pgTAP, upgrade e concorrência
│   └── seed.sql         # Dados fictícios (só banco local)
├── scripts/
│   └── brand-assets.mjs # Gera ícone, splash e variantes a partir do SVG da marca
├── docs/                # Produto, arquitetura, qualidade, segurança, marca
├── playbooks/           # Procedimentos dos papéis (PO, QA, Gatekeeper…)
└── .github/workflows/   # CI
```

## Documentação

| Assunto                                     | Onde                                                                                                                                                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desenvolvimento local (detalhes e receitas) | [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)                                                                                                                                                         |
| Status e próximos passos                    | [`docs/STATUS.md`](docs/STATUS.md) · [`docs/EXECUTION-PLAN.md`](docs/EXECUTION-PLAN.md)                                                                                                              |
| Produto e decisões                          | [`docs/PRODUCT/PRODUCT-BRIEF.md`](docs/PRODUCT/PRODUCT-BRIEF.md) · [`docs/PRODUCT/DECISIONS-M0.md`](docs/PRODUCT/DECISIONS-M0.md) · [`docs/PRODUCT/BACKLOG-MVP.md`](docs/PRODUCT/BACKLOG-MVP.md)     |
| Arquitetura                                 | [`docs/ARCHITECTURE/ADR`](docs/ARCHITECTURE/ADR) · [`docs/ARCHITECTURE/RBAC-MATRIX.md`](docs/ARCHITECTURE/RBAC-MATRIX.md) · [`docs/ARCHITECTURE/DECISION-LOG.md`](docs/ARCHITECTURE/DECISION-LOG.md) |
| Qualidade                                   | [`docs/QUALITY/QUALITY-GATES.md`](docs/QUALITY/QUALITY-GATES.md) · [`docs/QUALITY/TEST-PLAN.md`](docs/QUALITY/TEST-PLAN.md)                                                                          |
| Segurança e privacidade                     | [`docs/SECURITY/PRIVACY-AND-THREAT-BASELINE.md`](docs/SECURITY/PRIVACY-AND-THREAT-BASELINE.md) · [`docs/SECURITY/LGPD-DATA-INVENTORY.md`](docs/SECURITY/LGPD-DATA-INVENTORY.md)                      |
| Design e marca                              | [`docs/DESIGN/DESIGN-SYSTEM.md`](docs/DESIGN/DESIGN-SYSTEM.md) · [`docs/BRAND/README.md`](docs/BRAND/README.md)                                                                                      |
| Publicação (preparação)                     | [`docs/M6/PRONTO-PARA-PUBLICAR.md`](docs/M6/PRONTO-PARA-PUBLICAR.md)                                                                                                                                 |
| Trabalho com o Claude                       | [`CLAUDE.md`](CLAUDE.md) · [`docs/CLAUDE-DESKTOP/SETUP.md`](docs/CLAUDE-DESKTOP/SETUP.md) · [`docs/AGENTS-AND-SKILLS.md`](docs/AGENTS-AND-SKILLS.md)                                                 |

## Status do projeto

Resumo de [`docs/STATUS.md`](docs/STATUS.md). "Gate aberto" quer dizer que o código está na `main`, mas ainda falta a evidência em aparelho ou navegador para fechar o marco.

| Marco                                 | Estado                                                     |
| ------------------------------------- | ---------------------------------------------------------- |
| M0 Descoberta · M1 Arquitetura        | ✅ concluídos e aprovados                                  |
| M2 Fundação · M3 MVP do usuário       | código na `main`; gate aberto                              |
| M4 Painel de restaurantes             | código na `main`; gate aberto                              |
| M5 Administração e confiança          | código na `main`; gate aberto                              |
| M6 Beta fechado                       | preparação sem custo feita; execução pendente de aprovação |
| M7 Marco UX                           | código na `main`; gate aberto                              |
| M8 Cardápio e surpresa                | código na `main`; gate aberto                              |
| M9 Perfis e quebra-gelo               | código na `main` (áudio adiado); gate aberto               |
| M10 Preparação para publicação        | preparação sem gasto                                       |
| M11 Push, perfil completo, publicação | plano pendente de aprovação                                |
| M12 Marca                             | marca proposta; aplicada no app (PR #60)                   |
| M13 Identidade gastronômica           | requisitos (PR #62)                                        |

## Licença e créditos

**Licença:** todos os direitos reservados (decisão D-06). O repositório é público **só para consulta**; veja [`LICENSE`](LICENSE).

**Créditos de terceiros** distribuídos no app (detalhes e textos integrais em [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)):

- **Fontes** [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) e [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans), sob a **SIL Open Font License 1.1**.
- **Ícones** [Ionicons](https://github.com/ionic-team/ionicons) via `@expo/vector-icons`, sob a **licença MIT**.

<p align="center">
  <sub>Feito em Recife, com fome. 🍽️</sub>
</p>
