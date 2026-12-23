// Edge Function: push-dispatch (M11-P1, D-32 — envio DIRETO pelo FCM HTTP v1, sem o serviço da Expo).
// Chamada a cada minuto por private.push_kick() (pg_cron + pg_net) só quando há aviso vencido na fila.
// 1. Confere o cabeçalho x-push-dispatch-secret (PUSH_DISPATCH_SECRET).
// 2. Com a service role (só no servidor): public.push_claim → trabalhos sem conteúdo (categoria + tokens).
// 3. Monta o texto a partir dos modelos fixos (templates.ts), envia ao FCM e relata em public.push_report
//    (enviado / nova tentativa / falha; tokens inválidos são apagados).
// Segredos SÓ em variáveis de ambiente (Supabase secrets; local: supabase/functions/.env, ignorado pelo Git):
//   FCM_SERVICE_ACCOUNT (JSON da conta de serviço do Firebase), PUSH_DISPATCH_SECRET (≥ 32 caracteres).
// Resposta: só contagens. Nada de token, id de pessoa ou texto nos logs.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorized, SECRET_HEADER } from './auth.ts';
import { dispatchClaim, parseClaim } from './dispatch.ts';
import { sendFcm } from './fcm.ts';
import { ConfigError, GoogleTokenSource, parseServiceAccount } from './google-auth.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const MAX_ROUNDS = 5;
const TIME_BUDGET_MS = 40_000;
const CLAIM_LIMIT = 100;

let tokenSource: GoogleTokenSource | null = null;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!isAuthorized(req.headers.get(SECRET_HEADER), Deno.env.get('PUSH_DISPATCH_SECRET'))) {
    return json(401, { error: 'not_authorized' });
  }
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'internal' });

  let sa;
  try {
    sa = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT'));
  } catch (e) {
    // sem a chave do Firebase (projeto ainda não criado): nada é reivindicado; a fila espera
    return json(503, { error: e instanceof ConfigError ? 'fcm_not_configured' : 'internal' });
  }
  if (!tokenSource) tokenSource = new GoogleTokenSource(sa, fetch);
  const source = tokenSource;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const started = Date.now();
  const totals = { rounds: 0, jobs: 0, sent: 0, retry: 0, failed: 0, invalid_tokens: 0, throttled: false };

  for (let round = 0; round < MAX_ROUNDS && Date.now() - started < TIME_BUDGET_MS; round++) {
    // garante o access_token ANTES de reivindicar (sem token não prende linhas em 'sending')
    let accessToken: string;
    try {
      accessToken = await source.get();
    } catch {
      return json(502, { error: 'fcm_auth_failed', ...totals });
    }
    const { data, error } = await admin.rpc('push_claim', { p_limit: CLAIM_LIMIT });
    if (error) return json(500, { error: 'internal', ...totals });
    const claim = parseClaim(data);
    if (!claim) return json(500, { error: 'internal', ...totals });
    if (claim.jobs.length === 0) break;

    const { report, stats } = await dispatchClaim(claim, {
      sendOne: (message) => sendFcm(fetch, sa.project_id, accessToken, message),
      // 401/403: renova o access_token uma vez; os próximos envios usam o novo
      refreshAuth: async () => {
        source.invalidate();
        accessToken = await source.get();
      },
    });
    const { data: counts, error: reportError } = await admin.rpc('push_report', {
      p_claim: report.claim_id,
      p_results: report.results,
      p_invalid_tokens: report.invalid_tokens,
    });
    if (reportError) return json(500, { error: 'internal', ...totals });
    totals.rounds++;
    totals.jobs += stats.jobs;
    totals.sent += Number(counts?.sent ?? 0);
    totals.retry += Number(counts?.retry ?? 0);
    totals.failed += Number(counts?.failed ?? 0);
    totals.invalid_tokens += Number(counts?.invalid_tokens ?? 0);
    if (stats.throttled || stats.auth_failed) {
      totals.throttled = stats.throttled;
      break;
    }
  }
  return json(200, totals);
});
