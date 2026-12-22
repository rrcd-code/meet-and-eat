# D-21 — Perfis completos, curtida com comentário, limite diário e quebra-gelo

Data: 2026-12-22. Autor: PO (agente). Status geral: **Marco 9 APROVADO (D-22, 2026-12-22)**, sem custo. Itens PROPOSTA seguem revisáveis.

Rótulos: **CONFIRMADO** = dito pelo usuário · **PROPOSTA** = sugestão do PO, revisável · **HIPÓTESE** = suposição a validar no beta · **OPEN QUESTION** = precisa de resposta do usuário/jurídico (lista na §12).

## 1. Origem

Pedido do usuário (2026-12-22 17:40, parafraseado): usar concorrentes como referência funcional para ter mais informações do usuário; quebra-gelo no chat com perguntas e respostas; juntar o volume/velocidade do swipe com perfis mais detalhados, conversas guiadas por perguntas e uma sensação mais intencional. Comparação trazida pelo usuário: Tinder = swipe e conversa depois do match, perfis enxutos, alto volume, mais perfis vazios/falsos; Hinge = curtir uma foto/resposta específica com comentário, perfis com respostas + planos/estilo de vida, limite diário de curtidas, detalhe como filtro.

Respostas do usuário (CONFIRMADO):

| # | Decisão |
| - | ------- |
| C-1 | **Limite diário de curtidas** (o número é PROPOSTA). |
| C-2 | **Respostas no perfil (prompts): 3 respostas, ao menos 1 obrigatória**; lista de perguntas escrita por nós (gastronomia/encontro, original), moderada, com limite de tamanho. |
| C-3 | **Novos campos de perfil:** intenção (namoro sério, casual, amizade, ainda descobrindo), estilo de vida (bebida, cigarro, atividade física), altura, signo, filhos/planos de ter filhos, profissão e escolaridade. |
| C-4 | **Quebra-gelo no chat: "jogo de perguntas com revelação"** — uma pessoa envia uma pergunta de uma lista fechada; cada resposta só aparece quando as duas responderam. |
| C-5 | (2026-12-22 17:44) **Responder algumas perguntas do perfil com áudio**, como as respostas em voz do Hinge (referência funcional). |

Respostas do usuário, segunda rodada (D-22, 2026-12-22, CONFIRMADO):

| # | Decisão |
| - | ------- |
| C-6 | **Marco 9 aprovado**, sem custo, com **25 curtidas por dia**. |
| C-7 | Intenção **obrigatória e visível** no perfil. Quem escolhe **amizade só vê e só é visto por quem escolheu amizade**. |
| C-8 | Curtidas com comentário **aparecem primeiro** no Descobrir de quem recebe, com o comentário. Sem lista "quem curtiu você" por enquanto. |
| C-9 | Cópia do áudio denunciado guardada **até a denúncia ser resolvida, no máximo 90 dias**. |

Referência funcional (regra 10): só padrões de interação de fontes públicas. **Nenhum texto, nome de recurso, marca, tela ou ativo do Hinge ou do Tinder é copiado.** As listas das §3 e §4 são originais.

## 2. Histórias e critérios de aceite (E11, US-52..US-70)

Todas as regras valem no servidor ("servidor" = vale mesmo chamando a API sem o app). Valores numéricos em `app_config` (PROPOSTA).

### 2.1 Respostas no perfil (texto)

