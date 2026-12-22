// Edge Function: storage-janitor (D-21 §5.1, US-71). Executa a fila private.storage_jobs pela API do Storage
// (copiar para report-evidence, apagar) e confere cada resultado antes de marcar feito. Chamada pelo pg_cron a cada
// 5 min via pg_net (segredo no Vault) e logo após uma denúncia com áudio. Idempotente.
// Autorização: cabeçalho `x-janitor-secret` = STORAGE_JANITOR_SECRET, ou Authorization: Bearer <service role>.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { runJanitor, safeEqual, type Job, type JanitorDb } from '../_shared/janitor.ts';
import { storageAdapter, type StorageClient } from '../_shared/storage-adapter.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const secret = Deno.env.get('STORAGE_JANITOR_SECRET') ?? '';
  if (!url || !serviceKey) return json(500, { error: 'internal' });
  const given = req.headers.get('x-janitor-secret') ?? '';
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const authorized = (secret.length >= 32 && safeEqual(given, secret)) || safeEqual(bearer, serviceKey);
  if (!authorized) return json(401, { error: 'not_authenticated' });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const db: JanitorDb = {
    async claim(limit) {
      const { data, error } = await admin.rpc('storage_janitor_claim', { p_limit: limit });
      if (error) throw new Error(`claim_failed:${error.message}`);
      return (data ?? []) as Job[];
    },
    async complete(jobId, ok, err, final) {
      const { data, error } = await admin.rpc('storage_janitor_complete', {
        p_job_id: jobId,
        p_ok: ok,
        p_error: err ?? null,
        p_final: final ?? false,
      });
      if (error) throw new Error(`complete_failed:${error.message}`);
      return data as string;
    },
    async heartbeat() {
      await admin.rpc('storage_janitor_heartbeat');
    },
  };
  try {
    const summary = await runJanitor(db, storageAdapter(admin as unknown as StorageClient));
    return json(200, summary);
  } catch {
    return json(500, { error: 'internal' });
  }
});
