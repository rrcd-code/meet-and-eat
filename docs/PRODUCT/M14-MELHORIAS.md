# M14 — Melhorias vindas da demonstração a amigos (requisitos)

Data: 2026-12-25. Autor: PO (agente). Origem: o dono mostrou o app a amigos e trouxe cinco pedidos; respondeu às perguntas de múltipla escolha (AskUserQuestion) e no chat em 25/12/2026 e escreveu "pode começar" (texto literal). Decisões: **D-42 a D-48** (`docs/PRODUCT/DECISIONS-M0.md` e `docs/ARCHITECTURE/DECISION-LOG.md`). D-47 responde às OQ-M14-01..03; D-48 responde à dedução das restrições do par (QA68-5).

**Estado do documento:** respostas do dono CONFIRMADAS (D-42..D-48); OQ-M14-01..03 fechadas pela D-47 e QA68-5 pela D-48 (§11); desenho técnico, chaves, mapeamentos, textos novos de UI, tokens, ícones e divisão em PRs são PROPOSTA; nada implementado neste PR (zero diff em `supabase/`, `apps/` e `packages/`). O "pode começar" é a autorização do dono para seguir; **o alcance dessa autorização é leitura do coordenador** (não foi perguntado item a item), e cada PR de código passa por QA, Gatekeeper e autorização humana para o merge (CLAUDE.md). Sem custo e sem serviço externo. *Revisado pelo QA #68 (QA68-1..9, reteste R1..R7) e pelo Gatekeeper #68 (GK68-1..9), sem apagar as decisões.*

Rótulos: **CONFIRMADO** (resposta do dono a uma pergunta, ou fato do código na `main` `1b7abb1`), **PEDIDO** (texto literal trazido pelo dono, sem pergunta), **PROPOSTA** (desenho do PO ou do coordenador; inclui o que o dono só "não se opôs"), **HIPÓTESE**, **PENDENTE DE APROVAÇÃO**, **OPEN QUESTION**.

## 1. Fontes

