# M13 — Identidade gastronômica gerada (requisitos)

Data: 2026-12-24. Autor: PO (agente). Origem: pedido do dono **D-35** ("continuar o desenvolvimento para preencher as lacunas vistas"); a lacuna é o pilar 1 do Product Brief ("Identidade gastronômica"), que hoje existe só como listas de cozinhas e estilos, sem uma leitura curta de quem a pessoa é à mesa.

**Estado do documento:** formato e OQ-M13-01..03 **CONFIRMADOS pelo dono em 2026-12-24 (D-37)**; textos dos arquétipos, do sufixo e das tendências, texto do `SIGNUP_VISIBILITY_NOTICE` e regra do estilo desconhecido **CONFIRMADOS (D-38)**; modelos da explicação, avisos do perfil próprio e dicas de "Mostrar no perfil" continuam PROPOSTA; implementação **AUTORIZADA** pelo dono (D-10/D-35, GK63-1) no PR #63 (`feat/m13-identidade`), sem custo e sem serviço externo; os itens PROPOSTA acima seguem PENDENTES DE APROVAÇÃO. Sem migração: consequência técnica da D37-03, validada pelo Arquiteto (não é fala do dono).

Rótulos usados: **CONFIRMADO** (dito pelo dono ou já no código da `main` 95e3d79), **PROPOSTA** (desenho do PO, revisável), **HIPÓTESE** (suposição a validar no beta), **PENDENTE DE APROVAÇÃO** (precisa do dono), **OPEN QUESTION** (decisão do dono; as do M13 foram respondidas, §9).

## 1. Fontes e lacunas de evidência

| Fonte | Uso | Estado |
| ----- | --- | ------ |
| D-35 (DECISIONS-M0) | Pedido de preencher lacunas | CONFIRMADO |
| Product Brief, pilar 1 "Identidade gastronômica" (resumo do Pitch v3) | Justifica a feature | CONFIRMADO |
| Pitch v3.0 (D-04) | Referência vigente | **Não lido.** Está fora do repositório (PRODUCT-SOURCE-REGISTER) e o agente não tem acesso aos arquivos do Projeto nesta sessão. Nada deste documento cita o pitch além do resumo do Brief. |
| Formato "Explorador Nordestino · tendência japonesa" | Exemplo do pedido do orquestrador | Substituído pelo formato "Paladar …" (§3.1), CONFIRMADO na D-37. |
| Catálogos e limites (`20261211010000_onboarding.sql`) | Entradas das regras | CONFIRMADO no código |
| Bloco `food`: `private.profile_food_block`, definição vigente em `20261223050000_m11c3_reasons_visibility.sql` (filtro `active`, ordem `k.position`); criado em `20261223040000_m11c1_profile_food.sql` | Fonte visível ao visualizador | CONFIRMADO no código |
| D-26/D-28/D-29/D-30/D-33 | Visibilidade | CONFIRMADO |
| D-37 (dono, 2026-12-24) | Formato "Paladar …", favoritos e preço fora, visibilidade pelas fontes | CONFIRMADO |
| D-38 (dono, 2026-12-24) | Textos dos rótulos, aviso do cadastro, estilo desconhecido sem cozinha = sem rótulo | CONFIRMADO |

Fatos do código (CONFIRMADO): cozinhas 3–10 por perfil, estilos 1–7, faixa de preço 1–4 obrigatória, favoritos 0–5. As listas são gravadas **ordenadas por chave** (`array_agg(distinct … order by …)`): não existe ordem de preferência da pessoa, então nenhuma regra pode usar "a cozinha que ela escolheu primeiro". O bloco `food` do feed e do card traz a **lista completa** das cozinhas e estilos que o candidato deixou visíveis (itens de catálogo inativos fora, M11C3-01), mais as flags `common`, que dependem de quem vê.

## 2. Objetivo

- **O1 (PROPOSTA):** mostrar, no perfil e no card do Descobrir, um rótulo curto que resume o jeito de comer e sair da pessoa, para dar assunto e reforçar que a comida é o eixo do app (Brief, pilar 1).
- **O2 (CONFIRMADO como regra do projeto):** explicável e por regras fixas, sem ML (CLAUDE.md, escopo do MVP: "ML fora").
- **O3 (PROPOSTA):** o rótulo não revela nada que quem vê já não receba da API (§5).
- **Métrica (HIPÓTESE):** o rótulo ajuda a puxar a primeira mensagem. Medida no formulário do teste fechado (seção A, `docs/M6/TESTE-FECHADO.md`) com uma pergunta nova; nenhum evento novo de analytics neste marco (§8).

## 3. Regras determinísticas

### 3.1 Formato (CONFIRMADO, D-37; textos das listas CONFIRMADOS, D-38)

```
<Arquétipo>[ nordestino][ · tendência <tendência>]
```

- O arquétipo é sempre "Paladar …". **Motivo:** o gênero é dado sensível e nunca vira rótulo público (OQ-06). Um substantivo de pessoa ("Explorador"/"Exploradora") ou revela o gênero ou erra o gênero de alguém. O adjetivo concorda com "paladar", não com a pessoa.
- Separador "·" só na tela; a leitura em voz usa vírgula (§6).
- Textos originais do Meet & Eat, voz de `docs/BRAND/README.md` (caloroso, direto). Nada copiado de outro app (regra 10).

### 3.2 Entradas (PROPOSTA)

Calculado **só** a partir do bloco `food` que o visualizador recebe para aquele perfil:

- `C` = chaves de `food.cuisines` (vazio se o campo não veio, ou seja, se `cuisines` não está em `visible_fields`).
- `S` = chaves de `food.outing_styles` (vazio se não veio).
- `S_k` = `S` ∩ {os 7 estilos da versão 1 das regras: `jantar_romantico`, `boteco`, `brunch`, `almoco`, `cafe`, `happy_hour`, `experiencia_gastronomica`}. Só `S_k` entra nas condições de A2–A5 e na linha "sem rótulo" (GK62-1).
- `b` = número de itens em `C` (inclui cozinhas desconhecidas, A-3).
- Flags `common` são **ignoradas**: o rótulo é o mesmo para qualquer visualizador.

**Normalização da entrada (PROPOSTA, Arquiteto A-3):**

