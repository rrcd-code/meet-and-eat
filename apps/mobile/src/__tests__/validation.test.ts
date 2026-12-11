import { checkBirthDate, isValidEmail, isValidOtp, parseBirthDate } from '@/lib/validation';

describe('validação de login', () => {
  it('aceita e-mail válido e normaliza espaços/maiúsculas', () => {
    expect(isValidEmail('  Ana@Exemplo.com ')).toBe(true);
  });
  it.each(['', 'ana', 'ana@', 'ana@x', 'a b@x.com'])('recusa e-mail inválido: %s', (email) => {
    expect(isValidEmail(email)).toBe(false);
  });
  it('aceita só códigos de 6 dígitos', () => {
    expect(isValidOtp('123456')).toBe(true);
    expect(isValidOtp('12345')).toBe(false);
    expect(isValidOtp('12a456')).toBe(false);
  });
});

describe('data de nascimento (US-02)', () => {
  const today = new Date(Date.UTC(2026, 11, 11));
  it('rejeita datas inexistentes', () => {
    expect(parseBirthDate('31/02/2000')).toBeNull();
    expect(parseBirthDate('2000-01-01')).toBeNull();
  });
  it('rejeita data futura', () => {
    expect(checkBirthDate('01/01/2030', today)).toEqual({ ok: false, reason: 'futuro' });
  });
  it('identifica menor de 18', () => {
    expect(checkBirthDate('12/12/2008', today)).toEqual({ ok: false, reason: 'menor' });
  });
  it('aceita quem faz 18 hoje e devolve ISO', () => {
    expect(checkBirthDate('11/12/2008', today)).toEqual({ ok: true, iso: '2008-12-11' });
  });
});
