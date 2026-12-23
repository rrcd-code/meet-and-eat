// Orquestração do lote com FCM SIMULADO (fake fetch de ponta a ponta: endpoint de token + messages:send).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAuthorized, timingSafeEqual } from './auth.ts';
import { dispatchClaim, parseClaim, type Claim } from './dispatch.ts';
import { sendFcm, type SendOutcome } from './fcm.ts';
import { GoogleTokenSource, parseServiceAccount, type FetchLike } from './google-auth.ts';
import { fakeServiceAccountJson, makeKeys } from './test-helpers.ts';
import type { FcmMessage } from './templates.ts';

const tok = (s: string) => `fcm-${s}:` + 'x'.repeat(40);

const claim = (jobs: Claim['jobs']): Claim => ({ claim_id: '00000000-0000-4000-8000-000000000001', jobs });

test('parseClaim recusa formatos inesperados', () => {
  assert.equal(parseClaim(null), null);
  assert.equal(parseClaim({ claim_id: 1, jobs: [] }), null);
  assert.equal(parseClaim({ claim_id: 'c', jobs: [{ ids: [1] }] }), null);
  assert.deepEqual(parseClaim({ claim_id: 'c', jobs: [] }), { claim_id: 'c', jobs: [] });
});

test('um envio por token; ok em algum aparelho = enviado; inválido é relatado', async () => {
  const sent: FcmMessage[] = [];
  const outcome: Record<string, SendOutcome> = {
    [tok('a1')]: { kind: 'ok' },
    [tok('a2')]: { kind: 'invalid_token' },
    [tok('b1')]: { kind: 'invalid_token' },
    [tok('c1')]: { kind: 'retry', retryAfterSec: 30, throttled: false },
    [tok('d1')]: { kind: 'rejected' },
  };
  const { report, stats } = await dispatchClaim(
    claim([
      { ids: [1, 2], category: 'mensagem', lock_screen_detail: 'nenhum', tokens: [{ id: 'ta1', token: tok('a1') }, { id: 'ta2', token: tok('a2') }] },
      { ids: [3], category: 'match', lock_screen_detail: 'tipo', tokens: [{ id: 'tb1', token: tok('b1') }] },
      { ids: [4], category: 'reserva', lock_screen_detail: 'nenhum', tokens: [{ id: 'tc1', token: tok('c1') }] },
      { ids: [5], category: 'jogo', lock_screen_detail: 'nenhum', tokens: [{ id: 'td1', token: tok('d1') }] },
      { ids: [6], category: 'desconhecida', lock_screen_detail: 'nenhum', tokens: [{ id: 'te1', token: tok('e1') }] },
    ]),
    {
      sendOne: async (m) => {
        sent.push(m);
        return outcome[m.message.token];
      },
      refreshAuth: () => undefined,
    },
  );
  assert.equal(sent.length, 5, 'categoria desconhecida não é enviada');
  assert.deepEqual(report.results, [
    { ids: [1, 2], outcome: 'sent' },
    { ids: [3], outcome: 'failed' },
    { ids: [4], outcome: 'retry', retry_after_s: 30 },
    { ids: [5], outcome: 'failed' },
    { ids: [6], outcome: 'failed' },
  ]);
  assert.deepEqual(report.invalid_tokens.sort(), ['ta2', 'tb1']);
  assert.equal(stats.ok, 1);
  // relato não carrega texto, token nem nada além de ids
  assert.ok(!JSON.stringify(report).includes('fcm-'));
  assert.ok(!JSON.stringify(report).includes('Novidade'));
});

test('limite de concorrência e de envios por lote', async () => {
  let inFlight = 0;
  let peak = 0;
  const jobs = Array.from({ length: 30 }, (_, i) => ({
    ids: [i + 1],
    category: 'mensagem',
    lock_screen_detail: 'nenhum',
    tokens: [{ id: `t${i}`, token: tok(`n${i}`) }],
  }));
  const { report, stats } = await dispatchClaim(claim(jobs), {
    concurrency: 4,
    maxSends: 20,
    sendOne: async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      return { kind: 'ok' };
    },
    refreshAuth: () => undefined,
  });
  assert.ok(peak <= 4, `pico ${peak}`);
  assert.equal(stats.sends, 20);
  assert.equal(report.results.filter((r) => r.outcome === 'sent').length, 20);
  assert.equal(report.results.filter((r) => r.outcome === 'retry').length, 10, 'o excesso volta para a fila');
});