- Assinatura: `foodIdentity(food: Pick<ProfileFood, 'cuisines' | 'outing_styles'> | null | undefined)`. O tipo impede passar preço, horários, favoritos, gênero ou intenção (M13-04/08/10). `foodIdentity(null)` e `foodIdentity(undefined)` devolvem `null` (`Candidate.food` pode ser `null`, `previewCandidate`).
- Chave ausente, `null` e `[]` valem o mesmo: conjunto vazio. `[]` acontece quando o campo está visível mas todos os itens foram desativados no catálogo.
- **Comparação exata de chaves (QA62-7):** sem mudar maiúsculas, sem aparar espaços, sem tirar acentos. `"Japonesa"` ou `" japonesa"` é chave desconhecida. O servidor já manda as chaves do catálogo em minúsculas (`check (key ~ '^[a-z][a-z0-9_]*$')`).
- Duplicatas são toleradas e contadas uma vez (`C` e `S` são conjuntos).
- Chave desconhecida é tolerada. Cozinha desconhecida conta para `b` e não entra em família nenhuma (M13-12). Estilo desconhecido fica fora de `S_k`: não conta para nada.
- **Totalidade (GK62-1):** para qualquer entrada, a função devolve um resultado definido (um arquétipo ou `null`).

Não entram: favoritos (CONFIRMADO, D-33 e D37-02), faixa de preço (CONFIRMADO, D37-04), restrições alimentares (`dietary_private`, sensível, OQ-06b), gênero, "quero conhecer", intenção, agenda, bio, respostas, localização.

### 3.3 Arquétipo — lista fechada (regras PROPOSTA; textos CONFIRMADOS, D38-01)

Avaliar em ordem; vale a primeira linha verdadeira.

| # | Condição | Texto |
| - | -------- | ----- |
| A1 | `b ≥ 7` | Paladar explorador |
| A2 | `S_k` contém `boteco` ou `happy_hour`, e não contém `jantar_romantico` nem `experiencia_gastronomica` | Paladar boêmio |
| A3 | `S_k` contém `experiencia_gastronomica` | Paladar apreciador |
| A4 | `S_k` contém `jantar_romantico` | Paladar romântico |
| A5 | `S_k` não vazio e `S_k` ⊆ {`brunch`, `cafe`, `almoco`} | Paladar diurno |
| A6 | `C` não vazio e `b ≤ 4` | Paladar certeiro |
| A7 | `C` não vazio (`b` = 5 ou 6) | Paladar versátil |
| — | `C` vazio e `S_k` vazio | **sem rótulo** (`null`; nada é exibido, nem texto de lugar) |

Com `S_k` não vazio, A2–A5 cobrem todas as combinações dos 7 estilos; A6/A7 valem quando `S_k` é vazio (estilos ocultos ou só estilos desconhecidos).

**Estilo desconhecido com `C` vazio → sem rótulo (CONFIRMADO, D38-03; origem GK62-1).** Motivo: um estilo que não está na versão das regras não tem texto aprovado; escolher um arquétipo para ele seria inventar uma caracterização que ninguém revisou. Quando o estilo novo for mapeado (PR com versão + 1), o rótulo passa a existir. Alternativa recusada: cair num arquétipo genérico (ex.: "Paladar versátil"), que diria algo sobre a pessoa sem base nas regras.

### 3.4 Sufixo regional (regra PROPOSTA; texto CONFIRMADO, D38-01)

Acrescenta " nordestino" ao arquétipo quando `nordestina` ∈ `C`. Ex.: "Paladar boêmio nordestino".

### 3.5 Tendência — lista fechada (regras PROPOSTA; textos CONFIRMADOS, D38-01)

**Ressalva (GK62-11, GK63-2) — fonte dos textos:** mensagem do coordenador ao dono no chat, enviada em 24/12/2026 antes da pergunta da D-38, com os arquétipos e suas condições, o sufixo "nordestino", a linha de tendências "Exemplos: "tendência asiática", "japonesa", "latina", "mediterrânea", "italiana", "do mar", "verde", "vegana", "de brasa e petisco", "de churrascaria" e "doce"" e o exemplo completo "Paladar apreciador nordestino · tendência do mar"; a pergunta em si mostrou as famílias, "uma cozinha específica" e o exemplo "Paladar apreciador nordestino · tendência do mar" (QA63-6). Mostrados (fonte literal acima): todas as famílias (asiática, latina, mediterrânea, do mar, verde, de brasa e petisco, doce) e, por cozinha, "japonesa", "italiana", "do mar", "vegana", "de churrascaria" e "doce". Não mostrados: "chinesa", "mexicana", "peruana", "portuguesa", "árabe", "de pizzaria", "vegetariana", "de hamburgueria" e "de petisco"; ficam **CONFIRMADOS por extensão**, com a ressalva de reconfirmação na demonstração no aparelho (GK62-11, GK63-2).

Sobre `C' = C \ {nordestina}`:

1. Contar quantas chaves de `C'` caem em cada família da tabela.
2. Vence a família com mais chaves; empate → a de menor número de ordem.
3. Se a família vencedora tem **2 ou mais** chaves em `C'`, usar o texto da família; se tem **1**, usar o texto da chave.
4. `C'` vazio → sem tendência.
5. **Família vencedora com 0 chaves** (todas as cozinhas de `C'` são desconhecidas, sem família) → sem tendência (GK62-1).
6. Chave de catálogo sem família (cozinha nova cadastrada pelo admin) conta para `b`, mas não para a tendência.

| Ordem | Família (`FamilyKey`) | Chaves (`CuisineKey`) | Texto da família (≥ 2) | Texto da chave (1), na ordem das chaves |
| ----- | --------------------- | --------------------- | ---------------------- | --------------------------------------- |
| 1 | Asiática (`asiatica`) | `japonesa`, `chinesa` | asiática | japonesa / chinesa |
| 2 | Latina (`latina`) | `mexicana`, `peruana` | latina | mexicana / peruana |
| 3 | Mediterrânea (`mediterranea`) | `italiana`, `pizza`, `portuguesa`, `arabe` | mediterrânea | italiana / de pizzaria / portuguesa / árabe |
| 4 | Mar (`mar`) | `frutos_do_mar` | do mar (*) | do mar |
| 5 | Verde (`verde`) | `vegetariana`, `vegana` | verde | vegetariana / vegana |
| 6 | Brasa e petisco (`brasa_petisco`) | `churrasco`, `hamburguer`, `petiscos` | de brasa e petisco | de churrascaria / de hamburgueria / de petisco |
| 7 | Doce (`doce`) | `cafe_doces` | doce (*) | doce |

(*) Famílias de uma chave só nunca chegam a 2 na versão 1; o texto de família existe para o `Record<FamilyKey, string>` ser exaustivo e é igual ao da chave.

`CuisineKey` (PROPOSTA, GK62-8) = união fechada das 15 chaves acima. `nordestina` não é `CuisineKey`: ela só gera o sufixo (§3.4). Hoje o código só tem `FoodCatalogItem.key: string`; o tipo é novo no shared.

