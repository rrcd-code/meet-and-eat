# D-18 — Cardápio no encontro, cardápio no painel e surpresa com consentimento

Data: 2026-12-22. Autor: PO (agente). Status geral: **requisitos PROPOSTOS — implementação PENDENTE DE APROVAÇÃO** (exige migrações, bucket novo e marco novo).

Rótulos: **CONFIRMADO** = dito pelo usuário · **PROPOSTA** = sugestão do PO, revisável · **HIPÓTESE** = suposição a validar no beta · **OPEN QUESTION** = precisa de resposta do usuário/jurídico.

## 1. Origem (CONFIRMADO)

Pedido do usuário, 2026-12-22 (literal): "trazer cardapio ao marcar encontro no restaurante; Gestor poder alterar e colocar o cardapio do restaurante; opção de fazer uma surpresa 'comida especifica, aniversário, pedido de namoro etc, música etc.' com autorização da outra pessoa perguntando se a mesma aceita uma surpresa".

Respostas do usuário (CONFIRMADO):

| # | Decisão |
| - | ------- |
| C-1 | Cardápio = itens estruturados: nome, descrição, preço, categoria, tags (vegano, sem glúten etc.) e **foto opcional** por item. |
| C-2 | Na surpresa, a outra pessoa sabe **só que existe uma surpresa** (não o tipo nem o conteúdo) e aceita ou recusa; pode definir limites (ex.: "sem música ao vivo", "nada em público"). |
| C-3 | O **restaurante também** aceita ou recusa a surpresa antes de ela ser confirmada. |
| C-4 | **Sem pagamento no app**: a surpresa é paga no restaurante. O piloto continua gratuito. |

Fora do escopo (não pedido): pedido/compra de pratos pelo app, pagamento, sinal/caução, avaliação de pratos, importação automática de cardápio (PDF/iFood), IA para descrever pratos, push (ADR-006 sem FCM aprovado).

## 2. Dependências e premissas

