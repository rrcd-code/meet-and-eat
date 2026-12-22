import {
  canStillCreate,
  conflictsWithLimits,
  creatorStatusText,
  inviteeStatusText,
  SURPRISE_GENERIC_ERROR,
  SURPRISE_TYPE_LABEL,
  SURPRISE_TYPES,
  surpriseErrorMessage,
  toInviteeView,
  type InviteeStatus,
  type SurpriseRow,
} from '@/lib/surprise-rules';

const base: SurpriseRow = {
  surprise_id: 's1',
  reservation_id: 'rq1',
  my_role: 'convidado',
  status: 'aguardando_confirmacao',
  surprise_type: null,
  creator_note: null,
  creator_note_hidden: null,
  menu_item_id: null,
  menu_item_name: null,
  invitee_limits: ['sem_alcool'],
  invitee_note: null,
  decline_reason: null,
  decline_text: null,
  starts_at: '2027-01-15T22:00:00.000Z',
  invitee_deadline: '2027-01-14T22:00:00.000Z',
  can_respond: false,
  can_edit: false,
  can_revoke: true,
  can_cancel: false,
  created_at: '2027-01-13T22:00:00.000Z',
  updated_at: null,
};

describe('surprise-rules (M8-C)', () => {
  it('toInviteeView só leva campos do convidado, mesmo com vazamento na linha', () => {
    const leaked: SurpriseRow = {
      ...base,
      surprise_type: 'musica',
      creator_note: 'SEGREDO',
      menu_item_name: 'Bolo',
      decline_reason: 'nao_oferecemos',
      decline_text: 'NAO',
      updated_at: '2027-01-14T00:00:00.000Z',
      invitee_limits: ['sem_alcool', 'codigo_desconhecido'],
    };
    const v = toInviteeView(leaked);
    expect(v).toEqual({
      surpriseId: 's1',
      status: 'aguardando_confirmacao',
      limits: ['sem_alcool'],
      note: null,
      inviteeDeadline: base.invitee_deadline,
      canRespond: false,
      canRevoke: true,
    });
    expect(JSON.stringify(v)).not.toMatch(/SEGREDO|Bolo|musica|nao_oferecemos|NAO/);
  });

  it('status desconhecido ou interno vira a espera neutra', () => {
    expect(toInviteeView({ ...base, status: 'ajuste_necessario' }).status).toBe(
      'aguardando_confirmacao',
    );
    expect(toInviteeView({ ...base, status: 'xyz' }).status).toBe('aguardando_confirmacao');
  });

  it('can_* só valem nos status coerentes', () => {
    expect(toInviteeView({ ...base, status: 'recusada', can_revoke: true }).canRevoke).toBe(false);
    expect(
      toInviteeView({ ...base, status: 'aguardando_confirmacao', can_respond: true }).canRespond,
    ).toBe(false);
    expect(
      toInviteeView({ ...base, status: 'aguardando_resposta', can_respond: true }).canRespond,
    ).toBe(true);
  });

  it('textos do convidado nunca citam um tipo', () => {
    const statuses: InviteeStatus[] = [
      'aguardando_resposta',
      'recusada',
      'expirada',
      'aguardando_confirmacao',
      'confirmada',
      'nao_vai_acontecer',
      'revogada',
      'realizada',
    ];
    const labels = SURPRISE_TYPES.map((t) => SURPRISE_TYPE_LABEL[t].toLowerCase());
    for (const s of statuses) {
      const text = inviteeStatusText(s, 'Bia').toLowerCase();
      for (const l of labels) expect(text).not.toContain(l);
      expect(text).not.toMatch(/ajuste|limite|recus.*restaurante/);
    }
  });

  it('textos do criador', () => {
    expect(creatorStatusText('ajuste_necessario', 'Bia')).toMatch(/Ajuste/);
    expect(creatorStatusText('recusada_convidado', 'Bia')).toBe('A surpresa não foi aceita.');
  });

  it('espelho dos conflitos do servidor (pedido_de_namoro × nada_em_publico é OPEN QUESTION)', () => {
    expect(conflictsWithLimits('musica', ['sem_musica_ao_vivo'])).toBe(true);
    expect(conflictsWithLimits('decoracao', ['sem_decoracao_chamativa'])).toBe(true);
    expect(conflictsWithLimits('pedido_de_namoro', ['nada_em_publico'])).toBe(false);
    expect(conflictsWithLimits('aniversario', ['sem_musica_ao_vivo'])).toBe(false);
  });

  it('prazo de criação (12 h, PROPOSTA)', () => {
    const now = new Date('2027-01-15T00:00:00.000Z');
    expect(canStillCreate('2027-01-15T12:01:00.000Z', now)).toBe(true);
    expect(canStillCreate('2027-01-15T12:00:00.000Z', now)).toBe(false);
  });

  it('mapeia erros para mensagens neutras', () => {
    expect(surpriseErrorMessage({ message: 'too_late' }, 'create')).toMatch(/12 horas/);
    expect(surpriseErrorMessage({ message: 'too_late' }, 'revoke')).toMatch(/2 horas/);
    expect(surpriseErrorMessage({ message: 'note_not_allowed' }, 'create')).toMatch(/contatos/);
    expect(surpriseErrorMessage({ message: 'surprise_unavailable' }, 'respond')).toBe(
      'Esta surpresa não está mais disponível. Atualize a tela.',
    );
    expect(surpriseErrorMessage({ message: 'boom' }, 'cancel')).toBe(SURPRISE_GENERIC_ERROR);
    expect(surpriseErrorMessage(null, 'load')).toMatch(/carregar a surpresa/);
    expect(surpriseErrorMessage({ message: 'toString' }, 'create')).toBe(SURPRISE_GENERIC_ERROR);
  });
});
