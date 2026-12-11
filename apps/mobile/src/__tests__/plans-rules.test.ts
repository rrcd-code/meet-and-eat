import {
  allowedActions,
  derivePlanState,
  formatSlot,
  formatTime,
  nextDays,
  planStatusLabel,
  SAFETY_TIPS,
  type PlanRow,
} from '@/lib/plans-rules';

// 2026-12-11 (sexta) 22:30 em Recife = 2026-12-12 01:30 UTC
const NOW = new Date('2026-12-12T01:30:00Z');
const inHours = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString();

const row = (over: Partial<PlanRow> = {}): PlanRow => ({
  proposal_id: 'p1',
  proposed_by_me: true,
  restaurant_id: 'r1',
  restaurant_name: 'Cozinha Teste',
  restaurant_neighborhood: 'Boa Viagem',
  starts_at: inHours(48),
  proposal_status: 'pending',
  reservation_id: null,
  reservation_status: null,
  decline_reason: null,
  updated_at: NOW.toISOString(),
  ...over,
});

describe('nextDays (Recife)', () => {
  it('começa em hoje no fuso de Recife, mesmo quando já é amanhã em UTC', () => {
    const days = nextDays(NOW);
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: '2026-12-11', label: 'Hoje' });
    expect(days[1]).toEqual({ date: '2026-12-12', label: 'Amanhã' });
    expect(days[2]).toEqual({ date: '2026-12-13', label: 'dom, 13/12' });
    expect(days[13]!.date).toBe('2026-12-24');
  });
  it('vira o mês e o ano', () => {
    const days = nextDays(new Date('2026-12-25T15:00:00Z'));
    expect(days.map((d) => d.date)).toContain('2027-01-01');
    expect(days[7]).toEqual({ date: '2027-01-01', label: 'sex, 01/01' });
  });
  it('respeita o horizonte de 30 dias', () => {
    const days = nextDays(NOW, 40);
    expect(days).toHaveLength(31);
    expect(days[30]!.date).toBe('2027-01-10');
  });
});

describe('formatação de horário', () => {
  it('formata no horário de Recife', () => {
    expect(formatSlot('2026-12-12T22:30:00Z')).toBe('sáb, 12/12 · 19:30');
    expect(formatSlot('2026-12-11T22:30:00+00:00')).toBe('sex, 11/12 · 19:30');
    expect(formatTime('2026-12-13T02:00:00Z')).toBe('23:00');
  });
});

describe('derivePlanState / allowedActions', () => {
  it('sem planos: pode propor', () => {
    const s = derivePlanState([], NOW);
    expect(s.kind).toBe('none');
    expect(allowedActions(s)).toEqual({
      propose: true,
      accept: false,
      decline: false,
      withdraw: false,
      cancelReservation: false,
    });
  });
  it('eu propus: aguardando, só retirar', () => {
    const s = derivePlanState([row()], NOW);
    expect(s.kind).toBe('waiting');
    expect(allowedActions(s)).toMatchObject({ propose: false, withdraw: true, accept: false });
  });
  it('a outra pessoa propôs: aceitar ou recusar', () => {
    const s = derivePlanState([row({ proposed_by_me: false })], NOW);
    expect(s.kind).toBe('to_answer');
    expect(allowedActions(s)).toMatchObject({ propose: false, accept: true, decline: true });
  });
  it('pendente a menos de 1 h vira vencida e libera nova proposta', () => {
    const s = derivePlanState([row({ starts_at: inHours(0.5) })], NOW);
    expect(s.kind).toBe('expired');
    expect(allowedActions(s).propose).toBe(true);
  });
  it('usa só a linha mais recente', () => {
    const s = derivePlanState(
      [
        row({ proposal_status: 'withdrawn' }),
        row({
          proposal_id: 'old',
          proposal_status: 'accepted',
          reservation_id: 'x',
          reservation_status: 'confirmed',
        }),
      ],
      NOW,
    );
    expect(s.kind).toBe('withdrawn');
    expect(s.plan?.proposal_id).toBe('p1');
  });
  it.each([
    ['pending', 'reservation_pending'],
    ['confirmed', 'confirmed'],
  ] as const)('reserva %s futura: pode cancelar e não pode propor', (status, kind) => {
    const s = derivePlanState(
      [row({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: status })],
      NOW,
    );
    expect(s.kind).toBe(kind);
    expect(allowedActions(s)).toMatchObject({ propose: false, cancelReservation: true });
  });
  it('reserva confirmada que já passou não bloqueia novo plano (M4-05)', () => {
    const s = derivePlanState(
      [
        row({
          starts_at: inHours(-3),
          proposal_status: 'accepted',
          reservation_id: 'rq1',
          reservation_status: 'confirmed',
        }),
      ],
      NOW,
    );
    expect(s.kind).toBe('past');
    expect(allowedActions(s)).toMatchObject({ propose: true, cancelReservation: false });
  });
  it('recusa do restaurante guarda o motivo', () => {
    const s = derivePlanState(
      [
        row({
          proposal_status: 'accepted',
          reservation_id: 'rq1',
          reservation_status: 'declined',
          decline_reason: 'Lotado',
        }),
      ],
      NOW,
    );
    expect(s.kind).toBe('restaurant_declined');
    expect(s.plan?.decline_reason).toBe('Lotado');
    expect(allowedActions(s).propose).toBe(true);
  });
  it.each([
    [{ proposal_status: 'declined' }, 'proposal_declined'],
    [{ proposal_status: 'cancelled' }, 'cancelled'],
    [{ proposal_status: 'expired' }, 'expired'],
    [
      { proposal_status: 'accepted', reservation_id: 'rq', reservation_status: 'cancelled' },
      'cancelled',
    ],
  ] as const)('%o → %s (pode propor de novo)', (over, kind) => {
    const s = derivePlanState([row(over as Partial<PlanRow>)], NOW);
    expect(s.kind).toBe(kind);
    expect(allowedActions(s).propose).toBe(true);
    expect(planStatusLabel(s)).toBeTruthy();
  });
});

describe('SAFETY_TIPS (US-24)', () => {
  it('cobre local público, avisar alguém, transporte, ir embora e denúncia', () => {
    const all = SAFETY_TIPS.join(' ');
    expect(all).toMatch(/público/);
    expect(all).toMatch(/amigo/);
    expect(all).toMatch(/transporte/);
    expect(all).toMatch(/ir embora/);
    expect(all).toMatch(/denuncie pelo app/i);
  });
});
