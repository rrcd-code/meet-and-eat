// Convite feito pelo dono (Edge Function invite-operator, QA/Gatekeeper do PR #31): a resposta não pode revelar se o
// e-mail tem conta no app. Todo desfecho depois da pré-checagem dá a mesma resposta, e o real vai para o audit_log.
import { describe, expect, it, vi } from 'vitest';
import {
  NEUTRAL,
  OWNER_RESPONSE_DELAY_MS,
  runOwnerInvite,
  type OwnerInviteDeps,
} from '../../../../supabase/functions/invite-operator/owner-response.ts';

type Scenario = {
  existing?: { user_id: string; status: string; links: number } | null;
  inviteError?: string | null;
  linkOutcome?: 'linked' | 'role_changed' | 'unchanged' | 'not_eligible';
  linkError?: string | null;
  lookupError?: boolean;
  precheckError?: string | null;
  withWaitUntil?: boolean;
};

function deps(s: Scenario) {
  const pending: Promise<unknown>[] = [];
  const d = {
    precheck: vi.fn(async () => ({
      data: null,
      error: s.precheckError ? { message: s.precheckError } : null,
    })),
    findUser: vi.fn(async () =>
      s.lookupError
        ? { data: null, error: { message: 'boom' } }
        : { data: s.existing ? [s.existing] : [], error: null },
    ),
    invite: vi.fn(async () =>
      s.inviteError
        ? { userId: null, error: { code: s.inviteError } }
        : { userId: 'novo-id', error: null },
    ),
    link: vi.fn(async () =>
      s.linkError
        ? { data: null, error: { message: s.linkError } }
        : { data: s.linkOutcome ?? 'linked', error: null },
    ),
    deleteUser: vi.fn(async () => {}),
    logFailure: vi.fn(async () => {}),
    sleep: vi.fn(async () => {}),
    waitUntil:
      s.withWaitUntil === false ? undefined : (p: Promise<unknown>) => void pending.push(p),
  } satisfies OwnerInviteDeps;
  return { d, settle: () => Promise.all(pending) };
}

describe('convite do dono: mesma resposta para qualquer conta alvo', () => {
  it('e-mail novo, conta existente, falha de envio e limite de envio do Auth dão respostas idênticas', async () => {
    const novo = deps({ existing: null, linkOutcome: 'linked' });
    const existente = deps({
      existing: { user_id: 'x', status: 'active', links: 0 },
      linkOutcome: 'not_eligible',
    });
    const falhaEnvio = deps({ existing: null, inviteError: 'unexpected_failure' });
    const limiteEnvio = deps({ existing: null, inviteError: 'over_email_send_rate_limit' });

    const respostas = await Promise.all(
      [novo, existente, falhaEnvio, limiteEnvio].map((c) => runOwnerInvite(c.d)),
    );
    for (const r of respostas) expect(r).toEqual(NEUTRAL);
    expect(NEUTRAL).toEqual({ http: 200, body: { status: 'sent' } });

    // o tempo de resposta é um atraso fixo, igual em todos os casos (não espera o envio)
    for (const c of [novo, existente, falhaEnvio, limiteEnvio]) {
      expect(c.d.sleep).toHaveBeenCalledTimes(1);
      expect(c.d.sleep).toHaveBeenCalledWith(OWNER_RESPONSE_DELAY_MS);
    }

    await Promise.all([novo, existente, falhaEnvio, limiteEnvio].map((c) => c.settle()));
    expect(novo.d.invite).toHaveBeenCalledTimes(1);
    expect(existente.d.invite).not.toHaveBeenCalled();
    // o desfecho real só vai para o audit_log
    expect(falhaEnvio.d.logFailure).toHaveBeenCalledWith('invite_failed', 'unexpected_failure');
    expect(limiteEnvio.d.logFailure).toHaveBeenCalledWith(
      'invite_failed',
      'over_email_send_rate_limit',
    );
    expect(falhaEnvio.d.link).not.toHaveBeenCalled();
    expect(novo.d.logFailure).not.toHaveBeenCalled();
  });

  it('falha de busca, de vínculo e membro dono também são neutras', async () => {
    for (const s of [
      { lookupError: true },
      { existing: null, linkError: 'member_is_owner' },
      { existing: null, linkError: 'connection reset' },
      {
        existing: { user_id: 'm', status: 'active', links: 1 },
        linkOutcome: 'role_changed' as const,
      },
      { existing: { user_id: 'm', status: 'active', links: 1 }, linkOutcome: 'unchanged' as const },
    ]) {
      const c = deps(s);
      expect(await runOwnerInvite(c.d)).toEqual(NEUTRAL);
      await c.settle();
    }
  });

  it('desfaz a conta criada na chamada quando o vínculo falha', async () => {
    const c = deps({ existing: null, linkError: 'boom' });
    c.d.findUser.mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({
      data: [{ user_id: 'novo-id', status: 'pending_onboarding', links: 0 }],
      error: null,
    });
    await runOwnerInvite(c.d);
    await c.settle();
    expect(c.d.deleteUser).toHaveBeenCalledWith('novo-id');
    expect(c.d.logFailure).toHaveBeenCalledWith('link_failed', 'boom');
  });

  it('sem waitUntil, espera o processamento e ainda responde neutro', async () => {
    const c = deps({ existing: null, inviteError: 'unexpected_failure', withWaitUntil: false });
    expect(await runOwnerInvite(c.d)).toEqual(NEUTRAL);
    expect(c.d.logFailure).toHaveBeenCalledTimes(1);
  });

  it('erros da pré-checagem (só dependem de quem chama) saem antes de olhar a conta', async () => {
    const limite = deps({ precheckError: 'rate_limited' });
    expect(await runOwnerInvite(limite.d)).toEqual({ http: 429, body: { error: 'rate_limited' } });
    expect(limite.d.findUser).not.toHaveBeenCalled();
    expect(limite.d.invite).not.toHaveBeenCalled();
    const papel = deps({ precheckError: 'invalid_role' });
    expect((await runOwnerInvite(papel.d)).http).toBe(400);
    const outro = deps({ precheckError: 'weird' });
    expect(await runOwnerInvite(outro.d)).toEqual({
      http: 500,
      body: { error: 'precheck_failed' },
    });
  });
});
