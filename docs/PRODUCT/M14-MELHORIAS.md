# M14 — Melhorias vindas da demonstração a amigos (requisitos)

Data: 2026-12-25. Autor: PO (agente). Origem: o dono mostrou o app a amigos e trouxe cinco pedidos; respondeu às perguntas de múltipla escolha (AskUserQuestion) e no chat em 25/12/2026 e, no fim, escreveu "pode começar" (texto literal). Decisões: **D-42 a D-46** (`docs/PRODUCT/DECISIONS-M0.md` e `docs/ARCHITECTURE/DECISION-LOG.md`).

**Estado do documento:** escolhas do dono CONFIRMADAS (D-42..D-46); desenho técnico, chaves, textos novos de UI, ícones e divisão em PRs são PROPOSTA; nada implementado neste PR (zero diff em `supabase/`, `apps/` e `packages/`). O "pode começar" é a autorização do dono para seguir; **o alcance dessa autorização é leitura do coordenador** (não foi perguntado item a item), e cada PR de código continua passando por QA, Gatekeeper e autorização humana para o merge (CLAUDE.md). Sem custo e sem serviço externo.

Rótulos: **CONFIRMADO** (dito pelo dono, ou fato do código na `main` `1b7abb1`), **PROPOSTA** (desenho do PO ou do coordenador, revisável), **HIPÓTESE** (suposição a validar), **PENDENTE DE APROVAÇÃO** (precisa do dono), **OPEN QUESTION** (decisão do dono, §11).

## 1. Fontes

| Fonte | Conteúdo | Estado |
| ----- | -------- | ------ |
| Amigo do dono, via dono (25/12/2026) | Cinco comentários, texto literal em cada tema (§3–§7) | CONFIRMADO (texto); o amigo não é usuário do beta: é **um** relato, não amostra |
| Respostas do dono no AskUserQuestion (25/12/2026) | Perguntas e respostas literais nas D-42, D-43, D-44 e D-46 | CONFIRMADO |
| Mensagens do coordenador no chat (25/12/2026) | Propostas de privacidade da faixa (D-42), painel do restaurante (D-43) e correção de UI (D-45); o dono não se opôs | PROPOSTA (não se opor não é aprovar) |
| "pode começar" (dono, 25/12/2026) | Autorização para seguir | CONFIRMADO (texto); alcance PROPOSTA |
| Código da `main` `1b7abb1` | Fatos da §2 | CONFIRMADO no código |
| Pitch v3 | — | Não lido nesta sessão (fora do repositório) |

## 2. Fatos do código hoje (CONFIRMADO, `main` `1b7abb1`)

**Faixa de preço**
- Pessoa: `public.food_profiles.price_range smallint check (price_range between 1 and 4)`, **um valor só** (`20261211010000_onboarding.sql`). Obrigatória para concluir o cadastro (`complete_onboarding`, `admin_reinstate_account`, `private.assert_active_profile_complete` e o app `foodComplete` exigem `price_range is not null`).
- Restaurante: `public.restaurants.price_range smallint not null`, 1–4, editada só pelo admin (`admin_upsert_restaurant`, `apps/web/src/admin/RestaurantForm.tsx`).
- Textos no app: `PRICE_LABEL` (`$ Econômico`, `$$ Moderado`, `$$$ Caprichado`, `$$$$ Especial`, `onboarding-rules.ts`) e `priceText` ("$$ · moderado", leitor de tela "Faixa de preço: moderado, 2 de 4", `profile-food-rules.ts`).
- Visibilidade (D-26): chave `price_range` em `profile_food_visibility.visible_fields`; conta nova começa **sem** ela (oculta); conta anterior ao M11 sem linha = tudo oculto.
- Score (`private.compute_score`, versão vigente em `20261223050000_m11c3_reasons_visibility.sql`): componente `preco` com peso 10 de 100, `c_preco = 1 - |a - b| / 3`, calculado **mesmo quando o candidato ocultou** a faixa (M11C3-02; risco de sondagem OQ-M11-15 em aberto). O motivo "Mesma faixa de preço" só aparece se o candidato deixou a faixa visível (D-30).
- Restaurantes sugeridos: **só existem depois do match**, em `public.get_match_restaurants(p_match)` (versão vigente em `20261223020000_m10a_reads_signals_cover.sql`), usada nas telas `match/[id]` e `plan/[matchId]`. O filtro usa a faixa **das duas pessoas**: `abs(r.price_range - fa.price_range) <= 1` **e** o mesmo para `fb`. O Descobrir **não mostra restaurantes**.
- Exportação do admin (M13-C1) leva `faixa_preco` com o valor único.

**Restrições alimentares**
- Catálogo `public.catalog_dietary_restrictions` (8 chaves): `vegetariano`, `vegano`, `sem_gluten`, `sem_lactose`, `halal`, `kosher`, `alergia_frutos_do_mar`, `alergia_amendoim`. O app lê o catálogo do banco (`loadCatalog`), sem lista fixa no código.
- Da pessoa: `public.dietary_private.restrictions text[]`, só o dono lê, com consentimento `restricoes_alimentares` (revogar apaga; D-40/D-41).
- Do restaurante: `public.restaurants.dietary_options text[]`, editado **só pelo admin**. O painel do restaurante (operador) **não** edita `dietary_options`; só marca tags nos itens do cardápio (`catalog_menu_tags`, que ligam a uma restrição por `dietary_restriction_key`; tags hoje: as 8 equivalentes + `apimentado` e `para_compartilhar`).
- Filtro: `get_match_restaurants` exige `r.dietary_options @> (união das restrições das duas pessoas)`.

