# Modelo de domínio (MVP) — PROPOSTO

```mermaid
erDiagram
  PROFILES ||--o| FOOD_PROFILES : tem
  PROFILES ||--o{ AVAILABILITY : informa
  PROFILES ||--o{ FAVORITE_RESTAURANTS : escolhe
  PROFILES ||--o{ INTERACTIONS : faz
  PROFILES ||--o{ MATCHES : participa
  MATCHES ||--o{ MESSAGES : contem
  MATCHES ||--o{ DATE_PROPOSALS : gera
  DATE_PROPOSALS ||--o| RESERVATION_REQUESTS : vira
  RESTAURANTS ||--o{ RESERVATION_REQUESTS : recebe
  RESTAURANTS ||--o{ RESTAURANT_MEMBERS : tem
  RESTAURANTS ||--o{ RESTAURANT_HOURS : abre
  RESERVATION_REQUESTS ||--o{ RESERVATION_STATUS_HISTORY : registra
  PROFILES ||--o{ BLOCKS : aplica
  PROFILES ||--o{ REPORTS : abre
  PROFILES ||--o{ CONSENTS : concede
```

| Entidade | Campos principais | Observações |
|---|---|---|
| profiles (pública) | id (= auth user), display_name, bio, platform_role, status (active/suspended/underage/deleted), last_active_at | sem nenhum dado sensível |
| profile_private | profile_id, neighborhood, birth_date (imutável pelo usuário), gender, seeking[], geo_rounded (PostGIS), radius_km | RLS: só o dono; lida por funções `security definer` |
| profile_photos | profile_id, path, position | bucket privado |
| food_profiles | profile_id, cuisines[], outing_styles[], price_range, relationship_intent | não sensível |
| dietary_private | profile_id, restrictions[] | sensível; RLS só o dono; usado só para filtrar restaurantes |
| availability | profile_id, weekday, period (manhã/tarde/noite) | |
| favorite_restaurants | profile_id, restaurant_id | máx. 5 |
| interactions | actor_id, target_id, type (like/pass), created_at | UNIQUE(actor_id, target_id) |
| matches | id, user_a, user_b (a<b), status (active/unmatched/blocked), created_at | UNIQUE(user_a, user_b); criado em transação |
| messages | match_id, sender_id, body, created_at | só participantes (RLS); ao abrir denúncia, as mensagens do match são copiadas para `report_evidence` |
| report_evidence | report_id, snapshot (mensagens), created_at | só admin; mantido até a denúncia ser encerrada + prazo do jurídico |
| blocks | blocker_id, blocked_id | aplicado em toda consulta |
| reports | reporter_id, reported_id, context (card/chat/date), category, description, status, handled_by | |
| restaurants | id, name, address, neighborhood, lat/lng, cuisines[], price_range, dietary_options[], status | cadastrados pelo admin; horário em `restaurant_hours` |
| restaurant_hours | restaurant_id, weekday (0 = domingo … 6, horário de Recife), opens, closes | admin gerencia; autenticados leem só de restaurante ativo; múltiplos de 30 min, sem sobreposição, sem virar a meia-noite |
| restaurant_members | restaurant_id, user_id, role (`operator`; futuros owner/manager/staff), created_by, created_at | criado/removido só por `admin_link_operator`/`admin_unlink_operator` (auditados); a pessoa lê só os próprios vínculos |
| date_proposals | id, match_id, proposer_id, restaurant_id, starts_at, party_size (= 2), status (`pending, accepted, declined, withdrawn, expired, cancelled`), created_at, updated_at | sem leitura direta; no máximo 1 pendente por match (índice único parcial) |
| reservation_requests | id, proposal_id, match_id, proposer_id (nunca devolvido ao restaurante; `on delete set null` apaga o nome no mesmo comando), restaurant_id, starts_at, party_size (= 2), contact_first_name, status (`pending, confirmed, declined, cancelled`), decline_reason (≤ 200, só na recusa), decided_by, decided_at, created_at, updated_at | sem leitura direta; o restaurante só vê pelas RPCs (primeiro nome, pessoas, data/hora, status, motivo). `match_id`/`proposal_id` viram null se o match for apagado (exclusão no Auth) |
| reservation_status_history | request_id, from_status, to_status, actor_kind (`cliente, restaurante, sistema`), actor_id, at | sem leitura direta; `get_request_history` devolve o nome do operador, `cliente` ou `sistema` |
| consents | profile_id, type, version, granted_at, revoked_at | |
| audit_log | actor_id, action, entity, entity_id, at, metadata | ações de admin e críticas |
| events | name, at, user_pseudo_id (hash com sal secreto), props (sem PII) | métricas do beta; permite coorte D30 |
| app_config | key, value | pesos do score |

