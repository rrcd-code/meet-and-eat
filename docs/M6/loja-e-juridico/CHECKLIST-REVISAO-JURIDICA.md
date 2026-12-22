> **RASCUNHO — pendente de revisão jurídica (decisão do usuário: decidir depois) — não publicar**
>
> Lista do que um(a) advogado(a) precisa confirmar antes de publicar a Política de Privacidade, os Termos de Uso e as declarações da Google Play. Quem fará a revisão: **decidir depois** (D-16). Cada lacuna aponta para a OPEN QUESTION do repositório quando existe.

# Checklist de revisão jurídica — Marco 6

Documentos a revisar (todos nesta pasta): `POLITICA-DE-PRIVACIDADE.md`, `TERMOS-DE-USO.md`, `GOOGLE-PLAY-FICHA.md`, `GOOGLE-PLAY-SEGURANCA-DE-DADOS.md`, `GOOGLE-PLAY-CLASSIFICACAO-E-CONTEUDO.md`. Fontes técnicas: `docs/SECURITY/LGPD-DATA-INVENTORY.md`, `docs/ARCHITECTURE/DECISION-LOG.md` (M5-02 e seguintes), `docs/PRODUCT/DECISIONS-M0.md`, `docs/PRODUCT/BACKLOG-MVP.md`.

## A. Lacunas abertas (29)

### Identificação e contato

- [ ] **L-01 — Controlador.** `[NOME/CPF ou CNPJ do controlador — a definir]`. Operação solo do usuário (OQ-09). Pessoa física ou jurídica? Impacta termos, política e ficha da loja.
- [ ] **L-02 — Canal de suporte / privacidade.** `[CANAL DE SUPORTE — a definir]`. OPEN QUESTION US-34 / D-16 (usuário não escolheu). A Google Play exige contato; a página `/excluir-conta` já manda "falar com o suporte".
- [ ] **L-03 — Encarregado (DPO).** Não há definição no repositório. Confirmar se é obrigatório para o porte do controlador e, se dispensado, como fica o canal de comunicação com titulares.

### Bases legais e dados sensíveis