**Filhos**
- `public.profile_details` (`20261223000000_m9a1_profiles_likes.sql`): `has_children text check in ('sim','nao')` e `children_plans text check in ('quero','nao_quero','aberto','ainda_nao_sei')` (check, não enum). Validação repetida em `v_opts` de `set_profile_details`. Campos opcionais e independentes (D21, US-58), com "Mostrar no perfil" por campo (`hidden_fields`).
- App (`profile-extras-rules.ts`): "Tem filhos" (Sim/Não) e "Planos de ter filhos" com `Quero ter`, `Não quero ter`, `Estou aberto(a)`, `Ainda não sei`; chips para quem vê: "Quer ter filhos", "Não quer ter filhos", "Aberto(a) a ter filhos", "Ainda não sabe sobre filhos".

**Disponibilidade**
- Telas `app/(onboarding)/availability.tsx` e `app/edit/availability.tsx`: para cada dia (`WEEKDAY_SHORT`), uma linha `flexDirection: 'row'` com **`flexWrap: 'wrap'`**, o nome do dia com largura fixa de 44 e três `Chip` de largura livre ("Manhã", "Tarde", "Noite"). Sem cabeçalho de colunas. HIPÓTESE da causa do "layout quebrado": com tela estreita ou fonte grande, os chips quebram linha e as colunas desalinham (confirmar com print do aparelho).

**Cores (tema Noite, `ui/theme.ts` = `docs/BRAND/tokens.json`)**
- `carvao #0E0C0B` (fundo), `superficie #1A1614`, `superficie-2 #241E1B`, `linha #3A312C`, `contorno #8A7D73`, `brasa #F26B4B`, `sobre-brasa #0E0C0B`, `tinta #F6EFE6`.
- `Chip`: fundo `superficie`, borda 1,5 em `contorno`; selecionado com fundo `primarySoft` (brasa a 18 % sobre `superficie` = `#41251E`), borda e texto em brasa, mais um ícone de check. `Section` não tem fundo próprio (fica sobre `carvao`).
- Razões medidas pelo PO (WCAG 2.1, fórmula de luminância relativa): `superficie`/`carvao` **1,09:1**; `superficie-2`/`carvao` 1,19:1; `contorno`/`carvao` 4,89:1; `contorno`/`superficie` 4,50:1; `primarySoft`/`superficie` **1,29:1**; texto brasa sobre `primarySoft` 4,63:1; `sobre-brasa`/`brasa` 6,49:1. Ou seja: a borda dos chips já passa 3:1, mas o fundo dos chips e das áreas quase não se distingue do fundo da tela, e o selecionado se distingue do não selecionado só por cor de texto/borda e pelo check.

**Identidade gastronômica (M13)**
- 7 arquétipos em `packages/shared/src/food-identity.ts` (chaves `A1`..`A7`, `FOOD_IDENTITY_RULES_VERSION = 1`) com textos em `apps/mobile/src/lib/food-identity-text.ts`: A1 "Paladar explorador", A2 "Paladar boêmio", A3 "Paladar apreciador", A4 "Paladar romântico", A5 "Paladar diurno", A6 "Paladar certeiro", A7 "Paladar versátil".
- `FoodIdentitySection` mostra hoje o mesmo ícone (`Ionicons "sparkles"`) para todos os tipos; o `CandidateCard` mostra o rótulo só no texto do `summary`.

## 3. Faixa de preço (D-42)

Pedido do amigo (literal): "Poderia dar pra escolher mais de uma opção de faixa de preço e deixar dinâmico pra n precisar ir no perfil alterar quando recebe salario."

### 3.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-P1. A pessoa escolhe **uma ou mais** faixas entre `$`, `$$`, `$$$`, `$$$$`. | CONFIRMADO ("A faixa passa a aceitar várias seleções", informado pelo coordenador como consequência do pedido); **mínimo de 1** (mantém a faixa obrigatória no cadastro): PROPOSTA |
| R-P2. Troca rápida por um botão no topo do Descobrir (ex.: "Bolso hoje: $ $$"); toca e troca na hora. | CONFIRMADO (opção "Botão no topo do Descobrir (Recomendado)") |
| R-P3. A faixa muda os restaurantes sugeridos **e** a compatibilidade entre pessoas. | CONFIRMADO (multiseleção: "Restaurantes sugeridos (Recomendado), Compatibilidade entre pessoas, As duas coisas") |
| R-P4. A faixa continua oculta no perfil por padrão; só aparece se a pessoa ligar. | CONFIRMADO ("Sim, só aparece se a pessoa ligar (Recomendado)") — mantém a D-26 |
| R-P5. A faixa só soma pontos de compatibilidade quando **as duas pessoas** deixaram a faixa visível. Se uma delas ocultou, o componente `preco` sai do cálculo do par. | **PROPOSTA** (coordenador; o dono não se opôs) — mesma lógica da D-30/D-33 |
| R-P6. Os restaurantes sugeridos usam sempre a faixa **da própria pessoa** que está vendo. | **PROPOSTA** (coordenador; o dono não se opôs) |
| R-P7. A troca rápida grava a mesma faixa do Perfil (um dado só, sem "faixa do dia" separada). | PROPOSTA |

