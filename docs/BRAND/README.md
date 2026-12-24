# Meet & Eat.

**Conectando pessoas pelo que elas amam comer.** Marca do app de relacionamento gastronômico do Recife.

Status: PROPOSTA (criada em 2026-12-23, a pedido do dono: "pode desenvolver uma marca"). Continua a identidade do Pitch v3 — fundo escuro, brilho em brasa e o ponto final da palavra **Meet & Eat.** — e dá a ela um símbolo, uma paleta com nome, tipografia e regras de uso. Nada aqui copia a identidade do Tinder, Hinge ou Bumble.

## A ideia

**Dois pratos que se encontram.** O símbolo são dois círculos sobrepostos; a interseção, em `brasa`, é o que duas pessoas têm em comum: uma cozinha, um horário, um restaurante. A mesma ideia guia o app: o que é "em comum" sempre aparece em `brasa` ou `mare`, e o resto em tons neutros.

O ponto de **Meet & Eat.** vem do pitch: é o "ponto de encontro". Ele é sempre `brasa`.

## Voz e conteúdo

- **Português do Recife, caloroso e direto.** Fala com "você", frases curtas, sem gíria forçada. Ex.: "Vocês dois curtem frutos do mar." em vez de "Match de culinária detectado!".
- **A comida é o assunto, não o enfeite.** Títulos falam de comer e sair: "O que você ama comer?", "Onde vocês vão?".
- **Honesto sobre limites e segurança.** Ex.: "Você chegou ao limite de curtidas por hoje. Volte amanhã." Nunca números internos, nunca culpa.
- **Sem emoji na interface** (ícones fazem esse papel). Emoji só no que a própria pessoa escreve.
- **Exemplos reais da marca:** "Planejar encontro", "Ver cardápio", "Sobre mim", "Por que combinam", "Jogo de perguntas", "Surpreenda-me".

## Fundamentos visuais

- **Escuro primeiro.** O app abre no tema Noite: fundo `carvao`, cartões em `superficie`, texto em `tinta`. O tema Dia (`creme` de cardápio) serve para painel web, documentos e loja.
- **Cor com significado.**
  - `brasa`: ação principal, marca, o que é em comum. No máximo um botão `brasa` por tela.
  - `mare`: compatibilidade e confirmações (reserva confirmada, % de afinidade).
  - `dende`: surpresa e destaques quentes.
  - `erro`: só erro, com ícone e texto.
- **Tipografia.** `display` (Bricolage Grotesque) para a marca, títulos de tela e o nome no perfil — expressiva, com cara de cardápio de bistrô. `sans` (Plus Jakarta Sans) para todo o resto. Texto de corpo nunca abaixo de 16px; legenda 14px.
- **Formas.** Pílulas (`raio-chip`) para chips e selos — lembram um prato de lado. Cartões com `raio-cartao` 20px. Fotos com `raio-foto` 28px. Sem sombras: a profundidade vem da troca `carvao` → `superficie` → `superficie-2`.
- **Espaço.** Grade de 4px. Margem lateral `espaco-4`, entre blocos `espaco-6`.
- **Contraste.** Todo texto ≥ 4,5:1 nos dois temas (veja as notas dos tokens). Estado nunca só por cor.
- **Movimento.** Curto e com propósito (transição de cartão, revelação do jogo). Com "Remover animações" ligado, nada se move sozinho.

## Iconografia e imagens

- Ícones de traço arredondado, 2px, sem preenchimento, na cor do texto ao lado. Um ícone por ideia.
- **Ilustração da marca:** formas de prato (círculos, meias-luas, pílulas) nas cores da paleta, usadas em telas vazias, capas de restaurante sem foto e abertura. Nunca rostos ou mascotes.
- **Fotos de pessoas:** só as que cada usuário envia. Em material de divulgação e demonstração, use perfis fictícios com ilustrações ou imagens com licença — nunca foto de pessoa real sem autorização.
- **Fotos de comida:** do próprio restaurante parceiro (com autorização) ou com licença.

## Logo

Arquivos em **Logos**. A palavra "Meet & Eat." em `display` 800 com o ponto em `brasa`; o símbolo pode ficar à esquerda ou sozinho (ícone do app, avatar de perfil oficial). Respiro: metade da altura do símbolo. Não distorcer, não recolorir fora da paleta, não pôr sobre fotos sem uma película `carvao`.

**Fonte única:** só `meet-and-eat-simbolo.svg` é desenhado à mão. O ícone do app (degradê + símbolo), o símbolo para fundo claro e todos os PNGs do app saem dele por `node scripts/brand-assets.mjs` (veja `docs/DEVELOPMENT.md`).

**Licenças das fontes:** Bricolage Grotesque (Copyright 2022 The Bricolage Grotesque Project Authors) e Plus Jakarta Sans (Copyright 2020 The Plus Jakarta Sans Project Authors), SIL OFL 1.1. Texto em `apps/mobile/assets/fonts/OFL.txt` e `THIRD-PARTY-NOTICES.md`; o app mostra em Perfil → Licenças.

## Como usar no app (React Native) e no painel

- Tokens viram constantes de tema (`apps/mobile` e `apps/web`): nomes iguais aos daqui.
- Fontes pelo Google Fonts (gratuitas, OFL): `@expo-google-fonts/bricolage-grotesque` e `@expo-google-fonts/plus-jakarta-sans` no app.
- Componentes do app seguem estas regras: botão principal `brasa` com texto `sobre-brasa`; chip "em comum" com borda `brasa` e texto `tinta`; selo de afinidade com fundo `mare` a 20% e texto `mare`.

## Pendências

- Validar o símbolo e a paleta com o dono antes de aplicar em loja e material impresso (PENDENTE DE APROVAÇÃO).
- Arquivos de fonte não estão no sistema (fontes do Google, carregadas pelo nome).
- Ilustrações de telas vazias: a desenhar sobre estas regras.
