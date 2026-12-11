# ADR-010 — Painel web do restaurante e do admin
Estado: APROVADO (usuário, 2026-12-11)

## Opções
| Critério | React + Vite (SPA) | Next.js | Telas no mesmo app Expo |
|---|---|---|---|
| Precisa de SEO/servidor | Não precisa | Sobra | — |
| Hospedagem gratuita com uso comercial | Cloudflare Pages / Netlify (arquivos estáticos) | Vercel Hobby não permite uso comercial; outras opções exigem mais configuração | Junto do app |
| Separação do app de encontros | Sim | Sim | Não (restaurante instalaria o app de encontros) |

## Decisão proposta
React + Vite + TypeScript, hospedado como site estático (Cloudflare Pages, plano gratuito), usando o mesmo Supabase e a mesma RLS. Um único painel com rotas por papel (`/restaurante`, `/admin`).
Muda a sugestão anterior de Next.js: o painel fica atrás de login, então renderização no servidor não traz ganho.
