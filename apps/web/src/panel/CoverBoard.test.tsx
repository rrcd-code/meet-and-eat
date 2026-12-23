import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelRole } from '../lib/menu-view';

vi.mock('../lib/cover', async () => ({
  ...(await vi.importActual<typeof import('../lib/cover-view')>('../lib/cover-view')),
  uploadCover: vi.fn(),
  removeCover: vi.fn(),
  hideCover: vi.fn(),
  unhideCover: vi.fn(),
  signedCoverUrl: vi.fn(),
}));

import * as api from '../lib/cover';
import { COVER_URL_REFRESH_MS, CoverError } from '../lib/cover-view';
import { CoverBoard } from './CoverBoard';

const mocked = vi.mocked(api);

// dados sintéticos (regra 9): sem fotos reais, só bytes zerados
const R = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001';
const PATH = `${R}/cccccccc-cccc-4ccc-8ccc-cccccccc0003.jpg`;
const fakeFile = (type: string, size: number) =>
  new File([new Uint8Array(size)], 'capa-sintetica', { type });

let signCount = 0;
beforeEach(() => {
  vi.clearAllMocks();
  signCount = 0;
  mocked.signedCoverUrl.mockImplementation(async (p: string) => {
    signCount += 1;
    return `https://example.test/${p}?token=${signCount}`;
  });
  mocked.uploadCover.mockResolvedValue(true);
  mocked.removeCover.mockResolvedValue(true);
  mocked.hideCover.mockResolvedValue(true);
  mocked.unhideCover.mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => 'blob:preview-sintetico');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => vi.useRealTimers());

function setup(
  role: PanelRole,
  over: Partial<{ coverPath: string | null; hidden: boolean; reason: string | null }> = {},
) {
  const onChanged = vi.fn();
  const user = userEvent.setup();
  const utils = render(
    <CoverBoard
      restaurantId={R}
      restaurantName="Bistrô Fictício"
      role={role}
      coverPath={'coverPath' in over ? (over.coverPath ?? null) : PATH}
      coverHidden={over.hidden ?? false}
      coverHiddenReason={over.reason ?? null}
      onChanged={onChanged}
    />,
  );
  return { user, onChanged, ...utils };
}

