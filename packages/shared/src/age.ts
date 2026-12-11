/** Idade completa em anos numa data de referência (UTC). Usada no app só para feedback; o servidor decide. */
export function ageOn(birthDate: Date, reference: Date = new Date()): number {
  let age = reference.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = reference.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && reference.getUTCDate() < birthDate.getUTCDate())) age -= 1;
  return age;
}

export const MIN_AGE = 18;

export function isAdult(birthDate: Date, reference: Date = new Date()): boolean {
  return ageOn(birthDate, reference) >= MIN_AGE;
}
