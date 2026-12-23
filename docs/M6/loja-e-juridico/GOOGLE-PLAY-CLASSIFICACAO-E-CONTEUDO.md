> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Respostas propostas para "Conteúdo do app" no Google Play Console: classificação etária (questionário IARC), público-alvo, anúncios e acesso ao app para a revisão. As perguntas exatas do questionário mudam; conferir no Console no dia do envio. Itens **[INCERTO]** precisam de conferência.
>
> **Atualização M10 (2026-12-23, D-24):** inclui curtida com comentário antes do match, jogo de perguntas, respostas do perfil, campo "bebida" no perfil, cardápio e surpresa. Áudio continua fora (D-23).

# Google Play — classificação e conteúdo do app (rascunho)

## 1. Classificação etária (questionário IARC)

| Tema | Resposta proposta | Justificativa |
| --- | --- | --- |
| Categoria do app no questionário | **[INCERTO]** — provavelmente "Rede social / comunicação" ou equivalente para apps de interação entre usuários | App de encontros com chat |
| Violência | Não | Sem conteúdo do app com violência |
| Conteúdo sexual ou nudez (conteúdo do app) | Não | O app não fornece esse conteúdo; os termos proíbem conteúdo sexual explícito |
| Linguagem imprópria (conteúdo do app) | Não | — |
| Drogas, álcool, tabaco | **[INCERTO]** — o app sugere restaurantes e mostra cardápios que podem ter bebida alcoólica; o perfil tem os campos opcionais "bebida" e "cigarro" (nunca / às vezes / frequente); a surpresa tem o limite "sem álcool". O app não promove nem vende álcool ou tabaco | Conferir a pergunta exata; `profile_details`, `menu_items` |
| Jogos de azar / apostas | Não | — |
| Compras digitais | Não | O app não tem compras |
| **Usuários interagem entre si?** | **Sim** — chat de texto 1:1 após match mútuo; **comentário de até 140 caracteres junto da curtida, antes do match** (só quem recebe vê); jogo de perguntas com revelação no chat | US-16, US-14, US-64/65, US-66..69 |
| **Conteúdo gerado por usuários?** | **Sim** — fotos, nome de exibição, respostas do perfil, profissão, comentários, mensagens, respostas do jogo, observações da surpresa; com filtro de contatos no servidor, bloquear, denunciar, moderação manual e revisão de 30 dias após ocultação | US-25..27, US-50, US-70, M9A1-03 |
| **Compartilha a localização do usuário com outros usuários?** | **[INCERTO]** — outras pessoas veem só a distância arredondada (ex.: "a 3 km"), nunca a posição. Responder conforme a definição do questionário; na dúvida, responder "Sim" com explicação | ADR-007 |
| Compartilha informações pessoais com terceiros? | **[INCERTO]** — primeiro nome ao restaurante na reserva | Ver `GOOGLE-PLAY-SEGURANCA-DE-DADOS.md` |

Expectativa: classificação adulta/18+ pelo tema e pela interação entre usuários. **[INCERTO]** a classificação final é calculada pelo IARC.

## 2. Público-alvo e conteúdo

| Campo | Resposta proposta |
| --- | --- |
| Faixas etárias do público-alvo | **Somente 18 anos ou mais** |
| O app pode atrair crianças sem querer? | Não — tema de encontros adultos, sem personagens ou visual infantil |
| Medidas para menores | Data de nascimento obrigatória com bloqueio de menores; denúncia "parece menor"; banimento |
| Contato antes do match | Só o comentário da curtida (≤ 140, filtro de contatos, denúncia e bloqueio no card) — risco R-D21-02 |
| Declaração de app de encontros / relacionamento | **[INCERTO]** — se o Console pedir declaração específica para apps de encontros, responder com as medidas de segurança acima |

## 3. Anúncios

**O app não contém anúncios.** Não há SDK de anúncios nas dependências do `apps/mobile`.

## 4. Outras declarações

| Declaração | Resposta proposta |
| --- | --- |
| App de notícias | Não |
| App governamental | Não |
| Recursos financeiros | Não |
| App de saúde | Não (restrições alimentares servem só para filtrar restaurantes) **[INCERTO]** conferir |
| Política de privacidade | URL placeholder — ver `GOOGLE-PLAY-FICHA.md` |
| Exclusão de conta | `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` |
| Permissões sensíveis | Nenhuma: localização só aproximada e só em uso; sem localização em segundo plano, câmera ou microfone (`blockedPermissions` no `app.json`: `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `CAMERA`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`) |

## 5. Acesso ao app para a revisão da Google Play

O app exige login. A Google pede instruções e credenciais para o revisor entrar.

**Situação:** **não existe conta de teste hospedada** — o banco hospedado (Supabase Cloud) ainda não foi criado (M6, gasto pendente de aprovação; D-24 mantém sem gasto). As contas de teste atuais só existem no seed local.

**Dificuldade:** o login é só por código enviado ao e-mail (sem senha; G-09 desativa senha no projeto hospedado). O revisor não tem acesso a uma caixa de e-mail nossa.

**Plano (PROPOSTA — decidir no M6, nada criado):**

1. Criar no projeto hospedado uma conta de revisão com perfil completo e fictício (fotos sintéticas, intenção, ao menos 1 resposta do perfil, sem dados reais — regra 9 do CLAUDE.md).
2. Garantir que a conta veja algo na descoberta: ao menos 2–3 perfis fictícios compatíveis (com a mesma faixa de intenção; amizade só vê amizade) e 1 restaurante parceiro de teste com cardápio sintético, com localização em Recife. O limite de 25 curtidas/dia vale também para o revisor. Avisar o revisor que a descoberta usa localização aproximada (Recife).
3. Escolher como o revisor recebe o código — **OPEN QUESTION**, opções a avaliar com segurança:
   - (a) caixa de e-mail dedicada à revisão, com acesso informado só no campo de credenciais do Console;
   - (b) outro método de login só para essa conta (exige mudança de código e revisão de segurança — fora do escopo atual).
4. Escrever as instruções de acesso no Console (passo a passo: abrir o app → e-mail → código → descoberta → match pré-criado → chat → planejar encontro).
5. Apagar ou suspender a conta de revisão quando não for mais necessária; nunca reutilizar com dados reais.

Rascunho das instruções para o Console (preencher no M6):

> 1. Abra o app e informe o e-mail `[E-MAIL DA CONTA DE REVISÃO — a criar no M6]`.
> 2. Digite o código de 6 dígitos recebido nesse e-mail (`[como acessar — a definir]`).
> 3. A conta já tem perfil completo. Na aba Descoberta aparecem perfis de teste (até 25 curtidas por dia). Na aba Matches há um match de teste com chat, jogo de perguntas e a opção "Planejar encontro" (com cardápio). Uma reserva de teste confirmada permite ver a surpresa.
> 4. A exclusão de conta fica em Perfil > "Excluir minha conta" e na web em `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta`.
