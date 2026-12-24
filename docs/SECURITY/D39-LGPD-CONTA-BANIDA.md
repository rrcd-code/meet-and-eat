# D39-04 — Conta banida ou suspensa x direitos do titular (LGPD)

Revisão de Segurança/Privacidade pedida pela D39-04, antes da migração M13-C. Base: `main` em `961f916` e a branch `fix/m13b-banido-e-p3s` (D-39 registrada, ainda não mergeada). Atualizado com a D-40 e a D-41 sobre `main` em `f5b6eea` (PR #65 mergeado) e com as correções do QA #66 (QA66-1..7).

> **Isto não é parecer jurídico.** É uma análise técnica de riscos e controles. As leituras da LGPD abaixo estão marcadas como HIPÓTESE e precisam de validação do jurídico externo antes do beta (OQ-09, OQ-18, checklist L-02, L-16 e L-27). Nada aqui afirma conformidade legal.

## 0. Decisões do dono: D-40 e D-41 (CONFIRMADO, 2026-12-24)

### 0.1 D-40

As propostas deste documento foram levadas ao dono por perguntas de múltipla escolha (AskUserQuestion) em 24/12/2026. Texto literal:

| # | Pergunta | Resposta | Descrição da opção escolhida |
| --- | --- | --- | --- |
| Q1 | "Uma conta suspensa ou banida deve poder retirar o consentimento de uso dos dados de gênero e de restrições alimentares? Ao retirar, esses dados são apagados. A LGPD dá esse direito a qualquer pessoa." | "Sim, só essa exceção (Recomendado)" | "Todo o resto continua bloqueado" |
| Q2 | "Hoje não existe nenhum caminho para uma conta suspensa ou banida pedir a exclusão da conta ou uma cópia dos próprios dados. Como resolver isso?" | "Pedido ao suporte em até 15 dias (Recomendado)" | "Cria um canal de suporte e uma ferramenta do admin para excluir a conta e exportar os dados. O sistema guarda só o mínimo para evitar um novo cadastro." |
| Q3 | "Hoje o admin não tem ferramenta para cancelar a reserva nem o convite de encontro de uma conta banida, então a mesa e o convite ficariam presos. Construir essa ferramenta junto com o bloqueio?" | "Sim, junto com o bloqueio (Recomendado)" | — |

### 0.2 D-41 (depois do QA #66)

O QA do PR #66 (QA66-1..3) apontou pontos que as perguntas da D-40 não cobriam. Eles foram levados ao dono pelo AskUserQuestion em 24/12/2026. Texto literal:

| # | Pergunta | Resposta | Descrição da opção escolhida |
| --- | --- | --- | --- |
| Q1 | "Hoje, uma conta suspensa ou banida também consegue retirar o aceite dos Termos de Uso e da Política de Privacidade, além dos dados de gênero e de restrições alimentares. A exceção deve valer só para gênero e restrições?" | "Só gênero e restrições (Recomendado)" | "Para sair dos Termos, a pessoa pede a exclusão da conta pelo suporte" |
| Q2 | "Uma conta suspensa ou banida deve ficar bloqueada também de ver a própria cota de curtidas e os dados extras do próprio perfil? Hoje ela vê, e isso não afeta outras pessoas." | "Bloquear (Recomendado)" | "Acesso aos próprios dados pelo pedido ao suporte" |
| Q3 | "A ferramenta do admin para cancelar a reserva e o convite de encontro deve valer só para contas banidas ou também para as suspensas?" | "Banidas e suspensas (Recomendado)" | — |
| Q4 | "Qual vai ser o canal de suporte do Meet & Eat para pedidos de exclusão, cópia dos dados e outras dúvidas?" | "E-mail de suporte (Recomendado)" | "Ex.: suporte@… Escreva o endereço, se já tiver" |

### 0.3 Consequências

Registro completo em DECISION-LOG D40-01..05 e D41-01..04 e em DECISIONS-M0 D-40 e D-41.

- **D39-04 e D39-05 fechadas.** A única exceção é revogar o consentimento de **`genero_preferencia` e `restricoes_alimentares`** (D40-01, D41-01). Hoje a política `consents_revoke_own` não filtra `type` e também deixa revogar `termos` e `privacidade`. No M13-C ela ganha exceção por tipo: `banned` e `suspended` não revogam mais `termos` nem `privacidade` e, para sair dos Termos, pedem a exclusão pelo suporte (QA66-1).
- `get_like_quota` e `get_my_profile_extras` **ficam bloqueadas**, CONFIRMADO direto pela D41-02. No `77b3056` isso estava apoiado só na descrição da opção da D40-01, e o QA66-2 corrigiu. A cópia dos próprios dados é pelo pedido ao suporte.
- Exclusão e cópia dos dados: pedido ao suporte, **atendido em até 15 dias**, com ferramentas do admin para excluir a conta e exportar os dados (D40-02). Os 15 dias são o prazo de atendimento do pedido, não um prazo de desenvolvimento. A inclusão dessas ferramentas no M13-C é PROPOSTA. **HIPÓTESE (jurídico):** o que é "o mínimo" guardado contra novo cadastro, o prazo dessa guarda e se 15 dias atende ao art. 19. Guardar as evidências de denúncia da conta excluída (§3) **não foi citado na opção** e continua HIPÓTESE.
- Reservas e convites: ferramentas do admin para cancelar a reserva e retirar o convite de conta **banida ou suspensa**, no mesmo PR do bloqueio (D40-03, D41-03). Responde a M4-09.
- Canal de suporte: **e-mail** (D41-04, fecha OQ-D40-01 e L-02 quanto ao meio). **PENDENTE (dono):** o endereço não foi informado e nenhuma conta foi criada. Placeholder: `[E-MAIL DE SUPORTE — a informar pelo dono]`.
- *Fato do código, não resposta do dono:* `prepare_account_deletion()` recusa a autoexclusão de `underage`, `suspended` e `banned` (§1).

Rótulos: **CONFIRMADO** (conferido no código ou em decisão registrada), **PROPOSTA** (recomendação deste documento), **HIPÓTESE** (leitura ainda não validada) e **PENDENTE** (depende do dono ou do jurídico).

## 1. O que existe hoje (CONFIRMADO, conferido no código)

| Item | Situação |
| --- | --- |
| Tela da conta banida ou suspensa no app | `blocked.tsx` (branch do M13-B) só oferece "Sair". O texto manda "falar com o suporte". Não há acesso a "Privacidade e dados". |
| Autoexclusão | `prepare_account_deletion()` recusa **`underage`, `suspended` e `banned`** (não só `banned`) com o código da recusa. A Edge Function `delete-account` e a página `/excluir-conta` usam a mesma RPC, então as duas recusam. A política e os termos dizem "pedido pelo suporte" (L-16, OQ-18). |
| Canal de suporte | Não existe: `[CANAL DE SUPORTE — a definir]` (L-02). Prazo de resposta indefinido (L-27). *(Decidido depois: e-mail, D41-04; atendimento em até 15 dias, D40-02; endereço PENDENTE.)* |
| Exportação de dados | Não existe no app nem no admin (política §8, L-25). |
| Ferramentas do admin | Existem `admin_cancel_surprise`, `admin_remove_photo` e `admin_reinstate_account`. **Não existem** RPCs de admin para excluir uma conta, exportar dados, revogar consentimento em nome do titular, apagar restrições alimentares, cancelar reserva ou retirar proposta de encontro. |
| Revogação de consentimento | `consents_revoke_own` não olha o status nem o `type`: hoje a suspensa e a banida revogam também `termos` e `privacidade` (QA66-1) (comentário em `foundation`: "revogar continua permitido (direito do titular)"). Gatilhos apagam o dado ao revogar: `erase_on_gender_consent_revoke` (gênero e "quero conhecer") e `erase_on_dietary_consent_revoke` (restrições alimentares). |
| Push | `private.push_ineligible` exige `recipient.status = 'active'` ao enfileirar e de novo no envio (`m11b_card_bio_push_race`, reconferência). **O servidor já não manda push para conta suspensa ou banida, com ou sem token.** O token é apagado após 60 dias sem uso (`push_housekeeping`), **se o `pg_cron` estiver disponível**: o agendamento só é criado quando a extensão existe; sem ela, nada apaga (QA66-6) e passa para a nova conta se outra pessoa entrar no mesmo aparelho. O app ainda não chama `unregister_push_token` (sem chamador em `apps/`). |
| Fotos | `photos_delete_own` (registro) já exige `can_edit_own` (só `pending_onboarding`/`active`). A política da lista, `profile_photos_delete_own` no Storage, só apaga arquivo **sem** registro (órfão). A suspensa/banida não consegue enviar arquivo novo. Arquivos órfãos estão fora da limpeza diária (L-14). |
| Denúncias | `reports.reported_id` usa `on delete set null`: excluir a conta solta a denúncia da pessoa. |

## 2. Classificação dos 13 itens

Legenda: **(a)** pode bloquear sem conflito relevante; **(b)** é direito do titular e precisa de exceção ou canal; **(c)** o bloqueio cria risco de segurança ou operacional.

| Item | Classe | Por quê | Caminho mínimo (PROPOSTA) |
| --- | --- | --- | --- |
| `consents_revoke_own` | **(b)** | Revogação de consentimento "a qualquer tempo", "por procedimento gratuito e facilitado" (art. 8º §5º; art. 18 IX). HIPÓTESE: mandar ao suporte sem canal nem prazo não é "facilitado". A revogação também apaga gênero e restrições (dados sensíveis, art. 11) pelos gatilhos. | **Manter a exceção** só para `genero_preferencia` e `restricoes_alimentares` (D40-01, D41-01). É só saída: não cria nada e não afeta ninguém. `termos` e `privacidade` ficam bloqueados (sair dos Termos = pedir a exclusão). |
| `dietary_delete_own` | **(c)** | Dado sensível (saúde/religião). Se for bloqueado junto com a revogação, o titular fica sem nenhum caminho para apagar. | Pode bloquear **se** `consents_revoke_own` ficar como exceção: revogar o consentimento de restrições apaga tudo pelo gatilho. Se os dois forem bloqueados, vira (b) e precisa de canal com prazo. |
| `get_my_profile_extras` | (b) leve | Acesso aos próprios dados (art. 18 II). HIPÓTESE: o art. 19 aceita resposta por requisição (formato simplificado ou declaração completa em até 15 dias), então não precisa ser pelo app. | Bloquear e atender pelo **canal**. |
| `get_match_plans` | (b) leve | Idem: são dados do titular (planos, reservas). | Bloquear e atender pelo canal. |
| `get_my_surprises` | (b) leve | Idem. | Bloquear e atender pelo canal. |
| `get_like_quota` | (a) | Contador de uso; não é direito do titular. | Bloquear. |
| `undo_last_pass` | (a) | Função de produto. | Bloquear. |
| `unregister_push_token` | (a) | O servidor já não envia push a contas não ativas (CONFIRMADO). O token guardado é dado mínimo e some em 60 dias, se o `pg_cron` estiver disponível (QA66-6). | Bloquear. PROPOSTA opcional: apagar os tokens no servidor quando a conta for suspensa ou banida (minimização). |
| `profile_photos_delete_own` (órfã no Storage) | (a), com ressalva | Só arquivo sem registro. A suspensa não cria órfãos novos. Resíduo: foto órfã fica guardada sem prazo (L-14). | Bloquear. Incluir arquivos órfãos na limpeza diária (M5-12/L-14). |
| `revoke_surprise` | **(c)** | O convidado retira o consentimento para a surpresa (C-2, US-47). Recurso anti-assédio (R-01). Bloqueado, a surpresa continua e o restaurante prepara algo que o convidado não quer. A banida já é recusada hoje; a mudança afeta a **suspensa**. | Canal: o admin já tem `admin_cancel_surprise`. Pedido ao suporte **antes do prazo de 2 h** (OQ-D18-05). Alternativa: exceção só para `revoke_surprise`. |
| `cancel_surprise` | (c) | Afeta o convidado e o restaurante. | Canal: `admin_cancel_surprise` (existe). |
| `cancel_reservation` | **(c)** | O restaurante segura mesa para alguém que não vai. **Não há ferramenta do admin para cancelar reserva** (CONFIRMADO). | **D40-03 (CONFIRMADO):** ferramenta do admin, construída junto com o bloqueio no M13-C. |
| `withdraw_date_proposal` | (c) | A outra pessoa fica com um convite pendente. Sem ferramenta do admin. | **D40-03 (CONFIRMADO):** mesma ferramenta do admin, no M13-C. |

Resumo: **1 exceção** (`consents_revoke_own`, só para os tipos `genero_preferencia` e `restricoes_alimentares`), que também resolve as restrições alimentares. Os outros 12 podem ser bloqueados. As 3 leituras dependem de um canal de suporte com prazo. Reservas e propostas dependem da ferramenta do admin (D40-03). O push já está protegido no servidor. *(Atualizado pela D-40 e pela D-41: a exceção, o canal e o bloqueio das leituras foram CONFIRMADOS pelo dono.)*

## 3. Exclusão da conta (art. 18 VI e art. 16)

- **CONFIRMADO (código):** suspensa e banida (e menor) não se autoexcluem. O único caminho escrito é "pelo suporte", mas **o suporte não existe (L-02) e não há ferramenta do admin para excluir uma conta**. Hoje a conta banida não tem nenhum caminho real para pedir a eliminação.
- **HIPÓTESE (jurídico):** recusar a **autoexclusão** não conflita por si só com a LGPD. O art. 16 permite guardar dados para cumprir obrigação legal e o art. 7º VI e IX permite guardar para exercício regular de direitos e por legítimo interesse (evidência de denúncia, evitar recadastro de quem foi banido). Seria motivo real: hoje a exclusão solta as denúncias da pessoa (`on delete set null`) e libera o e-mail para novo cadastro. **O conflito está em não haver canal nem prazo**: o pedido precisa ser recebido, respondido e cumprido no que não for coberto por retenção justificada.
- **PROPOSTA:** pedido pelo suporte com prazo (15 dias, alinhado ao art. 19 II, a validar). O admin executa uma exclusão que apaga o perfil e os dados de uso como a autoexclusão faz, mas guarda **só** as evidências de denúncia (já sob L-10) e um identificador mínimo contra recadastro (ex.: hash do e-mail), com prazo definido pelo jurídico. Requer uma RPC ou Edge Function de admin nova e o canal L-02. *(Atualizado pela D40-02 e D41-04: a ferramenta de excluir e exportar foi **aprovada** pelo dono, com atendimento em até 15 dias e canal por e-mail; o que se guarda e por quanto tempo continua HIPÓTESE do jurídico, e guardar evidências de denúncia não foi citado na opção.)*
- **Suspensa:** a suspensão é temporária, enquanto uma denúncia é analisada. Mesmo canal (e-mail, D41-04). PROPOSTA: o pedido fica registrado e é cumprido ao encerrar a análise, dentro do prazo.

## 4. Riscos registrados

| ID | Risco | Controle | Estado |
| --- | --- | --- | --- |
| R-D39-1 | Titular suspenso ou banido não consegue revogar consentimento nem apagar dado sensível | Exceção por tipo em `consents_revoke_own` (só gênero e restrições) + gatilhos de eliminação | CONFIRMADO (D40-01, D41-01); implementar no M13-C |
| R-D39-2 | Direitos de acesso, portabilidade e eliminação sem canal e sem prazo | Pedido ao suporte em até 15 dias + ferramenta do admin para exportar e excluir | CONFIRMADO (D40-02, D41-02, D41-04: e-mail); endereço PENDENTE (dono); guarda mínima e prazo dela HIPÓTESE (jurídico) |
| R-D39-3 | Reserva e convite órfãos de conta bloqueada | Ferramenta do admin para cancelar reserva e retirar convite | CONFIRMADO (D40-03; banida e suspensa, D41-03); implementar no M13-C |
| R-D39-4 | Surpresa indesejada de convidado suspenso | `admin_cancel_surprise` pelo suporte antes do prazo de 2 h | PROPOSTA |
| R-D39-5 | Push para conta não ativa | `push_ineligible` no enfileiramento e no envio | CONFIRMADO (controle existe) |
| R-D39-6 | Token e foto órfã guardados além do necessário | Limpeza de 60 dias do token (só com `pg_cron`, QA66-6); órfãs na limpeza diária | PROPOSTA (L-14) |

## 5. Escopo do M13-C (D40-05)

Sem prazo de entrega: os 15 dias da D40-02 são o prazo de atendimento do pedido, não de desenvolvimento. A divisão em PRs é PROPOSTA.

1. `consents_revoke_own` ganha **exceção por tipo**: `banned` e `suspended` revogam só `genero_preferencia` e `restricoes_alimentares` e não revogam mais `termos` nem `privacidade` (D41-01). pgTAP prova que a suspensa e a banida **ainda** revogam os dois tipos, **não** revogam `termos`/`privacidade`, e que a revogação apaga gênero e restrições.
2. Lista positiva de status nas **10 RPCs e 2 das 3 políticas** do QA65-1 (`dietary_delete_own` e `profile_photos_delete_own`; a 3ª, `consents_revoke_own`, é o item 1), com pgTAP para cada uma (D39-01, D41-02). *(Corrigido: antes dizia "9 RPCs"; são 10. QA66-7.)*
3. Ferramentas do admin para cancelar reserva e retirar convite de encontro de conta banida ou suspensa (D40-03, D41-03), e para excluir conta e exportar dados (D40-02; entrada no M13-C PROPOSTA), com auditoria e pgTAP.
4. Guarda mínima contra novo cadastro (HIPÓTESE: conteúdo e prazo a validar com o jurídico antes do beta; D40-02).
5. App, na tela `blocked`: botão "Revogar autorizações", só para os dois tipos, e o texto do canal de suporte com o placeholder `[E-MAIL DE SUPORTE — a informar pelo dono]` (D41-04). Os dois itens foram incluídos no escopo pelo coordenador; textos e desenho são PROPOSTA. Sem o botão, a exceção existe no banco mas a pessoa não a encontra.
6. Atualizar a política §7/§8 e os termos: o que a conta suspensa ou banida ainda pode fazer e como pede acesso e exclusão (por e-mail, atendimento em até 15 dias). O placeholder do contato já foi trocado nos rascunhos (`docs/M6/loja-e-juridico/`).

PENDENTE (dono): endereço do e-mail de suporte.

## 6. Implementação no banco: M13-C1 (`feat/m13c1-bloqueio-banco`)

Migração `supabase/migrations/20261224000000_m13c1_blocked_accounts.sql`, pgTAP `supabase/tests/database/22_m13c1_blocked_accounts.test.sql` e teste de upgrade `supabase/tests/upgrade/m13c1_upgrade.sh`. App e painel não mudam neste PR (itens 5 e 6 do §5 ficam para depois).

- **Itens 1 e 2 do §5 (CONFIRMADO pela D39-01, D40-01, D41-01 e D41-02):** lista positiva nas 10 RPCs e nas 2 políticas. `status = 'active'` em `cancel_reservation`, `withdraw_date_proposal`, `undo_last_pass`, `cancel_surprise`, `revoke_surprise`, `get_match_plans` e `get_my_surprises`. `pending_onboarding` ou `active` (o mesmo conjunto que cria e edita esses dados) em `get_like_quota`, `get_my_profile_extras`, `unregister_push_token`, `dietary_delete_own` e no delete de foto órfã (`profile_photos_delete_own`). As mensagens de erro são as que cada função já usava. `consents_revoke_own`: `genero_preferencia` e `restricoes_alimentares` continuam revogáveis por qualquer status; `termos` e `privacidade` só pelos status que já revogavam (`pending_onboarding`, `active`, `underage`, `deleted`), ou seja, todos menos `suspended` e `banned`.
- **Item 3, reserva e convite (CONFIRMADO pela D40-03 e D41-03):** `admin_cancel_reservation` e `admin_withdraw_date_proposal`, com nota obrigatória e auditoria. **PROPOSTA:** o "dono" é quem propôs; o convite retirado pelo admin fica `cancelled` (não `withdrawn`, porque quem propôs não retirou); o restaurante vê o cancelamento como `sistema`; a outra pessoa recebe o push genérico de reserva, sem contraparte (o gatilho de sempre o pula porque a contraparte não está ativa) e sem aviso se houver bloqueio entre as duas.
- **Item 3, exportação (D40-02; entrada no M13-C PROPOSTA):** `admin_export_user_data`, só para conta de usuário `suspended` ou `banned`, com nota obrigatória e auditoria sem conteúdo. **Minimização (PROPOSTA):** entra o que a pessoa informou ou fez (conta e e-mail, dados privados, consentimentos, perfil gastronômico, restrições, visibilidade, disponibilidade, favoritos, detalhes, prompts, caminhos das fotos, filtro de intenção, preferências de aviso, mensagens **enviadas**, as próprias respostas do quebra-gelo, comentários de curtida feitos, convites e pedidos de reserva feitos, surpresas criadas, a parte dela nas surpresas em que é convidada e as denúncias que fez). Não entra nenhum identificador, nome, foto ou texto de outra pessoa: mensagens recebidas, respostas do outro, id do outro no match, alvos de curtidas, passes e bloqueios (só contagens), notas e ids de admin, motivo escrito pelo restaurante, o que a D-20 esconde do convidado e os tokens de aparelho (só a contagem).
- **Item 3, exclusão pelo admin → M13-C1b (PR separado).** Precisa de uma Edge Function com service role para apagar Storage e Auth, como a `delete-account`, e depende do item 4.
- **Item 4 (HIPÓTESE): nada implementado.** Guardar qualquer identificador contra novo cadastro (ex.: hash do e-mail) e por quanto tempo depende do jurídico (OQ-M13C1-01).

- **Correções do QA do PR #67 (seção 6 da migração), fora da lista do QA65-1 e anteriores ao PR:**
  - QA67-1 (P1), **PROPOSTA que decorre da D39-01, pelo critério do QA65-1** (a pergunta da D39-01 não citou ações que afetam outras pessoas): `unmatch` passa a exigir conta ativa, porque encerrar o match cancelava reservas e convites. **Bloquear continua encerrando o match e cancelando os planos para a suspensa** (`block_user`, D39-02): esse caminho não foi fechado. Ver OQ-M13C1-05.
  - QA67-2 (P1), **PROPOSTA que decorre da D39-01, pelo critério do QA65-1** (a pergunta não citou leituras de terceiros): `get_my_matches`, o card de outra pessoa (`get_profile_card`) e a leitura de foto alheia no Storage (`can_view_profile`) passam a exigir que quem lê esteja ativo. `report_user`, `block_user` e `report_surprise` não dependem dessas leituras e ficam como estão (D39-02).
  - QA67-3 (P2), **PROPOSTA que decorre da D-39 ("Bloquear tudo") e da D41-02, não decisão nova:** `get_profile_card(self)` e as políticas SELECT próprias de `food_profiles`, `profile_details`, `profile_prompt_answers`, `discovery_filters`, `daily_like_counters` e `interactions` seguem `coluna = auth.uid() and can_edit_own(auth.uid())` (`pending_onboarding`/`active`; forma indexável, GK67-2). O onboarding continua lendo. Precisam continuar abertas `profiles` e `profile_private` (o app lê o próprio status e o estado da conta em `loadAccountState` para ir à tela `blocked`) e `consents` (a revogação é um UPDATE e precisa da leitura). Resíduo aceito (P3, no BACKLOG): `dietary_private`, `availability`, `favorite_restaurants`, `profile_photos` e a própria foto no Storage, `profile_food_visibility`, `push_tokens`, `notification_prefs`, `blocks`, `reports` (as próprias) e `match_reads`.
  - QA67-4 (P2): no export, a convidada vê só a tentativa mais nova da surpresa, como em `get_my_surprises` (D-20 d).
  - GK67-1 (P2): no export, o match sai só como `ativo` ou `encerrado`, sem distinguir bloqueio de desfazer match nem quem encerrou.
  - GK67-4 (P3, era QA67-5): `set_birth_date` só para `pending_onboarding`/`active`; a suspensa ou banida não informa a data nem vira `underage`.

OPEN QUESTIONS deste PR:

- **OQ-M13C1-01 (jurídico):** conteúdo e prazo da guarda mínima contra novo cadastro. Bloqueia o M13-C1b.
- **OQ-M13C1-02 (dono/jurídico):** a exportação pelo admin deve valer também para conta ativa, menor ou em onboarding? Hoje só aceita `suspended` e `banned`, como na D40-02.
- **OQ-M13C1-03 (jurídico):** denúncias contra a pessoa e avisos do admin (`account_warnings`) entram na cópia? Hoje ficam de fora, para proteger quem denunciou.
- **OQ-M13C1-04 (dono):** com a lista positiva, `underage` e `deleted` também passam a ser recusados nas 12 RPCs e políticas. Isso é PROPOSTA, e hoje nenhuma dessas contas chega às telas que as usam.
- **OQ-M13C1-05 (dono; D39-01 × D39-02):** a suspensa ainda bloqueia (D39-02), e bloquear encerra o match e cancela as reservas e o convite (`matches_cancel_plans_on_close`), o mesmo efeito que o `unmatch` deixou de ter. Manter (bloquear é ação de segurança e um encontro com quem se bloqueou não faz sentido) ou bloquear sem cancelar os planos (o admin cancela pela ferramenta)? Sem mudança de código até a resposta.
