// CORS das Edge Functions chamadas pelo painel web (navegador).
// Origens permitidas: ALLOWED_ORIGINS (lista separada por vírgula); padrão = painel local.
// Nunca usa '*': só ecoa a origem da requisição quando ela está na lista (sem cookies/credentials).
const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

const allowedOrigins = (): string[] => {
  const raw = Deno.env.get('ALLOWED_ORIGINS');
  const list = (raw ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
  return list.length > 0 ? list : DEFAULT_ORIGINS;
};

export const corsHeaders = (req: Request): Record<string, string> => {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  const origin = req.headers.get('Origin');
  if (origin && allowedOrigins().includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
};

// Resposta ao preflight (OPTIONS): 204 sem corpo
export const preflight = (req: Request): Response =>
  new Response(null, { status: 204, headers: corsHeaders(req) });

export const jsonResponse = (req: Request, status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  });
