# D39-04 — Conta banida ou suspensa x direitos do titular (LGPD)

Revisão de Segurança/Privacidade pedida pela D39-04, antes da migração M13-C. Base: `main` em `961f916` e a branch `fix/m13b-banido-e-p3s` (D-39 registrada, ainda não mergeada).

> **Isto não é parecer jurídico.** É uma análise técnica de riscos e controles. As leituras da LGPD abaixo estão marcadas como HIPÓTESE e precisam de validação do jurídico externo antes do beta (OQ-09, OQ-18, checklist L-02, L-16 e L-27). Nada aqui afirma conformidade legal.

Rótulos: **CONFIRMADO** (conferido no código ou em decisão registrada), **PROPOSTA** (recomendação deste documento), **HIPÓTESE** (leitura ainda não validada) e **PENDENTE** (depende do dono ou do jurídico).

## 1. O que existe hoje (CONFIRMADO, conferido no código)

| Item | Situação |
| --- | --- |
| Tela da conta banida ou suspensa no app | `blocked.tsx` (branch do M13-B) só oferece "Sair". O texto manda "falar com o suporte". Não há acesso a "Privacidade e dados". |
| Autoexclusão | `prepare_account_deletion()` recusa **`underage`, `suspended` e `banned`** (não só `banned`) com o código da recusa. A Edge Function `delete-account` e a página `/excluir-conta` usam a mesma RPC, então as duas recusam. A política e os termos dizem "pedido pelo suporte" (L-16, OQ-18). |
| Canal de suporte | Não existe: `[CANAL DE SUPORTE — a definir]` (L-02). Prazo de resposta indefinido (L-27). |
| Exportação de dados | Não existe no app nem no admin (política §8, L-25). |
| Ferramentas do admin | Existem `admin_cancel_surprise`, `admin_remove_photo` e `admin_reinstate_account`. **Não existem** RPCs de admin para excluir uma conta, exportar dados, revogar consentimento em nome do titular, apagar restrições alimentares, cancelar reserva ou retirar proposta de encontro. |
| Revogação de consentimento | `consents_revoke_own` não olha o status (comentário em `foundation`: "revogar continua permitido (direito do titular)"). Gatilhos apagam o dado ao revogar: `erase_on_gender_consent_revoke` (gênero e "quero conhecer") e `erase_on_dietary_consent_revoke` (restrições alimentares). |
| Push | `private.push_ineligible` exige `recipient.status = 'active'` ao enfileirar e de novo no envio (`m11b_card_bio_push_race`, reconferência). **O servidor já não manda push para conta suspensa ou banida, com ou sem token.** O token é apagado após 60 dias sem uso (`push_housekeeping`) e passa para a nova conta se outra pessoa entrar no mesmo aparelho. O app ainda não chama `unregister_push_token` (sem chamador em `apps/`). |
| Fotos | `photos_delete_own` (registro) já exige `can_edit_own` (só `pending_onboarding`/`active`). A política da lista, `profile_photos_delete_own` no Storage, só apaga arquivo **sem** registro (órfão). A suspensa/banida não consegue enviar arquivo novo. Arquivos órfãos estão fora da limpeza diária (L-14). |
| Denúncias | `reports.reported_id` usa `on delete set null`: excluir a conta solta a denúncia da pessoa. |

## 2. Classificação dos 13 itens

Legenda: **(a)** pode bloquear sem conflito relevante; **(b)** é direito do titular e precisa de exceção ou canal; **(c)** o bloqueio cria risco de segurança ou operacional.

| Item | Classe | Por quê | Caminho mínimo (PROPOSTA) |
| --- | --- | --- | --- |
| `consents_revoke_own` | **(b)** | Revogação de consentimento "a qualquer tempo", "por procedimento gratuito e facilitado" (art. 8º §5º; art. 18 IX). HIPÓTESE: mandar ao suporte sem canal nem prazo não é "facilitado". A revogação também apaga gênero e restrições (dados sensíveis, art. 11) pelos gatilhos. | **Manter a exceção** (não bloquear). É só saída: não cria nada e não afeta ninguém. |
| `dietary_delete_own` | **(c)** | Dado sensível (saúde/religião). Se for bloqueado junto com a revogação, o titular fica sem nenhum caminho para apagar. | Pode bloquear **se** `consents_revoke_own` ficar como exceção: revogar o consentimento de restrições apaga tudo pelo gatilho. Se os dois forem bloqueados, vira (b) e precisa de canal com prazo. |
| `get_my_profile_extras` | (b) leve | Acesso aos próprios dados (art. 18 II). HIPÓTESE: o art. 19 aceita resposta por requisição (formato simplificado ou declaração completa em até 15 dias), então não precisa ser pelo app. | Bloquear e atender pelo **canal**. |
| `get_match_plans` | (b) leve | Idem: são dados do titular (planos, reservas). | Bloquear e atender pelo canal. |
| `get_my_surprises` | (b) leve | Idem. | Bloquear e atender pelo canal. |
| `get_like_quota` | (a) | Contador de uso; não é direito do titular. | Bloquear. |
| `undo_last_pass` | (a) | Função de produto. | Bloquear. |
| `unregister_push_token` | (a) | O servidor já não envia push a contas não ativas (CONFIRMADO). O token guardado é dado mínimo e some em 60 dias. | Bloquear. PROPOSTA opcional: apagar os tokens no servidor quando a conta for suspensa ou banida (minimização). |
| `profile_photos_delete_own` (órfã no Storage) | (a), com ressalva | Só arquivo sem registro. A suspensa não cria órfãos novos. Resíduo: foto órfã fica guardada sem prazo (L-14). | Bloquear. Incluir arquivos órfãos na limpeza diária (M5-12/L-14). |
| `revoke_surprise` | **(c)** | O convidado retira o consentimento para a surpresa (C-2, US-47). Recurso anti-assédio (R-01). Bloqueado, a surpresa continua e o restaurante prepara algo que o convidado não quer. A banida já é recusada hoje; a mudança afeta a **suspensa**. | Canal: o admin já tem `admin_cancel_surprise`. Pedido ao suporte **antes do prazo de 2 h** (OQ-D18-05). Alternativa: exceção só para `revoke_surprise`. |
| `cancel_surprise` | (c) | Afeta o convidado e o restaurante. | Canal: `admin_cancel_surprise` (existe). |
| `cancel_reservation` | **(c)** | O restaurante segura mesa para alguém que não vai. **Não há ferramenta do admin para cancelar reserva** (CONFIRMADO). | PENDENTE M4-09 (já aberta): ferramenta do admin ou cancelamento automático no servidor ao suspender ou banir. Deve existir antes ou junto da M13-C. |
| `withdraw_date_proposal` | (c) | A outra pessoa fica com um convite pendente. Sem ferramenta do admin. | Mesmo caminho da M4-09. |

