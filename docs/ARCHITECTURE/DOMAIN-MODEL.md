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
| restaurants | id, name, address, neighborhood, geo, cuisines[], price_range, dietary_options[], opening_hours, status | cadastrados pelo admin |
| restaurant_members | user_id, restaurant_id, role (operator; futuros owner/manager/staff) | |
| date_proposals | match_id, proposer_id, restaurant_id, starts_at, party_size (2), status | |
| reservation_requests | id, proposal_id, restaurant_id, starts_at, party_size, contact_first_name, status, decline_reason (opcional) | única visão do restaurante |
| reservation_status_history | request_id, from_status, to_status, actor_id, at | auditoria |
| consents | profile_id, type, version, granted_at, revoked_at | |
| audit_log | actor_id, action, entity, entity_id, at, metadata | ações de admin e críticas |
| events | name, at, user_pseudo_id (hash com sal secreto), props (sem PII) | métricas do beta; permite coorte D30 |
| app_config | key, value | pesos do score |

Status da reserva (MVP): `pending → confirmed | declined | cancelled`; `confirmed → cancelled`. PROPOSTA: `confirmed → completed | no_show`, marcados pelo operador após o horário. Demais estados do módulo multiperfil entram no Marco 4.

## Acesso à descoberta (correção F-01)
A RLS filtra linhas, não colunas. Por isso nenhum cliente lê `profiles` de outra pessoa diretamente para a descoberta: o app chama a função `get_discovery_feed()` (`security definer`), que devolve só `id, display_name, idade, bio, distância arredondada, fotos assinadas, score, 3 motivos`. Dados sensíveis ficam em `profile_private` e `dietary_private`, legíveis só pelo dono.
Elegibilidade na descoberta: `platform_role = 'user'`, `status = 'active'`, 18+, reciprocidade de gênero (o gênero de A está em `seeking` de B e vice-versa), dentro do raio, não bloqueado, ativo nos últimos 30 dias.
Gêneros: mulher, homem, não binário. "Quero conhecer" (múltipla escolha): mulheres, homens, pessoas não binárias.
