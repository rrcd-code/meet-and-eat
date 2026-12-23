import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportDetail, ReportRow } from '../lib/admin-view';

vi.mock('../lib/admin', async () => (await import('./test-mocks')).adminLibMock());
vi.mock('../lib/surprises', async () =>
  (await import('../panel/surprise-mocks')).surpriseLibMock(),
);

import * as api from '../lib/admin';
import * as surpriseApi from '../lib/surprises';
import { AdminError } from '../lib/admin-view';
import { ReportsTab } from './ReportsTab';

const mocked = vi.mocked(api);

const row: ReportRow = {
  report_id: 'rep-1',
  created_at: '2026-12-10T15:00:00Z',
  category: 'assedio',
  context: 'chat',
  status: 'open',
  reported_id: '11111111-1111-4111-8111-111111111111',
  reported_display_name: 'Carla',
  reported_status: 'active',
  reports_against_count: 3,
  has_evidence: true,
};

const detail: ReportDetail = {
  ...row,
  warnings_count: 1,
  description: 'Mensagens ofensivas',
  evidence: [
    { sender: 'denunciante', body: 'Oi, tudo bem?', sent_at: '2026-12-10T14:00:00Z' },
    { sender: 'denunciado', body: 'Texto ofensivo', sent_at: '2026-12-10T14:01:00Z' },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.listReports.mockResolvedValue([row]);
  mocked.getReport.mockResolvedValue(detail);
  mocked.resolveReport.mockResolvedValue(undefined);
  mocked.reinstateAccount.mockResolvedValue(undefined);
});