### 3.2 Desenho técnico (PROPOSTA)

- **Dado:** coluna nova `food_profiles.price_ranges smallint[]`, com check: não vazia quando preenchida, só valores 1–4, sem repetição, gravada ordenada (gatilho como o de `cuisines`). A coluna `price_range` fica só leitura durante a transição e sai numa migração posterior, depois do app novo (§9).
- **Score do par (R-P5):** `sh_price_par = 'price_range' ∈ visible_fields(viewer) ∧ 'price_range' ∈ visible_fields(candidate)`. Com `sh_price_par` falso, o componente `preco` **sai do numerador e do denominador** (os outros pesos são renormalizados), para que ocultar não baixe nem suba o score e para que quem vê não consiga sondar a faixa oculta trocando a própria. Com `sh_price_par` verdadeiro: `c_preco = 1` se há faixa em comum; senão `1 - (menor distância entre as faixas) / 3`. O motivo passa a "Faixa de preço em comum" (texto PROPOSTA) e só aparece com `sh_price_par` e interseção não vazia.
- **Restaurantes (R-P6):** em `get_match_restaurants`, o filtro de preço usa só as faixas de `auth.uid()`: `r.price_range = any(minhas_faixas)`. A faixa da outra pessoa **não entra**. Hoje ela entra (±1 das duas pessoas), e quem vê consegue deduzir a faixa oculta do par pela lista de restaurantes; esta mudança fecha essa brecha. Consequência: as duas pessoas do match podem ver listas diferentes (OPEN QUESTION OQ-M14-01).
- **Tolerância:** a regra de ±1 de hoje cai, porque a pessoa agora escolhe várias faixas (PROPOSTA). Sem restaurante na faixa: vazio com texto (§10).
- **RPC de troca rápida:** `set_my_price_ranges(p_ranges smallint[])`, `security definer`, só `active` (bloqueio de `banned`/`suspended` como no M13-C1), valida 1–4 e não vazia. Sem limite de trocas por dia: com R-P5 e R-P6 a troca não revela dado de ninguém (PROPOSTA).
- **Bloco `food`:** `price_range` vira lista (`price_ranges`) com a mesma regra de visibilidade da D-26.

### 3.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-01 | No cadastro e em Perfil → gostos, a faixa aceita de 1 a 4 seleções; com 0 o botão de continuar/salvar fica desativado e aparece o aviso. | RNTL nas duas telas; pgTAP: `set_my_price_ranges('{}')` e valores fora de 1–4 recusados com erro de negócio | PROPOSTA (mínimo 1) |
| M14-02 | O topo do Descobrir tem um botão com as faixas atuais (ex.: "Bolso hoje: $ $$"); tocar abre a escolha; salvar grava e recarrega o feed sem sair da tela. | RNTL do Descobrir; teste da lib chamando a RPC uma vez | CONFIRMADO (local e efeito); texto e desenho PROPOSTA |
| M14-03 | A faixa escolhida no botão do Descobrir é a mesma vista em Perfil → gostos (um dado só). | Teste: troca no Descobrir, abre edição, vê as mesmas faixas | PROPOSTA |
| M14-04 | Conta nova continua com `price_range` fora de `visible_fields`; conta anterior continua sem linha. Ligar mostra todas as faixas escolhidas no perfil; desligar esconde. | pgTAP do gatilho e do bloco `food` | CONFIRMADO (D-26) |
| M14-05 | Score: com a faixa oculta por **qualquer** das duas pessoas, mudar a própria faixa **não muda** o score nem a ordem do feed de quem vê. | pgTAP: candidato oculto; viewer troca a faixa 4 vezes; score idêntico; repetir com viewer oculto | PROPOSTA (R-P5) |
| M14-06 | Score: com as duas visíveis, faixa em comum dá o componente `preco` cheio; sem faixa em comum, cai com a distância; o motivo "Faixa de preço em comum" aparece só com interseção. | pgTAP com pares fixos; `packages/shared/src/score.ts` espelha a regra e tem teste | PROPOSTA |
| M14-07 | Ocultar a faixa não muda o score do par para cima nem para baixo em relação ao cálculo sem o componente (renormalização). | pgTAP: score com preço fora = soma dos outros 5 componentes renormalizada | PROPOSTA |
| M14-08 | Restaurantes do match: a lista de cada pessoa depende só das faixas dela; trocar a faixa da outra pessoa não muda a lista de quem vê. | pgTAP: B troca faixas; lista de A idêntica | PROPOSTA (R-P6) |
| M14-09 | Restaurante fora das faixas da pessoa não aparece; restaurante numa das faixas aparece (com as regras de restrição, raio e status de hoje). | pgTAP | PROPOSTA |
| M14-10 | Conta `banned`/`suspended` não troca a faixa (erro neutro, como no M13-C1). | pgTAP | CONFIRMADO por extensão da D39-01 ("Bloquear tudo"); a RPC nova é PROPOSTA |
| M14-11 | O painel do admin continua com uma faixa por restaurante; nada muda para o restaurante. | Teste do `RestaurantForm` inalterado | PROPOSTA |

