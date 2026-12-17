// Chamadas reais ao Supabase da página de exclusão de conta (US-34). Nunca registrar o e-mail em log.
import { checkAccount, classifyDeletionSend, type DeletionApi } from './account-deletion';
import { supabase } from './supabase';

const normalize = (email: string) => email.trim().toLowerCase();

export const deletionApi: DeletionApi = {
  async sendCode(email) {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalize(email),
        // Nunca cria conta: só quem já tem cadastro recebe o código.
        options: { shouldCreateUser: false },
      });
      return classifyDeletionSend(error);
    } catch (err) {
      return classifyDeletionSend(err);
    }
  },
  async verifyCode(email, code) {
    const { error } = await supabase.auth.verifyOtp({
      email: normalize(email),
      token: code,
      type: 'email',
    });
    if (error) throw error;
  },
  async checkAccount() {
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return checkAccount(null);
    const { data } = await supabase
      .from('profiles')
      .select('platform_role, status')
      .eq('id', userId)
      .maybeSingle();
    // Falha na leitura não bloqueia: o servidor aplica as mesmas regras na exclusão.
    return checkAccount(data);
  },
  async deleteAccount() {
    const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
    if (error) throw error;
  },
  async signOut() {
    try {
      // local: a conta pode já não existir no Auth; basta limpar a sessão deste navegador
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // conta já removida do Auth: a sessão local some do mesmo jeito
    }
  },
};
