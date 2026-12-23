import {
  dayParts,
  derivePlanState,
  planTimeline,
  timelineStepLabel,
  type PlanRow,
} from '@/lib/plans-rules';
import { ONBOARDING_STEPS, onboardingStep } from '@/lib/onboarding-rules';

const NOW = new Date('2026-12-22T15:00:00Z');
const FUTURE = '2026-12-26T22:30:00Z';
const PAST = '2026-12-20T22:30:00Z';

const row = (over: Partial<PlanRow>): PlanRow => ({
  proposal_id: 'p1',
  proposed_by_me: true,
  restaurant_id: 'r1',
  restaurant_name: 'Cozinha Teste',
  restaurant_neighborhood: 'Boa Viagem',
  starts_at: FUTURE,
  proposal_status: 'pending',
  reservation_id: null,
  reservation_status: null,
  decline_reason: null,
  updated_at: NOW.toISOString(),
  ...over,
});

const steps = (over: Partial<PlanRow>) =>
  planTimeline(derivePlanState([row(over)], NOW)).map((s) => `${s.key}:${s.status}`);

describe('planTimeline — proposta → resposta → restaurante', () => {
  it('sem plano: sem linha do tempo', () => {
    expect(planTimeline(derivePlanState([], NOW))).toEqual([]);
  });

  it.each<[string, Partial<PlanRow>, string[]]>([
    ['aguardando', {}, ['proposal:done', 'answer:current', 'restaurant:todo']],
    [
      'para responder',
      { proposed_by_me: false },
      ['proposal:done', 'answer:current', 'restaurant:todo'],
    ],
    ['recusada', { proposal_status: 'declined' }, ['proposal:done', 'answer:failed']],
    ['retirada', { proposal_status: 'withdrawn' }, ['proposal:failed']],
    ['vencida', { proposal_status: 'expired' }, ['proposal:done', 'answer:failed']],
    [
      'reserva pendente',
      { proposal_status: 'accepted', reservation_id: 'q1', reservation_status: 'pending' },
      ['proposal:done', 'answer:done', 'restaurant:current'],
    ],
    [
      'confirmada',
      { proposal_status: 'accepted', reservation_id: 'q1', reservation_status: 'confirmed' },
      ['proposal:done', 'answer:done', 'restaurant:done'],
    ],
    [
      'restaurante recusou',
      { proposal_status: 'accepted', reservation_id: 'q1', reservation_status: 'declined' },
      ['proposal:done', 'answer:done', 'restaurant:failed'],
    ],
    [
      'reserva cancelada',
      { proposal_status: 'accepted', reservation_id: 'q1', reservation_status: 'cancelled' },
      ['proposal:done', 'answer:done', 'restaurant:failed'],
    ],
    ['proposta cancelada', { proposal_status: 'cancelled' }, ['proposal:done', 'answer:failed']],
    [
      'passou confirmada',
      {
        starts_at: PAST,
        proposal_status: 'accepted',
        reservation_id: 'q1',
        reservation_status: 'confirmed',
      },
      ['proposal:done', 'answer:done', 'restaurant:done'],
    ],
    [
      'passou sem confirmação',
      {
        starts_at: PAST,
        proposal_status: 'accepted',
        reservation_id: 'q1',
        reservation_status: 'pending',
      },
      ['proposal:done', 'answer:done', 'restaurant:failed'],
    ],
  ])('%s', (_name, over, expected) => {
    expect(steps(over)).toEqual(expected);
  });

  it('o primeiro passo diz quem propôs', () => {
    expect(planTimeline(derivePlanState([row({})], NOW))[0]?.label).toBe('Você propôs');
    expect(planTimeline(derivePlanState([row({ proposed_by_me: false })], NOW))[0]?.label).toBe(
      'Proposta recebida',
    );
  });

  it('nome acessível não depende da cor: posição, rótulo e estado por extenso', () => {
    const [first] = planTimeline(derivePlanState([row({ proposal_status: 'withdrawn' })], NOW));
    expect(timelineStepLabel(first!, 0, 1)).toBe('Passo 1 de 1, Proposta retirada, não aconteceu');
  });
});

describe('dayParts', () => {
  it('divide o rótulo do dia em duas linhas', () => {
    expect(dayParts({ date: '2026-12-22', label: 'Hoje' })).toEqual({
      top: 'Hoje',
      bottom: '22/12',
    });
    expect(dayParts({ date: '2026-12-26', label: 'sáb, 26/12' })).toEqual({
      top: 'sáb',
      bottom: '26/12',
    });
  });
});

describe('onboardingStep', () => {
  it('cobre o fluxo inteiro, da data de nascimento à disponibilidade', () => {
    expect(ONBOARDING_STEPS).toHaveLength(9);
    expect(onboardingStep('birth-date')).toEqual({ step: 1, total: 9 });
    expect(onboardingStep('basics')).toEqual({ step: 3, total: 9 });
    expect(onboardingStep('availability')).toEqual({ step: 9, total: 9 });
  });
});
