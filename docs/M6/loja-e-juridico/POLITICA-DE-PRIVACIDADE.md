> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Texto técnico de partida, escrito a partir do repositório (inventário LGPD, migrações, DECISION-LOG, página `/excluir-conta`). Não é parecer jurídico. Cada `[LACUNA L-xx]` está detalhada em `CHECKLIST-REVISAO-JURIDICA.md` e precisa de decisão antes da publicação. Prazos marcados como PROPOSTA (M5-02) não foram aprovados.

# Política de Privacidade do Meet & Eat

- Versão: `[VERSÃO — a definir; deve ser a mesma gravada no aceite do app]` **[LACUNA L-23 · OQ-13]**
- Vigente a partir de: `[DATA — a definir]`

## 1. Quem somos (controlador)

O Meet & Eat é um aplicativo Android que conecta pessoas solteiras de Recife e região metropolitana por meio da gastronomia, com sugestão de restaurantes parceiros e pedido de reserva.

- Controlador dos dados: `[NOME/CPF ou CNPJ do controlador — a definir]` **[LACUNA L-01]**
- Contato de privacidade e suporte: `[CANAL DE SUPORTE — a definir]` **[LACUNA L-02 · OPEN QUESTION US-34/D-16]**
- Encarregado pelo tratamento de dados (DPO): `[ENCARREGADO — a definir]` **[LACUNA L-03]**

## 2. Quem pode usar

O Meet & Eat é **exclusivamente para maiores de 18 anos**. Pedimos a data de nascimento no cadastro; se ela indicar menos de 18 anos, a conta é bloqueada e não aparece para ninguém. Outras pessoas podem denunciar um perfil que "parece menor", e a moderação pode banir a conta. Ver também a seção 10.

## 3. Dados que tratamos

Só listamos aqui dados que o app realmente coleta hoje (conferido nas migrações do banco).

| Dado | Como é coletado | Quem vê |
| --- | --- | --- |
| E-mail | Login por código de 6 dígitos enviado ao e-mail (não usamos senha) | Só o sistema e a administração |
| Data de nascimento | Cadastro; não pode ser alterada pelo app depois **[LACUNA L-28]** | Outras pessoas veem **só a idade** |
| Nome de exibição | Cadastro | Pessoas do app |
| Fotos do perfil (1 a 6) | Galeria do aparelho; o app **remove os metadados (EXIF, inclusive localização GPS)** e reduz a foto antes do envio | Pessoas do app |
| Gênero e "quero conhecer" | Cadastro, com autorização específica | **Só o sistema**: nunca aparece no perfil, não é mostrado à administração como rótulo e nunca vai para restaurantes |
| Bairro (opcional) | Cadastro | Só o sistema; nunca exibido a outras pessoas |
| Gostos culinários, estilo de saída, faixa de preço, o que procura | Cadastro | Outras pessoas veem só os motivos da compatibilidade (ex.: "vocês gostam de comida japonesa") |
| Restrições alimentares (opcional; ex.: vegano, halal, kosher, alergias) | Cadastro, com autorização específica | **Só o sistema**; nunca outras pessoas nem restaurantes |
| Restaurantes favoritos (opcional, até 5) | Cadastro | Usados na compatibilidade |
| Disponibilidade semanal (dias e períodos) e distância máxima | Cadastro | Outras pessoas veem só coincidências (ex.: "ambos livres na sexta à noite") |
| Localização aproximada | Permissão de localização do Android, **só aproximada e só com o app em uso**; o servidor arredonda para cerca de 1 km e guarda só a última posição (sem histórico) | Outras pessoas veem só a distância arredondada (ex.: "a 3 km"); ninguém vê onde você está |
| Curtidas e "passar" | Uso do app | Só quem curtiu ou passou vê as próprias ações; a outra pessoa não vê. Uma curtida só fica visível ao outro lado quando vira match |
| Matches | Uso do app | Só as duas pessoas do match |
| Bloqueios | Uso do app | Só quem bloqueou; a pessoa bloqueada não é avisada, apenas deixa de ver quem a bloqueou |
| Mensagens do chat (só texto, só após match mútuo) | Uso do app | Só os dois participantes; a administração não lê conversas, exceto as cópias de evidência de denúncia (linha "Denúncias" abaixo) e a cópia de conversas de conta excluída (seção 7) |
| Propostas de encontro e pedidos de reserva | Uso do app | Os dois participantes; o restaurante vê o mínimo (seção 5) |
| Denúncias (categoria, descrição opcional, cópia das mensagens como evidência) | Quando você denuncia alguém | Só a administração; quem denunciou não aparece para quem é denunciado |
| Advertências, suspensões e banimentos | Moderação | Só a administração **[LACUNA L-24 · M5-07]** |
| Registros de aceite (termos, privacidade, autorizações) com versão e data | Cadastro | Sistema |
| Eventos de uso com identificador pseudônimo (cadastro concluído, match, primeira mensagem, proposta de encontro, reserva confirmada) | Uso do app | A administração vê só números agregados, com supressão de grupos pequenos |
| Registros de segurança e auditoria | Ações administrativas e de segurança | Só a administração |

