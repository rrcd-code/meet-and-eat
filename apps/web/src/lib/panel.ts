export type PlatformRole = 'user' | 'restaurant_operator' | 'admin';
export type PanelArea = 'restaurante' | 'admin' | 'restrito';

/** Decide a área do painel pelo papel. A autorização real é feita pela RLS no banco. */
export function panelAreaFor(role: PlatformRole | null, status: string | null): PanelArea {
  if (status !== 'active') return 'restrito';
  if (role === 'admin') return 'admin';
  if (role === 'restaurant_operator') return 'restaurante';
  return 'restrito';
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
