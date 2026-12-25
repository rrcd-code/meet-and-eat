> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Texto técnico de partida, escrito a partir do repositório (inventário LGPD, migrações, DECISION-LOG, página `/excluir-conta`). Não é parecer jurídico. Cada `[LACUNA L-xx]` está detalhada em `CHECKLIST-REVISAO-JURIDICA.md` e precisa de decisão antes da publicação. Prazos marcados como PROPOSTA não foram aprovados.
>
> **Atualização M10 (2026-12-23, D-24 — preparar publicação sem gasto):** inclui o que entrou depois do M6 — papéis do restaurante e cardápio (M8-A), surpresa com consentimento (M8-C, D-20), perfil completo, respostas do perfil, curtida com comentário, limite diário e jogo de perguntas (M9-A1/A2, D-21/D-22), moderação com revisão de 30 dias (M9A1-03) e a retirada do áudio (D-23). Cada linha nova cita a migração ou a decisão de origem. Nada aqui promete função que não está implementada.
>
> **Atualização M14-A1 (2026-12-25, D-42..D-50; texto PROPOSTA, L-M14-6):** faixas de preço (uma ou mais, com troca rápida no Descobrir), a faixa só conta na compatibilidade quando as duas pessoas a mostram (D49-01), restaurantes sugeridos depois do match só pelas faixas e restrições de quem vê (D47-01, D48-01), cinco restrições novas (D-43) e fim do campo "Tem filhos?" (D47-02). Revisão jurídica externa antes do beta (OQ-09).

# Política de Privacidade do Meet & Eat

- Versão: `[VERSÃO — a definir; deve ser a mesma gravada no aceite do app]` **[LACUNA L-23 · OQ-13]**
- Vigente a partir de: `[DATA — a definir]`

## 1. Quem somos (controlador)

O Meet & Eat é um aplicativo Android que conecta pessoas solteiras de Recife e região metropolitana por meio da gastronomia, com sugestão de restaurantes parceiros, cardápio, pedido de reserva e, se as duas pessoas quiserem, uma surpresa combinada com o restaurante. Restaurantes parceiros e a administração usam um painel web separado.

- Controlador dos dados: `[NOME/CPF ou CNPJ do controlador — a definir]` **[LACUNA L-01]**
- Contato de privacidade e suporte: `[E-MAIL DE SUPORTE — a informar pelo dono]` **[LACUNA L-02 · canal = e-mail (D41-04); endereço PENDENTE do dono]**
- Encarregado pelo tratamento de dados (DPO): `[ENCARREGADO — a definir]` **[LACUNA L-03]**

## 2. Quem pode usar

O Meet & Eat é **exclusivamente para maiores de 18 anos**. Pedimos a data de nascimento no cadastro; se ela indicar menos de 18 anos, a conta é bloqueada e não aparece para ninguém. Outras pessoas podem denunciar um perfil que "parece menor", e a moderação pode banir a conta. Ver também a seção 10.

## 3. Dados que tratamos

Só listamos aqui dados que o app realmente coleta hoje (conferido nas migrações do banco, `supabase/migrations/`).

### 3.1 Conta e perfil básico