Dados de quem opera um restaurante parceiro (e-mail e vínculo com o restaurante) são usados só para o acesso ao painel.

**Não coletamos:** senha, telefone, contatos da agenda, câmera, microfone, localização precisa ou em segundo plano, identificadores de publicidade. O app **não tem anúncios** nem ferramentas externas de analytics. Notificações push e relatório de falhas ainda não existem; se forem adotados, esta política será atualizada antes **[LACUNA L-26]**.

### Dados sensíveis

Tratamos dois grupos de dados que a LGPD (art. 5º, II, e art. 11) considera sensíveis ou que podem revelá-los:

1. **Gênero e "quero conhecer"** (podem revelar orientação sexual): usados só para mostrar pessoas compatíveis. Hoje o app pede uma autorização específica, e sem ela não é possível continuar o cadastro. **[LACUNA L-04 · OQ-11]** — a base legal está em análise, porque uma autorização obrigatória pode não ser considerada livre.
2. **Restrições alimentares** (podem revelar religião ou saúde): opcionais, usadas **só para filtrar restaurantes, nunca para escolher pessoas**, com autorização específica. **[LACUNA L-05]**

## 4. Para que usamos e com qual base legal

| Finalidade | Dados | Base legal (PROPOSTA do inventário técnico) |
| --- | --- | --- |
| Criar e manter sua conta, login | E-mail, registros de aceite | Execução de contrato (art. 7º, V) |
| Confirmar maioridade e mostrar idade | Data de nascimento | Execução de contrato + proteção de menores **[LACUNA L-06]** |
| Montar seu perfil | Nome, fotos | Execução de contrato |
| Sugerir pessoas e explicar a compatibilidade | Gostos, estilo, faixa de preço, intenção, favoritos, disponibilidade, distância | Execução de contrato |
| Mostrar só pessoas com interesse recíproco | Gênero e "quero conhecer" | Consentimento específico (art. 11, I) — **[LACUNA L-04 · OQ-11]** |
| Filtrar restaurantes | Restrições alimentares | Consentimento específico (art. 11, I) — **[LACUNA L-05]** |
| Calcular distância e sugerir restaurantes | Localização aproximada, bairro | Consentimento (permissão do Android) — **[LACUNA L-07]** |
| Chat, propostas de encontro e reservas | Mensagens, propostas, pedidos | Execução de contrato |
| Segurança, denúncias, moderação e prevenção a fraudes e a menores | Denúncias, evidências, arquivo de conversas de contas excluídas, advertências, auditoria | Legítimo interesse e exercício regular de direitos **[LACUNA L-08]** |
| Medir o uso do beta (retenção em 30 dias e funil) | Eventos pseudônimos | Legítimo interesse, com este aviso **[LACUNA L-08]** |
| Cumprir obrigação legal de guarda de registros de acesso | Registros de acesso | Obrigação legal (Marco Civil da Internet) **[LACUNA L-13]** |

Não usamos seus dados para publicidade, não vendemos dados e não tomamos decisões por aprendizado de máquina. A compatibilidade é calculada por regras fixas e explicadas no próprio card (score de 0 a 100 com os 3 principais motivos).

## 5. Com quem compartilhamos

### Restaurantes parceiros

Quando você e seu match pedem uma reserva, o restaurante recebe **somente o primeiro nome de quem pediu, o número de pessoas e a data/hora**. O restaurante nunca recebe gênero, orientação, restrições alimentares, idade, fotos, localização ou conversas. Uma reserva é um pedido: o restaurante confirma ou recusa. Se a conta for excluída, o restaurante passa a ver só "Cliente". **[LACUNA L-20]** — papel do restaurante na LGPD (controlador ou operador) e termo de parceria.

### Operadores (prestadores de serviço)

Planejados para o beta, **ainda não contratados** **[LACUNA L-18]**:

| Prestador planejado | Função | Observação |
| --- | --- | --- |
| Supabase | Banco de dados, login, armazenamento das fotos, funções do servidor | Região planejada: São Paulo (`sa-east-1`) |
| Provedor de e-mail (planejado: Resend) | Envio do código de login | Recebe o e-mail de destino |
| Hospedagem do painel e da página de exclusão (planejado: Cloudflare Pages) | Servir o painel web e a página `/excluir-conta` | Pode receber endereço IP de quem acessa |
| Google (Google Play) | Distribuição do app | Regido pela política do Google |

### Outras pessoas do app

Veem apenas o que está na coluna "Quem vê" da seção 3.

### Autoridades

Quando houver obrigação legal ou ordem judicial. **[LACUNA L-13]**

## 6. Transferência internacional

O banco de dados está planejado no Brasil (São Paulo). Alguns prestadores (e-mail, hospedagem web) podem processar dados fora do Brasil. **[LACUNA L-17]** — confirmar onde cada prestador processa os dados e qual mecanismo do art. 33 da LGPD se aplica.

