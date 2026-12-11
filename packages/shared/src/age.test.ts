import { describe, expect, it } from 'vitest';
import { ageOn, isAdult } from './age';

describe('ageOn / isAdult', () => {
  const ref = new Date(Date.UTC(2026, 11, 11));
  it('faz 18 exatamente no aniversário', () => {
    expect(isAdult(new Date(Date.UTC(2008, 11, 11)), ref)).toBe(true);
    expect(isAdult(new Date(Date.UTC(2008, 11, 12)), ref)).toBe(false);
  });
  it('trata 29 de fevereiro', () => {
    expect(ageOn(new Date(Date.UTC(2008, 1, 29)), new Date(Date.UTC(2026, 1, 28)))).toBe(17);
    expect(ageOn(new Date(Date.UTC(2008, 1, 29)), new Date(Date.UTC(2026, 2, 1)))).toBe(18);
  });
});
