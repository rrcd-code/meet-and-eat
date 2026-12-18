> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Respostas propostas para "Conteúdo do app" no Google Play Console: classificação etária (questionário IARC), público-alvo, anúncios e acesso ao app para a revisão. As perguntas exatas do questionário mudam; conferir no Console no dia do envio. Itens **[INCERTO]** precisam de conferência.

# Google Play — classificação e conteúdo do app (rascunho)

## 1. Classificação etária (questionário IARC)

| Tema | Resposta proposta | Justificativa |
| --- | --- | --- |
| Categoria do app no questionário | **[INCERTO]** — provavelmente "Rede social / comunicação" ou equivalente para apps de interação entre usuários | App de encontros com chat |
| Violência | Não | Sem conteúdo do app com violência |
| Conteúdo sexual ou nudez (conteúdo do app) | Não | O app não fornece esse conteúdo; os termos proíbem conteúdo sexual explícito |
| Linguagem imprópria (conteúdo do app) | Não | — |
| Drogas, álcool, tabaco | **[INCERTO]** — o app sugere restaurantes, que podem servir bebida alcoólica, mas não promove nem vende álcool | Conferir a pergunta exata |
| Jogos de azar / apostas | Não | — |
| Compras digitais | Não | O app não tem compras |
| **Usuários interagem entre si?** | **Sim** — chat de texto 1:1 após match mútuo | US-16 (chat), US-14 (match) |
| **Conteúdo gerado por usuários?** | **Sim** — fotos, nome de exibição, mensagens; com bloquear, denunciar e moderação manual | US-25 (bloquear), US-26 (denunciar), US-27 (moderação) |
| **Compartilha a localização do usuário com outros usuários?** | **[INCERTO]** — outras pessoas veem só a distância arredondada (ex.: "a 3 km"), nunca a posição. Responder conforme a definição do questionário; na dúvida, responder "Sim" com explicação | ADR-007 |
| Compartilha informações pessoais com terceiros? | **[INCERTO]** — primeiro nome ao restaurante na reserva | Ver `GOOGLE-PLAY-SEGURANCA-DE-DADOS.md` |

Expectativa: classificação adulta/18+ pelo tema e pela interação entre usuários. **[INCERTO]** a classificação final é calculada pelo IARC.

## 2. Público-alvo e conteúdo

| Campo | Resposta proposta |
| --- | --- |
| Faixas etárias do público-alvo | **Somente 18 anos ou mais** |
| O app pode atrair crianças sem querer? | Não — tema de encontros adultos, sem personagens ou visual infantil |
| Medidas para menores | Data de nascimento obrigatória com bloqueio de menores; denúncia "parece menor"; banimento |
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
| Permissões sensíveis | Nenhuma: localização só aproximada e só em uso; sem localização em segundo plano, câmera ou microfone |

## 5. Acesso ao app para a revisão da Google Play

O app exige login. A Google pede instruções e credenciais para o revisor entrar.

**Situação:** **não existe conta de teste hospedada** — o banco hospedado (Supabase Cloud) ainda não foi criado (M6, gasto pendente de aprovação). As contas de teste atuais só existem no seed local.

**Dificuldade:** o login é só por código enviado ao e-mail (sem senha; G-09 desativa senha no projeto hospedado). O revisor não tem acesso a uma caixa de e-mail nossa.

**Plano (PROPOSTA — decidir no M6, nada criado):**

1. Criar no projeto hospedado uma conta de revisão com perfil completo e fictício (fotos sintéticas, sem dados reais — regra 9 do CLAUDE.md).
2. Garantir que a conta veja algo na descoberta: ao menos 2–3 perfis fictícios compatíveis e 1 restaurante parceiro de teste, com localização em Recife. Avisar o revisor que a descoberta usa localização aproximada (Recife).
3. Escolher como o revisor recebe o código — **OPEN QUESTION**, opções a avaliar com segurança:
   - (a) caixa de e-mail dedicada à revisão, com acesso informado só no campo de credenciais do Console;
   - (b) outro método de login só para essa conta (exige mudança de código e revisão de segurança — fora do escopo atual).
4. Escrever as instruções de acesso no Console (passo a passo: abrir o app → e-mail → código → descoberta → match pré-criado → chat → planejar encontro).
5. Apagar ou suspender a conta de revisão quando não for mais necessária; nunca reutilizar com dados reais.

Rascunho das instruções para o Console (preencher no M6):

> 1. Abra o app e informe o e-mail `[E-MAIL DA CONTA DE REVISÃO — a criar no M6]`.
> 2. Digite o código de 6 dígitos recebido nesse e-mail (`[como acessar — a definir]`).
> 3. A conta já tem perfil completo. Na aba Descoberta aparecem perfis de teste; na aba Matches há um match de teste com chat e a opção "Planejar encontro".
> 4. A exclusão de conta fica em Perfil > "Excluir minha conta" e na web em `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta`.