| Dado | Como é coletado | Quem vê | Origem |
| --- | --- | --- | --- |
| E-mail | Login por código de 6 dígitos enviado ao e-mail (não usamos senha) | Só o sistema e a administração | `foundation` |
| Data de nascimento | Cadastro; não pode ser alterada pelo app depois **[LACUNA L-28]** | Outras pessoas veem **só a idade** | `onboarding` |
| Nome de exibição | Cadastro | Pessoas do app | `onboarding` |
| Fotos do perfil (1 a 6) | Galeria do aparelho; o app **remove os metadados (EXIF, inclusive localização GPS)** e reduz a foto antes do envio | Pessoas do app | `onboarding`, ADR-008 |
| Gênero e "quero conhecer" | Cadastro, com autorização específica | **Só o sistema**: nunca aparece no perfil, não é mostrado à administração como rótulo e nunca vai para restaurantes | `onboarding` |
| Bairro (opcional) | Cadastro | Só o sistema; nunca exibido a outras pessoas | `onboarding` |
| Gostos culinários, estilo de saída, faixas de preço (uma ou mais; você troca no Perfil ou no botão "Minha faixa" do Descobrir, e a troca vale até você mudar de novo) | Cadastro | Outras pessoas veem os motivos da compatibilidade (ex.: "vocês gostam de comida japonesa") e, com "Mostrar no perfil" ligado, a lista de cozinhas e estilos (com os em comum destacados) e as faixas de preço (desligadas até você ligar). **As faixas só contam na compatibilidade quando você e a outra pessoa deixam a faixa visível**; oculta, ela não muda a sua pontuação com ninguém. Os restaurantes sugeridos depois do match usam só as **suas** faixas: a outra pessoa não descobre as suas pela lista. Ver seção 3.2 | `onboarding`, `m11c1_profile_food`, `m14b_price_children_dietary` **[LACUNA L-40]** |
| Restrições alimentares (opcional; ex.: vegano, pescetariano, halal, kosher, sem açúcar, alergias como a peixe, soja ou castanhas e nozes) | Cadastro, com autorização específica | **Só o sistema e você**; nunca outras pessoas nem restaurantes. Depois do match, os restaurantes sugeridos para você são filtrados só pelas **suas** restrições; as da outra pessoa não entram, e as suas não mudam a lista dela. Também servem, só para você, no filtro "Compatível comigo" do cardápio | `onboarding`, `p3_hardening_2`, US-36, `m14b_price_children_dietary` |
| Restaurantes favoritos (opcional, até 5) | Cadastro | Usados na compatibilidade. Depois de um match, e só com "Mostrar no perfil" ligado, a outra pessoa vê os favoritos que vocês dois marcaram (até 3). Ninguém vê a sua lista inteira | `onboarding`, `m11c1_profile_food` **[LACUNA L-40]** |
| Disponibilidade semanal (dias e períodos) e distância máxima | Cadastro | Outras pessoas veem só coincidências (ex.: "ambos livres na sexta à noite"; com "Mostrar no perfil", até 3 dias e períodos em comum). Nunca a agenda inteira nem horário exato | `onboarding`, `m11c1_profile_food` **[LACUNA L-40]** |
| Localização aproximada | Permissão de localização do Android, **só aproximada e só com o app em uso**; o servidor arredonda para cerca de 1 km e guarda só a última posição (sem histórico) | Outras pessoas veem só a distância arredondada (ex.: "a 3 km"); ninguém vê onde você está | `discovery_match`, ADR-007 |

### 3.2 Perfil completo (M9, D-21/D-22)

| Dado | Obrigatório? | Quem vê | Origem |
| --- | --- | --- | --- |
| **Intenção** (namoro sério, casual, amizade, ainda descobrindo) | **Sim** | **Sempre visível** no seu perfil. Quem escolhe "amizade" só vê e só é visto por quem também escolheu amizade | `m9a1_profiles_likes`, D22-01 |
| **Respostas do perfil** (1 a 3 perguntas escritas por nós; texto de até 200 caracteres) | Ao menos 1 resposta | Pessoas que podem ver o seu perfil | `m9a1_profiles_likes` (`profile_prompt_answers`, `profile_rules`) |
| **Detalhes opcionais**: bebida, cigarro e atividade física (nunca / às vezes / frequente), altura, signo, planos de ter filhos (seis opções, entre elas "Tenho filhos e quero mais" e "Prefiro não dizer", que não aparece no perfil), profissão (texto livre de até 40 caracteres), escolaridade | Não | Pessoas que podem ver o seu perfil, **só os campos com "Mostrar no perfil" ligado**. Ao preencher, o campo começa visível; você pode escondê-lo a qualquer momento **[LACUNA L-31]** | `m9a1_profiles_likes` (`profile_details.hidden_fields`) |
| Filtro de intenção da descoberta (opcional, desligado por padrão) | Não | **Só você** | `m9a1_profiles_likes` (`discovery_filters`) |
| Contador de curtidas do dia (limite de 25 por dia, virada à meia-noite de Recife) | — | Só você e o sistema | `m9a1_profiles_likes` (`daily_like_counters`); só o dia atual é guardado (D-25, `m10e_db_hardening`) |
| **Gostos no perfil** (M11, D-26/D-28/D-29): cozinhas, estilo de saída, faixa de preço, horários em comum e restaurantes favoritos em comum | Não (você escolhe em Perfil > "O que aparece no perfil") | Pessoas que podem ver o seu perfil, **só os itens com "Mostrar no perfil" ligado**. Contas criadas a partir desta versão começam com cozinhas, estilo, horários em comum e favoritos em comum visíveis (avisado no cadastro) e a **faixa de preço oculta**; contas anteriores começam com tudo oculto. Horários: só até 3 coincidências, por período. Favoritos: só depois do match e só os em comum (até 3). Desligar vale na próxima vez que alguém abrir o seu perfil. Restaurantes e a administração não recebem esses dados por esse caminho; uma cópia do que estava visível entra na denúncia do perfil (seção 3.6) | `m11c1_profile_food` (`profile_food_visibility`, `set_food_visibility`) **[LACUNA L-40]** |