- A ordem das famílias é um desempate fixo e arbitrário (**HIPÓTESE**: empates com todas as famílias em 1 serão comuns, e o rótulo vai puxar para "asiática"/"latina"; avaliar no beta).
- `arabe` em "Mediterrânea" é simplificação (**PROPOSTA**, revisável).

### 3.6 Exemplos (verificáveis; oráculo do M13-01a e do M13-01b)

Chaves esperadas da função (shared) e textos esperados do formatador (mobile). `t` = `tendency`; "empate" = `tie`.

| # | `C` | `S` | `archetype` | `regional` | `tendency` | `basis` | Texto visual | Texto de leitura (a11y) |
| - | --- | --- | ----------- | ---------- | ---------- | ------- | ------------ | ----------------------- |
| 1 | nordestina, frutos_do_mar, japonesa, cafe_doces | boteco, brunch | A2 | true | cuisine:japonesa, empate | both | Paladar boêmio nordestino · tendência japonesa | Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa |
| 2 | frutos_do_mar, nordestina, italiana, petiscos | jantar_romantico, boteco | A4 | true | cuisine:italiana, empate | both | Paladar romântico nordestino · tendência italiana | Identidade gastronômica: Paladar romântico nordestino, tendência italiana |
| 3 | nordestina, japonesa, chinesa, italiana, pizza, petiscos, churrasco | almoco | A1 | true | family:asiatica, empate | both | Paladar explorador nordestino · tendência asiática | Identidade gastronômica: Paladar explorador nordestino, tendência asiática |
| 4 | cafe_doces, vegetariana, arabe, japonesa | cafe, brunch | A5 | false | cuisine:japonesa, empate | both | Paladar diurno · tendência japonesa | Identidade gastronômica: Paladar diurno, tendência japonesa |
| 5 | (oculto) | experiencia_gastronomica | A3 | false | null | styles | Paladar apreciador | Identidade gastronômica: Paladar apreciador |
| 6 | italiana, pizza, mexicana | (oculto) | A6 | false | family:mediterranea, sem empate | cuisines | Paladar certeiro · tendência mediterrânea | Identidade gastronômica: Paladar certeiro, tendência mediterrânea |
| 7 | (oculto) | (oculto) | — | — | — | — | (resultado `null`: nada) | (nada) |
| 8 | (oculto) | estilo_novo | — | — | — | — | (resultado `null`: nada; `S_k` vazio) | (nada) |
| 9 | (oculto) | brunch, estilo_novo | A5 | false | null | styles | Paladar diurno | Identidade gastronômica: Paladar diurno |
| 10 | nordestina, cozinha_nova_1, cozinha_nova_2 | (oculto) | A6 | true | null (família vencedora com 0) | cuisines | Paladar certeiro nordestino | Identidade gastronômica: Paladar certeiro nordestino |
| 11 | cozinha_nova_1, cozinha_nova_2, japonesa | estilo_novo | A6 | false | cuisine:japonesa, sem empate | cuisines | Paladar certeiro · tendência japonesa | Identidade gastronômica: Paladar certeiro, tendência japonesa |

Na linha 3, Asiática (2) empata com Mediterrânea (2) e Brasa e petisco (2); vence a de menor ordem.

**Quem monta as strings (PROPOSTA, QA62-1):** o shared só devolve chaves. O mobile tem `formatFoodIdentity(result, mode: 'visual' | 'a11y'): string | null` (`apps/mobile/src/lib/food-identity-text.ts`), que usa os `Record`s de texto (§3.9.1):

- `visual` = `<arquétipo>` + (`regional` ? `" nordestino"` : `""`) + (`tendency` ? `" · tendência " + <texto>` : `""`). O separador é espaço, ponto médio (U+00B7), espaço.
- `a11y` = `"Identidade gastronômica: "` + `<arquétipo>` + (`regional` ? `" nordestino"` : `""`) + (`tendency` ? `", tendência " + <texto>` : `""`). Sem "·"; vírgula e espaço no lugar.
- `result = null` → `null` (nada é desenhado).

### 3.7 Onde aparece (PROPOSTA; ajustado pelo Arquiteto, A-1)

Só nestas quatro telas, que já recebem o bloco `food`:

1. Cartão do Descobrir (`CandidateCard`, `get_discovery_feed`): uma linha abaixo da linha de cozinhas (M11C2-01). O cartão é **um nó acessível único** (`accessibilityLabel={summary}`); o rótulo entra no `summary` como **um item** do array, logo depois de `cuisineLine.a11y` (ou, sem linha de cozinhas, depois de "foto N de T"/compatibilidade) e antes dos motivos, com a string exata de `formatFoodIdentity(result, 'a11y')` ("Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa"). O `summary` continua juntando os itens com `". "` (`join('. ')`), então o trecho fica "…<linha de cozinhas>. Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa. <primeiro motivo>…". O `Text` visual não recebe foco próprio. **Sem** "Por que este rótulo?" no cartão.
2. Perfil aberto do Descobrir (`ProfileDetail` a partir da linha do feed): no início do bloco food, antes das cozinhas.
3. Pré-visualização do próprio perfil ("Ver como os outros me veem", `get_profile_card(self)`): igual ao que os outros veem.
4. Perfil próprio (`(tabs)/profile.tsx`): ver §3.7.1.

Não aparece em Matches, na tela do match nem no chat (hoje nenhuma delas exibe o bloco food; o chat recebe o bloco só para a curtida comentada e não o exibe). Mostrar ali é tela nova, fora do M13 (OQ-M13-04, §9). Também nunca no painel do restaurante, no admin (fora o que o admin já lê), em push, na tela bloqueada ou em e-mail.

#### 3.7.1 Perfil próprio (PROPOSTA, Arquiteto A-2 opção (a); estados do QA62-2/QA62-3)

- **Rótulo público do dono:** sempre `foodIdentity(get_profile_card(self).food)`, o mesmo da pré-visualização e o que os outros veem quando a conta está ativa. O perfil próprio carrega o card ao ganhar foco (uma chamada a mais). Nunca há rótulo calculado a partir de `food_profiles` (dados privados).
- **Estado de cada campo** (helper `foodIdentityFieldStates(food)` no shared, só usado no perfil próprio): `cuisines` ∈ {**oculto** = chave ausente no card; **vazio** = presente com `null` ou `[]` (os itens escolhidos saíram do catálogo ativo — a pessoa tinha ao menos 3 no cadastro); **ok** = ao menos uma cozinha}. `outing_styles` ∈ {**oculto**; **vazio**; **não mapeado** = só estilos fora de `S_k`; **ok** = `S_k` não vazio}. A função do rótulo continua tratando ausente = `null` = `[]` (M13-17); só este helper distingue, e só para o dono.

**Textos (lista fechada, PROPOSTA, PENDENTE DE APROVAÇÃO do dono).** O antigo H-inativo saiu (QA62-8): o estado que ele cobria não acontece no app.

