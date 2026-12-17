import { useId, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from './components/Dialog';
import { classifyDeleteError, type DeleteFailure, type DeletionApi } from './lib/account-deletion';
import { isValidEmail } from './lib/panel';

/** Palavra que a pessoa digita para liberar o botão de exclusão. */
export const CONFIRM_WORD = 'EXCLUIR';

const NEUTRAL_SENT =
  'Se existir uma conta com este e-mail, enviamos um código de 6 dígitos. Ele pode levar alguns minutos para chegar; confira também o spam.';

const SEND_ERRORS = {
  network: 'Não foi possível conectar ao servidor. Verifique sua internet e tente de novo.',
  other: 'Não foi possível enviar o código agora. Tente de novo em instantes.',
} as const;

const DELETE_ERRORS: Record<Exclude<DeleteFailure, 'support_only' | 'session'>, string> = {
  network:
    'Não foi possível conectar ao servidor. Verifique sua internet e tente de novo. Repetir o pedido é seguro.',
  retry:
    'A exclusão não terminou. Tente de novo; repetir o pedido é seguro. Se o erro continuar, fale com o suporte do Meet & Eat.',
};

type Step = 'email' | 'code' | 'confirm' | 'support' | 'done';
type Role = 'user' | 'restaurant_operator' | 'admin' | 'unknown';

interface Props {
  api: DeletionApi;
}

export function DeleteAccountPage({ api }: Props) {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [typed, setTyped] = useState('');
  const [role, setRole] = useState<Role>('unknown');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  // Trava contra duplo envio (clique duplo / Enter repetido) antes do re-render
  const deleting = useRef(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const confirmId = useId();

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    const result = await api.sendCode(email);
    setBusy(false);
    if (result === 'sent') {
      setNotice(NEUTRAL_SENT);
      setCode('');
      setStep('code');
    } else {
      setError(SEND_ERRORS[result]);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await api.verifyCode(email, code);
    } catch {
      setBusy(false);
      setError('Código inválido ou expirado. Confira o código ou peça um novo.');
      return;
    }
    const check = await api.checkAccount().catch(() => ({ kind: 'ok', role: 'unknown' }) as const);
    setBusy(false);
    setNotice(null);
    if (check.kind === 'support_only') {
      await api.signOut();
      setStep('support');
      return;
    }
    setRole(check.role);
    setStep('confirm');
  }

  async function confirmDeletion() {
    if (deleting.current) return;
    deleting.current = true;
    setBusy(true);
    setDialogError(null);
    try {
      await api.deleteAccount();
    } catch (err) {
      const kind = classifyDeleteError(err);
      deleting.current = false;
      setBusy(false);
      if (kind === 'support_only') {
        setDialogOpen(false);
        await api.signOut();
        setStep('support');
      } else if (kind === 'session') {
        setDialogOpen(false);
        await api.signOut();
        setCode('');
        setTyped('');
        setStep('email');
        setError('Sua sessão expirou. Peça um novo código para continuar.');
      } else {
        setDialogError(DELETE_ERRORS[kind]);
      }
      return;
    }
    await api.signOut();
    setDialogOpen(false);
    setBusy(false);
    setStep('done');
  }

  async function cancel() {
    await api.signOut();
    setStep('email');
    setCode('');
    setTyped('');
    setError(null);
    setNotice('Pedido cancelado. Nada foi excluído.');
  }

  const content = (() => {
    switch (step) {
      case 'email':
        return (
          <form className="stack" onSubmit={sendCode} noValidate>
            <h2>1. Confirme seu e-mail</h2>
            <p className="muted">
              Use o e-mail com que você entra no app. Vamos enviar um código para confirmar que a
              conta é sua.
            </p>
            <label>
              E-mail
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button type="submit" disabled={!isValidEmail(email) || busy}>
              {busy ? 'Aguarde…' : 'Enviar código'}
            </button>
          </form>
        );
      case 'code':
        return (
          <form className="stack" onSubmit={verify}>
            <h2>2. Digite o código</h2>
            <label>
              Código de 6 dígitos
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
            <button type="submit" disabled={!/^\d{6}$/.test(code) || busy}>
              {busy ? 'Aguarde…' : 'Confirmar código'}
            </button>
            <div className="actions">
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => void sendCode()}
              >
                Reenviar código
              </button>
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => {
                  setStep('email');
                  setNotice(null);
                  setError(null);
                }}
              >
                Usar outro e-mail
              </button>
            </div>
          </form>
        );
      case 'confirm':
        return (
          <div className="stack">
            <h2>3. Confirme a exclusão</h2>
            {role === 'restaurant_operator' || role === 'admin' ? (
              <p className="notice warning-box" role="note">
                {role === 'admin'
                  ? 'Esta é uma conta de administração da plataforma. Ao excluí-la, você perde o acesso à área admin do painel.'
                  : 'Esta conta é de um restaurante parceiro. Ao excluí-la, você perde o acesso ao painel do restaurante.'}
              </p>
            ) : null}
            <p>
              A exclusão é <strong>permanente</strong> e não pode ser desfeita. Para continuar,
              digite <strong>{CONFIRM_WORD}</strong> no campo abaixo.
            </p>
            <label htmlFor={confirmId}>Digite {CONFIRM_WORD} para confirmar</label>
            <input
              id={confirmId}
              autoComplete="off"
              autoCapitalize="characters"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            <button
              ref={openButton}
              type="button"
              className="danger"
              disabled={typed.trim().toUpperCase() !== CONFIRM_WORD}
              onClick={() => {
                setDialogError(null);
                setDialogOpen(true);
              }}
            >
              Excluir minha conta
            </button>
            <button type="button" className="secondary" onClick={() => void cancel()}>
              Cancelar e sair
            </button>
          </div>
        );
      case 'support':
        return (
          <div className="stack" role="status">
            <h2>Fale com o suporte</h2>
            <p>
              Não é possível excluir esta conta por esta página. Pedidos de contas em análise,
              suspensas ou com restrição de idade são atendidos pelo suporte do Meet &amp; Eat.
            </p>
            <p className="muted">Você saiu da conta neste navegador. Nada foi excluído.</p>
          </div>
        );
      case 'done':
        return (
          <div className="stack" role="status">
            <h2>Conta excluída</h2>
            <p className="success">Sua conta do Meet &amp; Eat foi excluída.</p>
            <p className="muted">
              Você saiu da conta neste navegador. Se o app ainda estiver aberto no seu celular, ele
              vai pedir login de novo. Pode fechar esta página.
            </p>
          </div>
        );
    }
  })();

  return (
    <main className="public-page">
      <article className="card wide">
        <h1>Excluir conta do Meet &amp; Eat</h1>
        {step === 'email' || step === 'code' || step === 'confirm' ? <WhatHappens /> : null}
        {notice ? (
          <p className="muted" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        {content}
      </article>
      {dialogOpen ? (
        <ConfirmDialog
          title="Excluir conta definitivamente?"
          confirmLabel="Excluir definitivamente"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p>Seu perfil, matches e conversas serão apagados agora. Não dá para desfazer.</p>
          }
          onCancel={() => {
            setDialogOpen(false);
            openButton.current?.focus();
          }}
          onConfirm={() => void confirmDeletion()}
        />
      ) : null}
    </main>
  );
}