Não coletamos resposta em **áudio**: a função foi adiada (D-23) e a permissão de microfone continua bloqueada no app. Se voltar, esta política será atualizada antes **[LACUNA L-26]**.

### 3.3 Interações, conversa e encontros

| Dado | Como é coletado | Quem vê | Origem |
| --- | --- | --- | --- |
| Curtidas e "passar" | Uso do app | Só quem curtiu ou passou vê as próprias ações. Uma curtida simples só fica visível ao outro lado quando vira match | `discovery_match` |
| **Curtida com comentário** (você curte uma foto ou uma resposta e pode escrever até 140 caracteres, antes do match) | Uso do app | **A pessoa que recebe** vê a sua curtida em destaque, com o comentário e a foto/resposta curtida. Depois do match, o comentário aparece no topo da conversa para os dois. A administração pode ver os comentários enviados por uma conta, para moderação e denúncias, com acesso registrado em auditoria (seção 3.6) | `m9a1_profiles_likes` (`like_comments`), US-64/65 **[LACUNA L-34]** |
| Matches | Uso do app | Só as duas pessoas do match | `discovery_match` |
| Bloqueios | Uso do app | Só quem bloqueou; a pessoa bloqueada não é avisada | `discovery_match` |
| Mensagens do chat (só texto, só após match mútuo) | Uso do app | Só os dois participantes; a administração não lê conversas, exceto as cópias de evidência de denúncia e a cópia de conversas de conta excluída (seção 7) | `chat_account` |
| **Jogo de perguntas no chat** (uma pessoa escolhe uma pergunta da nossa lista; as duas respondem com até 200 caracteres) | Uso do app | Entre as pessoas do app, só os dois do match. **A resposta da outra pessoa só aparece depois que as duas responderem** (revelação ao mesmo tempo). A administração pode ver respostas na fila de revisão (de quem está em revisão) e a cópia guardada numa denúncia (seção 3.6) | `m9a2_icebreaker_game` **[LACUNA L-35]** |
| Propostas de encontro e pedidos de reserva | Uso do app | Os dois participantes; o restaurante vê o mínimo (seção 5) | `reservations` |
| **Surpresa para o encontro** (tipo de uma lista fechada — ex.: aniversário, comida específica, pedido de namoro, música —, observação curta para o restaurante, prato opcional do cardápio; e, do convidado, limites de uma lista fechada e uma observação curta) | Uso do app, só em reserva confirmada | Ver seção 3.4 | `m8c_surprise`, `m8_d20_surprise_adjustments` **[LACUNA L-30]** |
| Denúncias (categoria, descrição opcional e cópia do conteúdo denunciado como evidência) | Quando você denuncia alguém | Só a administração (seção 3.6); quem denunciou não aparece para quem é denunciado | `discovery_match`, `admin_trust`, `m9a1_profiles_likes`, `m9a2_icebreaker_game` |
| Advertências, suspensões, banimentos, bloqueio do recurso de surpresa | Moderação | Só a administração **[LACUNA L-24 · M5-07]** | `admin_trust`, `m8c_surprise` |
| Conteúdo ocultado pela moderação e "revisão" de 30 dias (seção 3.5) | Moderação | Você vê "Em análise" no seu conteúdo; os outros deixam de vê-lo | `m9a1_profiles_likes` (M9A1-03) **[LACUNA L-32]** |
| Registros de aceite (termos, privacidade, autorizações) com versão e data | Cadastro | Sistema | `onboarding` |
| Eventos de uso com identificador pseudônimo (cadastro concluído, match, primeira mensagem, proposta de encontro, reserva confirmada) | Uso do app | A administração vê só números agregados, com supressão de grupos pequenos | `onboarding`, `admin_trust` (M5-04) |
| Registros de segurança e auditoria | Ações administrativas e de segurança | Só a administração | `admin_trust` |
| **Notificações (avisos no celular)** — identificador do aparelho para avisos (token do Firebase Cloud Messaging), data do registro e do último uso; suas escolhas de avisos (por tipo, o que aparece na tela bloqueada, horário de silêncio); fila de avisos **sem conteúdo** (só o tipo do evento) | Quando você ativa os avisos no app (com a permissão do Android) e quando algo acontece na sua conta | Ninguém entre as pessoas do app. O texto do aviso é sempre genérico: por padrão "Novidade no Meet & Eat", ou só o tipo ("Você tem uma nova mensagem"), se você escolher — **nunca nomes, mensagens, comentários, restaurantes ou a surpresa**. A administração vê só contagens por dia, sem pessoas | `m11p1_push` (D-26, D-32) **[LACUNA L-26]** |

