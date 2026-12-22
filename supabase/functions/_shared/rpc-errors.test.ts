// node --experimental-strip-types --test supabase/functions/_shared/rpc-errors.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapRpcError } from './rpc-errors.ts';

test('códigos de negócio conhecidos viram 400 com o código', () => {
  for (const c of ['audio_too_long', 'prompt_limit', 'audio_unavailable', 'evidence_expired']) {
    assert.deepEqual(mapRpcError({ code: 'P0001', message: c }), { status: 400, body: { error: c } });
  }
});

test('sessão, permissão e limite', () => {
  assert.equal(mapRpcError({ code: '28000', message: 'not authenticated' }).status, 401);
  assert.equal(mapRpcError({ code: '42501', message: 'profile not allowed' }).status, 403);
  assert.equal(mapRpcError({ code: 'P0001', message: 'not_allowed' }).status, 403);
  assert.equal(mapRpcError({ code: '53400', message: 'rate limit' }).status, 429);
});

test('inesperado vira 500 internal sem vazar a mensagem', () => {
  for (const e of [{ code: 'P0001', message: 'segredo interno' }, { code: 'XX000' }, null, undefined]) {
    assert.deepEqual(mapRpcError(e), { status: 500, body: { error: 'internal' } });
  }
});
