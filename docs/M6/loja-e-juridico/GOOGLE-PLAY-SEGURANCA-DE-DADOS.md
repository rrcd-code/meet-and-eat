> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Respostas propostas para o formulário "Segurança dos dados" (Data safety) da Google Play, mapeadas para o que o app realmente coleta (migrações em `supabase/migrations/`, telas em `apps/mobile/src/app/`). Itens com **[INCERTO]** precisam de conferência na definição oficial do Console no dia do envio e/ou do jurídico. A declaração tem de bater com a Política de Privacidade.
>
> **Atualização M10 (2026-12-23, D-24):** inclui perfil completo, respostas, curtida com comentário, contador diário, jogo de perguntas e surpresa (M8-C, M9-A1/A2). Áudio **não** é coletado (D-23; `RECORD_AUDIO` em `blockedPermissions`). O painel web do restaurante não entra neste formulário (ele cobre só o app Android), mas está na política.

# Google Play — Segurança dos dados (rascunho)

## Seção 1 — Visão geral

| Pergunta | Resposta proposta | Base no repositório |
| --- | --- | --- |
| O app coleta ou compartilha algum dos tipos de dados exigidos? | **Sim** | Inventário LGPD, migrações |
| Todos os dados coletados são criptografados em trânsito? | **Sim** | App e painel falam com o Supabase só por HTTPS. **[INCERTO]** confirmar no projeto hospedado que não há URL `http://` em produção |
| Você oferece uma forma de os usuários pedirem a exclusão dos dados? | **Sim** — no app (Perfil > "Privacidade e dados" > "Excluir minha conta") e na web: `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` | US-04, US-34 |
| Exclusão parcial (só alguns dados, sem excluir a conta)? | **Sim, PROPOSTA** — o app permite apagar/editar respostas do perfil, apagar detalhes opcionais, retirar restrições alimentares (são apagadas), revogar gênero/"quero conhecer" (apagados pelo servidor) e remover fotos (exceto a última). **[INCERTO]** se isso basta para a definição do Google | UX-3, M9-B |
| Revisão de segurança independente (MASA)? | Não | Não contratada |
| Política para famílias / crianças | Não se aplica (18+) | — |

## Seção 2 — Tipos de dados

Legenda: **C** = coletado · **Comp.** = compartilhado (definição do Google: transferido a terceiro; prestadores de serviço e ações iniciadas pelo próprio usuário podem não contar como compartilhamento — **[INCERTO]** confirmar) · **Obr./Opc.** = obrigatório ou opcional para o usuário.