### 3.4 Surpresa: quem vê o quê

A surpresa só existe numa reserva já confirmada pelo restaurante. Regras implementadas em `m8c_surprise` e `m8_d20_surprise_adjustments` (D-18, D-19, D-20):

| Quem | O que vê |
| --- | --- |
| Quem prepara a surpresa (criador) | Tudo o que escreveu, o status, os limites e a observação do convidado, e o motivo se o restaurante recusar |
| Convidado | **Só que existe uma surpresa** e o status. Nunca o tipo, o prato nem a observação do criador. Ele escolhe aceitar ou recusar e pode marcar limites (ex.: "nada em público"); o campo avisa que o restaurante e o criador vão ler a observação dele. Pode revogar até 2 h antes (PROPOSTA, OQ-D18-05) |
| Restaurante (dono, gerente e funcionário) | **Só depois do aceite do convidado:** tipo, limites, observações já filtradas, prato e horário, com a indicação "para o titular da reserva" ou "para o acompanhante". **Nenhum nome além do primeiro nome de quem pediu a reserva** (que o restaurante já recebe), nem identificador, foto, perfil, conversa, restrições alimentares ou data de nascimento de ninguém. Só dono e gerente aceitam ou recusam |
| Administração | Pode abrir qualquer surpresa (tipo, observações, limites, prato, status e histórico) para moderação, denúncias e suporte, e ocultar observações ou cancelar a surpresa. Cada acesso fica registrado em auditoria (seção 3.6) |

O servidor recusa links, e-mails, telefones e @perfis nas observações. Pedimos que ninguém escreva dados sensíveis (religião, saúde, orientação) nelas.

### 3.5 Moderação de conteúdo (M9A1-03 — PROPOSTA)

- A administração pode ocultar uma resposta do perfil, a profissão, a bio, um comentário de curtida, uma resposta do jogo, um item do cardápio ou uma observação de surpresa, sempre com registro em auditoria.
- Depois que um conteúdo seu é ocultado, você fica **em revisão por 30 dias**: textos livres novos ou editados nascem ocultos até uma pessoa da administração aprová-los. Você vê "Em análise"; os outros não veem nada.
- Guardamos uma **impressão do texto ocultado** (minúsculas, sem acentos nem pontuação) para que o mesmo texto não volte em outro lugar. Hoje essa impressão só é apagada se a administração aprovar o texto ou se você excluir a conta **[LACUNA L-32]**.
- Não usamos moderação automática por inteligência artificial nem serviços externos de moderação. A regra acima é fixa, e a decisão de reexibir é sempre humana.

### 3.6 O que a administração da plataforma pode ver

Contas com papel de administração usam o painel web. Hoje o banco permite à administração (funções `admin_*` das migrações `admin_trust`, `m8c_surprise`, `m9a1_profiles_likes` e `m9a2_icebreaker_game`):

| O quê | Quando / finalidade | Registro |
| --- | --- | --- |
| Lista e detalhe de denúncias, com a cópia guardada como evidência (mensagens, cópia do perfil, respostas reveladas do jogo e a de quem denunciou, cópia da surpresa) — **sem** mostrar quem denunciou | Análise de denúncias | `report_viewed`, `report_surprise_viewed` |
| Conteúdo escrito de **qualquer conta**: respostas do perfil, bio, profissão e comentários de curtida enviados, com o estado de moderação | Moderação e análise de conta, **mesmo sem denúncia** | `profile_content_viewed` |
| Fila de revisão: respostas do perfil, bio, profissão, comentários e respostas do jogo pendentes ou ocultados | Moderação (revisão de 30 dias) | `review_queue_viewed` |
| Fotos do perfil de qualquer conta (para remover as impróprias) | Moderação | `photo_removed` ao remover |
| Surpresas de um restaurante e o detalhe de qualquer surpresa | Moderação, denúncias e suporte, **mesmo sem denúncia** | `surprises_listed`, `surprise_viewed` |
| Restaurantes, equipe, cardápio, pedidos de reserva | Operação e moderação do painel | Alterações auditadas |
| Métricas agregadas (eventos pseudônimos, k = 5) | Medir o beta | `metrics_viewed` |
| Status da conta (ativa, suspensa, banida), advertências e ações de moderação | Moderação | Auditadas |