| ID | Texto |
| -- | ----- |
| H-parcial | É assim que os outros veem. |
| H-nulo | Sua identidade gastronômica não aparece para ninguém agora. |
| F-c-oculto | Suas cozinhas estão ocultas em Perfil > O que aparece no perfil. |
| F-c-vazio | As cozinhas que você escolheu saíram da lista do app. Escolha de novo para elas contarem. |
| F-s-oculto | Seu estilo de saída está oculto em Perfil > O que aparece no perfil. |
| F-s-vazio | Os estilos de saída que você escolheu saíram da lista do app. Escolha de novo para eles contarem. |
| F-s-nao-mapeado | Os estilos de saída que você escolheu ainda não fazem parte da identidade gastronômica. |
| E-falha | Não deu para carregar sua identidade gastronômica. (+ botão "Tentar de novo") |

**Tabela de estados** (a conta é sempre ativa aqui, ver "Conta não ativa" abaixo). O aviso = cabeçalho + frase de cada campo que não está ok, na ordem cozinhas → estilos. **"Por que este rótulo?" aparece em toda célula com rótulo** (as 6 primeiras), inclusive as parciais; a explicação usa a fonte `cuisines` ou `styles` da §3.8 (QA62-10, M13-14). Nas 6 células com `null` não há botão.

| `cuisines` | `outing_styles` | Resultado | O que aparece |
| ---------- | --------------- | --------- | ------------- |
| ok | ok | rótulo, `both` | rótulo + "Por que este rótulo?" (sem aviso) |
| ok | oculto | rótulo, `cuisines` | rótulo + "Por que este rótulo?" + H-parcial + F-s-oculto |
| ok | vazio | rótulo, `cuisines` | rótulo + "Por que este rótulo?" + H-parcial + F-s-vazio |
| ok | não mapeado | rótulo, `cuisines` | rótulo + "Por que este rótulo?" + H-parcial + F-s-nao-mapeado |
| oculto | ok | rótulo, `styles` | rótulo + "Por que este rótulo?" + H-parcial + F-c-oculto |
| vazio | ok | rótulo, `styles` | rótulo + "Por que este rótulo?" + H-parcial + F-c-vazio |
| oculto | oculto | `null` | H-nulo + F-c-oculto + F-s-oculto |
| oculto | vazio | `null` | H-nulo + F-c-oculto + F-s-vazio |
| oculto | não mapeado | `null` | H-nulo + F-c-oculto + F-s-nao-mapeado |
| vazio | oculto | `null` | H-nulo + F-c-vazio + F-s-oculto |
| vazio | vazio | `null` | H-nulo + F-c-vazio + F-s-vazio |
| vazio | não mapeado | `null` | H-nulo + F-c-vazio + F-s-nao-mapeado |

Toda frase é verdadeira na célula em que aparece: "oculto" só quando a chave está ausente; "saíram da lista" só com `[]`/`null` (o bloco só traz itens ativos); "ainda não fazem parte" só para estilo ativo fora das regras (QA62-2).

**Outros estados (QA62-3):**

- **Carregando** (primeira carga ao ganhar foco): a área da identidade fica vazia, sem texto e sem aviso, até a resposta chegar. Nenhum aviso de rótulo nulo antes da resposta (sem *flash*).
- **Recarga em andamento depois de um sucesso** (QA62-9): **o rótulo, o botão e o aviso anteriores continuam visíveis** até a resposta chegar; então a tela passa ao novo estado da tabela (ou ao E-falha, se falhar). Motivo: esvaziar a área a cada volta de foco faria o conteúdo piscar e tiraria o TalkBack do lugar; o estado anterior fica na tela só durante a chamada, e a resposta (ou a falha) o substitui, então nenhum rótulo antigo permanece depois que se sabe o resultado. Sem texto novo de carregamento.
- **Falha na primeira carga:** só E-falha. Sem rótulo, sem aviso, sem plano B privado.
- **Falha num recarregamento depois de um sucesso:** **troca pelo E-falha** (o rótulo anterior, mantido durante a chamada, sai). Motivo: as entradas mudam em outras telas (gostos, "O que aparece no perfil") que devolvem o foco para cá; manter o rótulo antigo com "É assim que os outros veem" poderia afirmar algo que já não é verdade. Alternativa recusada: manter o último rótulo com um aviso discreto, porque a frase de cabeçalho continuaria podendo ser falsa.
- **Conta não ativa: estado inalcançável (QA62-8).** O perfil próprio e a pré-visualização ficam em `(tabs)`, que só abre com `status === 'active'` (guarda `Stack.Protected` em `apps/mobile/src/app/_layout.tsx`); `suspended`, `underage` e `deleted` vão para a tela `blocked`, e `pending_onboarding` para o cadastro. `banned` existe no banco (`20261212000000_admin_trust.sql`), mas não está no `ProfileStatus` do app (`apps/mobile/src/lib/auth.ts`) e não abre `(tabs)` (QA62-11). A falta de rota útil para a conta `banned` é anterior ao M13 e está no BACKLOG (QA62-12). Por isso não há texto nem critério para este caso. O `private.profile_food_block` não confere o status quando quem vê é o próprio dono (m11c3, linhas 162–166), mas isso não chega à interface. **Dependência:** se a guarda de `_layout.tsx` mudar e `(tabs)` passar a abrir com outra situação, este estado precisa ser especificado de novo antes.
- **Alternativa recusada (b):** calcular um rótulo privado a partir de `food_profiles` cruzado com o catálogo ativo (`loadCatalog`, `active = true`). Recusada porque cria uma segunda fonte de dados, pode divergir do rótulo público (item desativado, ordem de versões) e mostraria ao dono um rótulo que ninguém vê.

### 3.8 Explicação — lista fechada versionada (PROPOSTA, GK62-2/GK62-3)

**Onde há o botão "Por que este rótulo?":** só no perfil aberto do Descobrir, na pré-visualização do próprio perfil e no perfil próprio. **Não** no cartão do Descobrir (nó acessível único, §3.7).

**Como abre:** expande em linha, logo abaixo do botão (sem modal). O botão tem `accessibilityState.expanded`; o foco do TalkBack **fica no botão** ao abrir e ao fechar, e a explicação vem logo depois dele na ordem de leitura. Sem animação (M13-A5).

**Montagem:** uma linha por parte presente no resultado, na ordem arquétipo → sufixo → tendência → fonte, a partir do mesmo bloco `food` do rótulo. `{quem}` é "você mostra" (perfil próprio e pré-visualização) ou "esta pessoa mostra" (perfil aberto de outra pessoa). Verbo único: **"mostra"** (nunca "curte" ou "é"), porque o texto descreve o que está visível no perfil, não a pessoa.

