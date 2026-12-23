/**
 * Marcas de leitura em andamento (QA #49 P3-4). O chat dispara `mark_match_read` sem esperar; a
 * lista de Matches espera essas chamadas terminarem antes de recarregar `get_my_matches`, para
 * não mostrar o contador antigo logo depois de voltar do chat. Sem rede/Supabase aqui.
 */
const inflight = new Set<Promise<unknown>>();

/** Registra uma chamada em andamento; devolve a mesma promessa. */
export function trackRead<T>(p: Promise<T>): Promise<T> {
  inflight.add(p);
  const done = () => {
    inflight.delete(p);
  };
  p.then(done, done);
  return p;
}

/** Espera as marcas em andamento (sucesso ou falha), com teto para nunca travar a lista. */
export async function settleReads(maxWaitMs = 1500): Promise<void> {
  if (inflight.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled([...inflight]),
    new Promise<void>((r) => {
      timer = setTimeout(r, maxWaitMs);
    }),
  ]);
  if (timer !== undefined) clearTimeout(timer);
}