A administração **não** lê conversas do chat fora da cópia de denúncia e do arquivo de conta excluída, não vê gênero, "quero conhecer" nem restrições alimentares como rótulo, e não vê respostas do jogo não reveladas fora da fila de revisão e da denúncia. Decisão do controlador (D-25, 2026-12-23): o acesso ao conteúdo da conta e às surpresas **continua sem exigir denúncia**, e cada leitura fica registrada (auditoria). A avaliação de necessidade (art. 6º, III) segue com o jurídico (L-39).

### 3.7 Restaurantes parceiros (painel web)

| Dado | Quem vê | Origem |
| --- | --- | --- |
| E-mail e papel (dono, gerente ou funcionário) de quem opera o painel | A administração e a equipe do mesmo restaurante | `m8a_roles_menu` (M8A-01) |
| Convites de equipe (e-mail convidado, papel, status, validade de 7 dias) | Dono e gerente do restaurante, a administração | `m8a_roles_menu` (M8A-03) **[LACUNA L-36]** |
| Cardápio (itens, preços, etiquetas, fotos opcionais) | **Público** dentro do app para contas ativas; as fotos ficam num armazenamento de leitura pública e não podem mostrar pessoas identificáveis | `m8a_roles_menu` (M8A-06) **[LACUNA L-37]** |

**Não coletamos:** senha, telefone, contatos da agenda, câmera, microfone, áudio, localização precisa ou em segundo plano, identificadores de publicidade. O app **não tem anúncios** nem ferramentas externas de analytics. Relatório de falhas ainda não existe; se for adotado, esta política será atualizada antes **[LACUNA L-26]**. As notificações estão descritas na seção 3.3 (D-26, D-32).

### Dados sensíveis

Tratamos dados que a LGPD (art. 5º, II, e art. 11) considera sensíveis ou que podem revelá-los:

1. **Gênero e "quero conhecer"** (podem revelar orientação sexual): usados só para mostrar pessoas compatíveis. Hoje o app pede uma autorização específica, e sem ela não é possível concluir o cadastro; ela pode ser revogada em "Privacidade e dados". **[LACUNA L-04 · OQ-11]**
2. **Restrições alimentares** (podem revelar religião ou saúde; ex.: "Pescetariano" ou "Sem açúcar", que não cita nenhuma doença): opcionais, usadas **só para filtrar restaurantes e destacar pratos para você, nunca para escolher pessoas**, com autorização específica que pode ser revogada (as restrições são apagadas). **[LACUNA L-05]**
3. **Campos que podem ser lidos como hábitos de saúde ou vida privada** (bebida, cigarro, atividade física, planos de ter filhos): opcionais e com controle de visibilidade. A classificação como sensível está em análise. **[LACUNA L-31 · OQ-D21-08]**
4. **Textos livres** (respostas do perfil, comentários, respostas do jogo, observações da surpresa) podem conter dados sensíveis que a própria pessoa escreveu. **[LACUNA L-30 · L-31]**

## 4. Para que usamos e com qual base legal