**US-52 — Responder perguntas do perfil.** Como pessoa, quero escolher perguntas da lista e responder, para mostrar meu jeito à mesa. (C-2; detalhes PROPOSTA)
- Dado o onboarding, quando eu tento concluir sem nenhuma resposta, então não avanço (`prompt_required`). Ao menos 1 resposta **em texto** é obrigatória (PROPOSTA: áudio não conta para o mínimo — acessibilidade e moderação).
- Dado que já tenho 3 respostas, quando tento uma 4ª, então o servidor recusa (`prompt_limit`).
- Dado uma pergunta já respondida no meu perfil, quando tento respondê-la de novo, então recusa (`prompt_duplicate`).
- Resposta em texto: 2–200 caracteres após aparar (PROPOSTA); recusa contatos (`@`, links, e-mails, telefones — mesmo filtro do M8C-05/M8C-11) com `answer_not_allowed`.
- Pergunta inativa no catálogo não pode ser escolhida; respostas já dadas a ela continuam visíveis (PROPOSTA).
- Posso editar, trocar a pergunta, reordenar (1–3) e excluir, desde que fique ao menos 1 resposta em texto.

### 2.2 Resposta em áudio (C-5; detalhes PROPOSTA)

**US-53 — Gravar uma resposta em áudio.** Como pessoa, quero responder uma pergunta com minha voz, para parecer mais real.
- Máximo **1 resposta em áudio** por perfil, e ela conta dentro das 3 (`audio_limit`).
- Duração 2–30 s; gravação **só pelo app** (sem enviar arquivo do aparelho). O app para a gravação em 30 s.
- Antes de publicar: ouvir, regravar ou descartar. Publicado: substituir ou excluir.
- Arquivo: AAC/M4A mono, ≤ 1 MB (PROPOSTA); o servidor recusa tipo ou tamanho fora do limite (`audio_invalid`). Duração informada pelo app e conferida por coerência com o tamanho (HIPÓTESE: sem processar o áudio no servidor).
- Dado que eu nego o microfone, quando toco em gravar, então vejo a explicação em pt-BR e o caminho para as configurações; o resto do app funciona.
- O microfone **só é pedido ao tocar em gravar**, com justificativa: "O Meet & Eat usa o microfone só para gravar sua resposta em áudio no perfil."

**US-54 — Ouvir uma resposta em áudio.** Como pessoa, quero ouvir o áudio de um perfil.
- No card do Descobrir e no perfil detalhado, aparece logo abaixo da primeira foto, com play/pausa, progresso e duração. **Sem reprodução automática.**
- TalkBack: rótulo "Ouvir resposta em áudio: <pergunta>, <n> segundos"; alvo ≥ 48 dp; estado tocando/pausado anunciado.
- Transcrição/legenda: **OPEN QUESTION** (OQ-D21-06; transcrição automática exige serviço pago, não aprovado). A pergunta aparece sempre em texto.
- Áudio de quem não posso ver (bloqueio, conta inativa, fora das regras do Descobrir e sem match) não é entregue: o link assinado é negado.

### 2.3 Novos campos de perfil (C-3; regras PROPOSTA)

**US-55 — Intenção.** Valores: `namoro_serio`, `casual`, `amizade`, `ainda_descobrindo`.
- **Obrigatória e sempre visível** (C-7). Hoje `relationship_intent` já existe, é obrigatória no onboarding (3 valores: `relacionamento_serio`, `conhecer_pessoas`, `ainda_decidindo`) e pesa 15 no score.
- **Amizade isolada** (C-7): no servidor, quem tem `amizade` só recebe no feed perfis `amizade` e só aparece para perfis `amizade` (regra recíproca, como o "quero conhecer"); vale também para curtidas pela API (`not_eligible`). Mudar de/para `amizade` tira a pessoa do feed do outro grupo na próxima carga; matches existentes continuam (PROPOSTA).
- Migração (PROPOSTA): `relacionamento_serio` → `namoro_serio`; `ainda_decidindo` → `ainda_descobrindo`; `conhecer_pessoas` → `ainda_descobrindo` (fica no grupo de encontros; ninguém vai para `amizade` sem escolher). Quem foi migrado de `conhecer_pessoas` vê uma vez "Confirme sua intenção" na próxima abertura. Sem usuários reais ainda (beta não começou): só contas de teste.
- Score (PROPOSTA): igual = 1; `ainda_descobrindo` com `namoro_serio`/`casual` = 0,5; `namoro_serio` × `casual` = 0 (pares com `amizade` só existem entre `amizade`). O motivo "Buscam o mesmo tipo de relação" continua.

