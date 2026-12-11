# Meet & Eat — Operação de Produto e Engenharia

Estrutura inicial de governança, produto, qualidade e execução assistida por IA.

## Decisões confirmadas
- Ambiente principal de trabalho: Claude Desktop.
- Plataforma atual: Android (app) + painel web (restaurante/admin). iOS depois.
- Autonomia: execução entre etapas com aprovação humana obrigatória nos marcos.
- GitHub: criar um repositório novo.
- Fluxo Git: branches + Pull Requests; nunca desenvolver diretamente na `main`.
- Qualidade: QA valida; Gatekeeper independente revisa cada PR e pode bloquear a entrega.
- GitHub sem aprovação obrigatória (conta única); revisão garantida por relatórios no PR.
- Pitch v3.0 vigente; decisões em `docs/PRODUCT/DECISIONS-M0.md`.

## Como começar
1. Crie um repositório novo no GitHub. Nome confirmado: `meet-and-eat`.
2. Visibilidade confirmada: **público**. Antes de enviar arquivos, revise segredos, dados pessoais, direitos de terceiros e documentos estratégicos. Mantenha Pitch decks confidenciais fora do repositório.
3. Envie o bootstrap por PR, seguindo `docs/REPOSITORY/CREATE-GITHUB-REPOSITORY.md`. PDFs e `_private/` ficam fora do Git.
4. Abra a pasta do projeto no Claude Desktop/Cowork e configure as instruções de pasta usando `CLAUDE.md`.
5. Acompanhe `docs/STATUS.md` e `docs/EXECUTION-PLAN.md`. Não autorize implementação antes das aprovações previstas.

## Importante sobre Claude Desktop
Este repositório contém instruções, playbooks e especificações portáveis. Arquivos `.claude/agents/*.md` e `.claude/skills/*/SKILL.md` seguem a convenção do Claude Code; não se deve presumir que o Claude Desktop os carregará automaticamente como subagentes/skills nativos. No Desktop, use `CLAUDE.md` como instrução de pasta e os playbooks como procedimentos que Claude deve seguir sob demanda. Se futuramente você usar Claude Code, a estrutura `.claude/` estará pronta para esse ambiente.

## Fontes do produto
Pitch v3.0 é a versão vigente. Os pitches ficam fora do repositório. Ver `docs/PRODUCT/PRODUCT-SOURCE-REGISTER.md` e `docs/PRODUCT/DECISIONS-M0.md`.
