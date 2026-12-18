# Plano do Marco 6 — Beta fechado Android (PROPOSTA)

Status: preparação sem custo **CONFIRMADO** (D-16, usuário, 2026-12-17). Gastos, contas, deploy e publicação: **PENDENTE DE APROVAÇÃO**. Nada aqui foi contratado, criado ou pago. Preços conferidos em 2026-12-17 nas páginas oficiais; reconferir antes de contratar.

## Objetivo
Colocar o Meet & Eat nas mãos de um grupo fechado de testadores em Recife pela Google Play, com banco e painel hospedados, e-mail de login real e textos legais revisados. Validar as métricas do Pitch v3 antes de abrir ao público.

## Gate de entrada (precisa estar fechado antes de começar)
- Evidência em aparelho e navegador dos Marcos 2–5 (onboarding, match, chat, plano de encontro, painéis, exclusão de conta).
- OPEN QUESTION do US-34: canal de suporte (a Google Play exige um contato).

## Etapas
1. **Hospedagem do banco (Supabase Cloud).** Criar o projeto, aplicar as migrações, configurar Edge Functions, `ALLOWED_ORIGINS`, modelos de e-mail e limites de autenticação. Criar o primeiro admin (OPEN QUESTION M6, hoje só existe no seed local).
2. **E-mail de login real (SMTP próprio).** O SMTP padrão do Supabase é só para testes: limite baixíssimo e só entrega para membros do projeto. Conectar um provedor (ex.: Resend) com domínio próprio.
3. **Painel e página de exclusão na internet.** Publicar `apps/web` (ex.: Cloudflare Pages) com fallback de SPA para `/excluir-conta` (QA20-4) e a origem pública em `ALLOWED_ORIGINS`.
4. **Build Android.** Gerar o app assinado (AAB) com EAS Build e versão de produção da configuração (sem Expo Go).
5. **Google Play.** Conta de desenvolvedor, ficha da loja, política de privacidade publicada, declaração de segurança de dados, classificação etária e link da página de exclusão.
6. **Teste fechado obrigatório.** Conta pessoal criada depois de 13/11/2023 precisa de **12 testadores inscritos de forma contínua nos últimos 14 dias** no momento do pedido de acesso à produção (regra da Google Play). Se os inscritos caírem abaixo de 12, a janela de 14 dias na prática recomeça. Recrutar 15–20 pessoas para cobrir desistências.
7. **Revisão jurídica e de segurança.** Termos, política de privacidade, prazos de retenção (M5-02, OQ-11, OQ-16, OQ-17, OQ-18) e uma revisão de segurança independente antes de convidar testadores.
8. **Notificações push (opcional no beta).** Firebase Cloud Messaging (gratuito) para match, mensagem e reserva (US-14, US-21/22).

## Custos estimados
| Item | Custo | Quando | Observação |
|---|---|---|---|
| Google Play Console | **US$ 25 uma vez** | Etapa 5 | Sem anuidade; verificação de identidade |
| Supabase Pro | **US$ 25/mês** | Etapa 1 | Plano gratuito pausa após 1 semana parado; Pro tem backups diários (7 dias) |
| E-mail (Resend) | US$ 0 (até 3.000/mês, 100/dia) → US$ 20/mês | Etapa 2 | 100 e-mails por dia cobrem o beta fechado |
| Hospedagem web (Cloudflare Pages) | US$ 0 | Etapa 3 | Banda ilimitada no plano gratuito |
| Build do app (EAS) | US$ 0 | Etapa 4 | Plano gratuito tem cota mensal de builds Android |
| Push (Firebase) | US$ 0 | Etapa 8 | |
| Domínio + e-mail de suporte | ~R$ 40–80/ano | Etapas 2 e 5 | Necessário para o remetente do e-mail e o contato da loja |
| Revisão jurídica | a orçar | Etapa 7 | Profissional externo |

**Total previsto para o beta:** US$ 25 uma vez + cerca de US$ 25/mês + domínio, mais a revisão jurídica.

## Contas que só o usuário pode criar
Google Play Console (pagamento e identidade), Supabase (cartão para o Pro), provedor de e-mail, Cloudflare, domínio e Firebase. O agente prepara tudo e entrega o passo a passo; não cria contas nem paga nada.

## Riscos
- O teste fechado de 14 dias não pode ser encurtado. Se os inscritos caírem abaixo de 12, a janela de 14 dias na prática recomeça.
- Sem revisão jurídica, a política de privacidade e os prazos de retenção seguem provisórios (LGPD).
- O banco hospedado traz dados pessoais reais: backups, chaves e acesso de admin precisam de regras antes do primeiro convite.

## Preparação sem custo (D-16)
Aprovada em 2026-12-17 e entregue na branch `chore/m6-prep-release`:
- `apps/mobile/eas.json` (perfis development, preview e production; envio para a Google Play sem chave no repositório).
- `apps/web/public/_redirects` e `_headers` (fallback de SPA e cabeçalhos de segurança no Cloudflare Pages).
- `docs/M6/RUNBOOK-PUBLICACAO.md` (passo a passo do usuário, com custo de cada etapa).
- `docs/M6/TESTE-FECHADO.md` (recrutamento, cronograma de 14 dias, formulário e critérios de saída).

## Aprovações necessárias
1. ~~Iniciar o Marco 6.~~ Só a preparação sem custo (D-16). Executar as etapas 1–8 continua pendente.
2. Gastos: Google Play (US$ 25), Supabase Pro (US$ 25/mês), domínio.
3. Canal de suporte (OPEN QUESTION; usuário não escolheu em 2026-12-17).
4. Quem faz a revisão jurídica (usuário: decidir depois).
