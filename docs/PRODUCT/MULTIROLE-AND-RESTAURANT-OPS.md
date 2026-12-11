# Multiusuário, multiperfil e operação de restaurantes

## Perfis
- Usuário: perfil, gastronomia, conexões, encontros, reservas, avaliações e denúncias.
- Proprietário: configura restaurante, equipe, mesas, horários, reservas e ocorrências.
- Gerente: opera reservas e mesas conforme permissões delegadas.
- Funcionário: consulta agenda, registra chegada/atendimento e reporta problemas.
- Administrador Meet & Eat: moderação, gestão de estabelecimentos, ocorrências e auditoria.

## Operação de mesas
Cada mesa deve possuir identificador, capacidade, tipo/localização, disponibilidade e status operacional. No MVP, priorizar atribuição manual pelo restaurante.

## Fluxo de reserva
Match/conexão → intenção de encontro → escolha de restaurante/data/horário → checagem de disponibilidade → solicitação ao restaurante → confirmação/recusa/contraproposta → atribuição de mesa → notificações → atendimento → conclusão.

## Status sugeridos
Pendente, confirmada, aguardando mesa, mesa atribuída, cliente chegou, em atendimento, concluída, cancelada, não compareceu, recusada.

## Ocorrências
Usuário e restaurante podem abrir ocorrência. Registrar ID, categoria, descrição, autor, reserva relacionada, timestamps, status, responsável e histórico. Não aplicar punições automáticas sem análise.

## Regras de segurança
- Isolar dados por restaurante no backend.
- Validar permissões em toda operação no servidor.
- Evitar conflito de reserva por mesa e janela de tempo.
- Registrar trilha de auditoria para ações críticas.
- Compartilhar com o restaurante somente dados necessários ao atendimento.
- Não expor conversa privada, histórico íntimo ou preferências sensíveis sem necessidade.