## 4. Restrições alimentares (D-43)

Pedido do amigo (literal): "Acredito q teriam mais opções da uma olhada".

### 4.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-D1. Entram os estilos "Pescetariano" e "Sem açúcar". "Sem açúcar" inclui quem evita açúcar por diabetes, sem citar a doença. | CONFIRMADO (rótulos literais das opções escolhidas e descrição da opção) |
| R-D2. Entram as alergias "Alergia a peixe", "Alergia a soja" e "Alergia a castanhas e nozes". | CONFIRMADO (rótulos literais) |
| R-D3. As restrições só filtram restaurantes e não são vistas por ninguém (nem pessoas, nem restaurante, nem admin como rótulo). | CONFIRMADO (regra vigente, OQ-06b; o coordenador informou que continua) |
| R-D4. O restaurante poderá marcar essas opções no painel, para o filtro funcionar. | **PROPOSTA** (coordenador; o dono não se opôs). Hoje só o admin marca `dietary_options` (§2) — quem do restaurante marca é OPEN QUESTION OQ-M14-03 |

### 4.2 Desenho técnico (PROPOSTA)

- Migração de dados no catálogo (sem mudança de esquema): `pescetariano` "Pescetariano", `sem_acucar` "Sem açúcar", `alergia_peixe` "Alergia a peixe", `alergia_soja` "Alergia a soja", `alergia_castanhas` "Alergia a castanhas e nozes" (chaves PROPOSTA; rótulos CONFIRMADOS). Posições: estilos junto dos estilos (depois de `kosher`), alergias junto das alergias.
- Tags novas no cardápio (`catalog_menu_tags`, ligadas por `dietary_restriction_key`): "Pescetariano", "Sem açúcar", "Sem peixe", "Sem soja", "Sem castanhas e nozes" (textos PROPOSTA).
- Sem equivalência implícita (ex.: restaurante com opção vegetariana **não** conta como pescetariano): cada restaurante marca explicitamente (PROPOSTA; evita afirmar algo de saúde que o restaurante não declarou).
- Os rótulos são declarações do restaurante; o aviso de hoje no cardápio ("Informações do restaurante. Confirme alergias com a equipe.") vale também para os novos (R-02 do D18).

### 4.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-12 | O catálogo tem as 13 opções (8 de hoje + 5 novas) com os rótulos literais da D-43; as telas de cadastro e de edição mostram as novas sem mudança de código de lista. | pgTAP do catálogo; RNTL com o catálogo carregado | CONFIRMADO (rótulos); chaves PROPOSTA |
| M14-13 | Gravar uma restrição nova exige o consentimento `restricoes_alimentares`, como as de hoje; revogar apaga todas, inclusive as novas. | pgTAP (gatilho `erase_on_dietary_consent_revoke`) | CONFIRMADO (regra vigente) |
| M14-14 | Nenhuma RPC devolvida a outra pessoa, ao restaurante ou ao painel admin inclui as restrições da pessoa (inclusive as novas). | pgTAP/grep: `get_profile_card`, `get_discovery_feed`, `get_restaurant_requests`, surpresas e cópia de denúncia sem `dietary_private` | CONFIRMADO (R-D3) |
| M14-15 | O filtro de restaurantes do match funciona com as novas chaves (`dietary_options @> restrições`). | pgTAP com restaurante marcado e não marcado | CONFIRMADO (regra vigente) |
| M14-16 | O restaurante (papéis da OQ-M14-03) marca e desmarca as 13 opções no painel, só para o próprio restaurante (RBAC e isolamento por restaurante); a mudança fica auditada. | pgTAP de RLS/RPC (outro restaurante recusado; funcionário recusado se a resposta excluir); Vitest do painel | PROPOSTA (R-D4) |
| M14-17 | Com uma restrição nova e nenhum restaurante marcado, a tela do match mostra o vazio com texto (não erro) e oferece seguir sem sugestão. | RNTL | PROPOSTA |
| M14-18 | O painel do cardápio lista as 5 tags novas. | Vitest do `MenuBoard`; pgTAP do catálogo | PROPOSTA |

## 5. Filhos (D-44)

Pedido do amigo (literal): "Não entendi as respostas de ter filhos achei ambíguo e parecidas".

### 5.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-F1. As opções de "Planos de ter filhos" passam a ser: "Quero ter filhos", "Não quero ter filhos", "Tenho filhos e quero mais", "Tenho filhos e não quero mais", "Talvez no futuro" e "Prefiro não dizer". "Talvez no futuro" substitui "Estou aberto(a)" e "Ainda não sei" e não depende de gênero. | CONFIRMADO ("Sim, usar essas 6 (Recomendado)") |
| R-F2. Quem tinha "Estou aberto(a)" ou "Ainda não sei" passa automaticamente para "Talvez no futuro". | CONFIRMADO ("Sim, passar automaticamente (Recomendado)") |
| R-F3. O campo separado "Tem filhos" (Sim/Não) não foi citado. | OPEN QUESTION OQ-M14-02 (duas das novas opções já dizem se a pessoa tem filhos) |