## 7. Por quanto tempo guardamos

Prazos marcados como PROPOSTA estão configurados no sistema (M5-02) e são apagados por uma rotina diária automática, mas **ainda dependem de revisão jurídica**.

| Dado | Prazo | Situação |
| --- | --- | --- |
| Dados da conta e do perfil | Até a exclusão da conta | Inventário |
| Restrições alimentares | Até a exclusão da conta ou a retirada da autorização (são apagadas) | Inventário |
| Localização aproximada | Só a última posição; sem histórico | Inventário |
| Mensagens do chat | Até a exclusão da conta; ao excluir, o match e a conversa somem também para a outra pessoa (D-08) | Inventário + D-08 |
| Mensagens de match desfeito | Ficam guardadas, fechadas para os dois | **[LACUNA L-12 · OQ-17]** |
| Cópia das conversas de conta excluída (só administração) | 90 dias | PROPOSTA (M5-02) **[LACUNA L-09 · OQ-16 · M5-16]** |
| Denúncias e evidências | A definir | **[LACUNA L-10 · M5-12]** |
| Pedidos de reserva (sem o nome após a exclusão) | 12 meses pela data do encontro | PROPOSTA (M5-02) **[LACUNA L-11]** |
| Eventos de uso pseudônimos | 13 meses | PROPOSTA (M5-02) **[LACUNA L-11 · OQ-15]** |
| Registros de auditoria e de acesso | 6 meses (proposta do inventário); hoje fora da rotina de limpeza | **[LACUNA L-13 · M5-12]** |
| Propostas de encontro, advertências, arquivos de foto sem registro | Hoje fora da rotina de limpeza | **[LACUNA L-14 · M5-12]** |
| Bloqueios | O inventário diz "mantidos para segurança", mas o banco os apaga junto com a conta | **[LACUNA L-15]** |
| Contas de menor, suspensas ou banidas | Não podem ser excluídas pelo próprio titular; pedido pelo suporte | **[LACUNA L-16 · OQ-18]** |

## 8. Seus direitos e como exercê-los

Pela LGPD (art. 18), você pode pedir: confirmação do tratamento, acesso, correção, anonimização ou eliminação de dados desnecessários, portabilidade, informação sobre compartilhamento, revogação do consentimento e revisão de decisões automatizadas.

Como fazer hoje:

- **Excluir a conta pelo app:** aba Perfil > "Excluir minha conta".
- **Excluir a conta sem o app:** página `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` (login por código no e-mail). A página explica o que é apagado e o que fica guardado por tempo limitado.
- **Revogar autorizações, corrigir dados, pedir cópia dos dados e demais direitos:** pelo `[CANAL DE SUPORTE — a definir]`. **[LACUNA L-02]** **[LACUNA L-27]** — o app ainda não tem tela de edição do perfil e de privacidade nem exportação de dados.
- Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).

Prazo de resposta: `[PRAZO — a definir com o jurídico]` **[LACUNA L-27]**.

## 9. Segurança

Medidas já implementadas no código (a confirmar no ambiente hospedado):

- Conexões criptografadas (HTTPS) entre o app, o painel e o servidor.
- Login sem senha, por código de uso único no e-mail.
- Regras de acesso no banco (RLS): cada pessoa lê só o que é dela; um restaurante não vê dados de outro; testes automáticos de acesso cruzado.
- Localização arredondada no servidor, atualizada no máximo a cada 15 minutos, sem coordenadas enviadas a outras pessoas (proteção contra trilateração).
- Fotos sem metadados de localização.
- Métricas com identificador pseudônimo e supressão de grupos com menos de 5 pessoas.
- Ações administrativas auditadas; quem denunciou não é ligado à denúncia na tela da administração.
- Chaves e segredos fora do repositório.

Resposta a incidentes: **[LACUNA L-19]** — plano de resposta e comunicação à ANPD e aos titulares a definir.

## 10. Crianças e adolescentes

O app não é destinado a menores de 18 anos. Ao identificar uma conta de menor (pela data de nascimento ou por denúncia), ela é bloqueada ou banida. **[LACUNA L-16 · OQ-18]** — quais dados de conta de menor são guardados, por quanto tempo e como o responsável pode pedir a exclusão.

## 11. Mudanças nesta política

Quando esta política mudar, publicaremos a nova versão com a data de vigência e pediremos novo aceite quando a lei exigir. A versão aceita fica registrada com data. **[LACUNA L-23 · OQ-12/OQ-13]** **[LACUNA L-29]** — o app ainda não tem mecanismo para avisar sobre mudanças nem para pedir novo aceite.

## 12. Contato

`[CANAL DE SUPORTE — a definir]` · Controlador: `[NOME/CPF ou CNPJ do controlador — a definir]`

Foro e legislação: lei brasileira. `[FORO — a definir]` **[LACUNA L-22]**
