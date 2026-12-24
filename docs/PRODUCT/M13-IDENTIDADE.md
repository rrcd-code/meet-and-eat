# M13 — Identidade gastronômica gerada (requisitos)

Data: 2026-12-24. Autor: PO (agente). Origem: pedido do dono **D-35** ("continuar o desenvolvimento para preencher as lacunas vistas"); a lacuna é o pilar 1 do Product Brief ("Identidade gastronômica"), que hoje existe só como listas de cozinhas e estilos, sem uma leitura curta de quem a pessoa é à mesa.

**Estado do documento:** formato e OQ-M13-01..03 **CONFIRMADOS pelo dono em 2026-12-24 (D-37)**; textos das listas fechadas continuam PROPOSTA; o marco M13 (implementação) segue **PENDENTE DE APROVAÇÃO**. Nada implementado. Só docs, sem custo, sem serviço externo, sem migração (D37-03).

Rótulos usados: **CONFIRMADO** (dito pelo dono ou já no código da `main` 95e3d79), **PROPOSTA** (desenho do PO, revisável), **HIPÓTESE** (suposição a validar no beta), **PENDENTE DE APROVAÇÃO** (precisa do dono), **OPEN QUESTION** (decisão do dono; as do M13 foram respondidas, §9).

## 1. Fontes e lacunas de evidência

| Fonte | Uso | Estado |
| ----- | --- | ------ |
| D-35 (DECISIONS-M0) | Pedido de preencher lacunas | CONFIRMADO |
| Product Brief, pilar 1 "Identidade gastronômica" (resumo do Pitch v3) | Justifica a feature | CONFIRMADO |
| Pitch v3.0 (D-04) | Referência vigente | **Não lido.** Está fora do repositório (PRODUCT-SOURCE-REGISTER) e o agente não tem acesso aos arquivos do Projeto nesta sessão. Nada deste documento cita o pitch além do resumo do Brief. |
| Formato "Explorador Nordestino · tendência japonesa" | Exemplo do pedido do orquestrador | Substituído pelo formato "Paladar …" (§3.1), CONFIRMADO na D-37. |
| Catálogos e limites (`20261211010000_onboarding.sql`) | Entradas das regras | CONFIRMADO no código |
| Bloco `food` (`20261223040000_m11c1_profile_food.sql`, M11-C3) | Fonte visível ao visualizador | CONFIRMADO no código |
| D-26/D-28/D-29/D-30/D-33 | Visibilidade | CONFIRMADO |
| D-37 (dono, 2026-12-24) | Formato "Paladar …", favoritos e preço fora, visibilidade pelas fontes | CONFIRMADO |

Fatos do código (CONFIRMADO): cozinhas 3–10 por perfil, estilos 1–7, faixa de preço 1–4 obrigatória, favoritos 0–5. As listas são gravadas **ordenadas por chave** (`array_agg(distinct … order by …)`): não existe ordem de preferência da pessoa, então nenhuma regra pode usar "a cozinha que ela escolheu primeiro". O bloco `food` do feed e do card traz a **lista completa** das cozinhas e estilos que o candidato deixou visíveis (itens de catálogo inativos fora, M11C3-01), mais as flags `common`, que dependem de quem vê.

## 2. Objetivo

- **O1 (PROPOSTA):** mostrar, no perfil e no card do Descobrir, um rótulo curto que resume o jeito de comer e sair da pessoa, para dar assunto e reforçar que a comida é o eixo do app (Brief, pilar 1).
- **O2 (CONFIRMADO como regra do projeto):** explicável e por regras fixas, sem ML (CLAUDE.md, escopo do MVP: "ML fora").
- **O3 (PROPOSTA):** o rótulo não revela nada que quem vê já não receba da API (§5).
- **Métrica (HIPÓTESE):** o rótulo ajuda a puxar a primeira mensagem. Medida no formulário do teste fechado (seção A, `docs/M6/TESTE-FECHADO.md`) com uma pergunta nova; nenhum evento novo de analytics neste marco (§8).

## 3. Regras determinísticas

