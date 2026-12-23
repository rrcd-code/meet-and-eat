# D-21 — Perfis completos, curtida com comentário, limite diário e quebra-gelo

Data: 2026-12-22. Autor: PO (agente). Status geral: **Marco 9 APROVADO (D-22, 2026-12-22)**, sem custo. Itens PROPOSTA seguem revisáveis. **D-23 (2026-12-23, CONFIRMADO): resposta em áudio ADIADA** — US-53, US-54, US-71, D21-05 e OQ-D21-06 ficam suspensos até haver conversão do áudio no servidor (paga, precisa de aprovação); lançamento só com respostas escritas.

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
| C-5 | (2026-12-22 17:44) **Responder algumas perguntas do perfil com áudio** — ADIADO em D-23 (2026-12-23), como as respostas em voz do Hinge (referência funcional). |

Respostas do usuário, segunda rodada (D-22, 2026-12-22, CONFIRMADO):

| # | Decisão |
| - | ------- |
| C-6 | **Marco 9 aprovado**, sem custo, com **25 curtidas por dia**. |
| C-7 | Intenção **obrigatória e visível** no perfil. Quem escolhe **amizade só vê e só é visto por quem escolheu amizade**. |
| C-8 | Curtidas com comentário **aparecem primeiro** no Descobrir de quem recebe, com o comentário. Sem lista "quem curtiu você" por enquanto. |
| C-9 | Cópia do áudio denunciado guardada **até a denúncia ser resolvida, no máximo 90 dias**. |

Referência funcional (regra 10): só padrões de interação de fontes públicas. **Nenhum texto, nome de recurso, marca, tela ou ativo do Hinge ou do Tinder é copiado.** As listas das §3 e §4 são originais.

## 2. Histórias e critérios de aceite (E11, US-52..US-71)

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

**US-53 — Gravar uma resposta em áudio.** **ADIADO (D-23).** Como pessoa, quero responder uma pergunta com minha voz, para parecer mais real.
- Máximo **1 resposta em áudio** por perfil, e ela conta dentro das 3 (`audio_limit`).
- Duração 2–30 s; gravação **só pelo app** (sem escolher arquivo do aparelho). O app para a gravação em 30 s. Gravação PROPOSTA: AAC-LC mono, 44,1 kHz, 64 kbps em contêiner MP4/M4A (≈ 240 KB em 30 s).
- **Limite de 30 s garantido no servidor** (PROPOSTA de implementação, sem custo): o app envia para um caminho de *staging* do bucket privado (link de upload assinado, 1 uso); uma Edge Function `finalize-profile-audio` baixa o arquivo e, **sem transcodificar**, lê o contêiner MP4: marca `ftyp` (M4A/isom/mp42), uma única faixa de áudio `mp4a` (AAC), 1 canal, 44,1 ou 48 kHz, duração de `mvhd`/`mdhd` (duração ÷ timescale) e duração real pela tabela de amostras (`stts`: nº de quadros × 1024 ÷ taxa). As duas durações precisam coincidir (± 0,5 s) e ficar entre 2 s e 30,5 s; taxa média (bytes × 8 ÷ duração) entre 32 e 160 kbps; tamanho ≤ 600 KB. Só então a função move o arquivo para o caminho final e grava a resposta (o cliente não tem permissão de escrita no caminho final). Recusado → a própria função apaga o arquivo de staging pela API do Storage; não finalizado em 1 h → apagado pela `storage-janitor` (§5.1).
- Dado um arquivo de 31 s ou de 3 min enviado pela API (mesmo com `mvhd` adulterado para 20 s), quando finalizo, então recebo `audio_too_long` e nada é publicado. < 2 s → `audio_too_short`; > 600 KB → `audio_too_large`; contêiner, codec, canais, taxa de amostragem ou taxa de bits fora do padrão, ou durações divergentes → `audio_invalid`. Também `audio_invalid`: nº de amostras em `stsz` ≠ total de `stts`; offsets de `stco`/`co64` + tamanhos de `stsz` fora dos limites do `mdat`.
- Dado que eu nego o microfone, quando toco em gravar, então vejo a explicação em pt-BR e o caminho para as configurações; o resto do app funciona.
- O microfone **só é pedido ao tocar em gravar**, com justificativa: "O Meet & Eat usa o microfone só para gravar sua resposta em áudio no perfil."

