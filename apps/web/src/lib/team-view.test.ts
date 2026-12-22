import { describe, expect, it } from 'vitest';
import {
  INVITE_NEUTRAL_MESSAGE,
  TeamError,
  canInvite,
  canRemoveMember,
  isLastOwner,
  canSeeInvitations,
  canSeeMembers,
  canSeeTeam,
  type TeamMember,
} from './team-view';

const member = (user_id: string, member_role: TeamMember['member_role']): TeamMember => ({
  user_id,
  member_role,
  email: `${user_id}@example.test`,
  display_name: null,
  linked_at: '2026-12-01T12:00:00Z',
});

describe('equipe: quem vê e quem faz (M8A-03/04/10)', () => {
  it('membros: dono e admin; convites: dono, gerente e admin; funcionário nada', () => {
    expect([
      canSeeMembers('dono'),
      canSeeMembers('admin'),
      canSeeMembers('gerente'),
      canSeeMembers('funcionario'),
    ]).toEqual([true, true, false, false]);
    expect([
      canSeeInvitations('dono'),
      canSeeInvitations('gerente'),
      canSeeInvitations('admin'),
      canSeeInvitations('funcionario'),
    ]).toEqual([true, true, true, false]);
    expect(canSeeTeam('funcionario')).toBe(false);
    expect(canSeeTeam('gerente')).toBe(true);
  });
  it('só o dono convida (o admin convida o dono em "Acessos")', () => {
    expect(canInvite('dono')).toBe(true);
    for (const r of ['gerente', 'funcionario', 'admin'] as const) expect(canInvite(r)).toBe(false);
  });
  it('dono remove gerente/funcionário e a si mesmo, nunca outro dono', () => {
    expect(canRemoveMember('dono', member('g', 'gerente'), 'me')).toBe(true);
    expect(canRemoveMember('dono', member('f', 'funcionario'), 'me')).toBe(true);
    expect(canRemoveMember('dono', member('d2', 'dono'), 'me')).toBe(false);
    expect(canRemoveMember('dono', member('me', 'dono'), 'me')).toBe(true);
    expect(canRemoveMember('admin', member('g', 'gerente'), 'me')).toBe(false);
  });
  it('último dono (GK PR #32/#36): sem outro dono na lista, não sai pela tela', () => {
    const me = member('me', 'dono');
    const alone = [me, member('g', 'gerente')];
    const two = [me, member('d2', 'dono')];
    expect(isLastOwner(alone, me, 'me')).toBe(true);
    expect(isLastOwner(two, me, 'me')).toBe(false);
    expect(isLastOwner(alone, member('g', 'gerente'), 'me')).toBe(false);
    expect(canRemoveMember('dono', me, 'me', alone)).toBe(false);
    expect(canRemoveMember('dono', me, 'me', two)).toBe(true);
    expect(canRemoveMember('dono', member('g', 'gerente'), 'me', alone)).toBe(true);
  });
  it('mensagem neutra do convite e proteção do último dono', () => {
    expect(INVITE_NEUTRAL_MESSAGE).toBe('Convite enviado se o e-mail for válido.');
    expect(new TeamError('last_owner').message).toMatch(/último dono/);
    expect(new TeamError('qualquer').message).toMatch(/Verifique a conexão/);
  });
});
