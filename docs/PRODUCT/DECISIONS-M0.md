# Decisões de produto — Marco 0

Data: 2026-12-11. Origem: diagnóstico `M0-00` + delegação do usuário ("pode resolver os conflitos").
Estado das decisões: **CONFIRMADO** = dito pelo usuário; **ADOTADO** = resolvido pelo Orquestrador por delegação, vale até o usuário mudar.

## Decisões do usuário (CONFIRMADO)
| ID | Decisão |
|---|---|
| D-01 | Desenvolver **somente Android** por enquanto. iOS fica para depois do beta Android. |
| D-02 | Seguir com o app **sem executar o roadmap de validação** do Pitch v3 (entrevistas, pesquisa, testes de protótipo). Risco aceito (ver R-VAL). |
| D-03 | GitHub **sem aprovação obrigatória** de PR. QA e Gatekeeper continuam obrigatórios como processo, via relatórios no PR. |
| D-04 | Pitch v3.0 é a referência de produto vigente; v1 ("Bite") e v2 ficam como histórico. |
| D-05 | Stack aprovada: Expo + React Native + TypeScript (Android), Supabase, painel React + Vite (ADR-001 a 010). |
| D-06 | Licença: todos os direitos reservados (repositório público só para consulta). |
| D-07 | Conta Google Play será criada pelo usuário apenas na hora de publicar. |
| D-09 | Usuário aprovou seguir com o Marco 0 e o Marco 1 ("pode começar a fazer", 2026-12-11 01:32) e a stack/licença ("pode continuar", 02:03). |
| D-10 | Usuário autorizou o Orquestrador a fazer os merges de PRs aprovados e a seguir desenvolvendo sem nova aprovação a cada marco ("dou todas as autorizações", 2026-12-11 02:43). Gastos, contas externas e publicação continuam exigindo aprovação. |
| D-11 | ADOTADO (aceite implícito: o usuário disse "pode continuar o desenvolvimento" em 2026-12-11 11:17, com o M4 apresentado como próximo passo; aguarda confirmação explícita): pedido de reserva (US-19 a US-24) sai do Marco 3 e vai para o Marco 4, junto com o painel do restaurante que confirma o pedido. |
| D-08 | ADOTADO (PO/Orquestrador, autorização geral do usuário em 2026-12-11): ao concluir a exclusão de conta, o match e a conversa somem também para o outro participante (exclusão completa, LGPD). Substitui o critério "mostrar conta removida" do US-04. Revisável. |

## Conflitos resolvidos (ADOTADO)
| OQ | Decisão | Motivo |
|---|---|---|
| OQ-01 Restaurantes no MVP | MVP com **restaurantes curados pelo admin** + **pedido de reserva** que o restaurante confirma/recusa num **painel web simples** (um papel: operador do restaurante). Mesas, gerente/funcionário, ocorrências completas e mapa de mesas → Marco 4. Modelo de dados já nasce multi-restaurante com RBAC. | v3 prevê painel simples; piloto pequeno (5–10 restaurantes); o módulo completo é grande demais para o primeiro MVP. |
| OQ-02 Chat | **Incluído**: chat de texto 1:1 só após match mútuo, com bloquear e denunciar. Sem mídia, áudio ou vídeo. | KPI central do v3 é "matches que viram conversa". |
| OQ-03 Score | Score 0–100 por regras, pesos iniciais configuráveis no servidor: gastronomia 35, estilo de saída 20, intenção de relacionamento 15, disponibilidade 15, faixa de preço 10, distância 5. App mostra os 3 principais motivos. | v3 lista os critérios sem pesos; pesos ajustáveis após o beta. |
| OQ-04 Agenda | Disponibilidade é **fator do score, não filtro rígido**. Perfis sem janela em comum aparecem com aviso. | Filtro rígido esvazia um piloto pequeno. |
| OQ-05 Onboarding | 5 passos: (1) dados básicos, fotos, 18+ e quem quer conhecer; (2) gostos culinários e estilo de saída; (3) restrições alimentares (opcional); (4) até 5 restaurantes favoritos (opcional); (5) disponibilidade e raio. | Resolve "5 passos" com 4 itens no v3. |
| OQ-06 Gênero/orientação | Coletar **gênero** (mulher / homem / não binário) e **"quero conhecer"** (múltipla escolha: mulheres, homens, pessoas não binárias) com consentimento explícito. Nunca exibido como rótulo público e nunca enviado a restaurantes. | Necessário para a descoberta; dado sensível (LGPD art. 11). |
| OQ-06b Restrições | Restrições alimentares **filtram restaurantes**, não pessoas. Opcionais, privadas, nunca compartilhadas. | Evita discriminação e uso desnecessário de dado sensível (religião/saúde). Ajusta o v3. |
| OQ-07 Interfaces | App **Android** para usuários; **painel web** para restaurante e admin. | Restaurante não precisa instalar o app de encontros. |
| OQ-08 Validação | Sem pesquisa prévia; o **beta fechado Android** passa a ser a validação (métricas do v3: D30, match→conversa, intenção de encontro, reservas). | D-02. |
| OQ-09 Equipe | Operação solo do usuário com agentes de IA. Revisão jurídica externa de termos/privacidade **antes do beta**. | — |
| OQ-11 Base legal de gênero/"quero conhecer" | OPEN QUESTION para o jurídico (ver inventário LGPD) | Consentimento obrigatório pode não ser livre |
| OQ-10 Nome | Nome oficial **Meet & Eat**; repositório `meet-and-eat`. "Meat&Eat" é só o nome da pasta. | — |

## Escopo do MVP (Android)
Dentro: cadastro/login, 18+, onboarding gastronômico, descoberta com score explicável, like/pass, match mútuo, chat de texto, sugestão de restaurantes compatíveis, pedido de reserva, painel web do restaurante (confirmar/recusar), admin básico (cadastrar restaurantes, ver denúncias), denúncia, bloqueio, exclusão de conta, orientações de encontro seguro.
Fora até nova aprovação: iOS, planos pagos, B2B pago, ML, videochamada, verificação documental, SOS/Safe Date, mapa de mesas, gerente/funcionário, eventos.

## Riscos aceitos
- **R-VAL:** construir sem validação prévia pode gerar produto sem aderência. Mitigação: MVP pequeno, beta fechado com métricas, decisão de continuar após o beta.