| Chave | Modelo |
| ----- | ------ |
| A1 | Paladar explorador: {quem} 7 cozinhas ou mais. |
| A2 | Paladar boêmio: {quem} boteco descontraído ou happy hour entre os estilos de saída. |
| A3 | Paladar apreciador: {quem} experiência gastronômica entre os estilos de saída. |
| A4 | Paladar romântico: {quem} jantar romântico entre os estilos de saída. |
| A5 | Paladar diurno: entre os estilos de saída que contam para o rótulo, {quem} só brunch, café ou almoço. |
| A6 | Paladar certeiro: {quem} até 4 cozinhas. |
| A7 | Paladar versátil: {quem} 5 ou 6 cozinhas. |
| regional | Nordestino: {quem} a cozinha nordestina. |
| tendência por família, sem empate | Tendência {texto da família}: é o grupo com mais cozinhas na lista, sem contar a nordestina. |
| tendência por família, com empate | Tendência {texto da família}: empatou com outro grupo em número de cozinhas, sem contar a nordestina, e veio primeiro numa ordem fixa. |
| tendência por chave, sem empate | Tendência {texto da chave}: é a única cozinha da lista, sem contar a nordestina, que entra num grupo. |
| tendência por chave, com empate | Tendência {texto da chave}: nenhum grupo tem mais de uma cozinha na lista, sem contar a nordestina; esta veio primeiro numa ordem fixa. |
| fonte `both` | Calculado a partir das cozinhas e do estilo de saída que {quem} no perfil. |
| fonte `cuisines` | Calculado a partir das cozinhas que {quem} no perfil. |
| fonte `styles` | Calculado a partir do estilo de saída que {quem} no perfil. |

`tie` = outra família tem a mesma contagem máxima (QA62-4). `basis` (fonte) = `both` se `C` e `S_k` não vazios; `cuisines` se só `C`; `styles` se só `S_k`. Isso corrige o texto anterior, que falava de cozinhas e estilo mesmo com um só visível.

Exemplo (perfil próprio, §3.6 linha 1): "Paladar boêmio: você mostra boteco descontraído ou happy hour entre os estilos de saída. Nordestino: você mostra a cozinha nordestina. Tendência japonesa: nenhum grupo tem mais de uma cozinha na lista, sem contar a nordestina; esta veio primeiro numa ordem fixa. Calculado a partir das cozinhas e do estilo de saída que você mostra no perfil."

Estes modelos fazem parte da versão das regras (§3.9.1) e ficam PROPOSTA, PENDENTES DE APROVAÇÃO do dono (não foram mostrados na D-38).

### 3.9 Implementação (PROPOSTA — validada pelo Arquiteto no PR #62, com A-1..A-4)

Função pura em `packages/shared`, usada pelo app:

```ts
foodIdentity(food: Pick<ProfileFood, 'cuisines' | 'outing_styles'> | null | undefined): {
  version: typeof FOOD_IDENTITY_RULES_VERSION; // 1
  archetype: ArchetypeKey;                      // 'A1'..'A7'
  regional: boolean;                            // sufixo nordestino
  tendency: { kind: 'family'; key: FamilyKey; tie: boolean } | { kind: 'cuisine'; key: CuisineKey; tie: boolean } | null;
  basis: 'both' | 'cuisines' | 'styles';
} | null
```

 Sem migração: a entrada é o bloco `food` que já chega pela API (`private.profile_food_block`, única fonte, usada por `get_discovery_feed`, `get_profile_card` e `report_user`). Zero diff em `supabase/`.

#### 3.9.1 Versionamento das listas fechadas (PROPOSTA, Arquiteto A-4)

- Em `packages/shared`: `FOOD_IDENTITY_RULES_VERSION = 1` e as tabelas de arquétipos (`A1`..`A7`) e famílias (`asiatica`, `latina`, `mediterranea`, `mar`, `verde`, `brasa_petisco`, `doce`) declaradas `as const`, com chaves estáveis. A função devolve **só chaves**, nunca texto.
- No app (mobile): textos em `Record`s exaustivos — rótulo (`Record<ArchetypeKey, string>`, `Record<FamilyKey, string>`, `Record<CuisineKey, string>`, sufixo) e explicação (`Record<ArchetypeKey, string>`, regional, tendência por família/chave, `Record<Basis, string>`, `{quem}` próprio/outro) e os textos do perfil próprio (§3.7.1); o `tsc` falha se faltar algum texto.
- A versão continua 1 enquanto nada foi publicado; as mudanças deste PR (`tie`, `S_k`) entram na versão 1.
- Qualquer mudança de regra, família, ordem de desempate, lista de estilos de `S_k`, texto do rótulo ou modelo da explicação exige PR com `FOOD_IDENTITY_RULES_VERSION` + 1, este documento atualizado e o snapshot dos testes atualizado.
- Cozinha nova cadastrada pelo admin funciona sem PR (cai sem família, M13-12); colocá-la numa família exige PR com versão + 1.
- **HIPÓTESE:** durante o beta, dois APKs com versões diferentes das regras podem mostrar rótulos diferentes para o mesmo perfil. Aceitável no teste fechado. Como o rótulo não é gravado (P-6), recalcular a partir da cópia de uma denúncia usa a versão atual, não a que a pessoa viu; isso deve ser dito ao moderador (nota no painel de moderação, fora do M13).

## 4. Critérios de aceite

