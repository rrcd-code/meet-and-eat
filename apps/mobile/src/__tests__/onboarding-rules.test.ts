import {
  basicsComplete,
  describeMissing,
  foodComplete,
  slotKey,
  toggleSlot,
  toggleWithLimit,
} from '@/lib/onboarding-rules';

describe('toggleWithLimit', () => {
  it('adiciona, remove e respeita o limite', () => {
    expect(toggleWithLimit(['a'], 'b', 3)).toEqual(['a', 'b']);
    expect(toggleWithLimit(['a', 'b'], 'a', 3)).toEqual(['b']);
    expect(toggleWithLimit(['a', 'b', 'c'], 'd', 3)).toEqual(['a', 'b', 'c']);
  });
});

describe('toggleSlot', () => {
  it('liga e desliga um horário sem duplicar', () => {
    const one = toggleSlot([], { weekday: 5, period: 'noite' });
    expect(one.map(slotKey)).toEqual(['5-noite']);
    expect(toggleSlot(one, { weekday: 5, period: 'noite' })).toEqual([]);
  });
});

describe('basicsComplete (US-05)', () => {
  const ok = {
    displayName: 'Ana',
    photoCount: 1,
    gender: 'mulher' as const,
    seeking: ['homem' as const],
  };
  it('exige nome, 1 foto, gênero e quem quer conhecer', () => {
    expect(basicsComplete(ok)).toBe(true);
    expect(basicsComplete({ ...ok, displayName: '   ' })).toBe(false);
    expect(basicsComplete({ ...ok, photoCount: 0 })).toBe(false);
    expect(basicsComplete({ ...ok, gender: null })).toBe(false);
    expect(basicsComplete({ ...ok, seeking: [] })).toBe(false);
  });
});

describe('foodComplete (US-06)', () => {
  const ok = {
    cuisines: ['a', 'b', 'c'],
    outingStyles: ['boteco'],
    priceRange: 2,
    intent: 'conhecer_pessoas' as const,
  };
  it('exige 3 culinárias, estilo, preço e intenção', () => {
    expect(foodComplete(ok)).toBe(true);
    expect(foodComplete({ ...ok, cuisines: ['a', 'b'] })).toBe(false);
    expect(foodComplete({ ...ok, outingStyles: [] })).toBe(false);
    expect(foodComplete({ ...ok, priceRange: null })).toBe(false);
    expect(foodComplete({ ...ok, intent: null })).toBe(false);
  });
});

describe('describeMissing', () => {
  it('traduz pendências do servidor', () => {
    expect(describeMissing('onboarding incomplete: foto,disponibilidade')).toEqual([
      'pelo menos uma foto',
      'sua disponibilidade',
    ]);
    expect(describeMissing('outro erro')).toEqual([]);
  });
});
