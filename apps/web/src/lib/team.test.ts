import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock('./supabase', () => ({ supabase: { rpc: h.rpc, functions: { invoke: h.invoke } } }));

import * as team from './team';

/** Erro do supabase-js para resposta não-2xx da Edge Function: o corpo vem em `context`. */
function fnError(body: unknown) {
  return { data: null, error: { message: 'non-2xx', context: new Response(JSON.stringify(body)) } };
}

beforeEach(() => vi.clearAllMocks());

describe('lib/team (convites e equipe)', () => {
  it('inviteMember manda e-mail normalizado, restaurante e papel; aceita só { status: "sent" }', async () => {
    h.invoke.mockResolvedValue({ data: { status: 'sent' }, error: null });
    await team.inviteMember('r1', '  Nova@Example.TEST ', 'gerente');
    expect(h.invoke).toHaveBeenCalledWith('invite-operator', {
      method: 'POST',
      body: { email: 'nova@example.test', restaurant_id: 'r1', role: 'gerente' },
    });
    // qualquer outra resposta de sucesso (ex.: o fluxo do admin) é tratada como falha, sem revelar nada
    h.invoke.mockResolvedValue({ data: { status: 'linked' }, error: null });
    await expect(team.inviteMember('r1', 'a@example.test', 'gerente')).rejects.toMatchObject({
      code: '',
    });
  });

  it.each([
    ['rate_limited', /Muitos convites/],
    ['not_allowed', /não permite/],
    ['invalid_email', /e-mail válido/],
    ['invitation_failed', /registrar o convite/],
    ['restaurant_unavailable', /Restaurante não encontrado/],
  ])('erro %s da Edge Function vira texto em português', async (code, text) => {
    h.invoke.mockResolvedValue(fnError({ error: code }));
    const e = await team
      .inviteMember('r1', 'a@example.test', 'funcionario')
      .catch((x: unknown) => x);
    expect(e).toMatchObject({ code });
    expect((e as Error).message).toMatch(text);
  });

  it('corpo de erro que não é JSON cai no erro genérico', async () => {
    h.invoke.mockResolvedValue({
      data: null,
      error: { message: 'x', context: new Response('<html>') },
    });
    await expect(team.inviteMember('r1', 'a@example.test', 'funcionario')).rejects.toThrow(
      /Verifique a conexão/,
    );
  });

  it('aceite: not_allowed (conta suspensa etc.) tem mensagem própria; outros códigos passam', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'not_allowed' } });
    await expect(team.acceptInvitation('v1')).rejects.toMatchObject({ code: 'accept_not_allowed' });
    await expect(team.acceptInvitation('v1')).rejects.toThrow(/suporte/);
    h.rpc.mockResolvedValue({ data: null, error: { message: 'invitation_unavailable' } });
    await expect(team.acceptInvitation('v1')).rejects.toThrow(/não está mais disponível/);
    expect(h.rpc).toHaveBeenLastCalledWith('accept_restaurant_invitation', {
      p_invitation_id: 'v1',
    });
    h.rpc.mockResolvedValue({ data: null, error: null });
    await expect(team.acceptInvitation('v1')).resolves.toBeUndefined();
  });

  it('RPCs de equipe usam os nomes e parâmetros do M8-A', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });
    expect(await team.listMembers('r1')).toEqual([]);
    expect(await team.listInvitations('r1')).toEqual([]);
    expect(await team.getMyInvitations()).toEqual([]);
    await team.revokeInvitation('v1');
    await team.removeMember('r1', 'u1');
    expect(h.rpc.mock.calls).toEqual([
      ['restaurant_list_members', { p_restaurant_id: 'r1' }],
      ['restaurant_list_invitations', { p_restaurant_id: 'r1' }],
      ['get_my_restaurant_invitations'],
      ['restaurant_revoke_invitation', { p_invitation_id: 'v1' }],
      ['restaurant_remove_member', { p_restaurant_id: 'r1', p_user_id: 'u1' }],
    ]);
  });

  it('last_owner na saída tem a explicação do último dono', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'last_owner' } });
    await expect(team.removeMember('r1', 'me')).rejects.toThrow(/último dono ativo/);
  });
});
