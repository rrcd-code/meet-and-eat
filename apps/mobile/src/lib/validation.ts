import { isAdult } from '@meet-and-eat/shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(normalizeEmail(value));
}

export function isValidOtp(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

/** Converte "dd/mm/aaaa" em Date UTC; retorna null se a data não existir. */
export function parseBirthDate(value: string): Date | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    year < 1900
  ) {
    return null;
  }
  return date;
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export type BirthDateCheck =
  { ok: true; iso: string } | { ok: false; reason: 'formato' | 'futuro' | 'menor' };

/** Validação no app só para feedback rápido; o servidor (set_birth_date) é quem decide. */
export function checkBirthDate(value: string, today: Date = new Date()): BirthDateCheck {
  const date = parseBirthDate(value);
  if (!date) return { ok: false, reason: 'formato' };
  if (date.getTime() > today.getTime()) return { ok: false, reason: 'futuro' };
  if (!isAdult(date, today)) return { ok: false, reason: 'menor' };
  return { ok: true, iso: toIsoDate(date) };
}
