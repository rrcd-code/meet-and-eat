# Pronto para publicar — checklist do M10 (sem custo)

Data: 2026-12-23. Status: **PROPOSTA**. Base: **D-24 (usuário, 2026-12-23): preparar a publicação sem gastar** — nada pago, nenhuma conta criada, nenhum deploy, nenhum envio à loja. Complementa `docs/M6/PLAN.md`, `RUNBOOK-PUBLICACAO.md` e `TESTE-FECHADO.md`; custos de `docs/ARCHITECTURE/COST-ESTIMATE.md` (preços conferidos em 2026-12-17; reconferir antes de contratar).

Legenda: **[x]** feito · **[ ]** pendente · **Quem**: agente (docs/código, sem custo), usuário (aparelho/decisão, sem custo), aprovação (gasto ou conta externa — **PENDENTE DE APROVAÇÃO**).

## 1. O que dá para fazer a custo zero

### 1.1 Feito

- [x] Perfis de build `apps/mobile/eas.json` (development, preview, production; sem chave no repositório) — PR #23.
- [x] `apps/web/public/_redirects` e `_headers` (fallback de SPA para `/excluir-conta`, cabeçalhos de segurança) — PR #23.
- [x] Runbook de publicação com custo de cada etapa e plano de teste fechado de 14 dias — PR #23.
- [x] Página pública de exclusão de conta pronta no código (`/excluir-conta`, US-34) — PR #20.
- [x] Permissões mínimas no `app.json`: bloqueadas `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `CAMERA`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`; localização só aproximada e em uso; fotos sem EXIF.
- [x] Rascunhos de política de privacidade, termos, segurança dos dados, classificação e ficha da loja — PR #24, **atualizados neste PR (M10)** para M8 e M9.
- [x] Checklist jurídico com 39 lacunas (L-01..L-39) e 19 inconsistências (I-01..I-19) — este PR.
- [x] Rotina diária de retenção (`private.purge_expired`, `pg_cron`; sem custo extra) cobrindo eventos, reservas, arquivo de conversas, notas da surpresa e jogos vencidos.
- [x] CI com pgTAP e teste de upgrade de migração (PR #44).

### 1.2 Pendente (sem custo)

| # | Item | Quem | Observação |
| - | ---- | ---- | ---------- |
| Z-01 | Checklists em aparelho e navegador (seção 3) | usuário | Expo Go + celular já conectado; sem custo |
| Z-02 | Capturas de tela da loja com dados sintéticos (8 telas da ficha) | agente + usuário | Depois do Z-01; nunca dados reais (regra 9) |
| Z-03 | Ícone 512 × 512 e gráfico de recursos 1024 × 500 | agente | A partir de `apps/mobile/assets/icon.png`; arte própria |
| Z-04 | Seed SQL da conta de revisão da Google Play e dos perfis/restaurante fictícios | agente | Só arquivo no repositório, sem aplicar em banco hospedado (não existe) |
| Z-05 | Corrigir textos do app × política (I-04, I-14, I-15, I-17, I-18) | agente | **Depois** da revisão jurídica; I-15 (página de exclusão) pode sair antes, por ser só fato |
| Z-06 | Atualizar o inventário LGPD (`docs/SECURITY/LGPD-DATA-INVENTORY.md`) com M8/M9 e I-12/I-13 | agente | Docs |
| Z-07 | Varredura das bios antigas com contato antes do beta (GK #40) | agente | Script local sobre seed |
| Z-08 | Rodar o teste de concorrência da surpresa à mão quando as travas mudarem (QA #37) | agente | `supabase/tests/concurrency/` |
| Z-09 | P3 consolidados no `BACKLOG-MVP.md` (seção M10) | agente | Nenhum bloqueia o beta sozinho |
| Z-10 | Regra: depois do primeiro ambiente hospedado, migração mergeada não se edita; só migração nova (GK #44) | agente | Registrar no `docs/DEVELOPMENT.md` |
| Z-11 | Decidir preço na ficha ("Gratuito") | usuário | OPEN QUESTION; a Google Play não deixa voltar de gratuito para pago (**[INCERTO]** conferir) |
| Z-12 | Escolher canal de suporte (L-02) | usuário | Um e-mail gratuito provisório não custa nada; o domínio próprio custa (seção 2) |
| Z-13 | Decidir quem faz a revisão jurídica (D-16: "decidir depois") | usuário | O orçamento é gasto (seção 2) |

## 2. Passos pagos ou externos — PENDENTE DE APROVAÇÃO do dono

Nada abaixo foi feito. Cada item exige aprovação explícita (CLAUDE.md regra 4; D-16; D-24).

| # | Passo | Custo estimado | Por que é necessário | Conta do usuário |
| - | ----- | -------------- | -------------------- | ---------------- |
| P-01 | **Google Play Console** | **US$ 25 uma vez** | Publicar o app e abrir o teste fechado (12 testadores por 14 dias) | Sim (identidade e pagamento) |
| P-02 | **Supabase Pro** (banco, Auth, Storage, Edge Functions hospedados) | **US$ 25/mês** | O plano gratuito pausa após 7 dias sem uso e não tem backups diários; banco hospedado é pré-requisito da conta de revisão | Sim (cartão) |
| P-03 | **Domínio + e-mail de suporte** | **~R$ 40–80/ano** (estimativa) | Remetente do e-mail de login (SPF/DKIM), contato da loja, URL da política e de `/excluir-conta` | Sim |
| P-04 | E-mail de login (Resend) | US$ 0 até 3.000/mês (100/dia); **US$ 20/mês** acima | O SMTP padrão do Supabase só serve para teste | Sim (conta gratuita, mas é conta externa) |
| P-05 | Hospedagem do painel e da página de exclusão (Cloudflare Pages) | US$ 0 | URL pública da página de exclusão (exigida pela Google Play) | Sim (conta gratuita) |
| P-06 | Build Android assinado (EAS Build) | US$ 0 (cota mensal gratuita) | Gerar o AAB de produção | Sim (conta Expo gratuita) |
| P-07 | **Push / FCM (Firebase)** — opcional | US$ 0 | Avisos de match, mensagem, reserva e surpresa (US-14, US-21/22, US-51) | Sim (conta Google/Firebase); exige atualizar política e segurança de dados (L-26) |
| P-08 | **Conversão de áudio no servidor** — opcional, só se o áudio voltar (D-23) | **a orçar** (serviço pago) | Reativar resposta em áudio com garantia de 30 s (M9A2-03) | Depende do serviço; exige liberar `RECORD_AUDIO` e atualizar política/segurança de dados no mesmo PR |
| P-09 | **Revisão jurídica** (termos, política, prazos) | **a orçar** | 39 lacunas abertas (checklist) | Profissional externo |
| P-10 | Revisão de segurança independente | a orçar | Checklist final do runbook (§9) | Profissional externo |

**Total mínimo previsto para o beta:** US$ 25 uma vez + cerca de US$ 25/mês + domínio, mais revisão jurídica (e de segurança). Contas gratuitas (P-04..P-07) também precisam de aprovação porque são serviços externos com dados.

Ordem sugerida depois da aprovação (runbook): P-03 → P-02 → P-04 → P-05 → P-06 → P-01; P-07 e P-08 só se aprovados.

## 3. Gates de evidência ainda abertos (aparelho e navegador)

Nenhum marco do app tem o gate fechado com evidência em aparelho. Todos são **sem custo** (Expo Go no celular do usuário + navegador local).

| Marco | O que falta | Onde está o roteiro |
| ----- | ----------- | ------------------- |
| M2 Fundação | Rodar no emulador e no celular | `docs/DEVELOPMENT.md` |
| M3 MVP do usuário | Concluir a jornada no aparelho (onboarding → descoberta → match → chat → exclusão) | STATUS, PRs #3–#8 |
| M4 Restaurantes | Planejar encontro no aparelho; painel do operador no navegador | PRs #9–#11 |
| M5 Admin e confiança | Painel admin e `/excluir-conta` no navegador | PRs #17, #18, #20 |
| M7 UX | Checklist de 10 itens (GK26-3: worklets, gesto, TalkBack, "Remover animações", háptico, confete ≤ 360 dp) e checklist do UX-4 (teclado dobrado GK #29 P3-2, posição da foto, TalkBack no chat e no plano) | PRs #26, #29 |
| M8 Cardápio e surpresa | Painel no navegador real (WebP de celular girado, saída de gerente/funcionário, teclado e leitor de tela — GK #32 item 4); app: surpresa e pós-encontro com TalkBack (PR #35), rádios do cardápio e toque duplo (PR #39); painel 1280 px/375 px (PR #39) | PRs #32, #35, #39 |
| M9 Perfis e quebra-gelo | Android + TalkBack: cota em 0 e virada da meia-noite, duplo toque em "Enviar curtida", perfil indisponível, ordem foto → resposta, "Em análise", reduzir movimento e fonte 200%, microfone ausente (PR #43); jogo, comentário no topo do chat e filtro de intenção (PR #45) | PRs #43, #45 |

## 4. Bloqueadores antes de pedir qualquer aprovação de gasto

1. Gates da seção 3 com evidência (pelo menos M3, M7 e M9 no aparelho).
2. Controlador (L-01) e canal de suporte (L-02) definidos.
3. Decisão sobre a revisão jurídica (D-16) — os textos legais seguem RASCUNHO, "não publicar".
4. **M11-C1 + M11-C2 juntos (QA53-1):** a migração `20261223040000_m11c1_profile_food.sql` só vai ao ambiente hospedado com o M11-C2 (aviso no cadastro da D-28/D-29, "Mostrar no perfil" no app, política com L-40). Ver `docs/PRODUCT/M11-PLANO.md` §5.

## 5. Pedido de aprovação (quando o dono quiser avançar)

Escopo: executar P-01..P-06 do runbook (beta fechado). Custo: US$ 25 + ~US$ 25/mês + domínio. Riscos: dados pessoais reais no banco hospedado; textos legais provisórios; teste fechado de 14 dias não pode ser encurtado. **Nada é feito sem "aprovado" explícito do dono.**
