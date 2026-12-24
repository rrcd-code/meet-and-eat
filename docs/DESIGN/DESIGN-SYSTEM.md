# Design System — Meet & Eat (Android)

Versão 1.0 · 2026-12-18 · Marco UX (M7), PR UX-1 · Decisão D-17
Código: `apps/mobile/src/ui/` (tokens em `theme.ts`, kit em arquivos por componente, barril em `index.ts`).

> **SUBSTITUÍDO EM PARTE (D-35, M12-A, 2026-12-23).** A marca atual está em [`docs/BRAND/`](../BRAND/README.md):
> cores e temas em [`docs/BRAND/tokens.json`](../BRAND/tokens.json) (tema Noite no app: `carvao`, `superficie`,
> `superficie-2`, `tinta`, `brasa`, `mare`, `dende`, `contorno`…), tipografia **Bricolage Grotesque** (display) +
> **Plus Jakarta Sans** (texto) e símbolo de dois círculos (`docs/BRAND/meet-and-eat-simbolo.svg`, D-36).
> O código segue `apps/mobile/src/ui/theme.ts`, que espelha o `tokens.json` (teste `brand.test.tsx`).
>
> | Seção deste arquivo | Situação |
> | --- | --- |
> | §1 Identidade, §2 Paleta, §3 Tipografia | **Substituídas** por `docs/BRAND/` (tomate/manjericão, Figtree e o coração-garfo saíram). Mantidas só como histórico. |
> | §4 Espaço, raio, elevação | **Substituída**: valores em `tokens.json` (`espaco`, `raio`); sem sombras. Alvo de toque 48 dp continua. |
> | §5 Iconografia | Vigente (Ionicons, importado por `@expo/vector-icons/Ionicons`). |
> | §6 Movimento, §7–§9 | Vigentes (padrões de interação, telas e acessibilidade). Cores e fontes citadas nessas seções seguem `docs/BRAND/`. |
> | §10 Bibliotecas | Atualizada abaixo (Figtree → Plus Jakarta Sans). |
> | §11 DS-01, DS-02 | Resolvidas pelo M12-A (ícone/splash da marca; app em tema escuro). |

Etiquetas: **CONFIRMADO** (decidido pelo usuário) · **PROPOSTA** (adotado pelo agente por padrão, revisável) · **OPEN QUESTION**.

> Benchmark **funcional** (CLAUDE.md regra 10, D-17): Tinder, Bumble, Hinge e iFood foram usados só como referência de
> padrões de interação conhecidos do mercado (pilha de cartões, prompts de perfil, tela de match, seleção em chips).
> Nenhuma marca, cor, texto, ícone, ilustração ou tela foi copiada. Os ícones vêm do Ionicons (licença MIT) e a marca
> foi desenhada do zero.

---

## 1. Identidade (SUBSTITUÍDA — ver `docs/BRAND/README.md`)

**Ideia central (PROPOSTA):** "a mesa posta". O app tem cheiro de cozinha de casa em Recife — tomate, manjericão,
farinha de tapioca, maracujá — e não de app de encontros genérico. Tudo que é ação é tomate; tudo que é
compatibilidade e confirmação é manjericão; o maracujá aparece raramente, como tempero.

O que torna o Meet & Eat reconhecível (onde gastamos a ousadia):

1. **Marca coração-garfo** — um coração cujo topo se abre em três dentes de garfo (SVG próprio, `Logo.tsx`).
2. **Selo de compatibilidade** em manjericão com talher (`ScoreBadge`) — o número mais importante do app, sempre com motivo.
3. **Tipografia display com personalidade** (Bricolage Grotesque) contra texto calmo (Figtree).

O resto é quieto e disciplinado: fundo farinha, cartões brancos, sombras discretas tingidas de carvão.

### Revisão contra os clichês (feita antes de codar)

