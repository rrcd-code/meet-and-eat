import { describe, expect, it } from 'vitest';
import { classifySendCodeError, resolveSupabaseUrl } from './lib/supabase-url';

describe('resolveSupabaseUrl', () => {
  it('same-origin usa o endereço do painel', () => {
    expect(resolveSupabaseUrl('same-origin', 'http://localhost:5173')).toBe(
      'http://localhost:5173',
    );
  });
  it('mantém a URL direta', () => {
    expect(resolveSupabaseUrl('http://127.0.0.1:54321', 'http://x')).toBe('http://127.0.0.1:54321');
  });
  it('vazio continua inválido', () => {
    expect(resolveSupabaseUrl('  ', 'http://x')).toBeUndefined();
    expect(resolveSupabaseUrl(undefined, 'http://x')).toBeUndefined();
  });
});

describe('classifySendCodeError', () => {
  it('classifica falha de rede', () => {
    expect(classifySendCodeError({ name: 'AuthRetryableFetchError', status: 0 })).toBe('network');
    expect(classifySendCodeError(new TypeError('Failed to fetch'))).toBe('network');
  });
  it('classifica conta não convidada', () => {
    expect(classifySendCodeError({ code: 'otp_disabled', status: 422 })).toBe('not_invited');
    expect(classifySendCodeError({ message: 'Signups not allowed for otp' })).toBe('not_invited');
  });
  it('outros erros', () => {
    expect(classifySendCodeError(new Error('x'))).toBe('other');
    expect(classifySendCodeError(null)).toBe('other');
  });
});
