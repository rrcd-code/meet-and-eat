> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Respostas propostas para o formulário "Segurança dos dados" (Data safety) da Google Play, mapeadas para o que o app realmente coleta (migrações em `supabase/migrations/`, telas em `apps/mobile/src/app/`). Itens com **[INCERTO]** precisam de conferência na definição oficial do Console no dia do envio e/ou do jurídico. A declaração tem de bater com a Política de Privacidade.

# Google Play — Segurança dos dados (rascunho)

## Seção 1 — Visão geral

| Pergunta | Resposta proposta | Base no repositório |
| --- | --- | --- |
| O app coleta ou compartilha algum dos tipos de dados exigidos? | **Sim** | Inventário LGPD |
| Todos os dados coletados são criptografados em trânsito? | **Sim** | App e painel falam com o Supabase só por HTTPS. **[INCERTO]** confirmar no projeto hospedado (M6) que não há URL `http://` em produção |
| Você oferece uma forma de os usuários pedirem a exclusão dos dados? | **Sim** — no app (Perfil > "Excluir minha conta") e na web: `https://[DOMÍNIO DO PAINEL — a definir]/excluir-conta` | US-04, US-34 |
| Exclusão parcial (só alguns dados, sem excluir a conta)? | **[INCERTO]** — hoje só a retirada de restrições alimentares apaga esses dados; não há tela para apagar outros itens isoladamente | `saveDietary` |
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
| Informações pessoais | Outras informações | Sim — gênero, data de nascimento, bairro (opcional) | Não | Obr. (bairro opc.) | Funcionalidade; prevenção de fraude/segurança (idade) | `profile_private.gender`, `birth_date`, `neighborhood` |
| Informações pessoais | Crenças religiosas ou políticas | Sim **[INCERTO]** — restrições como halal/kosher | Não | Opc. | Funcionalidade (filtrar restaurantes) | `dietary_private.restrictions` |
| Saúde e condicionamento físico | Informações de saúde | Sim **[INCERTO]** — alergias/restrições | Não | Opc. | Funcionalidade (filtrar restaurantes) | `dietary_private.restrictions` |
| Local | Local aproximado | Sim | Não (outros usuários veem só distância arredondada) | Opc. (sem ela a descoberta não funciona) | Funcionalidade | `profile_private.lat_rounded/lng_rounded`; permissão `ACCESS_FINE_LOCATION` bloqueada no `app.json` |
| Local | Local exato | **Não** | — | — | — | Bloqueado no `app.json` |
| Fotos e vídeos | Fotos | Sim | Não | Obr. (mín. 1) | Funcionalidade | `profile_photos` + storage; EXIF removido |
| Mensagens | Outras mensagens no app | Sim | Não | Opc. | Funcionalidade; segurança (evidência de denúncia) | `messages`, `report_evidence`, `deleted_conversation_archive` |
| Atividade no app | Interações com o app | Sim | Não | Obr. | Funcionalidade; análise (eventos pseudônimos) | `interactions`, `matches`, `blocks`, `events` |
| Atividade no app | Outros conteúdos gerados pelo usuário | Sim — descrição de denúncia, propostas de encontro | Não | Opc. | Segurança/prevenção de fraude; funcionalidade | `reports.description`, `date_proposals` |
| Atividade no app | Outras ações | Sim **[INCERTO]** — gostos culinários, estilo, faixa de preço, intenção, disponibilidade, favoritos (podem caber melhor em "Outras informações") | Não | Obr. (favoritos opc.) | Funcionalidade; personalização | `food_profiles`, `availability`, `favorite_restaurants` |
| Informações e desempenho do app | Registros de falhas / diagnóstico | **Não** hoje (sem Sentry/Crashlytics, ADR-009). **[INCERTO]** logs do servidor Supabase (IP, requisições) — confirmar se entram na declaração | — | — | — | — |
| Identificadores do dispositivo | ID do dispositivo / publicidade | **Não** | — | — | — | Sem SDK de anúncios ou analytics; push ainda não existe (US-14) |
| Contatos, agenda, arquivos, áudio, financeiro, navegação na web | — | **Não** | — | — | — | Câmera e microfone bloqueados no `app.json` |

## Seção 3 — Respostas por tipo (padrão para todos os coletados)

| Pergunta do formulário | Resposta proposta |
| --- | --- |
| Os dados são processados de forma temporária (efêmera)? | Não (ficam guardados até a exclusão ou o prazo de retenção) |
| A coleta é obrigatória ou opcional? | Conforme coluna Obr./Opc. acima |
| Por que os dados são coletados? | Funcionalidade do app; gerenciamento da conta; análise (só eventos pseudônimos); prevenção de fraudes, segurança e conformidade (denúncias, idade) |
| Publicidade ou marketing? | Não |
| Personalização? | **[INCERTO]** — o score de compatibilidade pode ser classificado como personalização; decidir a classificação |

## Pontos a decidir antes de enviar

1. Primeiro nome ao restaurante: "compartilhado" ou "ação iniciada pelo usuário"? (**[INCERTO]**)
2. Classificação de gênero/"quero conhecer" e restrições alimentares nas categorias sensíveis do Google (**[LACUNA L-04]**, **[LACUNA L-05]**).
3. Se push (Firebase) ou relatório de falhas forem aprovados, atualizar esta declaração antes do build que os incluir (**[LACUNA L-26]**).
4. Retenção declarada na política tem de bater com M5-02 após o jurídico (**[LACUNA L-09]**, **[LACUNA L-11]**).