Resumo: **1 exceção** (`consents_revoke_own`), que também resolve as restrições alimentares. Os outros 12 podem ser bloqueados. As 3 leituras dependem de um canal de suporte com prazo. Reservas e propostas dependem da M4-09. O push já está protegido no servidor.

## 3. Exclusão da conta (art. 18 VI e art. 16)

- **CONFIRMADO:** suspensa e banida (e menor) não se autoexcluem. O único caminho escrito é "pelo suporte", mas **o suporte não existe (L-02) e não há ferramenta do admin para excluir uma conta**. Hoje a conta banida não tem nenhum caminho real para pedir a eliminação.
- **HIPÓTESE (jurídico):** recusar a **autoexclusão** não conflita por si só com a LGPD. O art. 16 permite guardar dados para cumprir obrigação legal e o art. 7º VI e IX permite guardar para exercício regular de direitos e por legítimo interesse (evidência de denúncia, evitar recadastro de quem foi banido). Seria motivo real: hoje a exclusão solta as denúncias da pessoa (`on delete set null`) e libera o e-mail para novo cadastro. **O conflito está em não haver canal nem prazo**: o pedido precisa ser recebido, respondido e cumprido no que não for coberto por retenção justificada.
- **PROPOSTA:** pedido pelo suporte com prazo (15 dias, alinhado ao art. 19 II, a validar). O admin executa uma exclusão que apaga o perfil e os dados de uso como a autoexclusão faz, mas guarda **só** as evidências de denúncia (já sob L-10) e um identificador mínimo contra recadastro (ex.: hash do e-mail), com prazo definido pelo jurídico. Requer uma RPC ou Edge Function de admin nova (escopo novo, PENDENTE de aprovação) e o canal L-02.
- **Suspensa:** a suspensão é temporária, enquanto uma denúncia é analisada. PROPOSTA: mesmo canal. O pedido fica registrado e é cumprido ao encerrar a análise, dentro do prazo.

## 4. Riscos registrados

| ID | Risco | Controle | Estado |
| --- | --- | --- | --- |
| R-D39-1 | Titular suspenso ou banido não consegue revogar consentimento nem apagar dado sensível | Exceção em `consents_revoke_own` (+ gatilhos de eliminação) | PROPOSTA |
| R-D39-2 | Direitos de acesso, portabilidade e eliminação sem canal e sem prazo | Canal L-02 + prazo L-27 + ferramenta do admin para exportar e excluir | PENDENTE (dono/jurídico) |
| R-D39-3 | Reserva e convite órfãos de conta bloqueada | M4-09: ferramenta do admin ou cancelamento automático | PENDENTE |
| R-D39-4 | Surpresa indesejada de convidado suspenso | `admin_cancel_surprise` pelo suporte antes do prazo de 2 h | PROPOSTA |
| R-D39-5 | Push para conta não ativa | `push_ineligible` no enfileiramento e no envio | CONFIRMADO (controle existe) |
| R-D39-6 | Token e foto órfã guardados além do necessário | Limpeza de 60 dias (token); órfãs na limpeza diária | PROPOSTA (L-14) |

## 5. O que muda na M13-C se as propostas forem aceitas

1. Não alterar `consents_revoke_own`. Escrever um pgTAP que prova que a suspensa e a banida **ainda** revogam e que a revogação apaga gênero e restrições.
2. Bloquear os outros 9 RPCs e as 2 políticas, com pgTAP para cada um (D39-01).
3. Expor no app, na tela `blocked`, só "Revogar autorizações" (o item de "Privacidade e dados") ou deixar só pela API e pelo canal: decisão de produto (PENDENTE). Sem isso, a exceção existe no banco mas a pessoa não a encontra.
4. Atualizar a política §7/§8 e os termos: o que a conta suspensa ou banida ainda pode fazer e como pede acesso e exclusão.
