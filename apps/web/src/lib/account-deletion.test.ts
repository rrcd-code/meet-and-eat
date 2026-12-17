import { describe, expect, it } from 'vitest';
import {
  checkAccount,
  classifyDeleteError,
  classifyDeletionSend,
  isDeletionPath,
} from './account-deletion';

describe('isDeletionPath', () => {
  it.each(['/excluir-conta', '/excluir-conta/'])('%s é a página de exclusão', (p) =>
    expect(isDeletionPath(p)).toBe(true),
  );
  it.each(['/', '/excluir', '/excluir-conta/x'])('%s não é', (p) =>
    expect(isDeletionPath(p)).toBe(false),
  );
});

describe('classifyDeletionSend (não revela se a conta existe)', () => {
  it('sucesso e "conta não existe" dão o mesmo resultado', () => {
    expect(classifyDeletionSend(null)).toBe('sent');
    expect(classifyDeletionSend({ name: 'AuthApiError', status: 422, code: 'otp_disabled' })).toBe(
      'sent',
    );
    expect(classifyDeletionSend({ message: 'Signups not allowed for otp' })).toBe('sent');
  });
  it('falha de rede é mostrada como rede', () => {
    expect(classifyDeletionSend({ name: 'AuthRetryableFetchError', status: 0 })).toBe('network');
  });
  it('limite de reenvio (429) e outros erros do servidor também ficam neutros', () => {
    expect(
      classifyDeletionSend({
        name: 'AuthApiError',
        status: 429,
        code: 'over_email_send_rate_limit',
      }),
    ).toBe('sent');
    expect(classifyDeletionSend({ name: 'AuthApiError', status: 500 })).toBe('sent');
  });
});

describe('checkAccount', () => {
  it.each(['underage', 'suspended', 'banned'])('%s só pelo suporte', (status) =>
    expect(checkAccount({ platform_role: 'user', status })).toEqual({ kind: 'support_only' }),
  );
  it('ativa segue, com o papel', () => {
    expect(checkAccount({ platform_role: 'restaurant_operator', status: 'active' })).toEqual({
      kind: 'ok',
      role: 'restaurant_operator',
    });
  });
  it('perfil ilegível não bloqueia (o servidor decide)', () => {
    expect(checkAccount(null)).toEqual({ kind: 'ok', role: 'unknown' });
  });
});

describe('classifyDeleteError (respostas da Edge Function delete-account)', () => {
  const http = (status: number) => ({ name: 'FunctionsHttpError', context: { status } });
  it('400 (prepare_account_deletion recusou) → suporte', () =>
    expect(classifyDeleteError(http(400))).toBe('support_only'));
  it('401 → sessão', () => expect(classifyDeleteError(http(401))).toBe('session'));
  it('500 → tentar de novo', () => expect(classifyDeleteError(http(500))).toBe('retry'));
  it('sem conexão → rede', () =>
    expect(classifyDeleteError({ name: 'FunctionsFetchError' })).toBe('network'));
  it('desconhecido → tentar de novo', () => expect(classifyDeleteError(null)).toBe('retry'));
});
