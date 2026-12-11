# Matriz RBAC (MVP) — PROPOSTO

| Recurso / ação | user | restaurant_operator | admin |
|---|---|---|---|
| Ver/editar o próprio perfil | ✔ | ✔ (conta própria) | ✔ |
| Ver perfil de outro na descoberta (campos públicos) | ✔ (se elegível e não bloqueado) | ✘ | ✔ (só em denúncia, auditado) |
| Ver restrições alimentares / gênero / data de nascimento / localização de outro | ✘ | ✘ | ✘ |
| Curtir, passar, bloquear, denunciar | ✔ | ✘ | ✘ |
| Ler/enviar mensagens | ✔ só nos próprios matches | ✘ | ✔ só a cópia em `report_evidence`, auditado |
| Propor encontro / cancelar | ✔ nos próprios matches | ✘ | ✘ |
| Ver pedidos de reserva | ✔ os próprios (`get_match_plans`) | ✔ só do restaurante vinculado (`get_restaurant_requests`: primeiro nome, pessoas, data/hora, status, motivo) | ✔ |
| Confirmar/recusar pedido | ✘ | ✔ só do restaurante vinculado (`decide_reservation`, auditado) | ✔ |
| Ver histórico do pedido | ✘ | ✔ só do restaurante vinculado (`get_request_history`) | ✔ |
| Ler tabelas de encontro/reserva diretamente | ✘ | ✘ | ✘ (só pelas RPCs) |
| Ler profiles/profile_private/food_profiles/dietary_private/fotos/mensagens/matches de usuários | ✘ (salvo regras da descoberta/match) | ✘ (testado em `05_reservations`) | conforme exceções abaixo |
| Ver horário de funcionamento | ✔ restaurantes ativos | ✔ restaurantes ativos | ✔ todos |
| Cadastrar/ativar/desativar/editar restaurante e horários | ✘ | ✘ (OPEN QUESTION: operador editar horários) | ✔ |
| Criar/remover vínculo de operador | ✘ | ✘ | ✔ (`admin_link_operator`/`admin_unlink_operator`, auditados) |
| Tratar denúncias, suspender/banir | ✘ | ✘ | ✔ |
| Ler audit_log | ✘ | ✘ | ✔ |
| Alterar pesos do score | ✘ | ✘ | ✔ |
| Aparecer na descoberta | ✔ | ✘ | ✘ |
| Corrigir data de nascimento de um usuário | ✘ | ✘ | ✔ exceção: só a pedido do titular, com motivo e auditoria |

Exceção (G-04, M2): o admin lê os campos operacionais de `profiles` (nome, bio, papel, status), que não têm dado sensível, para moderação e gestão; leitura auditada entra no Marco 5.

Toda célula ✘ deve ter teste automatizado negativo no CI, incluindo teste por coluna: nenhuma chamada de outro usuário retorna gênero, `seeking`, data de nascimento, coordenadas ou restrições.
