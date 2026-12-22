# D-18 — Cardápio no encontro, cardápio no painel e surpresa com consentimento

Data: 2026-12-22. Autor: PO (agente). Status geral: **Marco 8 APROVADO (D-19, 2026-12-22)** — começa depois do merge do UX-4, sem custo e local; ordem: cardápio (painel + app), depois surpresa, em PRs com QA + Gatekeeper. Itens marcados PROPOSTA seguem revisáveis.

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

Respostas do usuário em 2026-12-22, segunda rodada (D-19, CONFIRMADO):

| # | Decisão |
| - | ------- |
| C-5 | Marco 8 aprovado; começa após o merge do UX-4; sem custo, local; cardápio primeiro, surpresa depois; PRs com QA + Gatekeeper. |
| C-6 | Criar papéis do restaurante **dono / gerente / funcionário**: dono e gerente editam o cardápio; funcionário só vê e liga/desliga a disponibilidade do item (esgotado). |
| C-7 | Tipos de surpresa e limites do convidado: **listas fechadas + uma observação curta moderada** para o restaurante. |
| C-8 | Selo "bom para os dois": **não**. Cada pessoa vê só os próprios filtros. |

Fora do escopo (não pedido): pedido/compra de pratos pelo app, pagamento, sinal/caução, avaliação de pratos, importação automática de cardápio (PDF/iFood), IA para descrever pratos, push (ADR-006 sem FCM aprovado).

## 2. Dependências e premissas