| Fonte | Conteúdo | Estado |
| ----- | -------- | ------ |
| Amigo do dono, via dono (25/12/2026) | Cinco comentários, texto literal em cada tema (§3–§7) | PEDIDO (texto CONFIRMADO); é **um** relato, não amostra |
| Respostas do dono no AskUserQuestion (25/12/2026) | D42-01..03, D43-01..02, D44-01..02, D46-01, D47-01..03, D48-01 | CONFIRMADO |
| Mensagens do coordenador no chat (25/12/2026) | "Várias faixas: dá para marcar mais de uma, por exemplo $ e $$." (escrita logo depois das respostas sobre a faixa de preço; confirmada pelo coordenador no GK #68); privacidade do score da faixa (D42-04); correção de UI (D-45); o dono não se opôs | PROPOSTA (não se opor não é aprovar). A PROPOSTA do painel do restaurante (D43-04) foi confirmada depois pela D-47 Q3 e a dos restaurantes pela faixa de quem vê (D42-05) pela D-47 Q1 |
| "pode começar" (dono, 25/12/2026) | Autorização para seguir | CONFIRMADO (texto); alcance PROPOSTA |
| Código da `main` `1b7abb1` | Fatos da §2 | CONFIRMADO no código |
| Estado de distribuição (coordenador, 25/12/2026; QA68-1/2, QA68-R3, GK68-3) | Sem conta Expo, nenhum build EAS, `eas.json` só configuração; o app só roda pelo Expo Go, que carrega o bundle atual com o banco do mesmo PC; o beta (D-01) não foi lançado | PROPOSTA (fato informado pelo coordenador; base do §9) |
| Pitch v3 | — | Não lido nesta sessão (fora do repositório) |

## 2. Fatos do código hoje (CONFIRMADO, `main` `1b7abb1`)

**Faixa de preço**
- Pessoa: `public.food_profiles.price_range smallint check (price_range between 1 and 4)`, **um valor só** (`20261211010000_onboarding.sql`). O app grava direto na tabela (`saveFood`, grant de coluna em `food_profiles`). Obrigatória para concluir o cadastro (`complete_onboarding`, `admin_reinstate_account`, `private.assert_active_profile_complete` e o app `foodComplete` exigem `price_range is not null`).
- Restaurante: `public.restaurants.price_range smallint not null`, 1–4, editada só pelo admin (`admin_upsert_restaurant`, `apps/web/src/admin/RestaurantForm.tsx`).
- Textos no app: `PRICE_LABEL` (`$ Econômico`, `$$ Moderado`, `$$$ Caprichado`, `$$$$ Especial`) e `priceText` ("$$ · moderado", leitor de tela "Faixa de preço: moderado, 2 de 4").
- Visibilidade (D-26): chave `price_range` em `profile_food_visibility.visible_fields`; conta nova começa **sem** ela; conta anterior ao M11 sem linha = tudo oculto.
- Score (`private.compute_score`, `20261223050000_m11c3_reasons_visibility.sql`): componente `preco` (peso 10 de 100), `c_preco = 1 - |a - b| / 3`, calculado **mesmo com a faixa oculta** (M11C3-02; OQ-M11-15 aberta). O motivo "Mesma faixa de preço" só aparece se o candidato deixou a faixa visível (D-30).
- Restaurantes sugeridos: **só depois do match**, em `public.get_match_restaurants(p_match)` (`20261223020000_m10a_reads_signals_cover.sql`), telas `match/[id]` e `plan/[matchId]`. Filtro de preço com a faixa **das duas pessoas** (±1 de cada). O Descobrir **não mostra restaurantes**.
- Exportação do admin (M13-C1) leva `faixa_preco` com o valor único.

**Restrições alimentares**
- Catálogo `public.catalog_dietary_restrictions` (8 chaves): `vegetariano`, `vegano`, `sem_gluten`, `sem_lactose`, `halal`, `kosher`, `alergia_frutos_do_mar`, `alergia_amendoim`. O app lê o catálogo do banco.
- Da pessoa: `public.dietary_private.restrictions text[]`, só o dono lê (RLS com consentimento `restricoes_alimentares` ativo); revogar apaga (D-40/D-41). **Exceção existente:** a exportação de dados do admin (M13-C1, `20261224000000_m13c1_blocked_accounts.sql`) inclui `restricoes_alimentares`; é a cópia ao titular da LGPD (D40-02), feita a pedido dele e auditada.
- Do restaurante: `public.restaurants.dietary_options text[]`, gravado **só pelo admin** (insert/update revogados de `authenticated`). O operador só marca tags nos itens do cardápio (`catalog_menu_tags`, 10 tags: as 8 equivalentes + `apimentado` e `para_compartilhar`).
- **Filtro do par (fato de código, risco de privacidade):** `get_match_restaurants` exige `r.dietary_options @> (união das restrições das duas pessoas)`. Quem vê a lista encolher pode deduzir que a outra pessoa tem uma restrição (dado sensível). Decidido pela D-48 (§4).

**Filhos**
- `public.profile_details` (`20261223000000_m9a1_profiles_likes.sql`): `has_children text check in ('sim','nao')` e `children_plans text check in ('quero','nao_quero','aberto','ainda_nao_sei')` (check, não enum), repetidos em `v_opts` de `set_profile_details`; ambos em `hidden_fields_known`. Opcionais e independentes (US-58).
- App (`profile-extras-rules.ts`, `DetailsForm.tsx`): "Tem filhos" (Sim/Não) e "Planos de ter filhos" (`Quero ter`, `Não quero ter`, `Estou aberto(a)`, `Ainda não sei`); chips para quem vê: "Quer ter filhos", "Não quer ter filhos", "Aberto(a) a ter filhos", "Ainda não sabe sobre filhos". Exportação leva `filhos` e `planos_filhos`.

**Disponibilidade**
- `app/(onboarding)/availability.tsx` e `app/edit/availability.tsx`: por dia, uma linha `flexDirection: 'row'` com **`flexWrap: 'wrap'`**, nome do dia com largura 44 e três `Chip` de largura livre. Sem cabeçalho. HIPÓTESE da causa do "layout quebrado": com tela estreita ou fonte grande os chips quebram linha e as colunas desalinham (confirmar com print).

**Cores (tema Noite, `ui/theme.ts` = `docs/BRAND/tokens.json`)**
- `carvao #0E0C0B`, `superficie #1A1614`, `superficie-2 #241E1B`, `linha #3A312C`, `contorno #8A7D73`, `brasa #F26B4B`, `brasa-texto #F58A6F`, `sobre-brasa #0E0C0B`, `tinta #F6EFE6`, `tinta-suave #B8ADA3`.
- `Chip`: fundo `superficie`, borda 1,5 em `contorno`; selecionado com fundo `primarySoft` (`#41251E`), borda e texto em brasa e check. `Section` sem fundo próprio.
- Razões WCAG 2.1 medidas (conferidas pelo QA #68): `superficie`/`carvao` **1,09:1**; `superficie-2`/`carvao` 1,19:1; `contorno`/`carvao` 4,89:1; `contorno`/`superficie` 4,50:1; `contorno`/`superficie-2` 4,12:1; `primarySoft`/`superficie` **1,29:1**; brasa/`primarySoft` 4,63:1; `sobre-brasa`/brasa 6,49:1.

**Identidade gastronômica (M13)**
- 7 arquétipos (`packages/shared/src/food-identity.ts`, `A1`..`A7`, `FOOD_IDENTITY_RULES_VERSION = 1`; textos em `apps/mobile/src/lib/food-identity-text.ts`): A1 "Paladar explorador", A2 "Paladar boêmio", A3 "Paladar apreciador", A4 "Paladar romântico", A5 "Paladar diurno", A6 "Paladar certeiro", A7 "Paladar versátil".
- Ícone igual para todos os tipos: `FoodIdentitySection` (perfil aberto, pré-visualização, perfil próprio) usa `Ionicons "sparkles"`; o `CandidateCard` mostra o rótulo **visível** com `Ionicons "sparkles-outline"` (`testID="card-food-identity"`) e repete o texto a11y no `summary` (corrigido pelo QA68-8).

## 3. Faixa de preço (D-42, D-47)

Pedido do amigo (literal): "Poderia dar pra escolher mais de uma opção de faixa de preço e deixar dinâmico pra n precisar ir no perfil alterar quando recebe salario."

### 3.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-P1. A pessoa escolhe **uma ou mais** faixas entre `$`, `$$`, `$$$`, `$$$$`. | **PEDIDO do dono via amigo (texto literal)**: "Poderia dar pra escolher mais de uma opção de faixa de preço"; o coordenador escreveu ao dono, no chat, logo depois das respostas sobre a faixa de preço, "Várias faixas: dá para marcar mais de uma, por exemplo $ e $$.", sem objeção. Não foi pergunta (QA68-6). **Mínimo de 1** (faixa continua obrigatória): PROPOSTA |
| R-P2. Troca rápida por um botão no topo do Descobrir; toca e troca na hora. | CONFIRMADO (D42-01). O exemplo "Bolso hoje: $ $$" estava na descrição da opção; **o nome passa a "Minha faixa: $ $$" (CONFIRMADO pela D49-02; GK68-1)**, porque "hoje" sugere algo temporário e o valor fica salvo |
| R-P2a. A folha da troca rápida diz o que a troca muda (restaurantes sugeridos para você e, com a R-P5, a compatibilidade só com quem também mostra a faixa), avisa que a troca altera a faixa salva no seu perfil e vale até você mudar de novo, e mostra se a faixa aparece ou não no seu perfil, com atalho para "O que aparece no perfil". | PROPOSTA (GK68-1; transparência, LGPD art. 6º VI e art. 9º) |
| R-P3. A faixa muda os restaurantes sugeridos **e** a compatibilidade entre pessoas. | CONFIRMADO (D42-02, multiseleção) |
| R-P4. A faixa continua oculta no perfil por padrão; só aparece se a pessoa ligar. | CONFIRMADO (D42-03; mantém a D-26) |
| R-P5. A faixa só soma pontos quando **as duas pessoas** deixaram a faixa visível; se uma ocultou, o componente `preco` sai do cálculo do par. | **CONFIRMADO (D49-01):** "Só se as duas mostrarem (Recomendado)". Fecha a parte de preço da OQ-M11-15 e resolve o R-M14-7 |
| R-P6. Os restaurantes sugeridos usam sempre a faixa **da própria pessoa** que está vendo; as duas pessoas do match podem ver listas diferentes. | **CONFIRMADO (D47-01):** "Cada um pela própria faixa (Recomendado)" (descrição: "Ninguém descobre a faixa do outro pela lista") |
| R-P7. A troca rápida grava a mesma faixa do Perfil (um dado só). | PROPOSTA |

### 3.2 Desenho técnico (PROPOSTA)

- **Dado (migração limpa, §9):** `food_profiles.price_ranges smallint[]` substitui `price_range` no próprio M14-B: preenche `price_ranges = array[price_range]`, troca todas as leituras e escritas e **remove `price_range`**. Check: não vazia quando preenchida, valores 1–4, sem repetição, gravada ordenada (gatilho como o de `cuisines`). Grants de coluna trocados para `price_ranges`. Sem espelho e sem caminho antigo.
- **Score (R-P5):** `sh_price_par = 'price_range' ∈ visible_fields(viewer) ∧ 'price_range' ∈ visible_fields(candidate)` (a chave de visibilidade continua `price_range`). Falso → `preco` sai do numerador e do denominador (renormalização). Verdadeiro → `c_preco = 1` com faixa em comum; senão `1 - (menor distância entre as faixas) / 3`. Motivo "Faixa de preço em comum" (texto PROPOSTA), só com `sh_price_par` e interseção.
- **Restaurantes (R-P6, CONFIRMADO):** `get_match_restaurants` filtra só por `r.price_range = any(price_ranges de auth.uid())`. A faixa da outra pessoa não entra. A tolerância ±1 cai (a pessoa já escolhe várias faixas; PROPOSTA).
- **RPC de troca rápida:** `set_my_price_ranges(p_ranges smallint[])`, `security definer`, lista positiva de status (só `active`; `pending_onboarding` usa o cadastro), valida 1–4 e não vazia. Sem limite de trocas: com R-P5 e R-P6 trocar não revela dado de ninguém. **A R-P5 é pré-requisito do botão (M14-02):** sem ela, a troca de um toque torna trivial a sondagem da faixa oculta pelo score (OQ-M11-15); ver R-M14-7.
- **Bloco `food`:** devolve `price_ranges` (lista) com a regra de visibilidade da D-26.

### 3.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-01 | No cadastro e em Perfil → gostos, a faixa aceita de 1 a 4 seleções; com 0, continuar/salvar fica desativado e aparece o aviso. | RNTL nas duas telas; pgTAP: `'{}'`, `{0}`, `{5}` e repetidos recusados | PEDIDO (multiseleção); mínimo 1 PROPOSTA |
| M14-02 | O topo do Descobrir tem um botão com as faixas atuais (ex.: "Minha faixa: $ $$"); tocar abre a folha; salvar grava e recarrega o feed sem sair da tela. | RNTL do Descobrir; lib chama a RPC uma vez | CONFIRMADO (D42-01); nome, texto e desenho PROPOSTA |
| M14-02a | A folha mostra: (1) o que a troca muda (restaurantes sugeridos e compatibilidade, no texto da variante vigente da R-P5); (2) que a troca altera a faixa salva no perfil e vale até mudar de novo; (3) o estado "Sua faixa aparece no seu perfil." **ou** "Sua faixa não aparece no seu perfil.", conforme `visible_fields`; (4) o atalho "Mudar o que aparece no perfil", que abre `/edit/food-visibility`. Nenhum texto da folha ou do botão contém "hoje", "renda" ou "salário". | RNTL com a faixa **visível** e com a faixa **oculta** (dois testes), texto exato da §13, navegação do atalho; teste que varre os textos da folha | PROPOSTA (GK68-1) |
| M14-03 | A faixa do botão do Descobrir é a mesma de Perfil → gostos. | Teste: troca no Descobrir, abre a edição, mesmas faixas | PROPOSTA |
| M14-04 | Conta nova continua sem `price_range` em `visible_fields`; conta anterior continua sem linha. Ligar mostra todas as faixas; desligar esconde. | pgTAP do gatilho e do bloco `food` | CONFIRMADO (D42-03/D-26) |
| M14-05 | Com a faixa oculta por **qualquer** das duas pessoas, mudar a própria faixa **não muda** o score nem a ordem do feed. | pgTAP: candidato oculto, viewer troca a faixa 4 vezes, score idêntico; repetir com viewer oculto | PROPOSTA (R-P5) |
| M14-06 | Com as duas visíveis, faixa em comum dá `preco` cheio; sem faixa em comum, cai com a distância; "Faixa de preço em comum" só com interseção. | pgTAP com pares fixos; `packages/shared/src/score.ts` espelha e testa | PROPOSTA |
| M14-07 | Com o preço fora do par, o score é a soma dos outros 5 componentes renormalizada. | pgTAP | PROPOSTA |
| M14-08 | **No filtro de preço**, a lista de restaurantes de cada pessoa depende só das faixas dela; trocar a faixa da outra pessoa não muda a lista de quem vê. (Cozinhas, localização e raio do par continuam no cálculo da lista: R-M14-8, GK68-5.) | pgTAP: B troca faixas; lista de A idêntica | CONFIRMADO (D47-01) |
| M14-09 | Restaurante fora das faixas da pessoa não aparece; numa das faixas aparece (com raio, status e restrições da D-48). | pgTAP | PROPOSTA |
| M14-10 | Conta `banned`/`suspended` não troca a faixa (erro neutro, como no M13-C1). | pgTAP | PROPOSTA (segue o padrão da D39-01 "Bloquear tudo", mas a RPC nova não foi perguntada; QA68-6) |
| M14-11 | O painel do admin continua com uma faixa por restaurante. | Teste do `RestaurantForm` inalterado | PROPOSTA |
| M14-11a | Depois da migração, toda conta tem `price_ranges = {valor antigo}`; `price_range` não existe em `food_profiles`; cadastro, reativação e `assert_active_profile_complete` usam `price_ranges`; a exportação leva `faixas_preco` (lista). | Teste de upgrade com uma conta por faixa e uma sem faixa; pgTAP; `grep price_range` em `apps/mobile/src` e `packages/shared/src` só acha a chave de visibilidade e o preço do restaurante. A linha `price_range: 4` de `packages/shared/src/food-identity.test.ts:470` **pode** virar `price_ranges: [4]`, com a mesma asserção (GK68-7) | PROPOSTA |

## 4. Restrições alimentares (D-43, D-47, D-48)

Pedido do amigo (literal): "Acredito q teriam mais opções da uma olhada".

### 4.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-D1. Entram "Pescetariano" e "Sem açúcar"; "Sem açúcar" inclui quem evita açúcar por diabetes, sem citar a doença. | CONFIRMADO (D43-01) |
| R-D2. Entram "Alergia a peixe", "Alergia a soja" e "Alergia a castanhas e nozes". | CONFIRMADO (D43-02) |
| R-D3. As restrições só filtram restaurantes e não são vistas por outras pessoas nem pelo restaurante; o admin não as vê como rótulo, **fora a exportação ao titular** (M13-C1, a pedido dele e auditada; QA68-4). | CONFIRMADO (regra vigente OQ-06b, informada pelo coordenador; a exceção da exportação é fato de código e D40-02) |
| R-D4. O restaurante marca essas opções no painel; **só dono e gerente**. | **CONFIRMADO (D47-03):** "Dono e gerente (Recomendado)" (a pergunta já partia do painel, o que confirma a PROPOSTA da D43-04). Que o admin continue marcando pelo `admin_upsert_restaurant` é **PROPOSTA** (não perguntado; QA68-6) |
| R-D5. No match, **cada pessoa filtra os restaurantes pelas próprias restrições**; as do outro não entram. O restaurante sugerido pode não atender o par. | **CONFIRMADO (D48-01):** "Cada um filtra pelas próprias (Recomendado)" (descrição: "Igual à faixa de preço. Ninguém deduz nada do outro, mas o restaurante pode não atender o par.") |

### 4.2 Desenho técnico (PROPOSTA)

- Catálogo (só dados): `pescetariano` "Pescetariano", `sem_acucar` "Sem açúcar", `alergia_peixe` "Alergia a peixe", `alergia_soja` "Alergia a soja", `alergia_castanhas` "Alergia a castanhas e nozes" (rótulos CONFIRMADOS; chaves PROPOSTA). Estilos depois de `kosher`; alergias junto das alergias.
- Tags novas no cardápio (`catalog_menu_tags`): "Pescetariano", "Sem açúcar", "Sem peixe", "Sem soja", "Sem castanhas e nozes" (textos PROPOSTA).
- Sem equivalência implícita (vegetariano **não** conta como pescetariano): cada restaurante marca explicitamente.
- **R-D5 no banco:** `get_match_restaurants` troca a união por `r.dietary_options @> restrições de auth.uid()`. Como a lista pode não atender o par, a tela do match ganha uma linha fixa, igual para todos: "Sugestões pelo seu perfil. Confirme com a outra pessoa se o lugar serve para os dois." (texto PROPOSTA). A linha não muda com as restrições do outro.
- **Painel (R-D4):** RPC `restaurant_set_dietary_options(p_restaurant_id, p_options text[])`, `security definer`, `search_path` vazio, exige membro `dono` ou `gerente` do restaurante, conta `restaurant_operator` ativa e restaurante ativo; grava `audit_log` (ator, restaurante, antes e depois). Aviso de declaração do restaurante (R-02 do D18) mantido.

### 4.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-12 | O catálogo tem 13 opções (8 + 5) com os rótulos literais; cadastro e edição mostram as novas sem lista fixa no código. | pgTAP do catálogo; RNTL | CONFIRMADO (rótulos); chaves PROPOSTA |
| M14-13 | Gravar restrição nova exige o consentimento `restricoes_alimentares`; revogar apaga todas. | pgTAP (`erase_on_dietary_consent_revoke`) | CONFIRMADO (regra vigente) |
| M14-14 | Nenhuma RPC lida por **outra pessoa** ou pelo **restaurante** inclui as restrições de alguém (inclusive as novas); no admin, só a exportação ao titular (M13-C1) as inclui, com registro em `audit_log`. | pgTAP/grep em `get_profile_card`, `get_discovery_feed`, `get_restaurant_requests`, surpresas e cópia de denúncia; pgTAP da exportação com auditoria | CONFIRMADO (R-D3, com a exceção de fato de código) |
| M14-15 | O filtro do match usa só as restrições de quem vê: A com `vegano` e B sem restrição → a lista de B **não muda** quando A marca ou desmarca `vegano`; a lista de A só tem restaurantes com `vegano`. | pgTAP: B lê a lista antes e depois da mudança de A, listas idênticas | CONFIRMADO (D48-01) |
| M14-15a | A tela do match mostra a linha fixa de sugestão pelo próprio perfil, sempre igual, com ou sem restrições de qualquer lado. | RNTL | PROPOSTA (texto) |
| M14-16 | `dono` e `gerente` de restaurante ativo, com conta `restaurant_operator` ativa, marcam e desmarcam as 13 opções **só do próprio restaurante** pela RPC; `funcionario`, membro de outro restaurante, usuário comum e conta suspensa/banida são recusados com erro neutro; cada mudança grava `audit_log` com antes e depois. | pgTAP: dono ok, gerente ok, funcionário recusado, outro restaurante recusado, auditoria criada; Vitest (funcionário não vê o controle) | CONFIRMADO (papéis, D47-03); RPC e auditoria PROPOSTA |
| M14-17 | Sem restaurante que atenda, a tela do match mostra o vazio com texto (não erro). | RNTL | PROPOSTA |
| M14-18 | O painel do cardápio lista as 5 tags novas. | Vitest do `MenuBoard`; pgTAP | PROPOSTA |

## 5. Filhos (D-44, D-47)

Pedido do amigo (literal): "Não entendi as respostas de ter filhos achei ambíguo e parecidas".

### 5.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-F1. As 6 opções de "Planos de ter filhos": "Quero ter filhos", "Não quero ter filhos", "Tenho filhos e quero mais", "Tenho filhos e não quero mais", "Talvez no futuro" e "Prefiro não dizer"; "Talvez no futuro" substitui "Estou aberto(a)" e "Ainda não sei" e não depende de gênero. | CONFIRMADO (D44-01) |
| R-F2. Quem tinha "Estou aberto(a)" ou "Ainda não sei" passa automaticamente para "Talvez no futuro". | CONFIRMADO (D44-02) |
| R-F3. "Tem filhos? (sim/não)" sai do app e do banco; as respostas atuais são convertidas. | CONFIRMADO (D47-02) |
| R-F4. A conversão não inventa informação: quando o valor novo diz algo sobre ter filhos que a pessoa não respondeu, ou perde algo que ela respondeu, ela recebe um aviso de revisão. | PROPOSTA (QA68-3) |
| R-F5. **Se qualquer campo de origem (`has_children` ou `children_plans`) estava oculto, o valor novo fica oculto.** | PROPOSTA (QA68-3, generaliza a regra anterior) |

### 5.2 Tabela de conversão (mapeamento PROPOSTA, derivado da D47-02; o dono não viu a tabela — QA68-6)

Aplicada uma vez no M14-B, sobre os valores originais, antes de trocar o check e de remover `has_children`. A leitura usada (PROPOSTA): as opções sem "Tenho filhos" ("Quero ter filhos", "Não quero ter filhos", "Talvez no futuro") **sugerem** que a pessoa não tem filhos; por isso, sem a resposta "Tem filhos", esse valor afirmaria algo não respondido.

| `has_children` | `children_plans` | Valor novo | Revisão (`children_review`) | Justificativa |
| -------------- | ---------------- | ---------- | --------------------------- | ------------- |
| `sim` | `quero` | `tenho_quero_mais` | — | Exemplo do coordenador; sem perda |
| `sim` | `nao_quero` | `tenho_nao_quero_mais` | — | Exemplo do coordenador; sem perda |
| `nao` | `quero` | `quero` | — | Sem perda |
| `nao` | `nao_quero` | `nao_quero` | — | Sem perda |
| `nao` | `aberto` / `ainda_nao_sei` | `talvez_futuro` | — | D44-02; sem perda além da junção aceita |
| nulo | `quero` / `nao_quero` | igual | `sem_resposta_filhos` | QA68-3: o valor passa a sugerir "não tem filhos", que a pessoa não respondeu |
| nulo | `aberto` / `ainda_nao_sei` | `talvez_futuro` | `sem_resposta_filhos` | D44-02 + mesmo motivo da linha anterior |
| `sim` | `aberto` / `ainda_nao_sei` | `talvez_futuro` | `tinha_sim` | Ambíguo: "Tenho filhos e quero mais" atribuiria um desejo não declarado; "Talvez no futuro" mantém o que ela disse dos planos, mas sugere "sem filhos" — a revisão corrige |
| `sim` | nulo | nulo | `tinha_sim` | Ambíguo: as opções "Tenho filhos e …" exigem dizer se quer mais |
| `nao` | nulo | nulo | `tinha_nao` | Ambíguo: "Quero"/"Não quero" inventariam o plano |
| nulo | nulo | nulo | — | Nada a converter |

São 15 combinações (3 valores de `has_children` × 5 de `children_plans`), todas cobertas.

**Sem perder informação (PROPOSTA):** `has_children` é removida no M14-B (§9). O que as 6 opções não representam fica numa coluna nova e pequena, `profile_details.children_review text check in ('sem_resposta_filhos','tinha_sim','tinha_nao')`, só nas linhas marcadas acima. Ela não é lida por ninguém além da própria pessoa (`get_my_profile_extras` devolve `children_review`) e alimenta o aviso de revisão (§13). **Só vira nula quando a pessoa confirma o campo de filhos** (GK68-9, QA68-R7): pela RPC `confirm_children_plans(p_value text)` (valor atual ou novo; nulo permitido), `security definer`, lista positiva de status (só `active`, como no M13-C1), usada pelo botão "Está certo" (mantém o valor) e pelo salvar do fluxo "Revisar" (que abre os detalhes com o campo de filhos em foco). **No fluxo "Revisar" a única escrita é `confirm_children_plans`, que grava o valor e zera a revisão na mesma transação e valida `p_value` contra as 6 chaves (D49-05, QA68-S3; PROPOSTA).** `set_profile_details` **não** zera a revisão, porque salvar outro campo não confirma o de filhos. **Enquanto `children_review = 'tinha_sim'`, `children_plans` fica oculto para terceiros** (QA68-R4, PROPOSTA), porque `talvez_futuro` ou nulo sugeriria "sem filhos" a quem vê. **O mesmo vale para `sem_resposta_filhos`** (CONFIRMADO, D-50: "Esconder até a pessoa confirmar (Recomendado)"), porque "Quero ter filhos" ao lado de "Tenho filhos e…" sugere "não tem filhos", o que a pessoa nunca disse. Ela substitui a "guarda temporária" de `has_children` da versão anterior (coerente com o QA68-3, que pede revisão também para nulo + plano). Entra na exportação ao titular enquanto existir.

**Visibilidade (R-F5):** `children_plans` novo fica em `hidden_fields` se `has_children` **ou** `children_plans` estava lá, em qualquer linha da tabela. Depois, `has_children` sai de `hidden_fields` e do check `hidden_fields_known`.

### 5.3 Desenho técnico (PROPOSTA)

- Chaves: `quero`, `nao_quero` (mantidas, só o texto muda), `tenho_quero_mais`, `tenho_nao_quero_mais`, `talvez_futuro`, `prefiro_nao_dizer`. `aberto`, `ainda_nao_sei` e a chave `has_children` passam a ser recusados por `set_profile_details` (`invalid_option`), em `p_details` e em `p_hidden`. Sem camada de compatibilidade (§9).
- Leituras (`profile_public_card`, cartão, feed, pré-visualização, `get_my_profile_extras`) sem `has_children`.
- App: sai "Tem filhos" do `DetailsForm`, de `FIELD_LABEL`, `HAS_CHILDREN*`, `DETAIL_FIELDS` e `detailChips`; os tipos em `packages/shared` perdem `has_children`; aviso de revisão no Perfil quando `children_review` não é nulo.
- Chips para quem vê (textos PROPOSTA): "Quer ter filhos", "Não quer ter filhos", "Tem filhos e quer mais", "Tem filhos e não quer mais", "Talvez filhos no futuro". "Prefiro não dizer" **não gera chip**.
- Exportação (M13-C1): `planos_filhos` (valor novo) e `revisao_filhos` enquanto existir; `filhos` sai.
- `report_evidence` já gravado não é reescrito; o painel de moderação traduz as chaves antigas (`has_children`, `aberto`, `ainda_nao_sei`) para o texto antigo.
- Seed local: perfis fictícios nas chaves novas.

### 5.4 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-19 | A edição mostra exatamente as 6 opções, nessa ordem, escolha única, com opção de deixar em branco; não existe o campo "Tem filhos". | RNTL do `DetailsForm` | CONFIRMADO (D44-01, D47-02) |
| M14-20 | Depois da migração, cada uma das 15 combinações tem o valor novo e o `children_review` da tabela; nenhuma linha tem `aberto`/`ainda_nao_sei`; a coluna `has_children` não existe. | Teste de upgrade com uma linha sintética por combinação | Mapeamento PROPOSTA (derivado da D47-02); `aberto`/`ainda_nao_sei` → `talvez_futuro` CONFIRMADO (D44-02) |
| M14-21 | `set_profile_details` aceita as 6 chaves e recusa `aberto`, `ainda_nao_sei` e a chave `has_children` em `p_details` e em `p_hidden`; não altera `children_review`. | pgTAP | PROPOSTA |
| M14-22 | Nenhum texto das opções nem dos chips varia com gênero. | Teste que varre os rótulos por `(a)`/`(o)` | CONFIRMADO (D44-01) |
| M14-23 | Em **toda** linha da tabela, se `has_children` ou `children_plans` estava em `hidden_fields`, o valor novo fica oculto (ex.: `nao`+`quero` com só `has_children` oculto → `quero` oculto). | Teste de upgrade: para cada combinação com valor novo, **quatro** variantes de `hidden_fields` (só `has_children`, só `children_plans`, os dois, nenhum; QA68-R5) | PROPOSTA (R-F5) |
| M14-24 | Nenhuma RPC devolve `has_children`. | pgTAP/grep | CONFIRMADO (D47-02) |
| M14-24a | Só quem tem `children_review` vê o aviso, com o texto do seu caso. `confirm_children_plans` zera `children_review` (com "Está certo" ou no fluxo "Revisar"); salvar outro detalhe por `set_profile_details` **não** zera; conta `banned`/`suspended` é recusada. Com `tinha_sim` ou `sem_resposta_filhos` (D-50), `children_plans` não aparece para terceiros até a confirmação. Ninguém além da pessoa lê o campo. | pgTAP (as duas RPCs, status, cartão/feed sem o chip com `tinha_sim`); RNTL do Perfil | PROPOSTA (GK68-9) |
| M14-24b | A exportação leva `planos_filhos` novo e `revisao_filhos` quando existir; não leva `filhos`. | pgTAP da exportação | PROPOSTA |
| M14-24c | `report_evidence` antigo não muda; o painel de moderação mostra as chaves antigas com o texto antigo. | Teste de upgrade (hash igual); Vitest | PROPOSTA |

## 6. Horários e contraste (D-45)

Pedido do amigo (literal): "Layout quebrado e falta de contraste visual do fundo do app". Sem pergunta ao dono: **toda a correção é PROPOSTA** do coordenador, informada no chat. Visual PENDENTE DE APROVAÇÃO.

### 6.1 Grade de horários (PROPOSTA)

- R-H1. Grade fixa: cabeçalho + 7 linhas (dias); Manhã, Tarde e Noite em 3 colunas de largura igual (`flex: 1`), sem `flexWrap`. Um componente (`AvailabilityGrid`) no cadastro e na edição.
- R-H1a. **Escolha para fonte grande (QA68-9a): rótulos abreviados**, não rolagem horizontal. Com `PixelRatio.getFontScale() > 1.3`, o cabeçalho mostra "M", "T", "N" e, acima da grade, a legenda "M = manhã · T = tarde · N = noite"; abaixo disso mostra "Manhã", "Tarde", "Noite". As células não têm texto, só o estado (check). Os nomes acessíveis são sempre por extenso. Motivo: rolagem horizontal esconde colunas e dificulta o TalkBack; com 3 colunas a abreviação é curta e a legenda resolve.
- Medida de referência: 320 dp − 2 × 16 dp de margem − 44 dp do dia = 244 dp ÷ 3 ≈ 81 dp por célula (≥ 48).

### 6.2 Tokens de contraste (PROPOSTA, medidos com WCAG 2.1)

Alvos (QA68-9b): fundo das áreas e dos chips contra o fundo da tela **≥ 1,5:1** (distinção visual; não é exigência WCAG); borda dos controles **≥ 3:1** contra o fundo do chip e contra o fundo onde ele está (WCAG 1.4.11); selecionado contra não selecionado **≥ 3:1** entre os fundos; texto **≥ 4,5:1** (WCAG 1.4.3).

Tokens propostos (os que não mudam ficam como estão; todos PROPOSTA; GK68-6):

| Token | Noite | Dia | Uso |
| ----- | ----- | --- | --- |
| `superficie-controle` (novo) | `#3A312C` (mesmo valor de `linha`) | `#D8C7B1` | Fundo das áreas com controles (`Section` com chips) e do chip não selecionado |
| `contorno` (alterado) | `#A09286` (era `#8A7D73`) | `#6B5D52` (era `#857467`) | Borda dos chips e campos |
| `divisor-controle` (novo) | `#8A7D73` | `#786759` | Divisória dentro das áreas de controles (`linha` some ali: 1,00 Noite e 1,01 Dia; QA68-R6) |
| `selecionado` (novo) | `#F26B4B` (= `brasa`) | `#8E301B` | Fundo do chip selecionado (laranja sólido) |
| `sobre-selecionado` (novo) | `#0E0C0B` (= `sobre-brasa`) | `#FFFFFF` | Texto e check do selecionado |
| `tinta-suave` (Dia alterado) | `#B8ADA3` (igual) | `#574B43` (era `#6B5E55`) | Dicas dentro das áreas |
| `erro` (Dia alterado) | `#FF7A7A` (igual) | `#8F1A12` (era `#B42318`) | Avisos de erro dentro das áreas |
| `brasa-texto` (Dia alterado) | `#F58A6F` (igual) | `#8E301B` (era `#B23F24`) | Links e destaques em texto |
| `mare` (Dia alterado) | `#3CC2B3` (igual) | `#135A54` (era `#1B766E`) | Confirmações em texto |
| `dende-texto` (novo) | `#F5A524` (= `dende`) | `#6B4300` | Destaque dendê **em texto**; `dende` continua só para preenchimento (selos, ilustrações) |

Razões medidas pelo PO (WCAG 2.1):

| Par | Noite | Dia | Alvo |
| --- | ----- | --- | ---- |
| `superficie-controle` / `carvao` | **1,54** | **1,53** | ≥ 1,5 |
| `tinta` / `superficie-controle` | 11,12 | 10,71 | ≥ 4,5 |
| `tinta-suave` / `superficie-controle` | 5,76 | 5,10 | ≥ 4,5 |
| `erro` / `superficie-controle` | 5,02 | 5,47 | ≥ 4,5 |
| `brasa-texto` / `superficie-controle` | 5,28 | 4,92 | ≥ 4,5 |
| `mare` / `superficie-controle` | 5,77 | 4,86 | ≥ 4,5 |
| `dende-texto` / `superficie-controle` | 6,22 | 5,24 | ≥ 4,5 |
| `contorno` / `superficie-controle` | 4,20 | 3,84 | ≥ 3 |
| `contorno` / `carvao` | 6,46 | 5,90 | ≥ 3 |
| `divisor-controle` / `superficie-controle` | 3,18 | 3,28 | ≥ 3 |
| `selecionado` / `superficie-controle` | 4,22 | 4,92 | ≥ 3 |
| `sobre-selecionado` / `selecionado` | 6,49 | 8,11 | ≥ 4,5 |
| `selecionado` / `carvao` | 6,49 | 7,54 | ≥ 3 |
| Dia alterados sobre `carvao` / `superficie` / `superficie-2` | — | `erro` 8,40/7,71/6,87; `brasa-texto` 7,54/6,93/6,17; `mare` 7,46/6,85/6,10; `dende-texto` 8,04/7,39/6,58 | ≥ 4,5 |

Limites conhecidos: `superficie-controle` contra `superficie` (área dentro de um cartão) dá 1,42 no Noite; a regra é não pôr área de controles dentro de cartão, e a distinção fica com a borda `contorno` (4,20). O app só roda o tema Noite; o Dia é medido porque `ui/contrast.test.ts` cobre os dois. Pares de texto semântico sobre `superficie-controle` que não estão na tabela ficam proibidos até serem medidos.

### 6.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-25 | A grade tem cabeçalho e 7 linhas, colunas `flex: 1`, sem `flexWrap`; **nenhuma linha da grade quebra** e cada célula tem `minHeight` e `minWidth` ≥ 48. Com escala de fonte 2,0 o cabeçalho mostra "M", "T", "N" com `numberOfLines={1}` e a legenda aparece; com 1,0 mostra os nomes por extenso sem legenda. | RNTL com `PixelRatio.getFontScale` simulado em 1,0 e 2,0; print em 320 dp com fonte 200 % | PROPOSTA |
| M14-26 | Cada célula: papel `checkbox`, `checked` correto, nome "<dia por extenso>, <período por extenso>" (ex.: "Segunda, manhã") em qualquer escala; cabeçalho e legenda não são controles. | RNTL (`getByRole('checkbox', { name })`) | PROPOSTA |
| M14-27 | Célula marcada tem check visível (não só cor). | RNTL | PROPOSTA |
| M14-28 | Cadastro e edição usam o mesmo componente; `set_availability` sem mudança. | Teste de import; lib inalterada | PROPOSTA |
| M14-29 | `tokens.json` e `ui/theme.ts` têm os tokens nomeados da §6.2 (inclusive `selecionado`, `sobre-selecionado`, `divisor-controle` e `dende-texto`); o `Chip` usa `superficie-controle`, `contorno`, `selecionado` e `sobre-selecionado`. | Teste de igualdade `tokens.json` × `theme.ts`; RNTL do estilo | PROPOSTA |
| M14-30 | Todos os pares da tabela de razões, nos dois temas, atingem o alvo. | `ui/contrast.test.ts` calculando cada razão | PROPOSTA |
| M14-31 | `Section` com controles usa fundo `superficie-controle` (≥ 1,5:1 contra `carvao`); nenhuma área de controles fica dentro de cartão `superficie`. | `ui/contrast.test.ts`; revisão das telas de gostos, restrições, detalhes e disponibilidade | PROPOSTA |
| M14-32 | Nenhum par texto/fundo do app cai abaixo de AA depois da troca. | `ui/contrast.test.ts` sobre todos os pares usados; CI verde | PROPOSTA |
| M14-33 | Prints antes/depois de disponibilidade, gostos, restrições e detalhes no aparelho; o dono aprova o visual. | Prints no PR | PENDENTE DE APROVAÇÃO |

## 7. Identidade gastronômica com ícone por tipo (D-46)

Pedido do amigo (literal): "Imagino q ainda esteja bem genérico isso mas acho uma boa meio RPG gostei".

### 7.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-I1. Cada tipo ganha um ícone próprio: "Um símbolo para cada um: explorador, boêmio, romântico..." | CONFIRMADO (D46-01) |
| R-I2. Desenhos originais ao lado do rótulo; texto e regras não mudam (`FOOD_IDENTITY_RULES_VERSION` continua 1). | PROPOSTA (informada pelo coordenador) |
| R-I3. Desenhos PENDENTES DE APROVAÇÃO do dono; nada de ícones de terceiros nem do Tinder (CLAUDE.md, regra 10). | PENDENTE DE APROVAÇÃO |

### 7.2 Desenho (PROPOSTA)

- `ArchetypeIcon` em `react-native-svg`, no estilo das ilustrações da marca (D35-05), 16–24 dp; substitui `sparkles` no `FoodIdentitySection` e `sparkles-outline` no `CandidateCard`.
- Ideias por tipo: A1 explorador — bússola com garfo no ponteiro; A2 boêmio — dois copos brindando; A3 apreciador — cloche; A4 romântico — vela entre duas taças; A5 diurno — sol atrás de uma xícara; A6 certeiro — alvo com garfo no centro; A7 versátil — prato dividido em porções.

### 7.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-34 | Os 7 arquétipos têm 7 ícones diferentes; o rótulo mostra o ícone do seu tipo **no `FoodIdentitySection` e no `CandidateCard` (`card-food-identity`)**; sem rótulo, sem ícone. | RNTL nos dois componentes com `A1..A7`; o mapa cobre `FOOD_IDENTITY_ARCHETYPES` | CONFIRMADO (D46-01) |
| M14-35 | O ícone é decorativo; a string `a11y` (M13-A1) e o `summary` do cartão ficam idênticos. | RNTL; asserts do M13 sem mudança | PROPOSTA |
| M14-36 | Nenhuma regra, texto ou explicação muda; `FOOD_IDENTITY_RULES_VERSION === 1`; `food-identity.test.ts` sem alteração de asserções (só a troca de tipo da linha 470 permitida pelo M14-11a; GK68-7). | CI | PROPOSTA (R-I2) |
| M14-37 | Ícone ≥ 3:1 contra `superficie`, `superficie-2` (Noite e Dia) e o pior caso do cartão (M13-A3). | `ui/contrast.test.ts` | PROPOSTA |
| M14-38 | Fonte 200 %: o rótulo quebra linha ao lado do ícone, sem corte (M13-A2). | Print | PROPOSTA |
| M14-39 | SVG originais versionados no repositório, sem pacote novo. | Gatekeeper; `THIRD-PARTY-NOTICES.md` sem entrada nova | PROPOSTA |

## 8. Privacidade e LGPD

| Item | Regra | Estado |
| ---- | ----- | ------ |
| L-M14-1 | Restrições são **dado sensível** (art. 5º II e 11). "Sem açúcar" pode revelar diabetes e "Pescetariano" religião: mesmas garantias de hoje (consentimento específico, só o dono lê, revogar apaga, nunca para escolher pessoas, nunca para o restaurante; admin só pela exportação ao titular, auditada). "Sem açúcar" não cita a doença. | CONFIRMADO (regra vigente, D-43, fato de código) |
| L-M14-2 | A dedução das restrições do par pela lista de restaurantes era **fato de código** (união das restrições, §2). **Fechada pela D-48:** cada um filtra pelas próprias (R-D5, M14-15), no M14-B, antes de o catálogo crescer. | CONFIRMADO (D48-01) |
| L-M14-3 | O restaurante marca dados **dele**, não da pessoa; continua sem receber restrições de qualquer usuário. Só dono e gerente marcam, com auditoria. | CONFIRMADO (R-D3, D47-03); auditoria PROPOSTA |
| L-M14-4 | A faixa de preço **não pode vazar**: (a) oculta não aparece no bloco `food`, no cartão nem na cópia de denúncia; (b) oculta por qualquer lado não pesa no score; (c) restaurantes usam só a faixa de quem vê; (d) a faixa nunca vai ao restaurante nem a notificações. | (a) CONFIRMADO (D-26/D42-03); (b) PROPOSTA (R-P5); (c) CONFIRMADO (D47-01); (d) PROPOSTA |
| L-M14-5 | A descrição da opção "Compatibilidade" diz "Pode parecer julgamento de renda": nenhum texto do app fala em renda ou salário. | PROPOSTA |
| L-M14-6 | Política de privacidade e ficha de segurança de dados: exemplos de restrições, "faixas de preço", R-P5/R-P6/R-D5, fim do "Tem filhos" (tabela de dados, seção de visibilidade e item 2 de dados sensíveis; L-40, L-05). | PROPOSTA (texto); revisão jurídica externa antes do beta (OQ-09) |
| L-M14-7 | Planos de filhos não são dado sensível; continuam com "Mostrar no perfil"; "Prefiro não dizer" não aparece; a conversão não torna visível o que estava oculto (R-F5); `children_review` é mínimo (art. 6º III), só a pessoa lê e some na revisão. | PROPOSTA |

## 9. Migração de dados (PROPOSTA)

**Premissa (coordenador, QA68-1/2; CONFIRMADO pelo dono para 25/12/2026 na D49-04: "eu ja tenho conta no expo go" e "nao cheguei a gerar um apk"):** não existe build publicado em loja nem fora do Expo Go; o beta (D-01) não foi lançado; o Expo Go sempre carrega o bundle atual junto com o banco do mesmo PC. Logo, **não há "app antigo"** a manter compatível: banco e app mudam juntos. Sem espelho, sem camada de compatibilidade e sem M14-L.

**Risco (R-M14-6):** se surgir um build EAS `preview` ou `production`, ou de loja, antes do M14-B ir ao ar, esta seção **tem de ser revista** (um build `development` com `developmentClient: true`, previsto na D-26 para o push, carrega o JS do Metro e **não** cria app antigo; GK68-3) (compatibilidade nos dois sentidos para `price_range` e para `has_children`, como apontado no QA68-1/2). O M14-B e o M14-A sobem **juntos** em qualquer ambiente hospedado. **Checklist do Gatekeeper no M14-B (GK68-3):** antes do merge, reconfirmar com o dono que não existe conta Expo nem build, ou anexar `eas build:list` vazio (ou só com builds `development`).

1. **Faixa:** `price_ranges = array[price_range]` onde não nulo; troca de leituras, escritas, grants, checks de cadastro, score, bloco `food`, exportação e `get_match_restaurants`; `drop column price_range`. Teste de upgrade com contas de cada faixa e sem faixa (M14-11a).
2. **Restrições:** `insert` no catálogo e em `catalog_menu_tags`; troca do filtro do par (D-48). Nenhuma linha de pessoa muda.
3. **Filhos:** conversão da §5.2 com `children_review` e R-F5; troca do check de `children_plans` e de `hidden_fields_known`; `drop column has_children`; `v_opts` sem `has_children`. Juntar "aberto" e "ainda não sei" é irreversível (aceito pela D-44).
4. **Seed local** atualizado (perfis e restaurantes fictícios).
5. Migrações novas (Z-10): nenhuma migração mergeada é editada.

## 10. Acessibilidade (PROPOSTA)

- Botão "Minha faixa" (M14-02): papel `button`, nome "Sua faixa de preço: econômico e moderado. Toque para trocar", alvo ≥ 48 dp; folha com chips `checkbox`; o estado de visibilidade (M14-02a) é texto lido em sequência, e o atalho é um `link` com alvo ≥ 48 dp; ao salvar, anuncia "Faixa de preço atualizada no seu perfil"; sem animação com "Remover animações".
- Cifrões nunca são lidos como "dólar" (nome por extenso, como `priceText`).
- Grade: M14-25 a M14-27 (abreviação com legenda e nomes acessíveis por extenso).
- Chips e contraste: M14-29 a M14-32, temas Noite e Dia.
- Ícones: M14-35, M14-37, M14-38.
- Aviso de revisão de filhos: texto comum focável (sem papel de alerta, para não interromper o leitor de tela), com botões "Revisar" e "Está certo" (≥ 48 dp).
- Evidência no aparelho com TalkBack e fonte 200 % no Descobrir, grade, restrições e filhos.

## 11. OPEN QUESTIONS (todas fechadas)

- **OQ-M14-01 — FECHADA pela D47-01:** "Cada um pela própria faixa (Recomendado)". A troca rápida fica só no Descobrir.
- **OQ-M14-02 — FECHADA pela D47-02:** "Tirar \"Tem filhos?\" (Recomendado)". Conversão na §5.2 (mapeamento PROPOSTA).
- **OQ-M14-03 — FECHADA pela D47-03:** "Dono e gerente (Recomendado)". M14-P liberado.
- **QA68-5 (restrições do par) — FECHADA pela D48-01:** "Cada um filtra pelas próprias (Recomendado)".

Nenhuma OPEN QUESTION nova. Continuam PROPOSTA (não perguntadas): R-P1 mínimo 1, nome "Minha faixa" e folha (R-P2a), R-P5, mapeamento e revisão de filhos, R-F5, auditoria e admin no painel, a correção de UI e os tokens da D-45, a premissa de distribuição do §9, os ícones e os textos da §13.

## 12. Divisão em PRs (PROPOSTA)

| PR | Branch (sugestão) | Conteúdo | Critérios | Depende de |
| -- | ----------------- | -------- | --------- | ---------- |
| **M14-B banco** | `feat/m14b-banco` | Checklist GK68-3 (sem conta Expo nem build `preview`/`production`); migração: `price_ranges` (backfill + remoção de `price_range`); `set_my_price_ranges`; `compute_score` (R-P5, renormalização, motivo); `get_match_restaurants` (R-P6 e R-D5); bloco `food`; cadastro/reativação/`assert_active_profile_complete`; exportação; 5 restrições + 5 tags; filhos (§5.2, R-F5, `children_review`, `confirm_children_plans`, oculto com `tinha_sim`, remoção de `has_children`, checks e `v_opts`); seed; pgTAP e teste de upgrade; `packages/shared` (tipos e `score.ts`) | M14-01 (banco), 04–10, 11a, 12–15, 20–21, 23–24b | — |
| **M14-A app** | `feat/m14a-app` | Faixa múltipla no cadastro e na edição; botão "Minha faixa" e folha com estado de visibilidade (M14-02a); linha fixa no match; 6 opções de filhos sem "Tem filhos" e aviso de revisão; `AvailabilityGrid`; tokens da §6.2, `Chip` e `Section`; `ArchetypeIcon` no perfil e no cartão; RNTL e `ui/contrast.test.ts`; política/ficha (texto) | M14-01..03 (com 02a), 15a, 17, 19, 22, 24a, 25–39 | Sobe junto com o M14-B (§9) |
| **M14-P painel** | `feat/m14p-painel` | `restaurant_set_dietary_options` (dono e gerente, auditoria) e tela no painel; funcionário sem o controle; tags novas no `MenuBoard`; moderação traduz chaves antigas de filhos | M14-11, 16, 18, 24c | M14-B (liberado pela D47-03) |

Se o Gatekeeper preferir PRs menores, o M14-A pode se dividir em **M14-A1** (faixa, filhos, restrições; junto com o M14-B) e **M14-A2** (grade, tokens e ícones; não depende do banco e pode sair antes). O M14-L da versão anterior **deixa de existir** (§9). Cada PR: QA + Gatekeeper independentes, CI verde, merge só com autorização humana.

## 13. Textos novos de UI (todos PROPOSTA, não vistos pelo dono)

| Onde | Texto |
| ---- | ----- |
| Botão do Descobrir | "Minha faixa: $ $$" (substitui o exemplo "Bolso hoje: $ $$" da descrição da opção D42-01; GK68-1; PENDENTE DE APROVAÇÃO) |
| Folha da troca rápida — título e dica | Título "Sua faixa de preço"; dica "Escolha uma ou mais faixas. Ela muda os restaurantes sugeridos para você e conta na compatibilidade só com quem também mostra a faixa." (variante com a R-P5 aprovada) ou "… e conta na compatibilidade." (variante sem a R-P5) |
| Folha — aviso de persistência | "A troca altera a faixa salva no seu perfil e vale até você mudar de novo." |
| Folha — estado de visibilidade | "Sua faixa aparece no seu perfil. Quem vê seu perfil verá a faixa nova." ou "Sua faixa não aparece no seu perfil."; atalho "Mudar o que aparece no perfil"; botão "Salvar" |
| Edição de gostos | Rótulo "Faixas de preço"; dica "Escolha uma ou mais."; aviso com 0: "Escolha pelo menos uma faixa." |
| Motivo do score | "Faixa de preço em comum" |
| Perfil com a faixa visível | "$ · econômico, $$ · moderado" |
| Anúncio ao salvar | "Faixa de preço atualizada no seu perfil" |
| Linha fixa no match (D-48) | "Sugestões pelo seu perfil. Confirme com a outra pessoa se o lugar serve para os dois." |
| Vazio do match sem restaurante | "Nenhum restaurante combina com as suas escolhas por enquanto. Vocês podem combinar o lugar pela conversa." |
| Chips de filhos para quem vê | "Quer ter filhos", "Não quer ter filhos", "Tem filhos e quer mais", "Tem filhos e não quer mais", "Talvez filhos no futuro" |
| Aviso de revisão (filhos) | `tinha_sim`: "Atualizamos as opções sobre filhos. Você tinha marcado que tem filhos: escolha a opção que combina com você." · `tinha_nao`: "Atualizamos as opções sobre filhos. Você tinha marcado que não tem filhos: escolha seus planos, se quiser." · `sem_resposta_filhos`: "Atualizamos as opções sobre filhos. Confira se a sua resposta continua certa." Botões "Revisar" e "Está certo" |
| Tags do cardápio | "Pescetariano", "Sem açúcar", "Sem peixe", "Sem soja", "Sem castanhas e nozes" |
| Grade de horários | Cabeçalho "Manhã", "Tarde", "Noite" ou "M", "T", "N" com a legenda "M = manhã · T = tarde · N = noite"; nome acessível "Segunda, manhã" |
| Painel (dono e gerente, D47-03) | "Opções alimentares do restaurante"; "Marque só o que a cozinha garante. Quem tem alergia confia nesta informação." |

## 14. Riscos

- **R-M14-1:** restaurantes sem as opções novas marcadas deixam vazia a sugestão para quem usa uma restrição nova. Mitigação: dono/gerente ou admin marcam os restaurantes do piloto antes de liberar o app novo.
- **R-M14-2:** a renormalização muda a ordem do feed para pares com a faixa oculta (a maioria). HIPÓTESE: efeito pequeno (peso 10 de 100); medir no beta.
- **R-M14-3:** a faixa única do restaurante pode não refletir o cardápio; fora do escopo.
- **R-M14-4:** o pedido veio de **um** amigo; o beta fechado é a validação (D-02).
- **R-M14-5:** com a D-48, o restaurante sugerido pode não atender o par (dito na descrição da opção). Mitigação: linha fixa no match (M14-15a) e conversa.
- **R-M14-7 — RESOLVIDO pela D49-01 (a R-P5 foi aprovada)** (GK68-4; dono do risco: dono do produto, via coordenador): a R-P5 é pré-requisito do botão da troca rápida. Se o dono recusar a R-P5, a troca de um toque torna trivial sondar a faixa oculta pelo score (OQ-M11-15) e o ponto volta ao dono **antes do merge do M14-B**, com outra mitigação (limite de trocas ou tirar do score a faixa oculta).
- **R-M14-8 (GK68-5; dono do risco: Security):** `get_match_restaurants` continua usando as cozinhas do par (mesmo ocultas: ordem e motivo "Combina com o gosto de vocês dois"), a localização arredondada e o raio dos dois. São inferências que já existiam, fora do M14, e nenhum desses dados é sensível pelo art. 11. "Ninguém deduz nada do outro" (D48-01) vale para preço e restrições. Vai para o backlog do Security.
- **R-M14-6 (dono do risco: Gatekeeper do M14-B, com o dono):** a premissa do §9 (sem app antigo) deixa de valer se surgir build EAS `preview`/`production` ou de loja antes do M14-B (build `development` não conta); nesse caso, rever a migração antes do merge. Checagem no checklist do M14-B (§9).

## 15. Fora do escopo

Faixa por dia ou agenda de faixas; filtro de pessoas por faixa; faixa no rótulo da identidade (D37-04); restrições para escolher pessoas; tema Dia em tempo de execução; mudar regras ou textos da identidade; ícones animados.
