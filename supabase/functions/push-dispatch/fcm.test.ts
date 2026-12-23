// Classificação das respostas do FCM HTTP v1 (endpoint simulado; nenhuma chamada real).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyResponse, parseRetryAfter, sendFcm } from './fcm.ts';
import { buildFcmMessage } from './templates.ts';

const err = (status: string, errorCode?: string, message = '') => ({
  error: {
    status,
    message,
    details: errorCode ? [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode }] : [],
  },
});

test('200 → ok', () => assert.deepEqual(classifyResponse(200, null, null), { kind: 'ok' }));

test('token inválido → invalid_token (apagar)', () => {
  assert.equal(classifyResponse(404, err('NOT_FOUND', 'UNREGISTERED'), null).kind, 'invalid_token');
  assert.equal(classifyResponse(403, err('PERMISSION_DENIED', 'SENDER_ID_MISMATCH'), null).kind, 'invalid_token');
  assert.equal(
    classifyResponse(400, err('INVALID_ARGUMENT', 'INVALID_ARGUMENT', 'The registration token is not a valid FCM registration token'), null).kind,
    'invalid_token',
  );
});

test('400 sem relação com o token → rejected (não apaga tokens se o payload tiver defeito)', () => {
  assert.equal(classifyResponse(400, err('INVALID_ARGUMENT', 'INVALID_ARGUMENT', 'Invalid JSON payload'), null).kind, 'rejected');
});

test('autenticação → auth', () => {
  assert.equal(classifyResponse(401, err('UNAUTHENTICATED'), null).kind, 'auth');
  assert.equal(classifyResponse(403, err('PERMISSION_DENIED', 'THIRD_PARTY_AUTH_ERROR'), null).kind, 'auth');
});

test('429 → retry com Retry-After e sinal de limite; 5xx → retry', () => {
  assert.deepEqual(classifyResponse(429, err('RESOURCE_EXHAUSTED', 'QUOTA_EXCEEDED'), '120'), {
    kind: 'retry',
    retryAfterSec: 120,
    throttled: true,
  });
  assert.deepEqual(classifyResponse(429, null, null), { kind: 'retry', retryAfterSec: 60, throttled: true });
  assert.deepEqual(classifyResponse(503, err('UNAVAILABLE', 'UNAVAILABLE'), null), {
    kind: 'retry',
    retryAfterSec: 0,
    throttled: false,
  });
  assert.equal(classifyResponse(500, err('INTERNAL', 'INTERNAL'), '5').kind, 'retry');
});

test('parseRetryAfter: segundos, data HTTP e lixo', () => {
  assert.equal(parseRetryAfter('30'), 30);
  assert.equal(parseRetryAfter('999999'), 3600);
  assert.equal(parseRetryAfter(null), 0);
  assert.equal(parseRetryAfter('abc'), 0);
  assert.ok(parseRetryAfter(new Date(Date.now() + 10_000).toUTCString()) <= 11);
});

test('sendFcm: URL v1 do projeto, Bearer e corpo JSON; falha de rede → retry', async () => {
  const msg = buildFcmMessage('fcm-token-sintetico:' + 'a'.repeat(40), 'match', 'nenhum');
  let seen: { url: string; auth: string | null; body: unknown } | null = null;
  const r = await sendFcm(
    async (url, init) => {
      seen = { url, auth: new Headers(init?.headers).get('Authorization'), body: JSON.parse(String(init?.body)) };
      return new Response('{"name":"projects/meet-and-eat-teste/messages/1"}', { status: 200 });
    },
    'meet-and-eat-teste',
    'tok-sintetico',
    msg,
  );
  assert.deepEqual(r, { kind: 'ok' });
  assert.deepEqual(seen, {
    url: 'https://fcm.googleapis.com/v1/projects/meet-and-eat-teste/messages:send',
    auth: 'Bearer tok-sintetico',
    body: msg,
  });
  const offline = await sendFcm(
    async () => {
      throw new TypeError('rede');
    },
    'p1234',
    't',
    msg,
  );
  assert.equal(offline.kind, 'retry');
});