### 5.2 Desenho técnico (PROPOSTA)

- Chaves: `quero` e `nao_quero` (mantidas, só o texto muda), `tenho_quero_mais`, `tenho_nao_quero_mais`, `talvez_futuro`, `prefiro_nao_dizer`. `aberto` e `ainda_nao_sei` saem do check e do `v_opts`.
- Migração (R-F2): `update profile_details set children_plans = 'talvez_futuro' where children_plans in ('aberto','ainda_nao_sei')`, **antes** de trocar o check, na mesma transação. `hidden_fields` não muda (quem ocultou continua oculto).
- Chips para quem vê (textos PROPOSTA): "Quer ter filhos", "Não quer ter filhos", "Tem filhos e quer mais", "Tem filhos e não quer mais", "Talvez filhos no futuro". "Prefiro não dizer" **não gera chip** (PROPOSTA: mostrar "prefere não dizer" não informa nada e expõe a escolha).
- Cópias de denúncia já gravadas (`report_evidence`) **não** são reescritas (são evidência); o painel de moderação traduz as chaves antigas para o texto antigo (PROPOSTA).

### 5.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-19 | A edição mostra exatamente as 6 opções da D-44, nessa ordem, escolha única, com opção de deixar em branco. | RNTL do `DetailsForm` | CONFIRMADO (opções); ordem igual à pergunta |
| M14-20 | Depois da migração, nenhuma linha tem `aberto` ou `ainda_nao_sei`; quem tinha uma delas tem `talvez_futuro`; `quero`/`nao_quero` e `hidden_fields` ficam iguais. | Teste de upgrade (`supabase/tests/upgrade`) com linhas sintéticas de cada valor | CONFIRMADO (R-F2) |
| M14-21 | `set_profile_details` recusa `aberto` e `ainda_nao_sei` (`invalid_option`) e aceita as 6 chaves novas. | pgTAP | PROPOSTA (chaves) |
| M14-22 | Nenhum texto das opções nem dos chips varia com gênero (sem "(a)"). | Teste que varre `CHILDREN_PLANS_LABEL` e os chips por `(a)`/`(o)` | CONFIRMADO (R-F1) |
| M14-23 | App antigo que envie `aberto` recebe erro tratado ("Não foi possível salvar") sem travar a tela. | RNTL com erro mockado | PROPOSTA |
| M14-24 | A exportação de dados do admin (M13-C1) leva o valor novo. | pgTAP da exportação | PROPOSTA |

## 6. Horários e contraste (D-45)

Pedido do amigo (literal): "Layout quebrado e falta de contraste visual do fundo do app". Sem pergunta ao dono: **toda a correção é PROPOSTA** do coordenador, informada no chat.

### 6.1 Regras (PROPOSTA)

- R-H1. Disponibilidade em **grade fixa**: os 7 dias nas linhas; Manhã, Tarde e Noite em **3 colunas iguais com cabeçalho**. Um componente só (`AvailabilityGrid`) usado no cadastro e na edição.
- R-H2. Chips de opção mais visíveis **no app inteiro**: fundo dos chips e das áreas (seções) um pouco mais claro que o fundo da tela; borda mais visível; selecionado em **laranja sólido** (`brasa`) com texto `sobre-brasa`.
- R-H3. Contraste medido em **WCAG 2.1 AA**: texto ≥ 4,5:1; borda de controle e indicador de estado ≥ 3:1 contra o que está ao lado.
- R-H4. Tokens: usar os que já existem (`superficie-2` para o fundo do chip não selecionado sobre `superficie`; `superficie` para as áreas sobre `carvao`). Se algum par não fechar AA, cria-se token novo em `docs/BRAND/tokens.json` com o teste de igualdade do `ui/theme.ts`. A marca continua PROPOSTA (D-35), então a mudança é PENDENTE DE APROVAÇÃO visual do dono no aparelho.