**US-56 — Estilo de vida.** Bebida, cigarro e atividade física, cada um opcional numa lista fechada de frequência: `nunca`, `as_vezes`, `frequente` (+ `prefiro_nao_dizer` = vazio). Nada de condição de saúde.

**US-57 — Altura e signo.** Altura opcional em cm, 120–230 (`height_invalid` fora disso). Signo opcional, lista fechada dos 12.

**US-58 — Filhos.** "Tenho filhos": `sim`/`nao`; "Planos": `quero`, `nao_quero`, `aberto`, `ainda_nao_sei`. Ambos opcionais.

**US-59 — Profissão e escolaridade.** Profissão: texto opcional 2–40 caracteres, mesmo filtro de contatos e moderação do admin. Escolaridade: lista fechada opcional (`medio`, `tecnico`, `superior_cursando`, `superior`, `pos_graduacao`). Nome da instituição: **não coletar** (PROPOSTA, minimização; OQ-D21-07).

**US-60 — Visibilidade por campo.** Como pessoa, quero escolher quais campos opcionais aparecem.
- Cada campo opcional preenchido tem "Mostrar no perfil" (padrão: ligado ao preencher). Campo oculto não sai em nenhuma RPC para outros usuários (teste de API).
- **Restaurantes nunca recebem nenhum campo, resposta, áudio, comentário ou jogo** (teste de API nas RPCs do painel).
- Admin vê só o que precisa moderar (textos, áudio denunciado), com leitura auditada.
- Não coletamos religião, política nem saúde; nenhum campo novo é exigido para usar o app além de 1 resposta em texto e a intenção.

### 2.4 Descobrir

**US-61 — Perfil detalhado no card.** Ordem PROPOSTA: foto 1 → áudio (se houver) → respostas intercaladas com as fotos → chips dos campos visíveis → 3 motivos do score (US-11). Passar continua com um toque.

**US-62 — Filtro por intenção.** Filtro opcional, múltipla escolha entre `namoro_serio`, `casual` e `ainda_descobrindo`, **desligado por padrão**, salvo no servidor; para quem é `amizade` o filtro não aparece (já só vê amizade). Com o filtro, só aparecem perfis cuja intenção está entre as escolhidas. Feed vazio mostra "Amplie seus filtros". Demais campos: **só exibição** por enquanto (OQ-D21-11).

**US-63 — Limite diário de curtidas** (C-1; 25/dia CONFIRMADO em C-6; resto PROPOSTA).
- **25 curtidas por dia** (`daily_like_limit`), contadas no servidor, zerando à **meia-noite de America/Recife**. Passar é ilimitado. A curtida que gera match conta.
- Dado que usei 25, quando curto de novo (pelo app ou API), então recebo `daily_like_limit` e nada é gravado; o app mostra "Você usou suas curtidas de hoje. Elas voltam à meia-noite." e desativa curtir (passar segue ativo).
- 26 curtidas simultâneas → exatamente 25 aceitas (teste de concorrência).
- Desfazer match, bloqueio ou exclusão do outro não devolvem curtida. O limite por minuto do US-28 continua.
- O app mostra quantas restam (devolvido pelo servidor).

**US-64 — Curtida com comentário.** Como pessoa, quero curtir uma foto, resposta ou áudio específico e, se quiser, escrever um comentário curto. (Pedido do usuário na comparação; detalhes PROPOSTA)
- Cada foto/resposta/áudio do card tem "Curtir isto"; abre comentário opcional ≤ 140 caracteres com o filtro de contatos.
- Conta como **1 curtida** dentro das 25. Uma curtida por par e direção continua (BR-02): só um alvo e um comentário por pessoa.
- Alvo removido depois: o comentário fica com "conteúdo removido".

