import { useState, type FormEvent } from 'react';
import { isValidEmail } from './lib/panel';

interface Props {
  onSendCode: (email: string) => Promise<void>;
  onVerify: (email: string, code: string) => Promise<void>;
}

export function Login({ onSendCode, onVerify }: Props) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (step === 'email') {
        await onSendCode(email);
        setStep('code');
      } else {
        await onVerify(email, code);
      }
    } catch {
      setError(
        step === 'email'
          ? 'Não foi possível enviar o código. Seu acesso precisa ser convidado pelo admin.'
          : 'Código inválido ou expirado.',
      );
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = step === 'email' ? isValidEmail(email) : /^\d{6}$/.test(code);

  return (
    <form className="card" onSubmit={submit}>
      <h1>Meet & Eat · Painel</h1>
      <p>Acesso para restaurantes parceiros e administração.</p>
      {step === 'email' ? (
        <label>
          E-mail
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      ) : (
        <label>
          Código de 6 dígitos
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </label>
      )}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={!canSubmit || busy}>
        {busy ? 'Aguarde…' : step === 'email' ? 'Enviar código' : 'Entrar'}
      </button>
    </form>
  );
}
