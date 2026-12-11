import { touchActivity, touchActivitySafely } from '@/lib/auth';

// GK-8: falha em touch_activity não bloqueia, mas não é engolida em silêncio no dev.
let mockRpcResult: { data: unknown; error: unknown } = { data: null, error: null };
jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: async () => mockRpcResult },
}));

declare const global: { __DEV__: boolean };

describe('touchActivity (GK-8)', () => {
  let warn: jest.SpyInstance;
  const dev = global.__DEV__;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockRpcResult = { data: null, error: null };
  });
  afterEach(() => {
    warn.mockRestore();
    global.__DEV__ = dev;
  });

  it('rejeita quando o servidor devolve erro', async () => {
    mockRpcResult = { data: null, error: { code: '42501', message: 'x' } };
    await expect(touchActivity()).rejects.toMatchObject({ code: '42501' });
  });

  it('versão segura não rejeita e avisa no dev só com o código', async () => {
    global.__DEV__ = true;
    mockRpcResult = {
      data: null,
      error: { code: '42501', message: 'perfil 00000000-aaaa', details: 'pessoa@exemplo.test' },
    };
    await expect(touchActivitySafely()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const msg = String(warn.mock.calls[0]![0]);
    expect(msg).toContain('42501');
    expect(msg).not.toMatch(/00000000|@exemplo/);
  });

  it('não registra nada fora do dev', async () => {
    global.__DEV__ = false;
    mockRpcResult = { data: null, error: { code: '42501' } };
    await expect(touchActivitySafely()).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('sucesso não registra nada', async () => {
    global.__DEV__ = true;
    await touchActivitySafely();
    expect(warn).not.toHaveBeenCalled();
  });
});