- [ ] **L-04 — Gênero e "quero conhecer" (OQ-11).** Hoje: consentimento específico **obrigatório** para concluir o cadastro (tela de consentimento exige o aceite). Consentimento obrigatório pode não ser livre (art. 8º e art. 11). Avaliar outra base do art. 11 ou tornar opcional com outro fluxo de descoberta. Também: classificação no formulário do Google ("Orientação sexual"?).
- [ ] **L-05 — Restrições alimentares.** Consentimento específico (art. 11, I) para dado que pode revelar religião ou saúde. Confirmar texto do aceite e o comportamento na retirada: hoje as restrições são **apagadas** (PR #16, QA) e o registro de consentimento não é revogado automaticamente (ver I-06).
- [ ] **L-06 — Data de nascimento / maioridade.** Base proposta: contrato + proteção de menores. Confirmar.
- [ ] **L-07 — Localização aproximada.** Inventário: "consentimento (permissão do Android)". Confirmar se a permissão do sistema basta como consentimento LGPD ou se é execução de contrato. Bairro (opcional) também entra aqui.
- [ ] **L-08 — Legítimo interesse.** Para denúncias, evidências, arquivo de conversas de contas excluídas e eventos de métrica pseudônimos. Precisa de teste de balanceamento (LIA) documentado?

### Retenção (M5-02 é PROPOSTA)

- [ ] **L-09 — Arquivo de conversas de conta excluída: 90 dias (OQ-16, M5-02).** E o resíduo M5-16: o arquivo permite inferir quem denunciou (pseudonimizar ids ou excluir mensagens já copiadas como evidência).
- [ ] **L-10 — Denúncias e evidências.** Prazo "a definir com o jurídico"; hoje `reports` e `report_evidence` ficam fora da limpeza (M5-12).
- [ ] **L-11 — Reservas 12 meses e eventos 13 meses (M5-02, OQ-15).** Confirmar prazos e o marco de contagem (data do encontro; data de criação).
- [ ] **L-12 — Mensagens de match desfeito (OQ-17).** Hoje ficam guardadas, fechadas para os dois; o inventário dizia "até exclusão do match".
- [ ] **L-13 — Registros de acesso e auditoria.** Inventário propõe 6 meses (Marco Civil); hoje `audit_log` não é limpo (M5-12). Confirmar prazo, o que conta como "registro de acesso a aplicação" (logs do Supabase?) e entrega a autoridades.
- [ ] **L-14 — Itens sem rotina de limpeza (M5-12).** `date_proposals`, `account_warnings`, arquivos órfãos no storage (N-02). Definir prazos.
- [ ] **L-15 — Bloqueios após exclusão.** Inventário diz "bloqueios mantidos para segurança", mas a exclusão apaga o usuário do Auth e `blocks` cai em cascata (migrations `foundation` e `discovery_match`; a confirmar pela engenharia). Decidir se a política promete manter bloqueios e, se sim, como sem guardar a identidade.
- [ ] **L-16 — Contas de menor, suspensas e banidas (OQ-18).** Não se autoexcluem; pedido pelo suporte (que não existe — L-02). Equilíbrio entre direito de eliminação e prevenção de fraude/menores; quais dados de conta de menor ficam e por quanto tempo; como um responsável pede a exclusão.

### Compartilhamento e transferência

- [ ] **L-17 — Transferência internacional.** Banco planejado em São Paulo (`sa-east-1`), mas e-mail (Resend) e hospedagem (Cloudflare) podem processar fora do Brasil. Confirmar mecanismo do art. 33.
- [ ] **L-18 — Contratos com operadores.** Nenhum prestador contratado. Revisar termos/DPA de Supabase, Resend e Cloudflare antes de usar dados reais.
- [ ] **L-19 — Resposta a incidentes.** Só há menções no runbook e no plano do teste fechado ("avaliar com o jurídico a comunicação à ANPD"). Falta plano: quem decide, prazos, modelo de comunicação à ANPD e aos titulares.
- [ ] **L-20 — Restaurantes parceiros.** Papel na LGPD (controlador ou operador do primeiro nome e da reserva) e termo de parceria com regras de uso dos dados. Hoje não existe termo para restaurantes.

### Termos de uso

- [ ] **L-21 — Limitação de responsabilidade.** Beta, condutas de terceiros, encontros fora do app, atendimento e alergias nos restaurantes, licença sobre fotos/textos — respeitando o CDC. Também conferir promessas de segurança na ficha da loja.
- [ ] **L-22 — Lei aplicável e foro.** `[FORO — a definir]`.
- [ ] **L-23 — Versão do aceite (OQ-12, OQ-13).** O app grava `CONSENT_VERSION = 'v0-rascunho'`. Definir versionamento, ligar a versão ao documento publicado e decidir se mudanças exigem novo aceite. Consentimentos duplicados como log (OQ-12).
- [ ] **L-24 — Aviso de advertência (M5-07).** A pessoa advertida não é avisada hoje.
- [ ] **L-25 — Contestação de moderação.** Não há fluxo de recurso contra suspensão/banimento. Também: banimento não revoga a sessão do Auth (M5-11 — técnico, mas afeta o que os termos prometem).
- [ ] **L-26 — Ferramentas futuras.** Push (Firebase, US-14) e relatório de falhas (ADR-009) não existem; se aprovados, atualizar política e Data safety antes do build.
- [ ] **L-27 — Exercício de direitos sem tela no app.** Não há edição de perfil (US-10), tela de privacidade, revogação de consentimento nem exportação de dados. Tudo além da exclusão depende do suporte (L-02). Confirmar prazo de resposta (art. 19) e se o beta pode abrir assim.
- [ ] **L-28 — Correção da data de nascimento.** O app diz que ela "não poderá ser alterada depois". Direito de correção (art. 18, III): definir caminho pelo suporte.
- [ ] **L-29 — Aviso de mudança e novo aceite.** O app não tem notificação (push pendente, US-14) nem tela que avise sobre nova versão dos termos/política ou peça novo aceite; o aceite só acontece no onboarding. Definir como avisar (e-mail? tela ao abrir o app?) e quando o novo aceite é obrigatório. Ligada a OQ-13 e L-23.

## B. Textos de consentimento do app × política (inconsistências)

Conferido em `apps/mobile/src/app/(onboarding)/consent.tsx`, `dietary.tsx`, `basics.tsx`, `birth-date.tsx`, `(tabs)/profile.tsx`, `(tabs)/index.tsx`, `app.json` e `apps/web/src/DeleteAccountPage.tsx`. **Nenhum código foi alterado**; correções viram itens de backlog depois da revisão.

| # | Onde | Texto no app | Problema | Lacuna |
| --- | --- | --- | --- | --- |
| I-01 | `consent.tsx` | "Você pode ver, corrigir ou apagar seus dados no app." | A aba Perfil diz "A edição do perfil e da privacidade chega numa próxima entrega"; só existe excluir a conta | L-27 |
| I-02 | `consent.tsx` | "Você pode revogar depois, mas a descoberta deixa de funcionar." (gênero) | Não há tela para revogar (`revokeConsent` existe em `lib/onboarding.ts` mas nenhuma tela o chama) | L-04, L-27 |
| I-03 | `consent.tsx` | Botão "Concordo e continuar" só habilita com termos + privacidade + gênero | Consentimento de dado sensível amarrado ao cadastro (pode não ser livre) | L-04 |
| I-04 | `consent.tsx` | "Li e aceito os termos de uso" / "Li e aceito a política de privacidade" | A tela não mostra nem linka os documentos; o aceite não é informado | L-23 |
| I-05 | `consent.tsx` | "Versão v0-rascunho (provisória)" | A versão gravada precisa ser a do documento publicado | L-23 |
| I-06 | `dietary.tsx` | "Você pode revogar quando quiser, e as restrições são apagadas." | Desmarcar apaga as restrições (`saveDietary([])`), mas o consentimento `restricoes_alimentares` continua ativo; não há tela fora do onboarding para revogar; GK16-2 (aparece desmarcado com consentimento ativo) | L-05, L-27 |
| I-07 | `consent.tsx` | "usa seus gostos gastronômicos, disponibilidade e localização aproximada" | Resumo omite fotos, data de nascimento, chat, denúncias e eventos pseudônimos; aceitável só se a política completa estiver linkada | L-23 |
| I-08 | `basics.tsx` | Campo "Bairro (opcional)" sem explicação | Finalidade não informada na coleta; a política diz que nunca é exibido | L-07 |
| I-09 | `birth-date.tsx` | "Ela não poderá ser alterada depois" | Conflita com o direito de correção se não houver caminho pelo suporte | L-28 |
| I-10 | `DeleteAccountPage.tsx` | "Contas em análise, suspensas ou com restrição de idade ... pelo suporte do Meet & Eat." | Não há canal de suporte | L-02, L-16 |
| I-11 | `DeleteAccountPage.tsx` | Lista "bio" entre os dados apagados | O app não coleta bio (coluna existe, sem tela); inofensivo, mas a política não lista bio | — |
| I-12 | Inventário LGPD | "E-mail / telefone / login social" | O app só usa e-mail com código; política lista só e-mail. Atualizar o inventário | — |
| I-13 | Inventário LGPD | "bloqueios mantidos para segurança" | O banco apaga os bloqueios junto com a conta (a confirmar) | L-15 |

### B.1 Status após o UX-3 (`feat/ux-3-perfil-privacidade`, app Android)

Só mudanças de UI/fluxo que não dependem de decisão jurídica. Os textos legais não foram alterados.

| # | Status | O que mudou / por que continua |
| --- | --- | --- |
| I-01 | Resolvido (app) | Aba Perfil edita fotos, nome, gênero/quero conhecer, bairro, gostos, restrições, favoritos, disponibilidade e raio; "Privacidade e dados" mostra autorizações e exclui a conta. Exceção: data de nascimento (I-09) |
| I-02 | Resolvido (app) | "Privacidade e dados" revoga `genero_preferencia` (o gatilho do servidor apaga gênero e "quero conhecer"); dá para autorizar de novo em "Sobre você" |
| I-03 | Continua | Depende do jurídico (L-04): tornar o consentimento de gênero opcional muda o fluxo de descoberta |
| I-04 | Continua | Não há documento publicado nem URL (rascunhos "não publicar"); a tela mostra data e versão do aceite, sem link (OPEN QUESTION UX3-OQ-04) |
| I-05 | Continua | A versão do aceite depende do documento publicado (L-23) |
| I-06 | Resolvido (app) | Desmarcar tudo e salvar apaga as restrições **e** revoga `restricoes_alimentares` (onboarding e perfil); também dá para revogar em "Privacidade e dados". Fecha o GK16-2 |
| I-07 | Continua | Depende do link para a política completa (I-04) |
| I-08 | Parcial | Onboarding e "Sobre você" informam que o bairro "fica só no sistema e nunca aparece no seu perfil". A finalidade de uso não foi escrita porque nenhuma função do servidor usa o bairro hoje (L-07: decidir finalidade ou deixar de coletar) |
| I-09 | Continua | Correção da data de nascimento precisa de caminho pelo suporte (L-28, L-02); o app não edita a data |
| I-10 | Continua | Painel web, fora do escopo mobile; depende do canal de suporte (L-02) |
| I-11 | Continua | Painel web; o app segue sem coletar bio (UX3-OQ-05) |
| I-12 | Continua | Inventário LGPD (documento), não é código do app |
| I-13 | Continua (fato conferido) | `blocks.blocker_id`/`blocked_id` têm `on delete cascade` em `profiles` (migration `discovery_match`): os bloqueios são apagados com a conta. Atualizar o inventário/política é decisão jurídica (L-15) |

Coerentes (sem ação): localização "cerca de 1 km" (servidor arredonda para 2 casas decimais e guarda só a última posição; permissão precisa bloqueada no `app.json`); fotos sem localização (EXIF removido, ADR-008); restrições "só para filtrar restaurantes"; gênero "nunca aparece no seu perfil nem é enviado a restaurantes"; dicas de encontro seguro nos termos = `SAFETY_TIPS`.

## C. Perguntas diretas para o jurídico

1. A política pode ser publicada com prazos PROPOSTA (M5-02) se a revisão confirmar os valores, ou é preciso mudar `app_config` antes?
2. O beta fechado (12–20 testadores) pode começar sem tela de direitos no app, só com o suporte (L-27)?
3. Qual base legal para gênero/"quero conhecer" mantém a descoberta funcionando (L-04)?
4. Precisa de termo separado para restaurantes parceiros e operadores do painel (L-20)?
