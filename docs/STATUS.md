# Status da Operação

**Estado (2026-12-11):**
| Marco | Estado |
|---|---|
| M0 Descoberta | Concluído e aprovado (D-09) |
| M1 Arquitetura | Concluído e aprovado (D-05, D-09) |
| M2 Fundação | Código mergeado (PR #2); **gate aberto** — falta evidência em emulador e celular |
| M3 MVP do usuário | Código mergeado (PRs #3, #4, #5, todos com QA e Gatekeeper `APPROVED` e CI verde); **gate aberto** — falta evidência em aparelho; reservas propostas para o M4 (D-11, pendente) |

## Decisões confirmadas
- D-01 somente Android; painel web para restaurante/admin
- D-02 seguir sem o roadmap de validação; beta fechado valida
- D-03 GitHub sem aprovação obrigatória; QA/Gatekeeper via relatórios no PR
- D-04 Pitch v3.0 vigente
- D-05 stack aprovada: Expo + React Native + TS, Supabase, painel React + Vite
- D-06 licença: todos os direitos reservados
- D-07 conta Google Play criada pelo usuário só para publicar
- D-09 aprovação do M0/M1; D-10 merges e desenvolvimento contínuo autorizados (gastos, contas externas e publicação ainda exigem aprovação)

## Decisões para o usuário confirmar
- **D-11** (pendente): pedido de reserva (US-19 a US-24) vai para o Marco 4, junto com o painel do restaurante.
- **D-08** (ADOTADO pelo Orquestrador): ao excluir a conta, o match e a conversa somem também para o outro participante (exclusão completa). Substituiu "mostrar conta removida" no US-04.

## Entregue no M3
| PR | Conteúdo |
|---|---|
| #3 | Consentimentos, onboarding gastronômico em 5 passos, fotos sem EXIF, restrições com consentimento, favoritos, disponibilidade, eventos pseudonimizados |
| #4 | Descoberta com score explicável (paridade servidor × app), curtir/passar/desfazer, match, restaurantes sugeridos, bloqueio, denúncia, localização aproximada com proteção contra trilateração |
| #5 | Chat em tempo real, quebra-gelo por regra, evidência de denúncia, exclusão de conta (Edge Function) |

Testes: 174 pgTAP (Postgres do Supabase no CI) · 26 Jest no app · 16 no shared · 6 no painel.

## Pendências
- **Usuário:** rodar o app no emulador e no celular (`docs/DEVELOPMENT.md`) — evidência dos gates M2/M3
- **Usuário:** confirmar a D-08
- **Usuário (aprovação/conta externa):** Firebase para notificações push (US-14), quando quiser
- **Jurídico antes do beta:** OQ-11, OQ-16, OQ-17, OQ-18, termos e política de privacidade (textos atuais são provisórios)
- Backlog técnico P3 em `docs/PRODUCT/BACKLOG-MVP.md`

## Marco 4 — app (em andamento)
- Branch `feat/m4-reservations-app`: tela "Planejar encontro" (restaurante sugerido → dia → horário → proposta), aceitar/recusar/retirar, status do pedido no restaurante (pendente/confirmado/recusado com motivo), cancelar reserva com confirmação, dicas de encontro seguro na confirmação (US-19, US-20, US-21 status, US-22, US-24). Atualiza ao focar e ao puxar (sem push, pendente de aprovação). Aguarda QA e Gatekeeper.
- Branch `feat/m4-restaurant-panel`: área do restaurante no painel web (US-21, US-23, US-29) — seletor de restaurante, filtros por status, Confirmar/Recusar com motivo (≤ 200), histórico por pedido, pendente vencido marcado "horário passou", atualização manual e a cada 30 s com a aba visível; só campos do contrato. QA PASS; correções P3 do QA (foco preso no diálogo, erro da recusa dentro do diálogo, falha de atualização mantém a lista) — 36 testes no painel. OPEN QUESTION M4-11 (admin na área do restaurante) fica para o Marco 5. Aguarda Gatekeeper. Admin segue para o Marco 5.
- Notas do Gatekeeper do PR #9 (GK9-1..4) registradas no backlog P3.

## Próximo passo
Marco 4 — painel web do restaurante: pedido de reserva a partir do match (US-19 a US-24) e confirmação/recusa pelo operador (US-29 a US-32).
