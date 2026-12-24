> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Lista do que um(a) advogado(a) precisa confirmar antes de publicar a Política de Privacidade, os Termos de Uso e as declarações da Google Play. Quem fará a revisão: **decidir depois** (D-16). Cada lacuna aponta para a OPEN QUESTION do repositório quando existe.
>
> **Atualização M10 (2026-12-23, D-24 — preparar publicação sem gasto):** status de L-01..L-29 conferido contra a `main` (até o PR #45); lacunas novas L-30..L-39 para o M8 (cardápio, papéis, surpresa) e o M9 (perfil completo, curtida com comentário, limite diário, jogo, revisão de moderação, áudio adiado); inconsistências I-01..I-13 reavaliadas e novas I-14..I-19. Nenhuma lacuna foi fechada por decisão jurídica: "Parcial (app)" quer dizer que o app passou a ter a função, mas o texto legal ainda depende do jurídico.

# Checklist de revisão jurídica — Marco 6 (atualizado no M10)

Documentos a revisar (todos nesta pasta): `POLITICA-DE-PRIVACIDADE.md`, `TERMOS-DE-USO.md`, `GOOGLE-PLAY-FICHA.md`, `GOOGLE-PLAY-SEGURANCA-DE-DADOS.md`, `GOOGLE-PLAY-CLASSIFICACAO-E-CONTEUDO.md`. Fontes técnicas: `docs/SECURITY/LGPD-DATA-INVENTORY.md`, `docs/ARCHITECTURE/DECISION-LOG.md` (M5-02, M8A, M8C, D-20, M9A1, M9A2), `docs/PRODUCT/DECISIONS-M0.md`, `docs/PRODUCT/D18-CARDAPIO-E-SURPRESA.md`, `docs/PRODUCT/D21-PERFIS-E-QUEBRA-GELO.md`, `docs/PRODUCT/BACKLOG-MVP.md`.

Legenda de status: **Aberta** · **Parcial (app)** = o app já tem a função, falta a decisão/texto jurídico · **Fato conferido** = comportamento do banco confirmado, falta decidir o texto.

## A. Lacunas (39)

### Identificação e contato

- [ ] **L-01 — Controlador.** Aberta. `[NOME/CPF ou CNPJ do controlador — a definir]`. Operação solo do usuário (OQ-09). Pessoa física ou jurídica? Impacta termos, política e ficha da loja.
- [ ] **L-02 — Canal de suporte / privacidade.** Aberta. *Meio decidido pelo dono (D41-04, 2026-12-24): e-mail de suporte; endereço PENDENTE (dono), placeholder `[E-MAIL DE SUPORTE — a informar pelo dono]`; pedidos de exclusão e cópia dos dados de conta suspensa ou banida atendidos em até 15 dias (D40-02, prazo a validar aqui).* OPEN QUESTION US-34 / D-16. A Google Play exige contato; a página `/excluir-conta` manda "falar com o suporte"; a política passou a depender dele também para portabilidade e contestação de moderação. Um e-mail gratuito provisório é possível sem custo, mas o runbook sugere `suporte@<domínio>` (domínio = gasto).
- [ ] **L-03 — Encarregado (DPO).** Aberta. Confirmar se é obrigatório para o porte do controlador e, se dispensado, como fica o canal com titulares.

### Bases legais e dados sensíveis

- [ ] **L-04 — Gênero e "quero conhecer" (OQ-11).** Parcial (app): a revogação existe em "Privacidade e dados" e o servidor apaga os dados (UX-3). Continua: consentimento **obrigatório** para concluir o cadastro (I-03) — **CONFIRMADO D-25 (produto)**: o gênero continua obrigatório; a validade da base legal segue com o jurídico. Classificação no formulário do Google.
- [ ] **L-05 — Restrições alimentares.** Parcial (app): desmarcar tudo apaga as restrições **e** revoga o consentimento (I-06 resolvida); RLS de leitura exige consentimento ativo (P3-06). Novo uso: filtro pessoal "Compatível comigo" no cardápio (US-36), só para o titular. Falta: texto do aceite.
- [ ] **L-06 — Data de nascimento / maioridade.** Aberta. Base proposta: contrato + proteção de menores.
- [ ] **L-07 — Localização aproximada.** Aberta. Permissão do sistema basta como consentimento LGPD ou é execução de contrato? Bairro (opcional): nenhuma função do servidor o usa hoje — decidir finalidade ou deixar de coletar.
- [ ] **L-08 — Legítimo interesse.** Aberta. Para denúncias, evidências, arquivo de conversas de contas excluídas, eventos pseudônimos e, agora, revisão de moderação e impressões de texto (L-32). LIA documentado?

### Retenção (prazos M5-02, M8C e M9 são PROPOSTA)

- [ ] **L-09 — Arquivo de conversas de conta excluída: 90 dias (OQ-16, M5-02).** Aberta, com o resíduo M5-16 (permite inferir quem denunciou).
- [ ] **L-10 — Denúncias e evidências.** Aberta e **ampliada**: além das mensagens, `report_evidence` agora guarda cópia do perfil (`kind = 'perfil'`: respostas, profissão, comentário — `m9a1_profiles_likes`), do jogo (`kind = 'jogo'`: perguntas, respostas reveladas e a de quem denunciou — `m9a2_icebreaker_game`) e da surpresa (`surprise_report_snapshots` — `m8c_surprise`). Tudo fora da rotina de limpeza (M5-12). Definir prazo único.
- [ ] **L-11 — Reservas 12 meses e eventos 13 meses (M5-02, OQ-15).** Aberta. O status e o histórico da surpresa seguem os mesmos 12 meses (`purge_expired`).
- [ ] **L-12 — Mensagens de match desfeito (OQ-17).** Aberta. Ficam guardadas, fechadas para os dois. Contraste: o **jogo** do match é apagado ao desfazer (L-35).
- [ ] **L-13 — Registros de acesso e auditoria.** Aberta. 6 meses propostos; `audit_log` não é limpo (M5-12). Agora inclui convites de equipe, moderação de conteúdo, leituras auditadas do admin (`surprise_viewed`, `surprises_listed`).
- [ ] **L-14 — Itens sem rotina de limpeza (M5-12).** Aberta e ampliada: `date_proposals`, `account_warnings`, `surprise_feature_blocks`, `restaurant_invitations` vencidas/revogadas, arquivos órfãos no storage (N-02, GK27-1, GK28-3).
- [ ] **L-15 — Bloqueios após exclusão.** Fato conferido: `blocks` tem `on delete cascade` (`discovery_match`); os bloqueios somem com a conta. A política já diz isso; o inventário LGPD ainda diz "mantidos para segurança" (I-13). Decidir se é aceitável.
- [ ] **L-16 — Contas de menor, suspensas e banidas (OQ-18).** Aberta. Não se autoexcluem; dependem do suporte (L-02).

### Compartilhamento e transferência

- [ ] **L-17 — Transferência internacional.** Aberta. Banco planejado em `sa-east-1`; Resend e Cloudflare podem processar fora do Brasil.
- [ ] **L-18 — Contratos com operadores.** Aberta. Nenhum prestador contratado (D-24: sem gasto, sem contas). Revisar termos/DPA de Supabase, Resend e Cloudflare antes de usar dados reais.
- [ ] **L-19 — Resposta a incidentes.** Aberta.
- [ ] **L-20 — Restaurantes parceiros.** Aberta e ampliada: papel na LGPD (controlador ou operador) para o primeiro nome **e para os dados da surpresa** (OQ-D18-08, D19-06); termo de parceria (seção 12 dos termos é só esboço).

### Termos de uso

- [ ] **L-21 — Limitação de responsabilidade.** Aberta. Beta, condutas de terceiros, encontros fora do app, surpresa não executada, cardápio e alérgenos declarados pelo restaurante (R-02), licença sobre fotos/textos, CDC.
- [ ] **L-22 — Lei aplicável e foro.** Aberta.
- [ ] **L-23 — Versão do aceite (OQ-12, OQ-13).** Aberta. O app ainda grava `CONSENT_VERSION = 'v0-rascunho'` (`apps/mobile/src/lib/onboarding-rules.ts`). Sem URL publicada (UX3-OQ-04).
- [ ] **L-24 — Aviso de advertência (M5-07).** Aberta. Novo: o autor de conteúdo ocultado vê "Em análise" (M9-B), mas não recebe o motivo nem aviso de advertência.
- [ ] **L-25 — Contestação de moderação.** Aberta e ampliada: não há recurso contra suspensão/banimento **nem contra ocultação de conteúdo e a revisão de 30 dias** (L-32). Banimento não revoga a sessão do Auth (M5-11).
- [ ] **L-26 — Ferramentas futuras.** Aberta. **Push (D-26/D-32):** servidor pronto no M11-P1 (token do aparelho, preferências, fila sem conteúdo, envio direto ao Google/FCM como prestador); política (3.3, 4, 5, 6, 7) e segurança de dados atualizadas como rascunho — revisar: classificação do token na Google Play, transferência internacional do FCM (art. 33) e base legal dos avisos. O app (M11-P2) e o projeto Firebase ainda não existem. Relatório de falhas (ADR-009) não existe. **Áudio adiado (D-23):** se voltar, exige conversão paga no servidor e atualização de política, segurança de dados e deste checklist no mesmo PR (D-21 §6).
- [ ] **L-27 — Exercício de direitos no app.** Parcial (app): edição de perfil, intenção, respostas, detalhes, autorizações e exclusão existem (UX-3, M9-B). Faltam: exportação de dados (UX3-OQ-03), lista de bloqueados/desbloquear (UX3-OQ-02), contestação (L-25). Prazo de resposta (art. 19).
- [ ] **L-28 — Correção da data de nascimento.** Aberta. O app continua sem editar a data.
- [ ] **L-29 — Aviso de mudança e novo aceite.** Aberta (QA24-3).

### Novas no M10 (M8 e M9)

- [ ] **L-30 — Surpresa com consentimento (M8-C, D-20).** Base legal, papel do restaurante e retenção (OQ-D18-08, D19-06). Implementado: convidado vê só a existência; restaurante vê tipo, limites, observações moderadas e prato só após o aceite, sem nome nem id (US-46); observações, limites e prato apagados 30 dias após o horário da reserva (`notes_retention_days`, `m8c_surprise`), **inclusive se a conta foi excluída** (as linhas ficam com `creator_id`/`invitee_id` nulos); 3 surpresas por pessoa a cada 30 dias. Confirmar: (a) os 30 dias; (b) observações podem conter dado sensível digitado pela pessoa (o campo só avisa); (c) "pedido de namoro" e "aniversário" revelam informação ao restaurante — minimização suficiente?
- [ ] **L-31 — Campos novos do perfil (M9-A1, D-21).** Intenção obrigatória e sempre visível; bebida, cigarro, atividade física, altura, signo, filhos/planos, profissão (texto livre moderado), escolaridade opcionais com visibilidade por campo (`profile_details.hidden_fields`). Confirmar: (a) hábitos e filhos são dado sensível de saúde/vida privada? (OQ-D21-08); (b) **padrão "visível ao preencher"** atende privacidade por padrão (art. 46 §2)? (I-16); (c) "amizade só vê amizade" — informar na coleta.
- [ ] **L-32 — Revisão de moderação de 30 dias e impressões de texto (M9A1-03, PROPOSTA).** Após uma ocultação, todo texto livre novo nasce oculto por 30 dias; a impressão normalizada do texto ocultado é guardada **sem prazo** (até aprovação ou exclusão da conta — GK #40 item 3). Confirmar: (a) é decisão "unicamente automatizada" (art. 20) ou a revisão humana basta?; (b) prazo de retenção das impressões e de `private.moderation_review`; (c) transparência: a pessoa vê "Em análise", sem motivo (L-24).
- [x] **L-33 — Contador diário de curtidas.** ~~`daily_like_counters` guarda uma linha por dia de uso, sem limpeza periódica.~~ **Resolvido (D-25, M10-E):** a limpeza diária (`purge_expired`) apaga os dias anteriores; fica só o dia atual de Recife. Política §3 e §7 (retenção) atualizadas.
- [ ] **L-34 — Curtida com comentário antes do match (US-64/65).** Contato sem match (risco R-D21-02); quem recebe vê o comentário e o alvo; depois do match aparece no topo do chat; some ao desfazer a curtida, com bloqueio de qualquer lado (`blocks_remove_like_comments`) ou ao excluir a conta. Confirmar a menção nos termos (conduta) e na política.
- [ ] **L-35 — Jogo de perguntas (M9-A2).** Respostas ≤ 200; revelação simultânea; jogo apagado ao desfazer match, bloquear ou excluir conta (`matches_delete_games_on_close`); não revelado e vencido apagado 30 dias após o prazo; cópia na evidência inclui só respostas reveladas e a de quem denunciou. Confirmar retenção e o efeito "ocultar depois de revelar desfaz a revelação" (GK #41 P3-GK6).
- [ ] **L-36 — Equipe do restaurante e convites (M8-A).** E-mail do convidado guardado em `restaurant_invitations` (7 dias de validade; linhas não são limpas); dono e gerente veem e-mails e status dos convites (PROPOSTA, GK #32 item 3); contas existentes recebem código genérico do Auth (GK #31 item 3). Base legal e termo para a equipe.
- [ ] **L-37 — Cardápio e fotos públicas (M8-A).** Bucket `menu-photos` de leitura pública (M8A-06, exceção ao ADR-008); regra "sem pessoas identificáveis"; EXIF removido pelo painel; etiquetas de alérgenos autodeclaradas (R-02). Direitos de imagem e responsabilidade pelas informações no termo de parceria. **OPEN QUESTION (UX4-OQ-04):** se a foto real do restaurante for implementada, entra na mesma regra.
- [ ] **L-39 — Acesso da administração (GK #46 P2-1).** O banco deixa a administração ver o conteúdo escrito e as fotos de qualquer conta (`admin_get_profile_content`, `admin_list_profile_photos`) e qualquer surpresa (`admin_get_surprise`) sem denúncia, com auditoria. A política (§3.6) descreve isso. **CONFIRMADO D-25 (dono, 2026-12-23): manter como está** — sem migração, cada leitura auditada, §3.6 da política atualizada. Ainda cabe ao jurídico registrar a avaliação de necessidade (art. 6º III).
- [ ] **L-38 — Publicação sem gasto (D-24).** Nenhuma URL pública existe; a política não pode ser linkada no app nem na loja até haver hospedagem (gasto ou conta externa). Confirmar se o beta fechado pode usar uma URL provisória gratuita e qual.

### Nova no M11

- [ ] **L-40 — Gostos exibidos no perfil (M11-C1/C2, D-26, D-28, D-29).** Finalidade nova: cozinhas, estilos, faixa de preço, disponibilidade e favoritos eram coletados para a compatibilidade e passam a aparecer no perfil. Implementado: "Mostrar no perfil" por item (`profile_food_visibility`, `set_food_visibility`); contas anteriores ocultas; contas novas com cozinhas, estilos, horários em comum e favoritos em comum visíveis e aviso nas etapas do cadastro (gostos, disponibilidade, favoritos); preço desligado; só interseções (até 3) para agenda e favoritos, favoritos só com match ativo; revogação na próxima leitura; cópia na denúncia de perfil. Confirmar: (a) base legal (execução de contrato × consentimento) e se o aviso basta para a mudança de finalidade (art. 6º I/VI, art. 9º); (b) padrão "visível" em contas novas × privacidade por padrão (art. 46 §2; mesma questão da I-16); (c) faixa de preço e favoritos como indício de renda e rotina; (d) aviso às contas existentes (hoje só a tela de ajustes, sem aviso ativo). **Trava:** o M11-C1 não vai a ambiente hospedado antes do M11-C2 e desta revisão de texto (M11-PLANO §5).

## B. Textos do app × política (inconsistências)

Conferido em `apps/mobile/src/app/(onboarding)/*.tsx`, `(tabs)/profile.tsx`, `edit/*.tsx`, `ui/IntentConfirm.tsx`, `app.json` e `apps/web/src/DeleteAccountPage.tsx` na `main` (PR #45). **Nenhum código foi alterado** neste PR; correções viram itens de backlog depois da revisão.

| # | Onde | Status (M10) | Situação |
| --- | --- | --- | --- |
| I-01 | `consent.tsx` "ver, corrigir ou apagar seus dados no app" | Resolvido (app) | Edição completa no Perfil (UX-3, M9-B); exceção: data de nascimento (I-09) |
| I-02 | `consent.tsx` revogar gênero | Resolvido (app) | "Privacidade e dados" revoga `genero_preferencia` |
| I-03 | `consent.tsx` aceite de gênero amarrado ao cadastro | Continua | L-04 |
| I-04 | `consent.tsx` aceite sem link para os documentos | Continua | Sem URL (L-23, L-38, UX3-OQ-04) |
| I-05 | `consent.tsx` "Versão v0-rascunho" | Continua | L-23 |
| I-06 | `dietary.tsx` revogação | Resolvido (app) | UX-3 |
| I-07 | `consent.tsx` resumo omite dados | Continua e **piorou** | Ver I-14 |
| I-08 | `basics.tsx` bairro | Parcial | L-07 |
| I-09 | `birth-date.tsx` "não poderá ser alterada" | Continua | L-28 |
| I-10 | `DeleteAccountPage.tsx` "pelo suporte" | Continua | L-02, L-16 |
| I-11 | `DeleteAccountPage.tsx` lista "bio" | Continua (coerente em parte) | A coluna `bio` agora tem moderação (M9-A1), mas o app segue sem tela para escrever bio (UX3-OQ-05). A política menciona a bio só na moderação |
| I-12 | Inventário LGPD "telefone / login social" | Continua | Atualizar o inventário |
| I-13 | Inventário LGPD "bloqueios mantidos" | Fato conferido | L-15 |
| **I-14** | `consent.tsx` "usa seus gostos gastronômicos, disponibilidade e localização aproximada" | Nova | Omite intenção, respostas, detalhes, comentários, jogo, surpresa e moderação. Aceitável só com link para a política completa (I-04) |
| **I-15** | `DeleteAccountPage.tsx` "É apagado" / "Fica guardado" | Nova | Não lista respostas do perfil, detalhes, curtidas com comentário e jogos (apagados) nem as observações da surpresa (guardadas até 30 dias após a reserva) e as cópias de perfil/jogo/surpresa nas denúncias. Corrigir o texto da página (painel web) |
| **I-16** | Detalhes do perfil "Mostrar no perfil" ligado por padrão | Nova | Padrão visível ao preencher (`profile_details.hidden_fields` vazio). L-31 (b) |
| **I-17** | Comentário da curtida | Nova | O app não diz, ao escrever, que a pessoa verá o comentário antes do match e que ele pode ser denunciado. L-34 |
| **I-18** | "Em análise" (M9-B) | Nova | O autor não sabe por que nem por quanto tempo (30 dias); não há contestação. L-24, L-25, L-32 |
| **I-19** | `app.json` `RECORD_AUDIO` bloqueado | Coerente | Sem áudio (D-23); política e segurança de dados dizem "não coletamos áudio" |

Coerentes (sem ação): localização "cerca de 1 km"; fotos sem localização (perfil e cardápio); restrições "só para filtrar restaurantes" (e pratos, só para o titular); gênero nunca no perfil nem no restaurante; convidado da surpresa avisado de que o restaurante e o criador leem a observação (P3-6 do PR #30); dicas de encontro seguro = `SAFETY_TIPS`.

## C. Perguntas diretas para o jurídico (prioridade para o dono)

1. **Controlador e canal de suporte (L-01, L-02):** sem eles não há ficha da loja, página de exclusão funcional nem política publicável.
2. **Base legal de gênero/"quero conhecer" (L-04):** o consentimento obrigatório no cadastro é válido?
3. **Surpresa (L-30, L-20):** o restaurante é controlador ou operador dos dados da surpresa; 30 dias para as observações bastam?
4. **Revisão de moderação (L-32):** a regra fixa de 30 dias + impressão permanente do texto exige aviso, prazo e contestação?
5. **Retenções sem prazo (L-10, L-13, L-14):** denúncias/evidências, auditoria, convites. (L-33, contador diário, resolvido em D-25.)
6. A política pode ser publicada com prazos PROPOSTA se a revisão confirmar os valores, ou é preciso mudar `app_config` antes?
7. O beta fechado (12–20 testadores) pode começar sem exportação de dados nem contestação no app, só com o suporte (L-27)?
8. Precisa de termo separado para restaurantes parceiros e sua equipe (L-20, L-36, L-37)?
