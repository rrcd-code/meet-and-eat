# Setup no Claude Desktop

1. Atualize o Claude Desktop para a versão estável mais recente.
2. Crie/abra uma pasta local `meet-and-eat`.
3. Extraia o conteúdo deste pacote para essa pasta.
4. Abra a pasta no Claude Desktop/Cowork.
5. Configure as instruções de pasta com o conteúdo de `CLAUDE.md` (ou indique explicitamente que deve ser usado como instrução principal do projeto).
6. Use os playbooks em `playbooks/` como procedimentos sob demanda.
7. Configure MCPs em Settings > Extensions/Connectors conforme a disponibilidade da sua versão. Comece apenas pelo GitHub.
8. Revise as permissões solicitadas antes de autorizar cada conector.

## Limite importante
`CLAUDE.md`, `.claude/agents/` e `.claude/skills/` são convenções do ecossistema Claude Code. No Claude Desktop/Cowork, as instruções de pasta, plugins e conectores são os mecanismos próprios. Os arquivos `.claude/` deste pacote são portáveis para uma futura adoção de Claude Code; não são garantia de ativação automática no Desktop.

## Ambiente atual
O trabalho roda no Claude ligado ao computador pelo app desktop, com acesso à pasta `Desktop\Meat&Eat`. Materiais confidenciais ficam em `_private/` (ignorado pelo Git).
