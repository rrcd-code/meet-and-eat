# Inventário de dados pessoais e ameaças (LGPD)

Documento técnico, não parecer jurídico. Revisão jurídica externa obrigatória antes do beta (OQ-09).

## Inventário
| Dado | Titular | Finalidade | Base legal proposta | Sensível? | Quem vê | Retenção proposta |
|---|---|---|---|---|---|---|
| E-mail / telefone / login social | Usuário | Conta e acesso | Execução de contrato (art. 7º V) | Não | Sistema, admin | Até exclusão da conta |
| Data de nascimento (18+) | Usuário | Confirmar maioridade; mostrar idade | Contrato + obrigação de proteger menores | Não | Outros usuários veem só a idade | Até exclusão |
| Nome de exibição, fotos, bio | Usuário | Perfil público no app | Contrato | Não | Usuários do app | Até exclusão |
| Gênero e "quero conhecer" | Usuário | Descoberta | **Consentimento específico** (art. 11 I) — ver OQ-11 | **Sim** (vida sexual/orientação) | Só o sistema; nem admin, nem restaurante, nem rótulo público | Até exclusão |
| Gostos culinários, estilo de saída, faixa de preço, intenção | Usuário | Compatibilidade | Contrato | Não | Usuários veem só os motivos do score | Até exclusão |
| Restrições alimentares (vegano, halal, alergias) | Usuário | Filtrar restaurantes | **Consentimento específico** | **Sim** (religião/saúde) | Só o sistema; nunca outros usuários nem restaurante | Até exclusão ou retirada do consentimento |
| Disponibilidade semanal | Usuário | Compatibilidade de agenda | Contrato | Não | Usuários veem "ambos livres na sexta" | Até exclusão |
| Localização aproximada (bairro / raio) — bairro nunca exibido a outros | Usuário | Distância e restaurantes | Consentimento (permissão do Android) | Não, mas risco de rotina | Outros veem só distância arredondada (ex.: "a 3 km") | Atualizada; não guardar histórico |
| Likes, passes, matches, bloqueios | Usuário | Funcionamento | Contrato | Não | Só os envolvidos | Até exclusão; bloqueios mantidos para segurança |
| Mensagens do chat | Usuário | Conversa | Contrato | Pode conter | Só os dois participantes | Até exclusão da conta ou do match |
| Arquivo de conversas de conta excluída (`deleted_conversation_archive`) | Participante restante / conta excluída | Apurar denúncias posteriores | Legítimo interesse / exercício regular de direitos | Pode conter | Só admin | 90 dias (PROPOSTA, OQ-16) |
| Evidência de denúncia (cópia das mensagens) | Usuário/denunciado | Apurar denúncia | Legítimo interesse / exercício regular de direitos | Pode conter | Só admin, auditado | Até encerrar a denúncia + prazo a definir com jurídico |
| Eventos de métrica (ID pseudônimo) | Usuário | Medir retenção D30 e funil do beta | Legítimo interesse (com aviso na política) | Não | Admin, agregado | 13 meses (proposta) |
| Denúncias e evidências | Usuário/denunciado | Segurança e moderação | Legítimo interesse + proteção | Pode conter | Admin | Definir com jurídico |
| Pedido de reserva | Usuário/restaurante | Executar a reserva | Contrato | Não | Restaurante vê **primeiro nome de quem reservou, nº de pessoas, data/hora** | 12 meses (proposta) |
| Dados do operador do restaurante | Operador | Acesso ao painel | Contrato | Não | Admin | Enquanto parceiro |
| Logs e auditoria | Todos | Segurança | Legítimo interesse | Não | Admin | 6 meses (proposta; Marco Civil exige 6 meses para registros de acesso a aplicações) |

## Direitos do titular (MVP)
Ver e editar dados no perfil; retirar consentimento de dados sensíveis (o recurso deixa de usá-los); excluir conta pelo app; canal de contato de privacidade.

## Ameaças principais (STRIDE resumido)
| Ameaça | Exemplo | Controle |
|---|---|---|
| Acesso cruzado | Restaurante A vê reserva do B; usuário lê chat alheio | Regras de acesso no banco (RLS) + testes de acesso cruzado obrigatórios |
| Perfil falso / golpe | Golpes em apps de relacionamento (SaferNet) | 18+, denúncia fácil, moderação manual, limite de ações por minuto |
| Localização exata vazada | Trilateração pela distância | Distância arredondada, sem coordenadas no cliente |
| Assédio no chat | Mensagens abusivas | Bloquear, denunciar, auditoria |
| Vazamento de segredos | Chave no repositório público | `.gitignore`, secret scanning, chaves só no servidor |
| Menor de idade | Cadastro com idade falsa | Confirmação de 18+, denúncia "parece menor", banimento |
| Exposição a restaurante | Restaurante recebe dado sensível | Contrato de API do painel só com campos mínimos |

## Open questions para o jurídico
- **OQ-11:** gênero e "quero conhecer" são indispensáveis para a descoberta; consentimento "obrigatório" pode não ser livre. Avaliar base legal adequada (art. 11).
- Prazo de guarda de evidências de denúncia.