| Finalidade | Dados | Base legal (PROPOSTA do inventário técnico) |
| --- | --- | --- |
| Criar e manter sua conta, login | E-mail, registros de aceite | Execução de contrato (art. 7º, V) |
| Confirmar maioridade e mostrar idade | Data de nascimento | Execução de contrato + proteção de menores **[LACUNA L-06]** |
| Montar seu perfil | Nome, fotos, intenção, respostas, detalhes opcionais | Execução de contrato **[LACUNA L-31]** |
| Mostrar seus gostos no perfil (finalidade nova, M11) | Cozinhas, estilo, faixa de preço (se ligada), horários em comum, favoritos em comum após o match | Execução de contrato, com controle por item e aviso no cadastro (PROPOSTA) **[LACUNA L-40]** |
| Sugerir pessoas e explicar a compatibilidade | Gostos, estilo, faixas de preço (só quando as duas pessoas mostram a faixa), intenção, favoritos, disponibilidade, distância, filtro de intenção | Execução de contrato |
| Mostrar só pessoas com interesse recíproco | Gênero e "quero conhecer" | Consentimento específico (art. 11, I) — **[LACUNA L-04 · OQ-11]** |
| Filtrar restaurantes e destacar pratos compatíveis | Restrições alimentares e faixas de preço de quem vê a lista (nunca as da outra pessoa) | Consentimento específico (art. 11, I) — **[LACUNA L-05]** |
| Calcular distância e sugerir restaurantes | Localização aproximada, bairro | Consentimento (permissão do Android) — **[LACUNA L-07]** |
| Limitar curtidas por dia | Contador diário (só o dia atual, D-25) | Execução de contrato |
| Avisar no celular sobre match, mensagem, curtida com comentário, jogo, encontro e surpresa | Token do aparelho, escolhas de avisos, tipo do evento | Execução de contrato; você liga e desliga cada tipo e pode negar a permissão do Android (PROPOSTA) **[LACUNA L-26]** |
| Curtida com comentário, chat, jogo de perguntas | Comentários, mensagens, respostas do jogo | Execução de contrato **[LACUNA L-34 · L-35]** |
| Propostas, reservas, cardápio e surpresa | Propostas, pedidos, dados da surpresa | Execução de contrato; papel do restaurante a definir **[LACUNA L-20 · L-30]** |
| Segurança, denúncias, moderação, revisão de 30 dias e prevenção a fraudes e a menores | Denúncias, evidências, arquivo de conversas de contas excluídas, advertências, impressões de texto ocultado, auditoria | Legítimo interesse e exercício regular de direitos **[LACUNA L-08 · L-32]** |
| Medir o uso do beta (retenção em 30 dias e funil) | Eventos pseudônimos | Legítimo interesse, com este aviso **[LACUNA L-08]** |
| Operar o painel do restaurante | E-mail e papel da equipe, convites | Execução de contrato com o restaurante **[LACUNA L-20 · L-36]** |
| Cumprir obrigação legal de guarda de registros de acesso | Registros de acesso | Obrigação legal (Marco Civil da Internet) **[LACUNA L-13]** |

Não usamos seus dados para publicidade, não vendemos dados e não tomamos decisões por aprendizado de máquina. A compatibilidade é calculada por regras fixas e explicadas no próprio card (score de 0 a 100 com os 3 principais motivos).

## 5. Com quem compartilhamos

### Restaurantes parceiros

- **Reserva:** quando você e seu match pedem uma reserva, o restaurante recebe **somente o primeiro nome de quem pediu, o número de pessoas e a data/hora**. Se a conta for excluída, o restaurante passa a ver só "Cliente".
- **Surpresa:** só depois do aceite do convidado, o restaurante recebe o que está na seção 3.4, sem nenhum nome além do primeiro nome de quem pediu a reserva.
- O restaurante **nunca** recebe gênero, orientação, restrições alimentares, idade, fotos, localização, conversas, respostas do perfil, detalhes do perfil, comentários ou respostas do jogo.
- **[LACUNA L-20 · L-30]** — papel do restaurante na LGPD (controlador ou operador) e termo de parceria.

### Operadores (prestadores de serviço)

Planejados para o beta, **ainda não contratados** (D-24: nada contratado, sem gasto) **[LACUNA L-18]**:

| Prestador planejado | Função | Observação |
| --- | --- | --- |
| Supabase | Banco de dados, login, armazenamento das fotos (perfil e cardápio), funções do servidor | Região planejada: São Paulo (`sa-east-1`) |
| Provedor de e-mail (planejado: Resend) | Envio do código de login e dos convites de equipe do painel | Recebe o e-mail de destino |
| Hospedagem do painel e da página de exclusão (planejado: Cloudflare Pages) | Servir o painel web e a página `/excluir-conta` | Pode receber endereço IP de quem acessa |
| Google (Google Play) | Distribuição do app | Regido pela política do Google |
| Google (Firebase Cloud Messaging) — D-32 | Entregar os avisos no celular (o servidor envia direto ao Google, sem outros intermediários) | Recebe só o token do aparelho e o texto genérico do aviso; nenhum nome, mensagem ou id de pessoa. Projeto gratuito, ainda **não criado** (passo do dono, plano M11 §1.3) **[LACUNA L-26 · L-17]** |

