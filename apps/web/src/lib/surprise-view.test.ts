import { describe, expect, it } from 'vitest';
import {
  SURPRISE_GENERIC_ERROR,
  SurpriseError,
  decideDeadline,
  pendingCount,
  recipientText,
  showDecision,
  showRestaurantCancel,
  surpriseErrorMessage,
  type RestaurantSurprise,
} from './surprise-view';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-22T12:00:00Z');

function surprise(over: Partial<RestaurantSurprise> = {}): RestaurantSurprise {
  return {
    surprise_id: 's1',
    request_id: 'q1',
    recipient: 'titular',
    recipient_label: 'Surpresa para o titular da reserva',
    status: 'aguardando_restaurante',
    surprise_type: 'aniversario',
    menu_item_id: null,
    menu_item_name: null,
    creator_note: null,
    invitee_limits: [],
    invitee_note: null,
    starts_at: new Date(NOW + 24 * HOUR).toISOString(),
    decline_reason: null,
    decline_text: null,
    decided_at: null,
    can_decide: true,
    updated_at: new Date(NOW).toISOString(),
    ...over,
  };
}

describe('papéis e prazos (D19-03, M8C-10)', () => {
  it.each(['dono', 'gerente'] as const)('%s vê aceitar/recusar', (role) => {
    expect(showDecision(surprise(), role, NOW)).toBe(true);
  });
  it.each(['funcionario', 'admin'] as const)('%s nunca vê aceitar/recusar', (role) => {
    expect(showDecision(surprise(), role, NOW)).toBe(false);
    expect(showRestaurantCancel(surprise({ status: 'confirmada' }), role, NOW)).toBe(false);
  });
  it('respeita can_decide do servidor', () => {
    expect(showDecision(surprise({ can_decide: false }), 'dono', NOW)).toBe(false);
  });
  it('prazo de decisão = horário − 3 h (bordas)', () => {
    const starts = new Date(NOW + 3 * HOUR).toISOString();
    expect(decideDeadline(starts).getTime()).toBe(NOW);
    expect(showDecision(surprise({ starts_at: starts }), 'dono', NOW)).toBe(false);
    expect(showDecision(surprise({ starts_at: starts }), 'dono', NOW - 60_000)).toBe(true);
  });
  it('cancelar só confirmada e antes do horário', () => {
    expect(showRestaurantCancel(surprise({ status: 'confirmada' }), 'gerente', NOW)).toBe(true);
    expect(showRestaurantCancel(surprise(), 'gerente', NOW)).toBe(false);
    const past = surprise({ status: 'confirmada', starts_at: new Date(NOW).toISOString() });
    expect(showRestaurantCancel(past, 'gerente', NOW)).toBe(false);
  });
  it('conta só as que aguardam decisão', () => {
    expect(pendingCount([surprise(), surprise({ status: 'confirmada' })])).toBe(1);
  });
});

describe('rótulo sem nome (US-46)', () => {
  it('titular e acompanhante', () => {
    expect(recipientText({ recipient: 'titular' })).toBe('Surpresa para o titular da reserva');
    expect(recipientText({ recipient: 'acompanhante' })).toBe('Surpresa para o acompanhante');
  });
});

describe('erros em pt-BR neutro', () => {
  it.each([
    ['surprise_unavailable', /não pode mais ser alterada/],
    ['not_allowed', /Seu papel/],
    ['invalid_reason', /Escolha um motivo/],
    ['note_too_long', /200 caracteres/],
    ['note_not_allowed', /sem esses dados/],
    ['invalid_note', /500 caracteres/],
    ['not authenticated', /sessão expirou/],
  ])('%s', (code, text) => {
    expect(new SurpriseError(code).message).toMatch(text);
    expect(surpriseErrorMessage({ message: code })).toMatch(text);
  });
  it('código desconhecido ou erro cru do banco vira texto genérico (não vaza detalhe)', () => {
    expect(surpriseErrorMessage(new SurpriseError('duplicate key value violates'))).toBe(
      SURPRISE_GENERIC_ERROR,
    );
    expect(surpriseErrorMessage(new Error('relation "surprises" xyz'))).toBe(
      SURPRISE_GENERIC_ERROR,
    );
    expect(surpriseErrorMessage(null)).toBe(SURPRISE_GENERIC_ERROR);
  });
});
