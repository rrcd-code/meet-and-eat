# Status da Operação

**Estado (2026-12-22):**

| Marco                        | Estado                                                                                                                                                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Descoberta                | Concluído e aprovado (D-09)                                                                                                                                                                                                      |
| M1 Arquitetura               | Concluído e aprovado (D-05, D-09)                                                                                                                                                                                                |
| M2 Fundação                  | Código mergeado (PR #2); **gate aberto** — falta evidência em emulador e celular                                                                                                                                                 |
| M3 MVP do usuário            | Código mergeado (PRs #3, #4, #5, #7, #8); **gate aberto** — teste em aparelho iniciado pelo usuário em 2026-12-11 (achou e corrigimos o e-mail sem código, PR #7, e o erro ao salvar o passo 2, PR #8); falta concluir a jornada |
| M4 Painel de restaurantes    | Código mergeado (PRs #9 banco, #10 app, #11 painel web; todos com QA e Gatekeeper `APPROVED` e CI verde); **gate aberto** — falta evidência em aparelho e no navegador                                                           |
| M7 Marco UX | Aprovado (D-17). UX-1 (PR #25) e UX-2 (PR #26) mergeados; UX-3 mergeado (PR #27). **Bug do aparelho: fotos de 14 bytes** — correção em PR (`fix/upload-fotos-aparelho`, leitura via `File` do expo-file-system + recusa de arquivos < 1 KB). Próximo: UX-4 Onboarding, Matches/Chat, Planejar. Gate: checklist no aparelho pendente (GK26-3) |
| M5 Administração e confiança | Código mergeado (PRs #17 banco + `invite-operator`, #18 painel admin web, #19 estabilidade do CI, #20 página pública de exclusão de conta; todos com QA e Gatekeeper `APPROVED` e CI verde); **gate aberto** — falta evidência no navegador e a revisão jurídica dos prazos de retenção |

## Decisões confirmadas

- D-01 somente Android; painel web para restaurante/admin
- D-02 seguir sem o roadmap de validação; beta fechado valida
- D-03 GitHub sem aprovação obrigatória; QA/Gatekeeper via relatórios no PR
- D-04 Pitch v3.0 vigente
- D-05 stack aprovada: Expo + React Native + TS, Supabase, painel React + Vite
- D-06 licença: todos os direitos reservados
- D-07 conta Google Play criada pelo usuário só para publicar
- D-09 aprovação do M0/M1; D-10 merges e desenvolvimento contínuo autorizados (gastos, contas externas e publicação ainda exigem aprovação)
- D-11 reservas (US-19 a US-24) no M4 — CONFIRMADO em 2026-12-11 22:51
- D-12 Marco 5 aprovado (2026-12-11 22:51)
- D-13 PR #12 fechado (duplicado do #10)
- D-14 P3-03 (`reserva_confirmada` no pseudo_id de quem propôs, uma vez por reserva), GK9-4 (operador sem checagem de idade), GK11-1 (histórico mostra o nome do operador) confirmados; M4-11 resolvido: admin pode abrir o painel do restaurante
- D-15 o último admin ativo não exclui a própria conta (2026-12-17 14:38) — implementado em `fix/db-p3-m5` (aguarda QA/Gatekeeper/merge)
- D-18 Novas features (2026-12-22): cardápio no encontro, cardápio no painel e surpresa com consentimento — requisitos PROPOSTOS em `docs/PRODUCT/D18-CARDAPIO-E-SURPRESA.md` (US-35..51, OQ-D18-01..10); Marco 8 aprovado em D-19
- D-19 Marco 8 aprovado (2026-12-22): começa após o merge do UX-4; papéis dono/gerente/funcionário; surpresa com listas fechadas + observação curta moderada; selo "bom para os dois" rejeitado. Padrões PROPOSTA: preço obrigatório, bucket de fotos público, revogar até 2 h, uma surpresa por reserva, funcionário só lê a surpresa (dono/gerente decidem), restaurante vê "para o titular"/"para o acompanhante" sem nome novo. Jurídico: decidir depois
- D-20 (usuário, 2026-12-22 16:55): `pedido_de_namoro` × `nada_em_publico` é conflito; "Compatível comigo" só com a etiqueta exata; prato opcional do cardápio na surpresa de comida (convidado não vê; restaurante vê o nome e aviso de esgotado/oculto); restaurante não pede ajuste — após recusa do restaurante o criador pode criar uma nova ideia (uma vez), que herda o aceite e os limites do convidado (ele não vê mudança)
- D-21 (usuário, 2026-12-22 17:40/17:44): limite diário de curtidas, 3 respostas no perfil (≥ 1 obrigatória), campos novos (intenção, estilo de vida, altura, signo, filhos, profissão, escolaridade), jogo de perguntas com revelação e respostas em áudio (máximo de 1 por perfil = PROPOSTA) — requisitos PROPOSTOS em `docs/PRODUCT/D21-PERFIS-E-QUEBRA-GELO.md` (US-52..71, OQ-D21-01..14)
- D-22 (usuário, 2026-12-22): **Marco 9 aprovado**, sem custo, 25 curtidas/dia; intenção obrigatória e visível; amizade só vê amizade; curtidas com comentário primeiro no feed; áudio denunciado guardado até resolver, máx. 90 dias
- OQ-D18-10 respondida (usuário, 2026-12-22): vínculos `operator` viram `dono`; admin convida o dono; dono convida gerente e funcionário (DECISION-LOG M8A-01)
- D-17 Marco UX (M7) aprovado (2026-12-18 01:19); usuário ausente — padrões adotados: Tinder/Bumble/Hinge/iFood só como referência funcional; só libs do Expo Go; design system em `docs/DESIGN/DESIGN-SYSTEM.md`
- D-16 Marco 6 aprovado **só para a preparação sem custo** (2026-12-17); gastos, contas, deploy e publicação **não** aprovados. Canal de suporte: OPEN QUESTION. Revisão jurídica: decidir depois.

## Decisões para o usuário confirmar

- **M5 (PROPOSTA):** prazos de retenção (M5-02), definição do D30 (M5-03), k = 5 nas métricas (M5-04), regra da última foto (M5-05) — ver `docs/ARCHITECTURE/DECISION-LOG.md`
- **D-08** (ADOTADO pelo Orquestrador): ao excluir a conta, o match e a conversa somem também para o outro participante (exclusão completa). Substituiu "mostrar conta removida" no US-04.

## Entregue no M3

| PR  | Conteúdo                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #3  | Consentimentos, onboarding gastronômico em 5 passos, fotos sem EXIF, restrições com consentimento, favoritos, disponibilidade, eventos pseudonimizados                                        |
| #4  | Descoberta com score explicável (paridade servidor × app), curtir/passar/desfazer, match, restaurantes sugeridos, bloqueio, denúncia, localização aproximada com proteção contra trilateração |
| #5  | Chat em tempo real, quebra-gelo por regra, evidência de denúncia, exclusão de conta (Edge Function)                                                                                           |

## Entregue no M4

| PR  | Conteúdo                                                                                                                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #9  | Horários dos restaurantes, proposta de encontro, pedido de reserva, decisão do restaurante com histórico, cancelamento automático (unmatch, bloqueio, exclusão, restaurante desativado), operador vinculado a restaurante, minimização de dados (US-23) |
| #10 | App: planejar encontro (restaurante sugerido → dia → horário), aceitar/recusar/retirar, status da reserva, cancelar, dicas de encontro seguro e Denunciar na confirmação                                                                                |
| #11 | Painel web do operador: filtros por status, confirmar/recusar com motivo, histórico, atualização a cada 30 s                                                                                                                                            |

Testes: 319 pgTAP · 74 Jest no app · 16 no shared · 36 no painel.

Notificações: sem push (US-14 depende de Firebase, aguardando aprovação); o status aparece ao abrir a tela.

## Pendências

- **Usuário:** rodar o app no emulador e no celular (`docs/DEVELOPMENT.md`) — evidência dos gates M2/M3
- **Usuário:** confirmar a D-08
- **PO/usuário:** OPEN QUESTIONS do M5 (M5-07 aviso de advertência, M5-11 banimento no Auth, M5-12 itens fora da limpeza)
- **Usuário (aprovação/conta externa):** Firebase para notificações push (US-14), quando quiser
- **Jurídico antes do beta:** OQ-11, OQ-16, OQ-17, OQ-18, termos e política de privacidade (textos atuais são provisórios)
- Backlog técnico P3 em `docs/PRODUCT/BACKLOG-MVP.md` (GK22-1..4 do PR #22 incluídos)
- **M6 (preparação sem custo, D-16):** branch `chore/m6-prep-release` — `docs/M6/PLAN.md`, `docs/M6/RUNBOOK-PUBLICACAO.md`, `docs/M6/TESTE-FECHADO.md`, `apps/mobile/eas.json`, `apps/web/public/_redirects` e `_headers`. Nada criado, pago ou publicado.
- **M6 rascunhos de loja e jurídico (D-16):** branch `docs/m6-store-legal-drafts` — `docs/M6/loja-e-juridico/` (política de privacidade, termos de uso, ficha da Google Play, segurança dos dados, classificação/conteúdo, checklist de revisão jurídica). Só RASCUNHO, nada publicado; 29 lacunas (L-01..L-29) e 13 inconsistências app × política (I-01..I-13) para o jurídico. Conta de teste para a revisão da Google Play ainda não existe (depende do banco hospedado).
- Página `/excluir-conta` (US-34, PR #20): publicar na internet é do M6 (hospedagem a aprovar); no deploy, incluir a origem pública da página em `ALLOWED_ORIGINS` da `delete-account`.
- OPEN QUESTION (US-34): canal de suporte para pedidos de exclusão de contas de menor/suspensas/banidas — a página diz "fale com o suporte", mas não há e-mail/canal definido; a Google Play pede um contato.
- ~~OPEN QUESTION (US-34): último admin pode se autoexcluir?~~ Decidido (D-15); branch `fix/db-p3-m5` recusa com `last_admin`. Operador continua podendo se autoexcluir.
- Branch `fix/db-p3-m5` (endurecimento P3 parte 2): `delete-account` com códigos de erro distintos (QA20-2), `dietary_private` só lida com consentimento ativo, `send_message` apara invisíveis das bordas e recusa marca combinante solta. Pendente: mensagem por código na página/app (UI).

## Próximo passo

**M9-B app — perfil, onboarding e curtidas** (`feat/m9b-app-perfil-curtidas`, sobre M9-A1/A2 mergeados; inclui a parte de Descobrir do M9-D): passos novos no cadastro ("Mostre seu jeito à mesa" — 1 a 3 respostas, obrigatória ≥ 1; "Mais sobre você" — opcional, com "Mostrar no perfil" por campo), edição de respostas e detalhes no perfil, "Confirme sua intenção" uma vez para migrados, pré-visualização pelo card público do servidor (`get_profile_card`), "Em análise" só para o autor; Descobrir com intenção e campos visíveis, respostas intercaladas com as fotos, "Curtir isto" (foto/resposta) com comentário ≤ 140, contador de curtidas do dia (servidor) e estado de limite, curtida com comentário recebida em destaque, erro neutro único de elegibilidade. Sem áudio (D-23), `RECORD_AUDIO` bloqueado, sem migração. Falta: filtro de intenção (US-62) e comentário no topo do chat (US-65) — OPEN QUESTION de escopo. Aguarda QA, Gatekeeper e teste no aparelho.

**M9-A2 backend — jogo de perguntas com revelação** (`feat/m9a2-audio-janitor-jogo-db`, sobre o M9-A1 mergeado): **D-23 (2026-12-23, CONFIRMADO): resposta em áudio ADIADA** — lançamento só com respostas escritas; trabalho de áudio preservado em `archive/m9-audio-d346e64`; a migração tira o áudio do esquema do M9-A1 (respostas só em texto, curtida sem alvo `audio`, feed/card sem áudio). Fica o jogo: 30 perguntas, 1 aberta/3 por dia/7 dias, revelação simultânea sem vazamento, cascatas, evidência sem a resposta não revelada do outro, moderação por resposta (só o autor em revisão). 79 pgTAP (15) + 218 (14). Sem UI; `RECORD_AUDIO` continua bloqueado. Aguarda QA e Gatekeeper.

**M9-A1 backend — perfis, curtidas e feed** (`feat/m9a1-perfis-curtidas-db`): intenção com 4 valores (migração `conhecer_pessoas` → `ainda_descobrindo` + `intent_confirm_needed`), amizade isolada e recíproca (feed, card, curtida com erro neutro), 21 perguntas do perfil (3 respostas, ≥ 1 em texto, filtro de contatos, moderação), detalhes com visibilidade por campo, filtro de intenção, limite de 25 curtidas/dia (meia-noite de Recife, trava de linha), curtida com alvo e comentário (primeiro no feed, mais antiga primeiro, só entre elegíveis), card detalhado, moderação do admin e cópia do perfil na denúncia `card`; 216 pgTAP + teste de concorrência (26 curtidas → 25). Sem UI (só tipos). QA PASS (reteste 2) e Gatekeeper APPROVED; correções do QA: erro neutro, edição nunca reexibe, revisão por pessoa + impressão do texto oculto (M9A1-03), bio sob as mesmas regras. Mergeado (PR #40). Próximo: M9-A2 (áudio + `storage-janitor` + jogo com revelação), depois M9-B..F.

**D-21 requisitos** (`docs/d21-perfis-quebra-gelo`, só docs): US-52..71 com critérios, listas originais (21 perguntas do perfil, 30 do jogo), modelo de dados, privacidade (microfone bloqueado no M6 — liberar exige atualizar segurança de dados/política), moderação e Marco 9 em 6 PRs (M9-A..F). Marco 9 aprovado (D-22); OQ-D21-02..04, 10 (limite) e 13 fechadas; OQ-D21-01 com padrão PROPOSTA aguardando confirmação; correções do QA e do Gatekeeper do PR #38 aplicadas (30 s do áudio no servidor, ordem do feed, arquivos pela fila `storage_jobs` + `storage-janitor`, US-71); demais abertas com padrão PROPOSTA. Próximo: M9-A backend.

**D-20 backend — ajustes da surpresa** (`feat/m8-d20-surpresa-ajustes-db`): conflito `pedido_de_namoro` × `nada_em_publico`; `attempt` (1–2) com nova tentativa só após recusa do restaurante, herdando o aceite do convidado (id estável para ele, revogar/denunciar agem na tentativa atual); `menu_item_unavailable`, `decide_until` e `attempt` no painel; `can_create_again` no app; corrida → `surprise_exists`; 104 pgTAP novos (D20-01..08) + teste de concorrência em duas sessões. Sem UI. QA PASS com ressalva → correções (P2-1 herdar aceite, P3-1 id estável, P3-2 item excluído, P3-3 registrado); Gatekeeper CHANGES_REQUESTED (P2-1 corrida revogação × tentativa 2) → corrigido com trava por reserva (D20-08); mergeado (PR #37).

**D-20 telas — app e painel** (`feat/d20-telas-surpresa`, D20-09): app — prato opcional do cardápio na surpresa de comida (revisão/status, `invalid_item` neutro), "Planejar outra ideia" após recusa do restaurante com limites herdados e tipos em conflito desativados (inclui pedido de namoro × nada em público), convidado sem mudança (render idêntico testado), aviso de nota ocultada no ajuste, trava de push duplo; painel — prato com marca indisponível/excluído, tentativa 2 sem nomes, `decide_until` no lugar das 3 h fixas, marca do pedido pela tentativa mais nova, admin vê tentativa/prato, "Sair" escondido para o último dono. Sem mudança de banco. Aguarda QA e Gatekeeper. Pendente: checklist em aparelho e navegador.

**M8-C painel — surpresa (US-45, 46, 48, 49 no painel; moderação do admin)** (`feat/m8-painel-surpresa`): seção Surpresas com badge e marca no pedido; card só com o que `restaurant_list_surprises` devolve (titular/acompanhante, sem nome nem id); dono/gerente aceitam (confirmação), recusam (motivo fechado obrigatório) e cancelam confirmada; funcionário só lê; admin modera (ocultar/reexibir observações, cancelar com nota) pelo painel e pela denúncia `surpresa`, sem decidir pelo restaurante. Banco: follow-ups P3-1 (leitura do admin auditada) e P3-2 (cascatas pelo status efetivo) do GK PR #34, 14 pgTAP novos (M8C-13/14). Mergeado (PR #36). OPEN QUESTION M8C-15 itens 2–3. Depois: avisos (US-51) e checklist no navegador.

**M8-C app — surpresa (US-42..44, 47, 48, 50)** (`feat/m8-app-surpresa`): no encontro confirmado, card da surpresa — criador: "Planejar uma surpresa" (tipo da lista fechada, inclusive `outro`; observação ≤ 200 com contador e aviso de contatos), revisão, status com os 10 estados efetivos, ajuste em `ajuste_necessario` (tipos em conflito desativados), cancelar com confirmação; convidado: "Há uma surpresa para você" com Aceitar (limites em múltipla escolha + observação ≤ 140) / Recusar, visão neutra só com `get_my_surprises` (recorte `toInviteeView`), "Não quero mais a surpresa" conforme `can_revoke`; denúncia via `report_surprise`. Sem mudança de banco, sem módulo nativo. QA #35 FAIL (1 P2, 3 P3) corrigido e retestado (PASS); Gatekeeper APPROVED; mergeado (PR #35). Pendente: checklist em aparelho + TalkBack. OPEN QUESTION: M8C-08 itens 2 e 4, GK PR #34 P3-3 (item do cardápio na surpresa: D20-03/D20-09). Depois: painel do restaurante (US-45/46, `feat/m8-painel-surpresa`) e avisos (US-51).

**M8-C backend — surpresa (US-42..50)** (`feat/m8d-surpresa-db`): tabelas, enums, RPCs do app/painel/admin, máquina de estados, prazos (status efetivo na leitura + `surprise_tick` no pg_cron), cascatas, moderação das observações, denúncia com contexto `surpresa`, bloqueio do recurso e retenção de 30 dias das observações; 237 testes pgTAP. Sem UI. Mergeado (PR #34, Gatekeeper APPROVED). OPEN QUESTION M8C-08 e M8B-OQ-01. Depois: telas da surpresa no app e no painel (US-43..51).

**M8 app — cardápio ao planejar (US-35/36)** (`feat/m8c-app-cardapio`): "Ver cardápio" em cada restaurante do Planejar e no plano atual (proposta, resposta, reserva) → tela de cardápio por categoria (nome, descrição, preço em R$, etiquetas, foto pública `menu-photos` ou marcador ilustrado), carregando/vazio/erro, puxar para atualizar, "Atualizado em dd/mm" e aviso de alergia. Filtro "Compatível comigo" só com as restrições de quem vê e só com consentimento `restricoes_alimentares`; sem "bom para os dois" (C-8). Sem mudança de banco; capa do restaurante segue ilustrada (UX4-OQ-04). Aguarda QA e Gatekeeper. Depois: surpresa (US-42..51).

**M8-A painel web (2ª parte do M8-A: US-38..41 no painel)** (`feat/m8b-painel-cardapio-equipe`): telas de Cardápio (CRUD por categoria, preço em R$, etiquetas, disponibilidade, foto com EXIF removido no navegador, estado de moderação só leitura), Equipe (membros, convites com status/validade, convidar com mensagem neutra, revogar, remover/sair com proteção do último dono) e aceite de convite depois do login; rótulos dono/gerente/funcionário; funcionário sem botões de decisão. Banco: só o P3-1 do PR #31 (aceite confere restaurante ativo e dono ativo, M8A-12). Aguarda QA e Gatekeeper. OPEN QUESTION M8A-15. Depois: M8-B (cardápio no app ao planejar, US-35/36).

**M8-A backend** (`feat/m8a-papeis-cardapio-db`): papéis dono/gerente/funcionário (migração `operator` → `dono`), convite do dono pela `invite-operator`, último dono ativo protegido, cardápio (tabelas, RLS, grants de coluna, RPCs auditadas, moderação do admin), bucket `menu-photos` e seed fictício; 218 testes pgTAP novos. Correções do QA e do Gatekeeper aplicadas: decisão de reserva só por dono/gerente; convite da equipe pendente com aceite (`restaurant_invitations`), com resposta neutra e limite antes do e-mail. Mergeado (PR #31, Gatekeeper APPROVED). Depois: painel do cardápio (CRUD + foto sem EXIF + disponibilidade) e M8-B (cardápio no app). OPEN QUESTION M8A-09.


Marco UX: UX-2 (PR #26), UX-3 (PR #27) e correção das fotos (PR #28) mergeados. **UX-4** (`feat/ux-4-onboarding-matches-chat` — progresso do onboarding em 7 passos com teclado seguro, matches com carrossel de novos + conversas, chat com bolhas/dias/segurança no cabeçalho, planejar encontro com cartões, dias, resumo fixo e linha do tempo; bug da posição da foto) aguardando QA + Gatekeeper; verificação no aparelho pendente (humana).
OPEN QUESTIONS PENDENTES DE APROVAÇÃO (DECISION-LOG, seção Marco UX): UX3-OQ-02 (bloqueados/desbloquear), UX3-OQ-03 (baixar meus dados), UX3-OQ-04 (links de termos/política), UX4-OQ-01 (não lida), UX4-OQ-04 (foto de restaurante). Técnicas: UX4-OQ-02 (RPC de última mensagem), UX4-OQ-03 (compactar posições de fotos). Backend: GK27-1/GK28-3 (órfãos e objetos de 14 bytes → N-02).
Fechar os gates M2–M5 com evidência em aparelho e no navegador. M6 segue só na preparação sem custo (D-16). Para executar o runbook o usuário precisa aprovar: gastos (Google Play US$ 25, Supabase Pro US$ 25/mês, domínio), criação das contas, canal de suporte (OPEN QUESTION) e quem faz a revisão jurídica.

- 2026-12-23 `fix/m9-migracao-upgrade`: M9-A1 falhava no upgrade de banco com dados (SQLSTATE 55006, gatilho adiado `food_profiles_active_check` enfileirado pelo UPDATE antes do ALTER). Marca `intent_confirm_needed` passa a ser calculada na reescrita (ALTER … USING), sem UPDATE; teste de upgrade `supabase/tests/upgrade/m9_upgrade.sh` no CI. Próximo: QA/Gatekeeper, merge e `supabase migration up` no banco local do dono.