/** O que é apagado e o que fica guardado — só o que o banco realmente faz (US-04, D-08, OQ-16/17). */
function WhatHappens() {
  return (
    <section className="stack" aria-labelledby="what-happens">
      <h2 id="what-happens">O que acontece quando você exclui a conta</h2>
      <h3>É apagado</h3>
      <ul>
        <li>
          Seu perfil: nome, bio, fotos, gênero e interesse, bairro e localização aproximada,
          preferências gastronômicas, restrições alimentares, disponibilidade e restaurantes
          favoritos.
        </li>
        <li>
          Seus matches e conversas. Eles somem também para a outra pessoa, e as mensagens que você
          enviou são apagadas.
        </li>
        <li>Seu acesso (login por e-mail). Seus consentimentos são revogados.</li>
        <li>
          Reservas pendentes ou confirmadas são canceladas, e o restaurante deixa de ver seu
          primeiro nome (aparece só “Cliente”).
        </li>
      </ul>
      <h3>Fica guardado por tempo limitado</h3>
      <ul>
        <li>
          Uma cópia das conversas, acessível só à administração, para segurança e apuração de
          denúncias. Prazo proposto: 90 dias (em revisão jurídica).
        </li>
        <li>
          Denúncias já registradas e as mensagens anexadas a elas como evidência, sem ligação com o
          seu cadastro. Prazo em definição com o jurídico.
        </li>
        <li>O registro das reservas no restaurante, sem o seu nome. Prazo proposto: 12 meses.</li>
        <li>
          Estatísticas de uso com identificador pseudônimo (sem nome nem e-mail). Prazo proposto: 13
          meses.
        </li>
        <li>Um registro interno de que a exclusão foi pedida e quando.</li>
      </ul>
      <p className="muted">
        Contas em análise, suspensas ou com restrição de idade não podem ser excluídas por aqui: o
        pedido é feito pelo suporte do Meet &amp; Eat.
      </p>
    </section>
  );
}