### 6.2 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-25 | A grade tem uma linha de cabeçalho (vazio, "Manhã", "Tarde", "Noite") e 7 linhas; as 3 colunas têm a mesma largura; nenhuma linha quebra em duas, em 320 dp de largura e com fonte do sistema em 200 %. | RNTL: estilo sem `flexWrap`, células com `flex: 1`; print no aparelho em 320 dp e 200 % | PROPOSTA |
| M14-26 | Cada célula é um alvo de toque ≥ 48×48 dp, papel `checkbox`, `checked` correto e nome acessível "<dia por extenso>, <período>" (ex.: "Segunda, manhã"); o cabeçalho não é focável como controle. | RNTL (`getByRole('checkbox', { name })`) | PROPOSTA |
| M14-27 | Célula marcada se distingue por mais do que cor (ícone de check ou preenchimento + check). | RNTL: ícone presente só quando marcada | PROPOSTA |
| M14-28 | Cadastro e edição usam o mesmo componente; gravar continua por `set_availability` sem mudança no banco. | Teste de import; teste da lib inalterado | PROPOSTA |
| M14-29 | `Chip` não selecionado: texto `tinta` ≥ 4,5:1 sobre o fundo do chip; borda ≥ 3:1 contra o fundo do chip e contra o fundo onde ele está. Selecionado: fundo `brasa` sólido, texto `sobre-brasa` (6,49:1 medido) e check. | `ui/contrast.test.ts` lendo `tokens.json`: todos os pares, temas Noite e Dia | PROPOSTA |
| M14-30 | O estado selecionado se distingue do não selecionado com ≥ 3:1 entre os fundos (hoje 1,29:1) e pelo check. | `ui/contrast.test.ts` | PROPOSTA |
| M14-31 | As seções com controles (`Section`) ganham fundo de área distinto do fundo da tela, com borda/divisória ≥ 3:1 quando o fundo sozinho não chegar a 3:1. | `ui/contrast.test.ts`; print antes/depois | PROPOSTA |
| M14-32 | Nenhum par texto/fundo do app cai abaixo de AA depois da troca. | `ui/contrast.test.ts` cobre todos os pares usados; CI verde | PROPOSTA |
| M14-33 | Evidência no aparelho: print antes/depois das telas de disponibilidade, gostos, restrições e detalhes; o dono aprova o visual. | Prints no PR | PENDENTE DE APROVAÇÃO |

## 7. Identidade gastronômica com ícone por tipo (D-46)

Pedido do amigo (literal): "Imagino q ainda esteja bem genérico isso mas acho uma boa meio RPG gostei".

### 7.1 Regras

| Regra | Estado |
| ----- | ------ |
| R-I1. Cada tipo (arquétipo) ganha um ícone próprio: "Um símbolo para cada um: explorador, boêmio, romântico..." | CONFIRMADO ("Ícone próprio por tipo (Recomendado)") |
| R-I2. Os ícones são desenhos originais, ao lado do rótulo; o texto e as regras não mudam (`FOOD_IDENTITY_RULES_VERSION` continua 1). | Escopo informado pelo coordenador; desenho PROPOSTA |
| R-I3. Os desenhos ficam PENDENTES DE APROVAÇÃO do dono. Não copiar ícones de terceiros nem do Tinder (CLAUDE.md, regra 10). | PENDENTE DE APROVAÇÃO |

### 7.2 Desenho (PROPOSTA)

- Componente `ArchetypeIcon` em `react-native-svg`, no estilo das ilustrações da marca (D35-05: círculos, meias-luas e pílulas da paleta), 20–24 dp, substitui o `sparkles` atual.
- Ideias por tipo (PROPOSTA, para o dono escolher): A1 explorador — bússola com garfo no ponteiro; A2 boêmio — dois copos brindando; A3 apreciador — cloche (tampa de prato); A4 romântico — vela entre duas taças; A5 diurno — sol nascendo atrás de uma xícara; A6 certeiro — alvo com garfo no centro; A7 versátil — prato dividido em porções.
- Onde: perfil aberto do Descobrir, pré-visualização, perfil próprio e cartão do Descobrir (no cartão, junto do texto do rótulo).

### 7.3 Critérios de aceite

| ID | Critério | Como verificar | Estado |
| -- | -------- | -------------- | ------ |
| M14-34 | Os 7 arquétipos têm 7 ícones diferentes; cada rótulo mostra o ícone do seu tipo; sem rótulo, sem ícone. | RNTL com um resultado de cada `A1..A7`; teste de que o mapa cobre `FOOD_IDENTITY_ARCHETYPES` | CONFIRMADO (R-I1) |
| M14-35 | O ícone é decorativo: não entra no nome acessível; a string `a11y` do M13 (M13-A1) e o `summary` do cartão ficam idênticos. | RNTL (`importantForAccessibility="no"`; asserts do M13 sem mudança) | PROPOSTA |
| M14-36 | Nenhuma regra, texto ou explicação muda; `FOOD_IDENTITY_RULES_VERSION === 1`; testes de `food-identity.test.ts` sem alteração. | CI | Escopo do coordenador (R-I2) |
| M14-37 | Ícone com contraste ≥ 3:1 contra `superficie` e `superficie-2` (Noite e Dia) e contra o pior caso do cartão (M13-A3), mesmo sendo decorativo. | `ui/contrast.test.ts` | PROPOSTA |
| M14-38 | Com fonte em 200 % o rótulo continua quebrando linha ao lado do ícone, sem corte (M13-A2). | Print no aparelho | PROPOSTA |
| M14-39 | Os SVG são originais, versionados no repositório, sem pacote de ícones de terceiros novo. | Revisão do Gatekeeper; `THIRD-PARTY-NOTICES.md` sem entrada nova | PROPOSTA |

## 8. Privacidade e LGPD

