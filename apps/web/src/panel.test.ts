import { describe, expect, it } from 'vitest';
import { isValidEmail, panelAreaFor } from './lib/panel';

describe('panelAreaFor', () => {
  it('libera área de restaurante só para operador ativo', () => {
    expect(panelAreaFor('restaurant_operator', 'active')).toBe('restaurante');
    expect(panelAreaFor('restaurant_operator', 'suspended')).toBe('restrito');
  });
  it('libera admin ativo', () => {
    expect(panelAreaFor('admin', 'active')).toBe('admin');
  });
  it('bloqueia usuário comum e papel desconhecido', () => {
    expect(panelAreaFor('user', 'active')).toBe('restrito');
    expect(panelAreaFor(null, null)).toBe('restrito');
  });
  it('valida e-mail', () => {
    expect(isValidEmail('op@restaurante.com')).toBe(true);
    expect(isValidEmail('op@')).toBe(false);
  });
});
