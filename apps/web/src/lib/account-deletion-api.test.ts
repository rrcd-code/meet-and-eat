import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, invoke } = vi.hoisted(() => ({
  auth: { signInWithOtp: vi.fn(), verifyOtp: vi.fn(), getUser: vi.fn(), signOut: vi.fn() },
  invoke: vi.fn(),
}));
vi.mock('./supabase', () => ({ supabase: { auth, functions: { invoke } } }));

import { deletionApi } from './account-deletion-api';

beforeEach(() => vi.clearAllMocks());

describe('deletionApi', () => {
  it('pede o código sem criar conta e com e-mail normalizado', async () => {
    auth.signInWithOtp.mockResolvedValue({ error: null });
    await expect(deletionApi.sendCode('  Pessoa@Exemplo.com ')).resolves.toBe('sent');
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'pessoa@exemplo.com',
      options: { shouldCreateUser: false },
    });
  });
  it('e-mail sem conta dá o mesmo resultado neutro', async () => {
    auth.signInWithOtp.mockResolvedValue({
      error: { name: 'AuthApiError', status: 422, code: 'otp_disabled' },
    });
    await expect(deletionApi.sendCode('ninguem@exemplo.com')).resolves.toBe('sent');
  });
  it('limite de reenvio (429) dá a mesma resposta neutra', async () => {
    auth.signInWithOtp.mockResolvedValue({
      error: { name: 'AuthApiError', status: 429, code: 'over_email_send_rate_limit' },
    });
    await expect(deletionApi.sendCode('a@b.com')).resolves.toBe('sent');
  });
  it('exceção de rede vira "network"', async () => {
    auth.signInWithOtp.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(deletionApi.sendCode('a@b.com')).resolves.toBe('network');
  });
  it('chama a Edge Function delete-account com POST e propaga o erro', async () => {
    invoke.mockResolvedValueOnce({ data: { deleted: true }, error: null });
    await deletionApi.deleteAccount();
    expect(invoke).toHaveBeenCalledWith('delete-account', { method: 'POST' });
    const err = { name: 'FunctionsHttpError', context: { status: 400 } };
    invoke.mockResolvedValueOnce({ data: null, error: err });
    await expect(deletionApi.deleteAccount()).rejects.toBe(err);
  });
  it('sai só da sessão local e ignora falha (conta já removida)', async () => {
    auth.signOut.mockRejectedValue(new Error('user not found'));
    await expect(deletionApi.signOut()).resolves.toBeUndefined();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
