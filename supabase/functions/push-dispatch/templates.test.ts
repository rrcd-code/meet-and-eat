// US-78: texto exato por categoria × detalhe da tela bloqueada e lista fechada de chaves do payload FCM.
// Rodam no Deno (`deno test`) ou no Node 22+ (`node --experimental-strip-types --test supabase/functions/push-dispatch/*.test.ts`).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFcmMessage, CATEGORIES, GENERIC_BODY, notificationText, type Category } from './templates.ts';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const TOKEN = 'fcm-token-sintetico:' + 'a'.repeat(40);

const flatKeys = (v: unknown, prefix = ''): string[] =>
  v && typeof v === 'object'
    ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => flatKeys(x, prefix ? `${prefix}.${k}` : k))
    : [prefix];

const flatValues = (v: unknown): string[] =>
  v && typeof v === 'object' ? Object.values(v as Record<string, unknown>).flatMap(flatValues) : [String(v)];

test('padrão "nenhum" (D-26): qualquer evento mostra só "Novidade no Meet & Eat"', () => {
  for (const c of CATEGORIES) {
    assert.deepEqual(notificationText(c, 'nenhum'), { title: 'Meet & Eat', body: GENERIC_BODY });
  }
  assert.equal(GENERIC_BODY, 'Novidade no Meet & Eat');
});

test('opção "tipo": tabela de casos da §1.2 (sem nome nem conteúdo)', () => {
  const expected: Record<Category, string> = {
    match: 'Você tem um novo match',
    mensagem: 'Você tem uma nova mensagem',
    curtida: 'Alguém comentou no seu perfil',
    jogo: 'Há uma novidade no jogo de perguntas',
    reserva: 'Seu encontro teve uma atualização',
    surpresa: 'Seu encontro teve uma atualização',
  };
  for (const c of CATEGORIES) assert.equal(notificationText(c, 'tipo').body, expected[c], c);
});

test('surpresa é indistinguível de reserva no aparelho (D-20)', () => {
  for (const d of ['nenhum', 'tipo'] as const) {
    const s = buildFcmMessage(TOKEN, 'surpresa', d).message;
    const r = buildFcmMessage(TOKEN, 'reserva', d).message;
    assert.deepEqual(s, r);
  }
});

test('payload: só as chaves permitidas e nenhum UUID nos valores (US-78 b)', () => {
  const allowed = [
    'message.token',
    'message.notification.title',
    'message.notification.body',
    'message.android.collapse_key',
    'message.android.ttl',
    'message.android.notification.channel_id',
    'message.android.notification.tag',
    'message.data.route',
  ].sort();
  for (const c of CATEGORIES) {
    for (const d of ['nenhum', 'tipo'] as const) {
      const m = buildFcmMessage(TOKEN, c, d);
      assert.deepEqual(flatKeys(m).sort(), allowed, `${c}/${d}`);
      for (const v of flatValues(m)) assert.ok(!UUID.test(v), `valor com UUID: ${c}/${d}`);
      assert.match(m.message.data.route, /^\/[a-z]*$/);
      assert.ok(['matches', 'conversas', 'encontros'].includes(m.message.android.notification.channel_id));
    }
  }
});
