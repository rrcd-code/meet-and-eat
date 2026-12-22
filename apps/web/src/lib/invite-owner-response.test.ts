// Testa a regra de resposta neutra do convite feito pelo dono (Edge Function invite-operator, QA PR #31 P2).
import { describe, expect, it } from 'vitest';
import {
  OWNER_MIN_RESPONSE_MS,
  ownerInviteResponse,
  remainingDelay,
} from '../../../../supabase/functions/invite-operator/owner-response.ts';

describe('convite do dono: resposta neutra', () => {
  it('e-mail novo e conta existente do app recebem a mesma resposta', () => {
    const novo = ownerInviteResponse('linked', null);
    const contaDoApp = ownerInviteResponse('not_eligible', null);
    expect(contaDoApp).toEqual(novo);
    expect(novo).toEqual({ http: 200, body: { status: 'sent' } });
  });

  it('troca de papel e "nada a mudar" também são neutros', () => {
    expect(ownerInviteResponse('role_changed', null)).toEqual(ownerInviteResponse('linked', null));
    expect(ownerInviteResponse('unchanged', null)).toEqual(ownerInviteResponse('linked', null));
  });

  it('só devolve erros que dependem de quem chama ou do pedido', () => {
    expect(ownerInviteResponse(null, 'rate_limited')).toEqual({
      http: 429,
      body: { error: 'rate_limited' },
    });
    expect(ownerInviteResponse(null, 'not_allowed')).toEqual({
      http: 403,
      body: { error: 'not_allowed' },
    });
    expect(ownerInviteResponse(null, 'invalid_role').http).toBe(400);
    expect(ownerInviteResponse(null, 'account_in_use')).toEqual({
      http: 500,
      body: { error: 'link_failed' },
    });
  });

  it('espera até o tempo mínimo de resposta', () => {
    expect(remainingDelay(1000, 1200)).toBe(OWNER_MIN_RESPONSE_MS - 200);
    expect(remainingDelay(1000, 1000 + OWNER_MIN_RESPONSE_MS + 50)).toBe(0);
  });
});
