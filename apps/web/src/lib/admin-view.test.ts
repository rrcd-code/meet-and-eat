import { describe, expect, it } from 'vitest';
import {
  AdminError,
  EMPTY_RESTAURANT_FORM,
  adminErrorMessage,
  lastClosedMonth,
  lastD30Month,
  lastDay,
  memberRoleLabel,
  monthsBetween,
  validateHours,
  validateMonthRange,
  validateRestaurant,
} from './admin-view';

describe('validateHours (mesmas regras de admin_set_restaurant_hours)', () => {
  it('aceita várias faixas no mesmo dia sem sobreposição e 24:00 como fechamento', () => {
    expect(
      validateHours([
        { weekday: 1, opens: '11:30', closes: '15:00' },
        { weekday: 1, opens: '18:00', closes: '24:00' },
        { weekday: 2, opens: '11:30', closes: '15:00' },
      ]),
    ).toEqual({});
  });
  it('recusa sobreposição no mesmo dia, mas não entre dias diferentes', () => {
    const errors = validateHours([
      { weekday: 3, opens: '11:00', closes: '15:00' },
      { weekday: 3, opens: '14:30', closes: '18:00' },
      { weekday: 4, opens: '14:30', closes: '18:00' },
    ]);
    expect(errors[3]).toMatch(/sobrepõem/);
    expect(errors[4]).toBeUndefined();
  });
  it('faixas encostadas (15:00 fecha, 15:00 abre) são válidas', () => {
    expect(
      validateHours([
        { weekday: 0, opens: '11:00', closes: '15:00' },
        { weekday: 0, opens: '15:00', closes: '18:00' },
      ]),
    ).toEqual({});
  });
  it('recusa abertura >= fechamento e minutos fora de 00/30', () => {
    expect(validateHours([{ weekday: 5, opens: '18:00', closes: '18:00' }])[5]).toMatch(/antes/);
    expect(validateHours([{ weekday: 6, opens: '18:15', closes: '20:00' }])[6]).toMatch(/30 min/);
    expect(validateHours([{ weekday: 6, opens: '24:00', closes: '24:00' }])[6]).toBeDefined();
  });
});

describe('validateRestaurant', () => {
  const valid = {
    ...EMPTY_RESTAURANT_FORM,
    name: ' Mar ',
    neighborhood: 'Boa Viagem',
    address: 'Rua A, 1',
  };
  it('apara textos e converte preço/coordenadas', () => {
    const r = validateRestaurant({ ...valid, lat: '-8,1', lng: '-34.9', price_range: '3' });
    expect(r).toEqual({
      ok: true,
      data: expect.objectContaining({ name: 'Mar', price_range: 3, lat: -8.1, lng: -34.9 }),
    });
  });
  it('exige campos, limites de tamanho e as duas coordenadas juntas', () => {
    const r = validateRestaurant({ ...valid, name: 'x'.repeat(81), address: '', lat: '-8' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['address', 'lng', 'name']);
    const out = validateRestaurant({ ...valid, lat: '91', lng: '0' });
    expect(out.ok ? null : out.errors.lat).toMatch(/-90 e 90/);
  });
});

describe('mapeamento de erros', () => {
  it('traduz códigos do banco e da Edge Function; desconhecido vira genérico', () => {
    expect(new AdminError('account_in_use').message).toMatch(/usuário comum/);
    expect(new AdminError('invalid_hours').message).toMatch(/sobreposição/);
    expect(adminErrorMessage({ message: 'report_unavailable' })).toMatch(/não pode mais/);
    expect(adminErrorMessage({ message: 'duplicate key value violates' })).toMatch(
      /Não foi possível/,
    );
    expect(adminErrorMessage(new AdminError('user_not_found'))).toMatch(/Nenhuma conta/);
  });
});

describe('meses das métricas (só meses fechados, até 12)', () => {
  const now = new Date('2026-12-17T15:00:00Z');
  it('último mês fechado e último mês com D30 completo (38 dias)', () => {
    expect(lastClosedMonth(now)).toBe('2026-11');
    // 31/out + 38 = 08/dez < 17/dez → outubro; novembro só em 09/jan
    expect(lastD30Month(now)).toBe('2026-10');
    expect(lastD30Month(new Date('2026-12-05T15:00:00Z'))).toBe('2026-09');
  });
  it('usa o fuso de Recife na virada do mês', () => {
    // 01/jan 01:00 UTC ainda é 31/dez em Recife
    expect(lastClosedMonth(new Date('2027-01-01T01:00:00Z'))).toBe('2026-11');
  });
  it('valida o período', () => {
    expect(validateMonthRange('2026-01', '2026-11', '2026-11')).toBeNull();
    expect(validateMonthRange('2026-11', '2026-12', '2026-11')).toMatch(/encerrados/);
    expect(validateMonthRange('2025-10', '2026-11', '2026-11')).toMatch(/12 meses/);
    expect(validateMonthRange('2026-05', '2026-03', '2026-11')).toMatch(/antes/);
    expect(monthsBetween('2025-12', '2026-11')).toBe(12);
    expect(lastDay('2028-02')).toBe('2028-02-29');
  });
});

describe('papel do membro do restaurante (Marco 8-A)', () => {
  it('traduz os três papéis e mostra traço para ausente', () => {
    expect(memberRoleLabel('dono')).toBe('Dono');
    expect(memberRoleLabel('gerente')).toBe('Gerente');
    expect(memberRoleLabel('funcionario')).toBe('Funcionário');
    expect(memberRoleLabel(undefined)).toBe('—');
  });
});
