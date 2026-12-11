# Oportunidades para o Meet & Eat

## Por que usar o Meet & Eat em vez do Tinder?
Porque ele responde à pergunta que o Tinder deixa sem resposta: "onde a gente vai?". A compatibilidade nasce do gosto em comum, a conversa já começa com assunto e o próximo passo — um restaurante compatível com os dois — aparece no próprio match.

## Oportunidades
1. **Compatibilidade explicável:** o Tinder não revela seus critérios; o Meet & Eat mostra os motivos do match.
2. **Do match ao encontro:** sugestão de restaurante e pedido de reserva dentro do app.
3. **Quebra-gelo natural:** a comida em comum vira o primeiro assunto.
4. **Encontro em local público conhecido:** restaurante parceiro cadastrado.
5. **Sem manipulação de atenção:** notificações só para eventos reais.

## Fragilidades do Meet & Eat frente ao Tinder
- Base pequena (problema do ovo e da galinha) → piloto hiperlocal.
- Sem verificação de foto no MVP → moderação manual e denúncia fácil.
- Score por regras pode errar mais que modelos com dados → pesos configuráveis e ajuste após o beta.

## Backlog derivado
Ver `docs/PRODUCT/BACKLOG-MVP.md` (itens BR-01 a BR-08).

## Recomendações arquiteturais
- Interações (like/pass/block) como registros únicos por par e direção, com restrição de unicidade no banco.
- Match criado em transação quando o segundo like chega.
- Bloqueio aplicado em toda consulta de descoberta, match e chat, no servidor.
- Score calculado no servidor, com pesos em configuração.
