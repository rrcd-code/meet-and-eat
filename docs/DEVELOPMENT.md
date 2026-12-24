# Desenvolvimento local (Windows + Android)

> Primeira vez no projeto? O passo a passo completo (pré-requisitos, dicas para Windows, Supabase local, painel, app no celular com Expo Go e contas de demonstração) está no [README](../README.md#passo-a-passo). Este arquivo guarda os detalhes e as receitas de cada marco.

## Estrutura

```
apps/mobile      App Android (Expo + React Native + TypeScript, Expo Router)
apps/web         Painel web do restaurante e do admin (React + Vite)
packages/shared  Regras compartilhadas (score de compatibilidade, idade)
supabase/        Configuração, migrações, testes do banco (pgTAP) e seed
```

## Pré-requisitos (gratuitos)

- Node.js 22 e pnpm 10 (`npm install -g pnpm`)
- Android Studio com um emulador, ou um celular Android com o Expo Go na mesma rede Wi-Fi
- Docker Desktop — necessário só para rodar o Supabase local (`pnpm db:start`)

## Primeira vez

```bash
pnpm install
pnpm db:start          # sobe o Supabase local (Docker) e mostra URL e chaves públicas
```

Copie `apps/mobile/.env.example` para `apps/mobile/.env.local` e `apps/web/.env.example` para `apps/web/.env.local`, colando a **chave pública (anon/publishable)** mostrada pelo `pnpm db:start`. No painel, `VITE_SUPABASE_URL=same-origin` faz o Vite repassar as chamadas ao Supabase local pelo próprio endereço do painel (funciona também em navegadores embutidos que bloqueiam chamadas entre portas). Nunca use a `service_role` no app ou no painel.

No emulador Android, o computador é `10.0.2.2` (por isso a URL do app é `http://10.0.2.2:54321`). No celular com Expo Go, use o IP do computador na rede local (`http://<IP>:54321`; ver o README).

## Rodar

```bash
pnpm --filter @meet-and-eat/mobile android   # abre no emulador
pnpm --filter @meet-and-eat/mobile start     # QR code para o Expo Go no celular (mesma rede)
pnpm --filter @meet-and-eat/web dev          # painel em http://localhost:5173
```

Os e-mails de código do Supabase local ficam no Mailpit (http://127.0.0.1:54324), não vão para caixas reais. Os modelos em `supabase/templates/` mostram o código de 6 dígitos (`{{ .Token }}`) que o app pede; depois de mudar um modelo, reinicie o banco (`pnpm exec supabase stop` e `pnpm db:start`).

## Seed: só no banco local

O `supabase/seed.sql` é **só para o banco local de desenvolvimento** (`pnpm db:start`, `pnpm db:reset` e o Postgres do CI). Ele cria contas fictícias sem senha (operador, admin e perfis demo) e aprova as bios demo sem passar pela moderação.

- **Guarda (GK60-5, QA61-3) — defesa parcial:** a primeira instrução do seed aborta com erro, antes de inserir qualquer linha, em dois casos. (1) `ssl` diferente de `off`: o banco hospedado do Supabase sempre atende com TLS (`ssl = on`); o local da CLI e o do CI rodam com `ssl = off` ("seed.sql é só para o banco local de desenvolvimento"). (2) Banco não vazio: `pnpm db:reset` e o CI aplicam o seed logo depois das migrações, sem nenhuma linha em `auth.users` nem em `public.restaurants`; se já houver linhas, aborta ("seed.sql só roda em banco recém-criado"). **É uma defesa parcial, não uma garantia:** um banco hospedado recém-criado e vazio, ou um Postgres sem TLS fora da máquina, passaria pelas duas checagens. A regra continua sendo nunca rodar o seed fora do local. Não desligue nem contorne a guarda.
- **Proibido:** `supabase db reset --linked` (apaga o banco hospedado inteiro; a guarda só impede o seed, não o reset) e rodar o seed à mão (psql/SQL Editor) num projeto hospedado. Migrações vão para o hospedado só com `supabase db push`, que não roda o seed, e com autorização (M6).
- **E-mails:** todas as contas do seed usam o domínio reservado `.test` (RFC 6761): `operador@exemplo.test`, `admin@exemplo.test` e `demo.*@exemplo.test`. Se o seu banco local é anterior a esta mudança e ainda tem `operador@exemplo.com`/`admin@exemplo.com`, rode `pnpm db:reset` para recriar.

## Operador de restaurante local (painel web)

O `supabase/seed.sql` cria, **só no banco local**, um operador fictício vinculado ao restaurante fictício "Cozinha Exemplo Mar":

- e-mail: `operador@exemplo.test` (domínio de exemplo; nenhum e-mail sai da máquina)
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
3. Entre com `operador@exemplo.test`; o código de 6 dígitos chega no Mailpit (http://127.0.0.1:54324).
4. A área do restaurante lista os pedidos de reserva: filtros Pendentes / Confirmadas / Recusadas / Canceladas / Todas, seletor quando a conta opera mais de um restaurante, Confirmar, Recusar (motivo opcional até 200 caracteres) e Histórico de cada pedido. Datas no fuso America/Recife. Atualiza pelo botão e a cada 30 s com a aba visível.
5. Para ter pedidos, crie um match no app Android e proponha/aceite um encontro no "Cozinha Exemplo Mar".

O painel mostra só o que o US-23 permite: primeiro nome de quem propôs, número de pessoas, data/hora, status, motivo da recusa e histórico.

### Administração (Marco 5)

**Entrar como admin local.** O `supabase/seed.sql` cria, **só no banco local**, o admin fictício `admin@exemplo.test` (domínio de exemplo; sem senha). Com `pnpm db:start` (ou `pnpm db:reset`) e o painel rodando (`pnpm --filter @meet-and-eat/web dev`), abra http://localhost:5173, informe `admin@exemplo.test` e use o código de 6 dígitos do Mailpit (http://127.0.0.1:54324). Se o banco local foi criado antes deste seed, rode no SQL Editor do Studio local (idempotente; só cria se não existir; a busca é pelo `id` fixo, então num banco antigo com `admin@exemplo.com` no mesmo id o snippet só promove essa conta — para trocar o e-mail, rode `pnpm db:reset`):

```sql
do $$
declare v_id uuid := '0a000000-0000-4000-8000-000000000001';
begin
  if not exists (select 1 from auth.users where id = v_id) then
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      'admin@exemplo.test', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id, 'email', 'admin@exemplo.test', 'email_verified', true), 'email', now(), now(), now());
  end if;
  update public.profiles set platform_role = 'admin', status = 'active', display_name = 'Admin Exemplo'
    where id = v_id;
end $$;
```

Nunca use esse e-mail nem esse snippet fora do ambiente local. Como criar o primeiro admin no ambiente hospedado ainda é `OPEN QUESTION` (M6).

**Área admin no painel.** Menu no topo com:

- **Denúncias (US-27):** fila por status (Abertas / Tratadas / Arquivadas) com categoria, contexto, data, nome e status da conta denunciada, quantas denúncias ela tem e se há evidência. O detalhe (`admin_get_report`, auditado) mostra o relato e as mensagens rotuladas **Denunciante** / **Denunciado** — quem denunciou nunca aparece. Ações: Arquivar (nota opcional), Advertir, Suspender e Banir (nota obrigatória), sempre com confirmação; Reativar conta só para conta suspensa. "Moderar fotos desta conta" abre a aba Fotos já com a conta.
- **Restaurantes (US-30):** lista, criar/editar (mesmas regras do banco: nome e bairro até 80, endereço até 200, preço 1–4, latitude e longitude juntas), ativar/desativar com confirmação (desativar cancela propostas pendentes e pedidos futuros) e editor de horários por dia (várias faixas, intervalos de 30 min, abertura antes do fechamento, sem sobreposição).
- **Acessos (US-31; antes "Operadores"):** lista com o papel (dono/gerente/funcionário), convite do **dono** por e-mail (Edge Function `invite-operator`; mensagens para `invited`/`linked` e para os erros `account_in_use`, `user_not_found` etc.) e desvincular com confirmação.
- **Fotos:** fotos de uma conta com URLs assinadas (5 min); remover exige motivo — o painel chama `admin_remove_photo` e depois apaga o arquivo no storage (M5-05).
- **Métricas (US-33):** funil por mês e D30 por coorte, só meses encerrados e até 12; contagens de 1 a 4 aparecem como `<5` (oculto) e coortes D30 ocultas como "oculto" (M5-04).
- **Painel do restaurante:** o painel de reservas com seletor de qualquer restaurante ativo (M4-11).

**Convidar operador por e-mail (US-31).** O painel admin chama a Edge Function `invite-operator` (`POST /functions/v1/invite-operator` com `{ "email", "restaurant_id" }` e o token do admin). No local, o `pnpm db:start` já serve as funções em `http://127.0.0.1:54321/functions/v1/` (para recarregar ao editar: `pnpm exec supabase functions serve`). Fluxo para testar:

1. Entre no painel como admin local (`admin@exemplo.test`, acima).
2. Convide um e-mail novo (ex.: `novo.operador@exemplo.com`) para um restaurante. Resposta `{"status":"invited"}`; o convite aparece no Mailpit (http://127.0.0.1:54324) — nenhum e-mail sai da máquina.
3. Convidar um e-mail que já tem conta só cria o vínculo (`{"status":"linked"}`). Conta já usada no app como usuário comum recebe `409 account_in_use`. Conta que não pode ser operador (admin, suspensa, banida, de menor ou excluída) recebe `409 account_not_eligible`; `403 not_allowed` fica só para quem chama sem ser admin.
4. Opcional: `OPERATOR_INVITE_REDIRECT_URL` (para onde o link do convite leva) como secret da função. A `service_role` fica só dentro da função (variável de ambiente do Supabase), nunca no painel.

**CORS das Edge Functions (`delete-account` e `invite-operator`).** O painel chama as funções pelo navegador. As origens permitidas vêm de `ALLOWED_ORIGINS` (lista separada por vírgula, ex.: `https://painel.exemplo.com,http://localhost:5173`); sem a variável, valem só `http://localhost:5173` e `http://127.0.0.1:5173`. A função ecoa a origem só quando ela está na lista (nunca `*`), responde ao preflight `OPTIONS` com 204 e envia os cabeçalhos CORS em todas as respostas, inclusive de erro. Código em `supabase/functions/_shared/cors.ts`. No hospedado: `supabase secrets set ALLOWED_ORIGINS=...` (M6).

**Erros da `delete-account` (QA20-2).** Corpo sempre `{ "error": <código> }`: `400` com `underage`, `suspended`, `banned` (pedido pelo suporte) ou `last_admin` (último admin ativo, D-15); `401` `not_authenticated`; `405` `method_not_allowed`; `500` `internal` (pode repetir: as etapas são idempotentes). Contrato e testes em `supabase/functions/delete-account/errors.ts` (`node --experimental-strip-types --test supabase/functions/delete-account/errors.test.ts`).

**Página pública de exclusão de conta (US-34, exigência da Google Play).** Fica no próprio painel, em `/excluir-conta`, e abre sem login (o roteamento é só `window.location.pathname` em `apps/web/src/App.tsx`; o Vite serve o `index.html` em qualquer caminho). Localmente: `pnpm --filter @meet-and-eat/web dev` e abra http://localhost:5173/excluir-conta (no celular da mesma rede, `pnpm --filter @meet-and-eat/web dev --host` e use o IP do computador; o e-mail com o código chega no Mailpit, http://127.0.0.1:54324). Fluxo: explica o que é apagado e o que fica guardado → e-mail → código (`signInWithOtp` com `shouldCreateUser: false`; a mensagem é sempre neutra, "Se existir uma conta com este e-mail…", para não revelar quem tem cadastro) → confirmação (digitar `EXCLUIR` + diálogo) → Edge Function `delete-account` → sai da conta → tela "Conta excluída". Conta de menor, suspensa ou banida não se autoexclui (`prepare_account_deletion` recusa; a Edge Function responde 400) e vê a mensagem do suporte. Também há link no rodapé do login do painel. Testar com um usuário do app criado no emulador ou com `admin@exemplo.test` só se puder perder a conta (o seed recria com `pnpm db:reset`). **Publicar a página na internet é do Marco 6** (precisa de hospedagem aprovada); no hospedado, `ALLOWED_ORIGINS` da `delete-account` precisa incluir a origem pública da página (ex.: `https://painel.exemplo.com`), senão o navegador bloqueia a chamada por CORS.

**Limpeza de retenção (LGPD, prazos PROPOSTA).** `private.purge_expired()` apaga eventos com mais de 13 meses, pedidos de reserva (e histórico) com data do encontro há mais de 12 meses e o arquivo de conversas de contas excluídas com mais de 90 dias (prazos em `app_config`, chaves `retention_*`). Com `pg_cron` (Supabase local e hospedado), a migration agenda o job `meet-and-eat-purge-expired` todo dia às 03:17 de Recife; confira com `select * from cron.job;`. Sem `pg_cron`, a migration segue sem agendar e a limpeza é manual: o admin chama `admin_run_purge()` (`select public.admin_run_purge();` com a sessão do admin; o painel ainda não tem botão para isso). Toda execução grava `audit_log` (`retention_purge`) com as contagens.

### Cardápio, equipe e convites no painel (Marco 8-A, painel)

O painel do restaurante tem três seções: **Pedidos**, **Cardápio** e **Equipe** (a Equipe aparece para dono, gerente e admin). O papel de quem entrou aparece no cabeçalho ("Seu papel: Dono"). Tudo é autorizado no servidor (M8A-10); o painel só esconde o que o papel não pode fazer e mostra o erro do servidor se a tela estiver desatualizada.

| Papel | Pedidos | Cardápio | Equipe |
| ----- | ------- | -------- | ------ |
| Dono | confirma/recusa | cria, edita, exclui, foto, disponibilidade | vê membros e convites, convida gerente/funcionário, revoga, remove gerente/funcionário, sai (menos o último dono) |
| Gerente | confirma/recusa | igual ao dono | vê e revoga convites (PROPOSTA, P3-4 do PR #31); sai sozinho (“Sair deste restaurante” no cabeçalho) |
| Funcionário | só vê (sem botões) | só liga/desliga "Disponível" (não em item oculto) | — (sai sozinho pelo cabeçalho) |
| Admin (aba "Painel do restaurante") | confirma/recusa | igual ao dono | vê membros e convites; o dono é convidado na aba "Acessos" |

**Cardápio já semeado.** O `supabase/seed.sql` cria categorias e itens fictícios (sem foto) para os seis restaurantes; o "Cozinha Exemplo Mar" tem um item esgotado ("Bolo de rolo demo"). Para testar:

1. `pnpm db:start` (ou `pnpm db:reset` para recriar o seed) e `pnpm --filter @meet-and-eat/web dev`.
2. Entre com `operador@exemplo.test` (dono do "Cozinha Exemplo Mar"; código no Mailpit, http://127.0.0.1:54324) → **Cardápio**.
3. Crie/edite um item: nome 1–80, descrição até 300, preço `12,50` (R$ 0,01–9.999,99; guardado em centavos), categoria e etiquetas da lista fechada. Erros aparecem no campo (`aria-invalid`) antes de enviar.
4. **Foto:** "Enviar foto" aceita JPEG/PNG/WebP de 1 KB a 5 MB. O painel redesenha a imagem num canvas (máx. 1600 px) antes do envio, o que **remove EXIF/GPS**. A orientação é aplicada antes (JPEG/PNG pelo navegador; WebP pelo próprio painel, que lê a tag Orientation, porque o Chrome não gira WebP). Se o resultado passar de 5 MB, o painel tenta de novo menor e mais comprimido (PNG vira WebP); se ainda não couber, recusa sem enviar; o arquivo vai para o bucket público `menu-photos` em `<restaurante>/<item>/<uuid>.<ext>`. Para conferir: baixe o arquivo pelo Studio local (Storage → menu-photos) e rode `exiftool arquivo.jpg` (só aparecem dados básicos da imagem, sem câmera/GPS). Use uma imagem sintética (ex.: gerada no próprio computador), nunca foto com pessoas.
5. **Moderação (somente leitura no painel):** para ver o estado "Ocultado pela moderação", oculte um item como admin no SQL Editor do Studio (`select public.admin_moderate_menu_item('<item_id>', true, 'Teste');` com a sessão do admin, ou direto: `update public.menu_items set hidden_by_admin = true, hidden_reason = 'Teste', photo_path = null where name = 'Cartola modelo';`). O dono vê o aviso com o motivo e não tem como reexibir; o funcionário não muda a disponibilidade desse item.

**Equipe e convites.**

1. Como dono (`operador@exemplo.test`) → **Equipe** → "Convidar para a equipe": e-mail fictício (ex.: `gerente.teste@exemplo.com`) e papel. A resposta é **sempre** "Convite enviado se o e-mail for válido." (não revela se o e-mail tem conta; o atraso fixo de ~2 s é proposital). O convite aparece em "Convites" como Pendente, com validade de 7 dias; "Revogar" pede confirmação.
2. O e-mail do convite chega no Mailpit. Conta nova: o link do Auth cria a conta; depois entre no painel com esse e-mail e o código do Mailpit. Conta existente: chega um código de acesso genérico (texto do e-mail fica para o M6, P3-3 do PR #31).
3. Quem entra com o e-mail convidado vê "Você tem um convite de equipe" (na tela de acesso restrito, para conta nova, ou no topo do painel, para quem já é membro de outro restaurante) → **Aceitar** cria o vínculo com o papel do convite e abre o painel. "Agora não" só esconde nesta sessão (não há recusa no servidor; o convite vence sozinho — M8A-09 item 4). Conta já usada no app como usuário comum recebe a mensagem de e-mail dedicado (`account_in_use`).
4. O aceite falha com "convite não está mais disponível" se o convite venceu, foi revogado, o restaurante foi desativado ou quem convidou deixou de ser dono ativo (migração `20261222010000_m8b_accept_recheck.sql`, P3-1 do PR #31).
5. **Último dono:** o dono que tenta "Sair" sendo o único dono ativo recebe a explicação de pedir ao admin outro dono (`last_owner`).

Para ter um gerente/funcionário local sem passar pelo e-mail, rode no SQL Editor do Studio (contas fictícias):

```sql
update public.profiles set platform_role = 'restaurant_operator', status = 'active', display_name = 'Funcionário Local'
  where id = (select id from auth.users where email = 'funcionario@exemplo.com');
insert into public.restaurant_members (restaurant_id, user_id, role)
select r.id, u.id, 'funcionario' from public.restaurants r, auth.users u
where r.name = 'Cozinha Exemplo Mar' and u.email = 'funcionario@exemplo.com';
```

(A conta precisa existir: entre uma vez pelo app ou convide pelo painel.)

### Surpresas no painel (Marco 8-C, painel)

O painel do restaurante ganhou a seção **Surpresas** (badge com o número de surpresas aguardando decisão, também no pedido de reserva correspondente). Só aparecem surpresas que o convidado já aceitou sem conflito (`restaurant_list_surprises`). O card mostra só o que a RPC devolve: "Surpresa para o titular da reserva" ou "Surpresa para o acompanhante", status, horário, prazo ("Decidir até" = horário − 3 h, PROPOSTA OQ-D18-05), tipo, item, observações moderadas e limites do convidado — **nunca nome nem id de usuário**.

| Papel | Surpresas |
| ----- | --------- |
| Dono / Gerente | aceitar (confirmação), recusar (motivo da lista fechada obrigatório + texto opcional ≤ 200), cancelar confirmada antes do horário (motivo obrigatório) |
| Funcionário | só lê (sem botões) |
| Admin (aba "Painel do restaurante" → Surpresas) | lê (cada leitura é auditada, `surprises_listed`; sem atualização automática) e **Moderar**: ocultar/reexibir observações (nota obrigatória para ocultar) e cancelar com nota. Não aceita nem recusa pelo restaurante (M8C-10) |

Denúncias com contexto **Surpresa** (aba Denúncias) têm "Ver cópia da surpresa" (leitura auditada) e "Moderar a surpresa atual".

**Receita local (dados fictícios).** O seed só cria os perfis de demonstração do M12-A (abaixo). Crie duas contas fictícias pelo app no emulador (ex.: `ana.teste@exemplo.com`, `bruno.teste@exemplo.com`) ou no Studio (Authentication → Add user) e rode no SQL Editor do Studio:

```sql
-- 1) perfis ativos + match + reserva confirmada no "Cozinha Exemplo Mar" daqui a 2 dias (tudo fictício)
update public.profiles set status = 'active', display_name = 'Pessoa Teste'
  where id in (select id from auth.users where email in ('ana.teste@exemplo.com', 'bruno.teste@exemplo.com'));
with u as (
  select (select id from auth.users where email = 'ana.teste@exemplo.com') a,
         (select id from auth.users where email = 'bruno.teste@exemplo.com') b
)
insert into public.matches (user_a, user_b) select least(a, b), greatest(a, b) from u on conflict do nothing;
insert into public.reservation_requests (match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select m.id, (select id from auth.users where email = 'ana.teste@exemplo.com'), r.id, now() + interval '48 hours', 'Ana', 'confirmed'
from public.matches m, public.restaurants r
where r.name = 'Cozinha Exemplo Mar'
  and (select id from auth.users where email = 'ana.teste@exemplo.com') in (m.user_a, m.user_b)
  and (select id from auth.users where email = 'bruno.teste@exemplo.com') in (m.user_a, m.user_b);
-- 2) surpresa de Bruno para Ana (titular), já aceita por ela, aguardando o restaurante
insert into public.surprises (reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, creator_note, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, invitee_limits, invitee_note)
select rr.id, rr.restaurant_id, rr.starts_at, (select id from auth.users where email = 'bruno.teste@exemplo.com'), rr.proposer_id, true,
  'aniversario', 'Vela no bolo, por favor', 'aguardando_restaurante', now() + interval '1 hour', now(), now(),
  '{sem_alcool,nada_em_publico}', 'Prefiro discreto'
from public.reservation_requests rr
where rr.contact_first_name = 'Ana' and rr.status = 'confirmed' order by rr.created_at desc limit 1;
```

(O caminho completo pelo app também funciona: Bruno cria a surpresa no encontro confirmado e Ana aceita — `feat/m8-app-surpresa`.) Depois:

1. `pnpm --filter @meet-and-eat/web dev`, entre com `operador@exemplo.test` (dono) → badge **Surpresas 1** → card "Surpresa para o titular da reserva" sem nomes.
2. **Recusar** sem motivo → aviso no campo; escolha "Sem estrutura no horário" e envie. Texto com `@`, link ou telefone volta com o erro de contato (`note_not_allowed`) e o diálogo segue aberto. Ou **Aceitar** → confirmada → "Cancelar surpresa" (motivo obrigatório).
3. Funcionário (receita da seção acima) → Surpresas sem botões.
4. `admin@exemplo.test` → Painel do restaurante → Surpresas → **Moderar** → ocultar a observação (nota obrigatória); o dono deixa de ver o texto. Confira a auditoria: `select action, entity_id from public.audit_log where action in ('surprises_listed', 'surprise_viewed', 'surprise_note_hidden') order by created_at desc;`.

**Testes.** Painel: `pnpm --filter @meet-and-eat/web test` (inclui `SurpriseBoard`, `SurpriseModeration`, `surprise-view` e a integração em `RestaurantPanel.test.tsx`). Banco: `pnpm db:test` (arquivo `12_m8c_panel_followups.test.sql`). Sem a CLI do Supabase, um Postgres 16 com o stub mínimo de `auth`/`storage` + shim do pgTAP roda as migrations e os testes em ordem (receita usada pelos agentes: `pg_ctl … start`, aplicar `supabase/migrations/*.sql` em ordem, rodar cada `supabase/tests/database/*.sql` sem a linha `create extension pgtap`, `pg_ctl … stop`).

### Moderação de conteúdo no painel (Marco 9, painel admin)

Aba **Moderação** da área admin (só admin: o `App.tsx` só abre a área admin para `platform_role = 'admin'` ativo e cada RPC chama `private.require_admin()`; outra conta recebe `not_allowed`). Mostra só o que as RPCs devolvem (sem nome da conta — o identificador aparece abreviado, completo no `title`):

- **Conteúdo pendente** (`admin_list_review_queue`, leitura auditada `review_queue_viewed`): resposta do perfil, profissão, bio, comentário da curtida e resposta do jogo. **Liberar** (nota opcional) = `admin_moderate_content(kind, id, false)`; **Ocultar** (nota obrigatória) = `admin_moderate_content(kind, id, true, nota)`; a resposta do jogo envia `p_author`. 20 por página.
- **Contas em revisão** (M9A1-03): última ocultação, "Revisão até", dias restantes e **Liberar** (`admin_clear_review`, nota opcional; o que já está pendente continua na fila).
- **Ver conta** (`admin_get_profile_content`, auditado): conteúdo **atual** (bio, profissão, respostas em texto, comentários enviados) com Ocultar/Liberar. Áudio ADIADO (D-23): não aparece.
- **Denúncias:** o detalhe mostra a **cópia do perfil** (contexto `card`) e a **cópia do jogo** (resposta não revelada do denunciado não é copiada) e o link **"Moderar conteúdo desta conta"**, que abre a aba Moderação já na conta. `OPEN QUESTION`: a cópia do jogo não traz o id do jogo, então ocultar o jogo inteiro (`'jogo'`) não tem botão no painel.

**Receita local (dados fictícios).** Com uma conta de teste do app (ex.: `ana.teste@exemplo.com`, receita das Surpresas acima), rode no SQL Editor do Studio local:

```sql
-- põe a conta em revisão e edita a bio: a bio nasce oculta e entra na fila como pendente
insert into private.moderation_review (profile_id, last_hide_at, review_until)
select id, now(), now() + interval '30 days' from auth.users where email = 'ana.teste@exemplo.com'
on conflict (profile_id) do update set last_hide_at = now(), review_until = now() + interval '30 days',
  cleared_at = null, cleared_by = null;
update public.profiles set bio = 'Bio fictícia para moderação ' || now()::text
  where id = (select id from auth.users where email = 'ana.teste@exemplo.com');
```

1. `pnpm --filter @meet-and-eat/web dev`, entre com `admin@exemplo.test` → **Moderação**: a bio aparece em "Conteúdo pendente" e a conta em "Contas em revisão" (30 dias).
2. **Ocultar** sem nota → aviso no campo; com nota → "Conteúdo ocultado.". Ou **Liberar** → sai da fila. Repetir a ação no mesmo item (outra aba) → `content_unavailable` com texto neutro, diálogo aberto.
3. **Liberar** a conta em revisão → "Revisão encerrada"; nova edição da bio já não nasce oculta (a menos que o texto seja igual a um já ocultado).
4. Teclado: Tab percorre os botões, Enter abre o diálogo (foco na nota), Esc fecha e devolve o foco.
5. Auditoria: `select action, entity, entity_id from public.audit_log where action in ('review_queue_viewed', 'profile_content_viewed', 'content_hidden', 'content_unhidden', 'review_cleared') order by created_at desc;`.

**Testes.** `pnpm --filter @meet-and-eat/web test` (`ModerationTab.test.tsx`, `moderation-view.test.ts`, `ReportsTab.test.tsx`, `AdminPanel.test.tsx`); o banco já tem pgTAP das RPCs (M9-A1/M9-A2).

## Perfis de demonstração e marca (M12-A)

O `supabase/seed.sql` cria, **só no banco local**, seis pessoas fictícias já com onboarding completo — `demo.marina@exemplo.test`, `demo.rafael@exemplo.test`, `demo.julia@exemplo.test`, `demo.thiago@exemplo.test`, `demo.bianca@exemplo.test` e `demo.caio@exemplo.test` (domínio reservado `.test`, RFC 6761; sem senha; entre pelo app com o código de 6 dígitos do Mailpit, http://127.0.0.1:54324). Elas têm nome, idade, bairro, descrição, cozinhas, estilo de saída, agenda, profissão e duas respostas; **não têm foto** — o app mostra o prato ilustrado da marca. Nunca use foto de pessoa real em dados de teste ou demonstração.

Contas que você criou à mão no emulador (ex.: nome "H", descrição "perfil de teste") continuam com o que foi digitado. Para deixá-las apresentáveis sem mudar o e-mail de login, rode no SQL Editor do Studio local (troque o e-mail; dados fictícios):

```sql
update public.profiles
  set display_name = 'Helena', bio = 'Fã de tapioca na praia e de jantar sem pressa. Topo descobrir um restaurante novo por semana.'
  where id = (select id from auth.users where email = 'ana.teste@exemplo.com');
update public.profiles set bio_hidden_at = null
  where id = (select id from auth.users where email = 'ana.teste@exemplo.com');
```

**Marca no app.** Cores, tipos, espaços e raios vêm de `docs/BRAND/tokens.json` (espelhados em `apps/mobile/src/ui/theme.ts`; o teste `brand.test.tsx` falha se divergirem). **Todos os ativos da marca saem de uma fonte só: o SVG do símbolo** (`docs/BRAND/meet-and-eat-simbolo.svg`). O script compõe o ícone do app (fundo em degradê `superficie-2` → `carvao`, dos tokens, com o símbolo no centro) e gera as variantes; nenhum outro arquivo é desenhado à mão:

```bash
node scripts/brand-assets.mjs                                  # regenera tudo a partir do símbolo
node scripts/brand-assets.mjs --symbol caminho/novo-simbolo.svg  # testar outro símbolo (grava no repositório)
node scripts/brand-assets.mjs --symbol novo.svg --out /tmp/x     # testar sem tocar no repositório
node scripts/brand-assets.mjs --check                          # falha se algum ativo não bater com o símbolo
```

Saídas: `apps/mobile/assets/{icon,favicon,android-icon-foreground,android-icon-background,android-icon-monochrome,splash-icon}.png`, `apps/mobile/src/ui/brand-symbol.generated.ts` (o `<BrandSymbol />` desenha este) e, em `docs/BRAND/`, `meet-and-eat-icone-app.svg` e `meet-and-eat-simbolo-claro.svg` (cores do tema Dia). Os gerados trazem o cabeçalho "GERADO por scripts/brand-assets.mjs"; não edite à mão. O `brand.test.tsx` roda o `--check` e troca o símbolo por um de outra cor para confirmar que todo ativo derivado muda (a única exceção é a camada de fundo do adaptive icon, que é só o degradê). Para trocar o logo: substitua `meet-and-eat-simbolo.svg` (com `viewBox`, cores da paleta), rode o script e confira os PNGs. Ícone e splash mudam só num novo build (dev build/EAS); no Expo Go aparecem os do Expo Go.

## Verificações (as mesmas do CI)

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
pnpm db:test          # testes de RLS do banco (precisa do Supabase local rodando)
```

## Observações

- Login por código: no Supabase hospedado, o template de e-mail precisa conter `{{ .Token }}` para enviar o código de 6 dígitos (configurar no M6, junto com o SMTP próprio — ver COST-ESTIMATE).
- O app Android de teste pode ser instalado no celular sem conta Google Play (APK de desenvolvimento). A conta só é necessária para publicar (D-07).
