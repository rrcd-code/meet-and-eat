import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DeleteAccountPage } from './DeleteAccountPage';
import type { DeletionApi } from './lib/account-deletion';

function makeApi(overrides: Partial<DeletionApi> = {}): DeletionApi {
  return {
    sendCode: vi.fn().mockResolvedValue('sent'),
    verifyCode: vi.fn().mockResolvedValue(undefined),
    checkAccount: vi.fn().mockResolvedValue({ kind: 'ok', role: 'user' }),
    deleteAccount: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

async function toCode(api: DeletionApi) {
  const user = userEvent.setup();
  render(<DeleteAccountPage api={api} />);
  await user.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.com');
  await user.click(screen.getByRole('button', { name: 'Enviar código' }));
  return user;
}

async function toConfirm(api: DeletionApi) {
  const user = await toCode(api);
  await user.type(await screen.findByLabelText('Código de 6 dígitos'), '123456');
  await user.click(screen.getByRole('button', { name: 'Confirmar código' }));
  await screen.findByRole('heading', { name: '3. Confirme a exclusão' });
  return user;
}

async function openAndConfirm(api: DeletionApi) {
  const user = await toConfirm(api);
  await user.type(screen.getByLabelText('Digite EXCLUIR para confirmar'), 'EXCLUIR');
  await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
  await user.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
  return user;
}

describe('Página pública de exclusão de conta (US-34)', () => {
  it('explica o que é apagado e o que fica guardado', () => {
    render(<DeleteAccountPage api={makeApi()} />);
    expect(screen.getByRole('heading', { level: 1, name: /Excluir conta/ })).toBeInTheDocument();
    expect(screen.getByText(/somem também para a outra pessoa/)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Fica guardado por tempo limitado' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/90 dias/)).toBeInTheDocument();
  });

  it('mostra mensagem neutra após pedir o código (não revela se a conta existe)', async () => {
    const api = makeApi();
    await toCode(api);
    expect(api.sendCode).toHaveBeenCalledWith('pessoa@exemplo.com');
    expect(await screen.findByText(/Se existir uma conta com este e-mail/)).toBeInTheDocument();
    expect(screen.getByLabelText('Código de 6 dígitos')).toBeInTheDocument();
  });

  it('falha de rede no envio fica na etapa do e-mail com aviso de conexão', async () => {
    await toCode(makeApi({ sendCode: vi.fn().mockResolvedValue('network') }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/conectar ao servidor/);
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
  });

  it('código errado mostra erro e não avança', async () => {
    const api = makeApi({ verifyCode: vi.fn().mockRejectedValue(new Error('invalid')) });
    const user = await toCode(api);
    await user.type(await screen.findByLabelText('Código de 6 dígitos'), '000000');
    await user.click(screen.getByRole('button', { name: 'Confirmar código' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Código inválido ou expirado/);
    expect(api.verifyCode).toHaveBeenCalledWith('pessoa@exemplo.com', '000000');
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it('exige digitar EXCLUIR e confirmar no diálogo antes de excluir', async () => {
    const api = makeApi();
    const user = await toConfirm(api);
    const open = screen.getByRole('button', { name: 'Excluir minha conta' });
    expect(open).toBeDisabled();
    await user.type(screen.getByLabelText('Digite EXCLUIR para confirmar'), 'excluir');
    expect(open).toBeEnabled();
    await user.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Excluir conta definitivamente?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(api.deleteAccount).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(open).toHaveFocus();
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it('exclui uma vez só (duplo envio), sai da conta e mostra a confirmação', async () => {
    let resolve!: () => void;
    const api = makeApi({
      deleteAccount: vi.fn(() => new Promise<void>((r) => (resolve = r))),
    });
    const user = await openAndConfirm(api);
    // segundo envio enquanto o primeiro está pendente (Enter no formulário do diálogo)
    const dialog = screen.getByRole('dialog');
    dialog.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await user.keyboard('{Enter}');
    expect(api.deleteAccount).toHaveBeenCalledTimes(1);
    expect(api.signOut).not.toHaveBeenCalled();
    resolve();
    expect(await screen.findByRole('heading', { name: 'Conta excluída' })).toBeInTheDocument();
    expect(api.signOut).toHaveBeenCalledTimes(1);
    expect(api.deleteAccount).toHaveBeenCalledTimes(1);
  });

  it('conta menor/suspensa/banida vai para o suporte sem chamar a exclusão', async () => {
    const api = makeApi({ checkAccount: vi.fn().mockResolvedValue({ kind: 'support_only' }) });
    const user = await toCode(api);
    await user.type(await screen.findByLabelText('Código de 6 dígitos'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmar código' }));
    expect(await screen.findByRole('heading', { name: 'Fale com o suporte' })).toBeInTheDocument();
    expect(api.deleteAccount).not.toHaveBeenCalled();
    expect(api.signOut).toHaveBeenCalled();
  });

  it('recusa do servidor (400) mostra a mensagem do suporte e sai da conta', async () => {
    const api = makeApi({
      deleteAccount: vi
        .fn()
        .mockRejectedValue({ name: 'FunctionsHttpError', context: { status: 400 } }),
    });
    await openAndConfirm(api);
    expect(await screen.findByRole('heading', { name: 'Fale com o suporte' })).toBeInTheDocument();
    expect(api.signOut).toHaveBeenCalled();
  });

  it('sessão expirada (401) volta para o e-mail pedindo novo código', async () => {
    const api = makeApi({
      deleteAccount: vi
        .fn()
        .mockRejectedValue({ name: 'FunctionsHttpError', context: { status: 401 } }),
    });
    await openAndConfirm(api);
    expect(await screen.findByRole('alert')).toHaveTextContent(/sessão expirou/);
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
  });

  it.each([
    [{ name: 'FunctionsFetchError' }, /conectar ao servidor/],
    [{ name: 'FunctionsHttpError', context: { status: 500 } }, /não terminou/],
  ])('erro %o fica no diálogo e permite tentar de novo', async (err, text) => {
    const deleteAccount = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce(undefined);
    const api = makeApi({ deleteAccount });
    const user = await openAndConfirm(api);
    const dialog = await screen.findByRole('dialog');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(dialog).toBeInTheDocument();
    expect(api.signOut).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    expect(await screen.findByRole('heading', { name: 'Conta excluída' })).toBeInTheDocument();
    expect(deleteAccount).toHaveBeenCalledTimes(2);
  });

  it('conta de restaurante recebe aviso de que perde o acesso ao painel', async () => {
    await toConfirm(
      makeApi({
        checkAccount: vi.fn().mockResolvedValue({ kind: 'ok', role: 'restaurant_operator' }),
      }),
    );
    expect(screen.getByRole('note')).toHaveTextContent(/painel do restaurante/);
  });

  it('cancelar sai da conta sem excluir', async () => {
    const api = makeApi();
    const user = await toConfirm(api);
    await user.click(screen.getByRole('button', { name: 'Cancelar e sair' }));
    await waitFor(() => expect(api.signOut).toHaveBeenCalled());
    expect(await screen.findByText(/Nada foi excluído/)).toBeInTheDocument();
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });
});
