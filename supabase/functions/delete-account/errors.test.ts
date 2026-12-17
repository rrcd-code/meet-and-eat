// Testes do mapeamento de erros da delete-account (QA20-2). Rodam no Deno (`deno test`) ou no Node 22+
// (`node --experimental-strip-types --test supabase/functions/delete-account/errors.test.ts`).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorReply, mapPrepareError } from './errors.ts';

test('recusas conhecidas viram 400 com o código', () => {
  for (const c of ['underage', 'suspended', 'banned', 'last_admin']) {
    assert.deepEqual(mapPrepareError({ code: '42501', message: c }), { status: 400, body: { error: c } });
  }
});

test('sessão ausente no banco vira 401 not_authenticated', () => {
  assert.deepEqual(mapPrepareError({ code: '28000', message: 'not authenticated' }), {
    status: 401,
    body: { error: 'not_authenticated' },
  });
});

test('erro inesperado vira 500 internal sem vazar a mensagem do banco', () => {
  const cases = [
    { code: '42501', message: 'permission denied for function prepare_account_deletion' },
    { code: 'XX000', message: 'boom' },
    { code: '42501', message: 'self deletion not allowed for this account; contact support' },
    {},
    null,
    undefined,
  ];
  for (const e of cases) assert.deepEqual(mapPrepareError(e), { status: 500, body: { error: 'internal' } });
});

test('status por código', () => {
  assert.equal(errorReply('not_authenticated').status, 401);
  assert.equal(errorReply('method_not_allowed').status, 405);
  assert.equal(errorReply('internal').status, 500);
  assert.equal(errorReply('last_admin').status, 400);
});
