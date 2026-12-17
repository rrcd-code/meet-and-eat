// Respostas de erro da Edge Function delete-account (QA20-2). Sem dependências do Deno: testável no Node.
// Corpo sempre JSON `{ error: <código> }`. Contrato com os clientes (painel web e app):
//   400 → recusa de prepare_account_deletion: `underage`, `suspended`, `banned` (pedido pelo suporte — OQ-18)
//         ou `last_admin` (último admin ativo não se autoexclui — D-15);
//   401 → `not_authenticated` (sem Authorization, sessão inválida/expirada ou sem usuário no banco);
//   405 → `method_not_allowed`;
//   500 → `internal` (erro inesperado; todas as etapas são idempotentes e podem ser repetidas).

export type DeleteRefusal = 'underage' | 'suspended' | 'banned' | 'last_admin';
export type DeleteErrorCode = DeleteRefusal | 'not_authenticated' | 'method_not_allowed' | 'internal';

export interface ErrorReply {
  status: 400 | 401 | 405 | 500;
  body: { error: DeleteErrorCode };
}

const REFUSALS: ReadonlySet<string> = new Set<DeleteRefusal>(['underage', 'suspended', 'banned', 'last_admin']);

export const errorReply = (code: DeleteErrorCode): ErrorReply => {
  const status =
    code === 'not_authenticated'
      ? 401
      : code === 'method_not_allowed'
        ? 405
        : code === 'internal'
          ? 500
          : 400;
  return { status, body: { error: code } };
};

/**
 * Traduz o erro do PostgREST ao chamar prepare_account_deletion (`code` = SQLSTATE, `message` = código da recusa).
 * Só as recusas conhecidas (42501 + código) viram 400; 28000 vira 401; qualquer outra coisa é 500 `internal`
 * (nunca repassa a mensagem do banco ao cliente).
 */
export const mapPrepareError = (error: { code?: unknown; message?: unknown } | null | undefined): ErrorReply => {
  const code = typeof error?.code === 'string' ? error.code : '';
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  if (code === '42501' && REFUSALS.has(message)) return errorReply(message as DeleteRefusal);
  if (code === '28000') return errorReply('not_authenticated');
  return errorReply('internal');
};