### 3.1 Formato (CONFIRMADO, D-37; textos das listas continuam PROPOSTA)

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
- `b` = número de itens em `C`.
- Flags `common` são **ignoradas**: o rótulo é o mesmo para qualquer visualizador.

**Normalização da entrada (PROPOSTA, Arquiteto A-3):**

- Assinatura: `foodIdentity(food: Pick<ProfileFood, 'cuisines' | 'outing_styles'>)`. O tipo impede passar preço, horários, favoritos, gênero ou intenção (M13-04/08/10).
- Chave ausente, `null` e `[]` valem o mesmo: conjunto vazio. `[]` acontece quando o campo está visível mas todos os itens foram desativados no catálogo.
- Duplicatas são toleradas e contadas uma vez (`C` e `S` são conjuntos).
- Chave desconhecida é tolerada: conta para `b` e não entra em família nenhuma (M13-12). Em `S`, estilo desconhecido não muda A2–A5 (só as chaves listadas nas condições contam).

Não entram: favoritos (CONFIRMADO, D-33 e D37-02), faixa de preço (CONFIRMADO, D37-04), restrições alimentares (`dietary_private`, sensível, OQ-06b), gênero, "quero conhecer", intenção, agenda, bio, respostas, localização.

### 3.3 Arquétipo — lista fechada (PROPOSTA)

Avaliar em ordem; vale a primeira linha verdadeira.

| # | Condição | Texto |
| - | -------- | ----- |
| A1 | `b ≥ 7` | Paladar explorador |
| A2 | `S` contém `boteco` ou `happy_hour`, e não contém `jantar_romantico` nem `experiencia_gastronomica` | Paladar boêmio |
| A3 | `S` contém `experiencia_gastronomica` | Paladar apreciador |
| A4 | `S` contém `jantar_romantico` | Paladar romântico |
| A5 | `S` não vazio e `S` ⊆ {`brunch`, `cafe`, `almoco`} | Paladar diurno |
| A6 | `C` não vazio e `b ≤ 4` | Paladar certeiro |
| A7 | `C` não vazio (`b` = 5 ou 6) | Paladar versátil |
| — | `C` e `S` vazios | **sem rótulo** (nada é exibido, nem texto de lugar) |

Com `S` visível, A2–A5 cobrem todas as combinações dos 7 estilos do catálogo atual; A6/A7 só valem quando os estilos estão ocultos.

### 3.4 Sufixo regional (PROPOSTA)

Acrescenta " nordestino" ao arquétipo quando `nordestina` ∈ `C`. Ex.: "Paladar boêmio nordestino".

### 3.5 Tendência — lista fechada (PROPOSTA)

Sobre `C' = C \ {nordestina}`:

1. Contar quantas chaves de `C'` caem em cada família da tabela.
2. Vence a família com mais chaves; empate → a de menor número de ordem.
3. Se a família vencedora tem **2 ou mais** chaves em `C'`, usar o texto da família; se tem **1**, usar o texto da chave.
4. `C'` vazio (só possível com `C` oculto) → sem tendência.
5. Chave de catálogo sem família (cozinha nova cadastrada pelo admin) conta para `b`, mas não para a tendência.

| Ordem | Família | Chaves | Texto da família (≥ 2) | Texto da chave (1) |
| ----- | ------- | ------ | ---------------------- | ------------------ |
| 1 | Asiática | `japonesa`, `chinesa` | asiática | japonesa · chinesa |
| 2 | Latina | `mexicana`, `peruana` | latina | mexicana · peruana |
| 3 | Mediterrânea | `italiana`, `pizza`, `portuguesa`, `arabe` | mediterrânea | italiana · de pizzaria · portuguesa · árabe |
| 4 | Mar | `frutos_do_mar` | — | do mar |
| 5 | Verde | `vegetariana`, `vegana` | verde | vegetariana · vegana |
| 6 | Brasa e petisco | `churrasco`, `hamburguer`, `petiscos` | de brasa e petisco | de churrascaria · de hamburgueria · de petisco |
| 7 | Doce | `cafe_doces` | — | doce |

