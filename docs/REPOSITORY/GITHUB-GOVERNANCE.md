# Governança GitHub

## Convenções de branch
- `main`: protegida e sempre estável.
- `feat/<issue>-descricao`, `fix/<issue>-descricao`, `docs/<issue>-descricao`, `test/<issue>-descricao`, `chore/<issue>-descricao`.

## Regras
- Proibido commit direto em `main` (exceção única: commit inicial com README ao criar o repositório).
- Toda alteração via Pull Request.
- **Sem aprovação obrigatória de PR no GitHub** (decisão D-03): o repositório tem uma única conta humana, e o GitHub não permite que o autor aprove o próprio PR.
- A independência é garantida pelo processo: QA e Gatekeeper rodam como agentes separados, sem o contexto de quem implementou, e publicam relatório como comentário no PR.
- Merge só com: CI verde, relatório QA, relatório Gatekeeper `APPROVED`, nenhum P0/P1 aberto e autorização do usuário.
- Não habilitar auto-merge.
- Releases, builds distribuídos e deploys exigem aprovação explícita.

## Configuração do repositório
1. Repositório público `meet-and-eat`.
2. Antes do primeiro push: conferir `git status`; nenhum PDF, `.env`, chave, keystore ou dado pessoal.
3. Ruleset para `main`:
   1. Exigir Pull Request antes do merge, **com 0 aprovações obrigatórias**.
   2. Exigir status checks (quando o CI existir).
   3. Exigir resolução de conversas.
   4. Bloquear force push e exclusão da branch.
4. GitHub Actions com permissões mínimas (`contents: read` por padrão).
5. Ativar secret scanning, push protection e Dependabot.
