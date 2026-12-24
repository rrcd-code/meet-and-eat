import { supabase } from './supabase';
import { normalizeEmail } from './validation';

// Espelha o enum public.profile_status; `banned` vem de 20261212000000_admin_trust.sql (QA62-12).
export type ProfileStatus =
  'pending_onboarding' | 'active' | 'suspended' | 'banned' | 'underage' | 'deleted';

export async function sendLoginCode(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: normalizeEmail(email),
    options: { shouldCreateUser: true },
  });
  if (error) throw error;
}

export async function verifyLoginCode(email: string, token: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email: normalizeEmail(email),
    token: token.trim(),
    type: 'email',
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export interface AccountState {
  status: ProfileStatus;
  hasBirthDate: boolean;
}

export async function loadAccountState(userId: string): Promise<AccountState> {
  const [profile, priv] = await Promise.all([
    supabase.from('profiles').select('status').eq('id', userId).single(),
    supabase.from('profile_private').select('birth_date').eq('profile_id', userId).single(),
  ]);
  if (profile.error) throw profile.error;
  if (priv.error) throw priv.error;
  return {
    status: profile.data.status as ProfileStatus,
    hasBirthDate: priv.data.birth_date !== null,
  };
}

/** Abrir o app conta como atividade (BR-05). Rejeita se o servidor recusar. */
export async function touchActivity(): Promise<void> {
  const { error } = await supabase.rpc('touch_activity');
  if (error) throw error;
}

/**
 * Versão não bloqueante (GK-8): nunca rejeita, mas em desenvolvimento registra
 * a falha — só o código do erro, sem id de usuário ou outro dado pessoal.
 */
export async function touchActivitySafely(): Promise<void> {
  try {
    await touchActivity();
  } catch (e) {
    if (__DEV__) {
      const code = (e as { code?: unknown } | null)?.code;
      console.warn(`[touch_activity] falhou (${typeof code === 'string' ? code : 'sem código'})`);
    }
  }
}

export async function submitBirthDate(isoDate: string): Promise<ProfileStatus> {
  const { data, error } = await supabase.rpc('set_birth_date', { p_birth_date: isoDate });
  if (error) throw error;
  return data as ProfileStatus;
}
