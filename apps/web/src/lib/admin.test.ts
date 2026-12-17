import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const invoke = vi.fn();
const remove = vi.fn();
const createSignedUrls = vi.fn();
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    storage: { from: () => ({ remove, createSignedUrls }) },
  },
}));

import * as admin from './admin';

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('wrappers das RPCs de admin', () => {
  it('denúncias: nomes e parâmetros do contrato; nota vazia vira null', async () => {
    await admin.listReports('archived');
    expect(rpc).toHaveBeenLastCalledWith('admin_list_reports', {
      p_status: 'archived',
      p_limit: 100,
    });
    await admin.resolveReport('r1', 'archive', '   ');
    expect(rpc).toHaveBeenLastCalledWith('admin_resolve_report', {
      p_report_id: 'r1',
      p_action: 'archive',
      p_note: null,
    });
    await admin.reinstateAccount('u1', ' ok ');
    expect(rpc).toHaveBeenLastCalledWith('admin_reinstate_account', {
      p_user_id: 'u1',
      p_note: 'ok',
    });
  });

  it('código de erro do banco vira AdminError em português', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not_suspended' } });
    await expect(admin.reinstateAccount('u1', '')).rejects.toMatchObject({
      code: 'not_suspended',
      message: expect.stringMatching(/suspensas/),
    });
  });

  it('restaurantes e horários', async () => {
    const data = {
      name: 'A',
      neighborhood: 'B',
      address: 'C',
      cuisines: [],
      price_range: 2,
      dietary_options: [],
      lat: null,
      lng: null,
    };
    await admin.upsertRestaurant(null, data);
    expect(rpc).toHaveBeenLastCalledWith('admin_upsert_restaurant', { p_id: null, p_data: data });
    await admin.setRestaurantStatus('x', false);
    expect(rpc).toHaveBeenLastCalledWith('admin_set_restaurant_status', {
      p_id: 'x',
      p_active: false,
    });
    await admin.setRestaurantHours('x', [{ weekday: 1, opens: '11:00', closes: '15:00' }]);
    expect(rpc).toHaveBeenLastCalledWith('admin_set_restaurant_hours', {
      p_id: 'x',
      p_hours: [{ weekday: 1, opens: '11:00', closes: '15:00' }],
    });
  });

  it('métricas mandam o 1º e o último dia dos meses', async () => {
    await admin.metricsFunnel('2026-01', '2026-02');
    expect(rpc).toHaveBeenLastCalledWith('admin_metrics_funnel', {
      p_from: '2026-01-01',
      p_to: '2026-02-28',
    });
    await admin.metricsD30('2026-09', '2026-10');
    expect(rpc).toHaveBeenLastCalledWith('admin_metrics_d30', {
      p_cohort_from: '2026-09-01',
      p_cohort_to: '2026-10-31',
    });
  });
});

describe('convite de operador (Edge Function invite-operator)', () => {
  it('envia e-mail normalizado e devolve o status', async () => {
    invoke.mockResolvedValue({ data: { status: 'invited' }, error: null });
    await expect(admin.inviteOperator(' Novo@Exemplo.com ', 'r1')).resolves.toBe('invited');
    expect(invoke).toHaveBeenCalledWith('invite-operator', {
      method: 'POST',
      body: { email: 'novo@exemplo.com', restaurant_id: 'r1' },
    });
  });
  it('lê o código de erro do corpo da resposta', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'account_in_use' }), { status: 409 }),
      },
    });
    await expect(admin.inviteOperator('a@b.com', 'r1')).rejects.toMatchObject({
      code: 'account_in_use',
    });
  });
});

describe('erro de conta alvo inelegível no convite', () => {
  it('account_not_eligible é diferente de not_allowed', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'non-2xx',
        context: new Response(JSON.stringify({ error: 'account_not_eligible' }), { status: 409 }),
      },
    });
    const err = await admin.inviteOperator('adm@b.com', 'r1').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'account_not_eligible' });
    expect((err as Error).message).toMatch(/não pode ser vinculada como operador/);
    expect((err as Error).message).not.toBe(new admin.AdminError('not_allowed').message);
  });
});

describe('fotos', () => {
  const photo = {
    photo_id: 'p1',
    storage_path: 'u1/a.jpg',
    position: 0,
    created_at: '2026-12-01T10:00:00Z',
  };
  it('remove o registro pela RPC e depois o arquivo no storage', async () => {
    remove.mockResolvedValue({ data: [{ name: 'u1/a.jpg' }], error: null });
    await expect(admin.removePhoto(photo, ' nudez ')).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('admin_remove_photo', { p_photo_id: 'p1', p_reason: 'nudez' });
    expect(remove).toHaveBeenCalledWith(['u1/a.jpg']);
    expect(rpc.mock.invocationCallOrder[0]!).toBeLessThan(remove.mock.invocationCallOrder[0]!);
  });
  it('política que bloqueia (data vazio, sem erro) conta como arquivo não apagado', async () => {
    remove.mockResolvedValue({ data: [], error: null });
    await expect(admin.removePhoto(photo, 'x')).resolves.toBe(false);
    remove.mockResolvedValue({ data: null, error: { message: 'falhou' } });
    await expect(admin.removePhoto(photo, 'x')).resolves.toBe(false);
  });
  it('não apaga o arquivo se a RPC falhar', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'photo_unavailable' } });
    await expect(admin.removePhoto(photo, 'x')).rejects.toMatchObject({
      code: 'photo_unavailable',
    });
    expect(remove).not.toHaveBeenCalled();
  });
  it('lista com URLs assinadas', async () => {
    rpc.mockResolvedValue({ data: [photo], error: null });
    createSignedUrls.mockResolvedValue({ data: [{ signedUrl: 'https://x/assinada' }] });
    await expect(admin.listProfilePhotos('u1')).resolves.toEqual([
      { ...photo, url: 'https://x/assinada' },
    ]);
    expect(createSignedUrls).toHaveBeenCalledWith(['u1/a.jpg'], 300);
  });
});
