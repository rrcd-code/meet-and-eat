// Lógica do storage-janitor (D-21 §5.1, US-71), sem dependência do Supabase para ser testável.
// O banco decide (fila private.storage_jobs); aqui só se executa pela API do Storage e se CONFERE o resultado:
//   cópia   → download do destino OK;
//   exclusão → download 404 e listagem da pasta sem o arquivo.
// Exclusão com cópia de denúncia pendente: tenta copiar UMA vez e apaga o original em qualquer caso.

export type PendingCopy = { job_id: number; dest_bucket: string; dest_path: string };

export type Job = {
  job_id: number;
  op: 'copy_to_evidence' | 'delete';
  bucket: string;
  path: string;
  dest_bucket: string | null;
  dest_path: string | null;
  attempts: number;
  pending_copies: PendingCopy[];
};

export interface JanitorStorage {
  /** Copia; lança erro se a API recusar. */
  copy(srcBucket: string, srcPath: string, dstBucket: string, dstPath: string): Promise<void>;
  /** true = download OK; false = 404; lança erro em qualquer outra falha. */
  exists(bucket: string, path: string): Promise<boolean>;
  /** true se a listagem da pasta contém o arquivo. */
  listed(bucket: string, path: string): Promise<boolean>;
  /** Apaga; apagar o que não existe não é erro. */
  remove(bucket: string, path: string): Promise<void>;
}

export interface JanitorDb {
  claim(limit: number): Promise<Job[]>;
  complete(jobId: number, ok: boolean, error?: string, final?: boolean): Promise<string>;
  heartbeat(): Promise<void>;
}

export type Summary = { claimed: number; done: number; failed: number; retry: number };

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 500);

export async function copyAndVerify(
  storage: JanitorStorage,
  src: { bucket: string; path: string },
  dst: { bucket: string; path: string },
): Promise<void> {
  // idempotente: destino já copiado numa execução anterior conta como feito
  if (!(await storage.exists(dst.bucket, dst.path))) {
    await storage.copy(src.bucket, src.path, dst.bucket, dst.path);
  }
  if (!(await storage.exists(dst.bucket, dst.path))) throw new Error('copy_not_verified');
}

export async function deleteAndVerify(storage: JanitorStorage, bucket: string, path: string): Promise<void> {
  await storage.remove(bucket, path);
  if (await storage.exists(bucket, path)) throw new Error('delete_not_verified:download');
  if (await storage.listed(bucket, path)) throw new Error('delete_not_verified:list');
}

export async function runJanitor(db: JanitorDb, storage: JanitorStorage, limit = 50): Promise<Summary> {
  const jobs = await db.claim(limit);
  const handled = new Set<number>();
  const summary: Summary = { claimed: jobs.length, done: 0, failed: 0, retry: 0 };
  const count = (status: string) => {
    if (status === 'feito') summary.done++;
    else if (status === 'falhou') summary.failed++;
    else summary.retry++;
  };

  for (const job of jobs) {
    if (handled.has(job.job_id)) continue;
    handled.add(job.job_id);
    if (job.op === 'copy_to_evidence') {
      try {
        await copyAndVerify(storage, job, { bucket: job.dest_bucket ?? '', path: job.dest_path ?? '' });
        count(await db.complete(job.job_id, true));
      } catch (e) {
        count(await db.complete(job.job_id, false, message(e)));
      }
      continue;
    }
    // exclusão: cópias pendentes do mesmo arquivo têm uma última tentativa (falha = definitiva)
    for (const pc of job.pending_copies ?? []) {
      if (handled.has(pc.job_id)) continue;
      handled.add(pc.job_id);
      try {
        await copyAndVerify(storage, job, { bucket: pc.dest_bucket, path: pc.dest_path });
        count(await db.complete(pc.job_id, true));
      } catch (e) {
        count(await db.complete(pc.job_id, false, message(e), true));
      }
    }
    try {
      await deleteAndVerify(storage, job.bucket, job.path);
      count(await db.complete(job.job_id, true));
    } catch (e) {
      count(await db.complete(job.job_id, false, message(e)));
    }
  }
  await db.heartbeat();
  return summary;
}

/** Comparação em tempo constante do segredo do janitor. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
