// Token OAuth 2.0 do Google para o FCM HTTP v1 (D-32: envio direto, sem a Expo), a partir da chave da conta
// de serviço. A chave vem SÓ do segredo FCM_SERVICE_ACCOUNT (Supabase secrets / supabase/functions/.env
// local, ignorado pelo Git) — nunca do repositório. Sem dependências do Deno: usa Web Crypto e fetch
// injetado (testável no Node com um endpoint simulado).
// Fluxo "JWT bearer" (RFC 7523): JWT RS256 assinado com a chave privada → POST no token_uri → access_token.

export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri: string;
}

export class ConfigError extends Error {}
export class AuthError extends Error {}

// Lê e valida o JSON da conta de serviço. A mensagem de erro nunca inclui o conteúdo do segredo.
export const parseServiceAccount = (raw: string | undefined | null): ServiceAccount => {
  if (!raw) throw new ConfigError('FCM_SERVICE_ACCOUNT ausente');
  // Aceita o JSON em uma linha (`jq -c . chave.json`) ou em base64 (`base64 -w0 chave.json`): o JSON baixado do
  // Firebase tem várias linhas e quebraria um .env (QA57 P3-2).
  const text = raw.trim();
  let decoded = text;
  if (!text.startsWith('{')) {
    try {
      decoded = new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s+/g, '')), (c) => c.charCodeAt(0)));
    } catch {
      throw new ConfigError('FCM_SERVICE_ACCOUNT não é JSON nem base64');
    }
  }
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    throw new ConfigError('FCM_SERVICE_ACCOUNT não é JSON');
  }
  const str = (k: string) => (typeof v[k] === 'string' && (v[k] as string).length > 0 ? (v[k] as string) : null);
  const project_id = str('project_id');
  const client_email = str('client_email');
  const private_key = str('private_key');
  const token_uri = str('token_uri') ?? DEFAULT_TOKEN_URI;
  if (v.type !== 'service_account' || !project_id || !client_email || !private_key) {
    throw new ConfigError('FCM_SERVICE_ACCOUNT sem os campos da conta de serviço');
  }
  if (!/^[a-z0-9-]{4,40}$/.test(project_id)) throw new ConfigError('project_id inválido');
  // só o endpoint de token do Google (evita mandar a assinatura para outro lugar se o segredo for trocado)
  if (!/^https:\/\/oauth2\.googleapis\.com\/token$/.test(token_uri)) throw new ConfigError('token_uri inesperado');
  return { project_id, client_email, private_key, token_uri };
};

const b64url = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64urlJson = (v: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(v)));

const pemToPkcs8 = (pem: string): Uint8Array => {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\\n/g, '')
    .replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(body) || body.length < 100) throw new ConfigError('private_key não é PKCS#8 PEM');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const importKey = async (pem: string): Promise<CryptoKey> => {
  try {
    return await crypto.subtle.importKey(
      'pkcs8',
      pemToPkcs8(pem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  } catch (e) {
    if (e instanceof ConfigError) throw e;
    throw new ConfigError('private_key não pôde ser importada');
  }
};

// JWT assinado (RS256) para trocar por um access_token. `nowSec` injetável para teste.
export const signJwt = async (sa: ServiceAccount, nowSec: number): Promise<string> => {
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = { iss: sa.client_email, scope: FCM_SCOPE, aud: sa.token_uri, iat: nowSec, exp: nowSec + 3600 };
  const input = `${b64urlJson(header)}.${b64urlJson(claims)}`;
  const key = await importKey(sa.private_key);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input));
  return `${input}.${b64url(new Uint8Array(sig))}`;
};

export interface AccessToken {
  token: string;
  expiresAtSec: number;
}

// Cache do access_token por instância (renova 5 min antes de vencer).
export class GoogleTokenSource {
  private cached: AccessToken | null = null;
  private readonly sa: ServiceAccount;
  private readonly fetchFn: FetchLike;
  private readonly nowSec: () => number;

  constructor(sa: ServiceAccount, fetchFn: FetchLike, nowSec: () => number = () => Math.floor(Date.now() / 1000)) {
    this.sa = sa;
    this.fetchFn = fetchFn;
    this.nowSec = nowSec;
  }

  invalidate(): void {
    this.cached = null;
  }

  async get(): Promise<string> {
    const now = this.nowSec();
    if (this.cached && this.cached.expiresAtSec - 300 > now) return this.cached.token;
    const assertion = await signJwt(this.sa, now);
    const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion });
    let res: Response;
    try {
      res = await this.fetchFn(this.sa.token_uri, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch {
      throw new AuthError('token_endpoint_unreachable');
    }
    if (!res.ok) throw new AuthError(`token_endpoint_${res.status}`);
    const json = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
    if (!json || typeof json.access_token !== 'string' || json.access_token.length === 0) {
      throw new AuthError('token_endpoint_bad_response');
    }
    const ttl = typeof json.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : 3600;
    this.cached = { token: json.access_token, expiresAtSec: now + ttl };
    return this.cached.token;
  }
}
