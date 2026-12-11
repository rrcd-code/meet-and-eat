# Registro de decisões arquiteturais (ADR index)

ADR-000 a ADR-010 aprovados pelo usuário em 2026-12-11 (detalhes em `ADR/`).

| ID | Tema | Estado |
|---|---|---|
| ADR-000 | Plataforma inicial: somente Android | **Aprovado (D-01)** |
| ADR-001 | React Native/Expo vs Kotlin nativo vs alternativas | **Aprovado** |
| ADR-002 | Monorepo vs repositórios separados | **Aprovado** |
| ADR-003 | Backend e arquitetura de API | **Aprovado** |
| ADR-004 | PostgreSQL e isolamento multi-tenant | **Aprovado** |
| ADR-005 | Autenticação, RBAC e gestão de sessão | **Aprovado** |
| ADR-006 | Chat e notificações | **Aprovado** |
| ADR-007 | Mapas, geolocalização e privacidade | **Aprovado** |
| ADR-008 | Upload e armazenamento de imagens | **Aprovado** |
| ADR-009 | Analytics, logs e observabilidade | **Aprovado** |
| ADR-010 | Painel web restaurante/admin | **Aprovado** |

## M4 — Encontro e pedido de reserva (backend, 2026-12-11)
| Item | Estado | Descrição |
|---|---|---|
| M4-01 | PROPOSTA | O primeiro nome enviado ao restaurante é o de **quem propôs** o encontro, capturado quando o pedido é criado. |
| M4-02 | PROPOSTA | Antecedência mínima de **1 h** e horizonte de **30 dias** para propor; slots de 30 min, início até 30 min antes de fechar. |
| M4-03 | PROPOSTA | Número de pessoas fixo em **2** (`party_size = 2`, sem escolha no app). |
| M4-04 | PROPOSTA | Desfazer match, bloqueio e exclusão de conta cancelam automaticamente propostas pendentes e pedidos pendentes/confirmados (gatilho em `matches`, ator `sistema`). Se quem propôs excluiu a conta, o restaurante passa a ver `Cliente` em vez do nome. |
| M4-05 | PROPOSTA | Pedido confirmado/pendente cujo horário já passou não bloqueia um novo plano; participante não cancela nem o operador decide depois do horário. |
| M4-06 | OPEN QUESTION | Horário que vira a meia-noite (ex.: 18:00–01:00) não é suportado; hoje a faixa termina no mesmo dia (até 24:00). |
| M4-07 | OPEN QUESTION | Ao desvincular, a conta continua `restaurant_operator` (não volta para a descoberta). Vincular uma conta comum que já tem matches a tira da descoberta; recomenda-se conta dedicada para o operador. |
| M4-08 | OPEN QUESTION | Operador editar o próprio horário de funcionamento (hoje só admin). |
| M4-09 | OPEN QUESTION | Suspensão de conta pelo admin não cancela reservas automaticamente (o match não muda de status). |