| ID | Critério | Estado |
| -- | -------- | ------ |
| M13-01a | Shared: para cada uma das 11 linhas da §3.6, `foodIdentity` devolve exatamente `archetype`, `regional`, `tendency` (`kind`, `key`, `tie`) e `basis` indicados (ou `null`). | PROPOSTA |
| M13-01b | Mobile: para as mesmas 11 linhas, `formatFoodIdentity(…, 'visual')` e `(…, 'a11y')` devolvem exatamente os textos das duas últimas colunas (ou `null`). | PROPOSTA |
| M13-02 | O rótulo é determinístico: mesma entrada → mesmo rótulo, em qualquer aparelho e ordem de chaves de entrada (teste com entrada embaralhada). | PROPOSTA |
| M13-03 | Todo texto exibido (rótulo, explicação e avisos do perfil próprio) pertence às listas fechadas de §3.3–3.5, §3.7.1 e §3.8; teste falha se aparecer outro texto. Sem texto livre, sem IA, sem chamada de rede. A função é total: para qualquer entrada devolve um resultado definido ou `null`. | PROPOSTA |
| M13-04 | Nenhum texto do rótulo flexiona por gênero; teste confere que a função não recebe gênero nem "quero conhecer". | PROPOSTA |
| M13-05 | Com `cuisines` fora de `visible_fields`, o rótulo não tem sufixo nordestino nem tendência, e o arquétipo sai só de `S_k` (A2–A5); com `S_k` vazio o resultado é `null` (GK62-13). | PROPOSTA |
| M13-06 | Com `outing_styles` fora de `visible_fields`, o arquétipo sai só de `C` (A1, A6, A7). | PROPOSTA |
| M13-07 | Com os dois ocultos (ou conta sem linha de visibilidade, D-26), nada é exibido no card nem no perfil de quem vê; nenhum texto de lugar. | PROPOSTA |
| M13-08 | Favoritos não entram no cálculo: tirar ou pôr favoritos do candidato ou de quem vê não muda o rótulo, antes ou depois do match (D-33, D37-02). | CONFIRMADO (regra); teste PROPOSTA |
| M13-09 | O rótulo de um candidato não depende de quem vê: dois visualizadores com gostos diferentes recebem o mesmo rótulo; quem vê trocar os próprios gostos não muda o rótulo do candidato (sem sondagem diferencial, GK56-1). | PROPOSTA |
| M13-10 | Faixa de preço, restrições alimentares, intenção, agenda e bio não alteram o rótulo (teste variando cada um). | PROPOSTA |
| M13-11 | O rótulo usa só dados presentes no bloco `food` entregue ao mesmo visualizador; revisão do Gatekeeper confirma que nenhuma nova coluna ou RPC expõe dado. | PROPOSTA |
| M13-12 | Item de catálogo desativado não conta (já sai do bloco, M11C3-01); cozinha sem família conta para `b` e não para a tendência. | PROPOSTA |
| M13-13 | Depois de editar cozinhas, estilos ou "O que aparece no perfil", o rótulo muda na próxima carga do perfil, do card e do feed (paridade com US-10). | PROPOSTA |
| M13-14 | O perfil próprio mostra o rótulo público e "Por que este rótulo?" (em toda célula com rótulo, inclusive as parciais) com a explicação dos modelos da §3.8; sem rótulo, só os avisos em texto da tabela de estados da §3.7.1. | PROPOSTA |
| M13-15 | O rótulo não aparece em Matches, na tela do match, no chat, no painel do restaurante, em push, na tela bloqueada nem em e-mail. | PROPOSTA |
| M13-16 | O rótulo não muda score, motivos, selo nem ordem do Descobrir: zero diff em `supabase/` e pgTAP 18/19 inalterados (critério do Gatekeeper). | PROPOSTA |
| M13-17 | Ausente, `null` e `[]` em `cuisines`/`outing_styles` dão o mesmo resultado; duplicatas e chaves desconhecidas são toleradas (§3.2, A-3). | PROPOSTA |
| M13-18 | `FOOD_IDENTITY_RULES_VERSION = 1` exportado do shared; a função devolve só chaves; o mapa de textos do app é exaustivo e o `tsc` falha se faltar texto (§3.9.1). | PROPOSTA |
| M13-19 | Perfil próprio: rótulo vindo de `get_profile_card(self)`; as 12 células da tabela de estados da §3.7.1 mostram exatamente o indicado; carregando = vazio sem aviso; recarga em andamento mantém o estado anterior até a resposta; falha (primeira carga ou recarga) = só E-falha; botão "Por que este rótulo?" em toda célula com rótulo; nenhum cálculo a partir de `food_profiles`. | PROPOSTA |
| M13-20 | O aviso do cadastro (`SIGNUP_VISIBILITY_NOTICE`) é igual, caractere por caractere, ao texto da §5.1; as dicas de "Mostrar no perfil" de cozinhas e estilo e a nota da tela usam os textos da §5.1. | Aviso do cadastro **CONFIRMADO (D38-02)**; dicas e nota PROPOSTA (não mostradas ao dono) |
| M13-21 | Estilo desconhecido fica fora de `S_k`; com `C` vazio e `S_k` vazio o resultado é `null`; família vencedora com 0 chaves → sem tendência; comparação de chaves exata (§3.2, §3.3, §3.5). | Regra do estilo desconhecido **CONFIRMADA (D38-03)**; resto PROPOSTA |
| M13-22 | "Por que este rótulo?" existe só no perfil aberto, na pré-visualização e no perfil próprio; abre em linha, com `expanded`, e o foco fica no botão ao abrir e ao fechar; a fonte usa o modelo de `basis` (§3.8). | PROPOSTA |

### 4.1 Testes esperados (PROPOSTA; Arquiteto, GK62 e QA62)

**shared (vitest):**
- as 11 linhas da §3.6, comparando as chaves (M13-01a);
- enumeração dos 128 subconjuntos dos 7 estilos, cada um com e sem `estilo_novo` (256 entradas de `S`), × `C` vazio, `C` de 3, `C` de 7 com `nordestina` e `C` com 1 desconhecida: a função é total e todo resultado pertence às listas fechadas (M13-03);
- entrada embaralhada e com duplicatas dá o mesmo resultado; `[japonesa, japonesa, italiana]` → `b` = 2 (M13-02);
- inverter as flags `common` não muda nada (M13-09);
- ausente, `null` e `[]` equivalentes; `foodIdentity(null)` e `foodIdentity(undefined)` → `null` (M13-17);
- comparação exata: `"Japonesa"` e `" japonesa"` são desconhecidas (M13-21);
- chave desconhecida conta para `b` e fica sem tendência; 5 desconhecidas + `japonesa` + `nordestina` → A1 (M13-12);
- `C` vazio com `S` = {estilo_novo} → `null`; `S` = {brunch, estilo_novo} → A5 (M13-21);
- **fronteiras de `b` com `S_k` vazio** (QA62-7): 4 → A6, 5 → A7, 6 → A7, 7 → A1; e com `S_k` = {boteco}: 4/5/6 → A2, 7 → A1;
- **empates** (QA62-7): todas as famílias em 1 (`{japonesa, mexicana, italiana, frutos_do_mar, vegana, churrasco, cafe_doces}`) → `cuisine:japonesa`, `tie` = true; empate em 2 (`{japonesa, chinesa, italiana, pizza}`) → `family:asiatica`, `tie` = true; 2 contra 1 de ordem menor (`{mexicana, italiana, pizza}`) → `family:mediterranea`, `tie` = false; uma só conhecida (`{japonesa}` + desconhecidas) → `cuisine:japonesa`, `tie` = false;
- só `nordestina` → A6, `regional` = true, `tendency` = null (`C'` vazio);
- `basis` nos três casos (M13-22);
- `foodIdentityFieldStates`: as 12 combinações da §3.7.1 (M13-19).