| Categoria do Google | Tipo | C | Comp. | Obr./Opc. | Finalidades | Dado no app |
| --- | --- | --- | --- | --- | --- | --- |
| Informações pessoais | Nome | Sim | **[INCERTO]** — primeiro nome vai ao restaurante quando o usuário pede a reserva (ação do usuário) | Obr. | Funcionalidade do app; gerenciamento da conta | `profiles.display_name`, `reservation_requests.contact_first_name` |
| Informações pessoais | Endereço de e-mail | Sim | Não (Resend = prestador de envio) | Obr. | Gerenciamento da conta | Login por código (Supabase Auth) |
| Informações pessoais | IDs de usuário | Sim | Não | Obr. | Funcionalidade; gerenciamento da conta; análise (ID pseudônimo) | `profiles.id`, `events.user_pseudo_id` |
| Informações pessoais | Orientação sexual | Sim **[INCERTO]** — "quero conhecer" + gênero podem revelar orientação | Não | Obr. hoje (**[LACUNA L-04 · OQ-11]**) | Funcionalidade do app | `profile_private.seeking` |
| Informações pessoais | Outras informações | Sim — gênero, data de nascimento, bairro (opc.), **intenção (obr.)**, **altura, signo, planos de ter filhos, profissão, escolaridade (opc.)** | Não | Obr.: gênero, nascimento, intenção · Opc.: o resto | Funcionalidade; prevenção de fraude/segurança (idade) | `profile_private`, `food_profiles.relationship_intent`, `profile_details` |
| Informações pessoais | Crenças religiosas ou políticas | Sim **[INCERTO]** — restrições como halal/kosher | Não | Opc. | Funcionalidade (filtrar restaurantes e pratos) | `dietary_private.restrictions` |
| Saúde e condicionamento físico | Informações de saúde | Sim **[INCERTO]** — alergias/restrições (inclui "Sem açúcar", que pode revelar condição de saúde, M14); **bebida, cigarro e atividade física** (`profile_details`) podem caber aqui ou em "Outras informações" | Não | Opc. | Funcionalidade | `dietary_private.restrictions`, `profile_details.drinking/smoking/exercise` **[LACUNA L-31]** |
| Local | Local aproximado | Sim | Não (outros usuários veem só distância arredondada) | Opc. (sem ela a descoberta não funciona) | Funcionalidade | `profile_private.lat_rounded/lng_rounded`; `ACCESS_FINE_LOCATION` bloqueada no `app.json` |
| Local | Local exato | **Não** | — | — | — | Bloqueado no `app.json` |
| Fotos e vídeos | Fotos | Sim | Não | Obr. (mín. 1) | Funcionalidade | `profile_photos` + storage; EXIF removido |
| Áudio | Gravações de voz / outros áudios | **Não** | — | — | — | Áudio adiado (D-23); `RECORD_AUDIO` bloqueada |
| Mensagens | Outras mensagens no app | Sim — chat, **comentário da curtida** (antes do match), **respostas do jogo de perguntas** | Não | Opc. | Funcionalidade; segurança (evidência de denúncia) | `messages`, `like_comments`, `icebreaker_games`, `report_evidence`, `deleted_conversation_archive` |
| Atividade no app | Interações com o app | Sim — curtidas, passes, matches, bloqueios, contador diário de curtidas, eventos | Não | Obr. | Funcionalidade; análise (eventos pseudônimos) | `interactions`, `matches`, `blocks`, `daily_like_counters`, `events` |
| Atividade no app | Outros conteúdos gerados pelo usuário | Sim — **respostas do perfil**, descrição de denúncia, propostas de encontro, **dados da surpresa** (tipo, observações, limites, prato) | **[INCERTO]** — dados da surpresa vão ao restaurante depois do aceite do convidado (ação dos usuários) | Obr.: 1 resposta do perfil · Opc.: o resto | Funcionalidade; segurança/prevenção de fraude | `profile_prompt_answers`, `reports.description`, `date_proposals`, `surprises` |
| Atividade no app | Outras ações | Sim **[INCERTO]** — gostos culinários, estilo, faixas de preço, disponibilidade, favoritos, filtro de intenção (podem caber melhor em "Outras informações") | Não | Obr. (favoritos e filtro opc.) | Funcionalidade; personalização | `food_profiles`, `availability`, `favorite_restaurants`, `discovery_filters` |
| Informações e desempenho do app | Registros de falhas / diagnóstico | **Não** hoje (sem Sentry/Crashlytics, ADR-009). **[INCERTO]** logs do servidor Supabase (IP, requisições) — confirmar se entram na declaração | — | — | — | — |
| Identificadores do dispositivo | ID do dispositivo / publicidade | **Sim [INCERTO]** — token do Firebase Cloud Messaging (identifica a instalação para entregar avisos; não é ID de publicidade). Confirmar se o Google classifica como "ID do dispositivo ou outros IDs" | **Não** (o Google/Firebase entrega como prestador de serviço, D-32) | Opc. (só se a pessoa ativar os avisos) | Funcionalidade do app | `push_tokens` (M11-P1); ainda sem app (M11-P2). Sem SDK de anúncios ou analytics |
| Contatos, agenda, arquivos, financeiro, navegação na web | — | **Não** | — | — | — | Câmera e microfone bloqueados no `app.json` |

## Seção 3 — Respostas por tipo (padrão para todos os coletados)

| Pergunta do formulário | Resposta proposta |
| --- | --- |
| Os dados são processados de forma temporária (efêmera)? | Não (ficam guardados até a exclusão ou o prazo de retenção — ver seção 7 da política) |
| A coleta é obrigatória ou opcional? | Conforme coluna Obr./Opc. acima |
| Por que os dados são coletados? | Funcionalidade do app; gerenciamento da conta; análise (só eventos pseudônimos); prevenção de fraudes, segurança e conformidade (denúncias, idade, moderação) |
| Publicidade ou marketing? | Não |
| Personalização? | **[INCERTO]** — o score de compatibilidade e o filtro de intenção podem ser classificados como personalização; decidir a classificação |

## Exclusão (o que dizer no Console)

- Ao excluir a conta: perfil, fotos, respostas, detalhes, filtro, contador diário, curtidas e comentários, matches, mensagens e jogos são apagados (`delete-account`, `profiles_m9_scrub_on_deleted`, D-08).
- Guardados por tempo limitado (PROPOSTA, revisão jurídica): cópia das conversas para a administração (90 dias), pedidos de reserva sem nome (12 meses), observações da surpresa (até 30 dias depois da reserva), eventos pseudônimos (13 meses), denúncias e evidências (prazo a definir — **[LACUNA L-10]**).

## Pontos a decidir antes de enviar

1. Primeiro nome e dados da surpresa ao restaurante: "compartilhado" ou "ação iniciada pelo usuário"? (**[INCERTO]**)
2. Classificação de gênero/"quero conhecer", restrições alimentares e hábitos (bebida/cigarro/atividade) nas categorias do Google (**[LACUNA L-04]**, **[LACUNA L-05]**, **[LACUNA L-31]**).
3. Push (Firebase, D-32): linha "Identificadores do dispositivo" atualizada no M11-P1 (servidor); revisar de novo no M11-P2 (app), quando o token passa a ser coletado de fato. Se relatório de falhas ou áudio forem aprovados, atualizar esta declaração **no mesmo PR** que os incluir (**[LACUNA L-26]**; regra do D-21 §6 para o microfone).
4. Retenção declarada na política tem de bater com `app_config` após o jurídico (**[LACUNA L-09]**, **[LACUNA L-11]**, **[LACUNA L-30]**).