| Item | Regra | Estado |
| ---- | ----- | ------ |
| L-M14-1 | Restrições alimentares são **dado sensível** (podem revelar religião ou saúde, LGPD art. 5º II e art. 11). "Sem açúcar" pode revelar diabetes e "Pescetariano" pode revelar religião: mesmas garantias das de hoje (consentimento específico, só o dono lê, revogar apaga, nunca para escolher pessoas, nunca para o restaurante). O rótulo "Sem açúcar" não cita a doença (D-43). | CONFIRMADO (regra vigente + D-43) |
| L-M14-2 | **Risco já existente (HIPÓTESE, para o Security):** o filtro do match usa a **união** das restrições das duas pessoas; quem vê pode inferir que o par tem alguma restrição pela lista de restaurantes. Não muda no M14 (R-D3 mantém a regra), mas fica registrado para a revisão do Security antes do beta. | HIPÓTESE |
| L-M14-3 | Marcar opções no painel é dado **do restaurante**, não da pessoa: o restaurante continua sem receber restrições de qualquer usuário. | CONFIRMADO (R-D3) |
| L-M14-4 | A faixa de preço **não pode vazar**: (a) oculta não aparece no bloco `food`, no cartão nem na cópia de denúncia; (b) oculta por qualquer um dos dois não pesa no score (R-P5), fechando a sondagem do score para o preço (parte da OQ-M11-15); (c) restaurantes usam só a faixa de quem vê (R-P6), fechando a dedução pela lista; (d) a faixa nunca vai ao restaurante nem a notificações. | (a) CONFIRMADO (D-26/R-P4); (b)(c) PROPOSTA; (d) PROPOSTA |
| L-M14-5 | A faixa não é dado sensível pela LGPD, mas o comentário do dono "Pode parecer julgamento de renda" (descrição da opção) pede cuidado: nenhum texto do app fala em renda ou salário. | PROPOSTA |
| L-M14-6 | Política de privacidade e ficha de segurança de dados: atualizar a lista de exemplos de restrições, "faixa de preço" no plural e a regra R-P5/R-P6 (tabela de dados, seção de visibilidade e item 2 de dados sensíveis da política; L-40, L-05). | PROPOSTA (texto), revisão jurídica externa antes do beta (OQ-09) |
| L-M14-7 | Planos de filhos não são dado sensível, mas continuam com "Mostrar no perfil" e "Prefiro não dizer" não aparece para ninguém. | PROPOSTA |

## 9. Migração de dados (PROPOSTA)

1. **Faixa:** adicionar `price_ranges`, preencher `price_ranges = array[price_range]` para toda linha com `price_range` não nulo; `complete_onboarding`, `admin_reinstate_account`, `assert_active_profile_complete`, score, bloco `food`, exportação e `get_match_restaurants` passam a ler `price_ranges`. `price_range` continua existindo (e espelhado por gatilho a partir do menor valor de `price_ranges`, só para o app antigo) até o app novo estar no aparelho de todos do beta; a remoção é uma migração separada, depois. Teste de upgrade com contas de cada faixa e sem faixa.
2. **Restrições:** só `insert` no catálogo e em `catalog_menu_tags`; nenhuma linha de pessoa muda.
3. **Filhos:** `update` para `talvez_futuro` e troca do check na mesma migração (§5.2). Irreversível na prática (não se sabe depois quem era "aberto" e quem era "ainda não sei"): registrado como aceito pela D-44 (R-F2).
4. **Seed local** (`supabase/seed.sql`): perfis fictícios com `price_ranges` e `children_plans` nas chaves novas; restaurantes fictícios marcando algumas opções novas.
5. Migrações novas (Z-10): nenhuma migração mergeada é editada.

## 10. Acessibilidade (PROPOSTA)

- Botão "Bolso hoje" (M14-02): papel `button`, nome acessível com as faixas por extenso (ex.: "Faixa de preço de hoje: econômico e moderado. Toque para trocar"), alvo ≥ 48 dp; a folha de escolha usa chips `checkbox`; ao salvar, anuncia "Faixa de preço atualizada" (`announceForAccessibility`); sem animação com "Remover animações".
- Cifrões nunca são lidos como "dólar": o leitor de tela recebe o nome por extenso (como `priceText` hoje).
- Grade de horários: M14-25 a M14-27.
- Chips e contraste: M14-29 a M14-32; temas Noite e Dia testados.
- Ícones da identidade: M14-35, M14-37, M14-38.
- Evidência no aparelho com TalkBack e fonte 200 % para Descobrir (botão), grade, restrições e filhos.

## 11. OPEN QUESTIONS

- **OQ-M14-01 (faixa):** o Descobrir não mostra restaurantes hoje; as sugestões aparecem só no match e no plano do encontro, e com R-P6 cada pessoa do par pode ver uma lista diferente. Opções: (a) cada um vê pela própria faixa (como a PROPOSTA); (b) mostrar só restaurantes que caibam na faixa dos dois, sem dizer qual é a do outro (volta o risco de dedução); (c) também colocar a troca rápida na tela do plano. Até a resposta, vale (a).
- **OQ-M14-02 (filhos):** o campo "Tem filhos" (Sim/Não) continua? Com as 6 opções novas dá para marcar "Não" em "Tem filhos" e "Tenho filhos e quero mais" em "Planos". Opções: (a) manter os dois campos como hoje; (b) tirar "Tem filhos" e migrar `sim` + `quero` → "Tenho filhos e quero mais", `sim` + `nao_quero` → "Tenho filhos e não quero mais"; (c) manter e esconder as opções que contradizem a resposta de "Tem filhos". Até a resposta, vale (a), sem migração de `has_children`.
- **OQ-M14-03 (restrições no painel):** quem do restaurante marca as opções alimentares do restaurante (hoje só o admin)? Opções: (a) dono e gerente; (b) dono, gerente e funcionário; (c) continua só o admin. É declaração de saúde (alergia): o texto do painel avisa que a informação é do restaurante. Até a resposta, o PR do painel não sai.