### Outras pessoas do app

Veem apenas o que está na coluna "Quem vê" da seção 3.

### Autoridades

Quando houver obrigação legal ou ordem judicial. **[LACUNA L-13]**

## 6. Transferência internacional

O banco de dados está planejado no Brasil (São Paulo). Alguns prestadores (e-mail, hospedagem web, **entrega de avisos pelo Google/Firebase**) podem processar dados fora do Brasil. **[LACUNA L-17]** — confirmar onde cada prestador processa os dados e qual mecanismo do art. 33 da LGPD se aplica.

## 7. Por quanto tempo guardamos

"Rotina diária" = `private.purge_expired()`, que roda todo dia às 03:17 de Recife (M5-02) e grava as contagens na auditoria. Prazos marcados como PROPOSTA estão configurados no sistema, mas **ainda dependem de revisão jurídica**.

| Dado | Prazo implementado | Situação · origem |
| --- | --- | --- |
| Dados da conta e do perfil (inclui intenção, respostas, detalhes, filtro) | Até a exclusão da conta; ao excluir, são apagados na hora | Implementado · `m9a1_profiles_likes` (`profiles_m9_scrub_on_deleted`) |
| Contador diário de curtidas | Só o dia atual (dia de Recife); os dias anteriores são apagados na limpeza diária automática (D-25) | Resolvido no app (L-33) |
| Restrições alimentares | Até a exclusão da conta ou a retirada da autorização (são apagadas) | Implementado · `onboarding`, UX-3 |
| Localização aproximada | Só a última posição; sem histórico | Implementado |
| Token do aparelho para avisos | Até você sair da conta naquele aparelho, excluir a conta, o Google dizer que o token não vale mais, ou 60 dias sem uso do app | PROPOSTA · `m11p1_push` (`push_housekeeping`) |
| Fila de avisos (sem conteúdo) | 7 dias depois do envio ou descarte; aviso não entregue em 24 h é descartado | PROPOSTA · `m11p1_push` |
| Contagens de avisos (sem pessoa) | 400 dias | PROPOSTA · `m11p1_push` (`push_metrics`) |
| Curtidas com comentário | Somem junto com a curtida (desfazer), quando qualquer das duas pessoas bloqueia a outra (`blocks_remove_like_comments`) ou com a exclusão de qualquer das duas contas | Implementado · `like_comments` (cascata), `m9a1_profiles_likes` **[LACUNA L-34]** |
| Mensagens do chat | Até a exclusão da conta; ao excluir, o match e a conversa somem também para a outra pessoa (D-08) | Implementado |
| Mensagens de match desfeito | Ficam guardadas, fechadas para os dois | **[LACUNA L-12 · OQ-17]** |
| Jogo de perguntas | Apagado para os dois ao desfazer o match, bloquear ou excluir a conta; jogo que venceu sem as duas respostas é apagado 30 dias depois do prazo | Implementado · `m9a2_icebreaker_game` (`matches_delete_games_on_close`, `purge_expired`) **[LACUNA L-35]** |
| Surpresa: observações, limites e prato | Apagados **30 dias depois do horário da reserva** (surpresas encerradas), mesmo que a conta tenha sido excluída | PROPOSTA · `m8c_surprise` (`notes_retention_days` = 30) **[LACUNA L-30]** |
| Surpresa: status e histórico (sem conteúdo) | Junto com o pedido de reserva (12 meses) | PROPOSTA · `m8c_surprise`, M5-02 |
| Cópia das conversas de conta excluída (só administração) | 90 dias | PROPOSTA (M5-02) **[LACUNA L-09 · OQ-16 · M5-16]** |
| Denúncias e evidências (mensagens, cópia do perfil, cópia do jogo, cópia da surpresa) | Sem prazo definido; hoje fora da rotina de limpeza | **[LACUNA L-10 · M5-12]** |
| Revisão de 30 dias após ocultação | Termina 30 dias depois da última ocultação (ou antes, se a administração encerrar) | PROPOSTA · M9A1-03 |
| Impressões de texto ocultado | Até a administração aprovar o texto ou a exclusão da conta | **[LACUNA L-32]** |
| Pedidos de reserva (sem o nome após a exclusão) | 12 meses pela data do encontro | PROPOSTA (M5-02) **[LACUNA L-11]** |
| Eventos de uso pseudônimos | 13 meses | PROPOSTA (M5-02) **[LACUNA L-11 · OQ-15]** |
| Registros de auditoria e de acesso | 6 meses (proposta do inventário); hoje fora da rotina de limpeza | **[LACUNA L-13 · M5-12]** |
| Propostas de encontro, advertências, bloqueio do recurso de surpresa, convites de equipe vencidos, arquivos de foto sem registro | Hoje fora da rotina de limpeza | **[LACUNA L-14 · M5-12 · L-36]** |
| Bloqueios | Apagados junto com a conta (conferido: `on delete cascade` em `discovery_match`) | **[LACUNA L-15]** |
| Contas de menor, suspensas ou banidas | Não podem ser excluídas pelo próprio titular; pedido pelo suporte | **[LACUNA L-16 · OQ-18]** |

