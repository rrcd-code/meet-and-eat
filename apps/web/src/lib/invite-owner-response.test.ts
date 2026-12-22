// Convite feito pelo dono (Edge Function invite-operator, QA/Gatekeeper do PR #31): o convite é sempre pendente e a
// resposta não revela se o e-mail tem conta no app. O desfecho real do aviso por e-mail vai para o audit_log.
import { describe, expect, it, vi } from 'vitest';
import {
  NEUTRAL,
  OWNER_RESPONSE_DELAY_MS,
  runOwnerInvite,
  type OwnerInviteDeps,
} from '../../../../supabase/functions/invite-operator/owner-response.ts';

type Scenario = {
  createError?: string;
  hasAccount?: boolean;
  lookupError?: boolean;
  inviteError?: string;
  notifyError?: string;
  withWaitUntil?: boolean;
};

function deps(s: Scenario) {
  const pending: Promise<unknown>[] = [];
  const d = {
    createInvitation: vi.fn(async () => ({
      data: s.createError ? null : 'convite-id',
      error: s.createError ? { message: s.createError } : null,
    })),
    findUser: vi.fn(async () =>
      s.lookupError
        ? { data: null, error: { message: 'boom' } }
        : { data: s.hasAccount ? [{ user_id: 'x' }] : [], error: null },
    ),
    inviteNewAccount: vi.fn(async () => ({
      error: s.inviteError ? { code: s.inviteError } : null,
    })),
    notifyExistingAccount: vi.fn(async () => ({
      error: s.notifyError ? { code: s.notifyError } : null,
    })),
    logFailure: vi.fn(async () => {}),
    sleep: vi.fn(async () => {}),
    waitUntil:
      s.withWaitUntil === false ? undefined : (p: Promise<unknown>) => void pending.push(p),
  } satisfies OwnerInviteDeps;
  return { d, settle: () => Promise.all(pending) };
}

describe('convite do dono: mesma resposta para qualquer conta alvo', () => {
  it('e-mail novo, conta existente, falha de envio e limite de envio do Auth dão respostas idênticas', async () => {
    const casos = {
      novo: deps({ hasAccount: false }),
      existente: deps({ hasAccount: true }),
      falhaEnvio: deps({ hasAccount: false, inviteError: 'unexpected_failure' }),
      limiteEnvio: deps({ hasAccount: false, inviteError: 'over_email_send_rate_limit' }),
      limiteCodigo: deps({ hasAccount: true, notifyError: 'over_email_send_rate_limit' }),
    };
    const lista = Object.values(casos);
    const respostas = await Promise.all(lista.map((c) => runOwnerInvite(c.d)));
    for (const r of respostas) expect(r).toEqual(NEUTRAL);
    expect(NEUTRAL).toEqual({ http: 200, body: { status: 'sent' } });

    // convite pendente criado em todos os casos; mesmo atraso fixo, sem esperar o aviso
    for (const c of lista) {
      expect(c.d.createInvitation).toHaveBeenCalledTimes(1);
      expect(c.d.sleep).toHaveBeenCalledTimes(1);
      expect(c.d.sleep).toHaveBeenCalledWith(OWNER_RESPONSE_DELAY_MS);
    }

    await Promise.all(lista.map((c) => c.settle()));
    expect(casos.novo.d.inviteNewAccount).toHaveBeenCalledTimes(1);
    expect(casos.novo.d.notifyExistingAccount).not.toHaveBeenCalled();
    expect(casos.existente.d.inviteNewAccount).not.toHaveBeenCalled();
    expect(casos.existente.d.notifyExistingAccount).toHaveBeenCalledTimes(1);
    expect(casos.falhaEnvio.d.logFailure).toHaveBeenCalledWith(
      'invite_failed',
      'unexpected_failure',
    );
    expect(casos.limiteEnvio.d.logFailure).toHaveBeenCalledWith(
      'invite_failed',
      'over_email_send_rate_limit',
    );
    expect(casos.limiteCodigo.d.logFailure).toHaveBeenCalledWith(
      'notify_failed',
      'over_email_send_rate_limit',
    );
    expect(casos.novo.d.logFailure).not.toHaveBeenCalled();
  });

  it('a resposta não espera o aviso por e-mail (mesmo sem waitUntil)', async () => {
    let release: () => void = () => {};
    const c = deps({ hasAccount: false, withWaitUntil: false });
    c.d.inviteNewAccount.mockImplementation(
      () => new Promise((r) => (release = () => r({ error: null }))),
    );
    expect(await runOwnerInvite(c.d)).toEqual(NEUTRAL);
    expect(c.d.sleep).toHaveBeenCalledWith(OWNER_RESPONSE_DELAY_MS);
    release();
  });

  it('falha de busca e corrida de conta criada também são neutras', async () => {
    const busca = deps({ lookupError: true });
    expect(await runOwnerInvite(busca.d)).toEqual(NEUTRAL);
    await busca.settle();
    expect(busca.d.logFailure).toHaveBeenCalledWith('lookup_failed', 'boom');

    const corrida = deps({ hasAccount: false, inviteError: 'email_exists' });
    expect(await runOwnerInvite(corrida.d)).toEqual(NEUTRAL);
    await corrida.settle();
    expect(corrida.d.notifyExistingAccount).toHaveBeenCalledTimes(1);
  });

  it('erros ao criar o convite (só dependem de quem chama ou do pedido) saem antes de olhar a conta', async () => {
    const limite = deps({ createError: 'rate_limited' });
    expect(await runOwnerInvite(limite.d)).toEqual({ http: 429, body: { error: 'rate_limited' } });
    expect(limite.d.findUser).not.toHaveBeenCalled();
    expect(limite.d.inviteNewAccount).not.toHaveBeenCalled();
    expect((await runOwnerInvite(deps({ createError: 'invalid_role' }).d)).http).toBe(400);
    expect((await runOwnerInvite(deps({ createError: 'invalid_email' }).d)).http).toBe(400);
    expect((await runOwnerInvite(deps({ createError: 'not_allowed' }).d)).http).toBe(403);
    expect(await runOwnerInvite(deps({ createError: 'weird' }).d)).toEqual({
      http: 500,
      body: { error: 'invitation_failed' },
    });
  });
});
