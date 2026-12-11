# Catálogo de agentes e Skills

## Papéis
Orquestrador, PO, Arquiteto, Mobile Developer, Backend Developer, QA, Gatekeeper independente e Security/Privacy Reviewer.

## Skills
- benchmark-tinder
- define-requirements
- plan-test-cases
- review-pull-request
- restaurant-operations
- token-efficient-work

## Claude Desktop
Use `playbooks/` como procedimentos consultáveis e `CLAUDE.md` como instrução de pasta. A pasta `.claude/` é preparada para compatibilidade com Claude Code; não assuma que o Desktop carrega agentes e Skills do Claude Code nativamente.

## Execução nesta operação
QA e Gatekeeper rodam como agentes separados, recebendo só requisito, diff, testes e evidências — nunca o histórico da implementação. Seus relatórios vão como comentário no PR.
