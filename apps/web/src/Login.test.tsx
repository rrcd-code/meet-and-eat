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

  it('explica que o acesso é por convite quando o envio falha', async () => {
    const onSendCode = vi.fn().mockRejectedValue(new Error('x'));
    render(<Login onSendCode={onSendCode} onVerify={vi.fn()} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('E-mail'), 'x@y.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/convidado/);
  });
});