## 12. Divisão em PRs (PROPOSTA)

| PR | Branch (sugestão) | Conteúdo | Critérios | Depende de |
| -- | ----------------- | -------- | --------- | ---------- |
| **M14-B banco** | `feat/m14b-banco` | Migração: `price_ranges` + backfill + espelho; `set_my_price_ranges`; `compute_score` (R-P5, renormalização, motivo); `get_match_restaurants` (R-P6); bloco `food`; `complete_onboarding`/`admin_reinstate_account`/`assert_active_profile_complete`; exportação; 5 restrições + 5 tags; filhos (update + check + `v_opts`); seed; pgTAP e teste de upgrade; `packages/shared` (tipos e `score.ts`) | M14-01 (banco), 04–10, 12–15, 20–21, 24 | — |
| **M14-A app** | `feat/m14a-app` | Faixa múltipla no cadastro e na edição; botão "Bolso hoje" no Descobrir; textos dos filhos; `AvailabilityGrid`; `Chip`/`Section`/tokens (contraste); `ArchetypeIcon`; testes RNTL e `ui/contrast.test.ts`; política/ficha (texto) | M14-01..03, 17, 19, 22–23, 25–39 | M14-B mergeado (o app novo lê `price_ranges` e as chaves novas) |
| **M14-P painel** | `feat/m14p-painel` | Marcar opções alimentares do restaurante (papéis da OQ-M14-03) com RLS/RPC própria e auditoria; tags novas no `MenuBoard`; textos de faixa do admin inalterados | M14-11, 16, 18 | M14-B; resposta da OQ-M14-03 |
| **M14-L limpeza** (depois) | `chore/m14l-tirar-price-range` | Remove a coluna `price_range` e o espelho | — | App novo no aparelho de todo o beta |

Se o Gatekeeper preferir PRs menores, o M14-A pode se dividir em **M14-A1** (faixa, filhos e restrições) e **M14-A2** (grade, contraste e ícones; não depende do banco e pode sair antes). Cada PR: QA + Gatekeeper independentes, CI verde, merge só com autorização humana.

## 13. Textos novos de UI (todos PROPOSTA, não vistos pelo dono)

| Onde | Texto |
| ---- | ----- |
| Botão do Descobrir | "Bolso hoje: $ $$" (formato mostrado como exemplo na descrição da opção; a montagem para outras faixas é PROPOSTA) |
| Folha da troca rápida | Título "Quanto quer gastar hoje?"; dica "Escolha uma ou mais faixas. Vale para os restaurantes sugeridos."; botão "Salvar" |
| Edição de gostos | Rótulo "Faixas de preço"; dica "Escolha uma ou mais."; aviso com 0: "Escolha pelo menos uma faixa." |
| Motivo do score | "Faixa de preço em comum" |
| Perfil com a faixa visível | "$ · econômico, $$ · moderado" (lista com o formato de `priceText`) |
| Anúncio ao salvar | "Faixa de preço atualizada" |
| Vazio do match sem restaurante | "Nenhum restaurante combina com as escolhas de vocês por enquanto. Vocês podem combinar o lugar pela conversa." |
| Chips de filhos para quem vê | "Quer ter filhos", "Não quer ter filhos", "Tem filhos e quer mais", "Tem filhos e não quer mais", "Talvez filhos no futuro" |
| Tags do cardápio | "Pescetariano", "Sem açúcar", "Sem peixe", "Sem soja", "Sem castanhas e nozes" |
| Grade de horários | Cabeçalho "Manhã", "Tarde", "Noite" (textos de hoje); nome acessível "Segunda, manhã" |
| Painel (se OQ-M14-03 ≠ c) | "Opções alimentares do restaurante"; "Marque só o que a cozinha garante. Quem tem alergia confia nesta informação." |

## 14. Riscos

- **R-M14-1:** restaurantes sem as opções novas marcadas deixam vazia a sugestão para quem usa uma restrição nova (M14-17). Mitigação: o admin marca os restaurantes do piloto antes de liberar o app novo (PROPOSTA).
- **R-M14-2:** renormalizar o score muda a ordem do feed para todos os pares em que a faixa está oculta (a maioria, porque nasce oculta). HIPÓTESE: efeito pequeno (peso 10 de 100); medir no beta.
- **R-M14-3:** faixa declarada pelo restaurante (uma só) pode não refletir o cardápio; fora do escopo.
- **R-M14-4:** o pedido veio de **um** amigo; o beta fechado é a validação (D-02).

## 15. Fora do escopo

Faixa por dia ou agenda de faixas; filtro de pessoas por faixa; faixa no rótulo da identidade (D37-04 continua); restrições para escolher pessoas; tema Dia em tempo de execução; trocar regras ou textos da identidade; ícones animados.
