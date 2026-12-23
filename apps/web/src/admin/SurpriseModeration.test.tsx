import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSurprise } from '../lib/surprise-view';

vi.mock('../lib/surprises', async () =>
  (await import('../panel/surprise-mocks')).surpriseLibMock(),
);

import * as api from '../lib/surprises';
import { SurpriseError } from '../lib/surprise-view';
import { SurpriseModeration } from './SurpriseModeration';

const mocked = vi.mocked(api);

function detail(over: Partial<AdminSurprise> = {}): AdminSurprise {
  return {
    surprise_id: 'sid-adm',
    status: 'aguardando_restaurante',
    type: 'musica',
    menu_item_id: null,
    creator_note: 'Texto suspeito sintético',
    creator_note_hidden: false,
    invitee_limits: ['sem_fotos_ou_video'],
    invitee_note: 'Observação oculta sintética',
    invitee_note_hidden: true,
    decline_reason: null,
    decline_text: null,
    decline_text_hidden: false,
    starts_at: '2026-12-30T20:00:00Z',
    history: [
      {
        from: null,
        to: 'aguardando_convidado',
        actor: 'criador',
        reason: null,
        at: '2026-12-22T10:00:00Z',
      },
    ],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('moderação da surpresa pelo admin (M8C-10)', () => {
  it('mostra conteúdo sem ids de usuário e sem decidir pelo restaurante', async () => {
    mocked.adminGetSurprise.mockResolvedValue({
      ...detail(),
      creator_id: 'c1000000-0000-4000-8000-000000000001',
      invitee_id: 'c1000000-0000-4000-8000-000000000002',
    } as AdminSurprise);
    const { container } = render(<SurpriseModeration surpriseId="sid-adm" />);
    expect(await screen.findByText('Texto suspeito sintético')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Moderação da surpresa' })).toHaveFocus();
    // GK36-3: na tela própria o título é h2 e os subtítulos h3 (padrão)
    expect(
      screen.getByRole('heading', { name: 'Moderação da surpresa', level: 2 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Oculta pela moderação')).toBeInTheDocument();
    expect(container.textContent).not.toContain('c1000000');
    expect(screen.queryByRole('button', { name: /^Aceitar|^Recusar/ })).not.toBeInTheDocument();
    expect(mocked.adminGetSurprise).toHaveBeenCalledWith('sid-adm');
  });

  it('ocultar exige nota e chama a RPC com o campo', async () => {
    mocked.adminGetSurprise.mockResolvedValue(detail());
    mocked.adminModerateNote.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<SurpriseModeration surpriseId="sid-adm" />);
    await user.click(
      await screen.findByRole('button', { name: 'Ocultar observação de quem preparou' }),
    );
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar' }));
    expect(mocked.adminModerateNote).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Nota/), 'Contato disfarçado');
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar' }));
    await waitFor(() =>
      expect(mocked.adminModerateNote).toHaveBeenCalledWith(
        'sid-adm',
        'criador',
        true,
        'Contato disfarçado',
      ),
    );
    expect(await screen.findByText('Observação de quem preparou ocultada.')).toBeInTheDocument();
  });

  it('reexibir (aprovar) aceita nota opcional', async () => {
    mocked.adminGetSurprise.mockResolvedValue(detail());
    mocked.adminModerateNote.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<SurpriseModeration surpriseId="sid-adm" />);
    await user.click(
      await screen.findByRole('button', { name: 'Reexibir observação do convidado' }),
    );
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reexibir' }));
    await waitFor(() =>
      expect(mocked.adminModerateNote).toHaveBeenCalledWith('sid-adm', 'convidado', false, ''),
    );
  });

  it('cancelar com nota obrigatória; erro neutro no diálogo', async () => {
    mocked.adminGetSurprise.mockResolvedValue(detail());
    mocked.adminCancelSurprise.mockRejectedValue(new SurpriseError('surprise_unavailable'));
    const user = userEvent.setup();
    render(<SurpriseModeration surpriseId="sid-adm" />);
    await user.click(await screen.findByRole('button', { name: 'Cancelar surpresa (moderação)' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Nota/), 'Denúncia procedente');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar surpresa' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /não pode mais ser alterada/,
    );
    expect(mocked.adminCancelSurprise).toHaveBeenCalledWith('sid-adm', 'Denúncia procedente');
  });

  it('surpresa encerrada não oferece cancelar', async () => {
    mocked.adminGetSurprise.mockResolvedValue(detail({ status: 'realizada' }));
    render(<SurpriseModeration surpriseId="sid-adm" />);
    await screen.findByText('Texto suspeito sintético');
    expect(screen.queryByRole('button', { name: /Cancelar surpresa/ })).not.toBeInTheDocument();
  });

  it('D-20: tentativa 2 e prato indisponível/excluído aparecem na moderação', async () => {
    mocked.adminGetSurprise.mockResolvedValue(
      detail({
        type: 'comida_especifica',
        attempt: 2,
        menu_item_id: 'i1',
        menu_item_unavailable: true,
      }),
    );
    render(<SurpriseModeration surpriseId="sid-adm" />);
    expect(await screen.findByText(/2ª ideia/)).toBeInTheDocument();
    expect(screen.getByText('item indisponível')).toBeInTheDocument();
  });

  it('D-20: item excluído (sem id) marcado como excluído', async () => {
    mocked.adminGetSurprise.mockResolvedValue(
      detail({ type: 'comida_especifica', menu_item_id: null, menu_item_unavailable: true }),
    );
    render(<SurpriseModeration surpriseId="sid-adm" />);
    expect(await screen.findByText('item excluído')).toBeInTheDocument();
    expect(screen.queryByText(/2ª ideia/)).toBeNull();
  });
});
