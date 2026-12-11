import { supabase } from './supabase';
import type { PlatformRole } from './panel';

export async function sendCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    // Painel não cria contas: operadores e admins são convidados (US-31).
    options: { shouldCreateUser: false },
  });
  if (error) throw error;
}

export async function verifyCode(email: string, token: string) {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token,
    type: 'email',
  });
  if (error) throw error;
}

export async function loadRole(userId: string): Promise<{ role: PlatformRole; status: string }> {
  const { data, error } = await supabase
    .from('profiles')
    .select('platform_role, status')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return { role: data.platform_role as PlatformRole, status: data.status as string };
}

export async function signOut() {
  await supabase.auth.signOut();
}
