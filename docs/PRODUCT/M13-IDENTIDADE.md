# M13 — Identidade gastronômica gerada (requisitos)

Data: 2026-12-24. Autor: PO (agente). Origem: pedido do dono **D-35** ("continuar o desenvolvimento para preencher as lacunas vistas"); a lacuna é o pilar 1 do Product Brief ("Identidade gastronômica"), que hoje existe só como listas de cozinhas e estilos, sem uma leitura curta de quem a pessoa é à mesa.

**Estado do documento: PENDENTE DE APROVAÇÃO.** Nada implementado. Só docs, sem custo, sem serviço externo, sem migração prevista nas opções recomendadas (§9).

Rótulos usados: **CONFIRMADO** (dito pelo dono ou já no código da `main` 95e3d79), **PROPOSTA** (desenho do PO, revisável), **HIPÓTESE** (suposição a validar no beta), **PENDENTE DE APROVAÇÃO** (precisa do dono), **OPEN QUESTION** (decisão do dono, §9).

## 1. Fontes e lacunas de evidência

| Fonte | Uso | Estado |
| ----- | --- | ------ |
| D-35 (DECISIONS-M0) | Pedido de preencher lacunas | CONFIRMADO |
| Product Brief, pilar 1 "Identidade gastronômica" (resumo do Pitch v3) | Justifica a feature | CONFIRMADO |
| Pitch v3.0 (D-04) | Referência vigente | **Não lido.** Está fora do repositório (PRODUCT-SOURCE-REGISTER) e o agente não tem acesso aos arquivos do Projeto nesta sessão. Nada deste documento cita o pitch além do resumo do Brief. |
| Formato "Explorador Nordestino · tendência japonesa" | Exemplo do pedido do orquestrador | **HIPÓTESE** de formato; não é decisão do dono. Ajustado em §3.1 (texto neutro de gênero). |
| Catálogos e limites (`20261211010000_onboarding.sql`) | Entradas das regras | CONFIRMADO no código |
| Bloco `food` (`20261223040000_m11c1_profile_food.sql`, M11-C3) | Fonte visível ao visualizador | CONFIRMADO no código |
| D-26/D-28/D-29/D-30/D-33 | Visibilidade | CONFIRMADO |

Fatos do código (CONFIRMADO): cozinhas 3–10 por perfil, estilos 1–7, faixa de preço 1–4 obrigatória, favoritos 0–5. As listas são gravadas **ordenadas por chave** (`array_agg(distinct … order by …)`): não existe ordem de preferência da pessoa, então nenhuma regra pode usar "a cozinha que ela escolheu primeiro". O bloco `food` do feed e do card traz a **lista completa** das cozinhas e estilos que o candidato deixou visíveis (itens de catálogo inativos fora, M11C3-01), mais as flags `common`, que dependem de quem vê.

## 2. Objetivo

- **O1 (PROPOSTA):** mostrar, no perfil e no card do Descobrir, um rótulo curto que resume o jeito de comer e sair da pessoa, para dar assunto e reforçar que a comida é o eixo do app (Brief, pilar 1).
- **O2 (CONFIRMADO como regra do projeto):** explicável e por regras fixas, sem ML (CLAUDE.md, escopo do MVP: "ML fora").
- **O3 (PROPOSTA):** o rótulo não revela nada que quem vê já não receba da API (§5).
- **Métrica (HIPÓTESE):** o rótulo ajuda a puxar a primeira mensagem. Medida no formulário do teste fechado (seção A, `docs/M6/TESTE-FECHADO.md`) com uma pergunta nova; nenhum evento novo de analytics neste marco (§8).

## 3. Regras determinísticas

### 3.1 Formato (PROPOSTA)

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

Não entram: favoritos (D-33; ver OQ-M13-01), faixa de preço (OQ-M13-03), restrições alimentares (`dietary_private`, sensível, OQ-06b), gênero, "quero conhecer", intenção, agenda, bio, respostas, localização.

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

### 3.7 Onde aparece (PROPOSTA)

- Card do Descobrir: uma linha abaixo da linha de cozinhas (M11C2-01).
- Perfil detalhado (Descobrir e card do match), no início do bloco food, antes das cozinhas.
- Pré-visualização do próprio perfil ("como os outros veem"): igual ao que os outros veem.
- Perfil próprio: o rótulo com "Por que este rótulo?" (§3.8). Se ninguém o vê (campos ocultos), mostra "Só você vê isto. Para aparecer no perfil, ligue cozinhas ou estilo em O que aparece no perfil."
- Nunca no painel do restaurante, no admin (fora o que o admin já lê), em push ou na tela bloqueada.

### 3.8 Explicação (PROPOSTA)

"Por que este rótulo?" abre um texto montado pelas mesmas regras, citando só itens visíveis. Ex.: "Paladar boêmio: você escolheu boteco descontraído. Nordestino: você curte comida nordestina. Tendência japonesa: entre as outras cozinhas, japonesa veio primeiro no desempate." Para quem vê outra pessoa: "Calculado a partir das cozinhas e do estilo de saída que esta pessoa mostra no perfil."

### 3.9 Implementação sugerida (PROPOSTA — a validar pelo Arquiteto)

