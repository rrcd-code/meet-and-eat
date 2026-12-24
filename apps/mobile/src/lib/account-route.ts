import type { ProfileStatus } from './auth';

/** Grupo de telas liberado para a sessão atual no layout raiz. */
export type AccountRoute = 'auth' | 'blocked' | 'onboarding' | 'ready';

/**
 * Decide o grupo de telas a partir da sessão e do status da conta (QA62-12).
 *
 * Lista positiva: só `pending_onboarding` vai para o onboarding e só `active` chega às tabs. No servidor, as
 * RPCs de conta ativa seguem a mesma ideia, mas as exceções do QA65-1 (RPCs e políticas que ainda aceitam
 * `suspended` e `banned`) só passam a usar lista positiva no M13-C. Mesmo depois dele fica uma exceção:
 * a conta suspensa ou banida ainda revoga o consentimento de `genero_preferencia` e
 * `restricoes_alimentares`, e só desses dois tipos (D-40, D-41). Qualquer outro status —
 * `suspended`, `banned`, `underage`, `deleted` ou um valor que o app ainda não conhece (status novo no enum
 * do banco) — cai em `blocked`, que sempre oferece "Sair". O fallback é
 * `blocked` e não o login porque a sessão existe: o login só é liberado sem sessão, e mandar para ele exigiria
 * encerrar a sessão em silêncio, deixando a pessoa sem explicação e entrando de novo na mesma conta.
 */
export function accountRoute(
  signedIn: boolean,
  status: ProfileStatus | string | null | undefined,
): AccountRoute {
  if (!signedIn) return 'auth';
  if (status === 'active') return 'ready';
  if (status === 'pending_onboarding') return 'onboarding';
  return 'blocked';
}

/** Textos da tela por status; status desconhecido recebe um texto genérico, sem supor o motivo (QA62-12). */
export function blockedText(status: string | undefined): { title: string; body: string } {
  switch (status) {
    case 'underage':
      return {
        title: 'Conta não disponível',
        body: 'O Meet & Eat é exclusivo para maiores de 18 anos.',
      };
    case 'deleted':
      return {
        title: 'Exclusão em andamento',
        body: 'Seus dados já foram removidos do app. Toque em "Concluir exclusão" para apagar também o seu login.',
      };
    case 'suspended':
      return {
        title: 'Conta suspensa',
        body: 'Sua conta está suspensa enquanto analisamos uma denúncia. Fale com o suporte para saber mais.',
      };
    case 'banned':
      return {
        title: 'Conta desativada',
        body: 'Sua conta foi desativada e não pode mais usar o Meet & Eat. Fale com o suporte para saber mais.',
      };
    default:
      return {
        title: 'Conta não disponível',
        body: 'Sua conta não está disponível no momento. Fale com o suporte para saber mais.',
      };
  }
}
