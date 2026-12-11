# Estratégia de MCPs — mínima e progressiva

Não instalar MCPs por quantidade. Cada servidor amplia superfície de acesso e pode introduzir custo/contexto.

## Prioridade 1
- GitHub: issues, PRs, branches e leitura de repositório. Conceder somente permissões necessárias; revisão/merge continuam sujeitos a aprovação humana.
- Filesystem/local folder access: preferir o acesso à pasta do projeto oferecido pelo Claude Desktop/Cowork. Se não estiver disponível no fluxo escolhido, avaliar MCP de filesystem com diretório limitado ao projeto.

## Prioridade 2, somente quando a arquitetura for aprovada
- Documentação técnica/contexto: MCP de documentação (ex.: Context7) apenas se a consulta de docs for frequente e houver benefício claro.
- Banco de desenvolvimento: MCP PostgreSQL somente em ambiente local/dev, com usuário de leitura por padrão; nunca conectar produção durante o desenvolvimento inicial.
- Browser/testing: preferir ferramentas oficiais de teste e automação; adicionar MCP de browser apenas se necessário e com domínios/ambiente controlados.

## Não conectar no início
- Produção, dados reais de clientes, pagamentos, contas de loja, analytics de produção ou serviços pagos sem aprovação explícita.

## Segurança
- Não colocar tokens em arquivos versionados.
- Revisar origem, mantenedor, permissões e política de dados de cada servidor.
- Preferir extensões oficiais/revisadas quando disponíveis.
- Registrar MCP, finalidade, permissões, dados acessíveis e responsável em `docs/MCP/MCP-INVENTORY.md`.