**US-65 — Receber curtida com comentário.**
- CONFIRMADO (C-8): quem recebeu vê o card de quem curtiu **na frente do feed**, com o alvo destacado e o comentário. Sem lista "quem curtiu você" nesta versão. PROPOSTA: ordem entre várias curtidas com comentário = mais antiga primeiro; ainda respeita bloqueio, "quero conhecer", raio e a regra da amizade.
- Ao dar match, o comentário aparece no topo do chat como "Comentário da curtida" (não é mensagem; não conta no limite do US-28).
- Posso denunciar o comentário (contexto `card`, com cópia do comentário) e bloquear. Bloqueado → comentário some.

### 2.5 Jogo de perguntas com revelação (C-4; regras PROPOSTA)

**US-66 — Enviar uma pergunta.** Num match ativo, escolho uma pergunta da lista fechada (§4) ou "surpreenda-me".
- Quem envia também responde (antes ou depois). Uma pergunta não se repete no mesmo match.
- Limites: 1 pergunta aberta por pessoa por match; até 3 enviadas por pessoa por match por dia (America/Recife) → `game_limit`.
- Pergunta sem as duas respostas vence em 7 dias (`expirada`).

**US-67 — Responder e revelar.**
- Resposta 1–200 caracteres, filtro de contatos; sem edição depois de enviada.
- Dado que só eu respondi, quando eu ou o outro lemos o jogo (app ou API), então ninguém recebe a resposta do outro — só "aguardando" (teste de API).
- Quando a segunda resposta chega, as duas aparecem para os dois ao mesmo tempo.

**US-68 — Sem spam de não lidas.** O jogo aparece como card no chat; **não incrementa o contador de mensagens não lidas** e não gera aviso. Indicador discreto "1 pergunta para você" na conversa. Não conta no limite de mensagens do US-28 (tem o próprio limite).

**US-69 — Abuso, denúncia e bloqueio no jogo.** Posso denunciar pelo card do jogo (contexto `chat`); a cópia em `report_evidence` inclui perguntas e respostas **reveladas** e a minha (a resposta não revelada do outro não é copiada — PROPOSTA). Bloquear, desfazer match ou excluir conta (D-08) apagam o jogo para os dois.

### 2.6 Moderação e dados

**US-70 — Admin modera conteúdo do perfil.** No painel admin: denúncia com contexto `card` mostra respostas, profissão, comentário e áudio (play via link assinado, leitura auditada); ações: ocultar resposta/áudio/comentário/profissão (nota obrigatória), reexibir, e as ações existentes (advertir, suspender, banir). Conteúdo oculto não sai para outros usuários; o autor vê "oculto pela moderação". **Sem moderação automática** (texto: só filtro de contatos; áudio: nenhuma).

## 3. Lista de perguntas do perfil (original, PROPOSTA)

1. O prato que eu pediria para você provar no nosso primeiro encontro:
2. Minha comida de conforto depois de um dia difícil:
3. O lugar no Recife que eu escolheria para impressionar alguém:
4. Uma comida que todo mundo ama e eu não entendo:
5. Meu pedido certeiro no bar da esquina:
6. Na cozinha, meu papel é:
7. Uma receita de família que eu ainda quero aprender:
8. Doce ou salgado? Minha defesa:
9. A coisa mais diferente que eu já tive coragem de provar:
10. Um encontro bom, para mim, começa com… e termina com…
11. Um prato que me leva de volta a uma viagem:
12. Se a gente dividisse uma sobremesa, eu escolheria:
13. Eu atravesso a cidade só para comer:
14. Meu café da manhã de domingo ideal tem:
15. Uma regra minha à mesa:
16. O que não pode faltar num piquenique comigo:
17. Um prato que eu cozinho bem de verdade:
18. O assunto que mais rende num jantar comigo:
19. Diante de um cardápio, eu sou de:
20. Comida de rua que eu defendo:
21. O próximo restaurante da minha lista:

## 4. Perguntas do jogo com revelação (original, PROPOSTA)