**mobile (jest):**
- `formatFoodIdentity` com as 11 linhas da §3.6, modos `visual` e `a11y` (M13-01b);
- `CandidateCard` e `ProfileDetail` (feed e pré-visualização) com rótulo, sem rótulo e sem nenhum texto de lugar (M13-07);
- `CandidateCard`: o `summary` contém exatamente `"<linha de cozinhas>. Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa. <primeiro motivo>"` para a linha 1 da §3.6; o cartão não tem botão "Por que este rótulo?" (M13-A1, M13-22);
- `ProfileDetail`: `getByLabelText` exato com a string `a11y` (M13-A1);
- explicação: "esta pessoa mostra" para outra pessoa e "você mostra" no próprio; nenhum "curte"; variantes com e sem empate (M13-03);
- `SIGNUP_VISIBILITY_NOTICE` igual ao texto da §5.1 (M13-20);
- perfil próprio: as 12 células da §3.7.1, carregando sem aviso, falha na primeira carga, recarga em andamento depois de sucesso mantém rótulo, botão e aviso anteriores até a resposta, falha na recarga troca pelo E-falha, botão presente nas 6 células com rótulo e ausente nas 6 com `null`, e nenhuma leitura de `food_profiles` (M13-19);
- Matches, tela do match e chat não renderizam o rótulo (M13-15);
- mock do feed com dois visualizadores (flags `common` diferentes) dá o mesmo texto (M13-09);
- indicadores de acessibilidade da §6 (coluna "jest").

**Banco:** zero diff em `supabase/`; pgTAP 18/19 inalterados (M13-11/16).

## 5. Privacidade

- **P-1 (CONFIRMADO, D-26/D-28/D-29/D-30):** a visibilidade é por campo de origem em `profile_food_visibility.visible_fields`; sem linha = tudo oculto. O rótulo **herda** essa visibilidade: só usa o que o campo de origem já mostra a quem vê.
- **P-2 (CONFIRMADO, D-26/D-33):** favoritos só aparecem como interseção depois do match, e nada derivado deles chega ao Descobrir. Por isso o rótulo **não usa favoritos** (CONFIRMADO, D37-02). Usar os favoritos no card revelaria, antes do match, algo sobre a lista que a D-33 fechou.
- **P-3 (PROPOSTA):** como o cálculo usa só o que quem vê já recebe, o rótulo não cria dado novo nem nova superfície de sondagem. O risco já registrado do score (M11C3-02, OQ-M11-15) não aumenta, porque o rótulo não depende de quem vê.
- **P-4 (CONFIRMADO, OQ-06/OQ-06b):** gênero e restrições nunca entram; textos neutros.
- **P-5 (PROPOSTA):** "vegetariana"/"vegana" no rótulo vêm do gosto culinário visível, nunca de `dietary_private`. A explicação usa só "mostra" (§3.8): "Tendência vegana" descreve a cozinha visível no perfil, não uma restrição.
- **P-6 (PROPOSTA):** sem gravação do rótulo no banco, sem evento de analytics, sem cópia na denúncia (a denúncia já copia o bloco `food`, do qual o rótulo pode ser recalculado).
- **P-7 (HIPÓTESE):** um rótulo é uma caracterização; algumas pessoas podem não querer ser "resumidas" mesmo com as cozinhas visíveis. Decisão do dono (D37-03): sem interruptor próprio; quem não quer o rótulo oculta cozinhas e estilo.
### 5.1 Aviso do cadastro e "Mostrar no perfil" (GK62-4, M13-20; aviso do cadastro CONFIRMADO na D38-02, o resto PROPOSTA)

Pela D-28, contas novas começam com cozinhas e estilo visíveis, com aviso. Com o M13 esses campos passam a formar também um rótulo público, sem interruptor próprio (D37-03); o aviso precisa dizer isso. Os textos atuais são do agente (M11-C2), não do dono; a mudança abaixo não altera a regra da D-28, só o texto.

- `SIGNUP_VISIBILITY_NOTICE` (**CONFIRMADO, D38-02**, texto exato): "Suas cozinhas e seu estilo de saída aparecem no seu perfil e formam sua identidade gastronômica, um rótulo como "Paladar boêmio" que aparece no seu perfil e no Descobrir. Para quem vê, também aparecem os horários que vocês dois têm livres e, só depois do match, os restaurantes favoritos em comum. A faixa de preço fica oculta. Você pode ocultar cada item quando quiser em Perfil > O que aparece no perfil."
- Dica de "Cozinhas favoritas" (PROPOSTA, não mostrada ao dono): "A lista que você escolheu. As que vocês têm em comum aparecem destacadas. Também forma sua identidade gastronômica."
- Dica de "Estilo de saída" (PROPOSTA, não mostrada ao dono): "Como você gosta de sair, com os estilos em comum destacados. Também forma sua identidade gastronômica."
- Nota no fim da tela "O que aparece no perfil" (PROPOSTA, não mostrada ao dono): "Sua identidade gastronômica (por exemplo, "Paladar boêmio") é calculada só com as cozinhas e o estilo de saída que estiverem visíveis aqui. Com os dois ocultos, ela não aparece."
- `SIGNUP_HIDDEN_NOTICE` (contas sem linha de visibilidade): sem mudança; já diz que os gostos não aparecem, o que inclui o rótulo.

- Política de privacidade (`docs/M6/loja-e-juridico/POLITICA-DE-PRIVACIDADE.md`): acrescentar uma frase na linha "Gostos no perfil" quando o marco for aprovado (PROPOSTA, sem nova lacuna jurídica: não há dado novo).

## 6. Acessibilidade (PROPOSTA)

Cada critério diz o que o jest consegue observar (indicador) e o que só se verifica no aparelho, com evidência (QA62-6). A verificação manual é feita num Android com TalkBack e entra no checklist de aparelho do PR de implementação.

