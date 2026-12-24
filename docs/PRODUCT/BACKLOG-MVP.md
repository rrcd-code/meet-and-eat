# Backlog do MVP — Android + painel web

Prioridade MoSCoW. Fonte: Pitch v3, módulo multiperfil (fases 1–3 reduzidas), benchmark (BR-xx), DECISIONS-M0.
Todos os critérios são verificáveis pelo QA. Limites numéricos ficam em `app_config` com os valores iniciais abaixo. "Servidor" = a regra vale mesmo se alguém chamar a API sem o app.

## Épico E1 — Conta e acesso (Must)

| ID    | História                                                                                    | Critérios de aceite                                                                                                                                                                                                                                                                                                                                          |
| ----- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| US-01 | Como pessoa, quero criar conta com e-mail (código por e-mail) ou Google, para entrar no app | Conta criada e sessão ativa; e-mail duplicado não cria segunda conta; token de acesso expira em 1 h e renova automaticamente; sessão expira após 30 dias sem uso                                                                                                                                                                                             |
| US-02 | Como plataforma, preciso confirmar 18+                                                      | Data de nascimento obrigatória; menor de 18 é bloqueado no servidor e não chega ao onboarding; a conta fica com status `underage` e o mesmo login não consegue refazer o cadastro; a tentativa vai para `audit_log`; o usuário não consegue alterar a data de nascimento depois (só o admin, auditado)                                                       |
| US-03 | Como pessoa, quero aceitar termos e consentimentos separados                                | Termos obrigatórios; consentimento de gênero/"quero conhecer" e de restrições registrados com data e versão; recusar restrições não impede usar o app                                                                                                                                                                                                        |
| US-04 | Como pessoa, quero sair e excluir minha conta                                               | Exclusão pelo app remove perfil da descoberta na hora; dados apagados ou anonimizados conforme o inventário LGPD; o match e a conversa somem também para o outro lado (D-08); as mensagens da conta excluída são apagadas, exceto as cópias em `report_evidence` e em `deleted_conversation_archive` (OQ-16); a exclusão pode ser retomada se falhar no meio |

## Épico E2 — Onboarding gastronômico (Must)

| US-05 | Passo 1: nome, fotos (1–6), gênero, "quero conhecer", bairro/raio | Sem ao menos 1 foto não avança; foto acima de 5 MB é recusada no app e no servidor; metadados EXIF removidos (verificado no arquivo salvo) |
| US-06 | Passo 2: gostos culinários (mín. 3) e estilo de saída | Menos de 3 culinárias não avança |
| US-07 | Passo 3: restrições alimentares (opcional) | Pode pular; restrições nunca aparecem para outros usuários (teste de API) |
| US-08 | Passo 4: até 5 restaurantes favoritos (opcional), da lista de parceiros | Sexto favorito é recusado |
| US-09 | Passo 5: disponibilidade (dias × períodos) e raio | Ao concluir, perfil fica visível na descoberta; onboarding tem no máximo 5 telas de passo; o tempo de conclusão é registrado em `events` (meta de ~4 min é métrica do beta, não critério de aprovação) |
| US-10 | Como pessoa, quero editar meu perfil depois | Alterações refletem no score na próxima carga da descoberta |

## Épico E3 — Descoberta e match (Must)

| US-11 | Ver cards com score 0–100 e 3 motivos | Score calculado no servidor com pesos de configuração; só aparecem pessoas cujo "quero conhecer" é recíproco, dentro do raio, 18+, não bloqueadas, ativas (BR-05, BR-07); contas com `platform_role` diferente de `user` nunca aparecem; perfis sem janela de disponibilidade em comum aparecem com o aviso "Sem horário em comum" (OQ-04); a resposta da API não contém gênero, data de nascimento, coordenadas nem restrições |
| US-12 | Curtir ou passar | Uma interação por par e direção (BR-02); passar tira o card da fila |
| US-13 | Desfazer o último "passar" | BR-06 |
| US-14 | Match mútuo | BR-01; ambos notificados; match nunca duplicado mesmo com likes simultâneos (teste de concorrência) |
| US-15 | Tela de match com até 3 restaurantes compatíveis | Restaurantes respeitam faixa de preço, distância e restrições de ambos; nenhum dado de um aparece para o outro além dos motivos |

## Épico E4 — Conversa (Must)

| US-16 | Chat de texto após o match | Sem match ativo não envia (BR-08); mensagens chegam em tempo real ou ao reabrir; máximo de 1.000 caracteres |
| US-17 | Quebra-gelo pelo gosto em comum | Sugestão gerada por regra a partir das culinárias em comum (sem IA) |
| US-18 | Desfazer match | Chat fecha para os dois |

## Épico E5 — Encontro e reserva (Must)

| US-19 | Propor encontro: restaurante + data + horário | Só restaurantes ativos; horário dentro do funcionamento; não permite data passada |
| US-20 | Aceitar ou recusar a proposta | Ao aceitar, cria pedido de reserva com status "pendente" |
| US-21 | Restaurante confirma ou recusa no painel web | Status muda para confirmada/recusada; histórico com data, hora e responsável; os dois usuários são notificados |
| US-22 | Cancelar pedido/reserva | Status "cancelada"; restaurante e parceiro notificados |
| US-23 | Restaurante vê só o necessário | Painel mostra primeiro nome, nº de pessoas, data/hora e status — nada de chat, fotos, preferências ou restrições (teste de API) |
| US-24 | Dicas de encontro seguro na confirmação | Texto exibido em toda confirmação |

## Épico E6 — Segurança e moderação (Must)

| US-25 | Bloquear | BR-03 |
| US-26 | Denunciar (card, chat, pós-encontro) | BR-04; categorias incluem "aconteceu no encontro" e "parece menor de idade"; ao denunciar, as mensagens do match são copiadas para `report_evidence` antes de qualquer bloqueio ou unmatch |
| US-27 | Admin trata denúncias | Fila de denúncias; ações: arquivar, advertir, suspender, banir; tudo em auditoria |
| US-28 | Limite de abuso | Servidor recusa mais de 30 likes/passes por minuto e mais de 20 mensagens por minuto por usuário (valores em `app_config`) |

## Épico E7 — Painel web restaurante e admin (Must)

| US-29 | Operador entra no painel | Só operadores vinculados; um restaurante nunca vê pedidos de outro (teste de acesso cruzado) |
| US-30 | Admin cadastra/ativa/desativa restaurantes | Restaurante desativado some das sugestões e não recebe pedidos |
| US-31 | Admin cria acesso do operador | Convite por e-mail; papel "operador" vinculado a um restaurante |
| US-32 | Painel com métricas simples para o restaurante | Visualizações nas sugestões e pedidos recebidos (v3) |

## Épico E8 — Métricas do beta (Should)

| US-33 | Registrar eventos pseudonimizados (sem dados identificáveis diretos) | Eventos: onboarding concluído, match, primeira mensagem, proposta de encontro, reserva confirmada; painel admin mostra D30 e funil |

## Épico E9 — Conformidade de loja (Must antes do M6)

| US-34 | Página web para pedir exclusão de conta (exigência da Google Play) | Página pública acessível sem o app; pedido gera exclusão pelo mesmo fluxo do US-04 |

## Épico E10 — Cardápio e surpresa (D-18; Marco 8 aprovado em D-19 — começa após o UX-4)

Detalhes, critérios Dado/Quando/Então, estados, prazos e OPEN QUESTIONS (OQ-D18-01..10) em `docs/PRODUCT/D18-CARDAPIO-E-SURPRESA.md`.

| ID    | História | Status |
| ----- | -------- | ------ |
| US-35 | Ver o cardápio do restaurante ao propor/responder encontro e na reserva | aprovado no escopo do M8-B; detalhes PROPOSTA |
| US-36 | Destacar itens compatíveis com as minhas restrições (com consentimento, nunca revelado ao outro) | aprovado no escopo do M8-B; detalhes PROPOSTA |
| US-37 | ~~Selo "bom para os dois"~~ | rejeitado (D-19) |
| US-38 | Dono/gerente criam/editam/reordenam/excluem categorias e itens (RBAC por restaurante, auditado) | aprovado no escopo do M8-A; detalhes PROPOSTA |
| US-39 | Foto opcional por item (JPEG/PNG/WebP, 1 KB–5 MB, sem EXIF, bucket `menu-photos`) | aprovado no escopo do M8-A; detalhes PROPOSTA |
| US-40 | Dono/gerente/funcionário marcam item indisponível (esgotado) | aprovado no escopo do M8-A; detalhes PROPOSTA |
| US-41 | Admin oculta item/foto impróprios | aprovado no escopo do M8-A; detalhes PROPOSTA |
| US-42 | Criar surpresa só em reserva confirmada (uma por reserva — PROPOSTA; tipo em lista fechada + observação curta moderada; prato opcional do cardápio e uma nova ideia após recusa do restaurante — CONFIRMADO, D-20) | aprovado no escopo do M8-C; backend D-20 em PR; telas no próximo PR |
| US-43 | Convidado sabe só que existe surpresa; aceita/recusa com limites | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-44 | Criador vê resposta/limites e ajusta | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-45 | Dono/gerente aceitam/recusam surpresa com motivo (funcionário só lê — PROPOSTA) | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-46 | Restaurante vê só o necessário da surpresa, como "para o titular da reserva"/"para o acompanhante", sem nome novo (PROPOSTA) | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-47 | Convidado revoga consentimento até 2 h antes (PROPOSTA, OQ-D18-05) | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-48 | Criador cancela; cascata com a reserva | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-49 | Expiração automática por prazo | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-50 | Denunciar surpresa (contexto `surpresa`) | aprovado no escopo do M8-C; detalhes PROPOSTA |
| US-51 | Avisos só no app (sem push) | aprovado no escopo do M8-C; detalhes PROPOSTA |