- A ordem das famílias é um desempate fixo e arbitrário (**HIPÓTESE**: empates com todas as famílias em 1 serão comuns, e o rótulo vai puxar para "asiática"/"latina"; avaliar no beta).
- `arabe` em "Mediterrânea" é simplificação (**PROPOSTA**, revisável).

### 3.6 Exemplos (verificáveis)

| `C` | `S` | Rótulo |
| --- | --- | ------ |
| nordestina, frutos_do_mar, japonesa, cafe_doces | boteco, brunch | Paladar boêmio nordestino · tendência japonesa |
| frutos_do_mar, nordestina, italiana, petiscos | jantar_romantico, boteco | Paladar romântico nordestino · tendência italiana |
| nordestina, japonesa, chinesa, italiana, pizza, petiscos, churrasco | almoco | Paladar explorador nordestino · tendência asiática |
| cafe_doces, vegetariana, arabe, japonesa | cafe, brunch | Paladar diurno · tendência japonesa |
| (oculto) | experiencia_gastronomica | Paladar apreciador |
| italiana, pizza, mexicana | (oculto) | Paladar certeiro · tendência mediterrânea |
| (oculto) | (oculto) | sem rótulo |

Na linha 3, Asiática (2) empata com Mediterrânea (2) e Brasa e petisco (2); vence a de menor ordem.

### 3.7 Onde aparece (PROPOSTA; ajustado pelo Arquiteto, A-1)

Só nestas quatro telas, que já recebem o bloco `food`:

1. Cartão do Descobrir (`CandidateCard`, `get_discovery_feed`): uma linha abaixo da linha de cozinhas (M11C2-01).
2. Perfil aberto do Descobrir (`ProfileDetail` a partir da linha do feed): no início do bloco food, antes das cozinhas.
3. Pré-visualização do próprio perfil ("Ver como os outros me veem", `get_profile_card(self)`): igual ao que os outros veem.
4. Perfil próprio (`(tabs)/profile.tsx`): ver §3.7.1.

Não aparece em Matches, na tela do match nem no chat (hoje nenhuma delas exibe o bloco food; o chat recebe o bloco só para a curtida comentada e não o exibe). Mostrar ali é tela nova, fora do M13 (OQ-M13-04, §9). Também nunca no painel do restaurante, no admin (fora o que o admin já lê), em push, na tela bloqueada ou em e-mail.

#### 3.7.1 Perfil próprio (PROPOSTA, Arquiteto A-2, opção (a))

- **Rótulo público do dono:** sempre `foodIdentity(get_profile_card(self).food)`, idêntico ao da pré-visualização e ao que os outros veem. O perfil próprio carrega o card ao ganhar foco (uma chamada a mais).
- **Com cozinhas e estilo ocultos** (o card vem sem os dois campos): **só texto, sem rótulo**: "Só você vê isto. Sua identidade gastronômica aparece quando cozinhas ou estilo estão ligados em O que aparece no perfil." Nenhum rótulo é calculado a partir dos dados privados.
- **Com um dos dois oculto:** mostra o rótulo público com a frase "É assim que os outros veem. Ligue cozinhas e estilo para um rótulo completo."
- **Alternativa recusada (b):** calcular um rótulo privado a partir de `food_profiles` cruzado com o catálogo ativo (`loadCatalog`, `active = true`). Recusada porque cria uma segunda fonte de dados, pode divergir do rótulo público (item desativado, ordem de versões) e mostraria ao dono um rótulo que ninguém vê, o que confunde sobre o que é público.

### 3.8 Explicação (PROPOSTA)

"Por que este rótulo?" abre um texto montado pelas mesmas regras, a partir do mesmo bloco `food` do rótulo, citando só itens visíveis. Ex. (perfil próprio): "Paladar boêmio: você mostra boteco descontraído. Nordestino: você mostra comida nordestina. Tendência japonesa: entre as outras cozinhas, japonesa veio primeiro no desempate." Para quem vê outra pessoa: "Calculado a partir das cozinhas e do estilo de saída que esta pessoa mostra no perfil."

### 3.9 Implementação (PROPOSTA — validada pelo Arquiteto no PR #62, com A-1..A-4)

