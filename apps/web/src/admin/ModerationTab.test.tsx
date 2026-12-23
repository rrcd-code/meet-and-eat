import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingItem, ProfileContent, ReviewQueue } from '../lib/moderation-view';

vi.mock('../lib/admin', async () => (await import('./test-mocks')).adminLibMock());
vi.mock('../lib/moderation', async () => (await import('./test-mocks')).moderationLibMock());

import * as api from '../lib/moderation';
import { AdminError } from '../lib/admin-view';
import { ModerationTab } from './ModerationTab';

const mocked = vi.mocked(api);

// dados sintéticos (regra 9)
const U1 = '11111111-1111-4111-8111-1111aaaa0001';
const U2 = '22222222-2222-4222-8222-2222bbbb0002';

const pending: PendingItem[] = [
  {
    kind: 'resposta',
    id: 'ans-1',
    user_id: U1,
    text: 'Texto de teste',
    created_at: '2026-12-20T10:00:00Z',
  },
  {
    kind: 'jogo_resposta',
    id: 'game-1',
    user_id: U2,
    text: 'Resposta fictícia',
    created_at: '2026-12-21T10:00:00Z',
  },
];

const queue: ReviewQueue = {
  pending,
  users_in_review: [
    { user_id: U1, last_hide_at: '2026-12-20T10:00:00Z', review_until: '2099-01-01T10:00:00Z' },
  ],
};

