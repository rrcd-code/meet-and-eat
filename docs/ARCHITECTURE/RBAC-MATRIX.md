# Matriz RBAC (MVP) — PROPOSTO

| Recurso / ação | user | restaurant_operator | admin |
|---|---|---|---|
| Ver/editar o próprio perfil | ✔ | ✔ (conta própria) | ✔ |
| Ver perfil de outro na descoberta (campos públicos) | ✔ (se elegível e não bloqueado) | ✘ | ✔ (só em denúncia, auditado) |
| Ver restrições alimentares / gênero / data de nascimento / localização de outro | ✘ | ✘ | ✘ |
| Curtir, passar, bloquear, denunciar | ✔ | ✘ | ✘ |
| Ler/enviar mensagens | ✔ só nos próprios matches | ✘ | ✔ só a cópia em `report_evidence`, auditado |
| Propor encontro / cancelar | ✔ nos próprios matches | ✘ | ✘ |
| Ver pedidos de reserva | ✔ os próprios | ✔ só do restaurante vinculado | ✔ |
| Confirmar/recusar pedido | ✘ | ✔ só do restaurante vinculado | ✔ |
| Cadastrar/ativar/desativar/editar restaurante | ✘ | ✘ (OPEN QUESTION: operador editar horários no M4) | ✔ |
| Criar operador de restaurante | ✘ | ✘ | ✔ |
| Tratar denúncias, suspender/banir | ✘ | ✘ | ✔ |
| Ler audit_log | ✘ | ✘ | ✔ |
| Alterar pesos do score | ✘ | ✘ | ✔ |
| Aparecer na descoberta | ✔ | ✘ | ✘ |
| Corrigir data de nascimento de um usuário | ✘ | ✘ | ✔ exceção: só a pedido do titular, com motivo e auditoria |

Exceção (G-04, M2): o admin lê os campos operacionais de `profiles` (nome, bio, papel, status), que não têm dado sensível, para moderação e gestão; leitura auditada entra no Marco 5.

Toda célula ✘ deve ter teste automatizado negativo no CI, incluindo teste por coluna: nenhuma chamada de outro usuário retorna gênero, `seeking`, data de nascimento, coordenadas ou restrições.