| ID | Critério | Jest (indicador) | Manual (evidência) |
| -- | -------- | ---------------- | ------------------ |
| M13-A1 | O "·" não é lido; vírgula no lugar. Perfil aberto e pré-visualização: elemento próprio com a string `a11y` exata. Cartão: a mesma string como item do `summary` (§3.7). | `getByLabelText` exato no `ProfileDetail`; `summary` exato no `CandidateCard` | Gravação de tela com TalkBack lendo o cartão e o perfil aberto |
| M13-A2 | Com fonte do sistema em 200 %, o rótulo quebra linha e não é cortado nem truncado. | O `Text` do rótulo não tem `numberOfLines` nem `ellipsizeMode` | Print com fonte em 200 % no cartão (com uma foto clara, GK62-14) e no perfil aberto |
| M13-A3 | **Perfil** (perfil aberto, pré-visualização e perfil próprio): texto do rótulo em `tinta` sobre `superficie` e sobre `superficie-2` (bloco aninhado), nos temas Noite e Dia de `docs/BRAND/tokens.json`, com razão ≥ 4,5:1. **Cartão do Descobrir** (paleta fixa Noite): o texto fica sobre o degradê de `carvao` com alfa de 0,72 a 0,94 por cima da foto (`CandidateCard`), não sobre `superficie`; o pior caso é `tinta` sobre `carvao` a 0,72 aplicado sobre uma foto branca (#51504F, ≈ 7,05:1; QA63-3), ≥ 4,5:1. A informação não depende de cor nem de ícone (GK62-14). | Teste unitário que lê `tokens.json` e calcula a razão WCAG dos 4 pares do perfil (2 fundos × 2 temas) e do pior caso do cartão; o estilo do rótulo usa `colors.text` (= `palette.tinta`; `colors.tinta` não existe em `ui/theme.ts`) | Print com fonte em 200 % do cartão com uma foto clara (junto do M13-A2) |
| M13-A4 | "Por que este rótulo?" (só perfil aberto, pré-visualização e perfil próprio) tem `minHeight: 48` e `minWidth: 48` (não `hitSlop`), papel `button`, `accessibilityState.expanded` e rótulo acessível próprio. | Estilo com `minHeight`/`minWidth` ≥ 48; `role`/`expanded` corretos; botão continua montado com o mesmo `testID` ao abrir/fechar; sem `Modal`; sem `AccessibilityInfo.setAccessibilityFocus`; a explicação é o irmão seguinte | Gravação com TalkBack: o foco fica no botão ao abrir e ao fechar, e o próximo gesto lê a explicação |
| M13-A5 | Sem animação no rótulo nem na explicação. | Revisão de código: nenhum `Animated`, `LayoutAnimation` ou Reanimated nos componentes novos | Checagem com "Remover animações" ligado e desligado |
| M13-A6 | Corpo ≥ 14 (metadado, D35-02) no cartão e ≥ 16 no perfil. | `fontSize` lido pelo RNTL | — |

## 7. Dependências e riscos

- **Dependência (CONFIRMADO no código):** bloco `food` no feed e no card (M11-C1/C3, mergeados).
- **Risco (HIPÓTESE):** rótulos que soem como julgamento ("certeiro" lido como "limitado"). Os textos já foram aprovados pelo dono (D38-01); a mitigação que fica é a pergunta no teste fechado (GK62-13).
- **Risco (PROPOSTA):** o admin pode criar cozinhas novas; sem família, elas não mudam a tendência (M13-12). Mapear famílias novas exige PR.
- **Risco (HIPÓTESE):** viés do desempate de famílias (§3.5).

## 8. Fora do escopo

- ML, IA, embeddings ou qualquer texto gerado; texto livre.
- Rótulo do casal ou dependente de quem vê ("vocês dois são…").
- Rótulo em Matches, na tela do match ou no chat (OQ-M13-04, para depois do M13).
- Rótulo privado calculado a partir de `food_profiles` (alternativa (b) recusada, §3.7.1).
- Favoritos e faixa de preço como entrada (CONFIRMADO, D37-02/D37-04); restrições, intenção, agenda e gênero como entrada (PROPOSTA).
- Mudança no score, nos motivos, no selo ou na ordem do Descobrir; filtro ou busca por rótulo.
- Selos, níveis, conquistas, compartilhamento externo (imagem/story).
- Evento novo de analytics, gravação do rótulo no banco, migração (sem migração é consequência técnica da D37-03, validada pelo Arquiteto).
- Painel web (restaurante e admin), push, iOS, outros idiomas, histórico de rótulos.
- Atualização do pitch (outro item da D-35).

## 9. OPEN QUESTIONS — respondidas (D-37, dono, 2026-12-24)

Perguntas de múltipla escolha; respostas literais.

| OQ | Pergunta | Resposta do dono | Efeito |
| -- | -------- | ---------------- | ------ |
| Formato | O rótulo usa o formato "Paladar boêmio nordestino · tendência japonesa"? | "Sim, \"Paladar …\" (Recomendado)" | §3.1 CONFIRMADO (D37-01) |
| ~~OQ-M13-01~~ | Os restaurantes favoritos entram no cálculo do rótulo? | "Não, nunca (Recomendado)" | Favoritos fora, antes e depois do match (D37-02) |
| ~~OQ-M13-02~~ | Botão "Mostrar no perfil" próprio ou seguir cozinhas e estilo? | "Segue cozinhas/estilo (Recomendado)" | Sem interruptor próprio (D37-03); sem migração como consequência técnica (Arquiteto) |
| ~~OQ-M13-03~~ | A faixa de preço entra quando está visível? | "Não por enquanto (Recomendado)" | Preço fora no M13 (D37-04) |

### OPEN QUESTION para depois do M13 (não precisa de resposta agora)

**OQ-M13-04 — Mostrar o rótulo no match ou no chat?** Hoje Matches, a tela do match e o chat não exibem o bloco food, então seria tela nova, fora do M13 (Arquiteto A-1). Opções quando o tema voltar:
- **A (recomendada):** só se for criada uma tela de perfil do match, usando o mesmo `get_profile_card` e as mesmas regras.
- B: uma linha no cabeçalho do chat.
- C: não mostrar fora do Descobrir.

### Respostas do dono na D-38 (2026-12-24, literais)

| Pergunta | Resposta do dono | Efeito |
| -------- | ---------------- | ------ |
| Os textos dos rótulos da identidade gastronômica estão bons? (7 tipos de paladar, "nordestino" e as tendências) | "Aprovar como estão (Recomendado)" | §3.3–3.5: textos CONFIRMADOS (D38-01); fonte dos textos mostrados e textos por cozinha confirmados por extensão: ressalva da §3.5 (GK62-11, GK63-2) |
| Aprova o novo aviso do cadastro? (texto do `SIGNUP_VISIBILITY_NOTICE` da §5.1) | "Aprovar (Recomendado)" | §5.1 e M13-20: aviso do cadastro CONFIRMADO (D38-02) |
| Quem escolheu só um estilo de saída que ainda não existe na lista atual e nenhuma cozinha deve ficar sem rótulo até o texto desse estilo ser aprovado? | "Sim, fica sem rótulo (Recomendado)" | §3.3 e M13-21: CONFIRMADO (D38-03) |

A implementação do M13 está **AUTORIZADA** pelo dono pela D-10 ("dou todas as autorizações para vc seguir desenvolvendo") e pela D-35 ("continuar o desenvolvimento para preencher as lacunas vistas"); PR #63 (GK63-1). Continuam **PROPOSTA, PENDENTES DE APROVAÇÃO** do dono: os avisos do perfil próprio (§3.7.1), os modelos da explicação (§3.8) e as dicas e a nota de "Mostrar no perfil" (§5.1).