describe('Capa do restaurante (M10-C)', () => {
  it('mostra a capa por URL assinada curta, com texto alternativo', async () => {
    setup('dono');
    const img = await screen.findByRole('img', { name: 'Capa de Bistrô Fictício' });
    expect(img).toHaveAttribute('src', `https://example.test/${PATH}?token=1`);
    expect(mocked.signedCoverUrl).toHaveBeenCalledWith(PATH);
  });

  it('renova a URL assinada (60 s) a cada 45 s, antes de vencer, e ao voltar para a aba', async () => {
    expect(COVER_URL_REFRESH_MS).toBe(45_000);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    setup('dono');
    await screen.findByRole('img');
    act(() => vi.advanceTimersByTime(COVER_URL_REFRESH_MS - 1));
    expect(screen.getByRole('img')).toHaveAttribute('src', expect.stringContaining('token=1'));
    act(() => vi.advanceTimersByTime(1));
    await waitFor(() =>
      expect(screen.getByRole('img')).toHaveAttribute('src', expect.stringContaining('token=2')),
    );
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() =>
      expect(screen.getByRole('img')).toHaveAttribute('src', expect.stringContaining('token=3')),
    );
  });

  it('imagem que falha (URL vencida) pede nova URL', async () => {
    setup('dono');
    const img = await screen.findByRole('img');
    fireEvent.error(img);
    expect(await screen.findByRole('img')).toHaveAttribute(
      'src',
      expect.stringContaining('token=2'),
    );
  });

  it('QA #48 P3-1: imagem quebrada e renovação falhando mostram alerta com "Tentar novamente"', async () => {
    const { user } = setup('dono');
    const img = await screen.findByRole('img', { name: 'Capa de Bistrô Fictício' });
    mocked.signedCoverUrl.mockRejectedValueOnce(new CoverError('cover_url_failed'));
    fireEvent.error(img);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar a capa agora.',
    );
    expect(screen.queryByRole('img', { name: 'Capa de Bistrô Fictício' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('img', { name: 'Capa de Bistrô Fictício' })).toHaveAttribute(
      'src',
      // o contador só conta assinaturas que deram certo: a falha não gerou token
      expect.stringContaining('token=2'),
    );
    expect(mocked.signedCoverUrl).toHaveBeenCalledTimes(3);
  });

  it('a mesma URL quebrando de novo mostra o alerta em vez de ficar com a imagem quebrada', async () => {
    mocked.signedCoverUrl.mockResolvedValue('https://example.test/fixa');
    setup('dono');
    fireEvent.error(await screen.findByRole('img'));
    fireEvent.error(await screen.findByRole('img'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a capa');
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
    expect(mocked.signedCoverUrl).toHaveBeenCalledTimes(2);
  });

  it('GK48-1: URL nova a cada assinatura — uma nova tentativa só por caminho e para de renovar', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { user } = setup('dono');
    fireEvent.error(await screen.findByRole('img'));
    const second = await screen.findByRole('img');
    expect(second).toHaveAttribute('src', expect.stringContaining('token=2')); // URL diferente
    fireEvent.error(second);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a capa');
    expect(mocked.signedCoverUrl).toHaveBeenCalledTimes(2);
    // desistiu: a renovação de 45 s e a volta à aba não reabrem a imagem quebrada nem assinam de novo
    act(() => vi.advanceTimersByTime(COVER_URL_REFRESH_MS * 3));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {});
    expect(mocked.signedCoverUrl).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('img')).toBeNull();
    // "Tentar novamente" zera a trava: assina de novo e mostra a imagem
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('img')).toHaveAttribute(
      'src',
      expect.stringContaining('token=3'),
    );
    expect(mocked.signedCoverUrl).toHaveBeenCalledTimes(3);
  });

  it('erro de envio fica fora da região aria-live (sem região aninhada)', async () => {
    mocked.uploadCover.mockRejectedValueOnce(new CoverError('cover_hidden'));
    const { user } = setup('dono', { coverPath: null });
    await user.upload(screen.getByLabelText('Escolher uma capa'), fakeFile('image/png', 4096));
    await user.click(screen.getByRole('button', { name: 'Salvar capa' }));
    const alert = await screen.findByRole('alert');
    expect(alert.closest('[aria-live]')).toBeNull();
  });

  it('falha ao assinar: mensagem neutra e "Tentar novamente"', async () => {
    mocked.signedCoverUrl.mockRejectedValueOnce(new CoverError('cover_url_failed'));
    const { user } = setup('gerente');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar a capa agora.',
    );
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
  });

  it('dono envia capa: pré-visualização, salvar, aviso e foco no título', async () => {
    const { user, onChanged } = setup('dono', { coverPath: null });
    expect(screen.getByText('Este restaurante ainda não tem capa.')).toBeInTheDocument();
    const input = screen.getByLabelText('Escolher uma capa');
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    const file = fakeFile('image/png', 4096);
    await user.upload(input, file);
    expect(screen.getByRole('img', { name: 'Pré-visualização da nova capa' })).toHaveAttribute(
      'src',
      'blob:preview-sintetico',
    );
    await user.click(screen.getByRole('button', { name: 'Salvar capa' }));
    expect(mocked.uploadCover).toHaveBeenCalledWith(R, file);
    expect(await screen.findByText('Capa salva.')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Capa do restaurante' })).toHaveFocus(),
    );
    expect(screen.queryByRole('img', { name: 'Pré-visualização da nova capa' })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-sintetico');
  });

  it('gerente troca a capa existente; cancelar descarta a pré-visualização', async () => {
    const { user } = setup('gerente');
    const input = screen.getByLabelText('Trocar a capa');
    await user.upload(input, fakeFile('image/jpeg', 4096));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('img', { name: 'Pré-visualização da nova capa' })).toBeNull();
    expect(input).toHaveFocus();
    await user.upload(input, fakeFile('image/webp', 4096));
    await user.click(screen.getByRole('button', { name: 'Salvar nova capa' }));
    expect(mocked.uploadCover).toHaveBeenCalledTimes(1);
  });

  it('tipo ou tamanho fora do limite: erro ligado ao campo, sem envio', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(
      <CoverBoard
        restaurantId={R}
        restaurantName="Bistrô Fictício"
        role="dono"
        coverPath={null}
        coverHidden={false}
        coverHiddenReason={null}
        onChanged={() => {}}
      />,
    );
    const input = screen.getByLabelText('Escolher uma capa');
    await user.upload(input, fakeFile('image/gif', 4096));
    expect(screen.getByRole('alert')).toHaveTextContent('Use uma imagem JPEG, PNG ou WebP.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();
    await user.upload(input, fakeFile('image/jpeg', 5 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('no máximo 5 MB');
    expect(screen.queryByRole('button', { name: 'Salvar capa' })).toBeNull();
    expect(mocked.uploadCover).not.toHaveBeenCalled();
  });

  it('erro do servidor no envio: texto neutro', async () => {
    mocked.uploadCover.mockRejectedValueOnce(new Error('new row violates row-level security'));
    const { user } = setup('dono', { coverPath: null });
    await user.upload(screen.getByLabelText('Escolher uma capa'), fakeFile('image/png', 4096));
    await user.click(screen.getByRole('button', { name: 'Salvar capa' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível concluir. Verifique a conexão');
    expect(alert).not.toHaveTextContent(/row-level/);
  });

  it('remover pede confirmação; Voltar devolve o foco; confirmar remove e foca o título', async () => {
    const { user, onChanged } = setup('dono');
    const button = screen.getByRole('button', { name: 'Remover capa' });
    await user.click(button);
    let dialog = screen.getByRole('dialog', { name: 'Remover a capa de Bistrô Fictício' });
    await user.click(within(dialog).getByRole('button', { name: 'Voltar' }));
    expect(mocked.removeCover).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
    await user.click(button);
    dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remover capa' }));
    expect(mocked.removeCover).toHaveBeenCalledWith(R);
    expect(await screen.findByText('Capa removida.')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Capa do restaurante' })).toHaveFocus(),
    );
  });

  it('erro ao remover fica no diálogo com texto neutro', async () => {
    mocked.removeCover.mockRejectedValueOnce(new CoverError('not_allowed'));
    const { user } = setup('gerente');
    await user.click(screen.getByRole('button', { name: 'Remover capa' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remover capa' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Seu papel neste restaurante não permite esta ação',
    );
  });

  it('funcionário só vê: sem campo de envio nem remover', async () => {
    setup('funcionario');
    expect(await screen.findByRole('img', { name: 'Capa de Bistrô Fictício' })).toBeInTheDocument();
    expect(screen.getByText(/Como funcionário, você vê a capa/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/capa$/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remover capa' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ocultar/ })).toBeNull();
  });

  it('capa oculta pela moderação: motivo visível, sem envio para o dono e sem URL', () => {
    setup('dono', { coverPath: null, hidden: true, reason: 'Imagem fictícia imprópria' });
    expect(screen.getByText(/Capa ocultada pela moderação/)).toBeInTheDocument();
    expect(screen.getByText(/Motivo: Imagem fictícia imprópria/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/capa$/i)).toBeNull();
    expect(mocked.signedCoverUrl).not.toHaveBeenCalled();
  });

  it('admin oculta a capa com motivo obrigatório', async () => {
    const { user, onChanged } = setup('admin');
    await user.click(screen.getByRole('button', { name: 'Ocultar capa (moderação)' }));
    const dialog = screen.getByRole('dialog', { name: 'Ocultar a capa de Bistrô Fictício' });
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar capa' }));
    expect(mocked.hideCover).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText('Escreva uma nota para registrar o motivo.'),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: /Motivo/ }), 'Pessoas na foto');
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar capa' }));
    expect(mocked.hideCover).toHaveBeenCalledWith(R, 'Pessoas na foto');
    expect(await screen.findByText('Capa ocultada.')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
  });

  it('admin libera nova capa quando está oculta', async () => {
    const { user } = setup('admin', { coverPath: null, hidden: true, reason: 'Motivo fictício' });
    expect(
      screen.getByText(/só pode enviar outra capa depois que você liberar/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Permitir nova capa' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Permitir nova capa' }));
    expect(mocked.unhideCover).toHaveBeenCalledWith(R);
    expect(
      await screen.findByText('O restaurante já pode enviar uma nova capa.'),
    ).toBeInTheDocument();
  });

  it('dono não vê a moderação do admin', () => {
    setup('dono');
    expect(screen.queryByRole('button', { name: 'Ocultar capa (moderação)' })).toBeNull();
  });
});