test('429: para de começar envios e devolve o resto com o Retry-After', async () => {
  let calls = 0;
  const jobs = Array.from({ length: 5 }, (_, i) => ({
    ids: [i + 1],
    category: 'match',
    lock_screen_detail: 'nenhum',
    tokens: [{ id: `t${i}`, token: tok(`r${i}`) }],
  }));
  const { report, stats } = await dispatchClaim(claim(jobs), {
    concurrency: 1,
    sendOne: async () => {
      calls++;
      return calls === 2 ? { kind: 'retry', retryAfterSec: 90, throttled: true } : { kind: 'ok' };
    },
    refreshAuth: () => undefined,
  });
  assert.equal(calls, 2);
  assert.ok(stats.throttled);
  assert.deepEqual(report.results.map((r) => r.outcome), ['sent', 'retry', 'retry', 'retry', 'retry']);
  assert.ok(report.results.slice(1).every((r) => r.retry_after_s === 90));
});

test('401: renova o token uma vez; se repetir, para o lote e devolve tudo', async () => {
  let refreshed = 0;
  let calls = 0;
  const jobs = Array.from({ length: 3 }, (_, i) => ({
    ids: [i + 1],
    category: 'match',
    lock_screen_detail: 'nenhum',
    tokens: [{ id: `t${i}`, token: tok(`u${i}`) }],
  }));
  const r1 = await dispatchClaim(claim(jobs), {
    concurrency: 1,
    sendOne: async () => (++calls === 1 ? { kind: 'auth' } : { kind: 'ok' }),
    refreshAuth: async () => {
      refreshed++;
    },
  });
  assert.equal(refreshed, 1);
  assert.deepEqual(r1.report.results.map((r) => r.outcome), ['sent', 'sent', 'sent']);

  const r2 = await dispatchClaim(claim(jobs), {
    concurrency: 1,
    sendOne: async () => ({ kind: 'auth' }),
    refreshAuth: () => undefined,
  });
  assert.ok(r2.stats.auth_failed);
  assert.deepEqual(r2.report.results.map((r) => r.outcome), ['retry', 'retry', 'retry']);
  assert.ok(r2.report.results.every((r) => (r.retry_after_s ?? 0) >= 60));
  assert.deepEqual(r2.report.invalid_tokens, [], 'falha de autenticação nunca apaga token');
});

test('ponta a ponta com FCM simulado: OAuth + messages:send + UNREGISTERED', async () => {
  const { pem } = await makeKeys();
  const sa = parseServiceAccount(fakeServiceAccountJson(pem));
  const requests: Array<{ url: string; auth: string | null; body: string }> = [];
  const fakeGoogle: FetchLike = async (url, init) => {
    const auth = new Headers(init?.headers).get('Authorization');
    requests.push({ url, auth, body: String(init?.body) });
    if (url === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'ya29.sintetico', expires_in: 3600 }), { status: 200 });
    }
    if (auth !== 'Bearer ya29.sintetico') return new Response('{"error":{"status":"UNAUTHENTICATED"}}', { status: 401 });
    const m = JSON.parse(String(init?.body)) as FcmMessage;
    if (m.message.token === tok('morto')) {
      return new Response(
        JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }),
        { status: 404 },
      );
    }
    return new Response('{"name":"projects/meet-and-eat-teste/messages/0:1"}', { status: 200 });
  };
  const source = new GoogleTokenSource(sa, fakeGoogle);
  const access = await source.get();
  const { report } = await dispatchClaim(
    claim([
      {
        ids: [10, 11],
        category: 'mensagem',
        lock_screen_detail: 'nenhum',
        tokens: [{ id: 'vivo', token: tok('vivo') }, { id: 'morto', token: tok('morto') }],
      },
    ]),
    { sendOne: (m) => sendFcm(fakeGoogle, sa.project_id, access, m), refreshAuth: () => undefined },
  );
  assert.deepEqual(report, {
    claim_id: '00000000-0000-4000-8000-000000000001',
    results: [{ ids: [10, 11], outcome: 'sent' }],
    invalid_tokens: ['morto'],
  });
  const sends = requests.filter((r) => r.url.endsWith('/messages:send'));
  assert.equal(sends.length, 2, 'um envio por aparelho; as 2 linhas da fila viram 1 aviso');
  for (const s of sends) {
    const m = JSON.parse(s.body) as FcmMessage;
    assert.equal(m.message.notification.body, 'Novidade no Meet & Eat');
    assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(s.body), 'sem UUID no corpo enviado ao Google');
  }
});

test('segredo do agendador: comparação em tempo constante e segredo curto desliga', () => {
  const secret = 's'.repeat(40);
  assert.ok(isAuthorized(secret, secret));
  assert.ok(!isAuthorized('s'.repeat(39), secret));
  assert.ok(!isAuthorized(null, secret));
  assert.ok(!isAuthorized('curto', 'curto'), 'segredo com menos de 32 caracteres = função desligada');
  assert.ok(!isAuthorized(secret, undefined));
  assert.ok(timingSafeEqual('abc', 'abc'));
  assert.ok(!timingSafeEqual('abc', 'abd'));
});