async function openDetail() {
  const user = userEvent.setup();
  render(<ReportsTab onOpenPhotos={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Ver denúncia contra Carla' }));
  await screen.findByRole('heading', { name: 'Detalhe da denúncia' });
  return user;
}

describe('Denúncias (US-27)', () => {
  it('fila mostra só os campos permitidos, nunca quem denunciou', async () => {
    const leaky = {
      ...row,
      reporter_id: 'id-de-quem-denunciou',
      reporter_email: 'denunciante@segredo.com',
    } as unknown as ReportRow;
    mocked.listReports.mockResolvedValue([leaky]);
    const { container } = render(<ReportsTab onOpenPhotos={vi.fn()} />);
    await screen.findByRole('table');
    expect(mocked.listReports).toHaveBeenCalledWith('open');
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Recebida em',
      'Categoria',
      'Contexto',
      'Conta denunciada',
      'Denúncias contra',
      'Evidência',
      'Ações',
    ]);
    const cells = within(screen.getAllByRole('row')[1]!);
    expect(cells.getByText('Assédio')).toBeInTheDocument();
    expect(cells.getByText('Conversa')).toBeInTheDocument();
    expect(cells.getByText('3')).toBeInTheDocument();
    expect(cells.getByText('Sim')).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/id-de-quem-denunciou|denunciante@segredo/);
    // o id da conta denunciada também não é exibido
    expect(container.textContent).not.toContain(row.reported_id);
  });

  it('filtra por status', async () => {
    const user = userEvent.setup();
    render(<ReportsTab onOpenPhotos={vi.fn()} />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Arquivadas' }));
    expect(mocked.listReports).toHaveBeenLastCalledWith('archived');
  });

  it('estado vazio e erro com nova tentativa', async () => {
    mocked.listReports.mockRejectedValueOnce(new AdminError('not_allowed')).mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ReportsTab onOpenPhotos={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/não tem permissão/);
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Nenhuma denúncia neste filtro.')).toBeInTheDocument();
  });

  it('detalhe rotula a evidência como denunciante/denunciado', async () => {
    await openDetail();
    expect(mocked.getReport).toHaveBeenCalledWith('rep-1');
    const evidence = screen.getAllByRole('listitem');
    expect(evidence[0]).toHaveTextContent(/Denunciante.*Oi, tudo bem\?/);
    expect(evidence[1]).toHaveTextContent(/Denunciado.*Texto ofensivo/);
    expect(screen.getByText('Mensagens ofensivas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reativar conta' })).not.toBeInTheDocument();
  });

  it('suspender exige nota e confirma com os argumentos certos', async () => {
    const user = await openDetail();
    const suspend = screen.getByRole('button', { name: 'Suspender' });
    await user.click(suspend);
    const dialog = screen.getByRole('dialog', { name: 'Suspender a conta denunciada' });
    await user.click(within(dialog).getByRole('button', { name: 'Suspender' }));
    expect(within(dialog).getByText(/Escreva uma nota/)).toBeInTheDocument();
    expect(mocked.resolveReport).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox'), 'Assédio comprovado');
    await user.click(within(dialog).getByRole('button', { name: 'Suspender' }));
    await waitFor(() =>
      expect(mocked.resolveReport).toHaveBeenCalledWith('rep-1', 'suspend', 'Assédio comprovado'),
    );
    expect(mocked.resolveReport).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Conta suspensa.')).toBeInTheDocument();
  });

  it('arquivar não exige nota; Esc fecha e devolve o foco', async () => {
    const user = await openDetail();
    const archive = screen.getByRole('button', { name: 'Arquivar' });
    await user.click(archive);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('textbox')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(archive).toHaveFocus();
    await user.click(archive);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(mocked.resolveReport).toHaveBeenCalledWith('rep-1', 'archive', ''));
  });

  it('foco fica preso no diálogo (Tab circula)', async () => {
    const user = await openDetail();
    await user.click(screen.getByRole('button', { name: 'Banir' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Banir' });
    confirm.focus();
    await user.tab();
    expect(within(dialog).getByRole('textbox')).toHaveFocus();
  });

  it('erro do servidor aparece no diálogo, que continua aberto; duplo clique envia uma vez', async () => {
    let finish: (v?: unknown) => void = () => {};
    mocked.resolveReport.mockImplementationOnce(
      () =>
        new Promise((_, reject) => (finish = () => reject(new AdminError('report_unavailable')))),
    );
    const user = await openDetail();
    await user.click(screen.getByRole('button', { name: 'Advertir' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'nota');
    const confirm = within(dialog).getByRole('button', { name: 'Advertir' });
    await user.click(confirm);
    await user.click(within(dialog).getByRole('button', { name: 'Aguarde…' }));
    finish();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/não pode mais ser tratada/);
    expect(mocked.resolveReport).toHaveBeenCalledTimes(1);
  });

  it('conta suspensa pode ser reativada', async () => {
    mocked.getReport.mockResolvedValue({
      ...detail,
      status: 'actioned',
      reported_status: 'suspended',
    });
    const user = await openDetail();
    expect(screen.queryByRole('button', { name: 'Suspender' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reativar conta' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reativar' }));
    await waitFor(() => expect(mocked.reinstateAccount).toHaveBeenCalledWith(row.reported_id, ''));
  });

  it('link para moderar fotos passa o id da conta denunciada', async () => {
    const onOpenPhotos = vi.fn();
    const user = userEvent.setup();
    render(<ReportsTab onOpenPhotos={onOpenPhotos} />);
    await user.click(await screen.findByRole('button', { name: 'Ver denúncia contra Carla' }));
    await user.click(await screen.findByRole('button', { name: 'Moderar fotos desta conta' }));
    expect(onOpenPhotos).toHaveBeenCalledWith(row.reported_id);
  });

  it('cópias do perfil e do jogo (Marco 9) e link para moderar o conteúdo atual', async () => {
    mocked.getReport.mockResolvedValue({
      ...detail,
      context: 'card',
      profile_evidence: {
        respostas: [
          { id: 'a1', pergunta: 'Prato da infância', texto: 'Resposta sintética', oculta: false },
        ],
        profissao: 'Profissão sintética',
        bio: null,
        comentario: {
          id: 'c1',
          texto: 'Comentário sintético',
          alvo: 'foto',
          em: '2026-12-10T14:00:00Z',
        },
      },
      game_evidence: [
        {
          pergunta: 'Pergunta sintética',
          enviada_por: 'denunciado',
          revelada: false,
          resposta_denunciante: 'Minha resposta',
          resposta_denunciado: null,
          em: '2026-12-10T14:00:00Z',
        },
      ],
    });
    const onOpenContent = vi.fn();
    const user = userEvent.setup();
    render(<ReportsTab onOpenPhotos={vi.fn()} onOpenContent={onOpenContent} />);
    await user.click(await screen.findByRole('button', { name: 'Ver denúncia contra Carla' }));
    expect(
      await screen.findByRole('heading', { name: 'Cópia do perfil na denúncia' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Resposta sintética')).toBeInTheDocument();
    expect(screen.getByText('Sem bio.')).toBeInTheDocument();
    expect(screen.getByText('Comentário sintético')).toBeInTheDocument();
    expect(screen.getByText(/Não revelada \(não copiada\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Moderar conteúdo desta conta' }));
    expect(onOpenContent).toHaveBeenCalledWith(row.reported_id);
  });

  it('voltar à fila devolve o foco ao botão Ver', async () => {
    const user = await openDetail();
    await user.click(screen.getByRole('button', { name: 'Voltar à fila' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ver denúncia contra Carla' })).toHaveFocus(),
    );
  });
});

describe('Denúncia de surpresa (US-50)', () => {
  it('cópia da surpresa só carrega quando o admin pede; leva à moderação', async () => {
    mocked.listReports.mockResolvedValue([{ ...row, context: 'surpresa' }]);
    mocked.getReport.mockResolvedValue({ ...detail, context: 'surpresa' });
    vi.mocked(surpriseApi.adminGetReportSurprise).mockResolvedValue({
      surprise_id: 'sid-r',
      captured_at: '2026-12-22T10:00:00Z',
      reporter_role: 'convidado',
      status: 'confirmada',
      type: 'pedido_de_namoro',
      creator_note: 'Nota sintética da denúncia',
      invitee_limits: ['nada_em_publico'],
      invitee_note: null,
      menu_item_name: null,
      decline_reason: null,
      decline_text: null,
      starts_at: '2026-12-30T20:00:00Z',
    });
    vi.mocked(surpriseApi.adminGetSurprise).mockResolvedValue({
      surprise_id: 'sid-r',
      status: 'confirmada',
      type: 'pedido_de_namoro',
      menu_item_id: null,
      creator_note: 'Nota sintética da denúncia',
      creator_note_hidden: false,
      invitee_limits: ['nada_em_publico'],
      invitee_note: null,
      invitee_note_hidden: false,
      decline_reason: null,
      decline_text: null,
      decline_text_hidden: false,
      starts_at: '2026-12-30T20:00:00Z',
      history: [],
    });
    const user = await openDetail();
    expect(screen.getAllByText('Surpresa').length).toBeGreaterThan(0);
    expect(surpriseApi.adminGetReportSurprise).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Ver cópia da surpresa/ }));
    expect(await screen.findByText('Pedido de namoro')).toBeInTheDocument();
    expect(surpriseApi.adminGetReportSurprise).toHaveBeenCalledWith('rep-1');
    await user.click(screen.getByRole('button', { name: 'Moderar a surpresa atual' }));
    // GK36-3: embutida sob "Surpresa denunciada" (h3) → título h4 e subtítulos h5
    const title = await screen.findByRole('heading', { name: 'Moderação da surpresa', level: 4 });
    expect(title).toHaveFocus();
    expect(
      screen.getByRole('heading', { name: 'Surpresa denunciada', level: 3 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Observações', level: 5 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Histórico', level: 5 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Moderação da surpresa', level: 2 })).toBeNull();
    expect(surpriseApi.adminGetSurprise).toHaveBeenCalledWith('sid-r');
    // fechar devolve o foco a "Moderar a surpresa atual"
    await user.click(screen.getByRole('button', { name: 'Fechar moderação' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Moderar a surpresa atual' })).toHaveFocus(),
    );
  });
});