1. Qual foi a melhor refeição da sua vida?
2. Se só pudesse comer um prato por um mês, qual seria?
3. Bolo de rolo ou cartola?
4. Você é de provar do prato do outro ou cada um no seu?
5. Que comida te lembra a infância?
6. Restaurante novo ou o de sempre?
7. Pimenta: até onde você vai?
8. Você cozinha para impressionar ou para sobreviver?
9. Que prato você evitaria num primeiro encontro?
10. Como você toma seu café?
11. Praia com caldinho ou serra com fondue?
12. Qual comida de rua você mais ama?
13. Se você fosse um prato, qual seria?
14. Conta no encontro: dividir, revezar ou depende?
15. Uma comida que você odiava e hoje ama?
16. Que país você visitaria só pela comida?
17. Sobremesa antes do prato principal: sim ou não?
18. Café da manhã, almoço ou jantar: qual é a sua refeição?
19. Qual é o seu prato de domingo?
20. Brunch sem pressa ou jantar tarde da noite?
21. Você fotografa a comida antes de comer?
22. Sem me conhecer direito, o que você pediria para mim?
23. Qual tempero não pode faltar na sua cozinha?
24. Frutos do mar: ama ou dispensa?
25. Qual é o seu lanche da madrugada?
26. Mesa na calçada ou salão tranquilo?
27. Lugar escondido ou o famoso que todo mundo indica?
28. Qual bebida combina com você?
29. Que prato você gostaria de aprender a fazer a dois?
30. Se a gente marcasse amanhã, onde seria?

Revisão do PO antes do merge do backend: nenhum texto pode coincidir com listas de concorrentes (QA confere).

## 5. Modelo de dados (esboço PROPOSTA, sem SQL)

- `catalog_profile_prompts` (chave, texto, posição, ativo) e `catalog_icebreaker_questions` (idem) — seed com as §3/§4.
- `profile_prompt_answers`: perfil, chave da pergunta, posição 1–3, tipo `texto|audio`, texto, caminho do áudio, duração em ms, oculto pela moderação (+ nota, quem, quando), datas. Únicos: (perfil, pergunta), (perfil, posição); no máximo 1 `audio`.
- `profile_details` (1:1 com o perfil): bebida, cigarro, atividade, altura, signo, tem filhos, planos, profissão (+ oculta), escolaridade e mapa de visibilidade por campo. Intenção continua em `food_profiles.relationship_intent` (enum com os 4 valores).
- `discovery_filters`: perfil, intenções escolhidas.
- `daily_like_counters`: perfil, dia local (America/Recife), contagem — incrementado na mesma transação da curtida, com trava por linha.
- `like_comments`: autor, alvo (pessoa), tipo do alvo `foto|resposta|audio`, referência, comentário ≤ 140, oculto, data. Some com bloqueio/exclusão.
- `icebreaker_games`: match, pergunta, quem enviou, respostas de cada lado, datas de resposta, `revealed_at`, status (`aberta`, `revelada`, `expirada`). RLS sem leitura direta; leitura só por RPC que esconde a resposta do outro até a revelação.
- Bucket privado `profile-audio`: caminho por perfil; link assinado curto (PROPOSTA 10 min) emitido por RPC que confere as mesmas regras de quem pode ver o perfil.
- Novos códigos de erro: `prompt_required`, `prompt_limit`, `prompt_duplicate`, `answer_not_allowed`, `audio_limit`, `audio_invalid`, `height_invalid`, `daily_like_limit`, `game_limit`.

## 6. Privacidade e LGPD (PROPOSTA; jurídico depois)

| Dado | Quem vê | Observação |
| ---- | ------- | ---------- |
| Respostas em texto, áudio | Quem pode ver o perfil (Descobrir/match) e admin (moderação, auditado) | Nunca restaurante. Áudio com link assinado curto. |
| Campos novos | Quem pode ver o perfil, só os marcados como visíveis | Intenção sempre visível (C-7). |
| Filtro de intenção | Só o dono | Não exibido a ninguém. |
| Comentário da curtida | Só quem recebeu (e admin se denunciado) | — |
| Jogo | Só os dois do match, conforme a revelação | Some com bloqueio/desfazer/exclusão (D-08). |

