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
| M4-05 | PROPOSTA | Pedido confirmado/pendente cujo horário já passou não bloqueia um novo plano; participante não cancela nem o operador decide depois do horário. No painel, pendentes ainda futuros vêm primeiro (mais próximos antes); pendentes vencidos continuam com status `pending`, mas vão para baixo junto com os demais (data desc). |
| M4-06 | OPEN QUESTION | Horário que vira a meia-noite (ex.: 18:00–01:00) não é suportado; hoje a faixa termina no mesmo dia (até 24:00). |
| M4-07 | PROPOSTA (QA P2-2) | Operador usa conta dedicada: `admin_link_operator` recusa com `account_in_use` conta comum já usada (onboarding concluído/ativa, match ou curtida). Funções de usuário recusam ou devolvem vazio para quem não é `platform_role = user`. OPEN QUESTION: ao desvincular, a conta continua `restaurant_operator`. |
| M4-08 | OPEN QUESTION | Operador editar o próprio horário de funcionamento (hoje só admin). |
| M4-09 | OPEN QUESTION | Suspensão de conta pelo admin não cancela reservas automaticamente (o match não muda de status). |
| M4-10 | PROPOSTA (QA P2-1) | Desativar restaurante cancela propostas pendentes e pedidos futuros pendentes/confirmados (ator `sistema`); o aceite confere de novo restaurante ativo e horário válido. |
| M4-11 | OPEN QUESTION (QA PR #11, Marco 5) | As RPCs do operador aceitam admin, mas o painel leva `admin` só para a área de administração (`panelAreaFor`); hoje o admin não abre a área do restaurante. Decidir no Marco 5 se o admin terá acesso (ex.: alternar para a visão de um restaurante, com auditoria) ou se fica só no backend. Sem mudança de código no M4. |

## P3 — Endurecimento do banco (PR #15, 2026-12-11)
| Item | Estado | Descrição |
|---|---|---|
| P3-01 | PENDENTE DE APROVAÇÃO (merge do PR #15) | O evento `encontro_proposto` passa a se chamar `proposta_encontro`, alinhado ao nome da US-33 no backlog. A migration `20261211050000_p3_hardening.sql` também roda `UPDATE public.events SET name = 'proposta_encontro' WHERE name = 'encontro_proposto'`, para que a série histórica fique com um nome só. Motivo: hoje nada lê esse evento (sem painel D30/funil, consultas ou código do app/painel que use o nome antigo), e o piloto ainda não começou. Por isso o rename não quebra nenhum consumidor. Só o rótulo muda; nenhum dado pessoal está envolvido. |
| P3-02 | PENDENTE DE APROVAÇÃO (merge do PR #15) | Foi revogado o EXECUTE de `public`, `anon` e `authenticated` nas funções de gatilho do M4 `private.validate_reservation_transition()` e `private.touch_proposal()`, que tinham o EXECUTE padrão para PUBLIC. O gatilho não checa EXECUTE ao disparar, então o comportamento não muda (defesa em profundidade, GK9-2). Falta conferir o EXECUTE de `service_role` no Supabase real (ver backlog). |
| P3-03 | PROPOSTA — PO confirmar | `reserva_confirmada` (US-33) é gravado **uma vez por reserva**, quando o operador confirma em `decide_reservation`, e atribuído ao `pseudo_id` de **quem propôs** o encontro. Nunca usa o id do operador, do restaurante ou do pedido, e não leva props. Se a conta de quem propôs não existe mais, o evento não é gravado. Alternativa em aberto: um evento por participante, para o funil por pessoa. |