- Depende do M4 (propostas de encontro e `reservation_requests`, mergeados) e do painel do restaurante (`restaurant_members`, papel único `operator`).
- **"Gestor" = operador do restaurante (PROPOSTA).** Hoje só existe o papel `operator`; gerente/funcionário estão em *Won't* do MVP (DECISIONS-M0). Ver OQ-D18-01.
- Restrições alimentares são privadas e nunca vão para outro usuário nem para restaurantes (US-07, US-23, OQ-06b). Esta regra **continua valendo** e limita o filtro do casal (US-37).
- Notificações: **só no app** (lista/badge nas abas Matches/Planejar e no painel). Push fica para quando o FCM for aprovado (PR #4 P2).

## 3. Histórias — (a) Cardápio ao planejar o encontro

| ID | História | Critérios de aceite (Dado/Quando/Então) | Rótulo |
| -- | -------- | --------------------------------------- | ------ |
| US-35 | Como pessoa do casal, quero ver o cardápio do restaurante ao propor ou analisar um encontro | **Dado** um restaurante ativo com itens disponíveis, **quando** abro "Ver cardápio" na proposta (US-19), na resposta à proposta (US-20) ou no detalhe da reserva, **então** vejo os itens agrupados por categoria (ordem do restaurante) com nome, descrição, preço em R$, tags e foto se houver. **Dado** item indisponível ou restaurante inativo, **então** o item/cardápio não aparece (teste de API). **Dado** restaurante sem itens, **então** aparece "Cardápio ainda não disponível" e o fluxo de proposta segue normal. A tela mostra "Atualizado em dd/mm" e o aviso "Informações do restaurante. Confirme alergias com a equipe." | CONFIRMADO (C-1); textos PROPOSTA |
| US-36 | Como pessoa, quero destacar os itens compatíveis com **as minhas** restrições | **Dado** consentimento `restricoes_alimentares` ativo e restrições salvas, **quando** ligo "Compatível comigo", **então** itens com as tags correspondentes ficam destacados/filtrados. **Dado** sem consentimento ou sem restrições, **então** o filtro não aparece. O cálculo usa só as minhas restrições; nenhuma restrição sai do servidor para o outro participante (teste de API com a sessão do outro). | PROPOSTA |
| US-37 | Como casal, queremos ver itens compatíveis com **nós dois** | **Dado** que **ambos** ligaram "Compartilhar compatibilidade de cardápio neste encontro", **quando** abro o cardápio, **então** vejo o selo "Bom para os dois" apenas em itens compatíveis com as duas listas, sem indicar de quem é cada restrição. **Dado** que só um ligou, **então** nada muda para nenhum dos dois. O servidor devolve só um booleano por item; a resposta nunca contém códigos de restrição do outro. | **OPEN QUESTION** (OQ-D18-02): mesmo um booleano permite inferir a restrição do outro (item ok para mim e não ok "para os dois"). Recomendação do PO: entregar US-36 e deixar US-37 para decisão. |

## 4. Histórias — (b) Gestão do cardápio no painel web

| ID | História | Critérios de aceite | Rótulo |
| -- | -------- | ------------------- | ------ |
| US-38 | Como operador ("gestor"), quero criar, editar, reordenar e excluir categorias e itens do cardápio do meu restaurante | **Dado** operador vinculado ao restaurante A, **quando** salva um item com nome (1–80), descrição (0–300), preço (R$ 0,01–9.999,99, guardado em centavos), categoria e tags do catálogo, **então** o item aparece no app na próxima carga. **Dado** operador do restaurante B, **quando** tenta ler/alterar item de A pela API, **então** recebe erro (teste de acesso cruzado). Usuário comum e `anon` não escrevem (teste de API). Toda criação/edição/exclusão vai para `audit_log` com ator e restaurante. Limites PROPOSTA em `app_config`: 30 categorias e 300 itens por restaurante. Excluir categoria com itens exige mover ou excluir os itens antes. | CONFIRMADO (C-1, "gestor pode alterar e colocar"); limites e papel PROPOSTA |
| US-39 | Como operador, quero enviar uma foto opcional para cada item | Aceita JPEG/PNG/WebP, 1 KB–5 MB (app e servidor; mesmo padrão do US-05). O painel reencoda a imagem antes do envio e o arquivo salvo **não tem EXIF** (verificado no arquivo do bucket). Bucket próprio `menu-photos` (PROPOSTA), caminho `<restaurant_id>/<item_id>/<uuid>`; só membros do restaurante escrevem na pasta dele; leitura por usuários autenticados apenas de itens disponíveis de restaurantes ativos. Trocar/remover a foto apaga o arquivo antigo. Foto não pode conter pessoas identificáveis (regra de uso no painel). | Foto opcional CONFIRMADO; regras PROPOSTA |
| US-40 | Como operador, quero marcar um item como indisponível sem apagá-lo | **Quando** desligo "Disponível", **então** o item some do app na próxima carga e continua no painel. Alteração auditada. Item indisponível não pode ser escolhido numa nova surpresa (US-42); surpresa já aceita que o cita não muda (o restaurante decide). | PROPOSTA |
| US-41 | Como admin, quero ocultar item ou foto impróprios | Admin oculta item ou remove foto de qualquer restaurante, com motivo; ação auditada; operador vê "Ocultado pela moderação". Sem moderação automática (sem serviço pago). | PROPOSTA |

## 5. Histórias — (c) Surpresa com consentimento

### 5.1 Regras gerais (PROPOSTA salvo indicação)

- **Pré-condição anti-assédio:** só existe surpresa em **reserva `confirmed`** pelo restaurante, com match ativo, sem bloqueio, ambos com conta ativa.
- **Quem cria:** qualquer um dos dois participantes. No máximo **1 surpresa ativa por criador por reserva**. Se o convidado recusar, o mesmo criador **não pode** criar outra surpresa para essa reserva.
- **Tipos (catálogo fechado):** `comida_especifica` (pode apontar um item do cardápio), `aniversario`, `pedido_de_namoro`, `musica`, `decoracao`, `outro`. Descrição livre de 0–500 caracteres, vista só pelo criador e pelo restaurante.
- **Limites do convidado (catálogo fechado, sem texto livre):** `sem_musica_ao_vivo`, `nada_em_publico` (sem plateia/anúncio no salão), `sem_fotos_ou_video`, `sem_alcool`, `sem_decoracao_chamativa`. O servidor recusa combinações incompatíveis (ex.: tipo `musica` × `sem_musica_ao_vivo`).
- **Ordem:** convidado primeiro, depois restaurante (C-2, C-3). O restaurante só vê a surpresa depois do aceite do convidado.
- **Sem pagamento no app** (C-4): a tela diz "Custos combinados e pagos no restaurante".

### 5.2 Estados

`aguardando_convidado` → (`recusada_convidado` | `expirada` | `ajuste_necessario` | `aguardando_restaurante`) → (`recusada_restaurante` | `expirada` | `confirmada`) → (`realizada` | `cancelada` | `revogada`).

- `ajuste_necessario`: convidado aceitou com limites que conflitam com o tipo/descrição; criador edita (volta a validar) ou cancela.
- `cancelada`: pelo criador (antes do horário), pelo restaurante (motivo obrigatório) ou pelo sistema (reserva cancelada, unmatch, bloqueio, exclusão, suspensão — mesma lógica do M4-04).
- `revogada`: convidado retira o consentimento.
- `realizada`: marcada pelo sistema após o horário da reserva se estava `confirmada`.

Prazos PROPOSTA (`app_config`): convidado responde em até **24 h** ou até **6 h antes** da reserva (o que vier primeiro); restaurante decide até **3 h antes**; convidado revoga até **2 h antes** (o "X horas" do pedido — OQ-D18-05). Criar surpresa só até **12 h antes**.

### 5.3 Histórias

| ID | História | Critérios de aceite | Rótulo |
| -- | -------- | ------------------- | ------ |
| US-42 | Como participante de uma reserva confirmada, quero preparar uma surpresa | **Dado** reserva `confirmed` com ≥ 12 h de antecedência, **quando** escolho tipo, descrição e (opcional) item disponível do cardápio, **então** a surpresa nasce em `aguardando_convidado`. **Dado** reserva pendente/cancelada, match inativo, bloqueio ou prazo vencido, **então** o servidor recusa. Segunda surpresa ativa do mesmo criador na mesma reserva é recusada; nova surpresa após recusa do convidado é recusada. | CONFIRMADO (tipos do pedido, C-2); pré-condições PROPOSTA |
| US-43 | Como convidado, quero ser perguntado se aceito uma surpresa, sabendo só que ela existe | **Quando** abro o encontro, **então** vejo "Fulano preparou uma surpresa para o encontro. Você aceita?" com Aceitar / Recusar e a lista de limites opcionais. A resposta da API para o convidado **não contém** tipo, descrição nem item (teste de API). Recusar não mostra motivo ao criador e não cancela a reserva. Texto neutro: recusar é normal e não exige justificativa. | CONFIRMADO (C-2) |
| US-44 | Como criador, quero ver a resposta e os limites e ajustar a surpresa | **Dado** aceite sem conflito, **então** status `aguardando_restaurante` e vejo os limites. **Dado** conflito, **então** `ajuste_necessario`; ao editar, o servidor valida de novo. **Dado** recusa, **então** vejo "A surpresa não foi aceita" sem detalhes. | PROPOSTA |
| US-45 | Como operador, quero aceitar ou recusar a surpresa com motivo | Painel lista surpresas `aguardando_restaurante` do meu restaurante. Aceitar → `confirmada`. Recusar exige motivo de catálogo (`nao_oferecemos`, `sem_estrutura_no_horario`, `item_indisponivel`, `outro`) + texto opcional ≤ 200; o motivo vai só para o criador; o convidado vê "A surpresa não vai acontecer". Histórico com data, hora e operador (como GK11-1). Operador de outro restaurante não lê nem decide (acesso cruzado). | CONFIRMADO (C-3); motivos PROPOSTA |
| US-46 | Como restaurante, quero ver só o necessário para executar a surpresa | Painel mostra: tipo, descrição, item do cardápio, limites do convidado, data/hora e o primeiro nome que já consta no pedido (M4-01). **Não** mostra: nome do convidado, chat, fotos, perfil, restrições alimentares, data de nascimento (teste de API). | CONFIRMADO (CLAUDE.md, US-23); campos PROPOSTA |
| US-47 | Como convidado, quero revogar meu consentimento | Até 2 h antes, "Não quero mais a surpresa" → `revogada`; restaurante e criador veem o cancelamento sem motivo. Depois do prazo, o app mostra orientação: avisar a equipe no local ou denunciar. | CONFIRMADO ("autorização"); prazo OPEN QUESTION |
| US-48 | Como criador, quero cancelar a surpresa | Cancelar em qualquer estado antes do horário → `cancelada`; restaurante e convidado avisados no app. Cancelar/expirar a reserva cancela a surpresa (ator `sistema`). | PROPOSTA |
| US-49 | Como sistema, preciso expirar surpresas sem resposta | Job periódico move `aguardando_convidado`/`aguardando_restaurante`/`ajuste_necessario` vencidos para `expirada` e `confirmada` passada para `realizada`. Idempotente. | PROPOSTA |
| US-50 | Como convidado ou criador, quero denunciar uma surpresa | Botão "Denunciar" no card da surpresa e no pós-encontro, contexto novo `surpresa`; copia para `report_evidence` a surpresa (tipo, descrição, limites, histórico) e as mensagens do match (US-26). Admin pode bloquear o recurso de surpresa para uma conta. | PROPOSTA |
| US-51 | Como participante e operador, quero ser avisado no app | Badge e lista de pendências nas abas Matches/Planejar e no painel para: nova surpresa, resposta do convidado, decisão do restaurante, cancelamento, revogação, expiração. Sem push. Atualiza ao abrir/voltar à tela ou por realtime se já disponível. | CONFIRMADO (sem push); forma PROPOSTA |

## 6. Privacidade, segurança e LGPD (PROPOSTA; revisão jurídica)

- Minimização: convidado nunca recebe conteúdo; restaurante só recebe após aceite do convidado; nenhuma restrição alimentar sai do titular (US-36/37).
- A descrição pode conter dado sensível (religião, saúde, orientação). Aviso no campo: "Não inclua dados pessoais sensíveis". O sistema **não** usa a data de nascimento do perfil para "aniversário".
- Retenção PROPOSTA: descrição e item apagados **30 dias** após o horário da reserva; status e histórico seguem o prazo de `reservation_requests` (12 meses, M5-02); cópias em `report_evidence` seguem OQ-16. Incluir em `private.purge_expired`.
- Base legal e papel do restaurante (controlador/operador) para os dados da surpresa: **OPEN QUESTION jurídica** (OQ-D18-08). Atualizar política e inventário LGPD antes do beta.
- Anti-assédio: só após reserva confirmada; uma tentativa por criador por reserva; recusa final; limites sem texto livre; revogação; denúncia; bloqueio/unmatch cancelam tudo; limite PROPOSTA de 3 surpresas criadas por usuário a cada 30 dias.
- Fotos do cardápio: sem EXIF, sem pessoas identificáveis, moderação pelo admin (US-41).
- Aviso de alergia no cardápio: as tags são autodeclaradas pelo restaurante (risco de saúde — R-02).

## 7. Modelo de dados (esboço — PROPOSTA, sem SQL)

| Tabela | Campos principais | Intenção de RLS / acesso |
| ------ | ----------------- | ------------------------ |
| `menu_categories` | id, restaurant_id, name, position, timestamps | SELECT: autenticado, restaurante ativo. Escrita só por RPC de membro do restaurante (ou admin), auditada. |
| `menu_items` | id, restaurant_id, category_id, name, description, price_cents, is_available, hidden_by_admin, photo_path, position, updated_at, updated_by | SELECT app: disponível + não oculto + restaurante ativo; painel: membros do restaurante. Escrita só por RPC. |
| `menu_item_tags` | item_id, tag_code (FK para catálogo) | Igual ao item. |
| `catalog_menu_tags` | code, label, `dietary_restriction_code` opcional (liga à restrição do usuário para US-36) | Leitura pública autenticada. |
| `menu_compat_optin` (só se US-37 aprovada) | reservation_or_proposal_id, user_id, created_at | Só o próprio usuário lê/escreve; cálculo em RPC `security definer` que devolve booleano. |
| `surprises` | id, reservation_id, creator_id, invitee_id, type, description, menu_item_id, invitee_limits (lista de códigos), status, deadlines, restaurant_decided_by, decline_reason_code/text, timestamps | **Sem SELECT direto.** RPCs separadas: criador (tudo), convidado (só existência, status, próprios limites), membro do restaurante (só após aceite, sem ids de usuário). |
| `surprise_status_history` | surprise_id, from, to, actor_role, actor_id, reason, at | Leitura via RPC; append-only. |
| Storage `menu-photos` | `<restaurant_id>/<item_id>/<uuid>` | Escrita por membros do restaurante na própria pasta; leitura autenticada de itens visíveis (bucket privado + URL assinada, como ADR-008 — OQ-D18-04). |

Também: novo valor `surpresa` em `report_context`; novos eventos pseudonimizados em `events` (`cardapio_visto`, `surpresa_criada`, `surpresa_confirmada`) — PROPOSTA para medir uso no beta (HIPÓTESE H-1: cardápio aumenta proposta→reserva; H-2: surpresa é usada em < 10% das reservas).

## 8. Marco proposto (PENDENTE DE APROVAÇÃO)

**Marco 8 — Cardápio e Surpresa**, depois do UX-4 (não mistura com o M7, que não muda o banco).

| Fatia | Conteúdo | Depende de |
| ----- | -------- | ---------- |
| M8-A | Cardápio: tabelas, bucket, RPCs, painel CRUD + foto + disponibilidade (US-38..41) | M4 painel; revisão ADR-008 (bucket novo) |
| M8-B | Cardápio no app ao planejar + filtro "Compatível comigo" (US-35, US-36) | M8-A; UX-4 (tela Planejar) |
| M8-C | Surpresa ponta a ponta (US-42..51) | M4 reservas confirmadas; M8-A (item do cardápio); revisão de privacidade; textos jurídicos |

Custo: **sem serviço externo novo** (Supabase Storage/DB atuais); sobe uso de storage com fotos (avaliar no plano gratuito — COST-ESTIMATE).
Gate: testes de acesso cruzado do cardápio e da surpresa, testes de API de minimização (convidado e restaurante), EXIF removido, prazos/expiração, Gatekeeper APPROVED, aprovação do usuário.

## 9. Riscos

| ID | Risco | Mitigação |
| -- | ----- | --------- |
| R-01 | Surpresa usada para pressão/assédio (ex.: pedido de namoro em público sem vontade) | Consentimento prévio às cegas, limites, revogação, recusa final, só após reserva confirmada, denúncia |
| R-02 | Tag "sem glúten"/alérgeno incorreta causa dano à saúde | Aviso fixo; tags autodeclaradas; nunca prometer segurança alimentar |
| R-03 | Vazamento de restrições do outro pelo filtro do casal | US-37 só com opt-in dos dois e decisão do usuário |
| R-04 | Restaurante não executa a surpresa aceita | Fora do app; coletar feedback pós-encontro (Could) |
| R-05 | Escopo cresce (gerente/funcionário, pagamento, pedidos) | Fora deste D-18; cada item exige decisão nova |
| R-06 | Fotos com conteúdo impróprio ou pessoas | Regra de uso + moderação do admin |
| R-07 | Convidado infere o tipo pela recusa do restaurante | Mensagem neutra única para o convidado |

## 10. Notas para o QA

- Acesso cruzado: operador B × cardápio/surpresa de A; usuário comum e `anon` × escrita de cardápio; convidado × conteúdo da surpresa (resposta da API inteira inspecionada); restaurante × nome do convidado/perfil/restrições.
- Arquivo salvo no bucket sem EXIF (baixar e inspecionar); limites 1 KB/5 MB e tipos MIME no servidor, não só no painel.
- Máquina de estados: todas as transições válidas e inválidas, concorrência (convidado revoga enquanto o restaurante aceita), prazos nas bordas (exatamente 2 h/3 h/6 h/12 h), expiração idempotente.
- Cascatas: cancelar reserva, unmatch, bloqueio, exclusão de conta, desativar restaurante, item ficar indisponível.
- Conflito tipo × limite; segunda surpresa e nova surpresa após recusa recusadas.
- US-36: sem consentimento o filtro some; restrições não aparecem na resposta do outro participante.
- Fixtures sintéticas; nada de foto ou dado real.

## 11. OPEN QUESTIONS para o usuário

| ID | Pergunta | Proposta do PO |
| -- | -------- | -------------- |
| OQ-D18-01 | Quem edita o cardápio? Hoje só existe "operador". Criar papéis gerente/funcionário (estão em *Won't*)? | Operador edita; admin modera; papéis novos depois |
| OQ-D18-02 | Filtro "bom para os dois" (US-37) entra, sabendo que permite inferir restrições do outro? | Não entrar agora; só "Compatível comigo" |
| OQ-D18-03 | Preço é obrigatório ou pode ser "sob consulta"? | Obrigatório |
| OQ-D18-04 | Fotos do cardápio em bucket privado com URL assinada ou público (não são dados pessoais)? | Privado, como ADR-008 |
| OQ-D18-05 | Até quantas horas antes o convidado pode revogar? E os demais prazos (24 h/6 h/3 h/12 h)? | 2 h antes |
| OQ-D18-06 | Os dois participantes podem fazer surpresa no mesmo encontro? | Sim, uma por pessoa |
| OQ-D18-07 | Lista de tipos e de limites está boa? Limite em texto livre? | Catálogo fechado, sem texto livre |
| OQ-D18-08 | Jurídico: base legal, papel do restaurante e retenção (30 dias) da descrição da surpresa | Levar à revisão jurídica do M6 |
| OQ-D18-09 | Aprovar o Marco 8 (fatias A, B, C) com migrações e bucket novo? | Aprovar M8-A e M8-B primeiro |