- Classificação: PROPOSTA — nenhum campo novo é dado sensível do art. 5º II (sem religião, política, saúde). Hábitos (cigarro, bebida, atividade) e voz: confirmação jurídica em OQ-D21-08. Voz não é usada para identificar ninguém (sem processamento biométrico).
- Base legal: execução do serviço que a pessoa escolhe preencher; tudo opcional exceto 1 resposta em texto e a intenção. Exclusão: editar/apagar a qualquer momento; exclusão de conta apaga respostas, áudio (arquivo no bucket), campos, comentários e jogos; substituir o áudio apaga o arquivo anterior; órfãos na limpeza N-02. Cópias de denúncia seguem a OQ-16; **a cópia do áudio denunciado fica até a denúncia ser resolvida, no máximo 90 dias** (C-9), e é apagada pela limpeza agendada.
- **Microfone:** `android.permission.RECORD_AUDIO` está em `blockedPermissions` no `apps/mobile/app.json` desde o M6 (minimização). Liberar é mudança de privacidade e o PR que liberar deve, no mesmo PR: atualizar `docs/M6/loja-e-juridico/GOOGLE-PLAY-SEGURANCA-DE-DADOS.md` (áudio/gravações de voz: coletado, opcional, exibido a outros usuários, apagável), a `POLITICA-DE-PRIVACIDADE.md` (áudio, finalidade, retenção) e o `CHECKLIST-REVISAO-JURIDICA.md`. Deve funcionar no Expo Go SDK 58 com `expo-audio` (o dev confere a versão embutida; o `blockedPermissions` só vale nos builds, não no Expo Go).

## 7. Moderação

- Servidor: tamanhos, listas fechadas e filtro de contatos em respostas, profissão, comentários e jogo (limite conhecido do M8C-11: ofuscações passam).
- Admin: fila por denúncia (contexto `card`/`chat`), ocultar/reexibir com nota, ações existentes; tudo em auditoria.
- **Áudio sem moderação automática** (risco R-D21-03): só denúncia + escuta do admin.
- Comentário antes do match é contato sem consentimento (risco R-D21-02): 140 caracteres, filtro, denúncia e bloqueio no card.

## 8. Marco 9 — APROVADO (D-22)

Sem custo (Supabase local; bucket dentro do plano gratuito — 1 MB por perfil), sem serviço novo. PRs com QA + Gatekeeper:

| PR | Escopo | Histórias |
| -- | ------ | --------- |
| M9-A backend | Catálogos + seed, respostas, detalhes, enum de intenção e score, filtro, contador diário, curtida com comentário, jogo, bucket `profile-audio` + RPC de link assinado, moderação do admin, denúncia/evidência, exclusão/retenção, pgTAP (inclui concorrência do limite e não vazamento do jogo) | US-52..70 (servidor) |
| M9-B app perfil/onboarding | Passo de respostas no onboarding, campos novos com visibilidade, edição | US-52, 55–60 |
| M9-C app áudio | Liberar `RECORD_AUDIO`, gravar/ouvir/regravar/excluir, player acessível, documentos de loja/privacidade | US-53, 54 |
| M9-D app Descobrir | Card detalhado, filtro de intenção, contador e limite, curtir isto + comentário, comentário no topo do chat | US-61–65 |
| M9-E app chat | Jogo com revelação, indicador sem contar não lidas, denúncia | US-66–69 |
| M9-F painel admin | Moderação de respostas, áudio, profissão, comentários e jogo | US-70 |

Gate: critérios acima com evidência; testes de privacidade (campo oculto, restaurante, jogo, áudio negado); zero P0/P1; checklist em aparelho com TalkBack.

## 9. Riscos

