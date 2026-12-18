# Teste fechado — Marco 6 (Google Play)

Status: **PROPOSTA — PENDENTE DE APROVAÇÃO**. Preparação sem custo (D-16). Nada foi enviado, publicado nem divulgado. Nenhum testador foi convidado.

## Por que existe
Conta pessoal da Google Play criada depois de 13/11/2023 só pede acesso à produção com um teste fechado que tenha **12 testadores inscritos de forma contínua nos últimos 14 dias** no momento do pedido de acesso à produção (regra da Google Play). Se os inscritos caírem abaixo de 12, a janela de 14 dias na prática recomeça. Além de cumprir a regra, o teste valida os pilares do Pitch v3 com o público inicial (solteiros de 23–35 anos em Recife e região metropolitana).

## 1. Recrutamento (15–20 pessoas)

- **Meta:** 15–20 inscritos para manter ≥ 12 ativos até o dia 14 mesmo com desistências.
- **Perfil (PROPOSTA):** maiores de 18 anos, preferência 23–35, morando ou circulando em Recife/RMR, com Android próprio (versão compatível) e uma conta Google. Equilíbrio aproximado de gêneros e orientações para que haja matches. Incluir 1–2 operadores de restaurante parceiro (painel web) se houver restaurante curado.
- **Proibido:** menores de 18 anos; pessoas que não aceitem os termos; uso de dados de terceiros.
- **Canais:** rede pessoal do usuário, colegas, grupos de gastronomia de Recife. Mensagem curta e honesta: app em teste, gratuito, sem garantia de matches, dados tratados conforme a política de privacidade.
- **Opt-in:** a pessoa entra num **Google Group** fechado (ex.: `meet-and-eat-testers@googlegroups.com`, PLACEHOLDER) ou envia o e-mail da conta Google por formulário. A faixa de teste fechado na Play Console usa esse grupo/lista. Ninguém é adicionado sem pedir.
- **Consentimento:** antes do convite, a pessoa lê e aceita: (a) que é um teste; (b) quais dados o app coleta (ver política de privacidade e declaração de segurança de dados); (c) que pode sair a qualquer momento e excluir a conta (`/excluir-conta` ou dentro do app); (d) que o feedback do formulário é usado só para melhorar o produto. O app já pede os consentimentos próprios (termos, privacidade, restrições alimentares) no onboarding.
- **Lista de testadores:** guardada fora do repositório (planilha privada do usuário). **Nunca** commitar e-mails ou nomes de testadores.
- **Suporte:** canal de suporte = OPEN QUESTION (D-16). Enquanto não for definido, não convidar.

## 2. Cronograma de 14 dias

A janela começa quando ≥ 12 testadores estão inscritos na faixa. Se os inscritos caírem abaixo de 12, a janela de 14 dias na prática recomeça: acompanhar diariamente na Play Console.

| Dia | Atividade |
|---|---|
| D-7 a D-1 | Recrutar; montar o grupo; checklist do runbook (etapa 9) concluído; enviar o AAB para a faixa fechada; testar instalação com 2 pessoas do time. |
| D0 | Convite com link de opt-in da Play; instruções de instalação; lembrar que login é por código no e-mail. |
| D1–D2 | Onboarding gastronômico completo. Mensagem: "complete seu perfil e escolha restaurantes favoritos". Acompanhar `onboarding_concluido`. |
| D3–D5 | Descoberta e match. Incentivar curtir com critério. Acompanhar `match`. |
| D6 | **Formulário de meio de teste** (seção A e B abaixo). Triagem dos bugs. |
| D7–D10 | Conversa e plano de encontro. Acompanhar `primeira_mensagem` e `proposta_encontro`. Corrigir P1/P2 e enviar novo AAB se necessário (não reinicia a contagem, os testadores continuam inscritos). |
| D11–D13 | Reserva com restaurante parceiro (se houver). Acompanhar `reserva_confirmada`. Testar denúncia/bloqueio com contas de teste do time (não com testadores). |
| D14 | **Formulário final** (todas as seções). Conferir na Play Console que os 14 dias foram cumpridos. |
| D15+ | Relatório do teste; decidir com o usuário se pede acesso à produção (aprovação humana explícita). |

## 3. Formulário de feedback

Ferramenta: Google Forms do usuário (**grátis**), sem coletar nome; e-mail opcional só para retorno. Escala de 1 a 5 quando indicado.

### A. Identidade gastronômica
1. O onboarding gastronômico foi fácil de concluir? (1–5)
2. As perguntas sobre comida representam bem o seu gosto? (1–5)
3. Alguma pergunta pareceu invasiva ou desnecessária? Qual?