- Depende do M4 (propostas de encontro e `reservation_requests`, mergeados) e do painel do restaurante (`restaurant_members`, papel único `operator`).
- **Papéis do restaurante (CONFIRMADO, C-6):** `dono`, `gerente`, `funcionario` em `restaurant_members.role` (hoje só `operator`). Isso tira gerente/funcionário do *Won't* **apenas** para o cardápio; mesas e ocorrências seguem fora. Migração dos vínculos atuais: `operator` → `dono` (PROPOSTA; OQ-D18-10). Quem pode decidir pedidos de reserva e surpresas: dono e gerente (PROPOSTA; funcionário só vê).
- Restrições alimentares são privadas e nunca vão para outro usuário nem para restaurantes (US-07, US-23, OQ-06b). Esta regra **continua valendo** e limita o filtro do casal (US-37).
- Notificações: **só no app** (lista/badge nas abas Matches/Planejar e no painel). Push fica para quando o FCM for aprovado (PR #4 P2).

## 3. Histórias — (a) Cardápio ao planejar o encontro

| ID | História | Critérios de aceite (Dado/Quando/Então) | Rótulo |
| -- | -------- | --------------------------------------- | ------ |
| US-35 | Como pessoa do casal, quero ver o cardápio do restaurante ao propor ou analisar um encontro | **Dado** um restaurante ativo com itens disponíveis, **quando** abro "Ver cardápio" na proposta (US-19), na resposta à proposta (US-20) ou no detalhe da reserva, **então** vejo os itens agrupados por categoria (ordem do restaurante) com nome, descrição, preço em R$, tags e foto se houver. **Dado** item indisponível ou restaurante inativo, **então** o item/cardápio não aparece (teste de API). **Dado** restaurante sem itens, **então** aparece "Cardápio ainda não disponível" e o fluxo de proposta segue normal. A tela mostra "Atualizado em dd/mm" e o aviso "Informações do restaurante. Confirme alergias com a equipe." | CONFIRMADO (C-1); textos PROPOSTA |
| US-36 | Como pessoa, quero destacar os itens compatíveis com **as minhas** restrições | **Dado** consentimento `restricoes_alimentares` ativo e restrições salvas, **quando** ligo "Compatível comigo", **então** itens com as tags correspondentes ficam destacados/filtrados. **Dado** sem consentimento ou sem restrições, **então** o filtro não aparece. O cálculo usa só as minhas restrições; nenhuma restrição sai do servidor para o outro participante (teste de API com a sessão do outro). | PROPOSTA |
| US-37 | ~~Selo "bom para os dois"~~ | **Não entra** (C-8). Cada pessoa vê só os próprios filtros (US-36). | REJEITADO (usuário, 2026-12-22) |

## 4. Histórias — (b) Gestão do cardápio no painel web

| ID | História | Critérios de aceite | Rótulo |
| -- | -------- | ------------------- | ------ |
| US-38 | Como dono ou gerente do restaurante, quero criar, editar, reordenar e excluir categorias e itens do cardápio do meu restaurante | **Dado** dono/gerente vinculado ao restaurante A, **quando** salva um item com nome (1–80), descrição (0–300), preço (R$ 0,01–9.999,99, guardado em centavos), categoria e tags do catálogo, **então** o item aparece no app na próxima carga. **Dado** membro do restaurante B, **quando** tenta ler/alterar item de A pela API, **então** recebe erro (teste de acesso cruzado). Funcionário, usuário comum e `anon` não criam/editam/excluem (teste de API). Toda criação/edição/exclusão vai para `audit_log` com ator e restaurante. Limites PROPOSTA em `app_config`: 30 categorias e 300 itens por restaurante. Excluir categoria com itens exige mover ou excluir os itens antes. | CONFIRMADO (C-1, C-6); limites PROPOSTA |
| US-39 | Como dono ou gerente, quero enviar uma foto opcional para cada item | Aceita JPEG/PNG/WebP, 1 KB–5 MB (app e servidor; mesmo padrão do US-05). O painel reencoda a imagem antes do envio e o arquivo salvo **não tem EXIF** (verificado no arquivo do bucket). Bucket próprio `menu-photos` com **leitura pública** (cardápio é divulgação do restaurante, sem dado pessoal — PROPOSTA, OQ-D18-04), caminho `<restaurant_id>/<item_id>/<uuid>`; só dono/gerente do restaurante escrevem na pasta dele (RBAC no servidor). Trocar/remover a foto apaga o arquivo antigo. Foto não pode conter pessoas identificáveis (regra de uso no painel). | Foto opcional CONFIRMADO; regras PROPOSTA |
| US-40 | Como dono, gerente ou funcionário, quero marcar um item como indisponível sem apagá-lo | **Quando** desligo "Disponível", **então** o item some do app na próxima carga e continua no painel. Funcionário só consegue mudar esse campo (teste de API). Alteração auditada. Item indisponível não pode ser escolhido numa nova surpresa (US-42); surpresa já aceita que o cita não muda (o restaurante decide). | CONFIRMADO (C-6) |
| US-41 | Como admin, quero ocultar item ou foto impróprios | Admin oculta item ou remove foto de qualquer restaurante, com motivo; ação auditada; operador vê "Ocultado pela moderação". Sem moderação automática (sem serviço pago). | PROPOSTA |

## 5. Histórias — (c) Surpresa com consentimento

### 5.1 Regras gerais (PROPOSTA salvo indicação)

- **Pré-condição anti-assédio:** só existe surpresa em **reserva `confirmed`** pelo restaurante, com match ativo, sem bloqueio, ambos com conta ativa.
- **Quem cria:** qualquer um dos dois participantes. **Uma surpresa por reserva** (PROPOSTA, OQ-D18-06): enquanto houver uma ativa, o outro não cria. Se o convidado recusar, não se cria outra surpresa para essa reserva.
- **Tipos (catálogo fechado):** `comida_especifica` (pode apontar um item do cardápio), `aniversario`, `pedido_de_namoro`, `musica`, `decoracao`, `outro`. Mais **uma observação curta** de até 200 caracteres para o restaurante (C-7), vista só pelo criador e pelo restaurante.
- **Limites do convidado (lista fechada, C-7):** `sem_musica_ao_vivo`, `nada_em_publico` (sem plateia/anúncio no salão), `sem_fotos_ou_video`, `sem_alcool`, `sem_decoracao_chamativa`; mais uma observação curta opcional de até 140 caracteres para o restaurante (o criador também vê — PROPOSTA).
- **Moderação das observações (PROPOSTA, C-7 "moderada"):** o servidor recusa links, e-mails, telefones e @perfis; o texto entra na evidência de denúncia (US-50) e o admin pode ocultá-lo. Sem serviço pago de moderação. O servidor recusa combinações incompatíveis (ex.: tipo `musica` × `sem_musica_ao_vivo`).
- **Ordem:** convidado primeiro, depois restaurante (C-2, C-3). O restaurante só vê a surpresa depois do aceite do convidado.
- **Sem pagamento no app** (C-4): a tela diz "Custos combinados e pagos no restaurante".

### 5.2 Estados

`aguardando_convidado` → (`recusada_convidado` | `expirada` | `ajuste_necessario` | `aguardando_restaurante`) → (`recusada_restaurante` | `expirada` | `confirmada`) → (`realizada` | `cancelada` | `revogada`).

- `ajuste_necessario`: convidado aceitou com limites que conflitam com o tipo/observação; criador edita (volta a validar) ou cancela.
- `cancelada`: pelo criador (antes do horário), pelo restaurante (motivo obrigatório) ou pelo sistema (reserva cancelada, unmatch, bloqueio, exclusão, suspensão — mesma lógica do M4-04).
- `revogada`: convidado retira o consentimento.
- `realizada`: marcada pelo sistema após o horário da reserva se estava `confirmada`.

Prazos PROPOSTA (`app_config`): convidado responde em até **24 h** ou até **6 h antes** da reserva (o que vier primeiro); restaurante decide até **3 h antes**; convidado revoga até **2 h antes** (PROPOSTA, OQ-D18-05). Criar surpresa só até **12 h antes**.

### 5.3 Histórias

| ID | História | Critérios de aceite | Rótulo |
| -- | -------- | ------------------- | ------ |
| US-42 | Como participante de uma reserva confirmada, quero preparar uma surpresa | **Dado** reserva `confirmed` com ≥ 12 h de antecedência, **quando** escolho tipo, observação curta e (opcional) item disponível do cardápio, **então** a surpresa nasce em `aguardando_convidado`. **Dado** reserva pendente/cancelada, match inativo, bloqueio ou prazo vencido, **então** o servidor recusa. Segunda surpresa na mesma reserva (de qualquer dos dois) é recusada; nova surpresa após recusa do convidado é recusada. | CONFIRMADO (tipos do pedido, C-2, C-7); pré-condições PROPOSTA |
| US-43 | Como convidado, quero ser perguntado se aceito uma surpresa, sabendo só que ela existe | **Quando** abro o encontro, **então** vejo "Fulano preparou uma surpresa para o encontro. Você aceita?" com Aceitar / Recusar e a lista de limites opcionais. A resposta da API para o convidado **não contém** tipo, observação nem item (teste de API). Recusar não mostra motivo ao criador e não cancela a reserva. Texto neutro: recusar é normal e não exige justificativa. | CONFIRMADO (C-2) |
| US-44 | Como criador, quero ver a resposta e os limites e ajustar a surpresa | **Dado** aceite sem conflito, **então** status `aguardando_restaurante` e vejo os limites. **Dado** conflito, **então** `ajuste_necessario`; ao editar, o servidor valida de novo. **Dado** recusa, **então** vejo "A surpresa não foi aceita" sem detalhes. | PROPOSTA |
| US-45 | Como dono ou gerente, quero aceitar ou recusar a surpresa com motivo | Painel lista surpresas `aguardando_restaurante` do meu restaurante. Aceitar → `confirmada`. Recusar exige motivo de catálogo (`nao_oferecemos`, `sem_estrutura_no_horario`, `item_indisponivel`, `outro`) + texto opcional ≤ 200; o motivo vai só para o criador; o convidado vê "A surpresa não vai acontecer". Histórico com data, hora e operador (como GK11-1). Operador de outro restaurante não lê nem decide (acesso cruzado). | CONFIRMADO (C-3); motivos PROPOSTA |
| US-46 | Como restaurante, quero ver só o necessário para executar a surpresa | Painel mostra (dono, gerente e funcionário): tipo, observações, item do cardápio, limites do convidado, data/hora e o primeiro nome que já consta no pedido (M4-01). **Não** mostra: nome do convidado, chat, fotos, perfil, restrições alimentares, data de nascimento (teste de API). | CONFIRMADO (CLAUDE.md, US-23); campos PROPOSTA |
| US-47 | Como convidado, quero revogar meu consentimento | Até 2 h antes, "Não quero mais a surpresa" → `revogada`; restaurante e criador veem o cancelamento sem motivo. Depois do prazo, o app mostra orientação: avisar a equipe no local ou denunciar. | CONFIRMADO ("autorização"); prazo OPEN QUESTION |
| US-48 | Como criador, quero cancelar a surpresa | Cancelar em qualquer estado antes do horário → `cancelada`; restaurante e convidado avisados no app. Cancelar/expirar a reserva cancela a surpresa (ator `sistema`). | PROPOSTA |
| US-49 | Como sistema, preciso expirar surpresas sem resposta | Job periódico move `aguardando_convidado`/`aguardando_restaurante`/`ajuste_necessario` vencidos para `expirada` e `confirmada` passada para `realizada`. Idempotente. | PROPOSTA |
| US-50 | Como convidado ou criador, quero denunciar uma surpresa | Botão "Denunciar" no card da surpresa e no pós-encontro, contexto novo `surpresa`; copia para `report_evidence` a surpresa (tipo, observações, limites, histórico) e as mensagens do match (US-26). Admin pode bloquear o recurso de surpresa para uma conta. | PROPOSTA |
| US-51 | Como participante e operador, quero ser avisado no app | Badge e lista de pendências nas abas Matches/Planejar e no painel para: nova surpresa, resposta do convidado, decisão do restaurante, cancelamento, revogação, expiração. Sem push. Atualiza ao abrir/voltar à tela ou por realtime se já disponível. | CONFIRMADO (sem push); forma PROPOSTA |

## 6. Privacidade, segurança e LGPD (PROPOSTA; revisão jurídica)

- Minimização: convidado nunca recebe conteúdo; restaurante só recebe após aceite do convidado; nenhuma restrição alimentar sai do titular (US-36/37).
- As observações podem conter dado sensível (religião, saúde, orientação). Aviso no campo: "Não inclua dados pessoais sensíveis". O sistema **não** usa a data de nascimento do perfil para "aniversário".
- Retenção PROPOSTA: observações e item apagados **30 dias** após o horário da reserva; status e histórico seguem o prazo de `reservation_requests` (12 meses, M5-02); cópias em `report_evidence` seguem OQ-16. Incluir em `private.purge_expired`.
- Base legal e papel do restaurante (controlador/operador) para os dados da surpresa: **decidir depois** (usuário) — fica no checklist jurídico do M6 (OQ-D18-08). Atualizar política e inventário LGPD antes do beta.
- Anti-assédio: só após reserva confirmada; uma tentativa por criador por reserva; recusa final; limites em lista fechada e observações curtas moderadas; revogação; denúncia; bloqueio/unmatch cancelam tudo; limite PROPOSTA de 3 surpresas criadas por usuário a cada 30 dias.
- Fotos do cardápio: sem EXIF, sem pessoas identificáveis, moderação pelo admin (US-41).
- Aviso de alergia no cardápio: as tags são autodeclaradas pelo restaurante (risco de saúde — R-02).

## 7. Modelo de dados (esboço — PROPOSTA, sem SQL)

| Tabela | Campos principais | Intenção de RLS / acesso |
| ------ | ----------------- | ------------------------ |
| `menu_categories` | id, restaurant_id, name, position, timestamps | SELECT: autenticado, restaurante ativo. Escrita só por RPC de membro do restaurante (ou admin), auditada. |
| `menu_items` | id, restaurant_id, category_id, name, description, price_cents, is_available, hidden_by_admin, photo_path, position, updated_at, updated_by | SELECT app: disponível + não oculto + restaurante ativo; painel: membros do restaurante. Escrita só por RPC: dono/gerente tudo; funcionário só `is_available`. |
| `menu_item_tags` | item_id, tag_code (FK para catálogo) | Igual ao item. |
| `catalog_menu_tags` | code, label, `dietary_restriction_code` opcional (liga à restrição do usuário para US-36) | Leitura pública autenticada. |
| `surprises` | id, reservation_id (único), creator_id, invitee_id, type, creator_note, invitee_note, menu_item_id, invitee_limits (lista de códigos), status, deadlines, restaurant_decided_by, decline_reason_code/text, timestamps | **Sem SELECT direto.** RPCs separadas: criador (tudo), convidado (só existência, status, próprios limites), membro do restaurante (só após aceite, sem ids de usuário). |
| `surprise_status_history` | surprise_id, from, to, actor_role, actor_id, reason, at | Leitura via RPC; append-only. |
| Storage `menu-photos` | `<restaurant_id>/<item_id>/<uuid>` | Bucket de leitura pública (PROPOSTA, OQ-D18-04; exceção registrada ao ADR-008, que é para fotos pessoais); escrita só por dono/gerente na pasta do restaurante; foto de item oculto/excluído é apagada. |
| `restaurant_members.role` | `dono`, `gerente`, `funcionario` (substitui `operator`) | CONFIRMADO (C-6); RPCs de painel passam a checar o papel. |

Também: novo valor `surpresa` em `report_context`; novos eventos pseudonimizados em `events` (`cardapio_visto`, `surpresa_criada`, `surpresa_confirmada`) — PROPOSTA para medir uso no beta (HIPÓTESE H-1: cardápio aumenta proposta→reserva; H-2: surpresa é usada em < 10% das reservas).

## 8. Marco 8 — APROVADO (D-19)

**Marco 8 — Cardápio e Surpresa**, começa depois do merge do UX-4 (não mistura com o M7, que não muda o banco). Sem custo, local. Ordem CONFIRMADA: M8-A → M8-B → M8-C, cada fatia em PR com QA + Gatekeeper.

| Fatia | Conteúdo | Depende de |
| ----- | -------- | ---------- |
| M8-A | Papéis dono/gerente/funcionário; cardápio: tabelas, bucket, RPCs, painel CRUD + foto + disponibilidade (US-38..41) | M4 painel; exceção ao ADR-008 (bucket público) |
| M8-B | Cardápio no app ao planejar + filtro "Compatível comigo" (US-35, US-36) | M8-A; UX-4 (tela Planejar) |
| M8-C | Surpresa ponta a ponta (US-42..51) | M4 reservas confirmadas; M8-A (item do cardápio); revisão de privacidade; textos jurídicos |

Custo: **sem serviço externo novo** (Supabase Storage/DB atuais); sobe uso de storage com fotos (avaliar no plano gratuito — COST-ESTIMATE).
Gate: testes de papel (dono/gerente/funcionário) e de acesso cruzado do cardápio e da surpresa, testes de API de minimização (convidado e restaurante), EXIF removido, prazos/expiração, Gatekeeper APPROVED, aprovação do usuário.

## 9. Riscos

| ID | Risco | Mitigação |
| -- | ----- | --------- |
| R-01 | Surpresa usada para pressão/assédio (ex.: pedido de namoro em público sem vontade) | Consentimento prévio às cegas, limites, revogação, recusa final, só após reserva confirmada, denúncia |
| R-02 | Tag "sem glúten"/alérgeno incorreta causa dano à saúde | Aviso fixo; tags autodeclaradas; nunca prometer segurança alimentar |
| R-03 | Vazamento de restrições do outro pelo filtro do casal | US-37 rejeitada (C-8) |
| R-04 | Restaurante não executa a surpresa aceita | Fora do app; coletar feedback pós-encontro (Could) |
| R-05 | Escopo cresce (mesas/ocorrências para os novos papéis, pagamento, pedidos) | Fora deste D-18; cada item exige decisão nova |
| R-06 | Fotos com conteúdo impróprio ou pessoas | Regra de uso + moderação do admin |
| R-07 | Convidado infere o tipo pela recusa do restaurante | Mensagem neutra única para o convidado |

## 10. Notas para o QA

- Papéis: funcionário não cria/edita/exclui item nem decide surpresa; só muda disponibilidade; gerente e dono editam.
- Observações: links/e-mail/telefone/@ recusados no servidor; limites de 200/140 caracteres.
- Acesso cruzado: operador B × cardápio/surpresa de A; usuário comum e `anon` × escrita de cardápio; convidado × conteúdo da surpresa (resposta da API inteira inspecionada); restaurante × nome do convidado/perfil/restrições.
- Arquivo salvo no bucket sem EXIF (baixar e inspecionar); limites 1 KB/5 MB e tipos MIME no servidor, não só no painel.
- Máquina de estados: todas as transições válidas e inválidas, concorrência (convidado revoga enquanto o restaurante aceita), prazos nas bordas (exatamente 2 h/3 h/6 h/12 h), expiração idempotente.
- Cascatas: cancelar reserva, unmatch, bloqueio, exclusão de conta, desativar restaurante, item ficar indisponível.
- Conflito tipo × limite; segunda surpresa e nova surpresa após recusa recusadas.
- Bucket público: arquivo de item oculto/excluído deixa de ser servido.
- US-36: sem consentimento o filtro some; restrições não aparecem na resposta do outro participante.
- Fixtures sintéticas; nada de foto ou dado real.

## 11. OPEN QUESTIONS e respostas

| ID | Pergunta | Situação |
| -- | -------- | -------- |
| OQ-D18-01 | Quem edita o cardápio? | **RESPONDIDA** (C-6): dono e gerente editam; funcionário só vê e muda disponibilidade |
| OQ-D18-02 | Selo "bom para os dois"? | **RESPONDIDA** (C-8): não |
| OQ-D18-03 | Preço obrigatório ou "sob consulta"? | OPEN QUESTION — padrão PROPOSTA: obrigatório |
| OQ-D18-04 | Bucket das fotos do cardápio | OPEN QUESTION — padrão PROPOSTA: leitura pública, upload só por dono/gerente |
| OQ-D18-05 | Prazos (revogar 2 h; convidado 24 h/6 h; restaurante 3 h; criar 12 h) | OPEN QUESTION — padrão PROPOSTA: os valores acima, em `app_config` |
| OQ-D18-06 | Os dois podem fazer surpresa no mesmo encontro? | OPEN QUESTION — padrão PROPOSTA: uma surpresa por reserva |
| OQ-D18-07 | Tipos e limites | **RESPONDIDA** (C-7): listas fechadas + observação curta moderada |
| OQ-D18-08 | Jurídico: base legal, papel do restaurante, retenção | **Decidir depois** (usuário) — checklist jurídico do M6 |
| OQ-D18-09 | Aprovar o Marco 8? | **RESPONDIDA** (C-5, D-19): aprovado |
| OQ-D18-10 | Vínculos `operator` existentes viram `dono`? Quem cria gerente/funcionário (admin, ou o dono convida)? | OPEN QUESTION — padrão PROPOSTA: `operator` → `dono`; só o admin cria vínculos (como hoje, US-31) |