Status da reserva (MVP): `pending → confirmed | declined | cancelled`; `confirmed → cancelled` (gatilho recusa outras transições). PROPOSTA: `confirmed → completed | no_show`, marcados pelo operador após o horário (fora do M4).

## Encontro e reserva (Marco 4, migração `20261211040000_reservations.sql`)
Todas as RPCs são `security definer`, `search_path = ''`, executáveis só por `authenticated`. Erros de negócio: `errcode P0001` com o código na mensagem.

| RPC | Quem | Regras |
|---|---|---|
| `get_restaurant_slots(restaurant, date)` | autenticado | slots de 30 min do dia (horário de Recife), início até 30 min antes de fechar, ≥ agora + 1 h, ≤ 30 dias, restaurante ativo |
| `propose_date(match, restaurant, starts_at)` | participante de match ativo (2 perfis ativos, `platform_role = user`, sem bloqueio) | `match_unavailable`, `restaurant_unavailable`, `past_date`, `too_far`, `outside_hours`, `open_plan_exists`; trava o match (`FOR UPDATE`) |
| `respond_date_proposal(proposal, accept)` | só quem não propôs | aceitar confere de novo restaurante ativo (`restaurant_unavailable`) e horário válido (`proposal_unavailable`) e cria o pedido `pending` com o primeiro nome de quem propôs; `proposal_unavailable`, `match_unavailable` |
| `withdraw_date_proposal(proposal)` | só quem propôs, enquanto pendente | `proposal_unavailable` |
| `cancel_reservation(request)` | participante, de `pending`/`confirmed`, antes do horário | `reservation_unavailable` |
| `get_match_plans(match)` | participante | até 10, mais recentes primeiro |
| `get_operator_restaurants()` | operador ativo vinculado / admin (todos) | |
| `get_restaurant_requests(restaurant, status?)` | operador do restaurante / admin | só as 8 colunas do US-23; pendentes futuros primeiro, depois o resto (inclusive pendentes vencidos) por data desc; até 200; `not_allowed` |
| `decide_reservation(request, confirm, reason?)` | operador do restaurante / admin | só de `pending` e antes do horário; motivo (≤ 200) só na recusa, ignorado na confirmação; `FOR UPDATE` (uma decisão vence, a outra recebe `reservation_unavailable`); auditado |
| `get_request_history(request)` | operador do restaurante / admin | `not_allowed` |
| `admin_link_operator(email, restaurant)` / `admin_unlink_operator(user, restaurant)` | admin | auditados (`operator_linked`/`operator_unlinked`); `not_allowed`, `user_not_found`, `restaurant_unavailable`, `account_in_use` (conta comum já usada) |

Cancelamento automático: um gatilho em `matches` (status saindo de `active`, ou linha apagada) cancela propostas pendentes e pedidos `pending/confirmed` do match com ator `sistema`. Isso cobre `unmatch`, `block_user`, `prepare_account_deletion` e a remoção do usuário no Auth. Se quem propôs excluiu a conta (status `deleted`, mesmo com o match já encerrado) ou foi removido do Auth, o nome no pedido vira `Cliente`. Na remoção do Auth, um gatilho `BEFORE DELETE` em `profiles` cancela os planos e apaga o nome antes de qualquer cascata, então o resultado não depende da ordem dos gatilhos RI (QA P2-3). Desativar o restaurante (gatilho em `restaurants`) cancela as propostas pendentes e os pedidos futuros pendentes/confirmados dele. Proposta pendente já vencida é gravada como `expired`, não `cancelled`.

Só contas `platform_role = 'user'` usam as funções de usuário (match, chat, fotos, descoberta, encontro); operador e admin recebem erro ou lista vazia.

Proposta vencida: uma proposta pendente com horário a menos de 1 h aparece como `expired` em `get_match_plans`, não pode ser respondida e é marcada `expired` na próxima `propose_date` do match (o erro de `respond_date_proposal` desfaz a transação, então a marcação não pode ser feita ali).

## Acesso à descoberta (correção F-01)
A RLS filtra linhas, não colunas. Por isso nenhum cliente lê `profiles` de outra pessoa diretamente para a descoberta: o app chama a função `get_discovery_feed()` (`security definer`), que devolve só `id, display_name, idade, bio, distância arredondada, fotos assinadas, score, 3 motivos`. Dados sensíveis ficam em `profile_private` e `dietary_private`, legíveis só pelo dono.
Elegibilidade na descoberta: `platform_role = 'user'`, `status = 'active'`, 18+, reciprocidade de gênero (o gênero de A está em `seeking` de B e vice-versa), dentro do raio, não bloqueado, ativo nos últimos 30 dias.
Gêneros: mulher, homem, não binário. "Quero conhecer" (múltipla escolha): mulheres, homens, pessoas não binárias.