### B. Compatibilidade explicável e descoberta
4. A explicação de compatibilidade ("vocês combinam porque…") fez sentido? (1–5)
5. Você teve pelo menos um match? (sim/não)
6. Os restaurantes sugeridos combinaram com você e com o match? (1–5)

### C. Conversa e encontro
7. Você conversou com algum match? (sim/não) — liga a "% de matches com conversa".
8. A conversa chegou a falar em se encontrar? (sim/não) — liga a "% de conversas com intenção de encontro".
9. Você usou o plano de encontro / pedido de reserva? O que atrapalhou? — liga a "reservas solicitadas/confirmadas".

### D. Segurança
10. Você se sentiu seguro(a) usando o app? (1–5)
11. Sabia como denunciar ou bloquear alguém? (sim/não)
12. Algo te deixou desconfortável? (texto livre, opcional)

### E. Retenção e valor
13. Com que frequência você abriu o app? (diariamente / algumas vezes por semana / raramente)
14. Você continuaria usando depois do teste? (1–5) — proxy de retenção (D30 não cabe em 14 dias; HIPÓTESE: usar retorno em D7/D14 como sinal antecipado).
15. Recomendaria a um amigo solteiro? (0–10)
16. Como você ficou sabendo do teste? — base para CAC real.

### F. Problemas
17. Encontrou erro ou travamento? Descreva o que fez, o que esperava e o que aconteceu.
18. Modelo do celular e versão do Android (opcional).

### Mapeamento com métricas (Pitch v3 / US-33)

| Métrica do beta | Fonte no app (US-33, pseudonimizada) | Pergunta |
|---|---|---|
| Conclusão do onboarding | `onboarding_concluido` | 1–3 |
| Matches | `match` | 5 |
| % de matches com conversa | `primeira_mensagem` / `match` | 7 |
| % de conversas com intenção de encontro | `proposta_encontro` / `primeira_mensagem` | 8 |
| Reservas solicitadas/confirmadas | `reserva_confirmada` | 9 |
| Retenção D30 | painel admin (D30, M5-03 PROPOSTA) | 13–14 (proxy) |
| CAC real | — (fora do app) | 16 |

Os números do painel admin usam k = 5 (M5-04, PROPOSTA): com menos de 5 pessoas num grupo, o painel não mostra o valor. Com 15–20 testadores, alguns cortes vão aparecer suprimidos; isso é esperado.

## 4. Triagem de bugs

1. **Entrada:** formulário (seção F), mensagens no canal de suporte e relatórios de "pré-lançamento" da Play Console.
2. **Registro:** uma issue no GitHub por defeito, **sem dados pessoais** (sem e-mail, nome, foto ou print de conversa real). Usar descrição do passo a passo e dados sintéticos para reproduzir.
3. **Severidade:**
   - **P1:** perda de dados, vazamento, falha de segurança/privacidade, app não abre, login impossível. Corrigir em até 24 h; pausar convites se necessário.
   - **P2:** jornada principal quebrada (onboarding, match, chat, plano, exclusão de conta). Corrigir no ciclo da semana.
   - **P3:** visual, texto, melhoria. Backlog.
4. **Fluxo de correção:** igual ao `CLAUDE.md` — branch curta, PR, QA, Gatekeeper `APPROVED`, CI verde, autorização humana para merge e para novo envio de AAB.
5. **Incidente de segurança ou privacidade:** seguir o rollback do runbook (etapa 8) e avaliar com o jurídico a comunicação à ANPD e aos titulares.

## 5. Critérios de saída

Para pedir acesso à produção (decisão do usuário):

- [ ] 12 testadores inscritos de forma contínua nos últimos 14 dias no momento do pedido (exigência da Play).
- [ ] Nenhum P1 aberto; nenhum P2 aberto nas jornadas de onboarding, match, chat e exclusão de conta.
- [ ] ≥ 70% dos testadores concluíram o onboarding (PROPOSTA).
- [ ] Pelo menos 1 encontro planejado ou reserva confirmada durante o teste (PROPOSTA; sinal mínimo do pilar "encontro").
- [ ] Média ≥ 4 em "sentiu-se seguro(a)" (PROPOSTA).
- [ ] Política de privacidade, termos e declaração de segurança de dados revisados.
- [ ] Relatório do teste com métricas, feedbacks e mudanças feitas (a Play pergunta isso no pedido de produção).

As metas numéricas acima são PROPOSTA até o usuário confirmar.

## 6. Depois do teste

- Agradecer e avisar os testadores; oferecer a exclusão das contas de teste.
- Excluir a lista de e-mails dos testadores quando não for mais necessária (LGPD).
- Atualizar `docs/STATUS.md` com o resultado e o pedido de aprovação para produção.