## Épico E11 — Perfis completos e quebra-gelo (D-21; Marco 9 aprovado em D-22)

Critérios Dado/Quando/Então, listas de perguntas, modelo de dados e OPEN QUESTIONS (OQ-D21-01..14) em `docs/PRODUCT/D21-PERFIS-E-QUEBRA-GELO.md`.

| ID    | História | Status |
| ----- | -------- | ------ |
| US-52 | Responder 3 perguntas do perfil (≥ 1 em texto obrigatória; 2–200 caracteres; lista original moderada) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-53 | Gravar resposta em áudio (máx. 1 — PROPOSTA; 2–30 s garantidos no servidor; só no app, ouvir/regravar/excluir; microfone só ao gravar) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-54 | Ouvir resposta em áudio no card e no perfil (sem autoplay, TalkBack; link assinado) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-55 | Intenção com 4 valores, obrigatória e visível; amizade só vê amizade (D-22) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-56 | Estilo de vida: bebida, cigarro, atividade física (opcionais, lista fechada) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-57 | Altura e signo (opcionais) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-58 | Filhos e planos de ter filhos (opcionais) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-59 | Profissão (texto moderado ≤ 40) e escolaridade (lista fechada) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-60 | Visibilidade por campo; restaurante nunca recebe os dados novos | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-61 | Card do Descobrir com perfil detalhado | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-62 | Filtro por intenção (desligado por padrão) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-63 | Limite de 25 curtidas/dia (CONFIRMADO, D-22) (meia-noite America/Recife; passar ilimitado) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-64 | Curtir uma foto, resposta ou áudio com comentário opcional ≤ 140 (conta 1 curtida) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-65 | Receber curtida com comentário (na frente do feed — CONFIRMADO, D-22; no topo do chat após o match) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-66 | Enviar pergunta do jogo com revelação (lista fechada; limites por match/dia) | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-67 | Responder; revelação só quando os dois responderam | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-68 | Jogo não conta como não lida nem no limite de mensagens | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-69 | Denúncia, bloqueio e exclusão no jogo | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-70 | Admin modera respostas, áudio (ouve a cópia da denúncia), profissão, comentários e jogo | aprovado no M9 (D-22); detalhes PROPOSTA |
| US-71 | Arquivos de áudio copiados/apagados de verdade (fila + `storage-janitor`; cópia de denúncia até resolver, máx. 90 dias) | aprovado no M9 (D-22); mecanismo PROPOSTA |

## Épico E12 — Marco 10: publicação sem gasto, fotos de restaurante, chat vivo e acabamento (D-24, CONFIRMADO 2026-12-23)

| ID    | História | Status |
| ----- | -------- | ------ |
| US-72 | Ponto de não lida e contagem na lista de conversas (sem confirmação de leitura) | backend M10-A (PR); app no M10-B |
| US-73 | Chat e jogo atualizam sozinhos (sinal sem conteúdo + recarga pelas RPCs) | backend M10-A (PR); app no M10-B |
| US-74 | Capa do restaurante: dono/gerente envia/troca/remove; admin oculta com motivo; app mostra no Planejar e no cardápio | backend M10-A (PR); painel e app no M10-B |
| US-75 | "Confirme sua intenção" uma vez só (fechar no X conta como visto) — CONFIRMADO (D-24) | backend M10-A (`dismiss_intent_confirm`); app no M10-B |
| US-76 | Preparar a publicação sem gastar | docs (branch próprio) |

Pendências do M10-A (P3 de PRs anteriores que ficam para depois):