const content: ProfileContent = {
  user_id: U1,
  prompts: [
    {
      id: 'ans-1',
      prompt: 'Prato da infância',
      kind: 'texto',
      answer: 'Texto de teste',
      hidden: true,
      hidden_note: null,
    },
    { id: 'ans-2', prompt: 'Audio', kind: 'audio', answer: null, hidden: false, hidden_note: null },
  ],
  bio: { text: 'Bio fictícia', hidden: false, hidden_note: null },
  profession: null,
  comments_sent: [
    {
      id: 'c-1',
      comment: 'Comentário fictício',
      target_kind: 'foto',
      hidden: true,
      hidden_note: 'spam',
      created_at: '2026-12-19T10:00:00Z',
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.listReviewQueue.mockResolvedValue(queue);
  mocked.moderateContent.mockResolvedValue(undefined);
  mocked.clearReview.mockResolvedValue(undefined);
  mocked.getProfileContent.mockResolvedValue(content);
});

function setup(initialUserId: string | null = null) {
  const user = userEvent.setup();
  render(<ModerationTab initialUserId={initialUserId} />);
  return user;
}

describe('Moderação de conteúdo (Marco 9)', () => {
  it('fila mostra só o que a RPC devolve, com estados de carregando e vazio', async () => {
    let resolve: (q: ReviewQueue) => void = () => {};
    mocked.listReviewQueue.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    setup();
    expect(screen.getByRole('status')).toHaveTextContent('Carregando fila de moderação…');
    resolve({ pending: [], users_in_review: [] });
    expect(await screen.findByText('Nenhum conteúdo pendente de revisão.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma conta em revisão.')).toBeInTheDocument();
  });

  it('lista pendentes com tipo, texto e conta curta, e contas em revisão com dias restantes', async () => {
    setup();
    const table = await screen.findAllByRole('table');
    const rows = within(table[0]!).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText('Resposta do perfil')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Texto de teste')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('…aaaa0001')).toHaveAttribute('title', U1);
    // QA42-2: resposta do jogo também tem "Ver conta" (user_id é o autor)
    expect(
      within(rows[2]!).getByRole('button', { name: 'Ver conteúdo da conta …bbbb0002' }),
    ).toBeInTheDocument();
    const review = within(table[1]!).getAllByRole('row');
    expect(within(review[1]!).getByText(/\d+ dias/)).toBeInTheDocument();
  });

  it('liberar um pendente: confirmação com nota opcional e argumentos certos', async () => {
    const user = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Aprovar resposta do perfil da conta …aaaa0001' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Aprovar resposta do perfil' });
    expect(within(dialog).getByText('Nota (opcional)')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox')).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }));
    expect(mocked.moderateContent).toHaveBeenCalledWith(
      { kind: 'resposta', id: 'ans-1' },
      false,
      '',
    );
    expect(await screen.findByText('Conteúdo aprovado.')).toBeInTheDocument();
    expect(mocked.listReviewQueue).toHaveBeenCalledTimes(2);
  });

  it('ocultar exige nota e manda o autor na resposta do jogo', async () => {
    const user = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Ocultar resposta do jogo da conta …bbbb0002' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Ocultar resposta do jogo' });
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar' }));
    expect(within(dialog).getByText(/Escreva uma nota/)).toBeInTheDocument();
    expect(mocked.moderateContent).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox'), 'Conteúdo ofensivo');
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar' }));
    expect(mocked.moderateContent).toHaveBeenCalledWith(
      { kind: 'jogo_resposta', id: 'game-1', author: U2 },
      true,
      'Conteúdo ofensivo',
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('erro do servidor fica no diálogo com texto neutro; Esc fecha e devolve o foco', async () => {
    mocked.moderateContent.mockRejectedValueOnce(new AdminError('content_unavailable'));
    const user = setup();
    const button = await screen.findByRole('button', {
      name: 'Aprovar resposta do perfil da conta …aaaa0001',
    });
    await user.click(button);
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/não está mais disponível/);
    await user.keyboard('{Escape}');
    // fecha de forma assíncrona; no CI lento a checagem imediata falhava (instável)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('liberar revisão chama admin_clear_review com a nota', async () => {
    const user = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Encerrar revisão da conta …aaaa0001' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Encerrar revisão da conta' });
    await user.type(within(dialog).getByRole('textbox'), 'Revisado');
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar revisão' }));
    expect(mocked.clearReview).toHaveBeenCalledWith(U1, 'Revisado');
    expect(await screen.findByText(/Revisão encerrada/)).toBeInTheDocument();
  });

  it('liberar revisão já encerrada mostra review_unavailable', async () => {
    mocked.clearReview.mockRejectedValueOnce(new AdminError('review_unavailable'));
    const user = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Encerrar revisão da conta …aaaa0001' }),
    );
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar revisão' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esta conta não está mais em revisão.',
    );
  });

  it('sem permissão (servidor nega): mensagem neutra e nenhum dado na tela', async () => {
    mocked.listReviewQueue.mockRejectedValue(new AdminError('not_allowed'));
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sua conta não tem permissão para esta ação.',
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it('paginação de 20 por página', async () => {
    const many: PendingItem[] = Array.from({ length: 25 }, (_, i) => ({
      kind: 'comentario',
      id: `c-${i}`,
      user_id: U1,
      text: `Comentário ${i}`,
      created_at: '2026-12-20T10:00:00Z',
    }));
    mocked.listReviewQueue.mockResolvedValue({ pending: many, users_in_review: [] });
    const user = setup();
    expect(await screen.findByText('Comentário 0')).toBeInTheDocument();
    const pager = screen.getByRole('navigation', { name: 'Páginas do conteúdo pendente' });
    expect(within(pager).getByText('Página 1 de 2')).toBeInTheDocument();
    expect(within(pager).getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await user.click(within(pager).getByRole('button', { name: 'Próxima' }));
    expect(screen.getByText('Comentário 24')).toBeInTheDocument();
    expect(screen.queryByText('Comentário 0')).toBeNull();
  });

  it('conteúdo da conta: lista textos (sem áudio), oculta com nota e reexibe', async () => {
    const user = setup();
    await user.click(
      (await screen.findAllByRole('button', { name: 'Ver conteúdo da conta …aaaa0001' }))[0]!,
    );
    expect(
      await screen.findByRole('heading', { name: 'Conteúdo da conta …aaaa0001' }),
    ).toBeInTheDocument();
    expect(mocked.getProfileContent).toHaveBeenCalledWith(U1);
    expect(screen.queryByText('Audio')).toBeNull();
    expect(screen.getByText('Nota: spam')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ocultar: Bio' }));
    let dialog = screen.getByRole('dialog', { name: 'Ocultar bio' });
    await user.type(within(dialog).getByRole('textbox'), 'Contato disfarçado');
    await user.click(within(dialog).getByRole('button', { name: 'Ocultar' }));
    expect(mocked.moderateContent).toHaveBeenCalledWith(
      { kind: 'bio', id: U1 },
      true,
      'Contato disfarçado',
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(
      screen.getByRole('button', { name: 'Aprovar: Comentário enviado (curtida em foto)' }),
    );
    dialog = screen.getByRole('dialog', { name: 'Aprovar comentário da curtida' });
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }));
    expect(mocked.moderateContent).toHaveBeenLastCalledWith(
      { kind: 'comentario', id: 'c-1' },
      false,
      '',
    );
  });

  it('QA42-2: "Ver conta" na resposta do jogo abre o conteúdo do autor', async () => {
    const user = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Ver conteúdo da conta …bbbb0002' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Conteúdo da conta …bbbb0002' }),
    ).toBeInTheDocument();
    expect(mocked.getProfileContent).toHaveBeenCalledWith(U2);
  });

  it('QA42-4: aprovar conteúdo e encerrar revisão têm textos visíveis diferentes', async () => {
    setup();
    const tables = await screen.findAllByRole('table');
    expect(within(tables[0]!).getAllByRole('button', { name: /^Aprovar / })).toHaveLength(2);
    expect(within(tables[0]!).queryByText('Encerrar revisão')).toBeNull();
    expect(within(tables[1]!).getByText('Encerrar revisão')).toBeInTheDocument();
    expect(within(tables[1]!).queryByText('Aprovar')).toBeNull();
    expect(screen.queryByText('Liberar')).toBeNull();
  });

  it('QA42-3: "Atualizar" renova o relógio do "Restam"', async () => {
    const start = new Date('2026-12-20T12:00:00Z').getTime();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
    try {
      mocked.listReviewQueue.mockResolvedValue({
        pending: [],
        users_in_review: [
          {
            user_id: U1,
            last_hide_at: '2026-12-19T12:00:00Z',
            review_until: '2026-12-25T12:00:00Z',
          },
        ],
      });
      const user = setup();
      const review = await screen.findByRole('table');
      expect(within(review).getByText('5 dias')).toBeInTheDocument();
      // dois dias depois, sem remontar a tela
      vi.setSystemTime(start + 2 * 24 * 60 * 60 * 1000);
      await user.click(screen.getByRole('button', { name: 'Atualizar' }));
      expect(await within(screen.getByRole('table')).findByText('3 dias')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('QA #48 P3-2: voltar da conta renova a fila e o relógio do "Restam"', async () => {
    const start = new Date('2026-12-20T12:00:00Z').getTime();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
    try {
      mocked.listReviewQueue.mockResolvedValue({
        pending: [],
        users_in_review: [
          {
            user_id: U1,
            last_hide_at: '2026-12-19T12:00:00Z',
            review_until: '2026-12-25T12:00:00Z',
          },
        ],
      });
      const user = setup();
      expect(
        await within(await screen.findByRole('table')).findByText('5 dias'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Ver conteúdo da conta …aaaa0001' }));
      await screen.findByRole('heading', { name: 'Conteúdo da conta …aaaa0001' });
      vi.setSystemTime(start + 2 * 24 * 60 * 60 * 1000);
      await user.click(screen.getByRole('button', { name: 'Voltar à moderação' }));
      expect(await within(screen.getByRole('table')).findByText('3 dias')).toBeInTheDocument();
      expect(mocked.listReviewQueue).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('abre direto no conteúdo quando vem da denúncia e volta à fila', async () => {
    const user = setup(U1);
    expect(
      await screen.findByRole('heading', { name: 'Conteúdo da conta …aaaa0001' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar à moderação' }));
    expect(await screen.findByRole('heading', { name: 'Moderação de conteúdo' })).toBeVisible();
  });
});
