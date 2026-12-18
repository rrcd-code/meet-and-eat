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
| E-mail de contato (obrigatório) | `[CANAL DE SUPORTE — a definir]` | **[LACUNA L-02 · OPEN QUESTION US-34/D-16]** — sugestão do runbook: `suporte@<dominio>` |
| Site | `[DOMÍNIO — a definir]` | Opcional |
| Política de privacidade (URL) | `[URL DA POLÍTICA DE PRIVACIDADE — a definir]` | Depende de domínio/hospedagem (M6) e da revisão jurídica. PROPOSTA: publicar junto do painel |
| Exclusão de conta (URL) | `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` | Página pronta (US-34, PR #20); falta hospedar (QA20-4) |

## Descrição curta (até 80 caracteres)

> Conheça pessoas pelo que vocês gostam de comer e marquem num restaurante.

(73 caracteres)

## Descrição completa (até 4000 caracteres)

> O Meet & Eat é um app de encontros para quem acredita que uma boa conversa começa à mesa. Aqui, a gastronomia é o ponto de partida: você conta do que gosta de comer e como gosta de sair, e o app mostra pessoas com quem você tem mais em comum — e um restaurante para o primeiro encontro.
>
> FEITO PARA RECIFE
> Estamos começando por Recife e região metropolitana, com restaurantes parceiros selecionados.
>
> SEU PERFIL GASTRONÔMICO
> Em 5 passos rápidos: suas fotos, culinárias favoritas, estilo de saída, faixa de preço, o que você procura, restaurantes favoritos e os dias em que topa um encontro.
>
> COMPATIBILIDADE QUE SE EXPLICA
> Cada perfil vem com uma nota de 0 a 100 e os três principais motivos, como "vocês dois amam comida japonesa" ou "ambos livres na sexta à noite". Sem caixa-preta: a compatibilidade segue regras claras.
>
> DO MATCH AO RESTAURANTE
> Curtiu e foi correspondido? Vocês podem conversar no chat e combinar o encontro no próprio app: escolham um restaurante sugerido, o dia e o horário. O pedido de reserva vai para o restaurante, que confirma ou recusa.
>
> RESTRIÇÕES ALIMENTARES RESPEITADAS
> Vegano, halal, kosher, alergias? Se quiser, informe suas restrições: elas servem só para filtrar restaurantes, nunca para escolher pessoas, e ninguém mais vê.
>
> SEGURANÇA EM PRIMEIRO LUGAR
> • Só maiores de 18 anos.
> • Chat só depois de match mútuo.
> • Bloqueie ou denuncie qualquer perfil, conversa ou encontro; a moderação analisa cada denúncia.
> • Sua localização é aproximada: outras pessoas veem só a distância arredondada, nunca onde você está.
> • Seu gênero e quem você quer conhecer nunca aparecem no seu perfil.
> • Dicas de encontro seguro antes de cada encontro.
>
> SEUS DADOS, SUAS REGRAS
> Login sem senha, por código no e-mail. Fotos enviadas sem dados de localização. Sem anúncios. Você pode excluir sua conta a qualquer momento, pelo app ou pela web.
>
> O Meet & Eat está em fase de testes. Conte para a gente o que achou!

(Contar no envio; o texto acima tem cerca de 2.000 caracteres, abaixo do limite. Cada afirmação corresponde a uma função já implementada — conferir de novo se algo mudar até o envio.)

Frases evitadas de propósito: "grátis para sempre", "verificado", "seguro garantido", números de usuários e comparações com concorrentes (não há fonte; ver CLAUDE.md regra 10).

## Recursos gráficos

| Recurso | Especificação (conferir no Console) | Situação |
| --- | --- | --- |
| Ícone | 512 × 512 PNG | Gerar a partir de `apps/mobile/assets/icon.png` |
| Gráfico de recursos (feature graphic) | 1024 × 500, sem transparência | A criar. Notas: nome "Meet & Eat" + mensagem curta ("Conheça pessoas pelo que vocês gostam de comer"); cores da marca do app (fundo `#FFF4EE` do ícone adaptativo); sem fotos de pessoas reais sem autorização; nada que lembre a identidade visual de concorrentes |
| Capturas de tela do celular | Mínimo 2 (recomendado 4–8), retrato | A capturar (lista abaixo) |

### Capturas a fazer (com dados sintéticos — regra 9 do CLAUDE.md)

Usar contas e fotos fictícias ou com autorização por escrito; nunca dados de usuários reais.

1. **Login** — "Entre com seu e-mail" (login sem senha).
2. **Onboarding, passo 2** — culinárias e estilo de saída (identidade gastronômica).
3. **Descoberta** — card com score 0–100 e os 3 motivos.
4. **Match** — tela de match com restaurante sugerido.
5. **Chat** — conversa com quebra-gelo.
6. **Planejar encontro** — restaurante → dia → horário.
7. **Reserva confirmada** — status + dicas de encontro seguro + "Denunciar".
8. **Restrições alimentares** — tela com a autorização LGPD (mostra o cuidado com privacidade).

Não capturar: painel admin, telas com e-mail real, tela de erro.

## Pendências desta ficha

- Contato e URLs dependem do domínio e do canal de suporte (**[LACUNA L-02]**).
- Texto final da descrição só depois da revisão jurídica dos termos (evitar promessas sobre segurança — **[LACUNA L-21]**).
- Conta de teste para a revisão da Google Play: ver `GOOGLE-PLAY-CLASSIFICACAO-E-CONTEUDO.md`.
