import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Login } from './Login';

describe('Login do painel', () => {
  it('envia código e depois verifica', async () => {
    const onSendCode = vi.fn().mockResolvedValue(undefined);
    const onVerify = vi.fn().mockResolvedValue(undefined);
    render(<Login onSendCode={onSendCode} onVerify={onVerify} />);
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: 'Enviar código' });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText('E-mail'), 'op@restaurante.com');
    await user.click(button);
    expect(onSendCode).toHaveBeenCalledWith('op@restaurante.com');
    await user.type(screen.getByLabelText('Código de 6 dígitos'), '12a3456');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(onVerify).toHaveBeenCalledWith('op@restaurante.com', '123456');
  });

  it('tem link para a página pública de exclusão de conta', () => {
    render(<Login onSendCode={vi.fn()} onVerify={vi.fn()} />);
    expect(screen.getByRole('link', { name: 'Excluir minha conta do Meet & Eat' })).toHaveAttribute(
      'href',
      '/excluir-conta',
    );
  });

  async function failWith(err: unknown) {
    const onSendCode = vi.fn().mockRejectedValue(err);
    render(<Login onSendCode={onSendCode} onVerify={vi.fn()} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('E-mail'), 'x@y.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    return screen.findByRole('alert');
  }

  it('explica que o acesso é por convite quando a conta não existe', async () => {
    const alert = await failWith({ name: 'AuthApiError', status: 422, code: 'otp_disabled' });
    expect(alert).toHaveTextContent(/convidado/);
  });

  it('diz que não conectou quando a rede falha (não fala em convite)', async () => {
    const alert = await failWith({ name: 'AuthRetryableFetchError', status: 0 });
    expect(alert).toHaveTextContent(/conectar ao servidor/);
    expect(alert).not.toHaveTextContent(/convidado/);
  });

  it('mensagem genérica para outros erros', async () => {
    const alert = await failWith(new Error('x'));
    expect(alert).toHaveTextContent(/Tente de novo/);
  });
});