Função pura em `packages/shared` (`foodIdentity(food) → { archetype, regional, tendency } | null`, chaves, não textos), usada pelo app; textos num mapa do app. Sem migração: a entrada é o bloco `food` que já chega pela API. Testes unitários com todas as linhas de §3.3–3.6.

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
| M13-08 | Favoritos não entram no cálculo: tirar ou pôr favoritos do candidato ou de quem vê não muda o rótulo, antes ou depois do match (alinha D-33; depende de OQ-M13-01). | PROPOSTA |
| M13-09 | O rótulo de um candidato não depende de quem vê: dois visualizadores com gostos diferentes recebem o mesmo rótulo; quem vê trocar os próprios gostos não muda o rótulo do candidato (sem sondagem diferencial, GK56-1). | PROPOSTA |
| M13-10 | Faixa de preço, restrições alimentares, intenção, agenda e bio não alteram o rótulo (teste variando cada um). | PROPOSTA |
| M13-11 | O rótulo usa só dados presentes no bloco `food` entregue ao mesmo visualizador; revisão do Gatekeeper confirma que nenhuma nova coluna ou RPC expõe dado. | PROPOSTA |
| M13-12 | Item de catálogo desativado não conta (já sai do bloco, M11C3-01); cozinha sem família conta para `b` e não para a tendência. | PROPOSTA |
| M13-13 | Depois de editar cozinhas, estilos ou "O que aparece no perfil", o rótulo muda na próxima carga do perfil, do card e do feed (paridade com US-10). | PROPOSTA |
| M13-14 | O perfil próprio mostra o rótulo e "Por que este rótulo?" com os itens que o geraram; com tudo oculto, mostra o aviso "Só você vê isto…" (§3.7). | PROPOSTA |
| M13-15 | O rótulo não aparece no painel do restaurante, em push, na tela bloqueada nem em e-mail. | PROPOSTA |
| M13-16 | O rótulo não muda score, motivos, selo nem ordem do Descobrir (compara feed antes/depois com pgTAP/teste do app inalterados). | PROPOSTA |

## 5. Privacidade

- **P-1 (CONFIRMADO, D-26/D-28/D-29/D-30):** a visibilidade é por campo de origem em `profile_food_visibility.visible_fields`; sem linha = tudo oculto. O rótulo **herda** essa visibilidade: só usa o que o campo de origem já mostra a quem vê.
- **P-2 (CONFIRMADO, D-26/D-33):** favoritos só aparecem como interseção depois do match, e nada derivado deles chega ao Descobrir. Por isso o rótulo **não usa favoritos** (PROPOSTA; OQ-M13-01 confirma). Usar os favoritos no card revelaria, antes do match, algo sobre a lista que a D-33 fechou.
- **P-3 (PROPOSTA):** como o cálculo usa só o que quem vê já recebe, o rótulo não cria dado novo nem nova superfície de sondagem. O risco já registrado do score (M11C3-02, OQ-M11-15) não aumenta, porque o rótulo não depende de quem vê.
- **P-4 (CONFIRMADO, OQ-06/OQ-06b):** gênero e restrições nunca entram; textos neutros.
- **P-5 (PROPOSTA):** "vegetariana"/"vegana" no rótulo vêm do gosto culinário visível, nunca de `dietary_private`. Explicação ao autor deixa isso claro ("você curte comida vegana").
- **P-6 (PROPOSTA):** sem gravação do rótulo no banco, sem evento de analytics, sem cópia na denúncia (a denúncia já copia o bloco `food`, do qual o rótulo pode ser recalculado).
- **P-7 (HIPÓTESE):** um rótulo é uma caracterização; algumas pessoas podem não querer ser "resumidas" mesmo com as cozinhas visíveis. Ver OQ-M13-02.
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
- Favoritos, faixa de preço, restrições, intenção, agenda, gênero como entrada (salvo nova decisão, §9).
- Mudança no score, nos motivos, no selo ou na ordem do Descobrir; filtro ou busca por rótulo.
- Selos, níveis, conquistas, compartilhamento externo (imagem/story).
- Evento novo de analytics, gravação do rótulo no banco, migração (salvo OQ-M13-02 opção A).
- Painel web (restaurante e admin), push, iOS, outros idiomas, histórico de rótulos.
- Atualização do pitch (outro item da D-35).

## 9. OPEN QUESTIONS (decisão do dono)

**OQ-M13-01 — Favoritos entram no rótulo?** O pedido cita os favoritos como entrada, mas a D-33 fecha tudo o que vem deles antes do match, e o card do Descobrir é antes do match.
- **A (recomendada):** não entram, em nenhum momento. Mantém a D-33 sem exceção e o rótulo igual antes e depois do match.
- B: entram só depois do match (o rótulo muda após o match; exige segunda versão da regra e cuidado para não revelar a lista inteira).
- C: entram sempre (contraria a D-33; não recomendada).

**OQ-M13-02 — O rótulo tem um "Mostrar no perfil" próprio?**
- **A:** sim, interruptor próprio (nova chave em `visible_fields`, migração), ligado em contas novas e desligado nas existentes (como D-26/D-28).
- **B (recomendada):** não; aparece sempre que cozinhas ou estilo estiverem visíveis e some quando os dois estão ocultos. Motivo: o rótulo é recalculável a partir do que já está visível, então um interruptor só esconderia na tela, sem proteger dado (mesma lógica da D-30). Sem migração.
- C: desligado para todos até a pessoa ligar.

**OQ-M13-03 — A faixa de preço entra no rótulo quando está visível?**
- **A (recomendada):** não no M13. Ela vem desligada por padrão (D-26), então quase ninguém teria a variação, e adjetivos de preço ("econômico", "sofisticado") podem soar como julgamento de renda.
- B: sim, como modificador opcional (ex.: "· de mesa caprichada" para 3–4), só com `price_range` visível.

Além das OQs, ficam **PENDENTES DE APROVAÇÃO** do dono: o marco M13 como um todo, o formato "Paladar …" e todos os textos das listas fechadas (§3.3–3.5).