Função pura em `packages/shared` (`foodIdentity(food) → { archetype, regional, tendency } | null`), usada pelo app. Sem migração: a entrada é o bloco `food` que já chega pela API (`private.profile_food_block`, única fonte, usada por `get_discovery_feed`, `get_profile_card` e `report_user`). Zero diff em `supabase/`.

#### 3.9.1 Versionamento das listas fechadas (PROPOSTA, Arquiteto A-4)

- Em `packages/shared`: `FOOD_IDENTITY_RULES_VERSION = 1` e as tabelas de arquétipos (`A1`..`A7`) e famílias (`asiatica`, `latina`, `mediterranea`, `mar`, `verde`, `brasa_petisco`, `doce`) declaradas `as const`, com chaves estáveis. A função devolve **só chaves**, nunca texto.
- No app (mobile): textos num `Record<ArchetypeKey | FamilyKey | CuisineKey, string>` completo; o `tsc` falha se faltar algum texto.
- Qualquer mudança de regra, família, ordem de desempate ou texto exige PR com `FOOD_IDENTITY_RULES_VERSION` + 1, este documento atualizado e o snapshot dos testes atualizado.
- Cozinha nova cadastrada pelo admin funciona sem PR (cai sem família, M13-12); colocá-la numa família exige PR com versão + 1.
- **HIPÓTESE:** durante o beta, dois APKs com versões diferentes das regras podem mostrar rótulos diferentes para o mesmo perfil. Aceitável no teste fechado. Como o rótulo não é gravado (P-6), recalcular a partir da cópia de uma denúncia usa a versão atual, não a que a pessoa viu; isso deve ser dito ao moderador (nota no painel de moderação, fora do M13).

## 4. Critérios de aceite

| ID | Critério | Estado |
| -- | -------- | ------ |
| M13-01 | Para cada linha da tabela §3.6, a função devolve exatamente o rótulo indicado. | PROPOSTA |
| M13-02 | O rótulo é determinístico: mesma entrada → mesmo rótulo, em qualquer aparelho e ordem de chaves de entrada (teste com entrada embaralhada). | PROPOSTA |
| M13-03 | Todo texto exibido pertence às listas fechadas de §3.3–3.5; teste falha se aparecer outro texto. Sem texto livre, sem IA, sem chamada de rede. | PROPOSTA |
| M13-04 | Nenhum texto do rótulo flexiona por gênero; teste confere que a função não recebe gênero nem "quero conhecer". | PROPOSTA |
| M13-05 | Com `cuisines` fora de `visible_fields`, o rótulo não tem sufixo nordestino nem tendência, e o arquétipo sai só de `S` (A2–A5). | PROPOSTA |
| M13-06 | Com `outing_styles` fora de `visible_fields`, o arquétipo sai só de `C` (A1, A6, A7). | PROPOSTA |
| M13-07 | Com os dois ocultos (ou conta sem linha de visibilidade, D-26), nada é exibido no card nem no perfil de quem vê; nenhum texto de lugar. | PROPOSTA |
| M13-08 | Favoritos não entram no cálculo: tirar ou pôr favoritos do candidato ou de quem vê não muda o rótulo, antes ou depois do match (D-33, D37-02). | CONFIRMADO (regra); teste PROPOSTA |
| M13-09 | O rótulo de um candidato não depende de quem vê: dois visualizadores com gostos diferentes recebem o mesmo rótulo; quem vê trocar os próprios gostos não muda o rótulo do candidato (sem sondagem diferencial, GK56-1). | PROPOSTA |
| M13-10 | Faixa de preço, restrições alimentares, intenção, agenda e bio não alteram o rótulo (teste variando cada um). | PROPOSTA |
| M13-11 | O rótulo usa só dados presentes no bloco `food` entregue ao mesmo visualizador; revisão do Gatekeeper confirma que nenhuma nova coluna ou RPC expõe dado. | PROPOSTA |
| M13-12 | Item de catálogo desativado não conta (já sai do bloco, M11C3-01); cozinha sem família conta para `b` e não para a tendência. | PROPOSTA |
| M13-13 | Depois de editar cozinhas, estilos ou "O que aparece no perfil", o rótulo muda na próxima carga do perfil, do card e do feed (paridade com US-10). | PROPOSTA |
| M13-14 | O perfil próprio mostra o rótulo público e "Por que este rótulo?" com os itens que o geraram; com tudo oculto, só o aviso em texto "Só você vê isto…" (§3.7.1). | PROPOSTA |
| M13-15 | O rótulo não aparece em Matches, na tela do match, no chat, no painel do restaurante, em push, na tela bloqueada nem em e-mail. | PROPOSTA |
| M13-16 | O rótulo não muda score, motivos, selo nem ordem do Descobrir: zero diff em `supabase/` e pgTAP 18/19 inalterados (critério do Gatekeeper). | PROPOSTA |
| M13-17 | Ausente, `null` e `[]` em `cuisines`/`outing_styles` dão o mesmo resultado; duplicatas e chaves desconhecidas são toleradas (§3.2, A-3). | PROPOSTA |
| M13-18 | `FOOD_IDENTITY_RULES_VERSION = 1` exportado do shared; a função devolve só chaves; o mapa de textos do app é exaustivo e o `tsc` falha se faltar texto (§3.9.1). | PROPOSTA |
| M13-19 | Perfil próprio: rótulo vindo de `get_profile_card(self)`; com cozinhas e estilo ocultos, só o texto "Só você vê isto…", sem rótulo; nenhum cálculo a partir de `food_profiles` (§3.7.1). | PROPOSTA |

