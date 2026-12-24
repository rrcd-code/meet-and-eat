# Marco 11 — plano (PENDENTE DE APROVAÇÃO)

Data: 2026-12-23. Autor: Arquiteto (agente). Base: **D-25 (CONFIRMADO)** **D-26**, **D-28** e **D-29** (CONFIRMADOS, 2026-12-23: respostas do dono às OQ-M11-02..04, 06..12) e **D-27** (pedido do jogo na conversa). Foco da D-25 = (1) notificações push, (2) perfil completo do candidato, (3) testes no aparelho com TalkBack, (4) preparar a publicação paga. **Só documento:** nenhum código, migração, conta, gasto ou publicação. O escopo do marco ainda precisa do "aprovado" explícito do dono (seção 7); a D-26 fecha só as escolhas listadas.

Legenda: **CONFIRMADO** (decisão do dono ou fato conferido) · **PROPOSTA** (recomendação do agente) · **HIPÓTESE** (a conferir) · **PENDENTE DE APROVAÇÃO** (precisa de "sim" do dono) · **OPEN QUESTION** (o dono decide).

Fatos externos conferidos em 2026-12-23 (reconferir antes de contratar):

- Expo Go, a partir do SDK 53, **não tem** push; para testar é preciso um *development build* ([Expo, FAQ de push](https://docs.expo.dev/push-notifications/faq/)). O app está no SDK 58 (`apps/mobile/package.json`).
- Enviar pelo serviço de push da Expo não custa nada; o limite é de 600 notificações/s por projeto ([Expo, FAQ de push](https://docs.expo.dev/push-notifications/faq/)).
- Passos das credenciais FCM V1: chave privada da conta de serviço (não versionar), `google-services.json` em `android.googleServicesFile` ([Expo, credenciais FCM V1](https://docs.expo.dev/push-notifications/fcm-credentials/)).
- FCM não tem custo no plano Spark, que não pede cartão ([Firebase, preços](https://firebase.google.com/pricing)).
- Plano gratuito do EAS: até 15 builds Android por mês, fila de baixa prioridade, limite de 45 min por build ([Expo, preços](https://expo.dev/pricing); [Expo, planos](https://docs.expo.dev/billing/plans/)).
- Supabase Pro: a partir de US$ 25/mês. No plano gratuito, o projeto é pausado após 1 semana sem uso e não tem backup automático ([Supabase, preços](https://supabase.com/pricing)).
- Google Play: taxa de registro de US$ 25, paga uma vez. Contas pessoais têm requisitos de teste antes de publicar ([Google Play Console Help](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en)).

---

## 1. Notificações push (Android)

### 1.1 Estado atual (CONFIRMADO)

- ADR-006 aprovado: push por Expo Notifications + FCM, disparado no servidor, **sem o texto da mensagem**. O projeto Firebase é uma conta externa e precisa de aprovação.
- Sem push hoje: US-14 ("ambos notificados"), US-21/22 (reserva) e US-51 (avisos da surpresa, "só no app") ficam só dentro do app.
- D-17 adotou "só libs do Expo Go" como **PROPOSTA revisável** (usuário ausente). O push não funciona no Expo Go e exige um *development build* (seção 1.4). **D-26 (CONFIRMADO): o dono aceitou rever esse padrão só para o push**, com um dev build numa conta Expo gratuita.
- `google-services.json` já está no `.gitignore`.

### 1.2 Arquitetura — duas alternativas (PROPOSTA)

| | A. Serviço de push da Expo | B. FCM HTTP v1 direto da Edge Function |
| - | - | - |
| Token no app | `getExpoPushTokenAsync` | `getDevicePushTokenAsync` (token FCM nativo) |
| Onde fica a chave FCM | Nas credenciais do projeto na Expo (expo.dev) | Só nos secrets do Supabase (`FCM_SERVICE_ACCOUNT`) |
| Terceiros que veem o envio | Expo + Google | Só Google |
| Complexidade | Menor (POST simples, recibos de entrega) | Maior (assinar JWT OAuth2 no Deno, tratar `UNREGISTERED`) |
| Custo | US$ 0 | US$ 0 |
| iOS depois (D-01) | Mesmo código | Pede APNs à parte (ou FCM para iOS) |

**D-32 (CONFIRMADO, 2026-12-23): B — direto pelo FCM.** Recomendação original (PROPOSTA): B. A chave fica só nos secrets do Supabase, há um operador de dados a menos para a política (L-26) e o conteúdo, que já é mínimo, não passa pela Expo. A alternativa A é o plano reserva se a assinatura OAuth na Edge Function der problema. ~~OQ-M11-01~~ respondida. **Implementado no M11-P1** (desenho final: DECISION-LOG M11P1-01..08; difere deste rascunho em: fila em `private.push_outbox`, chamada pelo pg_cron a cada minuto sem webhook por insert, `ttl` e `tag` no payload, 10 avisos/h por pessoa).

Desenho (PROPOSTA, vale para A e B):

1. **`push_tokens`** (`profile_id`, `token`, `platform = 'android'`, `created_at`, `last_seen_at`). RLS: a pessoa insere e apaga só os próprios tokens e não faz `select` em tokens alheios. Gravação pela RPC `register_push_token(token)`, idempotente, com no máximo 5 aparelhos por pessoa. `on delete cascade` no perfil (a exclusão da conta apaga os tokens). Sair da conta apaga o token do aparelho. Token não renovado em 60 dias é apagado pela `private.purge_expired`.
2. **`notification_prefs`** (uma linha por pessoa): liga/desliga por categoria (**D-26: todas ligadas por padrão**), `lock_screen_detail` (**D-26: `nenhum`**; a opção `tipo` é **PROPOSTA** do agente, GK52-3, e vai à aprovação no §7) e horário de silêncio (**D-32: opcional, 22h–8h Recife, desligado por padrão**; os avisos da noite ficam adiados até 8h, M11P1-04). Só a própria pessoa lê e muda.
3. **`notification_outbox`** (`id`, `recipient`, `kind`, `ref` opaco, `created_at`, `sent_at`, `attempts`), **sem texto, nome ou conteúdo**. Gatilhos `after insert` nos eventos reais (match, mensagem, curtida com comentário, jogo, reserva, surpresa) só inserem uma linha. Nenhuma linha é criada se houver bloqueio ou match desfeito, se a conta estiver suspensa ou banida, ou se a pessoa desligou aquela categoria.
4. **Edge Function `push-dispatch`**: chamada pelo Database Webhook (pg_net) no insert, mais uma varredura `pg_cron` a cada minuto para novas tentativas. Ela confere de novo a elegibilidade no momento do envio, agrupa por match (no máximo 1 aviso de mensagem por match a cada 5 min enquanto houver não lidas, `collapse_key`/`tag` por match), monta o texto **no servidor** a partir de modelos fixos, envia, apaga o token em `UNREGISTERED` e marca `sent_at`. As linhas enviadas são apagadas em 7 dias.
5. **Payload**: `notification` com título e corpo genéricos; `data` só com `{ "route": "/matches" }` ou `"/plans"`. Nada de id de pessoa, mensagem, restaurante ou surpresa.
6. **Canais Android** (um por categoria: Conversas, Matches e curtidas, Encontros), para a pessoa silenciar cada um nas configurações do sistema. `lockscreenVisibility = PRIVATE` **com uma versão pública da notificação** (`publicVersion`) cujo texto é "Novidade no Meet & Eat": sem ela, o Android mostra só "conteúdo oculto" (GK52-3; definir no M11-P2).
7. **Permissão**: Android 13+ pede `POST_NOTIFICATIONS` em tempo de execução. O app só pede depois de uma tela própria ("Quer receber avisos?"), nunca na abertura, e funciona igual com a resposta "não".

Textos padrão (PROPOSTA, sem nome e sem conteúdo):

| Evento | Com `lock_screen_detail = nenhum` (padrão) | Com `tipo` |
| - | - | - |
| Qualquer um | "Novidade no Meet & Eat" (D-26) | — |
| Match | idem | "Você tem um novo match" |
| Mensagem | idem | "Você tem uma nova mensagem" |
| Curtida com comentário | idem | "Alguém comentou no seu perfil" |
| Jogo (pergunta nova ou revelação) | idem | "Há uma novidade no jogo de perguntas" (M11P1-07) |
| Reserva (confirmada/recusada/cancelada) | idem | "Seu encontro teve uma atualização" |
| Surpresa | idem | "Seu encontro teve uma atualização" (para o convidado, o mesmo texto de qualquer mudança do encontro; nunca revela a surpresa, D-20) |

### 1.3 Credenciais: o que o usuário faz (PENDENTE DE APROVAÇÃO; grátis, conta externa)

Só depois do "aprovado" do marco (OQ-M11-01 respondida na D-32; OQ-M11-02 na D-26). O agente **nunca** recebe nem grava a chave.

1. Entre em https://console.firebase.google.com com a conta Google do projeto e clique em **Criar projeto** (nome: `meet-and-eat`). Desligue o Google Analytics, porque não precisamos dele (minimização). O plano fica Spark, sem cartão.
2. No projeto, clique em **Adicionar app → Android**. O nome do pacote precisa ser igual ao `android.package` do `apps/mobile/app.json`. Baixe o `google-services.json`.
3. **Não** coloque o arquivo no repositório (já está no `.gitignore`). Envie-o como variável de ambiente do tipo arquivo no EAS (expo.dev → projeto → Environment variables → `GOOGLE_SERVICES_JSON`, tipo *file*, ambientes development/preview/production). O agente troca o `app.json` por um `app.config.ts` que lê essa variável (PROPOSTA). Para build local, o arquivo fica só na sua máquina, fora do Git.
4. Em Configurações do projeto → **Contas de serviço**, clique em **Gerar nova chave privada**. Esse JSON **é segredo**.
   - **D-32 (alternativa B):** no seu terminal, no projeto hospedado (que ainda não existe; ver 4.2), rode `supabase secrets set FCM_SERVICE_ACCOUNT="$(cat chave.json)"` e apague o arquivo local. No Supabase local, o `supabase/functions/.env` (já ignorado pelo Git) precisa do JSON **em uma linha só**: rode `echo "FCM_SERVICE_ACCOUNT='$(jq -c . chave.json)'" >> supabase/functions/.env` (JSON compacto entre aspas simples) ou use base64 (`echo "FCM_SERVICE_ACCOUNT=$(base64 -w0 chave.json)" >> supabase/functions/.env`); a função aceita os dois formatos. O arquivo baixado tem várias linhas e, colado como está, quebra o `.env`. **Não** envie a chave para a Expo.
   - Crie também o segredo do agendador (texto aleatório, 32+ caracteres; ex.: `openssl rand -hex 32`): `supabase secrets set PUSH_DISPATCH_SECRET=<o texto>`.
   - No SQL Editor do projeto hospedado (o Vault guarda criptografado; nunca no Git): `select vault.create_secret('https://<ref-do-projeto>.supabase.co/functions/v1/push-dispatch', 'push_dispatch_url');` e `select vault.create_secret('<o mesmo texto>', 'push_dispatch_secret');`. Sem esses dois, o agendador não chama a função e a fila só espera (descartada após 24 h).
   - Publique a função: `supabase functions deploy push-dispatch` (o `config.jsonc` já desliga o `verify_jwt` dela; ela confere o segredo acima).
   - Para trocar a chave (rotação): gere uma nova chave no Firebase, rode o `secrets set` de novo e apague a antiga no console. Para desligar tudo: apague o segredo `push_dispatch_url` do Vault.
   - **Atenção (GK57-3):** o cabeçalho `x-push-dispatch-secret` fica guardado na tabela `net.http_request_queue` (pg_net) até a chamada ser processada. Essa tabela não sai pela API, mas, se o banco (backup, dump ou acesso direto) for exposto, troque o `PUSH_DISPATCH_SECRET` nos secrets **e** no Vault (`vault.update_secret`).
5. Crie a **conta Expo gratuita** (https://expo.dev/signup; D-26) e rode `eas login` + `eas init` no seu terminal. O id do projeto não é segredo, mas os tokens de acesso são.
6. Confirme ao agente só "feito" e o nome do pacote. Nunca cole chave ou JSON no chat.

### 1.4 Expo Go × development build (CONFIRMADO + PROPOSTA)

- **Expo Go (SDK 58):** o app continua rodando, mas sem registro de token e sem receber push. O código de push fica protegido (`Constants.executionEnvironment === 'storeClient'` → desliga e mostra "Avisos indisponíveis nesta versão de teste"). Os testes do resto do app seguem no Expo Go.
- **Development build:** perfil `development` do `eas.json`, que já existe. **D-26 (CONFIRMADO): EAS Build no plano gratuito** (até 15 builds Android/mês, fila lenta), numa conta Expo gratuita criada pelo usuário. O build local (`npx expo run:android`) fica só como plano reserva.
- Instalar o APK de desenvolvimento no celular é um passo do usuário. Depois, o QA e o TalkBack do push rodam nesse APK.

### 1.5 Custos (CONFIRMADO para as fontes acima)

Firebase/FCM US$ 0. EAS no plano gratuito US$ 0 (ou build local). Push pela Expo US$ 0. Edge Function e pg_net dentro do plano do Supabase, mas o envio real só acontece com um projeto hospedado (seção 4). **Total do push: US$ 0**, mais o tempo do usuário para criar as contas.

### 1.6 Riscos

| Risco | Mitigação (PROPOSTA) |
| - | - |
| Vazar match/conversa na tela bloqueada (encontro, exposição social) | Padrão `nenhum`, canal `PRIVATE`, sem nomes, preferência da pessoa |
| Push revelar que alguém bloqueou ou desfez o match | Elegibilidade conferida no envio; nada é enviado após bloqueio; o texto é o mesmo para todos os eventos |
| Spam de avisos | Agrupamento por match, um limite por janela, horário de silêncio |
| Chave FCM vazada | Só nos secrets (Supabase ou Expo), nunca no Git; rotação documentada no runbook |
| Token de outra conta no mesmo aparelho | `register_push_token` move o token para a conta atual; o logout apaga |
| Sair do Expo Go quebra o fluxo de teste (D-17) | Proteção no Expo Go; dev build só para push |
| Política e segurança de dados desatualizadas (L-26) | Atualizar a política e a declaração da Google Play **no mesmo PR** do app (regra D-21 §6) |
| Sem banco hospedado, o push real não sai | Testes locais com FCM simulado; o envio real é gate da seção 4 |

### 1.7 Histórias e critérios de aceite (PROPOSTA; US-77 em diante, depois das US-72..76 do M10)

- **US-77 Ativar avisos.** Dado o primeiro match ou a tela de Configurações, quando a pessoa toca "Ativar avisos", então aparece a explicação, depois o pedido do sistema. Com "não", nada muda no app e o pedido não reaparece sozinho. O token só é gravado com a permissão concedida. No Expo Go, aparece a mensagem de indisponível.
- **US-78 Receber aviso sem conteúdo.** Dado um evento elegível, então: (a) o texto é exatamente o da tabela 1.2 para cada `kind` × `lock_screen_detail` (teste Deno da `push-dispatch` com tabela de casos); (b) o JSON enviado ao FCM só tem as chaves `notification.title`, `notification.body`, `android.collapse_key`, `android.notification.channel_id` e `data.route`, e nenhum valor contém nome, texto da mensagem ou UUID (teste Deno com lista de chaves permitidas e regex de UUID); (c) tocar abre `data.route` só depois de a sessão ser validada (Jest com sessão ausente → tela de login). Latência: meta de até 2 min do insert ao envio, medida no projeto hospedado pelos `created_at`/`sent_at` da outbox (HIPÓTESE; não bloqueia o merge).
- **US-79 Preferências.** A pessoa liga e desliga cada categoria e o detalhe da tela bloqueada. A mudança vale no próximo envio (pgTAP). Padrão (D-26): todas as categorias ligadas e `lock_screen_detail = nenhum` (pgTAP da linha criada no primeiro acesso).
- **US-80 Nunca avisar indevidamente.** Bloqueio, match desfeito, conta suspensa/banida/excluída ou categoria desligada → nenhuma linha na outbox (pgTAP). Token inválido → apagado. Exclusão da conta → tokens apagados.
- **US-81 Sem excesso.** 10 mensagens em 1 min no mesmo match geram no máximo 1 aviso (teste da função com relógio simulado).
- **US-82 Transparência.** A política, a segurança de dados (Google Play) e o checklist L-26 são atualizados no mesmo PR, citando o Google/Firebase como operador.
- **Critério do M11-P2 (GK57-5):** o app chama `register_push_token` a cada abertura e a cada troca de token (mantém `last_seen_at`, base da janela de 1 h da troca de dono e da expiração de 60 dias) e `unregister_push_token` **antes** do `signOut`.

### 1.8 OPEN QUESTIONS do push

- ~~OQ-M11-01~~ **Respondida (D-32):** direto pelo FCM HTTP v1 (B).
- ~~OQ-M11-02~~ **Respondida (D-26):** sim, com um dev build.
- ~~OQ-M11-03~~ **Respondida (D-26):** todos os eventos ligados por padrão; a pessoa desliga cada um.
- ~~OQ-M11-04~~ **Respondida (D-26):** só "Novidade no Meet & Eat" por padrão.
- ~~OQ-M11-05~~ **Respondida (D-32):** opcional, 22h–8h (Recife), desligado por padrão.
- ~~OQ-M11-06~~ **Respondida (D-26):** conta Expo gratuita (EAS), criada pelo usuário.

---

## 2. Perfil completo do candidato (GK26-1a)

### 2.1 Estado atual (CONFIRMADO)

O `get_discovery_feed` e o `get_profile_card` (M9-A1) mostram intenção, detalhes com visibilidade por campo, respostas, fotos e os 3 motivos do score. Cozinhas, estilos de saída, faixa de preço, disponibilidade e favoritos (`food_profiles`, `availability`, `favorite_restaurants`) só são lidos pelo dono ("select own"). Esses dados foram coletados **para calcular a compatibilidade**, não para exibição: mostrá-los é uma finalidade nova (LGPD art. 6º I/VI, transparência).

### 2.2 Campos (PROPOSTA, minimização)

| Dado | Mostrar? | Forma |
| - | - | - |
| Cozinhas favoritas | Sim, se "Mostrar no perfil" | Lista completa, destacando as em comum |
| Estilos de saída | Sim, se "Mostrar no perfil" | Lista completa, destacando os em comum |
| Faixa de preço | **D-26: pode aparecer, desligada até a pessoa ligar** | "$"–"$$$$" (risco de discriminação socioeconômica) |
| Disponibilidade | **Só o que é em comum**, nunca a agenda inteira | "Vocês dois costumam ter: sáb. à noite" |
| Restaurantes favoritos | **D-26: só depois do match**, e só os em comum | Rotina e localização → risco de perseguição |
| Restrições alimentares | **Nunca** (OQ-06b) | — |
| Gênero e "quero conhecer" | **Nunca** como rótulo (OQ-06) | — |
| Distância | Igual a hoje (km arredondado, proteção contra trilateração) | — |

Restaurantes nunca recebem nenhum desses dados (US-23, US-60).

### 2.3 Desenho da RPC (PROPOSTA)

- Novo bloco `food` (implementado em `private.profile_food_block(p_owner, p_viewer)`, DECISION-LOG M11C1-01), devolvido por `get_profile_card` e `get_discovery_feed`. Sem nova RPC pública, sem nova superfície e com o mesmo `can_view_profile`.
- `security definer`, `search_path = ''`, `stable`. Se não puder ver, o erro é o neutro `profile_unavailable`, igual ao de hoje.
- Visibilidade por campo em `profile_food_visibility.visible_fields` (lista do que aparece; sem linha = tudo oculto; M11C1-01), com as chaves `cuisines`, `outing_styles`, `price_range`, `common_slots` e `common_favorites` (M11C1-02). Só o "em comum" é calculado no servidor (interseção). O app nunca recebe a lista bruta do outro.
- Favoritos em comum: só quando há match ativo, só restaurantes ativos, no máximo 3.
- A pré-visualização do próprio perfil usa o mesmo card. Testes pgTAP: matriz quem vê × campo × visibilidade × bloqueio/amizade, e nenhuma agenda bruta ou favorito antes do match.
- **M11-B (D34-06, PROPOSTA):** `get_profile_card` também devolve `bio` ("Sobre mim") com o filtro do Descobrir (`bio_hidden_at is null`); em análise ou oculta = `null`, igual a sem descrição. Bloqueio nos dois sentidos dá `profile_unavailable` mesmo com match ainda ativo (defesa em profundidade). A bio não entra em `profile_public_card` (o feed já tem a coluna `bio`).

### 2.4 Privacidade e LGPD (pontos de revisão)

1. Finalidade nova (exibição): aviso na tela e atualização da política (novo L-40) antes do merge do M11-C2 e antes de qualquer implantação hospedada do M11-C1 (trava de implantação do §5).
2. Consentimento e controle: "Mostrar no perfil" por campo. Para as contas que já existem, os campos novos começam **ocultos** (D-26, opt-in). **D-28 (CONFIRMADO):** nas contas novas, cozinhas e estilos começam visíveis, com aviso no cadastro de que dá para ocultar depois; **D-29 (CONFIRMADO):** a agenda em comum e os favoritos em comum (estes só após o match) também começam visíveis nas contas novas, com o mesmo aviso. O preço começa desligado (D-26). Revogar vale na próxima leitura.
3. A faixa de preço e os favoritos permitem inferir renda e rotina; ver a tabela 2.2.
4. A exportação de dados (UX3-OQ-03) e o inventário LGPD (Z-06) ganham os campos novos.
5. A cópia do perfil na denúncia `card` passa a incluir o bloco `food` visível na hora (evidência), com a mesma retenção.

### 2.5 Riscos de abuso

Raspagem e enumeração de perfis: limite do feed (já existe) e card só para quem `can_view_profile`. Perseguição em restaurante: favoritos só depois do match e só os em comum. Discriminação: preço desligado por padrão. Inferência de agenda: só a interseção, por período, sem horário exato.

### 2.6 Critérios de aceite (PROPOSTA)

- **US-83:** o card mostra cozinhas e estilos visíveis, com os em comum destacados. Verificação: pgTAP confere o `common` calculado no servidor; o Jest confere que cada item em comum tem `accessibilityLabel` terminando em ", em comum" e os outros não; a sessão de aparelho T-20 confere a leitura no TalkBack.
- **US-84:** a disponibilidade mostra só a interseção. Sem interseção, aparece "Sem horário em comum ainda".
- **US-85:** favoritos em comum aparecem só com match ativo. Bloqueio ou match desfeito → somem (pgTAP).
- **US-86:** cada campo tem "Mostrar no perfil". Desligar → some no próximo carregamento do outro (pgTAP + Jest).
- **US-87:** nenhum dado novo chega a restaurante ou operador (pgTAP com papel de operador).

### 2.8 Ajustes do perfil pedidos pelo dono (D-34, PR M11-U1)

**Pedido do dono (2026-12-23 20:37, CONFIRMADO; texto literal na DECISIONS-M0 D-34):** intenção e estilo de vida fixos abaixo do nome e da idade; descrição pessoal de até 500 caracteres logo depois; o número de curtidas do dia vira métrica interna, fora da tela; "Sobre você" e "Mais sobre você" juntos; fotos passando para o lado.

Desenho (PROPOSTA, DECISION-LOG D34-01..06; só app, sem migração):

- Perfil detalhado (Descobrir e pré-visualização): fotos em carrossel horizontal → nome e idade → **Intenção e estilo de vida** → **Sobre mim** (`bio`; vazia ou em análise não aparece) → por que combinam → bloco food → respostas.
- Descrição: até 500 caracteres com contador, no passo opcional do cadastro e na tela "Sobre você". O servidor já normaliza, recusa contatos e manda para revisão.
- Curtidas: nenhum contador. No limite aparece só "Você chegou ao limite de curtidas por hoje. Volte amanhã. Passar continua liberado." O limite de 25/dia segue no servidor.
- Uma tela "Sobre você" (`/edit/about`) com todos os campos das duas. `/edit/details` redireciona para ela.
- Carrossel: "Foto N de T", pontos como botões para o TalkBack, sem animação com "Remover animações". Entra na sessão de aparelho (T-22).
- OPEN QUESTION D34-06: o card do match (`get_profile_card`) não traz a bio. Se o perfil completo for aberto depois do match, precisa de um PR de banco.

### 2.7 OPEN QUESTIONS do perfil

- ~~OQ-M11-07~~ **Respondida (D-26):** mostrar, desligada até a pessoa ligar.
- ~~OQ-M11-08~~ **Respondida (D-26):** contas antigas começam ocultas.
- ~~OQ-M11-09~~ **Respondida (D-26):** só depois do match.
- ~~OQ-M11-10~~ **Respondida (D-28):** contas novas com cozinhas e estilos visíveis e aviso no cadastro.
- ~~OQ-M11-12~~ **Respondida (D-29):** em contas novas, a agenda em comum e os favoritos em comum também começam visíveis (favoritos só após o match), com o mesmo aviso do cadastro.
- ~~OQ-M11-13~~ **Respondida (D-30):** "Sim, esconder também": com cozinhas ou horários ocultos, os motivos do score correspondentes ("Vocês dois curtem…", "Ambos livres…") também somem para quem vê. Servidor, no PR M11-C3.
- ~~OQ-M11-14~~ **Respondida (D-33, substitui a D-31):** "Só depois do match". A primeira resposta (D-31, "pode aparecer antes") partiu da premissa errada de que o motivo não revela qual restaurante. Quem vê pode favoritar um por vez e reler o feed (GK56-1). Agora o feed não usa favoritos, nem no motivo nem no score (M11-C3; a retirada do bônus do score, M11C3-04, está coberta pela D-33, porque a opção escolhida "fecha a brecha por completo", [comentário do orquestrador](https://github.com/rrcd-code/meet-and-eat/pull/56#issuecomment-8011748586)).
- OPEN QUESTION **OQ-M11-15:** o score do Descobrir ainda usa cozinhas, estilos, preço e agenda ocultos pelo candidato (M11C3-02). Quem vê pode trocar os próprios gostos, reler o feed e comparar o número para adivinhar um campo oculto. Opções: manter (risco aceito); limitar trocas de gostos por dia; tirar do score os campos ocultos (muda a ordem do feed para todos); não mostrar o número do score.

---

## 3. Testes no aparelho com TalkBack (sem custo)

Feitos com você e o celular espelhado na tela (o agente vê as capturas, você toca). Expo Go + `npx expo start` + Supabase local com **contas sintéticas** (regra 9). As capturas não podem ter dados reais.

Preparação: Expo Go atualizado; TalkBack (Configurações → Acessibilidade); Opções do desenvolvedor → "Remover animações"; Fonte 200%; tela de ≤ 360 dp, ou o tamanho de exibição no máximo.

| # | Verificar | Origem |
| - | - | - |
| T-01 | App abre no Expo Go SDK 58 sem erro de worklets | GK26-3 |
| T-02 | Gesto de curtir/passar e o botão alternativo | GK26-3 |
| T-03 | TalkBack no Descobrir: card, motivos, ações | GK26-3, PR #43 |
| T-04 | "Remover animações" respeitado; háptico; confete em tela ≤ 360 dp | GK26-3, GK25-1 |
| T-05 | Teclado não dobra o espaço (Android) | GK29-2, PR #29 |
| T-06 | Foto nova entra no primeiro lugar livre; posição da foto | UX-4, UX4-OQ-03 |
| T-07 | TalkBack no chat e no planejamento do encontro | PR #29 |
| T-08 | Surpresa e pós-encontro com TalkBack; títulos `header` dos cards | PR #35, GK35-4 |
| T-09 | Rádios do cardápio anunciam "marcado"; toque duplo não envia duas vezes | GK39-1, PR #39 |
| T-10 | Cota em 0, virada da meia-noite, duplo toque em "Enviar curtida" | PR #43 |
| T-11 | Perfil indisponível; ordem foto → resposta; "Em análise"; fonte 200%; microfone ausente | PR #43 |
| T-12 | Jogo, comentário no topo do chat, filtro de intenção | PR #45 |
| T-13 | Realtime do chat e do jogo: sinal, aviso offline, reconexão, "Atualizar" | M10B-QA-5 |
| T-14 | Contador de não lidas (99+) lido pelo TalkBack | M10B-QA-5 |
| T-15 | Chat não marca como lida em segundo plano; ao voltar, marca | GK49-2 |
| T-16 | Lista viva de Matches com a aba em foco; para no blur; match novo só no puxar | GK50-3, M10D-1 |
| T-17 | Capa do restaurante: link renovado, uma nova tentativa, ilustrada no erro | M10-B |
| T-18 | Foto sem EXIF e limite de 5 MB no aparelho | PR #3 |
| T-19 | Jornada M3 completa: onboarding → descoberta → match → chat → exclusão | Gate M3 |
| T-20 | (depois do M11-C2) TalkBack lê "em comum" nas cozinhas e estilos do perfil | US-83 |
| T-21 | (depois do M11-J) Jogo na conversa: botão ao lado do campo, card na ordem, responder no card, revelação, TalkBack e fonte 200% | US-88..92 |
| T-22 | (depois do M11-U1) Perfil: carrossel de fotos deslizando e pelos pontos com TalkBack, "Remover animações", ordem intenção → "Sobre mim", contador da descrição, nenhum número de curtidas | D-34 |

Resultado: relatório `docs/REPORTS/M11-APARELHO.md` com PASS/FAIL por item. Cada FAIL vira um item no backlog com P0–P3. Isso fecha (ou não) os gates M2, M3, M7–M10 do app. Painel no navegador (M4, M5, M8) fica numa sessão à parte.

---

## 4. Preparar a publicação paga — runbook (nada comprado)

Complementa `docs/M6/PRONTO-PARA-PUBLICAR.md` (P-01..P-10) e `docs/M6/RUNBOOK-PUBLICACAO.md`. **Cada passo com custo ou conta é PENDENTE DE APROVAÇÃO.** Bloqueadores antes de pedir o primeiro gasto: seção 3 com PASS em M3, M7 e M9; L-01/L-02 definidos; decisão sobre a revisão jurídica (PRONTO-PARA-PUBLICAR §4).

| Ordem | Passo | Custo | Estado |
| - | - | - | - |
| 1 | Domínio próprio (registro.br, `.com.br`) | R$ 40/ano ([registro.br, preços](https://registro.br/ajuda/precos/), conferido em 2026-12-23) | PENDENTE DE APROVAÇÃO |
| 2 | E-mail de suporte no domínio: Cloudflare Email Routing só **recebe e encaminha** (planos Free e pagos; não envia) ([Cloudflare](https://developers.cloudflare.com/email-routing/)) | US$ 0 (HIPÓTESE: preço em página à parte; reconferir) | PENDENTE DE APROVAÇÃO (conta) |
| 3 | Supabase Pro (projeto hospedado; o gratuito pausa após 1 semana e não tem backup) | a partir de US$ 25/mês | PENDENTE DE APROVAÇÃO |
| 4 | Remetente do e-mail de login (Resend; SPF/DKIM no domínio) | US$ 0 no plano gratuito; US$ 20/mês acima (PRONTO-PARA-PUBLICAR P-04) | PENDENTE DE APROVAÇÃO (conta) |
| 5 | Cloudflare Pages: painel e `/excluir-conta` | US$ 0 | PENDENTE DE APROVAÇÃO (conta) |
| 6 | Firebase (push, seção 1.3) | US$ 0 | PENDENTE DE APROVAÇÃO (conta) |
| 7 | Conta Expo + EAS Build (AAB de produção, plano gratuito) | US$ 0 | PENDENTE DE APROVAÇÃO (conta) |
| 8 | Google Play Console (conta do usuário, D-07) | US$ 25 uma vez | PENDENTE DE APROVAÇÃO |
| 9 | Teste fechado (requisitos de conta pessoal; ver `TESTE-FECHADO.md`, 12 testadores × 14 dias, reconferir) | US$ 0 | depois do 8 |
| 10 | Revisão jurídica (L-01..L-39 + L-40) | a orçar | PENDENTE DE APROVAÇÃO |
| 11 | Revisão de segurança independente | a orçar | PENDENTE DE APROVAÇÃO |

**Total mínimo:** US$ 25 uma vez + ~US$ 25/mês + domínio, mais as revisões. Segredos (chave da Play, `service_role`, FCM, SMTP) ficam só no EAS, nos secrets do Supabase ou no cofre do usuário, nunca no Git (regra 8). Agente sem custo neste marco: deixar o runbook com a ordem acima, a rotação de chaves e o "como desfazer" de cada passo.

---

## 5. Sequência de PRs e gates (PROPOSTA)

| PR | Escopo | Depende de | Gate |
| - | - | - | - |
| M11-0 | Este plano (só docs) | — | QA + Gatekeeper; aprovação do dono |
| M11-T | Sessão no aparelho + `docs/REPORTS/M11-APARELHO.md` (sem código) | M11-0 aprovado | Relatório PASS/FAIL; FAILs no backlog |
| M11-C1 | Banco: bloco `food` no card + visibilidade + pgTAP (PR #53) | D-26, D-28, D-29 | QA + Gatekeeper, CI verde, teste de upgrade. **Merge na `main` permitido; implantação hospedada só junto com o C2** (trava abaixo) |
| M11-C2 | App: seções do perfil, "Mostrar no perfil", TalkBack + política (L-40) | C1 | QA + Gatekeeper; item na sessão de aparelho |
| M11-C3 | Banco: motivos do score respeitam o "Mostrar no perfil" de cozinhas e horários (D-30), pgTAP | C1, D-30 | QA + Gatekeeper, CI verde; sai junto com C1+C2 na implantação |
| M11-P1 | Banco + Edge Function `push-dispatch` (FCM simulado nos testes), pgTAP + testes Deno | D-26, D-32 | QA + Gatekeeper; nenhum segredo no diff |
| M11-P2 | App: `expo-notifications`, opt-in, preferências, proteção no Expo Go, `app.config.ts` + política/segurança de dados (L-26) | P1, D-26, contas Firebase e Expo criadas pelo usuário | QA no dev build + TalkBack |
| M11-R | Runbook da publicação paga (docs) | — | QA + Gatekeeper |
| M11-U1 | Ajustes do perfil (D-34): ordem fixa, "Sobre mim", sem contador de curtidas, tela única "Sobre você", carrossel de fotos. Só app, sem migração | D-34 | QA + Gatekeeper; Jest; T-22 no aparelho |
| M11-J | Jogo dentro da conversa (D-27, seção 8): só app; o `get_icebreaker_games` já devolve `created_at`/`revealed_at`. Sem migração (D-28: o card fica no lugar) | M11-0 aprovado | QA + Gatekeeper; Jest de linha do tempo e vazamento; T-21 no aparelho |

**Trava de implantação (QA53-1):** a migração do M11-C1 (`20261223040000_m11c1_profile_food.sql`) **não pode ser aplicada em nenhum ambiente hospedado** (Supabase Cloud ou outro com contas reais) antes de o M11-C2 e o M11-C3 estarem prontos para sair junto, com o aviso do cadastro (D-28/D-29), o "Mostrar no perfil" no app e a política com a L-40. Sem isso, contas novas exporiam cozinhas, estilos e agenda em comum pela RPC sem aviso nem controle na tela. Sem o M11-C3 (D-30), os motivos do score revelariam cozinha, estilo, preço e horário mesmo com o campo oculto. C1, C2 e C3 sobem juntos (mesmo `supabase db push` e mesmo build) (GK55-2).

Cada PR segue o fluxo do CLAUDE.md: branch curta, QA, Gatekeeper independente, CI verde e merge com autorização (D-10). O push real só é testado ponta a ponta com o projeto hospedado (passo 3 da seção 4). Até lá, o gate do push é local.

---

## 6. Riscos do marco

1. O push depende de contas externas e de um dev build. Se não forem aprovados, o M11-P para no M11-P1 (servidor pronto, sem envio).
2. Expor dados da compatibilidade amplia a superfície LGPD. Por isso a minimização da tabela 2.2 e a política antes do merge.
3. Sem a sessão de aparelho, nenhum gate de app fecha, e a publicação paga continua bloqueada.
4. Os preços mudam: reconferir no dia da contratação.

---

## 7. Pedido de aprovação (dono)

Responda "aprovado" ou ajuste item por item:

1. **Marco 11 com este escopo** (seções 1–5), sem gasto.
2. ~~Alternativa de push~~ decidida (D-32: FCM direto). Sair do "só Expo Go" já foi decidido (D-26).
3. **Criar o projeto Firebase gratuito** (você, seção 1.3), conta externa com dados.
4. **Criar a conta Expo gratuita** (você; D-26 escolheu o EAS gratuito).
5. ~~Horário de silêncio~~ decidido (D-32). Eventos e tela bloqueada já decididos (D-26). Aprovar também a PROPOSTA de a pessoa poder trocar a tela bloqueada para `tipo` (GK52-3), ou manter só "Novidade no Meet & Eat" sem opção.
6. Campos do perfil já decididos (D-26, D-28, D-29).
7. **Agendar a sessão de aparelho** (seção 3).
8. **Jogo dentro da conversa** (seção 8, D-27): aprovar o desenho PROPOSTA (a posição do card já foi decidida na D-28).
9. **Nenhum item pago da seção 4** é aprovado por este pedido. Cada um terá o próprio "aprovado".

---

## 8. Jogo dentro da conversa (D-27)

**Pedido do dono (2026-12-23 11:25, CONFIRMADO):** "quero que você faça uma alteração no jogo de quebra gelo, quero que o mesmo seja implementado dentro da conversa e que não seja uma coisa a parte". O desenho abaixo é **PROPOSTA** (já apresentado ao dono). As regras do jogo **não mudam** (D-21/D-22, M9-A2): lista fechada de perguntas, 1 jogo aberto e 3 por dia, 7 dias, moderação por resposta, sem revelação antecipada e com "pendente", "em revisão" e "oculta" indistinguíveis para o outro.

### 8.1 Desenho (PROPOSTA)

- Hoje (M9-E) o jogo abre numa folha separada (`GameSheet`) pelo ícone no topo do chat. Esse ícone e a folha separada **saem**.
- Um **botão ao lado do campo de mensagem** ("Jogo de perguntas") abre a escolha da pergunta (lista fechada + "Surpreenda-me") e envia.
- Cada jogo vira um **card na linha do tempo do chat**, na ordem cronológica pelo `created_at`, misturado às mensagens.
- Quem precisa responder **responde dentro do card** (campo + "Enviar", sem edição depois). Quem já respondeu vê no card "Aguardando a outra pessoa". O outro vê "Aguardando você".
- Na **revelação**, o card mostra as duas respostas juntas e fica no histórico. **D-28 (CONFIRMADO):** o card continua na posição do `created_at` e é atualizado no lugar.
- O indicador "1 pergunta para você" continua sem mexer nas não lidas. Tocar nele rola até o card pendente.
- Denunciar e bloquear continuam no card (menu do card) e no chat.
- Só app: o `get_icebreaker_games` já devolve `game_id`, `status`, `my_answer`, `other_answer` (só depois da revelação), `pending_for_me`, `created_at` e `revealed_at`. A linha do tempo junta mensagens e jogos no cliente. Os sinais `match_signals` (`mensagem`/`jogo`, sem conteúdo) já recarregam os dois.

### 8.2 Histórias e critérios de aceite (PROPOSTA)

- **US-88 Iniciar pelo campo de mensagem.** O botão ao lado do campo abre a escolha da pergunta. Com limite atingido, aparece a frase neutra do `game_limit` (sem dizer qual limite). O ícone do topo e a tela separada não existem mais (Jest: nenhum elemento com o rótulo antigo; a rota do `GameSheet` foi removida).
- **US-89 Card na ordem.** Jogos e mensagens aparecem ordenados por `created_at` (desempate por id). O Jest com fixture intercalada (mensagem, jogo, mensagem) confere a ordem, e um jogo novo pelo sinal entra no lugar certo sem duplicar.
- **US-90 Responder no card.** Com `pending_for_me`, o card tem campo (com o mesmo limite de caracteres do M9-A2) e "Enviar". O toque duplo envia uma vez só (Jest). Depois de enviar, o card mostra "Aguardando a outra pessoa" e nunca a resposta do outro.
- **US-91 Espera indistinguível.** Para quem espera, o card é **idêntico** (texto, rótulo do TalkBack, ícone) quando a outra resposta está pendente, em revisão ou oculta. O Jest renderiza os três casos a partir das linhas da RPC e compara o resultado.
- **US-92 Revelação e histórico.** Com `revealed_at`, o card mostra as duas respostas lado a lado ("Você" / nome) e continua no histórico ao reabrir o chat. Se o jogo vencer sem revelação, mostra "Jogo encerrado" sem nenhuma resposta do outro. Jogo oculto pelo admin some (comportamento do M9-E, OQ-M9E-02).
- **TalkBack:** card com título `header` ("Jogo de perguntas"), a pergunta, o estado e a ação lidos em ordem; campo com rótulo; botão do campo de mensagem com rótulo. Sessão T-21.

### 8.3 Privacidade (pontos de revisão)

1. A linha do tempo **só** usa o que a RPC devolve. O cliente nunca guarda nem mostra `other_answer` antes de `revealed_at` (Jest com fixture "maliciosa" que traz `other_answer` sem `revealed_at` → não renderiza).
2. A posição e o texto do card não podem revelar que a resposta do outro está em revisão ou oculta: mesma posição (`created_at`), mesmo texto e nenhuma mudança visual até a revelação (US-91).
3. "Em análise" aparece só para o autor, na própria resposta, como no M9-A2.
4. Bloqueio, match desfeito e exclusão continuam apagando os jogos para os dois. O card some com a conversa.
5. A denúncia de um card leva só a evidência atual do M9-A2 (sem a resposta não revelada do outro).
6. Os avisos de push do jogo (seção 1) continuam genéricos ("Novidade no Meet & Eat").

### 8.4 Posição na revelação

- ~~OQ-M11-11~~ **Respondida (D-28):** o card fica onde o jogo começou e é atualizado no lugar. Sem migração. PROPOSTA (detalhe, não bloqueia): um aviso discreto "Respostas reveladas" no fim do chat, usando o `revealed_at` que a RPC já devolve.
