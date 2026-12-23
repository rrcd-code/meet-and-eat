// OAuth da conta de serviço com chave RSA GERADA NO TESTE (nenhuma credencial real) e endpoint de token simulado.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AuthError,
  ConfigError,
  FCM_SCOPE,
  GoogleTokenSource,
  parseServiceAccount,
  signJwt,
  type FetchLike,
} from './google-auth.ts';
import { fakeServiceAccountJson, fromB64url, makeKeys } from './test-helpers.ts';

test('parseServiceAccount: valida campos e não ecoa o segredo nos erros', async () => {
  const { pem } = await makeKeys();
  const sa = parseServiceAccount(fakeServiceAccountJson(pem));
  assert.equal(sa.project_id, 'meet-and-eat-teste');
  for (const raw of [undefined, '', 'não é json', '{}', JSON.stringify({ type: 'authorized_user' })]) {
    assert.throws(() => parseServiceAccount(raw), ConfigError);
  }
  // base64 (para .env de uma linha) e JSON compacto também valem
  const b64sa = btoa(fakeServiceAccountJson(pem));
  assert.equal(parseServiceAccount(b64sa).client_email, sa.client_email);
  assert.equal(parseServiceAccount(`  ${b64sa.replace(/(.{60})/g, '$1\n')}  `).project_id, 'meet-and-eat-teste');
  assert.throws(() => parseServiceAccount('%%%não-base64%%%'), ConfigError);
  const evil = JSON.parse(fakeServiceAccountJson(pem));
  evil.token_uri = 'https://exemplo-malicioso.test/token';
  assert.throws(() => parseServiceAccount(JSON.stringify(evil)), (e: Error) => {
    assert.ok(e instanceof ConfigError);
    assert.ok(!e.message.includes('PRIVATE KEY'));
    return true;
  });
});

test('signJwt: RS256 válido, escopo do FCM, aud = token_uri, validade de 1 h', async () => {
  const { pem, publicKey } = await makeKeys();
  const sa = parseServiceAccount(fakeServiceAccountJson(pem));
  const jwt = await signJwt(sa, 1_800_000_000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(fromB64url(h))), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(c)));
  assert.deepEqual(claims, {
    iss: sa.client_email,
    scope: FCM_SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: 1_800_000_000,
    exp: 1_800_003_600,
  });
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    fromB64url(s),
    new TextEncoder().encode(`${h}.${c}`),
  );
  assert.ok(ok, 'assinatura confere com a chave pública');
});

test('GoogleTokenSource: troca o JWT, guarda em cache e renova perto do vencimento', async () => {
  const { pem } = await makeKeys();
  const sa = parseServiceAccount(fakeServiceAccountJson(pem));
  let now = 1_800_000_000;
  const calls: string[] = [];
  const fakeFetch: FetchLike = async (url, init) => {
    calls.push(url);
    const body = new URLSearchParams(String(init?.body));
    assert.equal(body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    assert.equal(body.get('assertion')?.split('.').length, 3);
    return new Response(JSON.stringify({ access_token: `tok-${calls.length}`, expires_in: 3600 }), { status: 200 });
  };
  const src = new GoogleTokenSource(sa, fakeFetch, () => now);
  assert.equal(await src.get(), 'tok-1');
  now += 3000;
  assert.equal(await src.get(), 'tok-1', 'ainda no cache');
  now += 400; // a menos de 5 min do fim
  assert.equal(await src.get(), 'tok-2', 'renovado');
  src.invalidate();
  assert.equal(await src.get(), 'tok-3', 'invalidate força renovar');
  assert.deepEqual([...new Set(calls)], ['https://oauth2.googleapis.com/token']);
});

test('GoogleTokenSource: erro do endpoint vira AuthError sem conteúdo', async () => {
  const { pem } = await makeKeys();
  const sa = parseServiceAccount(fakeServiceAccountJson(pem));
  const denied = new GoogleTokenSource(sa, async () => new Response('{"error":"invalid_grant"}', { status: 400 }));
  await assert.rejects(denied.get(), (e: Error) => e instanceof AuthError && e.message === 'token_endpoint_400');
  const offline = new GoogleTokenSource(sa, async () => {
    throw new TypeError('rede');
  });
  await assert.rejects(offline.get(), AuthError);
  const bad = new GoogleTokenSource(sa, async () => new Response('{}', { status: 200 }));
  await assert.rejects(bad.get(), AuthError);
});