### 4.1 Testes esperados (PROPOSTA, pedidos pelo Arquiteto)

**shared (vitest):**
- as 7 linhas da §3.6 (M13-01);
- enumeração dos 128 subconjuntos de estilos com `C` vazio, `C` de 3 e `C` de 7 itens: a função é total e todo resultado pertence às listas fechadas (M13-03);
- entrada embaralhada e com duplicatas dá o mesmo resultado (M13-02);
- inverter as flags `common` não muda nada (M13-09);
- ausente, `null` e `[]` equivalentes (M13-17);
- chave desconhecida conta para `b` e fica sem tendência (M13-12);
- os empates da §3.5;
- `b` nas fronteiras 4/5 e 6/7;
- com e sem `nordestina`, e o caso `C'` vazio.

**mobile (jest):**
- `CandidateCard` e `ProfileDetail` (feed e pré-visualização) com rótulo, sem rótulo e sem nenhum texto de lugar (M13-07);
- `accessibilityLabel` com vírgula no lugar do "·" (M13-A1);
- sem `numberOfLines` no rótulo (M13-A2);
- perfil próprio conforme §3.7.1 (M13-19);
- Matches, tela do match e chat não renderizam o rótulo (M13-15);
- mock do feed com dois visualizadores (flags `common` diferentes) dá o mesmo texto (M13-09).

**Banco:** zero diff em `supabase/`; pgTAP 18/19 inalterados (M13-11/16).

## 5. Privacidade

- **P-1 (CONFIRMADO, D-26/D-28/D-29/D-30):** a visibilidade é por campo de origem em `profile_food_visibility.visible_fields`; sem linha = tudo oculto. O rótulo **herda** essa visibilidade: só usa o que o campo de origem já mostra a quem vê.
- **P-2 (CONFIRMADO, D-26/D-33):** favoritos só aparecem como interseção depois do match, e nada derivado deles chega ao Descobrir. Por isso o rótulo **não usa favoritos** (CONFIRMADO, D37-02). Usar os favoritos no card revelaria, antes do match, algo sobre a lista que a D-33 fechou.
- **P-3 (PROPOSTA):** como o cálculo usa só o que quem vê já recebe, o rótulo não cria dado novo nem nova superfície de sondagem. O risco já registrado do score (M11C3-02, OQ-M11-15) não aumenta, porque o rótulo não depende de quem vê.
- **P-4 (CONFIRMADO, OQ-06/OQ-06b):** gênero e restrições nunca entram; textos neutros.
- **P-5 (PROPOSTA):** "vegetariana"/"vegana" no rótulo vêm do gosto culinário visível, nunca de `dietary_private`. Explicação ao autor deixa isso claro ("você curte comida vegana").
- **P-6 (PROPOSTA):** sem gravação do rótulo no banco, sem evento de analytics, sem cópia na denúncia (a denúncia já copia o bloco `food`, do qual o rótulo pode ser recalculado).
- **P-7 (HIPÓTESE):** um rótulo é uma caracterização; algumas pessoas podem não querer ser "resumidas" mesmo com as cozinhas visíveis. Decisão do dono (D37-03): sem interruptor próprio; quem não quer o rótulo oculta cozinhas e estilo.
- Política de privacidade (`docs/M6/loja-e-juridico/POLITICA-DE-PRIVACIDADE.md`): acrescentar uma frase na linha "Gostos no perfil" quando o marco for aprovado (PROPOSTA, sem nova lacuna jurídica: não há dado novo).