- **R-D21-01** Limite de 25 reduz volume num piloto pequeno (HIPÓTESE: aumenta intenção). Valor configurável.
- **R-D21-02** Comentário antes do match vira canal de assédio.
- **R-D21-03** Áudio sem moderação automática; carga manual do admin.
- **R-D21-04** Filtro de intenção esvazia o feed (mesmo motivo do OQ-04); desligado por padrão.
- **R-D21-05** Onboarding mais longo derruba conclusão (US-33 mede). Só 1 resposta obrigatória.
- **R-D21-06** Cópia de texto de concorrente (regra 10) — revisão das listas.
- **R-D21-07** `expo-audio` no Expo Go SDK 58 diferente do esperado — o dev confere antes do M9-C.
- HIPÓTESE: perfis com respostas reduzem perfis vazios/falsos — medir no beta.

## 10. Notas para o QA

Virada do dia (23:59:59 × 00:00:00 America/Recife); 26 curtidas paralelas; limite pela API sem o app; curtida com comentário conta 1; jogo: ler pela API antes da revelação não traz a resposta do outro; bloqueio/desfazer match no meio do jogo; não lidas inalteradas; áudio: tipo/tamanho falsos, 31 s, negar microfone, link assinado para bloqueado/inativo/fora do feed, link vencido, arquivo apagado ao substituir e ao excluir conta; TalkBack e sem autoplay; campo oculto ausente nas RPCs; nenhuma RPC do painel do restaurante traz os dados novos; conteúdo oculto pela moderação ausente para outros; dados só sintéticos (regra 9).

## 11. Fora de escopo

Mensagens de voz no chat (não pedido), vídeo, transcrição automática, moderação automática, verificação por selfie, curtidas pagas/extras, lista "quem curtiu você", filtros além da intenção, push.

## 12. OPEN QUESTIONS

| ID | Pergunta |
| -- | -------- |
| ~~OQ-D21-01~~ | **FECHADA (D-22):** `conhecer_pessoas` → `ainda_descobrindo` (PROPOSTA coerente com C-7) + confirmação única. |
| ~~OQ-D21-02~~ | **FECHADA (C-7):** obrigatória e visível. |
| ~~OQ-D21-03~~ | **FECHADA (C-7):** amizade só vê e é vista por amizade. |
| ~~OQ-D21-04~~ | **FECHADA (C-8):** aparece primeiro no feed, com o comentário; sem lista. |
| OQ-D21-05 | A pessoa pode desligar comentários antes do match? (PROPOSTA: não nesta versão; denúncia e bloqueio.) |
| OQ-D21-06 | Transcrição/legenda do áudio: sem (PROPOSTA; a pergunta fica em texto), texto manual opcional do autor, ou serviço pago (não aprovado)? |
| OQ-D21-07 | Coletar nome da instituição de ensino (PROPOSTA: não)? |
| OQ-D21-08 | Jurídico: hábitos (cigarro/bebida/atividade) e voz como dados não sensíveis; texto da política e da segurança de dados. (PROPOSTA: tratar como não sensíveis; revisar antes do beta.) |
| OQ-D21-09 | Anti-perfil falso: verificação por selfie exige serviço pago/ML (não aprovado). Alternativa sem custo (ex.: verificação manual pelo admin) ou adiar? (PROPOSTA: adiar.) |
| OQ-D21-10 | 25/dia **FECHADO (C-6)**; jogo: 1 aberto / 3 por dia / 7 dias segue PROPOSTA. |
| OQ-D21-11 | Outros campos viram filtro depois (altura, filhos, hábitos)? (PROPOSTA: não neste marco.) |
| OQ-D21-12 | Avisos de curtida com comentário e de pergunta do jogo dependem de push (FCM, PENDENTE DE APROVAÇÃO). (PROPOSTA: sem push; só no app.) |
| ~~OQ-D21-13~~ | **FECHADA (C-9):** até resolver a denúncia, máx. 90 dias. |
