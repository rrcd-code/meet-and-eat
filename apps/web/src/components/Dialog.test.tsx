import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './Dialog';

function dialog(busy: boolean, onCancel = vi.fn()) {
  return (
    <ConfirmDialog
      title="Confirmar teste"
      confirmLabel="Confirmar"
      busy={busy}
      error={busy ? null : 'Erro fictício'}
      onCancel={onCancel}
      onConfirm={() => {}}
    />
  );
}

describe('Dialog — foco depois do envio (CI-46)', () => {
  it('quando o envio termina com o foco fora (botão desabilitado), o foco volta ao diálogo', () => {
    const { rerender } = render(dialog(true));
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.body).toHaveFocus();
    rerender(dialog(false));
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });

  it('Esc fecha mesmo com o foco fora do diálogo, mas não durante o envio', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const { rerender } = render(dialog(true, onCancel));
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
    rerender(dialog(false, onCancel));
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('Esc com o foco dentro chama onCancel uma vez só (sem duplicar com o listener do documento)', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(dialog(false, onCancel));
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