## 6. Acessibilidade (PROPOSTA)

| ID | Critério |
| -- | -------- |
| M13-A1 | TalkBack lê "Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa" — o "·" não é lido; vírgula no lugar. |
| M13-A2 | Com fonte do sistema em 200 %, o rótulo quebra linha e não é cortado nem truncado com reticências no card nem no perfil. |
| M13-A3 | Contraste do texto ≥ 4,5:1 nos temas Noite e Dia com os tokens de `docs/BRAND/tokens.json`; a informação não depende de cor nem de ícone. |
| M13-A4 | "Por que este rótulo?" é um botão com área de toque ≥ 48 dp, papel `button` e rótulo acessível próprio. |
| M13-A5 | Sem animação no rótulo; nada muda com "Remover animações". |
| M13-A6 | Corpo ≥ 14 (metadado, D35-02) no card e ≥ 16 no perfil. |

## 7. Dependências e riscos

- **Dependência (CONFIRMADO no código):** bloco `food` no feed e no card (M11-C1/C3, mergeados).
- **Risco (HIPÓTESE):** rótulos que soem como julgamento ("certeiro" lido como "limitado"). Mitigação: revisão dos textos pelo dono (PENDENTE DE APROVAÇÃO) e pergunta no teste fechado.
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
- Evento novo de analytics, gravação do rótulo no banco, migração (sem migração confirmado pela D37-03).
- Painel web (restaurante e admin), push, iOS, outros idiomas, histórico de rótulos.
- Atualização do pitch (outro item da D-35).

## 9. OPEN QUESTIONS — respondidas (D-37, dono, 2026-12-24)

Perguntas de múltipla escolha; respostas literais.

| OQ | Pergunta | Resposta do dono | Efeito |
| -- | -------- | ---------------- | ------ |
| Formato | O rótulo usa o formato "Paladar boêmio nordestino · tendência japonesa"? | "Sim, \"Paladar …\" (Recomendado)" | §3.1 CONFIRMADO (D37-01) |
| ~~OQ-M13-01~~ | Os restaurantes favoritos entram no cálculo do rótulo? | "Não, nunca (Recomendado)" | Favoritos fora, antes e depois do match (D37-02) |
| ~~OQ-M13-02~~ | Botão "Mostrar no perfil" próprio ou seguir cozinhas e estilo? | "Segue cozinhas/estilo (Recomendado)" | Sem interruptor nem migração (D37-03) |
| ~~OQ-M13-03~~ | A faixa de preço entra quando está visível? | "Não por enquanto (Recomendado)" | Preço fora no M13 (D37-04) |

### OPEN QUESTION para depois do M13 (não precisa de resposta agora)

**OQ-M13-04 — Mostrar o rótulo no match ou no chat?** Hoje Matches, a tela do match e o chat não exibem o bloco food, então seria tela nova, fora do M13 (Arquiteto A-1). Opções quando o tema voltar:
- **A (recomendada):** só se for criada uma tela de perfil do match, usando o mesmo `get_profile_card` e as mesmas regras.
- B: uma linha no cabeçalho do chat.
- C: não mostrar fora do Descobrir.

Continuam **PENDENTES DE APROVAÇÃO** do dono: o marco M13 (implementação) e os textos das listas fechadas (§3.3–3.5), que seguem PROPOSTA.