- Admin: exigir nota ao reexibir/aprovar e ao encerrar revisão (PR #40 P3-4) — o painel hoje envia nota vazia; mudar junto com o painel.
- Profissão vazia não pode ser reexibida pelo admin; resposta oculta conta para o mínimo de 1 (PR #40 P3).
- Painel: "Ver conta" no item `jogo_resposta`; "Atualizar" renovar o `now`; rótulo visível duplo "Liberar"; teste do mapeamento `p_*` com `supabase.rpc` mockado (PR #42 P3).
- App: P3-1 perfil aberto "preso" com feed vazio; P3-3 recarga da cota sem nova tentativa (PR #45 P3).
- Ordem dos gatilhos na exclusão de conta × revogação da surpresa (PR #37 P3, informativo; risco de deadlock raro).
- M10A-OQ-01: tirar `messages` da publicação do Realtime depois que o app usar só o sinal.
- M10A-OQ-02: ordenar conversas pela última mensagem.

## Pendências técnicas e OPEN QUESTIONS do M2 (QA/Gatekeeper)

- OQ-12: consentimentos duplicados (mesmo tipo/versão) — manter como log append-only?
- OQ-13: validar que `version` do consentimento é a versão vigente dos termos.
- OQ-14: `set_birth_date` deve ser permitido em conta suspensa?
- US-01: expiração da sessão após 30 dias sem uso — configurar no Supabase hospedado (M6).
- G-06: score em `packages/shared` é PROPOSTA; no M3, testar paridade com a implementação no servidor.
- G-08: fixar GitHub Actions por SHA + Dependabot.
- G-09: login por senha do Supabase ativo por padrão; desativar no projeto hospedado (ADR-005, sem senha).
- Leitura de `profiles` pelo admin com auditoria (M5).
- ~~PR #3 (QA, P3): ao retomar o app no meio do onboarding, os campos não vêm preenchidos (dados já salvos no servidor) — preencher no M3/edição de perfil (US-10).~~ RESOLVIDO no PR #16 (cada passo carrega o que já está salvo; falha não bloqueia). A tela de edição de perfil (US-10) segue no backlog.
- PR #3 (QA): evidência de EXIF removido e do limite de 5 MB em aparelho real + fluxo Maestro — PENDENTE (depende do emulador/aparelho do usuário).
- PR #3 (QA/Gatekeeper, P3): tempo do onboarding medido desde a criação da conta (medir desde o aceite dos termos); revogar consentimento de gênero deixa conta ativa sem gênero (sair da descoberta e pedir novo aceite); moderação precisa remover a única foto de perfil ativo (função de admin no M5); raio gravado fora da RPC de disponibilidade.
- OQ-15 (GK-08): retenção de `events` (proposta 13 meses) — rotina de expurgo criada no M5 (`private.purge_expired`, diária via `pg_cron`); prazo segue PROPOSTA até o jurídico.
- PR #3 (Gatekeeper, P3): N-01 teste de delete no storage sem controle positivo; N-02 rotina de limpeza de arquivos órfãos no storage.
- PR #4: usuários sem localização não aparecem na descoberta (raio exige distância) — avaliar fallback por bairro.
- PR #4 (QA, P2 registrado): US-14 "ambos notificados" — notificação push depende do Firebase Cloud Messaging (ADR-006), conta externa que o usuário precisa criar e aprovar. Até lá, o match aparece na aba Matches de quem curtiu primeiro. PENDENTE DE APROVAÇÃO.
- PR #4 (QA, P3): limite diário de denúncias definido em 10 (PROPOSTA); contexto "encontro" ainda sem tela (chega com as reservas no M4).
- OQ-16: retenção do arquivo de conversas de contas excluídas (`deleted_conversation_archive`, PROPOSTA 90 dias) e de evidências — jurídico; criar rotina de expurgo.
- PR #5 (QA/Gatekeeper, P3): histórico oculto quando o outro participante está suspenso (confirmar com PO).
- ~~PR #5 (QA/Gatekeeper, P3): mensagem só com U+3000/U+2003+U+200D aceita; `touch_activity` roda em conta excluída; teste "admin não lê mensagens" deve usar match ativo.~~ RESOLVIDO no PR #15 (migration `20261211050000_p3_hardening.sql`, testes `06_hardening`).
- OQ-18 (GK-9): conta suspensa ou de menor não se autoexclui (pedido pelo suporte) — confirmar com o jurídico o equilíbrio entre direito de exclusão (LGPD) e prevenção de fraude/menores.
- OQ-17: mensagens de match desfeito ficam guardadas (fechadas para os dois); o inventário LGPD dizia "até exclusão do match" — decidir prazo com o jurídico.
- PR #5 (QA, P3): `reports.reported_id` vira nulo quando o denunciado exclui a conta — o admin usa o arquivo de conversas; avaliar guardar um identificador pseudônimo.
- PR #5: Edge Function `delete-account` sem teste automatizado — validar no emulador e criar teste de integração no M6.
- GK-7 (PR #4, P3): "pass" da denúncia conta no limite por minuto.
- ~~GK-8 (PR #4, P3): `touchActivity` ignora erro sem registrar.~~ RESOLVIDO no PR #16 (continua não bloqueante; em dev registra só o código do erro).
- PR #9 (QA, P3-4): notificações de reserva (US-21/22) ficam para o próximo PR. ~~Evento `reserva_confirmada` (US-33)~~ RESOLVIDO no PR #15 (com `proposta_encontro`; PROPOSTA: atribuído ao pseudo_id de quem propôs).
- ~~GK9-1 (PR #9, Gatekeeper, P3): US-31 convite por e-mail não implementado — `admin_link_operator` exige conta já existente.~~ RESOLVIDO no M5 (Edge Function `invite-operator`).
- ~~GK9-2 (PR #9, Gatekeeper, P3): adicionar testes pgTAP com `anon` para as RPCs do M4 (devem falhar sem sessão).~~ RESOLVIDO no PR #15.
- ~~PR #15 (QA, P3): `send_message` remove do início/fim só os caracteres do `btrim` do M3; um ZWJ (U+200D) e outros invisíveis nas bordas ficam gravados na mensagem. Avaliar aparar com o mesmo conjunto de caracteres da checagem de mensagem vazia.~~ RESOLVIDO no PR do endurecimento P3 parte 2 (migration `20261217000000_p3_hardening_2.sql`; seletores de variação e tags de emoji são preservados — P3-07).
- ~~PR #15 (QA, P3): mensagem só com uma marca combinante solta (ex.: U+0301) é aceita. Avaliar recusar mensagens sem nenhum caractere-base visível.~~ RESOLVIDO no endurecimento P3 parte 2 (P3-07).
- PR #15 (QA, P3): no Supabase real, conferir se `service_role` mantém EXECUTE nas funções de gatilho `private.validate_reservation_transition()` e `private.touch_proposal()` (privilégio padrão do projeto) e decidir se ele também deve ser revogado.
- ~~GK9-3 (PR #9, Gatekeeper, P3): rotina de expurgo de `reservation_requests` após 12 meses.~~ RESOLVIDO no M5 (`private.purge_expired`, prazos PROPOSTA M5-02).
- ~~GK9-4 (PR #9, Gatekeeper, P3): vínculo de operador pula a checagem de idade do onboarding — PO confirmar.~~ CONFIRMADO pelo usuário em 2026-12-11 22:51 (D-14).
- ~~GK10-1 (PR #10, P3): timeout global do Jest subiu para 15 s por lentidão no CI; restringir às suítes de tela ou ajustar workers.~~ Mitigado no PR #16 (15 s só em `plan-screen`), mas voltou a falhar no PR #18 (`food`, `onboarding-resume`). RESOLVIDO no PR #19: causa raiz era a transpilação/carga preguiçosa do `react-native` (cache do Jest sempre frio no CI) cobrada dentro do 1º teste de cada suíte (~3 s sozinho; >5 s com o runner disputado pelos testes do web em paralelo). Correção: `apps/mobile/jest/warmup.js` (setup pré-carrega os módulos de UI), `maxWorkers: '50%'` e `pnpm test` com `--workspace-concurrency=1`; `jest.setTimeout(15000)` removido — nenhum teste passa de ~0,1 s com cache frio.
- ~~GK10-2 (PR #10, P3): mudanças de status do plano não são anunciadas ao leitor de tela.~~ RESOLVIDO no PR #16.
- ~~GK10-3 (PR #10, P3): `get_my_matches` é buscado de novo a cada foco da tela do plano.~~ RESOLVIDO no PR #16.
- ~~GK10-4 (PR #10, P3): se `get_my_matches` falha sem `other`, a tela do plano mostra erro geral mesmo com os planos carregados.~~ RESOLVIDO no PR #16.
- ~~GK11-1 (PR #11, P3): histórico mostra o nome do operador — PO confirmar.~~ CONFIRMADO pelo usuário em 2026-12-11 22:51 (D-14).
- ~~GK11-2 (PR #11, P3): a lista é recarregada mesmo quando a recusa falha.~~ RESOLVIDO no PR #16.
- ~~GK11-3 (PR #11, P3): clicar fora do diálogo de recusa não o fecha.~~ RESOLVIDO no PR #16.
- PR #16 (QA, P3): ~~a política de SELECT de `dietary_private` não exige consentimento `restricoes_alimentares` ativo (o app filtra ao ler)~~ (RESOLVIDO no endurecimento P3 parte 2 — P3-06), e revogar o consentimento apaga as restrições em vez de só ocultá-las — avaliar checar consentimento na RLS e confirmar com o PO se a exclusão na revogação é o comportamento desejado.
- ~~PR #16 (QA, P2): `pnpm lint` não rodava o ESLint do app (`expo lint` sob `pnpm -r` saía 0 sem analisar).~~ RESOLVIDO no PR #16 (script `eslint src`; erro `set-state-in-effect` da tela do plano corrigido).
- M5-16 (Gatekeeper PR #17, P3, OPEN QUESTION ligada à OQ-16): `deleted_conversation_archive` guarda `remaining_user_id` com os mesmos textos/horários da evidência; se a pessoa denunciada exclui a conta, o admin pode inferir quem denunciou. Mitigar pseudonimizando os ids no arquivo ou excluindo as mensagens já usadas como evidência.
- GK16-1 (PR #16, P3): o diálogo de recusa fecha quando o usuário arrasta o mouse para fora dele (ex.: ao selecionar texto), perdendo o motivo digitado.
- ~~GK16-2 (PR #16, P3): o consentimento de restrições alimentares aparece desmarcado quando a lista de restrições está vazia, mesmo com o consentimento ativo.~~ RESOLVIDO no UX-3: salvar a lista vazia agora revoga o consentimento (`saveDietary([])`), então não sobra consentimento ativo sem restrições.
- QA20-1 (PR #20, P3, [QA](https://github.com/rrcd-code/meet-and-eat/pull/20#issuecomment-7813480383)): ainda dá para descobrir se um e-mail tem conta chamando a API de Auth do Supabase direto (`signInWithOtp` com `shouldCreateUser: false` responde 422 sem conta × 200 com conta). A página já mostra a mesma mensagem neutra em todos os casos, inclusive no limite de reenvio 429 (corrigido no PR #20). Mitigar no servidor (ex.: hook/Edge Function de envio com resposta uniforme) — avaliar no M6.
- ~~QA20-2 (PR #20, P3, [QA](https://github.com/rrcd-code/meet-and-eat/pull/20#issuecomment-7813480383)): a Edge Function `delete-account` devolve 400 genérico para qualquer falha de `prepare_account_deletion`, e a página mostra a mensagem do suporte. Devolver códigos distintos (ex.: `not_allowed` para menor/suspensa/banida × erro inesperado) e mapear no app e na página.~~ RESOLVIDO no servidor no endurecimento P3 parte 2 (P3-05): `{ error: underage | suspended | banned | last_admin }` com 400, `not_authenticated` 401, `internal` 500. O painel já trata 400/401/5xx; **mensagem específica por código** na página e no app fica para um PR de UI.
- ~~QA20-3 (PR #20, P3 agora, **P2 antes do beta**, [QA](https://github.com/rrcd-code/meet-and-eat/pull/20#issuecomment-7813480383)): `prepare_account_deletion` não recusa contas de admin nem de operador; o último admin pode excluir a própria conta e deixar a plataforma sem administração. Aguarda decisão do usuário (OPEN QUESTION em `docs/STATUS.md`).~~ RESOLVIDO para admin (D-15, P3-04: último admin ativo recebe `last_admin`). Operador continua podendo se autoexcluir (não há decisão para recusar).
- QA20-4 (PR #20, M6, [QA](https://github.com/rrcd-code/meet-and-eat/pull/20#issuecomment-7813480383)): a hospedagem do painel precisa servir o `index.html` em `/excluir-conta` (fallback de SPA), e a página divide a sessão com o painel no mesmo navegador (entrar nela troca a sessão do painel; sair ao final desconecta o painel). Avaliar domínio/subcaminho próprio ou armazenamento de sessão separado.
- QA20-5 (PR #20, P3, [QA reteste](https://github.com/rrcd-code/meet-and-eat/pull/20#issuecomment-7813592427)): falha 5xx ao enviar o código também mostra a mensagem neutra ("código enviado"); avaliar mensagem de "tente de novo" sem revelar se a conta existe.
- GK20-2..4 (PR #20, P3, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/20#issuecomment-7813631098)): a página trata um 403 que a `delete-account` nunca devolve; o foco não muda quando o passo muda (leitor de tela); ajuste de texto no diálogo de confirmação.
- GK22-1 (PR #22, P3, = QA P3-1, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/22#issuecomment-7822845129)): mapear `error` → mensagem no painel e no app. Para `last_admin`: "é preciso outro admin ativo antes de excluir esta conta" (hoje aparece o texto de suspensa/menor).
- GK22-2 (PR #22, P3, = QA P3-2, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/22#issuecomment-7822845129)): corrigir a dica do `DEVELOPMENT.md` sobre testar a exclusão com `admin@exemplo.test` (é o último admin local e recebe `last_admin`); usar um usuário do app ou criar um segundo admin antes.
- GK22-3 (PR #22, P3, = QA P3-2, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/22#issuecomment-7822845129)): rodar `supabase/functions/delete-account/errors.test.ts` no CI e fazer typecheck do `index.ts` (Deno), ex.: `deno check` ou job com Node 22 e strip-types.
- GK22-4 (PR #22, P3, doc, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/22#issuecomment-7822845129)): a seção da página de exclusão no `DEVELOPMENT.md` cita só menor/suspensa/banida como recusas; incluir o último admin (D-15).
- GK23-1 (PR #23, P3, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/23#issuecomment-7829450653)): com `appVersionSource: remote` no `eas.json`, o `versionCode: 1` do `app.json` só vale como valor inicial no primeiro build; depois o EAS ignora o campo. Incluir no runbook do M6 que ninguém deve editar o `versionCode` à mão.
- GK23-2 (PR #23, P3, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/23#issuecomment-7829450653)): o limite de 100 e-mails/dia do Resend gratuito cabe no beta, mas os reenvios de código contam no total. Acompanhar no D0 do teste fechado, quando os convites saem juntos.
- QA24-3 (PR #24, P3, [QA](https://github.com/rrcd-code/meet-and-eat/pull/24#issuecomment-7829610156)): não há mecanismo para avisar o usuário sobre nova versão dos termos/política nem para pedir novo aceite fora do onboarding (L-29, OQ-13). Definir junto com o jurídico antes de publicar mudanças.
- GK26-1a (PR #26, P3, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/26#issuecomment-7952032291)): RPC nova para o perfil completo do candidato (cozinhas, estilo, faixa de preço, favoritos, horários — hoje só "select own"; o perfil detalhado mostra apenas o que é em comum nos motivos do `get_discovery_feed`). **PENDENTE** — responsável: Arquiteto + Backend; marco: a definir (não está no escopo do UX). Exige revisão de privacidade/LGPD própria (minimização) e aprovação antes de mudar o banco.
- GK26-1c (PR #26, P3; renumerado de um segundo "GK26-1" — GK27-2): imagens/ilustrações de restaurante nos cards — **RESOLVIDO no UX-4** com capa ilustrada própria (gradiente da paleta + ícone + inicial; DS-03, sem fotos de banco de imagens). Foto real do restaurante: OPEN QUESTION UX4-OQ-04. (GK26-1b = edição do raio, resolvida no UX-3 junto com o GK26-2.)
- ~~GK26-2 (PR #26, P3): "Ampliar raio" levava à aba Perfil, que não editava o raio.~~ RESOLVIDO no UX-3 (`feat/ux-3-perfil-privacidade`): o botão abre `/edit/availability` (raio + disponibilidade).
- GK26-3 (PR #26, P3): checklist de 10 itens no aparelho do QA do PR #26 (Expo Go SDK 58 sem erro de worklets, gesto, TalkBack, "Remover animações", háptico, confete em tela ≤ 360 dp) — **PENDENTE** (depende do aparelho do usuário); evidência obrigatória para fechar o gate do Marco UX.
- UX3-OQ-01 (UX-3, OPEN QUESTION): reordenar fotos exige RPC nova (o banco não concede UPDATE em `profile_photos.position` e há `unique (profile_id, position)`). Hoje: a 1ª é a principal; foto nova entra no primeiro lugar livre. **PENDENTE DE APROVAÇÃO** (migração).
- UX3-OQ-02 (UX-3, OPEN QUESTION): lista de bloqueados e desbloquear — a RLS só deixa ler as próprias linhas de `blocks` (sem nome da outra pessoa) e não há RPC de desbloqueio. O app mostra só a contagem. Exige RPC nova + decisão de produto.
- UX3-OQ-03 (UX-3, OPEN QUESTION, L-27): "Baixar meus dados" (portabilidade) — não há caminho no backend. Exige Edge Function/RPC + decisão jurídica de formato e prazo.
- UX3-OQ-04 (UX-3, OPEN QUESTION, L-23/I-04): links para termos e política — não há URL publicada (rascunhos "não publicar"). A tela "Privacidade e dados" mostra data e versão do aceite, sem link.
- QA27-6 (PR #27, P3, observação anterior ao PR): o servidor permite revogar `termos`/`privacidade` (`consents_revoke_own`); a UI não oferece (PROPOSTA L-23). Decidir com o jurídico se o banco deve recusar ou se revogar deve encerrar a conta. **PENDENTE**.
- UX3-OQ-05 (UX-3, OPEN QUESTION, I-11): editar bio — a coluna existe com grant de UPDATE, mas o app nunca coletou bio e a política não a lista; não incluído sem decisão. A pré-visualização já mostra a bio gravada, se existir (QA27-5).
- GK27-1 (PR #27, P3, [Gatekeeper](https://github.com/rrcd-code/meet-and-eat/pull/27#issuecomment-7953102309)): arquivo órfão no storage quando `removePhoto` apaga a linha e o `storage.remove` falha (a ordem linha → arquivo é exigida pelo GK-01; a grade recarrega e não há como tentar de novo). Ligado ao **N-02** (rotina de limpeza de órfãos no servidor) e à L-14/M5-12. **PENDENTE** — responsável: Backend.
- ~~GK27-2 (PR #27, P3): ID duplicado `GK26-1` no backlog.~~ RESOLVIDO no UX-4: GK26-1a (RPC do perfil completo) e GK26-1c (imagens de restaurante).
- ~~GK27-3 (PR #27, P3): UX3-OQ-02..04 só no backlog.~~ RESOLVIDO no UX-4: constam no `DECISION-LOG.md` (seção "Marco UX") e no `STATUS.md` como PENDENTE DE APROVAÇÃO.
- ~~GK28-1 (PR #28, P3): comentário de `lib/photo-bytes.ts` atribuía a falha ao "fetch do React Native".~~ RESOLVIDO no UX-4: o comentário cita o `expo/fetch` (fetch global do SDK 58).
- ~~GK28-2 (PR #28, P3): faltavam testes "erro do storage → sem insert" e "erro no insert → remove".~~ RESOLVIDO no UX-4 (`photo-upload.test.ts`).
- GK28-3 (PR #28, P3): objetos de 14 bytes gravados antes do PR #28 continuam no bucket/tabela; o usuário precisa remover e readicionar. Limpeza automática junto do N-02. **PENDENTE** — responsável: Backend.
- UX-4 bug do aparelho (foto nova não entrava no primeiro lugar livre): **CORRIGIDO no cliente** — `uploadPhoto` calcula a posição a partir da lista atual do servidor (não do estado da tela) e tenta de novo uma vez se a posição for ocupada no meio do caminho (`23505`); o onboarding ganhou a mesma guarda contra toque duplo da edição e numera as fotos pela ordem exibida. Verificar no aparelho.
- UX4-OQ-01 (UX-4, OPEN QUESTION): indicador de "não lida" na lista de conversas — o banco não guarda leitura (`messages` não tem `read_at` nem há tabela de leitura). O app não mostra o ponto. Exige migração + decisão de produto (privacidade: confirmação de leitura visível ou não). **PENDENTE DE APROVAÇÃO**.
- ~~UX4-OQ-02 (UX-4): a lista de conversas busca a última mensagem com uma consulta por match.~~ **RESOLVIDA no M10-A (M10A-01):** `get_my_matches` devolve a última mensagem.
- UX4-OQ-03 (UX-4, **OPEN QUESTION — PENDENTE DE APROVAÇÃO**, ligada à UX3-OQ-01): com uma foto só na posição 2, a nova vai para a 0 e vira a principal — o banco não deixa mover posições (sem UPDATE em `position`). Compactar/reordenar exige RPC (migração).
- UX4-OQ-04 (UX-4, OPEN QUESTION): foto real do restaurante nos cards — `get_match_restaurants` não devolve imagem e não há coluna/bucket para isso. Hoje: capa ilustrada própria. Exige migração + regra de direitos de imagem (o restaurante envia pelo painel). **PENDENTE DE APROVAÇÃO**.
- ~~M8B-OQ-01~~ **FECHADA (D-20, usuário, 2026-12-22): só a etiqueta exata, sem inferência; o app já faz assim.** Texto original: (PR #33, QA P3-3) inferência entre etiquetas no filtro "Compatível comigo" (US-36) — hoje cada restrição só casa com a etiqueta ligada a ela; um item `vegano` não aparece como compatível para quem marcou `vegetariano` (nem `sem_lactose`). Decidir se haverá regras de implicação (ex.: vegano ⇒ vegetariano e sem lactose) e quem as mantém (catálogo no banco vs. app). **PENDENTE DE APROVAÇÃO**.
- M8C-BL-01 (painel surpresa, OPEN QUESTION M8C-15 item 2): RPC `admin_list_surprises` (fila de moderação entre restaurantes, só metadados — status, restaurante, horário, quais observações existem/estão ocultas — e conteúdo só via `admin_get_surprise` auditada). Hoje a fila é pela denúncia `surpresa` e pelo painel de cada restaurante. **PENDENTE** — responsável: Backend.
- M8C-BL-02 (GK PR #34, nit): dois participantes criando surpresa ao mesmo tempo na mesma reserva caem em `23505` cru (unique) em vez de `surprise_exists`; tratar com `exception when unique_violation` em `create_surprise` + pgTAP. O app já mostra texto genérico. **FEITO** em `feat/m8-d20-surpresa-ajustes-db` (D20-06; a corrida em si não é simulável no pgTAP de uma sessão — o caminho está no código).
- M8C-BL-04 (D-20, próximo PR do app/painel): app — escolher prato disponível na surpresa de comida (`get_restaurant_menu`), "Criar outra ideia" quando `can_create_again` (a nova ideia herda os limites do convidado: desativar tipos em conflito; não há nova pergunta ao convidado), espelho do conflito `pedido_de_namoro` × `nada_em_publico` em `surprise-rules.ts`, pegar a linha mais nova por reserva; painel — marca "prato esgotado/oculto/excluído" (`menu_item_unavailable`, pode vir sem nome), `decide_until` no lugar da constante de 3 h, escolher a tentativa mais nova por pedido (`attempt`). **PENDENTE** — responsável: Mobile/Web.
- M8C-BL-03 (GK PR #34 P3-3, OPEN QUESTION): US-48 diz que o convidado "é avisado" do cancelamento; com M8C-09 ele só sabe em T = horário − 3 h. PO confirmar, junto com M8C-08 item 3. **PENDENTE DE APROVAÇÃO**.
- M6 jurídico (PR de rascunhos `docs/M6/loja-e-juridico/`): inconsistências entre textos de consentimento do app e a política (I-01..I-13 em `CHECKLIST-REVISAO-JURIDICA.md`) — corrigir o app **depois** da revisão jurídica (ex.: link para termos/política na tela de consentimento, tela de revogação, explicação do campo bairro). O UX-3 (`feat/ux-3-perfil-privacidade`) resolveu as de UI que não dependem do jurídico: I-01, I-02, I-06 (e GK16-2); I-08 parcial — status no `CHECKLIST-REVISAO-JURIDICA.md` §B.1.

## Could / Won't (MVP)

- Could: avaliação pós-encontro simples; aviso de mensagem ofensiva.
- Won't: iOS, planos pagos, verificação documental, videochamada, SOS, mapa de mesas, gerente/funcionário (exceto no cardápio — D-19), ocorrências completas, ML.

## Cenários obrigatórios de QA (do módulo multiperfil, aplicáveis ao MVP)

Restaurante não acessa pedido de outro · operador sem vínculo não altera pedido · dois pedidos simultâneos não geram estado inconsistente · cancelamento atualiza status e notifica · mudança de status gera histórico · usuário não vê dados privados de outros · ações de admin vão para auditoria.

## Pendências do M9-A1 (Gatekeeper PR #40, P3 — não bloqueiam)

- PO: confirmar as PROPOSTA de revisão por pessoa de 30 dias, impressão permanente do texto oculto (M9A1-03), bio sob as mesmas regras e OQ-D21-01 (migração `conhecer_pessoas`) antes do beta.
- Privacidade: definir prazo de retenção de `private.moderation_fingerprints` (hoje só sai ao aprovar ou excluir a conta) e registrar no baseline; texto curto ocultado (ex.: "oi") passa a ocultar todo reuso da mesma pessoa.
- Admin: exigir nota ao reexibir/aprovar e ao encerrar revisão (hoje aceita vazia).
- App (M9-B): tratar `answer_not_allowed` e "bio em revisão" na edição da bio; `display_name` segue sem moderação (issue própria).
- Do QA: resposta oculta conta para o mínimo de 1; homóglifos/leet passam pela impressão depois da revisão; corrida na primeira ocultação; recusa por raio ~0,3 ms mais lenta no banco; bio > 500 cai no CHECK bruto (código limpo); varredura das bios antigas antes do beta.

## Pendências do M9-A2 (QA PR #41, P3)

- **ADIADO (D-23, 2026-12-23):** resposta em áudio (US-53, US-54, US-71). Só volta com conversão do áudio no servidor (paga, precisa de aprovação). Reaproveitar o branch `archive/m9-audio-d346e64`; os itens de áudio abaixo valem quando o áudio voltar.

- App (M9-E): denunciar **antes** de bloquear — `block_user` apaga os jogos do match e a evidência do jogo se perde se o bloqueio vier primeiro.
- App (M9-C/M9-D): o player de áudio **para em min(duração devolvida pelo servidor, 30 s)** — mitigação do risco residual do M9A2-03.
- App (M9-C): acrescentar uma gravação real do Android com `expo-audio` (tom ou silêncio sintético) como fixture em `supabase/functions/_shared/fixtures/`; gravar exatamente AAC-LC mono 44,1/48 kHz, ~64 kbps, M4A não fragmentado.

## Pendências P3 consolidadas dos PRs #25–#45 (M10, 2026-12-23)

Levantadas pela API REST nos comentários finais de QA e Gatekeeper de cada PR. Sem duplicar o que já está acima (GK26-1a/3, GK27-1, GK28-3, UX3/UX4-OQ, M8C-BL-01..04, pendências do M9-A1/A2). Itens marcados "a conferir" podem ter sido resolvidos por um PR posterior sem registro. Nenhum bloqueia o beta sozinho; os de aparelho entram nos gates de `docs/M6/PRONTO-PARA-PUBLICAR.md` §3.

### App (mobile)

- GK25-1 ([GK #25](https://github.com/rrcd-code/meet-and-eat/pull/25#issuecomment-7830426422)): `PrimaryButton` dispara háptico leve em todas as telas — registrar como padrão do design system ou retirar. **PO**.
- GK29-2 ([GK #29](https://github.com/rrcd-code/meet-and-eat/pull/29#issuecomment-7954744958)): `KeyboardAvoidingView behavior="padding"` em todas as `Screen`/`ScrollScreen` pode dobrar o espaço no Android — confirmar no aparelho; se ocorrer, `height`/`undefined` ou `keyboardVerticalOffset`.
- ~~GK29-3~~ ([GK #29](https://github.com/rrcd-code/meet-and-eat/pull/29#issuecomment-7954744958)): em Matches, falha na recarga com dados já na tela não mostra aviso (sugestão: `ErrorText` discreto). **Corrigido no M10-B: aviso discreto e puxar para atualizar.**
- ~~GK33-1~~ ([GK #33](https://github.com/rrcd-code/meet-and-eat/pull/33#issuecomment-7960722696)): o parâmetro `name` da rota do cardápio entra no subtítulo sem checagem (deep link mostra nome falso, só visual) — usar o nome do servidor. **Corrigido no M10-B: nome (e capa) vêm do servidor; o parâmetro da rota é ignorado.**
- ~~GK33-2~~ ([GK #33](https://github.com/rrcd-code/meet-and-eat/pull/33#issuecomment-7960722696)): `loadSavedDietary` lê `dietary_private` em paralelo com a checagem de consentimento — fazer em sequência (minimização). **Corrigido no M10-B: consentimento primeiro; sem ele `dietary_private` nem é lida.**
- ~~GK35-4~~ ([GK #35](https://github.com/rrcd-code/meet-and-eat/pull/35#issuecomment-7963218366)): cards da surpresa com `accessibilityLabel` em `View` sem `accessible` — confirmar no TalkBack. **Corrigido no M10-B: rótulo tirado dos contêineres; o título `header` nomeia o card (TalkBack ainda a conferir no aparelho).**
- ~~GK39-1~~ ([GK #39](https://github.com/rrcd-code/meet-and-eat/pull/39#issuecomment-7967784041)): `SurpriseMenuPicker` `Option` sem `checked` no `accessibilityState` (TalkBack pode não anunciar "marcado") — igualar ao `RestaurantCard`. Conferido aberto na `main`. **Corrigido no M10-B: `checked` no `accessibilityState`.**
- ~~GK39-2~~ ([GK #39](https://github.com/rrcd-code/meet-and-eat/pull/39#issuecomment-7967784041)): no ajuste, prato que esgotou fica pré-selecionado sem rádio marcado — mostrar "indisponível" ou limpar a escolha. A conferir. **Corrigido no M10-B: o prato que saiu do cardápio é limpo, com aviso; "Sem prato" fica marcado.**
- ~~GK39-3~~ ([GK #39](https://github.com/rrcd-code/meet-and-eat/pull/39#issuecomment-7967784041)): `surprise-d20.test.tsx` usa a mesma fixture em `before`/`afterRetry` — comentar que a garantia é do servidor (pgTAP 13). **Corrigido no M10-B: comentário no teste apontando o pgTAP 13.**
- ~~GK45-1~~ ([GK #45](https://github.com/rrcd-code/meet-and-eat/pull/45#issuecomment-7982198691)): Descobrir, ramo `!current`: `detail` continua setado e o perfil aberto reaparece sozinho na próxima carga — renderizar `ProfileDetail` também nesse ramo ou limpar `detail`. **Corrigido no M10-B: `ProfileDetail` também no ramo vazio.**
- ~~GK45-3~~ ([GK #45](https://github.com/rrcd-code/meet-and-eat/pull/45#issuecomment-7982198691)): recarga da cota no `resets_at` sem nova tentativa se falhar (só UX; o servidor protege o limite). **Corrigido no M10-B: novas tentativas em 5 s, 30 s e 2 min.**
- ~~GK45-4~~ ([GK #45](https://github.com/rrcd-code/meet-and-eat/pull/45#issuecomment-7982198691)): `projectFor` (teste) duplica a projeção SQL de `get_icebreaker_games` — comentar apontando `20261223010000_m9a2_icebreaker_game.sql`. **Conferido no M10-B: o comentário já existia em `chat-game.test.tsx`.**

- M10B-QA-5 ([QA #49](https://github.com/rrcd-code/meet-and-eat/pull/49#issuecomment-7992773862)): conferir no aparelho o Realtime do chat/jogo (sinal, aviso offline, reconexão) e o TalkBack (contador de não lidas, "Atualizar", rádio `checked`, cards da surpresa do GK35-4). Gate de aparelho do M10.
- QA #49 P3-1..P3-4: corrigidos no próprio PR #49 (teste da guarda de foco do mark-read, nova tentativa da assinatura da capa, cache só em memória, Matches espera a marca de leitura em andamento).
- ~~GK49-1 / QA #49 P3-R1~~ ([GK #49](https://github.com/rrcd-code/meet-and-eat/pull/49#issuecomment-7993279697)): o teste "uma nova tentativa só" da capa passava sem a guarda. **Corrigido no M10-D:** avança em passos com a promessa terminando; a mutação "tentar sempre" faz o teste falhar.
- ~~GK49-2~~ ([GK #49](https://github.com/rrcd-code/meet-and-eat/pull/49#issuecomment-7993279697)): o chat marcava como lida com o app em segundo plano. **Corrigido no M10-D:** `useAppActive` — só marca com `AppState` ativo; ao voltar, marca o que está na tela (teste + mutação). Conferir no aparelho junto com o M10B-QA-5.
- ~~GK49-3~~ (nit): STATUS do M10-B com 566 testes. **Corrigido no M10-D** (572 no merge; 577 com o M10-D).
- ~~M10-D lista viva~~: Matches só atualizava no foco. **Feito no M10-D:** com a aba em foco, os sinais sem conteúdo de todos os matches da pessoa (canal sem filtro; a RLS de `match_signals` limita) recarregam `get_my_matches` agrupados em 400 ms; sai no blur. PROPOSTA: um canal por pessoa em vez de um por match.
- M10D-1 (novo, P3): match novo (sem mensagem) não gera sinal, então só aparece em Matches no foco/puxar (e o match desfeito só some assim) — o sinal só existe para `mensagem`/`jogo` (M10-A) e o DELETE chega vazio. Mudar exige migração. **PENDENTE DE APROVAÇÃO**.

### Painel web

- M12-A (D-35, PROPOSTA): aplicar os tokens da marca (`docs/BRAND/tokens.json`, tema Dia) e a palavra-marca "Meet & Eat." no painel web; hoje só o app usa a marca nova. Fica para depois da escolha do novo símbolo (D35-07).

- ~~GK32-1 ([GK #32](https://github.com/rrcd-code/meet-and-eat/pull/32#issuecomment-7960072462)): depois que gerente ou funcionário sai do restaurante, sem aviso de sucesso nem tratamento de foco.~~ RESOLVIDO no M10-C (`feat/m10c-painel-capa`): aviso "Você saiu de …" com foco.
- ~~GK36-3 ([GK #36](https://github.com/rrcd-code/meet-and-eat/pull/36#issuecomment-7964775589)): `ReportSurprise` — `h2` aninhado sob `h3` e o foco não volta a "Moderar a surpresa atual" ao fechar. A conferir.~~ RESOLVIDO no M10-C: `SurpriseModeration` com `headingLevel` (h4/h5 sob a denúncia) e foco volta ao botão.
- GK36-5 ([GK #36](https://github.com/rrcd-code/meet-and-eat/pull/36#issuecomment-7964775589), nit): admin que também é dono/gerente vê botões de decisão e cada leitura grava `surprises_listed` — documentar se intencional. **PO**.
- ~~CI-46 (PR #46, [GK #46](https://github.com/rrcd-code/meet-and-eat/pull/46#issuecomment-7983427741), [run](https://github.com/rrcd-code/meet-and-eat/actions/runs/51272220618)): `ModerationTab.test.tsx` ("erro do servidor fica no diálogo… Esc fecha e devolve o foco") falhou de forma intermitente na 1ª execução e passou na 2ª, num commit só de docs — estabilizar (estabilidade do CI).~~ RESOLVIDO no M10-C: causa no `Dialog` — com o botão desabilitado no envio o foco caía no `<body>` e Esc não fechava; agora o foco volta ao diálogo e Esc funciona com o foco fora (40 execuções seguidas sem falha).
- ~~QA42-1 ([QA #42](https://github.com/rrcd-code/meet-and-eat/pull/42#issuecomment-7981063384)): mapeamento para `p_kind`/`p_author` sem teste unitário com `supabase.rpc` mockado.~~ RESOLVIDO no M10-C (`lib/moderation.test.ts`).
- ~~QA42-2 ([QA #42](https://github.com/rrcd-code/meet-and-eat/pull/42#issuecomment-7981063384)): item `jogo_resposta` da fila sem "Ver conta".~~ RESOLVIDO no M10-C.
- ~~QA42-3 ([QA #42](https://github.com/rrcd-code/meet-and-eat/pull/42#issuecomment-7981063384)): "Restam" usa relógio fixado na montagem; "Atualizar" não renova o `now`.~~ RESOLVIDO no M10-C ("Atualizar" e cada ação renovam o relógio).
- ~~QA42-4 ([QA #42](https://github.com/rrcd-code/meet-and-eat/pull/42#issuecomment-7981063384)): texto visível "Liberar" igual para aprovar conteúdo e encerrar revisão.~~ RESOLVIDO no M10-C ("Aprovar" × "Encerrar revisão").
- ~~GK48-1~~ ([GK #48](https://github.com/rrcd-code/meet-and-eat/pull/48#issuecomment-7993206230)): a trava anti-laço da capa só parava se a URL assinada se repetisse. **Corrigido no M10-D:** uma nova tentativa automática por caminho; depois para de assinar/renovar e mostra "Tentar novamente" (teste com URL nova a cada assinatura + mutação).
- ~~GK48-3~~ (nit): STATUS do M10-C dizia "Aguarda QA e Gatekeeper". **Corrigido no M10-D.**
- GK48-2 ([GK #48](https://github.com/rrcd-code/meet-and-eat/pull/48#issuecomment-7993206230)): teste manual no navegador com Supabase local (envio real, URL vencendo, admin ocultando) — gate aberto.
- GK42-5 ([GK #42](https://github.com/rrcd-code/meet-and-eat/pull/42#issuecomment-7981121286)): a fila lista `resposta` sem filtrar `answer_kind` — tratar se o áudio voltar (D-23). OPEN QUESTION do autor: ocultar o jogo inteiro pela denúncia (a cópia não traz id do jogo) e fila sem nome da conta. **PO**.

### Banco / backend

- ~~GK31-1~~ ([GK #31](https://github.com/rrcd-code/meet-and-eat/pull/31#issuecomment-7958647988)): o aceite do convite não reconfere se quem convidou ainda é dono ativo nem se o restaurante está ativo (mitigado por revogação e 7 dias). **Já resolvido no M8-B** (`20261222010000_m8b_accept_recheck.sql`, M8A-12, pgTAP 10); conferido no M10-E e fechado contra corrida (GK32-2).
- GK31-2 ([GK #31](https://github.com/rrcd-code/meet-and-eat/pull/31#issuecomment-7958647988)): o aceite confia em `auth.users.email` (seguro só com OTP); se login por senha for ligado, exigir `email_confirmed_at`. **PENDENTE** (fora do M10-E: depende de decisão de produto/jurídico).
- GK31-3 ([GK #31](https://github.com/rrcd-code/meet-and-eat/pull/31#issuecomment-7958647988)): conta existente recebe código genérico do Auth sem contexto (até 20/h por dono) — texto do e-mail no projeto hospedado (L-36). **PENDENTE** (fora do M10-E: depende de decisão de produto/jurídico).
- GK31-4 / GK32-3 ([GK #31](https://github.com/rrcd-code/meet-and-eat/pull/31#issuecomment-7958647988), [GK #32](https://github.com/rrcd-code/meet-and-eat/pull/32#issuecomment-7960072462)): gerente vê e-mails e revoga convites — PROPOSTA (M8A-10/M8A-15) a confirmar. **PO**. **PENDENTE** (fora do M10-E: depende de decisão de produto/jurídico).
- ~~GK32-2~~ ([GK #32](https://github.com/rrcd-code/meet-and-eat/pull/32#issuecomment-7960072462)): `invitation_inviter_ok` não trava o vínculo de quem convidou (corrida dono sai × convite aceito) — `for share`. **Corrigido no M10-E** (`20261223030000_m10e_db_hardening.sql`, M10E-01): o aceite trava o perfil e o vínculo de quem convidou antes de reconferir; corrida provada em `supabase/tests/concurrency/gk32_accept_inviter_race.sh` (falha na `main`, passa no M10-E).
- GK34-QA ([QA #34](https://github.com/rrcd-code/meet-and-eat/pull/34#issuecomment-7961927836)): filtro de contatos não pega números por extenso, letras espaçadas, leetspeak e "(at)" — limite conhecido (M8C-11), depende de denúncia.
- ~~GK36-4~~ ([GK #36](https://github.com/rrcd-code/meet-and-eat/pull/36#issuecomment-7964775589)): pgTAP sem a cascata do bloqueio do recurso (`admin_set_surprise_block`). **Resolvido no M10-E:** já havia cobertura parcial (pgTAP 11 e 13); o pgTAP 17 cobre os 4 estados abertos, encerrada e recebida intactas, reservas intactas, auditoria com contagem e nota, bloqueio repetido (0), liberação sem reabrir e criação de novo.
- ~~GK37-1~~ ([GK #37](https://github.com/rrcd-code/meet-and-eat/pull/37#issuecomment-7966920549)): ao excluir a conta, `profiles_cancel_surprises_on_inactive` roda antes de `profiles_scrub_name_on_deleted` (ordem surpresa → pedido, inversa da nova trava) — informativo; revisar se mexer nas travas. **Corrigido no M10-E** (M10E-02): o deadlock era real — exclusão × revogação da surpresa e exclusão × desfazer match davam `40P01` e a exclusão falhava (`supabase/tests/concurrency/gk37_delete_lock_order.sh`, falha na `main`). Novo gatilho `profiles_0_lock_order_on_status` trava match → pedido antes dos outros gatilhos.
- QA37-1 ([QA #37](https://github.com/rrcd-code/meet-and-eat/pull/37#issuecomment-7966876291)): o script de concorrência não roda no CI — rodar à mão quando as travas da surpresa mudarem (Z-08).
- M10E-QA-3 ([QA/GK #51](https://github.com/rrcd-code/meet-and-eat/pull/51#issuecomment-7995643674)): as travas do M10-E (GK32-2, GK37-1) só têm prova de corrida fora do CI (`concurrency/gk32_*.sh`, `gk37_*.sh`); no pgTAP a trava do aceite é conferida por regex no texto da função. Reforça M10E-OQ-01 (job opcional no CI). **PENDENTE**.
- M10E-QA-4 ([QA/GK #51](https://github.com/rrcd-code/meet-and-eat/pull/51#issuecomment-7995643674), opcional): pgTAP da limpeza do contador perto da meia-noite de Recife (virada do dia). **PENDENTE**.
- ~~GK41-5~~ ([GK #41](https://github.com/rrcd-code/meet-and-eat/pull/41#issuecomment-7980726079)): falta teste pgTAP dos dois lados de "revelada → ocultar → aguardando". **Resolvido:** M10-A cobriu a resposta de quem recebeu (pgTAP 16); o M10-E (pgTAP 17) cobre a de quem enviou, nas duas posições do match (`user_a`/`user_b`), a volta à revelação ao liberar no prazo e a expiração sem revelar.
- GK41-6 ([GK #41](https://github.com/rrcd-code/meet-and-eat/pull/41#issuecomment-7980726079)): documentar como PROPOSTA no US-67/68 que ocultar depois de revelar desfaz a revelação e o jogo volta a contar no limite de 1 aberto de quem enviou. **PO** (L-35).
- GK44-1 ([GK #44](https://github.com/rrcd-code/meet-and-eat/pull/44#issuecomment-7982002291)): a partir do primeiro ambiente hospedado, migração mergeada não se edita; só migração nova (Z-10).
- GK44-2 ([GK #44](https://github.com/rrcd-code/meet-and-eat/pull/44#issuecomment-7982002291)): teste de upgrade fixa `BASE_VERSION=20261222040000`; marcos futuros com upgrade de dados precisam de base/fixture próprios.
- ~~M10-01~~ (L-33): `daily_like_counters` sem limpeza periódica — PROPOSTA apagar dias anteriores na `purge_expired`. **Aprovado (D-25) e feito no M10-E** (M10E-03): a limpeza diária apaga os dias anteriores ao dia atual de Recife (chave `daily_like_counters` nas contagens e no audit_log).
- ~~M10-03~~ (GK #46 P2-1, L-39): a administração lê conteúdo de qualquer conta e qualquer surpresa sem denúncia (com auditoria). **CONFIRMADO D-25: manter como está** (sem migração; cada leitura segue auditada; política §3.6 descreve).
- M10-02 (este PR, L-14/L-36): `restaurant_invitations` vencidas/revogadas e `surprise_feature_blocks` fora da limpeza. Definir prazo com o jurídico. **PENDENTE** (fora do M10-E: depende de decisão de produto/jurídico).

### Docs

- ~~GK29-1~~ ([GK #29](https://github.com/rrcd-code/meet-and-eat/pull/29#issuecomment-7954744958)): UX4-OQ-02 e UX4-OQ-03 como `OPEN QUESTION` no DECISION-LOG e `PENDENTE DE APROVAÇÃO` no backlog — usar `OPEN QUESTION — PENDENTE DE APROVAÇÃO` nos dois. **Corrigido no M10-D:** UX4-OQ-03 com o rótulo único nos dois; UX4-OQ-02 marcada como resolvida (M10A-01) também no backlog.
- ~~GK45-2~~ ([GK #45](https://github.com/rrcd-code/meet-and-eat/pull/45#issuecomment-7982198691)): `D21-PERFIS-E-QUEBRA-GELO.md` — o parágrafo "Nomenclatura dos PRs…" quebra a tabela de OPEN QUESTIONs antes de `~~OQ-D21-13~~`; mover para depois da tabela. **Conferido no M10-D (`main` 300a377): o parágrafo já está depois da tabela (§12); sem ação.**
- GK38-5/6 ([GK #38](https://github.com/rrcd-code/meet-and-eat/pull/38#issuecomment-7968519486)): §10 do D21 ainda diz "89/90 dias" e o risco do Storage fora do ar nos dias 85–90 — **ADIADO** junto com o áudio (D-23).

### M11 (PRs #53 e #55, P3)

- GK53-1 ([GK #53](https://github.com/rrcd-code/meet-and-eat/pull/53#issuecomment-7997549715)): `private.profile_food_block` não filtra `catalog_cuisines.active` / `catalog_outing_styles.active`; um item desativado no catálogo continua aparecendo no card (só o rótulo, sem vazamento). Aceito no app (M11C2-03: o bloco não traz `active`); correção = migração nova filtrando `k.active`, candidata a entrar no M11-C3. **Corrigido no M11-C3** (PR #56: bloco food e rótulos dos motivos só com itens ativos).
- GK55-1 ([GK #55](https://github.com/rrcd-code/meet-and-eat/pull/55#issuecomment-7999066176)): `VisibilityNotice` escolhe o texto "aparecem" só por `configured`, sem olhar `fields`. Se a linha existir e a pessoa já tiver desligado itens (ou ligado o preço), o aviso do cadastro fica impreciso. Improvável hoje (ajustes fora do onboarding). Correção (app): montar o texto a partir de `fields`, ou mostrar um texto neutro quando `fields` diferir do padrão D-28/D-29. Fica para o próximo PR de app do M11 (não entra no M11-C3, que é só banco).
- M11C3-04 / D-33 ([GK #56](https://github.com/rrcd-code/meet-and-eat/pull/56#issuecomment-8011430100)): `packages/shared/src/score.ts` (espelho G-06) ainda soma o bônus de favorito e monta o motivo "Vocês têm restaurante favorito em comum"; o servidor não faz mais isso desde o M11-C3. Ajustar o espelho e os testes no próximo PR de app. GK56-2 fica sem objeto (o feed não conta mais favoritos).
- QA58 P3-2 ([QA #58](https://github.com/rrcd-code/meet-and-eat/pull/58#issuecomment-8013938615)): o `PhotoCarousel` não reposiciona a rolagem quando a largura muda (rotação/janela) nem quando o número de fotos diminui (o índice é limitado, a rolagem fica onde estava). Correção (app): `scrollTo` no `onLayout` e quando `photos.length` muda.
- QA58 P3-3: gravar "Sobre você" não é atômico (se `saveBio` falha, nome e bairro já foram gravados; a mensagem aparece e salvar de novo funciona). Só UX; uma RPC única fica para quando houver outro motivo de banco.
- QA58 P3-4: o passo do cadastro continua com o título "Mais sobre você". OPEN QUESTION para o PO (alinhar com "Sobre você"?).
- Corrigidos no M11-B (PR #59): GK57-1 (corrida do `push_report`/`push_claim`), GK57-2 (teto do lote), GK57-3/4/5 (docs), GK58-1 (`/edit/about` com carga parcial quando `loadMyExtras` falha) e QA58 P3-1 (limite de digitação da bio).

### M13 (PR #62, P3)

- ~~**QA62-12 (PR #62, P3, anterior ao M13; não corrigir no M13):** a conta `banned` não tem rota útil no app. O status existe no banco (`20261212000000_admin_trust.sql`), mas não está no `ProfileStatus` do app (`apps/mobile/src/lib/auth.ts`), então a guarda de `_layout.tsx` não a leva nem a `(tabs)` nem à tela `blocked`. Acrescentar `banned` ao `ProfileStatus` e mandá-la para `blocked` com texto próprio (PROPOSTA), num PR do app.~~ **Resolvido no M13-B** (`fix/m13b-banido-e-p3s`): `banned` no `ProfileStatus`, `accountRoute` com lista positiva (banida e status desconhecido → `blocked`) e texto próprio (PROPOSTA).
- ~~**OPEN QUESTION (QA62-12, PO):** a banida deve poder denunciar e bloquear, como a suspensa?~~ **Fechada pela D39-02: manter** (banida não denuncia nem bloqueia).
- **QA65-1 / D-39 → PR M13-C (migração, P1):** 10 RPCs e 3 políticas RLS de usuário aceitam `banned` e `suspended` (checam só `platform_role = 'user'` ou só `auth.uid()`). **CONFIRMADO (D39-01, "Bloquear tudo"):** recusar as duas nas 8 RPCs `cancel_reservation`, `withdraw_date_proposal`, `cancel_surprise`, `revoke_surprise`, `undo_last_pass`, `unregister_push_token`, `get_match_plans` e `get_my_surprises` e nas 2 políticas `dietary_delete_own` e `profile_photos_delete_own` (delete de foto órfã no Storage), com lista positiva e pgTAP por função/política. **D-40 e D-41 (dono, 2026-12-24) fecharam a D39-04/D39-05 e os QA66-1..3:** só a revogação de `genero_preferencia` e `restricoes_alimentares` continua liberada (D40-01, D41-01); `get_like_quota` e `get_my_profile_extras` entram no bloqueio (D41-02, CONFIRMADO direto). **Escopo do M13-C (D40-05), sem prazo de entrega:** lista positiva nas 10 RPCs e 2 das 3 políticas do QA65-1; exceção por tipo em `consents_revoke_own` (a 3ª política); ferramentas do admin para cancelar reserva e retirar convite de conta banida ou suspensa (D40-03, D41-03, responde a M4-09) e para excluir conta e exportar dados (D40-02, pedido ao suporte atendido em até 15 dias; entrada no M13-C PROPOSTA); guarda mínima contra novo cadastro (HIPÓTESE, jurídico); botão "Revogar autorizações" e texto do canal de suporte com placeholder na tela `blocked`; pgTAP. Canal = e-mail (D41-04); endereço PENDENTE do dono.
  - **M13-C1 (banco), PR `feat/m13c1-bloqueio-banco`, aguarda QA/Gatekeeper:** lista positiva nas 10 RPCs e 2 políticas, exceção por tipo em `consents_revoke_own`, `admin_cancel_reservation`, `admin_withdraw_date_proposal` e `admin_export_user_data`, com pgTAP (121) e teste de upgrade. Detalhes e minimização: `docs/SECURITY/D39-LGPD-CONTA-BANIDA.md` §6.
  - **M13-C1b (banco + Edge Function), a fazer:** exclusão da conta pelo admin, reaproveitando `prepare_account_deletion` e a `delete-account` (Storage e Auth com service role). Bloqueado pela OQ-M13C1-01 (guarda contra novo cadastro, HIPÓTESE do jurídico).
  - **M13-C2 (app), a fazer:** botão "Revogar autorizações" na tela `blocked` (só os dois tipos) e texto do canal com o placeholder `[E-MAIL DE SUPORTE — a informar pelo dono]`. **M13-C3 (painel), a fazer:** telas do admin para as 3 RPCs novas.
  - **QA e Gatekeeper do PR #67:** QA67-1..4, GK67-1 (export sem bloqueio), GK67-2 (políticas indexáveis) e GK67-4 (= QA67-5, `set_birth_date`) corrigidos no próprio PR (seção 6 da migração e pgTAP `23_m13c1_qa67`). QA67-1 e QA67-2 são PROPOSTA que decorre da D39-01 (critério do QA65-1).
  - **QA67-3 / QA67-7, resíduo (P3, PROPOSTA):** continuam legíveis pela própria conta suspensa ou banida, por API de tabela, `dietary_private`, `availability`, `favorite_restaurants`, `profile_photos` (e a própria foto no Storage), `profile_food_visibility`, `push_tokens`, `notification_prefs`, `blocks`, `reports` (as próprias) e `match_reads`. **Precisam continuar abertas:** `profiles` e `profile_private` (o app lê o status e o estado da conta em `loadAccountState` para ir à tela `blocked`; fechar exige mudar o app antes) e `consents` (a revogação é um UPDATE e precisa da leitura). Decidir junto com o M13-C2 se as demais fecham com `can_edit_own`.
  - ~~**QA67-5 (P3):** `set_birth_date` aceitava `suspended` e `banned` com data nula e podia transformar a banida em `underage`.~~ **Corrigido no PR #67 (GK67-4).**
  - **QA67-6 (P3, PROPOSTA):** o aviso do admin à outra pessoa vai com `counterpart = null`, então a reconferência no envio (`push_claim` → `push_ineligible`) não vê um bloqueio criado depois do enfileiramento. E, se já houver item pendente `reserva:<match>` com a dona como contraparte, o `on conflict` junta os dois e o envio pula por `counterpart_inactive`. Aceitável no piloto (texto genérico); opção: reconferir bloqueio pelo match mesmo sem contraparte.
  - **OQ-M13C1-05 (dono, GK67-3):** a suspensa ainda encerra o match e cancela os planos pelo `block_user` (D39-02), o mesmo efeito que o `unmatch` deixou de ter (D39-01). Manter ou bloquear sem cancelar os planos? Sem mudança de código até a resposta.
  - **GK67-7 (P3):** o M13-C1 **não vai para um ambiente com usuários reais antes do M13-C3** (telas do admin). Sem tela, a reserva e o convite de conta bloqueada só se resolvem chamando a RPC com JWT de admin.
  - OPEN QUESTIONS OQ-M13C1-01..04 (guarda contra novo cadastro, export de outros status, denúncias e avisos no export, `underage`/`deleted` na lista positiva): ver §6 do documento do Security.
- **GK63-3 (PR #63, P3; concorda com QA63-5):** no perfil próprio, depois de uma primeira carga sem resumo (E-falha), o E-falha aparece por um instante no primeiro foco com sucesso, enquanto o card carrega. Não mostra rótulo errado nem expõe nada. Correção sugerida: pôr `{ status: 'loading' }` quando o resumo chega e o estado anterior é `error` sem rótulo.
- **GK63-4 (PR #63, P3):** o `busy` de "Tentar de novo" acompanha a promessa da tentativa, não a chamada mais recente. Se um novo foco começa uma carga com a tentativa em voo, a resposta da tentativa é descartada (certo), mas o botão volta a ficar livre antes da carga do foco terminar; um toque nesse momento faz uma chamada a mais (também tratada pelo contador). Sem erro de estado.

### Fechados nos PRs seguintes (sem ação)

GK25 escala com "reduzir movimento" (UX-2) · GK34 P3-1/P3-2 (PR #36) · GK36 P3-1 marca do pedido e P3-2 prazo do restaurante (PR #39, `latestSurpriseFor`, `decide_until`) · GK35 itens 1 e 3 (M8C-12 atualizado; trava de push duplo no PR #39) · PR #43 P2-1, P3-1..P3-5 e GK-P3-1 (PR #45) · GK31 item 5 (telas no PR #32) · GK30 P3-3 / OQ-D18-10 (respondida).
