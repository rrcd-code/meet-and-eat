# Inventário de MCPs

| MCP/integração | Finalidade | Prioridade | Estado |
|---|---|---|---|
| GitHub | Repositório, issues, PRs | Alta | Pendente: usuário conectar a conta no claude.ai |
| Filesystem | Arquivos locais do projeto | Alta | Preferir acesso nativo à pasta; MCP opcional |
| Context7/documentação | Consultar docs de libs | Média | Avaliar após stack |
| PostgreSQL dev | Consultar banco local de desenvolvimento | Baixa/incremental | Só após arquitetura |
| Browser automation | Testes web/admin | Baixa/incremental | Avaliar quando existir painel |
| Supabase | Backend candidato | Avaliar no M1 | Disponível na sessão; **não usar** até ADR-003/004 aprovados |

Nenhum conector deve receber acesso a produção por padrão.
