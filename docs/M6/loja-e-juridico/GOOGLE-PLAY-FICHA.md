> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Ficha da loja para a Google Play. Nada foi enviado: a conta do Google Play Console ainda não existe (D-07, gasto pendente de aprovação). Conferir limites e campos no Console no dia do envio.

# Google Play — ficha da loja (rascunho)

## Dados básicos

| Campo | Valor | Situação |
| --- | --- | --- |
| Nome do app (até 30 caracteres) | **Meet & Eat** | CONFIRMADO (OQ-10) |
| Pacote | `com.meetandeat.app` | Do `apps/mobile/app.json` |
| Idioma padrão | Português (Brasil) | PROPOSTA |
| App ou jogo | App | — |
| Gratuito ou pago | Gratuito | PROPOSTA — o piloto foi descrito como gratuito; o app não tem compras. Confirmar com o usuário |
| Categoria | Encontros (Dating) | PROPOSTA — conferir o nome da categoria no Console |
| Tags | Candidatas: encontros, gastronomia/comida, restaurantes, relacionamento | PROPOSTA — as tags são escolhidas de uma lista fixa do Console |
| E-mail de contato (obrigatório) | `[E-MAIL DE SUPORTE — a informar pelo dono]` | **[LACUNA L-02 · canal = e-mail (D41-04); endereço PENDENTE do dono]** — sugestão do runbook: `suporte@<dominio>` |
| Site | `[DOMÍNIO — a definir]` | Opcional |
| Política de privacidade (URL) | `[URL DA POLÍTICA DE PRIVACIDADE — a definir]` | Depende de domínio/hospedagem (M6) e da revisão jurídica. PROPOSTA: publicar junto do painel |
| Exclusão de conta (URL) | `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` | Página pronta (US-34, PR #20); falta hospedar (QA20-4) |

## Descrição curta (até 80 caracteres)

> Conheça pessoas pelo que vocês gostam de comer e marquem num restaurante.

(73 caracteres; mantida do M6.)

## Descrição completa (até 4000 caracteres)

> **Atualização M10 (2026-12-23, D-24):** texto revisto para as funções do M8 e do M9. Cada frase corresponde a uma função já mergeada na `main` (referência entre colchetes, que **não** vai para o Console). Texto original, sem frases de concorrentes (CLAUDE.md regra 10). Não menciona áudio (D-23) nem notificações (sem push).

> O Meet & Eat é um app de encontros para quem acredita que uma boa conversa começa à mesa. Aqui, a gastronomia é o ponto de partida: você conta do que gosta de comer e como gosta de sair, e o app mostra pessoas com quem você tem mais em comum — e um restaurante para o primeiro encontro.
>
> FEITO PARA RECIFE
> Estamos começando por Recife e região metropolitana, com restaurantes parceiros selecionados.
>
> UM PERFIL QUE DIZ QUEM VOCÊ É À MESA
> • Suas fotos, culinárias favoritas, estilo de saída, faixa de preço e os dias em que topa um encontro. [onboarding]
> • Diga o que procura — namoro sério, algo casual, amizade ou ainda descobrindo. Quem busca amizade encontra quem também busca amizade. [M9-A1]
> • Responda até três perguntas sobre o seu jeito à mesa, escritas por nós. [M9-B]
> • Se quiser, conte mais: hábitos, altura, signo, filhos, profissão e escolaridade — e escolha o que aparece no seu perfil. [M9-B]
>
> COMPATIBILIDADE QUE SE EXPLICA
> Cada perfil vem com uma nota de 0 a 100 e os três principais motivos, como "vocês dois amam comida japonesa" ou "ambos livres na sexta à noite". Sem caixa-preta: a compatibilidade segue regras claras. [M3]
>
> CURTIDAS COM INTENÇÃO
> • Curta uma foto ou uma resposta específica e, se quiser, mande um comentário curto junto. [M9-B]
> • São até 25 curtidas por dia, para você escolher com calma. [M9-A1]
> • Filtro opcional por intenção. [M9-E]
>
> DO MATCH À MESA
> • Curtiu e foi correspondido? Conversem no chat. [M3]
> • Sem assunto? Jogue uma pergunta: cada um responde e as respostas aparecem para os dois ao mesmo tempo. [M9-E]
> • Combinem o encontro no app: restaurante sugerido, dia e horário. Veja o cardápio antes de escolher. O pedido de reserva vai para o restaurante, que confirma ou recusa. [M4, M8]
> • Quer fazer uma surpresa? Com a reserva confirmada, você pode preparar uma com o restaurante. A outra pessoa só fica sabendo que existe uma surpresa e decide se aceita, com os limites que quiser. [M8-C]
>
> RESTRIÇÕES ALIMENTARES RESPEITADAS
> Vegano, halal, kosher, alergias? Se quiser, informe suas restrições: elas servem só para filtrar restaurantes e destacar pratos para você, nunca para escolher pessoas, e ninguém mais vê. Confirme sempre com a equipe do restaurante. [M3, M8-B]
>
> SEGURANÇA EM PRIMEIRO LUGAR
> • Só maiores de 18 anos.
> • Chat só depois de match mútuo.
> • Bloqueie ou denuncie qualquer perfil, comentário, conversa, surpresa ou encontro; a moderação analisa cada denúncia.
> • Sua localização é aproximada: outras pessoas veem só a distância arredondada, nunca onde você está.
> • Seu gênero e quem você quer conhecer nunca aparecem no seu perfil.
> • Dicas de encontro seguro antes de cada encontro.
>
> SEUS DADOS, SUAS REGRAS
> Login sem senha, por código no e-mail. Fotos enviadas sem dados de localização. Sem anúncios. Edite seu perfil e suas autorizações quando quiser, e exclua sua conta a qualquer momento, pelo app ou pela web.
>
> O Meet & Eat está em fase de testes. Conte para a gente o que achou!

(Contar no envio, sem as referências entre colchetes; estimativa: cerca de 2.850 caracteres, abaixo do limite.)

Frases evitadas de propósito: "grátis para sempre", "verificado", "seguro garantido", "perfis reais", números de usuários, "notificações" (não há push), "áudio"/"voz" (D-23) e comparações com concorrentes (não há fonte; CLAUDE.md regra 10). **PROPOSTA:** a palavra "gratuito" só entra depois da decisão de preço (seção Dados básicos).

## Recursos gráficos

| Recurso | Especificação (conferir no Console) | Situação |
| --- | --- | --- |
| Ícone | 512 × 512 PNG | Gerar a partir de `apps/mobile/assets/icon.png` |
| Gráfico de recursos (feature graphic) | 1024 × 500, sem transparência | A criar. Notas: nome "Meet & Eat" + mensagem curta ("Conheça pessoas pelo que vocês gostam de comer"); cores da marca do app (fundo `#FFF4EE` do ícone adaptativo); sem fotos de pessoas reais sem autorização; nada que lembre a identidade visual de concorrentes |
| Capturas de tela do celular | Mínimo 2 (recomendado 4–8), retrato | A capturar (lista abaixo) |

### Capturas a fazer (com dados sintéticos — regra 9 do CLAUDE.md)

Usar contas e fotos fictícias ou com autorização por escrito; nunca dados de usuários reais.

1. **Descoberta** — card com score 0–100, os 3 motivos, intenção e uma resposta do perfil.
2. **Curtir isto** — folha de curtida de uma resposta com comentário e contador do dia.
3. **Onboarding** — culinárias e estilo de saída (identidade gastronômica) ou "Mostre seu jeito à mesa".
4. **Match** — tela de match com restaurante sugerido.
5. **Chat com jogo de perguntas** — pergunta revelada para os dois.
6. **Planejar encontro + cardápio** — restaurante → cardápio → dia → horário.
7. **Surpresa (visão do convidado)** — "preparou uma surpresa… você aceita?" com limites (mostra o consentimento).
8. **Reserva confirmada / Privacidade e dados** — dicas de encontro seguro ou a tela de autorizações.

Alternativa (se faltar espaço): Login sem senha e Restrições alimentares, do M6.

Não capturar: painel admin, telas com e-mail real, tela de erro.

## Pendências desta ficha

- Contato e URLs dependem do domínio e do canal de suporte (**[LACUNA L-02 · canal = e-mail (D41-04); endereço PENDENTE do dono]**).
- Texto final da descrição só depois da revisão jurídica dos termos (evitar promessas sobre segurança — **[LACUNA L-21]**).
- Conta de teste para a revisão da Google Play: ver `GOOGLE-PLAY-CLASSIFICACAO-E-CONTEUDO.md`.
- Capturas só depois do checklist em aparelho (M7–M9) e com dados sintéticos; nenhuma tela do painel.
- Gratuito ou pago: **OPEN QUESTION** (o piloto foi descrito como gratuito; confirmar antes de marcar "Gratuito", que não pode ser revertido para pago na Google Play — **[INCERTO]** conferir a regra no Console).
