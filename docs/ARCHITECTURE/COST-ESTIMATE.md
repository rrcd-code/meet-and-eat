# Estimativa de custos — PROPOSTO (PENDENTE DE APROVAÇÃO)

Alinhada com `docs/M6/PLAN.md`. D-16 (2026-12-17): só a preparação sem custo do M6 está aprovada; nenhum gasto abaixo foi autorizado.

| Item | Desenvolvimento (M2–M5) | Beta fechado (M6) | Aprovação |
|---|---|---|---|
| Supabase | Free (US$ 0; pausa após 7 dias sem uso) | Pro US$ 25/mês (sem pausa, backups diários) | Necessária no M6 |
| Expo / EAS Build | US$ 0 (builds locais ilimitados ou cota gratuita mensal da EAS) | US$ 0 | — |
| E-mail do login por código (SMTP) | US$ 0 (SMTP padrão do Supabase, só para desenvolvimento, limite baixo) | Resend: US$ 0 (até 3.000/mês, 100/dia); US$ 20/mês se passar disso. Exige domínio próprio (SPF/DKIM) | Necessária antes do beta |
| Login com Google (projeto Google Cloud para OAuth) | US$ 0 | US$ 0 | Criar conta/projeto (M2) |
| Firebase Cloud Messaging (push) | US$ 0 | US$ 0 | Criar conta (M2) |
| Cloudflare Pages (painel) | US$ 0 | US$ 0 | Criar conta (M4) |
| GitHub (repo público + Actions) | US$ 0 | US$ 0 | — |
| Google Play Console | — | US$ 25 único | Usuário cria a conta quando quiser publicar |
| Domínio e e-mail de suporte | opcional | ~R$ 40–80/ano (estimativa) | **Necessário no M6** (remetente do e-mail e contato da loja) |
| Revisão jurídica (termos/privacidade) | — | a orçar | Necessária antes do beta |

Total até o fim do M5: **US$ 0**. Total previsto para o beta: US$ 25 uma vez + cerca de US$ 25/mês + domínio, mais a revisão jurídica. Preços conferidos em 2026-12-17 nas páginas oficiais; reconferir antes de contratar.

## Atualização D-21/D-22 (Marco 9)

Sem custo novo. Extensão `pg_net` (inclusa no Supabase local e no plano gratuito) para o pg_cron chamar a Edge Function `storage-janitor`; buckets `profile-audio` (≈ 240 KB por perfil com áudio) e `report-evidence` dentro do limite gratuito de Storage; Edge Functions `finalize-profile-audio`, `storage-janitor` e `audio-url` (link de leitura assinado) dentro da cota gratuita de invocações (janitor a cada 5 min ≈ 8,6 mil/mês).
