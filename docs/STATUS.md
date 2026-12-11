# Status da Operação

**Estado (2026-12-11):**
| Marco | Estado |
|---|---|
| M0 Descoberta | Concluído e aprovado (D-09) |
| M1 Arquitetura | Concluído e aprovado (D-05, D-09) |
| M2 Fundação | Código mergeado (PR #2); **gate aberto** — falta evidência em emulador e celular |
| M3 MVP do usuário | Código mergeado (PRs #3, #4, #5, #7, #8); **gate aberto** — teste em aparelho iniciado pelo usuário em 2026-12-11 (achou e corrigimos o e-mail sem código, PR #7, e o erro ao salvar o passo 2, PR #8); falta concluir a jornada |
| M4 Painel de restaurantes | Código mergeado (PRs #9 banco, #10 app, #11 painel web; todos com QA e Gatekeeper `APPROVED` e CI verde); **gate aberto** — falta evidência em aparelho e no navegador |

## Decisões confirmadas
- D-01 somente Android; painel web para restaurante/admin
- D-02 seguir sem o roadmap de validação; beta fechado valida
- D-03 GitHub sem aprovação obrigatória; QA/Gatekeeper via relatórios no PR
- D-04 Pitch v3.0 vigente
- D-05 stack aprovada: Expo + React Native + TS, Supabase, painel React + Vite
- D-06 licença: todos os direitos reservados
- D-07 conta Google Play criada pelo usuário só para publicar
- D-09 aprovação do M0/M1; D-10 merges e desenvolvimento contínuo autorizados (gastos, contas externas e publicação ainda exigem aprovação)

- D-11 pedido de reserva (US-19 a US-24) no Marco 4 — CONFIRMADO pelo usuário ("pode continuar o desenvolvimento", 2026-12-11 11:17, após o próximo passo ser apresentado como M4)

## Decisões para o usuário confirmar
- **D-08** (ADOTADO pelo Orquestrador): ao excluir a conta, o match e a conversa somem também para o outro participante (exclusão completa). Substituiu "mostrar conta removida" no US-04.

## Entregue no M3
| PR | Conteúdo |
|---|---|
| #3 | Consentimentos, onboarding gastronômico em 5 passos, fotos sem EXIF, restrições com consentimento, favoritos, disponibilidade, eventos pseudonimizados |
| #4 | Descoberta com score explicável (paridade servidor × app), curtir/passar/desfazer, match, restaurantes sugeridos, bloqueio, denúncia, localização aproximada com proteção contra trilateração |
| #5 | Chat em tempo real, quebra-gelo por regra, evidência de denúncia, exclusão de conta (Edge Function) |

## Entregue no M4
| PR | Conteúdo |
|---|---|
| #9 | Horários dos restaurantes, proposta de encontro, pedido de reserva, decisão do restaurante com histórico, cancelamento automático (unmatch, bloqueio, exclusão, restaurante desativado), operador vinculado a restaurante, minimização de dados (US-23) |
| #10 | App: planejar encontro (restaurante sugerido → dia → horário), aceitar/recusar/retirar, status da reserva, cancelar, dicas de encontro seguro e Denunciar na confirmação |
| #11 | Painel web do operador: filtros por status, confirmar/recusar com motivo, histórico, atualização a cada 30 s |

Testes: 319 pgTAP · 74 Jest no app · 16 no shared · 36 no painel.

Notificações: sem push (US-14 depende de Firebase, aguardando aprovação); o status aparece ao abrir a tela.

## Pendências
- **Usuário:** rodar o app no emulador e no celular (`docs/DEVELOPMENT.md`) — evidência dos gates M2/M3
- **Usuário:** confirmar a D-08
- **PO/usuário:** GK9-4 (operador sem checagem de idade), GK11-1 (histórico mostra o nome do operador), OPEN QUESTION M4-11 (admin no painel do restaurante)
- **Usuário (aprovação/conta externa):** Firebase para notificações push (US-14), quando quiser
- **Jurídico antes do beta:** OQ-11, OQ-16, OQ-17, OQ-18, termos e política de privacidade (textos atuais são provisórios)
- Backlog técnico P3 em `docs/PRODUCT/BACKLOG-MVP.md`

## Marco 4 — app (em andamento)
- Branch `feat/m4-reservations-app`: tela "Planejar encontro" (restaurante sugerido → dia → horário → proposta), aceitar/recusar/retirar, status do pedido no restaurante (pendente/confirmado/recusado com motivo), cancelar reserva com confirmação, dicas de encontro seguro na confirmação (US-19, US-20, US-21 status, US-22, US-24). Atualiza ao focar e ao puxar (sem push, pendente de aprovação). Aguarda QA e Gatekeeper.
- Branch `feat/m4-restaurant-panel`: área do restaurante no painel web (US-21, US-23, US-29) — seletor de restaurante, filtros por status, Confirmar/Recusar com motivo (≤ 200), histórico por pedido, pendente vencido marcado "horário passou", atualização manual e a cada 30 s com a aba visível; só campos do contrato. QA PASS; correções P3 do QA (foco preso no diálogo, erro da recusa dentro do diálogo, falha de atualização mantém a lista) — 36 testes no painel. OPEN QUESTION M4-11 (admin na área do restaurante) fica para o Marco 5. Aguarda Gatekeeper. Admin segue para o Marco 5.
- Notas do Gatekeeper do PR #9 (GK9-1..4) registradas no backlog P3.

## Próximo passo
Fechar os gates M2–M4 com evidência em aparelho/navegador. Depois, Marco 5 — administração e confiança (admin web, moderação, auditoria, retenção LGPD), mediante aprovação.
