# Quality Gates e revisão independente

## QA
- Converte critérios de aceite em cenários antes da implementação.
- Executa testes unitários, integração, interface Android e regressão conforme risco.
- Registra ambiente (aparelho/emulador, versão Android, build), resultado e evidência.
- Não aprova código por inspeção visual apenas.

## Gatekeeper
Independente de quem implementou: roda como agente separado, sem o histórico da implementação, recebendo só requisito, diff, testes e relatório QA. Revisa:
- aderência ao requisito e ao escopo aprovado;
- diff e qualidade técnica;
- testes e evidências;
- segurança, privacidade e permissões;
- migrações e compatibilidade;
- documentação e observabilidade;
- risco de regressão.

## Como a independência é aplicada
O GitHub não exige aprovação (D-03). O relatório do Gatekeeper é publicado como comentário no PR e é condição de merge pelo processo. Quem implementou não escreve o relatório do Gatekeeper.

## Estados
`APPROVED`, `CHANGES_REQUESTED`, `BLOCKED`.

Ao bloquear, o Gatekeeper registra achado, severidade, evidência, responsável e critério de resolução. O responsável corrige; QA retesta; Gatekeeper reinspeciona.

## Severidades
- P0: exposição de dados, bypass de autorização, perda/corrupção grave — bloquear.
- P1: fluxo crítico quebrado ou risco elevado — bloquear.
- P2: problema relevante com workaround — normalmente corrigir antes do merge.
- P3: melhoria não bloqueante — registrar no backlog.