## 8. Seus direitos e como exercê-los

Pela LGPD (art. 18), você pode pedir: confirmação do tratamento, acesso, correção, anonimização ou eliminação de dados desnecessários, portabilidade, informação sobre compartilhamento, revogação do consentimento e revisão de decisões tomadas unicamente com base em tratamento automatizado.

Como fazer hoje (implementado no UX-3 e no M9-B):

- **Ver e corrigir no app:** aba Perfil edita fotos, nome, gênero e "quero conhecer", bairro, gostos, restrições, favoritos, disponibilidade, raio, intenção, respostas do perfil e detalhes (com "Mostrar no perfil"). A data de nascimento não é editável **[LACUNA L-28]**.
- **Revogar autorizações:** Perfil > "Privacidade e dados" (gênero e restrições alimentares).
- **Excluir a conta pelo app:** Perfil > "Privacidade e dados" > "Excluir minha conta".
- **Excluir a conta sem o app:** página `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` (login por código no e-mail).
- **Pedir cópia dos dados (portabilidade), contestar uma ocultação da moderação e demais direitos:** pelo `[E-MAIL DE SUPORTE — a informar pelo dono]`. **[LACUNA L-02 · L-25 · L-27]** — o app não tem exportação de dados nem botão de contestação.
- Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).

Prazo de resposta: `[PRAZO — a definir com o jurídico]` **[LACUNA L-27]**.

## 9. Segurança

Medidas já implementadas no código (a confirmar no ambiente hospedado):

- Conexões criptografadas (HTTPS) entre o app, o painel e o servidor.
- Login sem senha, por código de uso único no e-mail.
- Regras de acesso no banco (RLS e funções com recorte por papel): cada pessoa lê só o que é dela; um restaurante não vê dados de outro; dono, gerente e funcionário têm permissões diferentes; o convidado da surpresa não recebe o conteúdo dela por nenhum caminho; a resposta do jogo não sai antes da revelação; testes automáticos de acesso cruzado.
- Localização arredondada no servidor, sem coordenadas enviadas a outras pessoas (proteção contra trilateração).
- Fotos sem metadados de localização (perfil e cardápio).
- Filtro de contatos (links, e-mails, telefones, @) em textos livres; limite conhecido: ofuscações passam e dependem de denúncia.
- Métricas com identificador pseudônimo e supressão de grupos com menos de 5 pessoas.
- Ações administrativas auditadas; quem denunciou não é ligado à denúncia na tela da administração.
- Chaves e segredos fora do repositório.

Resposta a incidentes: **[LACUNA L-19]** — plano de resposta e comunicação à ANPD e aos titulares a definir.

## 10. Crianças e adolescentes

O app não é destinado a menores de 18 anos. Ao identificar uma conta de menor (pela data de nascimento ou por denúncia), ela é bloqueada ou banida. **[LACUNA L-16 · OQ-18]** — quais dados de conta de menor são guardados, por quanto tempo e como o responsável pode pedir a exclusão.

## 11. Mudanças nesta política

Quando esta política mudar, publicaremos a nova versão com a data de vigência e pediremos novo aceite quando a lei exigir. A versão aceita fica registrada com data. **[LACUNA L-23 · OQ-12/OQ-13]** **[LACUNA L-29]** — o app ainda não tem mecanismo para avisar sobre mudanças nem para pedir novo aceite.

## 12. Contato

`[E-MAIL DE SUPORTE — a informar pelo dono]` · Controlador: `[NOME/CPF ou CNPJ do controlador — a definir]`

Foro e legislação: lei brasileira. `[FORO — a definir]` **[LACUNA L-22]**