| Risco de "padrão genérico"                                 | O que mudamos                                                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Creme + serifa de alto contraste + terracota (#D97757)     | Brief pede tomate e creme: mantivemos, mas tomate **vermelho-alaranjado saturado** (#E4572E), não argila; display **grotesca**, não serifa. |
| Vermelho/rosa + chama (linguagem visual de apps de swipe) | Ícone da aba Descobrir é **talher** (`restaurant`), nunca chama; o curtir é coração, mas a marca é coração-garfo.                            |
| Kit SaaS: tudo em cartão igual com o mesmo raio            | Raios por hierarquia (8/12/20/28/pílula); listas usam linhas com avatar, não cartões idênticos empilhados.                                  |
| Rótulos em CAIXA ALTA espaçada sobre cada título           | Nenhum. Rótulos em caixa de frase, peso semibold.                                                                                           |
| "→" em botões e links                                      | Não usado. Botões dizem a ação ("Mandar mensagem", "Enviar proposta").                                                                       |

---

## 2. Paleta (SUBSTITUÍDA — ver `docs/BRAND/tokens.json`; histórico)

| Token         | Hex       | Papel                                                                     |
| ------------- | --------- | ------------------------------------------------------------------------- |
| `tomato`      | `#E4572E` | Marca: logo, ícones grandes, ilustrações, anel de avatar. **Não é texto.** |
| `tomatoDeep`  | `#B93A16` | `colors.primary`: botões primários, links, texto de destaque, aba ativa   |
| `tomatoSoft`  | `#FDE7DD` | Chip selecionado, avisos suaves, fundo de "prato" dos vazios              |
| `basil`       | `#2E6B45` | `colors.success`: selo de score, motivos, confirmação, dicas de segurança |
| `basilSoft`   | `#E3F1E7` | Fundo do bloco "Por que combinam"                                         |
| `passionfruit`| `#F2B134` | Acento raro (novidade, estrela). Só com texto carvão por cima             |
| `flour`       | `#FFF8F0` | Fundo do app                                                              |
| `white`       | `#FFFFFF` | Superfície (cartões, barra de abas, campos)                               |
| `charcoal`    | `#2A1E1A` | Texto principal                                                           |
| `cinnamon`    | `#6E5A50` | Texto secundário, ícone inativo, placeholder                              |
| `crust`       | `#EADBD0` | Divisores e bordas decorativas (não delimitam controles)                                          |
| `clay`        | `#957B6E` | `colors.controlBorder`: contorno de campos e chips (WCAG 1.4.11)         |
| `dough`       | `#F3E6DB` | Esqueletos de carregamento                                                |
| `error`       | `#B3261E` | Erro                                                                      |
| `errorSoft`   | `#FCE8E6` | Fundo do erro em linha                                                    |

Razões medidas com a fórmula de luminância relativa WCAG 2.1 e travadas em teste (`apps/mobile/src/__tests__/ui/contrast.test.ts`):

| Par (frente / fundo)                  | Razão   | Uso                                | Resultado              |
| ------------------------------------- | ------- | ---------------------------------- | ---------------------- |
| charcoal / flour                      | 15,35:1 | texto principal                    | AAA                    |
| charcoal / white                      | 16,17:1 | texto em cartão                    | AAA                    |
| cinnamon / flour                      | 6,15:1  | texto secundário                   | AA                     |
| cinnamon / white                      | 6,48:1  | texto secundário em cartão         | AA                     |
| white / tomatoDeep                    | 5,71:1  | rótulo do botão primário           | AA                     |
| tomatoDeep / flour                    | 5,42:1  | link, botão secundário, aba ativa  | AA                     |
| tomatoDeep / tomatoSoft               | 4,80:1  | texto do chip selecionado          | AA                     |
| white / basil                         | 6,35:1  | número do selo de score            | AA                     |
| basil / basilSoft                     | 5,45:1  | título "Por que combinam"          | AA                     |
| charcoal / basilSoft                  | 13,86:1 | texto dos motivos                  | AAA                    |
| charcoal / passionfruit               | 8,56:1  | texto sobre acento                 | AAA                    |
| error / errorSoft                     | 5,55:1  | erro em linha                      | AA                     |
| white / error                         | 6,54:1  | toast de erro                      | AA                     |
| tomatoDeep / crust                    | 4,22:1  | gomo concluído da barra de progresso | ≥3:1 (não-texto) OK  |
| clay / flour                          | 3,74:1  | contorno de campo/chip no fundo    | ≥3:1 (não-texto) OK    |
| clay / white                          | 3,94:1  | contorno de campo/chip na superfície | ≥3:1 (não-texto) OK  |
| tomatoDeep / white (2,5 dp)           | 5,71:1  | campo em foco (cor + traço mais grosso) | ≥3:1 (não-texto) OK |
| tomato / flour                        | 3,50:1  | logo, ícones de vazio              | ≥3:1 (não-texto) OK    |
| **white / tomato**                    | 3,68:1  | —                                  | **Proibido para texto** |

Regras: estado nunca é só cor (chip selecionado ganha ✓ e fundo; aba ativa troca ícone contorno → preenchido);
borda `crust` (1,57:1 contra o fundo) é só divisor decorativo; **todo controle** (campo, chip, campo do chat) usa `clay` (≥3:1, WCAG 1.4.11) e o foco troca para tomate assado com traço de 2,5 dp (cor + forma). Correção do QA do PR #25.

Modo escuro: fora do escopo (brief: claro como padrão). `userInterfaceStyle: light` mantido.

---

## 3. Tipografia (SUBSTITUÍDA — Bricolage Grotesque + Plus Jakarta Sans, `docs/BRAND/`; histórico)

| Papel   | Família                         | Por quê                                                                                                                                                                                                          |
| ------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Display | **Bricolage Grotesque** 700/800 | Grotesca com traço levemente irregular e "ink traps", lembra letreiro pintado de lanchonete e cardápio de feira — calor e humor sem cair em fonte "fofa". Rende muito em nomes grandes ("Bia, 29") e no número do score. |
| Texto   | **Figtree** 400/500/600/700     | Geométrica humanista, aberta e muito legível em 14–16 sp em telas Android baratas; numerais claros para horário e preço. Neutra o bastante para não competir com o display.                                      |

Descartadas: Fraunces (serifa sobre creme = clichê da seção 1), Poppins (genérica demais), Inter (sem personalidade para display).
Ambas via `@expo-google-fonts/*` (licença SIL OFL), carregadas com `useFonts` no `_layout.tsx` raiz; a splash
(`expo-splash-screen`) fica até carregar; se falhar, segue com a fonte do sistema (não trava).

Escala (sp, `theme.type`) — com fonte customizada no Android o peso vem da família, nunca de `fontWeight`:

| Token        | Família/peso      | Tam./linha | Uso                                   |
| ------------ | ----------------- | ---------- | ------------------------------------- |
| `display`    | Bricolage 800     | 34/40      | Tela de match, boas-vindas            |
| `title`      | Bricolage 800     | 28/34      | Título de tela, nome no cartão        |
| `heading`    | Bricolage 700     | 22/28      | Cabeçalho, título de vazio/sheet      |
| `subheading` | Figtree 700       | 18/24      | Nome em lista, título de seção        |
| `body`       | Figtree 400       | 16/24      | Texto corrido, bio, campos            |
| `bodyStrong` | Figtree 600       | 16/24      | Status                                |
| `label`      | Figtree 600       | 15/20      | Chips, rótulos de campo               |
| `small`      | Figtree 400       | 14/20      | Metadados, motivos                    |
| `caption`    | Figtree 500       | 13/18      | Dicas, "Passo 2 de 5"                 |
| `button`     | Figtree 700       | 16/20      | Botões                                |

Linhas de texto corrido limitadas a ~320 dp de largura nos vazios (< 60 caracteres).

---

## 4. Espaço, raio, elevação, toque (valores SUBSTITUÍDOS por `tokens.json`; toque vigente)

- **Espaçamento** (`spacing`): 2 · 4 · 8 · 16 · 24 · 32 · 48. Margem lateral das telas: 24. Gap entre blocos: 24; dentro de blocos: 8–16.
- **Raios por hierarquia** (`radii`): 8 (esqueleto de linha, etiqueta) · 12 (campos, avisos, fotos pequenas) · 20 (cartões, linhas de lista, bolhas) · 28 (cartão de pessoa, sheet) · pílula (botões, chips, selo, avatar).
- **Elevação** (`shadows`): só 3 níveis — `card` (2), `raised` (6: cartão de pessoa, botões circulares, toast), `modal` (12). Sombra tingida de carvão no iOS; `elevation` no Android.
- **Toque**: alvo mínimo 48 dp (`touch.min`); botões circulares 48/64; `hitSlop` em ações pequenas.

## 5. Iconografia

- **Ionicons** (`@expo/vector-icons/Ionicons`, por subcaminho para o APK levar só essa fonte; licença MIT em Perfil → Licenças): contorno = inativo, preenchido = ativo/selecionado.
- Mapa: Descobrir `restaurant`; Matches `chatbubbles`; Perfil `person-circle`; curtir `heart`; passar `close`; desfazer `arrow-undo`; denunciar `flag-outline`; distância `location-outline`; agenda `calendar-outline`; motivo `checkmark-circle`; voltar `chevron-back`; fechar `close`.
- **Emojis de comida** só nos chips de culinária (🍣 🥘 🍕 🌮 🍔 🥗 …), sempre decorativos (fora do nome acessível).
- Ícone dentro de botão com texto nunca entra no nome acessível (o `Button` define `accessibilityLabel={title}`).

## 6. Movimento

Princípios (PROPOSTA):

1. **Movimento responde a gesto** — arrastar cartão, abrir sheet, confirmar. Nada se mexe sozinho, exceto o pulso do esqueleto e **um** momento orquestrado: a comemoração do match.
2. **Curto**: 120 ms (pressionar), 200 ms (entrar/sair), 320 ms (sheet, match). Mola só no retorno elástico do cartão (UX-2).
3. **Háptico com parcimônia e opt-in** (UX-2, GK #25 P3): `Button`/`IconButton` não vibram por padrão; cada ação pede o seu (`haptics`): seleção nos chips, leve no passar e no "Mandar mensagem", médio no curtir, sucesso ao abrir um match novo. Falha do háptico nunca bloqueia a ação.
4. **Reduzir movimento** (`useReducedMotion` → `AccessibilityInfo.isReduceMotionEnabled` + evento `reduceMotionChanged`): sem pulso no esqueleto, sheet sem deslizar, toast sem subir, cartão do UX-2 sai por fade em vez de voo, match sem confete (só aparece).
5. UX-1 usa `Animated` do RN; no UX-2 entram `react-native-reanimated` 4.7.1 (+ `react-native-worklets` 0.13.0) e `react-native-gesture-handler` 3.3 (API de hooks `usePanGesture`), todos incluídos no Expo Go do SDK 58.
6. **Pressionar** (`pressedStyle`): opacidade 0,85 + escala 0,98; com "reduzir movimento" só a opacidade (GK #25 P3).

---

## 7. Inventário de componentes (`apps/mobile/src/ui`)

| Componente                     | Estado no UX-1 | API resumida / a11y                                                                                           |
| ------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------- |
| `Button`                       | novo           | `variant` primary · secondary · ghost · danger; `icon`, `loading` (busy, mantém o nome = título), `haptics`. Role button.   |
| `IconButton`                   | novo           | Círculo 48/64, `tone` primary · neutral · success · accent; `accessibilityLabel` **obrigatório**.             |
| `Chip` / `ChipGroup`           | reestilizado   | `single` → radio, senão checkbox; `emoji`, `icon`; ✓ quando selecionado; háptico de seleção.                  |
| `Card`                         | novo           | `tone` default · outlined · flat; com `onPress` vira botão.                                                   |
| `Avatar`                       | novo           | Foto ou iniciais; `ring`; role image "Foto de {nome}".                                                        |
| `ScoreBadge`                   | novo           | Selo manjericão + talher; "Compatibilidade de N por cento"; limita 0–100.                                     |
| `Screen` / `ScrollScreen`      | reestilizado   | Área segura (SafeAreaView), `header`, `footer`, `refreshControl`.                                              |
| `Header`                       | novo           | Título (role header), subtítulo, "Voltar", ações à direita.                                                    |
| `ProgressBar`                  | novo           | Segmentada (um gomo por passo); role progressbar com min/max/now.                                              |
| `StepHeader`                   | reestilizado   | ProgressBar + "Passo X de Y" + título.                                                                         |
| `EmptyState`                   | novo           | Ícone em "prato" + título + texto + ação primária/secundária.                                                 |
| `Skeleton` / `SkeletonGroup`   | novo           | Blocos ocultos ao leitor; grupo anunciado uma vez ("Carregando"); variantes `card` e `list`.                   |
| `Sheet`                        | novo           | Bottom sheet lite sobre `Modal` (fecha por botão, fundo e voltar). Arrastar → UX-2.                            |
| `Toast` / `ErrorText`          | novo/reestil.  | Toast passageiro (erro = alert/assertive; sucesso/info = polite). ErrorText em linha com ícone, role alert.    |
| `SectionTitle`                 | novo           | Cabeçalho de seção + ação opcional.                                                                           |
| `Logo` / `LogoMark`            | novo           | Marca coração-garfo (SVG) + wordmark; role image "Meet & Eat".                                                 |
| `Field`, `Section`, `Title`, `Body`, `Notice` | reestilizado | Campo com contorno `clay` (≥3:1) e foco tomate 2,5 dp; Notice em caixa tomateSoft (live region polite).                  |
| `CandidateCard`                | UX-2           | Cartão em tela cheia (expo-image + gradiente carvão), indicadores e toque esq./dir. para trocar foto, motivos em chips; um único elemento acessível com ações (ver perfil, curtir, passar, fotos). |
| `SwipeDeck`                    | UX-2           | Pilha com arrastar (limiar 28% da largura ou 900 pt/s), rotação ≤ 12°, carimbos "QUERO"/"AGORA NÃO", mola de volta; reduzir movimento = sem rotação, saída por fade. |
| `ProfileDetail`                | UX-2           | Perfil detalhado em tela cheia (Modal): fotos intercaladas com blocos; só dados que o feed expõe.               |
| `MatchCelebration`             | UX-2           | Fotos que se aproximam e se sobrepõem + selo coração-talher + farelos de comida; reduzir movimento = estático. |
| `PrimaryButton`/`SecondaryButton` | mantidos    | Atalhos para `Button` primary/ghost (mesma API, mesmo comportamento).                                          |
| Barra de abas                  | reestilizada   | Ionicons contorno/preenchido, rótulos Figtree 12, ativa tomateDeep, inativa canela.                            |

Futuros (UX-3+): `RestaurantCard` com imagem, `DayChips`,
`TimeGrid`, `StatusTimeline`, `MessageBubble`, `DaySeparator`, `PhotoGrid` editável.

---

## 8. Especificação por tela

Convenções dos wireframes: `[ Botão ]` primário, `( Botão )` secundário, `‹` voltar, `◯` botão circular, `▒` foto,
`{chip}` chip, `░` esqueleto. Telas existentes mantêm os fluxos; a reorganização acontece no PR indicado.

### 8.1 Descobrir — UX-2 (padrão de mercado: pilha de cartões)

```
┌──────────────────────────────┐
│ ♥︎Meet & Eat           ⚙ raio │  barra da marca (Logo 32)
│ ┌──────────────────────────┐ │
│ │ ▬▬ ▬▬ ▬▬  (fotos)  [87%🍴]│ │  indicadores de foto + ScoreBadge
│ │▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒│ │  toque esq./dir. = foto anterior/próxima
│ │▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒│ │
│ │▓▓ gradiente carvão ▓▓▓▓▓▓│ │
│ │ Bia, 29          ⓘ        │ │  toque embaixo = Perfil detalhado
│ │ 📍 até 3 km · ✓ japonesa  │ │  1 motivo principal no cartão
│ └──────────────────────────┘ │
│     ◯↶      ◯✕      ◯♥      │  desfazer (48) · passar (64) · curtir (64)
└──────────────────────────────┘
```

- **UX-2 (feito):** pilha + gestos + botões circulares (desfazer 48 · passar 64 · curtir 64 · denunciar 48), vazio "Ninguém por perto agora" (Atualizar / Ampliar raio → `/edit/availability`, raio + disponibilidade, desde o UX-3).
- Arrastar: direita = curtir, esquerda = passar; rotação ≤ 12°; carimbo próprio **"QUERO"** (manjericão) / **"AGORA NÃO"** (canela) — textos nossos; abaixo do limiar volta com mola.
- Botões circulares repetem os gestos (acessibilidade: gesto nunca é o único caminho); háptico médio no curtir.
- Denunciar no menu ⋯ do perfil detalhado e no cartão (ícone bandeira).
- Reduzir movimento: botões fazem fade do cartão, sem voo.
- Estados: carregando = `SkeletonGroup card` (já no UX-1); sem localização = EmptyState `location-outline` "Precisamos da sua região" + "Permitir localização" (UX-1); acabou = EmptyState `restaurant-outline` "Por enquanto é só" + "Atualizar" e (UX-2) "Ampliar raio"; erro = ErrorText + "Tentar de novo".
- **UX-1 (feito):** barra da marca, cartão reestilizado, botões Passar (secundário, ✕) / Curtir (primário, ♥, háptico médio), Denunciar e Desfazer como ghost com ícone, vazios com EmptyState.

### 8.2 Perfil detalhado — UX-2 (padrão Hinge: fotos intercaladas com blocos)

```
┌──────────────────────────────┐
│ ‹                        ⋯   │  ⋯ = denunciar / bloquear
│ ▒▒▒▒▒▒▒ foto 1 ▒▒▒▒▒▒▒▒▒▒▒▒▒ │
│ Bia, 29              [87%🍴] │
│ 📍 até 3 km                   │
│ ┌ Por que combinam ────────┐ │  bloco basilSoft, até 3 motivos
│ │ ✓ Vocês dois curtem …    │ │
│ └──────────────────────────┘ │
│ Cozinhas favoritas            │
│ {🍣 Japonesa} {🥘 Nordestina} │
│ ▒▒▒▒▒▒▒ foto 2 ▒▒▒▒▒▒▒▒▒▒▒▒▒ │
│ Estilo de saída · Faixa $$    │
│ Restaurantes favoritos  (cards horizontais)
│ Disponibilidade  {Sex noite}  │
│ ▒▒▒▒▒▒▒ foto 3 ▒▒▒▒▒▒▒▒▒▒▒▒▒ │
├──────────────────────────────┤
│      ◯✕            ◯♥        │  ações fixas
└──────────────────────────────┘
```

- Abre como tela (stack) a partir do cartão; restrições alimentares e gênero **nunca** aparecem (OQ-06/06b).
- **UX-2 (feito):** abre em tela cheia (Modal) ao tocar nas informações do cartão. Dados: só o que `get_discovery_feed` já
  expõe a quem vê (nome, idade, bio, faixa de distância, score, até 3 motivos, `has_common_slot`, fotos). Os blocos
  "Cozinhas em comum", "Jeito de sair" (estilo/faixa de preço iguais), "Restaurantes favoritos" (há favorito em comum) e
  "Disponibilidade em comum" são derivados dos motivos (`lib/profile-blocks.ts`) e só aparecem quando existem.
  **Follow-up (exige RPC nova, fora do UX-2):** cozinhas favoritas completas, estilo de saída, faixa de preço ($–$$$),
  nomes dos restaurantes favoritos em comum e lista de horários em comum da outra pessoa — hoje protegidos por RLS "select own".

### 8.3 Match — UX-2 (todos os apps: momento comemorativo)

```
┌──────────────────────────────┐
│                               │
│      ◖▒▒◗  ♥︎🍴  ◖▒▒◗         │  as duas fotos se aproximam e se sobrepõem
│                               │
│   Deu match com a Bia!        │  display 34
│   Vocês dois curtem japonesa  │  motivo principal
│ ┌──────────────────────────┐ │
│ │ 🍽 Cozinha Teste          │ │  restaurante sugerido (1º da lista)
│ │ Boa Viagem · $$ · japonesa│ │
│ └──────────────────────────┘ │
│ [   Mandar mensagem       ]  │
│ (   Planejar encontro     )  │
│      Continuar descobrindo    │  ghost
└──────────────────────────────┘
```

- Único momento orquestrado: escala das fotos (320 ms) + confete leve de ícones de comida; háptico de sucesso. Reduzir movimento: aparece estático.
- Texto anunciado (live region) "Deu match com {nome}".

### 8.4 Matches — UX-4 (lista com novos no topo)

```
┌──────────────────────────────┐
│ Matches                       │
│ Novos                         │
│ ◯Bia  ◯Caio  ◯Duda  →        │  carrossel horizontal, anel tomate
│ Conversas                     │
│ ◯ Bia            21:04        │
│   Bora no japonês sexta?      │  última mensagem, 1 linha
│ ◯ Caio           ontem    •   │  • = não lida
└──────────────────────────────┘
```

- **UX-1 (feito):** linhas com `Avatar`, nome, "Ver restaurantes sugeridos", chevron; esqueleto de lista; vazio com EmptyState.
- UX-4: hora e última mensagem dependem de dados já disponíveis via RPC existente (OPEN QUESTION se a RPC atual devolve a última mensagem; se não, não mudar o banco sem justificar).
- **UX-4 (feito):** `get_my_matches` não traz a última mensagem; a tela lê a última de cada match em `messages` (mesma
  RLS do chat; UX4-OQ-02). Sem mensagem → carrossel "Novos matches" (anel tomate, abre a tela do match); com mensagem →
  "Conversas" (prévia "Você: …", hora curta de Recife: 14:05 / ontem / seg / 12/12; abre o chat). **Sem ponto de não
  lida** — o banco não guarda leitura (UX4-OQ-01). Vazio: EmptyState com "Ir para Descobrir". Falha na prévia: lista
  simples que abre o chat.

### 8.5 Chat — UX-4

```
┌──────────────────────────────┐
│ ‹ ◯ Bia            📅  ⋯     │  📅 = Planejar encontro; ⋯ = denunciar/bloquear
│           — Hoje —            │  separador de dia
│ ┌────────────┐                │
│ │ Oi! Vi que │                │  dela: branco, canto inferior esq. reto
│ └────────────┘                │
│              ┌─────────────┐  │
│              │ Sexta? 🍣   │  │  minha: tomateDeep, canto inferior dir. reto
│              └─────────────┘  │
│ {Qual seu prato…} {Já foi…}   │  quebra-gelos (chips) quando vazio
│ ┌──────────────────────┐ ◯➤  │
│ │ Escreva uma mensagem │      │
└──────────────────────────────┘
```

- **UX-1 (feito):** avatar no cabeçalho, bolhas com raio 20 e canto "rabicho", campo arredondado, tipografia.
- **UX-4 (feito):** cabeçalho Voltar · avatar/nome · 📅 "Planejar encontro" · escudo "Segurança" (Sheet com Denunciar,
  Desfazer match, Bloquear — confirmação igual à tela do match). Separadores de dia (Hoje/Ontem/dia da semana/data), hora
  sob a última bolha de cada sequência, nome acessível "Você, 14:05: …". Quebra-gelos: os da RPC `get_icebreakers`; se
  vier vazia, 3 perguntas genéricas sem dado de ninguém. Enviar = botão circular 48 dp. Teclado: `KeyboardAvoidingView`
  com `padding` também no Android (edge-to-edge do SDK 58). Envio/erros inalterados.

### 8.6 Planejar encontro — UX-4 (padrão iFood de seleção)

```
┌──────────────────────────────┐
│ ‹ Planejar com a Bia          │
│ Onde                          │
│ ┌────────┐┌────────┐┌───────  │  cards de restaurante (ilustração por culinária)
│ │▒▒▒▒▒▒▒▒││▒▒▒▒▒▒▒▒││▒▒▒▒▒▒   │
│ │Cozinha ││Bar     ││         │
│ │B.Viagem││C.Forte ││         │
│ │$$ · jap││$ · bote││         │
│ └────────┘└────────┘└───────  │
│ Quando                        │
│ {Hoje}{Amanhã}{Sex 20}{Sáb 21}│  chips horizontais
│ [19:00][19:30][20:00][20:30]  │  grade de horários (radio)
├──────────────────────────────┤
│ Cozinha Teste · Sex 20 · 20h  │  resumo fixo
│ [     Enviar proposta      ]  │
└──────────────────────────────┘
Status: ●Proposta ─ ●Aceita ─ ○Restaurante ─ ○Confirmada   (timeline)
```

- **UX-1 (feito):** cartões com sombra e raio 20, motivo em manjericão, dicas de segurança em bloco basilSoft.
- **UX-4 (feito):** `RestaurantCard` (radio, 220 dp) com capa ilustrada própria — gradiente da paleta + ícone + inicial,
  escolhida pelo id (DS-03; foto real = UX4-OQ-04); dias em `DayChip` de duas linhas (64 dp); horários em chips com
  relógio; resumo fixo no rodapé com o botão; `StatusTimeline` (proposta → resposta → restaurante) só com os status de
  `get_match_plans` — estado por ícone + texto, não só cor. Faixa de preço/culinária não aparecem: a RPC não as devolve.

### 8.7 Perfil próprio — UX-3 (novo, obrigatório)

```
┌──────────────────────────────┐
│ Seu perfil       (Pré-visualizar)
│ ┌──┐┌──┐┌──┐                  │
│ │▒1││▒2││+ │  até 6 fotos     │  segurar e arrastar para reordenar; ✕ remove
│ └──┘└──┘└──┘                  │  (botões "mover" para quem não arrasta)
│ Nome · Bio               ✎    │
│ Gostos gastronômicos     ✎    │
│ Restrições (privado)     ✎    │  com consentimento
│ Restaurantes favoritos   ✎    │
│ Disponibilidade e raio   ✎    │
│ Privacidade e dados      ›    │
│ ( Sair )                      │
└──────────────────────────────┘
```

- **UX-1 (feito):** cartão de aviso, Sair (secundário), Excluir conta (danger) — comportamento inalterado.
- **UX-3 (feito):** cabeçalho com `Avatar` 96 (foto principal), nome e idade; "Ver como os outros me veem" abre o
  `ProfileDetail` em modo `preview` (sem curtir/passar/denunciar, sem selo e sem blocos "em comum", que dependem de quem
  vê). Linhas `Card` → telas `/edit/photos`, `/edit/about` (nome, gênero/quero conhecer com consentimento, bairro),
  `/edit/food`, `/edit/dietary`, `/edit/favorites`, `/edit/availability`; moldura comum `EditScreen` (Header com Voltar +
  "Salvar" fixo). Fotos: adicionar/remover (não remove a última); **reordenar = OPEN QUESTION UX3-OQ-01** (exige RPC).
  Bio fora (UX3-OQ-05).

### 8.8 Privacidade e dados — UX-3

```
┌──────────────────────────────┐
│ ‹ Privacidade e dados         │
│ Consentimentos                │
│ Termos de uso      aceito em … › (abre documento)
│ Privacidade        aceito em … ›
│ Gênero e "quero conhecer"  [revogar]  aviso: descoberta para
│ Restrições alimentares     [revogar]  apaga restrições + revoga consentimento
│ O que guardamos            ›  │  lista legível dos dados
│ Excluir minha conta (danger)  │
└──────────────────────────────┘
```

- **UX-3 (feito):** autorizações revogáveis (gênero, restrições) com confirmação e efeito descrito; termos/política com
  data e versão do aceite (sem link: UX3-OQ-04); contagem de bloqueios (lista/desbloqueio: UX3-OQ-02); cópia dos dados
  indisponível (UX3-OQ-03); Sair; Excluir conta (fluxo existente). Status de cada I-xx no checklist jurídico §B.1.
- Resolve na UI as inconsistências I-01, I-02, I-04 (link), I-06 e I-08 (texto de finalidade) do
  `docs/M6/loja-e-juridico/CHECKLIST-REVISAO-JURIDICA.md`. I-03, I-05, I-07 dependem do jurídico (OPEN QUESTION).

### 8.9 Onboarding — UX-4 (uma pergunta por tela)

```
┌──────────────────────────────┐
│ ▬▬▬▬▬▬▬▬ ▬▬▬▬ ▭▭▭▭ ▭▭▭▭ ▭▭▭▭ │  ProgressBar segmentada
│ Passo 2 de 5                  │
│ Que comida faz seu dia?       │  title 28
│ Escolha até 5                 │
│ {🍣 Japonesa ✓} {🥘 Nordestina}│  chips grandes (48 dp)
│ {🍕 Italiana} {🌮 Mexicana}    │
├──────────────────────────────┤
│ [        Continuar         ]  │  CTA fixo
└──────────────────────────────┘
```

- Passos: data de nascimento → consentimentos → (1) básicos e fotos → (2) gostos e estilo → (3) restrições (opcional) → (4) favoritos (opcional) → (5) disponibilidade e raio (OQ-05).
- **UX-1 (feito):** StepHeader com ProgressBar segmentada, chips novos (✓, tomateSoft), campos, CTA fixo já existente reestilizado. Emojis nos chips de culinária entram no UX-4 (mapa culinária → emoji).
- **UX-4 (feito):** a barra cobre os 7 passos (`ONBOARDING_STEPS`: nascimento, aceite, básicos, gostos, restrições,
  favoritos, disponibilidade); "Voltar ao passo anterior" (48 dp) só quando há tela anterior; data de nascimento com
  StepHeader e CTA fixo; `Screen`/`ScrollScreen` com `KeyboardAvoidingView` (`padding`) para o campo e o CTA não ficarem
  sob o teclado. Navegação e RPCs inalteradas.

### 8.10 Estados globais

| Estado           | Padrão                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------ |
| Carregando tela  | `SkeletonGroup` com o formato do conteúdo (card ou lista), anunciado uma vez.              |
| Carregando ação  | Botão com `loading` (busy); nunca spinner de tela cheia.                                   |
| Splash           | Splash nativa até as fontes; depois, se a sessão ainda carrega, LogoMark + indicador.      |
| Vazio            | `EmptyState`: ícone em prato + o que aconteceu + próximo passo (botão).                    |
| Erro de rede     | `ErrorText` em linha + "Tentar de novo"; texto diz o que falhou, sem pedir desculpas.      |
| Sucesso efêmero  | `Toast` success (polite) — ex.: "Proposta enviada".                                        |
| Sem permissão    | `EmptyState` explicando o uso do dado antes de pedir de novo.                              |

---

## 9. Acessibilidade (checklist do kit)

- Alvos ≥ 48 dp; `hitSlop` em ícones; rótulos pt-BR em todos os botões só com ícone.
- `accessibilityRole` em botões, chips (checkbox/radio), cabeçalhos, alertas, barra de progresso, imagens.
- Erros como `alert`; avisos como live region `polite`; toasts de erro `assertive`.
- Emojis e ícones decorativos fora da árvore de acessibilidade.
- Contraste AA em todo texto (tabela §2); estado nunca só por cor.
- Reduzir movimento respeitado em todo componente animado (`useReducedMotion`).

## 10. Bibliotecas (todas incluídas no Expo Go, SDK 58)

| Pacote                                   | Versão     | Uso                       |
| ---------------------------------------- | ---------- | ------------------------- |
| `expo-font`                              | ~58.0.12   | carregar fontes           |
| `expo-splash-screen`                     | ~58.0.15   | segurar splash            |
| `@expo-google-fonts/bricolage-grotesque` | ^0.4.2     | display                   |
| `@expo-google-fonts/plus-jakarta-sans`   | ^0.4.2     | texto (substitui Figtree, D-35) |
| `@expo/vector-icons`                     | ^15.1.1    | Ionicons (subcaminho)     |
| `expo-haptics`                           | ~58.0.8    | retorno tátil             |
| `react-native-svg`                       | 15.16.0    | marca SVG                 |

## 11. OPEN QUESTIONS

- **DS-01 (resolvida no M12-A, D35-03):** ícone do app (launcher) e splash ainda são os genéricos do template; trocar pela marca coração-garfo exige gerar PNGs — proposto para o UX-4.
- **DS-02 (resolvida no M12-A: app em tema Noite, D35-01):** modo escuro — fora do escopo; decidir após o beta.
- **DS-03 (UX-4: capa ilustrada genérica por id; por culinária exige o dado na RPC):** ilustrações por culinária nos cards de restaurante (sem fotos reais de restaurantes) — desenhar em SVG próprio no UX-4 ou usar emoji grande.
