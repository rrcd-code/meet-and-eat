# Status da Operação

**Estado (2026-12-17):**

| Marco                        | Estado                                                                                                                                                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Descoberta                | Concluído e aprovado (D-09)                                                                                                                                                                                                      |
| M1 Arquitetura               | Concluído e aprovado (D-05, D-09)                                                                                                                                                                                                |
| M2 Fundação                  | Código mergeado (PR #2); **gate aberto** — falta evidência em emulador e celular                                                                                                                                                 |
| M3 MVP do usuário            | Código mergeado (PRs #3, #4, #5, #7, #8); **gate aberto** — teste em aparelho iniciado pelo usuário em 2026-12-11 (achou e corrigimos o e-mail sem código, PR #7, e o erro ao salvar o passo 2, PR #8); falta concluir a jornada |
| M4 Painel de restaurantes    | Código mergeado (PRs #9 banco, #10 app, #11 painel web; todos com QA e Gatekeeper `APPROVED` e CI verde); **gate aberto** — falta evidência em aparelho e no navegador                                                           |
| M5 Administração e confiança | Aprovado (D-12). Banco + Edge Function `invite-operator` mergeados (PR #17). Painel admin web em PR (`feat/m5-admin-panel`); página pública de exclusão de conta (US-34) em PR (`feat/m5-account-deletion-page`); ambos aguardando QA, Gatekeeper e autorização de merge |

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
- Backlog técnico P3 em `docs/PRODUCT/BACKLOG-MVP.md`
- PR US-34 (`feat/m5-account-deletion-page`): página `/excluir-conta` no painel, sem login — aguardando QA, Gatekeeper e autorização de merge. Publicar na internet é do M6 (hospedagem a aprovar); no deploy, incluir a origem pública da página em `ALLOWED_ORIGINS` da `delete-account`.
- OPEN QUESTION (US-34): canal de suporte para pedidos de exclusão de contas de menor/suspensas/banidas — a página diz "fale com o suporte", mas não há e-mail/canal definido; a Google Play pede um contato.
- OPEN QUESTION (US-34): `prepare_account_deletion` não recusa contas de operador nem de admin (a página só avisa que o acesso ao painel será perdido); decidir se o último admin pode se autoexcluir.
- PR #16 (endurecimento P3 do front, sem funcionalidade nova): retomada do onboarding preenchida (US-10 parcial), GK10-1..4, GK-8, GK11-2/3 — aguardando QA, Gatekeeper e autorização de merge
- PR de CI `fix/ci-mobile-jest-timeouts` (GK10-1 reaberto no PR #18): testes do mobile estáveis no CI sem timeouts maiores — aguardando QA, Gatekeeper e autorização de merge

## Próximo passo

Marco 5: QA e Gatekeeper do PR do painel admin (`feat/m5-admin-panel`: denúncias, restaurantes e horários, operadores, fotos, métricas, painel do restaurante para o admin; admin local `admin@exemplo.com` no seed), depois QA e Gatekeeper da página de exclusão de conta (US-34, `feat/m5-account-deletion-page`). Em paralelo, fechar os gates M2–M4 com evidência em aparelho/navegador.
