import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/admin', async () => (await import('./test-mocks')).adminLibMock());

import * as api from '../lib/admin';
import { PhotosTab } from './PhotosTab';

const mocked = vi.mocked(api);
const USER = '22222222-2222-4222-8222-222222222222';
const photo = (n: number) => ({
  photo_id: `p${n}`,
  storage_path: `${USER}/${n}.jpg`,
  position: n,
  created_at: '2026-12-01T10:00:00Z',
  url: `https://storage.local/assinada/${n}`,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocked.listProfilePhotos.mockResolvedValue([photo(0), photo(1)]);
  mocked.removePhoto.mockResolvedValue(true);
});

describe('Moderação de fotos', () => {
  it('abre direto pelo id vindo da denúncia e mostra as fotos assinadas', async () => {
    render(<PhotosTab initialUserId={USER} />);
    const img = await screen.findByRole('img', { name: 'Foto 1 do perfil' });
    expect(img).toHaveAttribute('src', 'https://storage.local/assinada/0');
    expect(mocked.listProfilePhotos).toHaveBeenCalledWith(USER);
    expect(screen.queryByText(/2222/)).toBeNull(); // caminho do storage não aparece em texto
  });

  it('busca exige um identificador válido', async () => {
    const user = userEvent.setup();
    render(<PhotosTab initialUserId={null} />);
    await user.type(screen.getByLabelText('Conta (identificador)'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Buscar fotos' }));
    expect(screen.getByText(/Identificador inválido/)).toBeInTheDocument();
    expect(mocked.listProfilePhotos).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText('Conta (identificador)'));
    await user.type(screen.getByLabelText('Conta (identificador)'), USER);
    await user.click(screen.getByRole('button', { name: 'Buscar fotos' }));
    await waitFor(() => expect(mocked.listProfilePhotos).toHaveBeenCalledWith(USER));
  });

  it('remover exige motivo e chama removePhoto com a foto certa', async () => {
    const user = userEvent.setup();
    render(<PhotosTab initialUserId={USER} />);
    await user.click(await screen.findByRole('button', { name: 'Remover foto 2' }));
    const dialog = screen.getByRole('dialog', { name: 'Remover foto 2' });
    await user.click(within(dialog).getByRole('button', { name: 'Remover foto' }));
    expect(mocked.removePhoto).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox'), 'Foto de outra pessoa');
    await user.click(within(dialog).getByRole('button', { name: 'Remover foto' }));
    await waitFor(() =>
      expect(mocked.removePhoto).toHaveBeenCalledWith(
        expect.objectContaining({ photo_id: 'p1', storage_path: `${USER}/1.jpg` }),
        'Foto de outra pessoa',
      ),
    );
    expect(await screen.findByText('Foto removida.')).toBeInTheDocument();
  });

  it('avisa quando é a última foto e quando o arquivo não foi apagado', async () => {
    mocked.listProfilePhotos.mockResolvedValue([photo(0)]);
    mocked.removePhoto.mockResolvedValue(false);
    const user = userEvent.setup();
    render(<PhotosTab initialUserId={USER} />);
    await user.click(await screen.findByRole('button', { name: 'Remover foto 1' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/última foto/);
    await user.type(within(dialog).getByRole('textbox'), 'motivo');
    await user.click(within(dialog).getByRole('button', { name: 'Remover foto' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/sai da descoberta/);
    expect(alert).toHaveTextContent(/não pôde ser apagado/);
  });
});