**US-54 — Ouvir uma resposta em áudio.** **ADIADO (D-23).** Como pessoa, quero ouvir o áudio de um perfil.
- No card do Descobrir e no perfil detalhado, aparece logo abaixo da primeira foto, com play/pausa, progresso e duração. **Sem reprodução automática.**
- TalkBack: rótulo "Ouvir resposta em áudio: <pergunta>, <n> segundos"; alvo ≥ 48 dp; estado tocando/pausado anunciado.
- Transcrição/legenda: **OPEN QUESTION** (OQ-D21-06; transcrição automática exige serviço pago, não aprovado). A pergunta aparece sempre em texto.
- Áudio de quem não posso ver (bloqueio, conta inativa, fora das regras do Descobrir e sem match) não é entregue: o link assinado é negado.

### 2.3 Novos campos de perfil (C-3; regras PROPOSTA)

**US-55 — Intenção.** Valores: `namoro_serio`, `casual`, `amizade`, `ainda_descobrindo`.
- **Obrigatória e sempre visível** (C-7). Hoje `relationship_intent` já existe, é obrigatória no onboarding (3 valores: `relacionamento_serio`, `conhecer_pessoas`, `ainda_decidindo`) e pesa 15 no score.
- **Amizade × "quero conhecer"** (PROPOSTA; OQ-D21-14): o "quero conhecer" recíproco (gênero) continua valendo também para `amizade` — a regra de amizade só restringe mais; ninguém aparece para quem não escolheu conhecê-lo.
- **Amizade isolada** (C-7): no servidor, quem tem `amizade` só recebe no feed perfis `amizade` e só aparece para perfis `amizade` (regra recíproca, como o "quero conhecer"); vale também para curtidas pela API (erro neutro `target not available`, o mesmo de qualquer perfil indisponível — não revela grupo nem proximidade; QA PR #40). Mudar de/para `amizade` tira a pessoa do feed do outro grupo na próxima carga; matches existentes continuam (PROPOSTA).
- Migração (PROPOSTA): `relacionamento_serio` → `namoro_serio`; `ainda_decidindo` → `ainda_descobrindo`; `conhecer_pessoas` → `ainda_descobrindo` (fica no grupo de encontros; ninguém vai para `amizade` sem escolher). Quem foi migrado de `conhecer_pessoas` vê uma vez "Confirme sua intenção" na próxima abertura. Sem usuários reais ainda (beta não começou): só contas de teste.
- Score (PROPOSTA): igual = 1; `ainda_descobrindo` com `namoro_serio`/`casual` = 0,5; `namoro_serio` × `casual` = 0 (pares com `amizade` só existem entre `amizade`). O motivo "Buscam o mesmo tipo de relação" continua.

**US-56 — Estilo de vida.** Bebida, cigarro e atividade física, cada um opcional numa lista fechada de frequência: `nunca`, `as_vezes`, `frequente`. Nada de condição de saúde.
- Dado o perfil, quando salvo um valor da lista, então ele aparece nos chips (se visível); quando deixo vazio, então nada aparece (equivale a "prefiro não dizer").
- Dado um valor fora da lista (app ou API), quando salvo, então recebo `invalid_option` e nada muda.

**US-57 — Altura e signo.** Altura opcional em cm, 120–230; fora disso → `height_invalid`. Signo opcional, lista fechada dos 12; fora dela → `invalid_option`.

**US-58 — Filhos.** "Tenho filhos": `sim`/`nao`; "Planos": `quero`, `nao_quero`, `aberto`, `ainda_nao_sei`. Ambos opcionais e independentes.
- Dado o perfil, quando preencho um ou os dois, então cada um aparece como chip próprio (se visível).
- Dado um valor fora da lista, quando salvo, então `invalid_option`.

**US-59 — Profissão e escolaridade.** Profissão: texto opcional 2–40 caracteres (fora → `profession_invalid`), mesmo filtro de contatos (contato → `answer_not_allowed`) e moderação do admin. Escolaridade: lista fechada opcional (`medio`, `tecnico`, `superior_cursando`, `superior`, `pos_graduacao`; fora → `invalid_option`). Nome da instituição: **não coletar** (PROPOSTA, minimização; OQ-D21-07).

**US-60 — Visibilidade por campo.** Como pessoa, quero escolher quais campos opcionais aparecem.
- Cada campo opcional preenchido tem "Mostrar no perfil" (padrão: ligado ao preencher). Campo oculto não sai em nenhuma RPC para outros usuários (teste de API).
- **Restaurantes nunca recebem nenhum campo, resposta, áudio, comentário ou jogo** (teste de API nas RPCs do painel).
- Admin vê só o que precisa moderar (textos, áudio denunciado), com leitura auditada.
- Não coletamos religião, política nem saúde; nenhum campo novo é exigido para usar o app além de 1 resposta em texto e a intenção.

### 2.4 Descobrir

**US-61 — Perfil detalhado no card.** Ordem PROPOSTA: foto 1 → áudio (se houver) → respostas intercaladas com as fotos → chips da intenção e dos campos visíveis → 3 motivos do score (US-11).
- Dado um perfil no feed, quando abro o card, então vejo os blocos nessa ordem, só com conteúdo visível e não oculto pela moderação; bloco vazio não aparece.
- Dado o card aberto, quando toco em passar, então passa com um toque (sem confirmação), como hoje.
- Dado um campo oculto ou conteúdo moderado, quando o feed é lido pela API, então ele não vem na resposta (teste de API).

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
- **Ordem do feed** (PROPOSTA): primeiro as regras de elegibilidade (bloqueio, conta ativa, 18+, "quero conhecer" recíproco, raio, regra da amizade) e o filtro de intenção de quem recebe; **só entre os elegíveis**, curtidas com comentário vêm primeiro. Curtida com comentário de alguém fora do filtro não aparece na frente nem no feed filtrado (aparece se o filtro for desligado).
- CONFIRMADO (C-8): quem recebeu vê o card de quem curtiu **na frente do feed**, com o alvo destacado e o comentário. Sem lista "quem curtiu você" nesta versão. PROPOSTA: ordem entre várias curtidas com comentário = mais antiga primeiro; ainda respeita bloqueio, "quero conhecer", raio e a regra da amizade.
- Ao dar match, o comentário aparece no topo do chat como "Comentário da curtida" (não é mensagem; não conta no limite do US-28).
- Posso denunciar o comentário (contexto `card`, com cópia do comentário) e bloquear. Bloqueado → comentário some.

### 2.5 Jogo de perguntas com revelação (C-4; regras PROPOSTA)

**US-66 — Enviar uma pergunta.** Num match ativo, escolho uma pergunta da lista fechada (§4) ou "surpreenda-me" (sorteia uma ainda não usada no match).
- Dado um match ativo sem pergunta minha aberta, quando envio, então o card aparece no chat dos dois e eu posso responder antes ou depois.
- Dado que já tenho 1 pergunta aberta nesse match, ou já enviei 3 hoje (America/Recife) nesse match, quando envio outra, então `game_limit`.
- Dado uma pergunta já usada no match ou fora do catálogo ativo, quando envio, então `question_unavailable`.
- Dado match desfeito, bloqueio ou conta inativa, quando envio, então `no active match` (mesma regra do chat, BR-08).
- Dado 7 dias sem as duas respostas, quando o jogo é lido, então aparece `expirada` e não aceita resposta (`game_expired`).

**US-67 — Responder e revelar.**
- Resposta 1–200 caracteres, filtro de contatos; sem edição depois de enviada.
- Dado que só eu respondi, quando eu ou o outro lemos o jogo (app ou API), então ninguém recebe a resposta do outro — só "aguardando" (teste de API).
- Quando a segunda resposta chega, as duas aparecem para os dois ao mesmo tempo.
- (PROPOSTA, Gatekeeper PR #41) Resposta **pendente de revisão** ou **oculta pela moderação** conta, para os dois, como "ainda não respondeu": a leitura não tem nenhum campo, contagem ou erro diferente; a revelação só acontece quando as duas respostas estão liberadas. O autor vê a própria resposta como enviada (aguardando), sem aviso de moderação. Resposta oculta para sempre: o jogo expira em 7 dias sem revelação e entra na retenção de 30 dias. Aprovada depois do prazo: continua expirada. A denúncia copia só o que foi revelado.
- (PROPOSTA, P3-GK3) Jogo ocultado inteiro pelo admin continua contando no limite do dia e ocupando a pergunta no match (evita reenvio para burlar a moderação).

**US-68 — Sem spam de não lidas.**
- Dado que recebi uma pergunta, quando abro a lista de matches, então o contador de não lidas **não muda** e não há aviso; na conversa aparece o indicador discreto "1 pergunta para você".
- Dado que enviei 20 mensagens no último minuto (limite do US-28), quando envio uma pergunta, então ela é aceita se o `game_limit` permitir (limites separados); e perguntas não contam para o limite de mensagens.

**US-69 — Abuso, denúncia e bloqueio no jogo.** Posso denunciar pelo card do jogo (contexto `chat`); a cópia em `report_evidence` inclui perguntas e respostas **reveladas** e a minha (a resposta não revelada do outro não é copiada — PROPOSTA). Bloquear, desfazer match ou excluir conta (D-08) apagam o jogo para os dois.

### 2.6 Moderação e dados

**US-70 — Admin modera conteúdo do perfil.** (Partes de áudio ADIADAS, D-23.) No painel admin: denúncia com contexto `card` mostra respostas, profissão, comentário e áudio (ADIADO, D-23) — **sempre a cópia de `report-evidence`** (nunca o arquivo atual do perfil, que pode ter sido trocado ou apagado), por link assinado curto emitido por RPC só para admin, com `admin_audit('report_audio_played', …)`; cópia ainda pendente ou falha → o painel mostra "Cópia do áudio pendente"/"Cópia falhou" sem tocar nada; ações: ocultar resposta/áudio/comentário/profissão (nota obrigatória), reexibir, e as ações existentes (advertir, suspender, banir). Conteúdo oculto não sai para outros usuários; o autor vê "oculto pela moderação". **Sem moderação automática** (texto: só filtro de contatos; áudio: nenhuma).

**US-71 — Arquivos de áudio guardados e apagados de verdade.** **ADIADO (D-23).** (C-9 CONFIRMADO; mecanismo PROPOSTA, §5.1)
- Dado um áudio denunciado, quando a denúncia é criada, então ela fica registrada mesmo que a cópia falhe; a evidência nasce `pendente` e vira `copiada` quando o arquivo existe em `report-evidence` (conferido pela API do Storage).
- Dado que a cópia falha, quando o job é reprocessado, então tenta de novo (espera ≤ 2 h); sem sucesso em 24 h vira `indisponivel`: a denúncia guarda só metadados (pergunta, duração, datas; sem áudio), o painel mostra "Cópia do áudio indisponível" e há `admin_audit`.
- Dado uma denúncia resolvida (arquivada, advertência, suspensão, banimento) ou **85 dias** da cópia, quando o job de limpeza roda, então **o arquivo não existe mais** no bucket (download pela API → 404 e listagem do caminho vazia), a evidência fica `expirada` e há registro em `admin_audit`.
- Dado 85 dias da cópia, quando o admin tenta ouvir, então recebe `evidence_expired` (acesso negado mesmo que o arquivo ainda exista).
- Dado o Storage falhando em todas as tentativas, quando chega o dia 88 com o arquivo ainda presente, então é gerado um **alerta crítico** no painel admin (e `admin_audit`) com o procedimento manual (§5.1); o teste confere que, com o Storage de volta antes do dia 90, o arquivo está ausente antes do dia 90.
- Dado que substituo ou excluo meu áudio (ou excluo a conta) com uma cópia de denúncia pendente, quando o job roda, então ele faz **uma** tentativa de cópia e **apaga o original em qualquer caso**; se a cópia não deu certo, a evidência vira `indisponivel` (só metadados) e há `admin_audit`. Uma cópia falha **nunca** impede apagar o original.
- Dado staging com mais de 1 h sem finalização, quando o job roda, então o arquivo não existe mais.
- Dado a exclusão da minha conta, quando `delete-account` termina, então nenhum arquivo meu existe em `profile-audio` (`staging/` e `final/`); as cópias em `report-evidence` ficam até resolver/90 dias (C-9, OQ-16).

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

## 5. Modelo de dados (esboço PROPOSTA, sem SQL; itens de áudio ADIADOS, D-23)

- `catalog_profile_prompts` (chave, texto, posição, ativo) e `catalog_icebreaker_questions` (idem) — seed com as §3/§4.
- `profile_prompt_answers`: perfil, chave da pergunta, posição 1–3, tipo `texto|audio`, texto, caminho do áudio, duração em ms, oculto pela moderação (+ nota, quem, quando), datas. Únicos: (perfil, pergunta), (perfil, posição); no máximo 1 `audio`.
- `profile_details` (1:1 com o perfil): bebida, cigarro, atividade, altura, signo, tem filhos, planos, profissão (+ oculta), escolaridade e mapa de visibilidade por campo. Intenção continua em `food_profiles.relationship_intent` (enum com os 4 valores).
- `discovery_filters`: perfil, intenções escolhidas.
- `daily_like_counters`: perfil, dia local (America/Recife), contagem — incrementado na mesma transação da curtida, com trava por linha.
- `like_comments`: autor, alvo (pessoa), tipo do alvo `foto|resposta|audio`, referência, comentário ≤ 140, oculto, data. Some com bloqueio/exclusão.
- `icebreaker_games`: match, pergunta, quem enviou, respostas de cada lado, datas de resposta, `revealed_at`, status (`aberta`, `revelada`, `expirada`). RLS sem leitura direta; leitura só por RPC que esconde a resposta do outro até a revelação.
- Bucket privado `profile-audio`: `staging/<perfil>/…` (escrita só por link de upload assinado) e `final/<perfil>/…` (escrita só pela Edge Function `finalize-profile-audio`); link de leitura assinado curto (PROPOSTA 10 min) emitido por RPC que confere as mesmas regras de quem pode ver o perfil.
- Cópia de áudio denunciado (C-9): bucket privado `report-evidence` (`audio/<denúncia>/…`); sem políticas de leitura/escrita para usuários (só service role); admin ouve por link assinado emitido por RPC auditada. `report_evidence` guarda caminho, pergunta, `evidence_status` (`pendente`, `copiada`, `indisponivel`, `expirada`) e `purge_after` = cópia + 85 dias (prazo duro: 90). Mecanismo em §5.1.
- Novos códigos de erro: `prompt_required`, `prompt_limit`, `prompt_duplicate`, `answer_not_allowed`, `audio_limit`, `audio_invalid`, `audio_too_long`, `audio_too_short`, `audio_too_large`, `invalid_option`, `height_invalid`, `profession_invalid`, `daily_like_limit`, `game_limit`, `game_expired`, `question_unavailable`.

### 5.1 Operações de arquivo (ADIADO, D-23 — só para o áudio)

SQL não copia nem apaga arquivos do Storage (apagar a linha de `storage.objects` deixa o arquivo). Por isso:

- **Fila `private.storage_jobs`** (sem acesso de cliente): operação `copy_to_evidence` | `delete`, bucket, caminho, destino, referência (denúncia/resposta/perfil), prazo (`deadline`), tentativas, `next_attempt_at`, `last_error`, `done_at`, status (`pendente`, `feito`, `falhou`).
- **Quem enfileira (SQL, na mesma transação):** `report_user` com áudio → `copy_to_evidence` e marca o original com `evidence_hold`; trocar/excluir resposta em áudio → `delete` do arquivo anterior (se houver cópia pendente, o janitor tenta copiar uma vez no mesmo ciclo e apaga o original de qualquer jeito); `private.purge_expired` (pg_cron) → `delete` da cópia para denúncia resolvida ou `purge_after` vencido, e `delete` de `staging/` com mais de 1 h.
- **Quem executa:** Edge Function `storage-janitor` (service role) pela API do Storage: copia/apaga e **confere** o resultado (copy → download do destino OK; delete → download 404 e listagem vazia); só então marca `feito` e atualiza a evidência. Chamada por pg_cron a cada 5 min via `pg_net` (`net.http_post`, segredo no Vault). **`pg_net` é extensão nova** (vem no Supabase local e no hospedado, sem custo; registrada no DECISION-LOG e no COST-ESTIMATE) e também logo após a denúncia. Idempotente (apagar o que já não existe = `feito`).
- **Falha e prazos:** espera crescente limitada a **2 h** entre tentativas (1, 5, 30 min, depois a cada 2 h), sem limite de tentativas até o prazo do job. Cópia: prazo 24 h → `indisponivel`. Exclusão de cópia: começa no dia 85 (ou na resolução); acesso negado a partir do dia 85; se o arquivo ainda existir no **dia 88**, alerta crítico no painel admin. Procedimento manual sem custo (dia 88–90): admin apaga pelo Supabase Studio/CLI (`storage rm`) e o próximo ciclo do janitor confere o 404 e marca `expirada`. Cada `feito`/`indisponivel`/alerta grava `admin_audit` sem conteúdo. A denúncia nunca é desfeita por falha da cópia.
- **Monitoramento:** painel admin mostra jobs atrasados (> 2 h) e alertas críticos; `storage-janitor` registra a última execução (alerta se > 30 min sem rodar).
- **Exclusão de conta:** `delete-account` (que já apaga fotos pela API do Storage) passa a apagar também `profile-audio/staging/<perfil>` e `final/<perfil>` sem esperar cópias (cópia pendente → uma tentativa, depois `indisponivel`); **não** apaga `report-evidence` (C-9).
- Substitui a referência ao "N-02" (pendência sem rotina) para os arquivos deste marco.

## 6. Privacidade e LGPD (PROPOSTA; jurídico depois)

| Dado | Quem vê | Observação |
| ---- | ------- | ---------- |
| Respostas em texto, áudio | Quem pode ver o perfil (Descobrir/match) e admin (moderação, auditado) | Nunca restaurante. Áudio com link assinado curto — quem recebe o link pode baixar e repassar o arquivo nesses 10 min (limite inerente, igual a fotos; mitigação: denúncia). |
| Campos novos | Quem pode ver o perfil, só os marcados como visíveis | Intenção sempre visível (C-7). |
| Filtro de intenção | Só o dono | Não exibido a ninguém. |
| Comentário da curtida | Só quem recebeu (e admin se denunciado) | — |
| Jogo | Só os dois do match, conforme a revelação | Some com bloqueio/desfazer/exclusão (D-08). |

- Classificação: PROPOSTA — nenhum campo novo é dado sensível do art. 5º II (sem religião, política, saúde). Hábitos (cigarro, bebida, atividade) e voz: confirmação jurídica em OQ-D21-08. Voz não é usada para identificar ninguém (sem processamento biométrico).
- Base legal: execução do serviço que a pessoa escolhe preencher; tudo opcional exceto 1 resposta em texto e a intenção. Exclusão: editar/apagar a qualquer momento; exclusão de conta apaga respostas, áudio (arquivo no bucket), campos, comentários e jogos; substituir o áudio apaga o arquivo anterior (§5.1). Cópias de denúncia seguem a OQ-16; **a cópia do áudio denunciado fica até a denúncia ser resolvida, no máximo 90 dias** (C-9), e é apagada pela limpeza agendada.
- **Microfone:** `android.permission.RECORD_AUDIO` está em `blockedPermissions` no `apps/mobile/app.json` desde o M6 (minimização). Liberar é mudança de privacidade e o PR que liberar deve, no mesmo PR: atualizar `docs/M6/loja-e-juridico/GOOGLE-PLAY-SEGURANCA-DE-DADOS.md` (áudio/gravações de voz: coletado, opcional, exibido a outros usuários, apagável), a `POLITICA-DE-PRIVACIDADE.md` (áudio, finalidade, retenção) e o `CHECKLIST-REVISAO-JURIDICA.md`. Deve funcionar no Expo Go SDK 58 com `expo-audio` (o dev confere a versão embutida; o `blockedPermissions` só vale nos builds, não no Expo Go).

## 7. Moderação

- Servidor: tamanhos, listas fechadas e filtro de contatos em respostas, profissão, comentários e jogo (limite conhecido do M8C-11: ofuscações passam).
- Admin: fila por denúncia (contexto `card`/`chat`), ocultar/reexibir com nota, ações existentes; tudo em auditoria.
- Ocultação da moderação **não volta com edição** do autor (texto, profissão; áudio regravado ADIADO, D-23): continua oculto até o admin reexibir (QA PR #40 P1). Depois de uma ocultação a pessoa fica **em revisão** por 30 dias (texto livre novo/editado e áudio novo nascem ocultos até o admin aprovar) e o mesmo texto ocultado, com qualquer variação de maiúsculas/acentos/pontuação, nasce oculto em qualquer lugar (PROPOSTA, DECISION-LOG M9A1-03).
- **Áudio sem moderação automática** (risco R-D21-03): só denúncia + escuta do admin.
- Comentário antes do match é contato sem consentimento (risco R-D21-02): 140 caracteres, filtro, denúncia e bloqueio no card.

## 8. Marco 9 — APROVADO (D-22)

Sem custo (Supabase local; bucket dentro do plano gratuito — 1 MB por perfil), sem serviço novo. PRs com QA + Gatekeeper:

| PR | Escopo | Histórias |
| -- | ------ | --------- |
| M9-A backend | Catálogos + seed, fila `storage_jobs` + Edge Functions `finalize-profile-audio` e `storage-janitor` (pg_cron + pg_net), `delete-account` com `profile-audio`, respostas, detalhes, enum de intenção e score, filtro, contador diário, curtida com comentário, jogo, bucket `profile-audio` + RPC de link assinado, moderação do admin, denúncia/evidência, exclusão/retenção, pgTAP (inclui concorrência do limite e não vazamento do jogo) | US-52..71 (servidor) |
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

Virada do dia (23:59:59 × 00:00:00 America/Recife); 26 curtidas paralelas; limite pela API sem o app; curtida com comentário conta 1; jogo: ler pela API antes da revelação não traz a resposta do outro; bloqueio/desfazer match no meio do jogo; não lidas inalteradas; áudio: tipo/tamanho falsos, 31 s e 3 min pela API (inclusive com `mvhd` adulterado), taxa de bits baixa, `stsz`≠`stts` e offsets de `stco` fora do `mdat`; arquivos: depois de cada job, conferir pela API do Storage (download 404 + listagem vazia) — resolução, dias 85/88/90 (relógio adiantado: acesso negado e exclusão a partir do dia 85, alerta crítico no dia 88 se o arquivo ainda existir, arquivo ausente antes do dia 90), staging > 1 h, substituição, exclusão de conta; falha simulada do Storage → denúncia registrada, evidência `pendente` → `indisponivel` em 24 h; Storage falhando sempre na exclusão → acesso negado no dia 85, alerta crítico no dia 88, arquivo ausente antes do dia 90 quando o Storage volta; cópia falha + troca/exclusão do áudio ou da conta → original ausente (API) e evidência `indisponivel`; intervalo entre tentativas ≤ 2 h; pgTAP: políticas do bucket `report-evidence` (usuário não lê, não lista, não grava; admin só por RPC auditada) e enfileiramento dos jobs; negar microfone, link assinado para bloqueado/inativo/fora do feed, link vencido, arquivo apagado ao substituir e ao excluir conta; TalkBack e sem autoplay; campo oculto ausente nas RPCs; nenhuma RPC do painel do restaurante traz os dados novos; conteúdo oculto pela moderação ausente para outros; dados só sintéticos (regra 9).

## 11. Fora de escopo

Mensagens de voz no chat (não pedido), vídeo, transcrição automática, moderação automática, verificação por selfie, curtidas pagas/extras, lista "quem curtiu você", filtros além da intenção, push.

## 12. OPEN QUESTIONS

| ID | Pergunta |
| -- | -------- |
| OQ-D21-01 | **Padrão PROPOSTA adotado, aguarda confirmação do dono:** `conhecer_pessoas` → `ainda_descobrindo` (coerente com C-7) + confirmação única. |
| ~~OQ-D21-02~~ | **FECHADA (C-7):** obrigatória e visível. |
| ~~OQ-D21-03~~ | **FECHADA (C-7):** amizade só vê e é vista por amizade. |
| ~~OQ-D21-04~~ | **FECHADA (C-8):** aparece primeiro no feed, com o comentário; sem lista. |
| OQ-D21-05 | A pessoa pode desligar comentários antes do match? (PROPOSTA: não nesta versão; denúncia e bloqueio.) |
| OQ-D21-06 (ADIADA, D-23) | Transcrição/legenda do áudio: sem (PROPOSTA; a pergunta fica em texto), texto manual opcional do autor, ou serviço pago (não aprovado)? |
| OQ-D21-07 | Coletar nome da instituição de ensino (PROPOSTA: não)? |
| OQ-D21-08 | Jurídico: hábitos (cigarro/bebida/atividade) e voz como dados não sensíveis; texto da política e da segurança de dados. (PROPOSTA: tratar como não sensíveis; revisar antes do beta.) |
| OQ-D21-09 | Anti-perfil falso: verificação por selfie exige serviço pago/ML (não aprovado). Alternativa sem custo (ex.: verificação manual pelo admin) ou adiar? (PROPOSTA: adiar.) |
| OQ-D21-10 | 25/dia **FECHADO (C-6)**; jogo: 1 aberto / 3 por dia / 7 dias segue PROPOSTA. |
| OQ-D21-11 | Outros campos viram filtro depois (altura, filhos, hábitos)? (PROPOSTA: não neste marco.) |
| OQ-D21-12 | Avisos de curtida com comentário e de pergunta do jogo dependem de push (FCM, PENDENTE DE APROVAÇÃO). (PROPOSTA: sem push; só no app.) |
| OQ-D21-14 | Para `amizade`, o "quero conhecer" (gênero) continua valendo (PROPOSTA) ou é ignorado? |
| OQ-M9E-01 | O jogo não tem tempo real (as tabelas não são lidas direto; só RPC): o app atualiza ao abrir o jogo e depois de cada ação. Basta, ou queremos aviso em tempo real (exige canal/broadcast novo no backend)? (PROPOSTA: basta no piloto.) |
| OQ-M9E-02 | Jogo ocultado inteiro pelo admin some da lista (`get_icebreaker_games`) mas ocupa o limite do dia (P3-GK3); o app então pode mostrar "Mandar uma pergunta" e receber `game_limit`, que vira a frase neutra "Por agora não dá…". Aceitável (PROPOSTA: sim — não revela a moderação)? |

**Nomenclatura dos PRs do app (GK #43 GK-P3-1):** M9-B = PR #43 (perfil/onboarding + parte do Descobrir); M9-C (áudio) ADIADO (D-23); **M9-E** = PR do chat (`feat/m9e-app-jogo-chat`), que também entrega o restante do M9-D (US-62 filtro de intenção e US-65 comentário no topo do chat); o painel de moderação (M9-F) saiu no PR #42.
| ~~OQ-D21-13~~ | **FECHADA (C-9):** até resolver a denúncia, máx. 90 dias. |
